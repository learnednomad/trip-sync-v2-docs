# Infrastructure Architecture - Trip Sync v2

> **Status**: APPROVED ✅  
> **Last Updated**: January 2025  
> **Deployment Strategy**: Supabase + Coolify Self-Hosted

## Infrastructure Overview

Trip Sync v2 uses a hybrid cloud approach combining Supabase managed services with self-hosted infrastructure via Coolify for maximum control and cost optimization.

## Core Infrastructure Components

### 🌐 **Supabase Managed Services**
- **Database**: PostgreSQL 15.1 with automatic backups
- **Authentication**: Supabase Auth with social providers
- **Storage**: Supabase Storage for file management  
- **Real-time**: WebSocket connections for live updates
- **Edge Functions**: Serverless compute for background tasks

### 🐳 **Coolify Self-Hosted Platform**
- **Container Orchestration**: Docker Swarm with auto-scaling
- **Load Balancing**: Traefik reverse proxy with SSL termination
- **Monitoring**: Prometheus + Grafana + Loki stack
- **CI/CD**: Integrated GitHub Actions deployment
- **Backup**: Automated database and file backups

## Deployment Architecture

### Production Environment
```yaml
# Coolify Application Configuration
version: '3.8'
services:
  trip-sync-api:
    image: trip-sync/api:latest
    replicas: 2
    environment:
      - SUPABASE_URL=${SUPABASE_URL}
      - SUPABASE_ANON_KEY=${SUPABASE_ANON_KEY}
      - REDIS_URL=${REDIS_URL}
    labels:
      - "traefik.enable=true"
      - "traefik.http.routers.api.rule=Host(`api.tripsync.app`)"
      - "traefik.http.routers.api.tls.certresolver=letsencrypt"
    
  trip-sync-worker:
    image: trip-sync/api:latest
    command: ["npm", "run", "worker"]
    environment:
      - SUPABASE_URL=${SUPABASE_URL}
      - REDIS_URL=${REDIS_URL}
    
  redis:
    image: redis:7-alpine
    volumes:
      - redis_data:/data
    command: ["redis-server", "--appendonly", "yes"]

volumes:
  redis_data:
```

### Staging Environment
- **Auto-deployment**: Deploy on `develop` branch commits
- **Database**: Separate Supabase project for isolation
- **Domain**: `staging-api.tripsync.app`
- **Monitoring**: Same stack as production for parity

### Development Environment
- **Local Docker Compose**: Full stack local development
- **Supabase Local**: Local Supabase instance for offline development
- **Hot Reload**: API and worker hot reloading for development

## Network Architecture

### Security & Access Control
```mermaid
graph TB
    Internet[Internet] --> CF[Cloudflare]
    CF --> LB[Traefik Load Balancer]
    LB --> API1[API Instance 1]
    LB --> API2[API Instance 2]
    API1 --> Supabase[Supabase Services]
    API2 --> Supabase
    API1 --> Redis[Redis Cache]
    API2 --> Redis
    API1 --> Worker[Background Workers]
    API2 --> Worker
```

### SSL/TLS Configuration
- **Certificate Authority**: Let's Encrypt via Traefik
- **TLS Version**: TLS 1.3 minimum
- **HSTS**: Enabled with 1-year max-age
- **Certificate Renewal**: Automatic via Traefik ACME

## Monitoring & Observability

### Metrics Collection
```yaml
# Prometheus Configuration
global:
  scrape_interval: 15s

scrape_configs:
  - job_name: 'trip-sync-api'
    static_configs:
      - targets: ['trip-sync-api:3000']
    metrics_path: '/metrics'
    
  - job_name: 'redis'
    static_configs:
      - targets: ['redis:6379']
    
  - job_name: 'traefik'
    static_configs:
      - targets: ['traefik:8080']
```

### Alerting Rules
```yaml
# Critical Alerts
groups:
  - name: trip-sync-critical
    rules:
      - alert: APIHighErrorRate
        expr: rate(http_requests_total{status=~"5.."}[5m]) > 0.1
        for: 2m
        labels:
          severity: critical
        annotations:
          summary: "High error rate detected"
          
      - alert: DatabaseConnectionFailure
        expr: up{job="supabase"} == 0
        for: 1m
        labels:
          severity: critical
        annotations:
          summary: "Database connection failed"
```

### Log Management
- **Collection**: Loki for centralized log aggregation
- **Correlation**: Request IDs for distributed tracing
- **Retention**: 30 days for application logs, 90 days for security logs
- **Format**: Structured JSON with consistent fields

## Performance & Scaling

### Horizontal Scaling
```yaml
# Docker Swarm Scaling Configuration
services:
  trip-sync-api:
    deploy:
      replicas: 2
      update_config:
        parallelism: 1
        delay: 10s
      restart_policy:
        condition: on-failure
        max_attempts: 3
      resources:
        limits:
          cpus: '1.0'
          memory: 512M
        reservations:
          cpus: '0.5'
          memory: 256M
```

### Auto-scaling Triggers
- **CPU Utilization**: Scale up at 70% average CPU over 5 minutes
- **Memory Usage**: Scale up at 80% memory utilization
- **Request Queue**: Scale up when request queue > 100 pending
- **Response Time**: Scale up when 95th percentile > 1000ms

## Backup & Disaster Recovery

### Backup Strategy
```bash
#!/bin/bash
# Automated backup script

# Database backup (Supabase automatic + manual verification)
pg_dump "$SUPABASE_DB_URL" --no-owner --no-acl > "backup_$(date +%Y%m%d_%H%M%S).sql"

# Redis backup
redis-cli --rdb "redis_backup_$(date +%Y%m%d_%H%M%S).rdb"

# File storage backup
rsync -av /app/uploads/ "s3://trip-sync-backups/uploads/$(date +%Y%m%d)/"

# Configuration backup
tar -czf "config_backup_$(date +%Y%m%d).tar.gz" /app/config/

# Upload to S3 with 30-day retention
aws s3 sync ./backups/ s3://trip-sync-backups/daily/ --delete
```

### Recovery Procedures
1. **Database Recovery**: Point-in-time recovery from Supabase
2. **Application Recovery**: Blue-green deployment rollback
3. **Cache Recovery**: Redis persistence with AOF + RDB
4. **File Recovery**: S3 versioning with lifecycle policies

## Security Infrastructure

### Container Security
```dockerfile
# Security-hardened container
FROM node:20-alpine AS base
RUN apk add --no-cache dumb-init

# Non-root user
RUN addgroup -g 1001 -S nodejs
RUN adduser -S tripsync -u 1001 -G nodejs

# Security scanning
FROM base AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production && npm cache clean --force

FROM base AS runner
WORKDIR /app
USER tripsync

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD curl -f http://localhost:3000/health || exit 1
```

### Network Security
- **Firewall**: Only necessary ports open (80, 443)
- **VPN Access**: WireGuard VPN for administrative access
- **Rate Limiting**: Per-IP and per-user rate limits
- **DDoS Protection**: Cloudflare DDoS protection + rate limiting

## Environment Management

### Configuration Management
```yaml
# Environment Variables (stored in Coolify secrets)
production:
  SUPABASE_URL: https://xyz.supabase.co
  SUPABASE_ANON_KEY: ${SUPABASE_ANON_KEY}
  SUPABASE_SERVICE_KEY: ${SUPABASE_SERVICE_KEY}
  REDIS_URL: redis://redis:6379
  JWT_SECRET: ${JWT_SECRET}
  NODE_ENV: production
  LOG_LEVEL: info
  
staging:
  SUPABASE_URL: https://xyz-staging.supabase.co
  SUPABASE_ANON_KEY: ${SUPABASE_ANON_KEY_STAGING}
  NODE_ENV: staging
  LOG_LEVEL: debug
```

### Secrets Management
- **Storage**: Coolify encrypted secrets storage
- **Rotation**: Monthly automatic rotation for API keys
- **Access Control**: Role-based access to secrets
- **Audit**: All secret access logged and monitored

## CI/CD Pipeline

### GitHub Actions Workflow
```yaml
# .github/workflows/deploy.yml
name: Deploy to Production

on:
  push:
    branches: [main]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
      - run: npm ci
      - run: npm run test
      - run: npm run lint
      - run: npm run type-check

  build-and-deploy:
    needs: test
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Deploy to Coolify
        uses: coollabsio/coolify-action@v1
        with:
          server: ${{ secrets.COOLIFY_SERVER }}
          token: ${{ secrets.COOLIFY_TOKEN }}
          resource: trip-sync-api
```

## Cost Optimization

### Resource Allocation
| Component | Specs | Monthly Cost |
|-----------|-------|-------------|
| Supabase Pro | 8GB RAM, 500GB Storage | $25 |
| Coolify VPS | 4 vCPU, 8GB RAM, 160GB SSD | $40 |
| Cloudflare | Pro Plan | $20 |
| **Total** | | **~$85/month** |

### Scaling Economics
- **Break-even**: ~1,000 active users
- **Cost per user**: ~$0.085/month at current scale
- **Scaling trigger**: Consider managed Kubernetes at >10,000 users

## Maintenance & Updates

### Update Strategy
- **Security Updates**: Automated via Dependabot + immediate deployment
- **Feature Updates**: Staged deployment with feature flags
- **Infrastructure Updates**: Monthly maintenance windows
- **Database Updates**: Coordinated with Supabase maintenance schedules

### Health Checks
```typescript
// Application health endpoints
export const healthChecks = {
  '/health': basicHealthCheck,           // Load balancer check
  '/health/ready': readinessCheck,       // Kubernetes readiness
  '/health/live': livenessCheck,         // Kubernetes liveness
  '/health/deep': deepHealthCheck        // Comprehensive system check
};

async function deepHealthCheck() {
  return {
    database: await checkDatabase(),
    redis: await checkRedis(),
    external_services: await checkExternalServices(),
    disk_space: await checkDiskSpace(),
    memory_usage: process.memoryUsage()
  };
}
```

## Operational Runbooks

### Incident Response
1. **Alert Triage**: Prometheus alerts → PagerDuty → On-call engineer
2. **Status Page**: Automated status updates via GitHub Actions
3. **Communication**: Slack incident channel + user notifications
4. **Resolution**: Fix, monitor, post-mortem within 24h

### Common Operations
```bash
# Scale API instances
docker service scale trip-sync_trip-sync-api=4

# View logs
docker service logs -f trip-sync_trip-sync-api

# Database backup verification
pg_restore --list backup_20250127.sql

# Cache flush (emergency)
redis-cli FLUSHALL
```

---

This infrastructure provides a robust, scalable, and cost-effective foundation for Trip Sync v2 while maintaining operational simplicity and security best practices.