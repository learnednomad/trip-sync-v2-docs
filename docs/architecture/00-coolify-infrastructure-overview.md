# Coolify Infrastructure Overview

## 🎯 Infrastructure Strategy

This document defines the **OFFICIAL** infrastructure approach for Trip Sync v2, utilizing **Coolify** on a VPS with open-source and free-tier services.

### Core Philosophy
- **Self-hosted first**: Maximize control and minimize costs using Coolify
- **Open-source priority**: Use open-source alternatives wherever possible
- **Generous free tiers**: Leverage free tiers for specialized services only
- **Single VPS deployment**: All core services run on one optimized VPS

## 💰 Cost Optimization

### Monthly Cost Breakdown
- **VPS (Hetzner/DigitalOcean)**: $7-21/month
- **Domain**: $1/month (amortized)
- **Email (Resend free tier)**: $0
- **Push notifications (OneSignal free)**: $0
- **Analytics (self-hosted)**: $0
- **Total**: **$8-22/month** (95% reduction from cloud-native approach)

## 🏗️ Coolify Stack

### Core Services (Self-Hosted on VPS)

#### 1. Database
```yaml
service: PostgreSQL 15
extensions:
  - uuid-ossp
  - pgvector (AI embeddings)
  - pg_trgm (text search)
  - citext (case-insensitive text)
config:
  replicas: 1
  backup: Daily automated backups to S3-compatible storage
```

#### 2. Cache & Queue
```yaml
service: Redis 7
usage:
  - Session management
  - API caching
  - BullMQ job queues
  - Real-time pub/sub
config:
  persistence: AOF enabled
  maxmemory: 256MB
```

#### 3. Object Storage
```yaml
service: MinIO
usage:
  - User uploads
  - Trip photos/documents
  - Static assets
  - Backups
config:
  buckets:
    - uploads
    - backups
    - static
```

#### 4. API Server
```yaml
runtime: Bun 1.x / Node.js 20
framework: Hono
features:
  - REST API
  - GraphQL endpoint
  - WebSocket support
  - Rate limiting
```

#### 5. Web Applications
```yaml
frontend:
  framework: Next.js 14
  deployment: Static export + SSR
admin:
  framework: Next.js 14
  deployment: Server-side rendering
```

### Coolify Services Configuration

```yaml
# docker-compose.coolify.yml
version: '3.8'

services:
  # PostgreSQL Database
  postgres:
    image: postgres:15-alpine
    environment:
      POSTGRES_DB: tripsync
      POSTGRES_USER: ${DB_USER}
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./init.sql:/docker-entrypoint-initdb.d/init.sql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${DB_USER}"]
      interval: 10s
      timeout: 5s
      retries: 5
    labels:
      - coolify.managed=true

  # Redis Cache
  redis:
    image: redis:7-alpine
    command: redis-server --appendonly yes
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5
    labels:
      - coolify.managed=true

  # MinIO Object Storage
  minio:
    image: minio/minio:latest
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER: ${MINIO_USER}
      MINIO_ROOT_PASSWORD: ${MINIO_PASSWORD}
    volumes:
      - minio_data:/data
    labels:
      - coolify.managed=true
      - traefik.enable=true
      - traefik.http.routers.minio.rule=Host(`storage.${DOMAIN}`)
      - traefik.http.services.minio.loadbalancer.server.port=9000

  # API Server
  api:
    build: ./packages/api
    environment:
      DATABASE_URL: postgresql://${DB_USER}:${DB_PASSWORD}@postgres:5432/tripsync
      REDIS_URL: redis://redis:6379
      MINIO_ENDPOINT: minio:9000
      MINIO_ACCESS_KEY: ${MINIO_USER}
      MINIO_SECRET_KEY: ${MINIO_PASSWORD}
    depends_on:
      - postgres
      - redis
      - minio
    labels:
      - coolify.managed=true
      - traefik.enable=true
      - traefik.http.routers.api.rule=Host(`api.${DOMAIN}`)
      - traefik.http.services.api.loadbalancer.server.port=3000

  # Web Frontend
  web:
    build: ./packages/web
    environment:
      NEXT_PUBLIC_API_URL: https://api.${DOMAIN}
    labels:
      - coolify.managed=true
      - traefik.enable=true
      - traefik.http.routers.web.rule=Host(`${DOMAIN}`)
      - traefik.http.services.web.loadbalancer.server.port=3000

  # Admin Dashboard
  admin:
    build: ./packages/admin
    environment:
      NEXT_PUBLIC_API_URL: https://api.${DOMAIN}
      DATABASE_URL: postgresql://${DB_USER}:${DB_PASSWORD}@postgres:5432/tripsync
    depends_on:
      - postgres
    labels:
      - coolify.managed=true
      - traefik.enable=true
      - traefik.http.routers.admin.rule=Host(`admin.${DOMAIN}`)
      - traefik.http.services.admin.loadbalancer.server.port=3000

volumes:
  postgres_data:
  redis_data:
  minio_data:
```

## 🔌 External Services (Free Tier)

### Email Service
- **Provider**: Resend
- **Free Tier**: 3,000 emails/month
- **Usage**: Transactional emails, password resets
- **Fallback**: SMTP with Coolify's built-in mail server

### Push Notifications
- **Provider**: OneSignal
- **Free Tier**: Unlimited notifications
- **Platforms**: iOS, Android, Web
- **Features**: Segmentation, scheduling, analytics

### Error Tracking
- **Provider**: GlitchTip (self-hosted Sentry alternative)
- **Deployment**: Runs on same VPS
- **Features**: Error tracking, performance monitoring
- **Cost**: $0 (self-hosted)

### Analytics
- **Provider**: Umami or Plausible (self-hosted)
- **Deployment**: Runs on same VPS
- **Features**: Privacy-focused analytics
- **Cost**: $0 (self-hosted)

### Monitoring
- **Provider**: Uptime Kuma (self-hosted)
- **Deployment**: Runs on same VPS
- **Features**: Uptime monitoring, status pages
- **Cost**: $0 (self-hosted)

## 🚀 Deployment Process

### 1. Initial VPS Setup
```bash
# Install Coolify
curl -fsSL https://get.coolify.io | bash

# Access Coolify dashboard
# https://your-vps-ip:8000
```

### 2. Domain Configuration
```bash
# Point these DNS records to your VPS IP:
A     @        -> VPS_IP  # Main domain
A     api      -> VPS_IP  # API subdomain
A     admin    -> VPS_IP  # Admin subdomain
A     storage  -> VPS_IP  # Storage subdomain
```

### 3. Deploy Services
1. Connect GitHub repository to Coolify
2. Configure environment variables
3. Deploy using Coolify's one-click deployment
4. Enable automatic SSL with Let's Encrypt

### 4. Database Initialization
```sql
-- Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgvector";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";
CREATE EXTENSION IF NOT EXISTS "citext";

-- Enable Row Level Security
ALTER DATABASE tripsync SET row_security = on;
```

## 🔒 Security Configuration

### SSL/TLS
- **Provider**: Let's Encrypt (via Coolify/Traefik)
- **Auto-renewal**: Enabled
- **Grade**: A+ SSL Labs rating

### Firewall Rules
```bash
# UFW configuration
ufw allow 22/tcp    # SSH
ufw allow 80/tcp    # HTTP
ufw allow 443/tcp   # HTTPS
ufw enable
```

### Backup Strategy
- **Database**: Daily backups to MinIO
- **Files**: Weekly backups to MinIO
- **Off-site**: Monthly export to external S3

## 📊 Scaling Strategy

### Vertical Scaling Path
1. **Starter** (Current): 2 vCPU, 4GB RAM ($7/month)
2. **Growth**: 4 vCPU, 8GB RAM ($14/month)
3. **Scale**: 8 vCPU, 16GB RAM ($28/month)

### Horizontal Scaling (When Needed)
- Add read replicas for PostgreSQL
- Implement Redis Cluster
- Use Coolify's load balancer features
- Consider managed services for specific bottlenecks

## 🔧 Monitoring & Observability

### Self-Hosted Stack
```yaml
monitoring:
  - service: Grafana
    purpose: Dashboards and visualization
  - service: Prometheus
    purpose: Metrics collection
  - service: Loki
    purpose: Log aggregation
  - service: Uptime Kuma
    purpose: Uptime monitoring
```

## 📝 Environment Variables

### Required Secrets
```env
# Database
DB_USER=tripsync
DB_PASSWORD=<generate-strong-password>

# Redis
REDIS_PASSWORD=<generate-strong-password>

# MinIO
MINIO_USER=admin
MINIO_PASSWORD=<generate-strong-password>

# Domain
DOMAIN=tripsync.app

# External Services
RESEND_API_KEY=<from-resend-dashboard>
ONESIGNAL_APP_ID=<from-onesignal>
ONESIGNAL_API_KEY=<from-onesignal>
```

## 🎯 Benefits of This Approach

### Cost Benefits
- 95% reduction in infrastructure costs
- No vendor lock-in
- Predictable monthly costs
- Free tier services for non-critical features

### Technical Benefits
- Full control over infrastructure
- Easy local development replication
- Single deployment target
- Simplified DevOps

### Operational Benefits
- One-click deployments via Coolify
- Automatic SSL certificates
- Built-in monitoring
- Easy rollbacks

## ⚠️ Important Notes

1. **This is the OFFICIAL infrastructure approach** - All other infrastructure documents should reference this
2. **Cloud services mentioned in other docs** are replaced by self-hosted alternatives
3. **Kubernetes/ECS references** are replaced by Docker Compose on Coolify
4. **Managed database references** are replaced by self-hosted PostgreSQL
5. **CDN requirements** can be added later with Cloudflare free tier if needed

## 📚 Related Documentation

- [Database Schemas](./17-database-schemas.md) - Uses PostgreSQL features
- [API Architecture](./12-backend-services-architecture.md) - Adapted for single-server deployment
- [DevOps & CI/CD](./28-devops-cicd-architecture.md) - Simplified for Coolify
- [Monitoring](./10-monitoring-observability.md) - Self-hosted alternatives