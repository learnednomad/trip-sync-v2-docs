# Monitoring & Observability Setup Guide

## Overview

This guide implements a comprehensive monitoring and observability stack for Trip Sync v2 using self-hosted open-source solutions on Coolify, achieving enterprise-grade monitoring at zero cost.

## Monitoring Stack Architecture

```
┌─────────────────────────────────────────────┐
│            Application Layer                │
│         (Instrumented Services)             │
└────────────────┬────────────────────────────┘
                 │
┌────────────────▼────────────────────────────┐
│           Metrics Collection                │
│         Prometheus (Pull Model)             │
└────────────────┬────────────────────────────┘
                 │
┌────────────────▼────────────────────────────┐
│              Log Aggregation                │
│            Loki (Like Prometheus)           │
└────────────────┬────────────────────────────┘
                 │
┌────────────────▼────────────────────────────┐
│              Visualization                  │
│                 Grafana                     │
└────────────────┬────────────────────────────┘
                 │
┌────────────────▼────────────────────────────┐
│          Alerting & Incidents               │
│         AlertManager + Uptime Kuma          │
└─────────────────────────────────────────────┘
```

## Self-Hosted Monitoring Stack

### 1. Docker Compose Configuration for Coolify

```yaml
# monitoring-stack.yml
version: '3.8'

services:
  # Prometheus - Metrics Collection
  prometheus:
    image: prom/prometheus:latest
    container_name: prometheus
    volumes:
      - ./prometheus/prometheus.yml:/etc/prometheus/prometheus.yml
      - prometheus_data:/prometheus
    command:
      - '--config.file=/etc/prometheus/prometheus.yml'
      - '--storage.tsdb.path=/prometheus'
      - '--web.console.libraries=/usr/share/prometheus/console_libraries'
      - '--web.console.templates=/usr/share/prometheus/consoles'
      - '--storage.tsdb.retention.time=30d'
      - '--web.enable-lifecycle'
    ports:
      - "9090:9090"
    labels:
      - coolify.managed=true
      - traefik.enable=true
      - traefik.http.routers.prometheus.rule=Host(`metrics.${DOMAIN}`)
    restart: unless-stopped

  # Grafana - Visualization
  grafana:
    image: grafana/grafana:latest
    container_name: grafana
    volumes:
      - grafana_data:/var/lib/grafana
      - ./grafana/provisioning:/etc/grafana/provisioning
    environment:
      - GF_SECURITY_ADMIN_USER=${GRAFANA_USER:-admin}
      - GF_SECURITY_ADMIN_PASSWORD=${GRAFANA_PASSWORD}
      - GF_INSTALL_PLUGINS=grafana-piechart-panel,redis-datasource
      - GF_SERVER_ROOT_URL=https://monitor.${DOMAIN}
    ports:
      - "3000:3000"
    labels:
      - coolify.managed=true
      - traefik.enable=true
      - traefik.http.routers.grafana.rule=Host(`monitor.${DOMAIN}`)
    restart: unless-stopped

  # Loki - Log Aggregation
  loki:
    image: grafana/loki:latest
    container_name: loki
    ports:
      - "3100:3100"
    volumes:
      - ./loki/loki-config.yml:/etc/loki/local-config.yaml
      - loki_data:/loki
    command: -config.file=/etc/loki/local-config.yaml
    labels:
      - coolify.managed=true
    restart: unless-stopped

  # Promtail - Log Shipper
  promtail:
    image: grafana/promtail:latest
    container_name: promtail
    volumes:
      - /var/log:/var/log:ro
      - /var/lib/docker/containers:/var/lib/docker/containers:ro
      - ./promtail/promtail-config.yml:/etc/promtail/config.yml
    command: -config.file=/etc/promtail/config.yml
    depends_on:
      - loki
    restart: unless-stopped

  # AlertManager - Alert Management
  alertmanager:
    image: prom/alertmanager:latest
    container_name: alertmanager
    volumes:
      - ./alertmanager/alertmanager.yml:/etc/alertmanager/alertmanager.yml
      - alertmanager_data:/alertmanager
    command:
      - '--config.file=/etc/alertmanager/alertmanager.yml'
      - '--storage.path=/alertmanager'
    ports:
      - "9093:9093"
    labels:
      - coolify.managed=true
      - traefik.enable=true
      - traefik.http.routers.alertmanager.rule=Host(`alerts.${DOMAIN}`)
    restart: unless-stopped

  # Node Exporter - System Metrics
  node-exporter:
    image: prom/node-exporter:latest
    container_name: node-exporter
    volumes:
      - /proc:/host/proc:ro
      - /sys:/host/sys:ro
      - /:/rootfs:ro
    command:
      - '--path.procfs=/host/proc'
      - '--path.sysfs=/host/sys'
      - '--collector.filesystem.mount-points-exclude=^/(sys|proc|dev|host|etc)($$|/)'
    ports:
      - "9100:9100"
    restart: unless-stopped

  # Postgres Exporter - Database Metrics
  postgres-exporter:
    image: prometheuscommunity/postgres-exporter:latest
    container_name: postgres-exporter
    environment:
      DATA_SOURCE_NAME: "postgresql://${DB_USER}:${DB_PASSWORD}@postgres:5432/${DB_NAME}?sslmode=disable"
    ports:
      - "9187:9187"
    restart: unless-stopped

  # Redis Exporter - Cache Metrics
  redis-exporter:
    image: oliver006/redis_exporter:latest
    container_name: redis-exporter
    environment:
      REDIS_ADDR: "redis:6379"
      REDIS_PASSWORD: ${REDIS_PASSWORD}
    ports:
      - "9121:9121"
    restart: unless-stopped

  # Uptime Kuma - Uptime Monitoring
  uptime-kuma:
    image: louislam/uptime-kuma:latest
    container_name: uptime-kuma
    volumes:
      - uptime_kuma_data:/app/data
    ports:
      - "3001:3001"
    labels:
      - coolify.managed=true
      - traefik.enable=true
      - traefik.http.routers.uptime.rule=Host(`status.${DOMAIN}`)
    restart: unless-stopped

  # GlitchTip - Error Tracking (Sentry Alternative)
  glitchtip:
    image: glitchtip/glitchtip:latest
    container_name: glitchtip
    environment:
      DATABASE_URL: postgresql://${DB_USER}:${DB_PASSWORD}@postgres:5432/glitchtip
      SECRET_KEY: ${GLITCHTIP_SECRET_KEY}
      PORT: 8000
      EMAIL_URL: smtp://${SMTP_USER}:${SMTP_PASSWORD}@${SMTP_HOST}:${SMTP_PORT}
      DEFAULT_FROM_EMAIL: errors@${DOMAIN}
      CELERY_WORKER_AUTOSCALE: "1,3"
    ports:
      - "8000:8000"
    labels:
      - coolify.managed=true
      - traefik.enable=true
      - traefik.http.routers.glitchtip.rule=Host(`errors.${DOMAIN}`)
    restart: unless-stopped

volumes:
  prometheus_data:
  grafana_data:
  loki_data:
  alertmanager_data:
  uptime_kuma_data:
```

### 2. Prometheus Configuration

```yaml
# prometheus/prometheus.yml
global:
  scrape_interval: 15s
  evaluation_interval: 15s
  external_labels:
    monitor: 'trip-sync-monitor'

alerting:
  alertmanagers:
    - static_configs:
        - targets: ['alertmanager:9093']

rule_files:
  - 'alerts/*.yml'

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

  # PostgreSQL Metrics
  - job_name: 'postgresql'
    static_configs:
      - targets: ['postgres-exporter:9187']

  # Redis Metrics
  - job_name: 'redis'
    static_configs:
      - targets: ['redis-exporter:9121']

  # Prometheus Self-Monitoring
  - job_name: 'prometheus'
    static_configs:
      - targets: ['localhost:9090']

  # Grafana Metrics
  - job_name: 'grafana'
    static_configs:
      - targets: ['grafana:3000']
```

### 3. Alert Rules Configuration

```yaml
# prometheus/alerts/application.yml
groups:
  - name: application
    interval: 30s
    rules:
      # High Error Rate
      - alert: HighErrorRate
        expr: rate(http_requests_total{status=~"5.."}[5m]) > 0.05
        for: 5m
        labels:
          severity: critical
        annotations:
          summary: "High error rate detected"
          description: "Error rate is {{ $value }} errors per second"

      # API Latency
      - alert: HighAPILatency
        expr: histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m])) > 1
        for: 10m
        labels:
          severity: warning
        annotations:
          summary: "High API latency"
          description: "95th percentile latency is {{ $value }}s"

      # Database Connection Pool
      - alert: DatabaseConnectionPoolExhausted
        expr: pg_stat_database_numbackends / pg_settings_max_connections > 0.8
        for: 5m
        labels:
          severity: critical
        annotations:
          summary: "Database connection pool near exhaustion"
          description: "{{ $value | humanizePercentage }} of connections used"

      # Memory Usage
      - alert: HighMemoryUsage
        expr: (node_memory_MemTotal_bytes - node_memory_MemAvailable_bytes) / node_memory_MemTotal_bytes > 0.9
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "High memory usage"
          description: "Memory usage is {{ $value | humanizePercentage }}"

      # Disk Space
      - alert: LowDiskSpace
        expr: node_filesystem_avail_bytes{mountpoint="/"} / node_filesystem_size_bytes{mountpoint="/"} < 0.1
        for: 5m
        labels:
          severity: critical
        annotations:
          summary: "Low disk space"
          description: "Only {{ $value | humanizePercentage }} disk space remaining"
```

## Application Instrumentation

### 1. OpenTelemetry Setup

```typescript
// packages/api/src/infrastructure/telemetry/tracing.ts

import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { Resource } from '@opentelemetry/resources';
import { SemanticResourceAttributes } from '@opentelemetry/semantic-conventions';
import { PrometheusExporter } from '@opentelemetry/exporter-prometheus';
import { MeterProvider, PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { JaegerExporter } from '@opentelemetry/exporter-jaeger';
import { BatchSpanProcessor } from '@opentelemetry/sdk-trace-base';

export function initializeTelemetry() {
  // Resource configuration
  const resource = Resource.default().merge(
    new Resource({
      [SemanticResourceAttributes.SERVICE_NAME]: 'trip-sync-api',
      [SemanticResourceAttributes.SERVICE_VERSION]: process.env.APP_VERSION || '1.0.0',
      environment: process.env.NODE_ENV || 'development',
    })
  );

  // Prometheus metrics exporter
  const prometheusExporter = new PrometheusExporter(
    {
      port: 9464,
      endpoint: '/metrics',
    },
    () => {
      console.log('Prometheus metrics server started on port 9464');
    }
  );

  // Jaeger tracing exporter (optional)
  const jaegerExporter = new JaegerExporter({
    endpoint: 'http://localhost:14268/api/traces',
  });

  // Configure SDK
  const sdk = new NodeSDK({
    resource,
    instrumentations: [
      getNodeAutoInstrumentations({
        '@opentelemetry/instrumentation-fs': {
          enabled: false, // Disable fs to reduce noise
        },
      }),
    ],
    spanProcessor: new BatchSpanProcessor(jaegerExporter),
  });

  // Initialize SDK
  sdk.start()
    .then(() => console.log('Telemetry initialized'))
    .catch((error) => console.error('Error initializing telemetry', error));

  // Graceful shutdown
  process.on('SIGTERM', () => {
    sdk.shutdown()
      .then(() => console.log('Telemetry terminated'))
      .catch((error) => console.error('Error terminating telemetry', error))
      .finally(() => process.exit(0));
  });
}
```

### 2. Custom Metrics Implementation

```typescript
// packages/api/src/infrastructure/metrics/metrics.service.ts

import { injectable } from 'inversify';
import * as promClient from 'prom-client';

@injectable()
export class MetricsService {
  private register: promClient.Registry;
  
  // HTTP Metrics
  private httpRequestDuration: promClient.Histogram;
  private httpRequestTotal: promClient.Counter;
  
  // Business Metrics
  private tripsCreated: promClient.Counter;
  private activeUsers: promClient.Gauge;
  private expenseTotal: promClient.Counter;
  private tripParticipants: promClient.Histogram;
  
  // Database Metrics
  private dbQueryDuration: promClient.Histogram;
  private dbConnectionPool: promClient.Gauge;
  
  // Cache Metrics
  private cacheHits: promClient.Counter;
  private cacheMisses: promClient.Counter;

  constructor() {
    this.register = new promClient.Registry();
    
    // Collect default metrics
    promClient.collectDefaultMetrics({ register: this.register });
    
    this.initializeMetrics();
  }

  private initializeMetrics() {
    // HTTP Metrics
    this.httpRequestDuration = new promClient.Histogram({
      name: 'http_request_duration_seconds',
      help: 'Duration of HTTP requests in seconds',
      labelNames: ['method', 'route', 'status'],
      buckets: [0.1, 0.3, 0.5, 0.7, 1, 3, 5, 7, 10],
      registers: [this.register]
    });

    this.httpRequestTotal = new promClient.Counter({
      name: 'http_requests_total',
      help: 'Total number of HTTP requests',
      labelNames: ['method', 'route', 'status'],
      registers: [this.register]
    });

    // Business Metrics
    this.tripsCreated = new promClient.Counter({
      name: 'trips_created_total',
      help: 'Total number of trips created',
      labelNames: ['status'],
      registers: [this.register]
    });

    this.activeUsers = new promClient.Gauge({
      name: 'active_users',
      help: 'Number of active users',
      labelNames: ['timeframe'],
      registers: [this.register]
    });

    this.expenseTotal = new promClient.Counter({
      name: 'expenses_total',
      help: 'Total expenses amount',
      labelNames: ['currency'],
      registers: [this.register]
    });

    this.tripParticipants = new promClient.Histogram({
      name: 'trip_participants',
      help: 'Number of participants per trip',
      buckets: [1, 2, 3, 5, 10, 20, 50],
      registers: [this.register]
    });

    // Database Metrics
    this.dbQueryDuration = new promClient.Histogram({
      name: 'db_query_duration_seconds',
      help: 'Database query duration',
      labelNames: ['operation', 'table'],
      buckets: [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1],
      registers: [this.register]
    });

    this.dbConnectionPool = new promClient.Gauge({
      name: 'db_connection_pool_size',
      help: 'Database connection pool metrics',
      labelNames: ['state'],
      registers: [this.register]
    });

    // Cache Metrics
    this.cacheHits = new promClient.Counter({
      name: 'cache_hits_total',
      help: 'Total cache hits',
      labelNames: ['cache_name'],
      registers: [this.register]
    });

    this.cacheMisses = new promClient.Counter({
      name: 'cache_misses_total',
      help: 'Total cache misses',
      labelNames: ['cache_name'],
      registers: [this.register]
    });
  }

  // HTTP Metrics Methods
  recordHttpRequest(method: string, route: string, status: number, duration: number) {
    this.httpRequestDuration.observe(
      { method, route, status: status.toString() },
      duration / 1000
    );
    this.httpRequestTotal.inc({ method, route, status: status.toString() });
  }

  // Business Metrics Methods
  recordTripCreated(status: string = 'success') {
    this.tripsCreated.inc({ status });
  }

  setActiveUsers(count: number, timeframe: string = '24h') {
    this.activeUsers.set({ timeframe }, count);
  }

  recordExpense(amount: number, currency: string = 'USD') {
    this.expenseTotal.inc({ currency }, amount);
  }

  recordTripParticipants(count: number) {
    this.tripParticipants.observe(count);
  }

  // Database Metrics Methods
  recordDbQuery(operation: string, table: string, duration: number) {
    this.dbQueryDuration.observe(
      { operation, table },
      duration / 1000
    );
  }

  setDbConnectionPool(active: number, idle: number, waiting: number) {
    this.dbConnectionPool.set({ state: 'active' }, active);
    this.dbConnectionPool.set({ state: 'idle' }, idle);
    this.dbConnectionPool.set({ state: 'waiting' }, waiting);
  }

  // Cache Metrics Methods
  recordCacheHit(cacheName: string = 'default') {
    this.cacheHits.inc({ cache_name: cacheName });
  }

  recordCacheMiss(cacheName: string = 'default') {
    this.cacheMisses.inc({ cache_name: cacheName });
  }

  // Get metrics for Prometheus
  async getMetrics(): Promise<string> {
    return this.register.metrics();
  }

  // Get content type for Prometheus
  getContentType(): string {
    return this.register.contentType;
  }
}
```

### 3. Middleware for Metrics Collection

```typescript
// packages/api/src/middleware/metrics.middleware.ts

import { Context, Next } from 'hono';
import { MetricsService } from '@/infrastructure/metrics/metrics.service';

export function metricsMiddleware(metrics: MetricsService) {
  return async (c: Context, next: Next) => {
    const start = Date.now();
    
    // Extract route pattern
    const route = c.req.routePath || c.req.path;
    const method = c.req.method;

    try {
      await next();
    } finally {
      const duration = Date.now() - start;
      const status = c.res.status;
      
      // Record HTTP metrics
      metrics.recordHttpRequest(method, route, status, duration);
    }
  };
}

// Metrics endpoint
export function metricsEndpoint(metrics: MetricsService) {
  return async (c: Context) => {
    const metricsData = await metrics.getMetrics();
    return c.text(metricsData, 200, {
      'Content-Type': metrics.getContentType()
    });
  };
}
```

## Logging Implementation

### 1. Structured Logging with Winston

```typescript
// packages/api/src/infrastructure/logging/logger.ts

import winston from 'winston';
import { injectable } from 'inversify';

@injectable()
export class Logger {
  private logger: winston.Logger;

  constructor() {
    const logFormat = winston.format.combine(
      winston.format.timestamp(),
      winston.format.errors({ stack: true }),
      winston.format.json()
    );

    this.logger = winston.createLogger({
      level: process.env.LOG_LEVEL || 'info',
      format: logFormat,
      defaultMeta: {
        service: 'trip-sync-api',
        environment: process.env.NODE_ENV,
        version: process.env.APP_VERSION
      },
      transports: [
        // Console transport
        new winston.transports.Console({
          format: winston.format.combine(
            winston.format.colorize(),
            winston.format.simple()
          )
        }),
        
        // File transport for errors
        new winston.transports.File({
          filename: '/var/log/trip-sync/error.log',
          level: 'error',
          maxsize: 5242880, // 5MB
          maxFiles: 5
        }),
        
        // File transport for all logs
        new winston.transports.File({
          filename: '/var/log/trip-sync/combined.log',
          maxsize: 5242880, // 5MB
          maxFiles: 5
        })
      ]
    });

    // Add Loki transport for centralized logging
    if (process.env.LOKI_URL) {
      const LokiTransport = require('winston-loki');
      this.logger.add(new LokiTransport({
        host: process.env.LOKI_URL,
        labels: {
          app: 'trip-sync-api',
          environment: process.env.NODE_ENV
        },
        batching: true,
        interval: 5
      }));
    }
  }

  info(message: string, meta?: any) {
    this.logger.info(message, meta);
  }

  error(message: string, error?: Error | any, meta?: any) {
    this.logger.error(message, {
      ...meta,
      error: error?.message,
      stack: error?.stack
    });
  }

  warn(message: string, meta?: any) {
    this.logger.warn(message, meta);
  }

  debug(message: string, meta?: any) {
    this.logger.debug(message, meta);
  }

  // Structured logging for specific events
  logHttpRequest(req: any, res: any, duration: number) {
    this.info('HTTP Request', {
      method: req.method,
      url: req.url,
      status: res.statusCode,
      duration,
      userAgent: req.headers['user-agent'],
      ip: req.ip
    });
  }

  logDatabaseQuery(query: string, duration: number, error?: Error) {
    if (error) {
      this.error('Database query failed', error, {
        query,
        duration
      });
    } else {
      this.debug('Database query executed', {
        query,
        duration
      });
    }
  }

  logBusinessEvent(event: string, data: any) {
    this.info(`Business Event: ${event}`, {
      event,
      data,
      timestamp: new Date().toISOString()
    });
  }
}
```

### 2. Error Tracking with GlitchTip

```typescript
// packages/api/src/infrastructure/error-tracking/glitchtip.ts

import * as Sentry from '@sentry/node';
import { injectable } from 'inversify';

@injectable()
export class ErrorTracking {
  constructor() {
    if (process.env.GLITCHTIP_DSN) {
      Sentry.init({
        dsn: process.env.GLITCHTIP_DSN,
        environment: process.env.NODE_ENV,
        integrations: [
          new Sentry.Integrations.Http({ tracing: true }),
          new Sentry.Integrations.Postgres(),
        ],
        tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
        beforeSend(event, hint) {
          // Filter out sensitive data
          if (event.request?.cookies) {
            delete event.request.cookies;
          }
          if (event.request?.headers) {
            delete event.request.headers.authorization;
          }
          return event;
        }
      });
    }
  }

  captureException(error: Error, context?: any) {
    Sentry.captureException(error, {
      extra: context
    });
  }

  captureMessage(message: string, level: Sentry.SeverityLevel = 'info') {
    Sentry.captureMessage(message, level);
  }

  setUser(user: { id: string; email?: string; username?: string }) {
    Sentry.setUser(user);
  }

  addBreadcrumb(breadcrumb: {
    message: string;
    category?: string;
    level?: Sentry.SeverityLevel;
    data?: any;
  }) {
    Sentry.addBreadcrumb(breadcrumb);
  }

  startTransaction(name: string, op: string) {
    return Sentry.startTransaction({ name, op });
  }
}
```

## Health Checks and Readiness Probes

```typescript
// packages/api/src/infrastructure/health/health.controller.ts

import { Context } from 'hono';
import { injectable, inject } from 'inversify';
import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';
import { TYPES } from '@/infrastructure/di/types';

@injectable()
export class HealthController {
  constructor(
    @inject(TYPES.PrismaClient) private prisma: PrismaClient,
    @inject(TYPES.RedisClient) private redis: Redis
  ) {}

  // Liveness probe - is the service running?
  async liveness(c: Context) {
    return c.json({
      status: 'ok',
      timestamp: new Date().toISOString()
    });
  }

  // Readiness probe - is the service ready to accept traffic?
  async readiness(c: Context) {
    const checks = await Promise.allSettled([
      this.checkDatabase(),
      this.checkRedis(),
      this.checkDiskSpace(),
      this.checkMemory()
    ]);

    const results = checks.map((check, index) => {
      const name = ['database', 'redis', 'disk', 'memory'][index];
      return {
        name,
        status: check.status === 'fulfilled' ? 'healthy' : 'unhealthy',
        ...(check.status === 'rejected' && { error: check.reason.message })
      };
    });

    const allHealthy = results.every(r => r.status === 'healthy');

    return c.json({
      status: allHealthy ? 'ready' : 'not_ready',
      checks: results,
      timestamp: new Date().toISOString()
    }, allHealthy ? 200 : 503);
  }

  private async checkDatabase(): Promise<void> {
    await this.prisma.$queryRaw`SELECT 1`;
  }

  private async checkRedis(): Promise<void> {
    const result = await this.redis.ping();
    if (result !== 'PONG') {
      throw new Error('Redis ping failed');
    }
  }

  private async checkDiskSpace(): Promise<void> {
    const { execSync } = require('child_process');
    const output = execSync('df -h /').toString();
    const lines = output.split('\n');
    const usage = parseInt(lines[1].split(/\s+/)[4]);
    
    if (usage > 90) {
      throw new Error(`Disk usage critical: ${usage}%`);
    }
  }

  private async checkMemory(): Promise<void> {
    const used = process.memoryUsage();
    const limit = 500 * 1024 * 1024; // 500MB limit
    
    if (used.heapUsed > limit) {
      throw new Error(`Memory usage high: ${Math.round(used.heapUsed / 1024 / 1024)}MB`);
    }
  }
}
```

## Grafana Dashboard Configuration

```json
{
  "dashboard": {
    "title": "Trip Sync v2 Monitoring",
    "panels": [
      {
        "title": "Request Rate",
        "targets": [
          {
            "expr": "rate(http_requests_total[5m])",
            "legendFormat": "{{method}} {{route}}"
          }
        ]
      },
      {
        "title": "Response Time (p95)",
        "targets": [
          {
            "expr": "histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m]))"
          }
        ]
      },
      {
        "title": "Error Rate",
        "targets": [
          {
            "expr": "rate(http_requests_total{status=~\"5..\"}[5m])"
          }
        ]
      },
      {
        "title": "Active Users",
        "targets": [
          {
            "expr": "active_users"
          }
        ]
      },
      {
        "title": "Database Connections",
        "targets": [
          {
            "expr": "db_connection_pool_size"
          }
        ]
      },
      {
        "title": "Cache Hit Rate",
        "targets": [
          {
            "expr": "rate(cache_hits_total[5m]) / (rate(cache_hits_total[5m]) + rate(cache_misses_total[5m]))"
          }
        ]
      }
    ]
  }
}
```

## Alerting Configuration

```yaml
# alertmanager/alertmanager.yml
global:
  resolve_timeout: 5m

route:
  group_by: ['alertname', 'cluster', 'service']
  group_wait: 10s
  group_interval: 10s
  repeat_interval: 12h
  receiver: 'default'
  
  routes:
  - match:
      severity: critical
    receiver: 'pagerduty'
    continue: true
  
  - match:
      severity: warning
    receiver: 'slack'

receivers:
- name: 'default'
  webhook_configs:
  - url: 'http://localhost:5001/webhook'

- name: 'slack'
  slack_configs:
  - api_url: '${SLACK_WEBHOOK_URL}'
    channel: '#alerts'
    title: 'Trip Sync Alert'

- name: 'pagerduty'
  pagerduty_configs:
  - service_key: '${PAGERDUTY_SERVICE_KEY}'
```

## Best Practices

1. **Instrument Everything**: Add metrics to all critical paths
2. **Structured Logging**: Use JSON format for easy parsing
3. **Correlation IDs**: Track requests across services
4. **Alert Fatigue**: Only alert on actionable issues
5. **Dashboard Design**: One dashboard per service/domain
6. **Log Retention**: 30 days hot, 90 days cold storage
7. **Metric Cardinality**: Avoid high-cardinality labels

## Next Steps

1. Set up distributed tracing with Jaeger
2. Implement SLI/SLO monitoring
3. Create runbooks for common incidents
4. Set up automated performance regression detection
5. Implement chaos engineering tests