# Trip Sync v2 Infrastructure Coding Standards

## 1. Introduction

This document defines the infrastructure coding standards for Trip Sync v2, covering Docker configurations, CI/CD pipelines, deployment patterns, monitoring, and infrastructure as code. It ensures consistency across all infrastructure components and deployment environments.

**Relationship to Other Standards:**
- Extends `docs/architecture/coding-standards.md` with infrastructure-specific patterns
- Complements `docs/architecture/backend-coding-standards.md` for deployment configurations
- All versions reference `docs/architecture/VERSION_ALIGNMENT.md` as the single source of truth

## 2. Version Alignment

Infrastructure tooling versions per `VERSION_ALIGNMENT.md`:

```yaml
# Container & Orchestration
docker: "26.x"
docker-compose: "2.29.x"
coolify: "4.x"

# CI/CD
github-actions: "latest"
turbo: "^2.3.3"

# Monitoring
sentry: "latest"
prometheus: "2.x"
grafana: "10.x"

# Cloud Services
supabase: "2.x"
vercel: "latest"
```

## 3. Docker Standards

### 3.1 Dockerfile Best Practices

```dockerfile
# apps/api/Dockerfile

# ALWAYS use specific versions, never 'latest'
FROM node:20.18.1-alpine AS base

# Set working directory early
WORKDIR /app

# Install system dependencies separately for caching
RUN apk add --no-cache libc6-compat

# Stage 1: Dependencies
FROM base AS deps
COPY package.json pnpm-lock.yaml ./
COPY .npmrc ./

# Use cache mount for package manager
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    corepack enable && \
    pnpm install --frozen-lockfile

# Stage 2: Builder
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Build application
ENV NODE_ENV=production
RUN pnpm build

# Remove dev dependencies
RUN pnpm prune --prod

# Stage 3: Runner (minimal production image)
FROM node:20.18.1-alpine AS runner
WORKDIR /app

# Security: Run as non-root user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001

# Copy only necessary files
COPY --from=builder --chown=nodejs:nodejs /app/dist ./dist
COPY --from=builder --chown=nodejs:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=nodejs:nodejs /app/package.json ./

# Set environment
ENV NODE_ENV=production
ENV PORT=3000

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD node healthcheck.js || exit 1

# Switch to non-root user
USER nodejs

# Expose port
EXPOSE 3000

# Start application
CMD ["node", "dist/index.js"]
```

### 3.2 Docker Compose Patterns

```yaml
# docker-compose.yml
version: '3.9'

# Use .env file for configuration
x-common-variables: &common-variables
  NODE_ENV: ${NODE_ENV:-development}
  LOG_LEVEL: ${LOG_LEVEL:-info}

services:
  # API Service
  api:
    build:
      context: ./apps/api
      dockerfile: Dockerfile
      target: ${BUILD_TARGET:-runner}
      cache_from:
        - type=registry,ref=${REGISTRY}/api:cache
      cache_to:
        - type=registry,ref=${REGISTRY}/api:cache,mode=max
    image: ${REGISTRY}/api:${VERSION:-latest}
    container_name: trip-sync-api
    restart: unless-stopped
    ports:
      - "${API_PORT:-3000}:3000"
    environment:
      <<: *common-variables
      DATABASE_URL: ${DATABASE_URL}
      REDIS_URL: redis://redis:6379
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_started
    networks:
      - trip-sync-network
    volumes:
      - ./apps/api/logs:/app/logs
    labels:
      - "com.trip-sync.service=api"
      - "com.trip-sync.version=${VERSION}"
    logging:
      driver: "json-file"
      options:
        max-size: "10m"
        max-file: "3"

  # Database
  postgres:
    image: postgres:15.1-alpine
    container_name: trip-sync-postgres
    restart: unless-stopped
    ports:
      - "${DB_PORT:-5432}:5432"
    environment:
      POSTGRES_USER: ${DB_USER}
      POSTGRES_PASSWORD: ${DB_PASSWORD}
      POSTGRES_DB: ${DB_NAME}
      POSTGRES_INITDB_ARGS: "--encoding=UTF8"
    volumes:
      - postgres-data:/var/lib/postgresql/data
      - ./scripts/init-db.sql:/docker-entrypoint-initdb.d/init.sql:ro
    networks:
      - trip-sync-network
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${DB_USER}"]
      interval: 10s
      timeout: 5s
      retries: 5

  # Redis
  redis:
    image: redis:7.4-alpine
    container_name: trip-sync-redis
    restart: unless-stopped
    ports:
      - "${REDIS_PORT:-6379}:6379"
    command: redis-server --appendonly yes --maxmemory 256mb --maxmemory-policy allkeys-lru
    volumes:
      - redis-data:/data
    networks:
      - trip-sync-network
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5

volumes:
  postgres-data:
    driver: local
  redis-data:
    driver: local

networks:
  trip-sync-network:
    driver: bridge
    ipam:
      config:
        - subnet: 172.28.0.0/16
```

### 3.3 Docker Security Standards

```dockerfile
# Security scanning with multi-stage builds
FROM base AS security-scan
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules

# Run security scan
RUN npm audit --production --audit-level=moderate && \
    npx snyk test --severity-threshold=high

# Label for security metadata
LABEL security.scan-date="$(date -u +'%Y-%m-%dT%H:%M:%SZ')" \
      security.scan-tool="snyk" \
      security.compliance="cis-docker-1.13.0"
```

## 4. CI/CD Standards (GitHub Actions)

### 4.1 Workflow Structure

```yaml
# .github/workflows/ci.yml
name: CI Pipeline

on:
  push:
    branches: [main, develop]
  pull_request:
    types: [opened, synchronize, reopened]

# Prevent concurrent runs for same PR/branch
concurrency:
  group: ${{ github.workflow }}-${{ github.event.pull_request.number || github.ref }}
  cancel-in-progress: true

env:
  NODE_VERSION: '20.18.1'
  PNPM_VERSION: '10.12.3'

jobs:
  # Job: Dependency Installation
  install:
    name: Install Dependencies
    runs-on: ubuntu-latest
    steps:
      - name: Checkout code
        uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: ${{ env.NODE_VERSION }}

      - name: Setup pnpm
        uses: pnpm/action-setup@v3
        with:
          version: ${{ env.PNPM_VERSION }}

      - name: Get pnpm store directory
        id: pnpm-cache
        shell: bash
        run: echo "STORE_PATH=$(pnpm store path)" >> $GITHUB_OUTPUT

      - name: Cache pnpm store
        uses: actions/cache@v4
        with:
          path: ${{ steps.pnpm-cache.outputs.STORE_PATH }}
          key: ${{ runner.os }}-pnpm-store-${{ hashFiles('**/pnpm-lock.yaml') }}
          restore-keys: |
            ${{ runner.os }}-pnpm-store-

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Cache node_modules
        uses: actions/cache@v4
        with:
          path: '**/node_modules'
          key: ${{ runner.os }}-node-modules-${{ hashFiles('**/pnpm-lock.yaml') }}

  # Job: Linting
  lint:
    name: Lint Code
    needs: install
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: ./.github/actions/setup-env
      
      - name: Run ESLint
        run: pnpm lint
        
      - name: Run Prettier Check
        run: pnpm format:check

  # Job: Type Checking
  typecheck:
    name: TypeScript Check
    needs: install
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: ./.github/actions/setup-env
      
      - name: Run TypeScript
        run: pnpm typecheck

  # Job: Testing
  test:
    name: Run Tests
    needs: install
    runs-on: ubuntu-latest
    strategy:
      matrix:
        shard: [1, 2, 3, 4]
    steps:
      - uses: actions/checkout@v4
      - uses: ./.github/actions/setup-env
      
      - name: Run Tests (Shard ${{ matrix.shard }}/4)
        run: pnpm test:ci --shard=${{ matrix.shard }}/4
        
      - name: Upload Coverage
        uses: codecov/codecov-action@v4
        with:
          token: ${{ secrets.CODECOV_TOKEN }}
          flags: unit-tests-shard-${{ matrix.shard }}

  # Job: Build
  build:
    name: Build Application
    needs: [lint, typecheck, test]
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: ./.github/actions/setup-env
      
      - name: Build
        run: pnpm build
        env:
          NODE_ENV: production
          
      - name: Upload Build Artifacts
        uses: actions/upload-artifact@v4
        with:
          name: build-artifacts
          path: |
            apps/*/dist
            packages/*/dist

  # Job: Security Scan
  security:
    name: Security Scan
    needs: install
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: ./.github/actions/setup-env
      
      - name: Run npm audit
        run: pnpm audit --production
        continue-on-error: true
        
      - name: Run Snyk Security Scan
        uses: snyk/actions/node@master
        env:
          SNYK_TOKEN: ${{ secrets.SNYK_TOKEN }}
        with:
          args: --severity-threshold=high

  # Job: Docker Build
  docker:
    name: Docker Build
    needs: build
    runs-on: ubuntu-latest
    if: github.event_name == 'push'
    steps:
      - uses: actions/checkout@v4
      
      - name: Set up Docker Buildx
        uses: docker/setup-buildx-action@v3
        
      - name: Log in to Registry
        uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
          
      - name: Build and Push Docker Image
        uses: docker/build-push-action@v5
        with:
          context: ./apps/api
          push: true
          tags: |
            ghcr.io/${{ github.repository }}/api:latest
            ghcr.io/${{ github.repository }}/api:${{ github.sha }}
          cache-from: type=gha
          cache-to: type=gha,mode=max
```

### 4.2 Reusable Actions

```yaml
# .github/actions/setup-env/action.yml
name: 'Setup Environment'
description: 'Setup Node.js, pnpm, and restore caches'

runs:
  using: 'composite'
  steps:
    - name: Setup Node.js
      uses: actions/setup-node@v4
      with:
        node-version-file: '.nvmrc'
        
    - name: Setup pnpm
      uses: pnpm/action-setup@v3
      with:
        version: 10.12.3
        
    - name: Restore node_modules cache
      uses: actions/cache@v4
      with:
        path: '**/node_modules'
        key: ${{ runner.os }}-node-modules-${{ hashFiles('**/pnpm-lock.yaml') }}
```

## 5. Deployment Standards (Coolify)

### 5.1 Coolify Configuration

```yaml
# coolify.yml
version: '1'

services:
  api:
    type: application
    source:
      type: github
      repository: trip-sync/trip-sync-v2
      branch: main
      path: apps/api
    build:
      type: dockerfile
      dockerfile: Dockerfile
    environment:
      NODE_ENV: production
      PORT: 3000
    resources:
      limits:
        memory: 512M
        cpu: 0.5
      requests:
        memory: 256M
        cpu: 0.25
    healthcheck:
      enabled: true
      path: /health
      interval: 30s
      timeout: 3s
      retries: 3
    autoscaling:
      enabled: true
      min_replicas: 2
      max_replicas: 10
      target_cpu: 70
      target_memory: 80
    domains:
      - api.tripsync.app
      - api-staging.tripsync.app
    ssl:
      enabled: true
      email: devops@tripsync.app
```

### 5.2 Environment-Specific Configs

```bash
# .env.production
NODE_ENV=production
LOG_LEVEL=warn
DATABASE_URL=${SUPABASE_DATABASE_URL}
REDIS_URL=${UPSTASH_REDIS_URL}
SENTRY_DSN=${SENTRY_DSN}

# .env.staging
NODE_ENV=staging
LOG_LEVEL=info
DATABASE_URL=${STAGING_DATABASE_URL}
REDIS_URL=${STAGING_REDIS_URL}
SENTRY_DSN=${SENTRY_STAGING_DSN}
```

## 6. Infrastructure as Code (Terraform)

### 6.1 Terraform Structure

```hcl
# infrastructure/terraform/main.tf

terraform {
  required_version = ">= 1.9.0"
  
  required_providers {
    digitalocean = {
      source  = "digitalocean/digitalocean"
      version = "~> 2.0"
    }
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 4.0"
    }
  }
  
  backend "s3" {
    bucket = "trip-sync-terraform-state"
    key    = "production/terraform.tfstate"
    region = "us-east-1"
  }
}

# Variables
variable "environment" {
  description = "Environment name"
  type        = string
  validation {
    condition     = contains(["production", "staging", "development"], var.environment)
    error_message = "Environment must be production, staging, or development."
  }
}

variable "droplet_size" {
  description = "Size of the DigitalOcean droplet"
  type        = string
  default     = "s-2vcpu-4gb"
}

# Resources
resource "digitalocean_droplet" "coolify" {
  name     = "trip-sync-${var.environment}"
  region   = "nyc3"
  size     = var.droplet_size
  image    = "ubuntu-22-04-x64"
  
  ssh_keys = [data.digitalocean_ssh_key.main.id]
  
  user_data = templatefile("${path.module}/user-data.sh", {
    environment = var.environment
  })
  
  tags = [
    "environment:${var.environment}",
    "managed-by:terraform",
    "application:trip-sync"
  ]
}

resource "digitalocean_firewall" "web" {
  name = "trip-sync-${var.environment}-firewall"
  
  droplet_ids = [digitalocean_droplet.coolify.id]
  
  inbound_rule {
    protocol         = "tcp"
    port_range       = "22"
    source_addresses = var.ssh_allowed_ips
  }
  
  inbound_rule {
    protocol         = "tcp"
    port_range       = "80"
    source_addresses = ["0.0.0.0/0", "::/0"]
  }
  
  inbound_rule {
    protocol         = "tcp"
    port_range       = "443"
    source_addresses = ["0.0.0.0/0", "::/0"]
  }
  
  outbound_rule {
    protocol              = "tcp"
    port_range            = "1-65535"
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }
}

# Outputs
output "droplet_ip" {
  value       = digitalocean_droplet.coolify.ipv4_address
  description = "The public IP of the Coolify server"
}
```

### 6.2 Module Pattern

```hcl
# infrastructure/terraform/modules/monitoring/main.tf

resource "digitalocean_droplet" "monitoring" {
  name   = "${var.project_name}-monitoring"
  region = var.region
  size   = "s-1vcpu-2gb"
  image  = "docker-20-04"
  
  user_data = templatefile("${path.module}/templates/monitoring-setup.sh", {
    grafana_password = var.grafana_password
    prometheus_config = file("${path.module}/configs/prometheus.yml")
  })
}

# infrastructure/terraform/modules/monitoring/variables.tf
variable "project_name" {
  description = "Name of the project"
  type        = string
}

variable "region" {
  description = "DigitalOcean region"
  type        = string
  default     = "nyc3"
}

variable "grafana_password" {
  description = "Admin password for Grafana"
  type        = string
  sensitive   = true
}

# infrastructure/terraform/modules/monitoring/outputs.tf
output "monitoring_url" {
  value = "http://${digitalocean_droplet.monitoring.ipv4_address}:3000"
}
```

## 7. Monitoring & Observability

### 7.1 Prometheus Configuration

```yaml
# monitoring/prometheus/prometheus.yml
global:
  scrape_interval: 15s
  evaluation_interval: 15s
  external_labels:
    monitor: 'trip-sync'
    environment: 'production'

rule_files:
  - 'alerts/*.yml'

alerting:
  alertmanagers:
    - static_configs:
        - targets:
            - alertmanager:9093

scrape_configs:
  # API Metrics
  - job_name: 'api'
    static_configs:
      - targets: ['api:3000']
    metrics_path: '/metrics'
    
  # Node Exporter
  - job_name: 'node'
    static_configs:
      - targets: ['node-exporter:9100']
      
  # Redis Exporter
  - job_name: 'redis'
    static_configs:
      - targets: ['redis-exporter:9121']
      
  # PostgreSQL Exporter
  - job_name: 'postgres'
    static_configs:
      - targets: ['postgres-exporter:9187']
```

### 7.2 Alert Rules

```yaml
# monitoring/prometheus/alerts/api.yml
groups:
  - name: api_alerts
    interval: 30s
    rules:
      - alert: HighErrorRate
        expr: rate(http_requests_total{status=~"5.."}[5m]) > 0.05
        for: 5m
        labels:
          severity: critical
          service: api
        annotations:
          summary: "High error rate on {{ $labels.instance }}"
          description: "Error rate is {{ $value }} errors per second"
          
      - alert: HighLatency
        expr: histogram_quantile(0.95, http_request_duration_seconds_bucket) > 1
        for: 10m
        labels:
          severity: warning
          service: api
        annotations:
          summary: "High latency on {{ $labels.instance }}"
          description: "95th percentile latency is {{ $value }} seconds"
          
      - alert: HighMemoryUsage
        expr: process_resident_memory_bytes / 1024 / 1024 > 400
        for: 5m
        labels:
          severity: warning
          service: api
        annotations:
          summary: "High memory usage on {{ $labels.instance }}"
          description: "Memory usage is {{ $value }}MB"
```

### 7.3 Grafana Dashboards

```json
{
  "dashboard": {
    "title": "Trip Sync API Dashboard",
    "panels": [
      {
        "title": "Request Rate",
        "targets": [
          {
            "expr": "rate(http_requests_total[5m])",
            "legendFormat": "{{method}} {{route}}"
          }
        ],
        "type": "graph"
      },
      {
        "title": "Error Rate",
        "targets": [
          {
            "expr": "rate(http_requests_total{status=~\"5..\"}[5m])",
            "legendFormat": "5xx Errors"
          }
        ],
        "type": "graph"
      },
      {
        "title": "Response Time",
        "targets": [
          {
            "expr": "histogram_quantile(0.95, http_request_duration_seconds_bucket)",
            "legendFormat": "95th percentile"
          }
        ],
        "type": "graph"
      }
    ]
  }
}
```

## 8. Logging Standards

### 8.1 Structured Logging

```typescript
// Logging configuration
import winston from 'winston';

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: {
    service: 'api',
    environment: process.env.NODE_ENV,
    version: process.env.APP_VERSION,
  },
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      ),
    }),
    new winston.transports.File({
      filename: 'logs/error.log',
      level: 'error',
      maxsize: 5242880, // 5MB
      maxFiles: 5,
    }),
    new winston.transports.File({
      filename: 'logs/combined.log',
      maxsize: 5242880, // 5MB
      maxFiles: 5,
    }),
  ],
});

// Sentry integration
if (process.env.SENTRY_DSN) {
  logger.add(
    new Sentry.Transports.SentryTransport({
      sentry: {
        dsn: process.env.SENTRY_DSN,
        environment: process.env.NODE_ENV,
      },
      level: 'error',
    })
  );
}
```

### 8.2 Log Aggregation

```yaml
# docker-compose.logging.yml
version: '3.9'

services:
  fluentd:
    image: fluent/fluentd:v1.16-1
    volumes:
      - ./fluentd/fluent.conf:/fluentd/etc/fluent.conf
      - /var/lib/docker/containers:/var/lib/docker/containers:ro
    ports:
      - "24224:24224"
    networks:
      - logging

  elasticsearch:
    image: elasticsearch:8.11.0
    environment:
      - discovery.type=single-node
      - "ES_JAVA_OPTS=-Xms512m -Xmx512m"
    volumes:
      - elasticsearch-data:/usr/share/elasticsearch/data
    networks:
      - logging

  kibana:
    image: kibana:8.11.0
    environment:
      - ELASTICSEARCH_HOSTS=http://elasticsearch:9200
    ports:
      - "5601:5601"
    networks:
      - logging
    depends_on:
      - elasticsearch

volumes:
  elasticsearch-data:

networks:
  logging:
    driver: bridge
```

## 9. Backup & Disaster Recovery

### 9.1 Backup Strategy

```bash
#!/bin/bash
# scripts/backup.sh

set -euo pipefail

# Configuration
BACKUP_DIR="/backups"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
S3_BUCKET="s3://trip-sync-backups"

# Database backup
echo "Backing up PostgreSQL..."
PGPASSWORD=$DB_PASSWORD pg_dump \
  -h $DB_HOST \
  -U $DB_USER \
  -d $DB_NAME \
  --no-owner \
  --no-acl \
  -f "$BACKUP_DIR/postgres_$TIMESTAMP.sql"

# Compress backup
gzip "$BACKUP_DIR/postgres_$TIMESTAMP.sql"

# Upload to S3
aws s3 cp \
  "$BACKUP_DIR/postgres_$TIMESTAMP.sql.gz" \
  "$S3_BUCKET/postgres/$TIMESTAMP.sql.gz" \
  --storage-class GLACIER

# Redis backup
echo "Backing up Redis..."
redis-cli --rdb "$BACKUP_DIR/redis_$TIMESTAMP.rdb"
aws s3 cp \
  "$BACKUP_DIR/redis_$TIMESTAMP.rdb" \
  "$S3_BUCKET/redis/$TIMESTAMP.rdb"

# Clean old local backups (keep last 7 days)
find $BACKUP_DIR -type f -mtime +7 -delete

echo "Backup completed: $TIMESTAMP"
```

### 9.2 Restore Procedures

```bash
#!/bin/bash
# scripts/restore.sh

set -euo pipefail

BACKUP_DATE=$1
S3_BUCKET="s3://trip-sync-backups"

if [ -z "$BACKUP_DATE" ]; then
  echo "Usage: $0 <backup_date>"
  exit 1
fi

# Download backups
echo "Downloading backups for $BACKUP_DATE..."
aws s3 cp "$S3_BUCKET/postgres/$BACKUP_DATE.sql.gz" /tmp/
aws s3 cp "$S3_BUCKET/redis/$BACKUP_DATE.rdb" /tmp/

# Restore PostgreSQL
echo "Restoring PostgreSQL..."
gunzip /tmp/$BACKUP_DATE.sql.gz
PGPASSWORD=$DB_PASSWORD psql \
  -h $DB_HOST \
  -U $DB_USER \
  -d $DB_NAME \
  -f /tmp/$BACKUP_DATE.sql

# Restore Redis
echo "Restoring Redis..."
redis-cli --pipe < /tmp/$BACKUP_DATE.rdb

echo "Restore completed for $BACKUP_DATE"
```

## 10. Security Standards

### 10.1 Secrets Management

```yaml
# .github/workflows/secrets-scan.yml
name: Secrets Scanning

on:
  push:
    branches: [main, develop]
  pull_request:

jobs:
  trufflehog:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
          
      - name: TruffleHog Scan
        uses: trufflesecurity/trufflehog@main
        with:
          path: ./
          base: ${{ github.event.repository.default_branch }}
          head: HEAD
          
  gitleaks:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: gitleaks/gitleaks-action@v2
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

### 10.2 Container Security

```yaml
# .github/workflows/container-scan.yml
name: Container Security Scan

on:
  push:
    paths:
      - '**/Dockerfile'
      - 'docker-compose*.yml'

jobs:
  trivy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Run Trivy vulnerability scanner
        uses: aquasecurity/trivy-action@master
        with:
          scan-type: 'fs'
          scan-ref: '.'
          format: 'sarif'
          output: 'trivy-results.sarif'
          
      - name: Upload Trivy results to GitHub Security
        uses: github/codeql-action/upload-sarif@v3
        with:
          sarif_file: 'trivy-results.sarif'
```

## 11. Performance Optimization

### 11.1 CDN Configuration

```nginx
# nginx/cdn.conf
server {
    listen 80;
    server_name cdn.tripsync.app;
    
    # Redirect to HTTPS
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    server_name cdn.tripsync.app;
    
    # SSL Configuration
    ssl_certificate /etc/letsencrypt/live/cdn.tripsync.app/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/cdn.tripsync.app/privkey.pem;
    
    # Cache settings
    location ~* \.(jpg|jpeg|png|gif|ico|css|js|woff2)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        add_header Vary "Accept-Encoding";
    }
    
    # Compression
    gzip on;
    gzip_vary on;
    gzip_types text/plain text/css text/xml text/javascript 
               application/javascript application/json application/xml+rss;
    
    # Security headers
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "DENY" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
}
```

### 11.2 Database Optimization

```sql
-- Performance indexes
CREATE INDEX CONCURRENTLY idx_trips_user_status 
ON trips(user_id, status) 
WHERE deleted_at IS NULL;

CREATE INDEX CONCURRENTLY idx_trips_dates 
ON trips(start_date, end_date) 
WHERE status = 'ACTIVE';

-- Partitioning for large tables
CREATE TABLE audit_logs_2024 PARTITION OF audit_logs
FOR VALUES FROM ('2024-01-01') TO ('2025-01-01');

-- Maintenance script
VACUUM ANALYZE trips;
REINDEX CONCURRENTLY idx_trips_user_status;
```

## 12. Deployment Checklist

### Pre-Deployment

- [ ] All tests passing
- [ ] Security scans completed
- [ ] Database migrations reviewed
- [ ] Environment variables configured
- [ ] Backup verified
- [ ] Monitoring alerts configured
- [ ] Load testing completed
- [ ] Documentation updated

### Deployment Process

- [ ] Create deployment tag
- [ ] Run database migrations
- [ ] Deploy to staging
- [ ] Run smoke tests on staging
- [ ] Deploy to production (blue-green)
- [ ] Run health checks
- [ ] Monitor metrics for 30 minutes
- [ ] Update status page

### Post-Deployment

- [ ] Verify all services healthy
- [ ] Check error rates
- [ ] Review performance metrics
- [ ] Update deployment log
- [ ] Notify stakeholders
- [ ] Archive deployment artifacts

## 13. Troubleshooting Guide

### Common Issues

```bash
# Container won't start
docker logs <container-name> --tail 50
docker inspect <container-name>

# Database connection issues
docker exec -it trip-sync-postgres psql -U postgres -c "SELECT 1"
nc -zv postgres 5432

# Redis connection issues
docker exec -it trip-sync-redis redis-cli ping

# Disk space issues
df -h
docker system prune -a --volumes

# Memory issues
free -h
docker stats --no-stream

# Network issues
docker network ls
docker network inspect trip-sync-network
```

### Emergency Procedures

```bash
# Rollback deployment
./scripts/rollback.sh <previous-version>

# Emergency database restore
./scripts/restore.sh <backup-date>

# Scale down services
docker-compose scale api=1

# Enable maintenance mode
./scripts/maintenance.sh enable
```

## 14. Code Review Checklist for Infrastructure

### Docker

- [ ] Multi-stage build optimized
- [ ] Non-root user configured
- [ ] Health checks implemented
- [ ] Security scanning passed
- [ ] Image size minimized
- [ ] Build cache utilized

### CI/CD

- [ ] Jobs run in parallel where possible
- [ ] Caching implemented
- [ ] Secrets properly managed
- [ ] Artifacts uploaded
- [ ] Notifications configured

### Terraform

- [ ] Resources properly tagged
- [ ] Variables validated
- [ ] Outputs documented
- [ ] State backend configured
- [ ] Destroy tested

### Monitoring

- [ ] Metrics exposed
- [ ] Alerts configured
- [ ] Dashboards created
- [ ] Logs structured
- [ ] Traces implemented

---

*Last Updated: December 28, 2024*
*Version: 1.0.0*
*Aligned with VERSION_ALIGNMENT.md*