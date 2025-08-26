# Section 10: Monitoring & Observability

## 10.1 Observability Strategy

### Three Pillars of Observability
```yaml
metrics:
  purpose: "What is happening?"
  tools: [Prometheus, Grafana, CloudWatch]
  retention: 15 days (5m), 60 days (1h), 2 years (1d)
  
logs:
  purpose: "Why did it happen?"
  tools: [ELK Stack, CloudWatch Logs, Datadog]
  retention: 7 days (hot), 30 days (warm), 90 days (cold)
  
traces:
  purpose: "How did it happen?"
  tools: [Jaeger, AWS X-Ray, New Relic]
  retention: 7 days (detailed), 30 days (sampled)
```

### Observability Maturity Model
```typescript
enum ObservabilityLevel {
  BASIC = 1,      // Logs and basic metrics
  INTERMEDIATE = 2, // APM and custom metrics
  ADVANCED = 3,    // Distributed tracing
  EXPERT = 4       // ML-driven insights
}

export const observabilityStack = {
  [ObservabilityLevel.BASIC]: {
    metrics: ['CPU', 'Memory', 'Disk', 'Network'],
    logs: ['Application', 'System'],
    alerts: ['Service Down', 'High Error Rate']
  },
  [ObservabilityLevel.INTERMEDIATE]: {
    metrics: ['Business KPIs', 'Custom Metrics', 'SLIs'],
    logs: ['Structured Logging', 'Correlation IDs'],
    alerts: ['SLO Violations', 'Anomaly Detection']
  },
  [ObservabilityLevel.ADVANCED]: {
    metrics: ['Distributed Metrics', 'Service Mesh Metrics'],
    logs: ['Distributed Context', 'Event Sourcing'],
    traces: ['End-to-end Tracing', 'Performance Profiling'],
    alerts: ['Predictive Alerts', 'Composite Alerts']
  },
  [ObservabilityLevel.EXPERT]: {
    ml: ['Anomaly Detection', 'Root Cause Analysis'],
    automation: ['Self-healing', 'Auto-scaling'],
    insights: ['Business Impact Analysis', 'Cost Optimization']
  }
};
```

## 10.2 Metrics Collection

### Prometheus Configuration
```yaml
# prometheus.yml
global:
  scrape_interval: 15s
  evaluation_interval: 15s
  external_labels:
    cluster: 'production'
    region: 'us-east-1'

# Alerting
alerting:
  alertmanagers:
    - static_configs:
        - targets:
          - alertmanager:9093

# Rules
rule_files:
  - "alerts/*.yml"
  - "recording/*.yml"

# Scrape configurations
scrape_configs:
  # Node Exporter
  - job_name: 'node'
    static_configs:
      - targets: ['localhost:9100']
    
  # Application metrics
  - job_name: 'tripsync-api'
    kubernetes_sd_configs:
      - role: pod
        namespaces:
          names: ['production']
    relabel_configs:
      - source_labels: [__meta_kubernetes_pod_label_app]
        action: keep
        regex: tripsync-api
      - source_labels: [__meta_kubernetes_pod_name]
        target_label: pod
      - source_labels: [__meta_kubernetes_namespace]
        target_label: namespace
    
  # Database metrics
  - job_name: 'postgres'
    static_configs:
      - targets: ['postgres-exporter:9187']
    
  # Redis metrics
  - job_name: 'redis'
    static_configs:
      - targets: ['redis-exporter:9121']
```

### Custom Metrics Implementation
```typescript
// Metrics Collector
import { Registry, Counter, Histogram, Gauge, Summary } from 'prom-client';

export class MetricsCollector {
  private registry: Registry;
  
  // Business metrics
  private tripCreated: Counter;
  private expenseAdded: Counter;
  private paymentProcessed: Counter;
  private userRegistered: Counter;
  
  // Performance metrics
  private httpDuration: Histogram;
  private dbQueryDuration: Histogram;
  private cacheHitRate: Gauge;
  
  // System metrics
  private activeConnections: Gauge;
  private memoryUsage: Gauge;
  private eventLoopLag: Histogram;
  
  constructor() {
    this.registry = new Registry();
    
    // Initialize business metrics
    this.tripCreated = new Counter({
      name: 'tripsync_trips_created_total',
      help: 'Total number of trips created',
      labelNames: ['currency', 'status'],
      registers: [this.registry]
    });
    
    this.expenseAdded = new Counter({
      name: 'tripsync_expenses_added_total',
      help: 'Total number of expenses added',
      labelNames: ['category', 'currency'],
      registers: [this.registry]
    });
    
    this.paymentProcessed = new Counter({
      name: 'tripsync_payments_processed_total',
      help: 'Total number of payments processed',
      labelNames: ['method', 'status'],
      registers: [this.registry]
    });
    
    // Initialize performance metrics
    this.httpDuration = new Histogram({
      name: 'http_request_duration_seconds',
      help: 'Duration of HTTP requests in seconds',
      labelNames: ['method', 'route', 'status'],
      buckets: [0.1, 0.3, 0.5, 0.7, 1, 3, 5, 7, 10],
      registers: [this.registry]
    });
    
    this.dbQueryDuration = new Histogram({
      name: 'db_query_duration_seconds',
      help: 'Duration of database queries in seconds',
      labelNames: ['operation', 'table'],
      buckets: [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1],
      registers: [this.registry]
    });
    
    this.cacheHitRate = new Gauge({
      name: 'cache_hit_rate',
      help: 'Cache hit rate percentage',
      labelNames: ['cache_type'],
      registers: [this.registry]
    });
    
    // Collect default metrics
    this.collectDefaultMetrics();
  }
  
  // Middleware for HTTP metrics
  httpMetricsMiddleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      const start = Date.now();
      
      res.on('finish', () => {
        const duration = (Date.now() - start) / 1000;
        
        this.httpDuration
          .labels(req.method, req.route?.path || 'unknown', res.statusCode.toString())
          .observe(duration);
          
        // Track business metrics
        if (req.route?.path === '/api/trips' && req.method === 'POST' && res.statusCode === 201) {
          this.tripCreated.labels(req.body.currency, 'active').inc();
        }
      });
      
      next();
    };
  }
  
  // Database query metrics
  async trackQuery<T>(
    operation: string,
    table: string,
    query: () => Promise<T>
  ): Promise<T> {
    const timer = this.dbQueryDuration.labels(operation, table).startTimer();
    
    try {
      return await query();
    } finally {
      timer();
    }
  }
}

// RED Method Metrics (Rate, Errors, Duration)
export class REDMetrics {
  private rate = new Counter({
    name: 'requests_total',
    help: 'Total number of requests',
    labelNames: ['service', 'method', 'endpoint']
  });
  
  private errors = new Counter({
    name: 'errors_total',
    help: 'Total number of errors',
    labelNames: ['service', 'method', 'endpoint', 'error_type']
  });
  
  private duration = new Histogram({
    name: 'duration_seconds',
    help: 'Request duration in seconds',
    labelNames: ['service', 'method', 'endpoint'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5]
  });
  
  record(service: string, method: string, endpoint: string, status: 'success' | 'error', durationMs: number, errorType?: string) {
    this.rate.labels(service, method, endpoint).inc();
    
    if (status === 'error' && errorType) {
      this.errors.labels(service, method, endpoint, errorType).inc();
    }
    
    this.duration.labels(service, method, endpoint).observe(durationMs / 1000);
  }
}
```

## 10.3 Logging Architecture

### Structured Logging
```typescript
// Structured Logger
import winston from 'winston';
import { LoggingWinston } from '@google-cloud/logging-winston';

export class StructuredLogger {
  private logger: winston.Logger;
  
  constructor() {
    const loggingWinston = new LoggingWinston({
      projectId: process.env.GCP_PROJECT_ID,
      keyFilename: process.env.GCP_KEY_FILE,
      resource: {
        type: 'k8s_container',
        labels: {
          cluster_name: process.env.CLUSTER_NAME,
          namespace_name: process.env.NAMESPACE,
          pod_name: process.env.POD_NAME
        }
      }
    });
    
    this.logger = winston.createLogger({
      level: process.env.LOG_LEVEL || 'info',
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.errors({ stack: true }),
        winston.format.json()
      ),
      defaultMeta: {
        service: 'tripsync-api',
        version: process.env.APP_VERSION,
        environment: process.env.NODE_ENV
      },
      transports: [
        new winston.transports.Console({
          format: winston.format.combine(
            winston.format.colorize(),
            winston.format.simple()
          )
        }),
        loggingWinston
      ]
    });
  }
  
  // Correlation ID middleware
  correlationMiddleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      const correlationId = req.headers['x-correlation-id'] || uuidv4();
      
      // Attach to request
      req.correlationId = correlationId;
      
      // Add to response headers
      res.setHeader('X-Correlation-ID', correlationId);
      
      // Create child logger with correlation ID
      req.logger = this.logger.child({
        correlationId,
        userId: req.user?.id,
        requestId: uuidv4(),
        path: req.path,
        method: req.method
      });
      
      next();
    };
  }
  
  // Log with context
  logWithContext(level: string, message: string, context: any) {
    const enrichedContext = {
      ...context,
      timestamp: new Date().toISOString(),
      hostname: os.hostname(),
      pid: process.pid
    };
    
    // Add trace context if available
    if (global.tracer) {
      const span = global.tracer.getCurrentSpan();
      if (span) {
        enrichedContext.trace = {
          traceId: span.traceId,
          spanId: span.spanId,
          flags: span.traceFlags
        };
      }
    }
    
    this.logger.log(level, message, enrichedContext);
  }
}

// Log Aggregation Pipeline
export class LogAggregator {
  private elasticsearch: Client;
  private logBuffer: LogEntry[] = [];
  private flushInterval: NodeJS.Timeout;
  
  constructor() {
    this.elasticsearch = new Client({
      node: process.env.ELASTICSEARCH_URL,
      auth: {
        username: process.env.ELASTIC_USER,
        password: process.env.ELASTIC_PASSWORD
      }
    });
    
    // Flush logs every 5 seconds or when buffer is full
    this.flushInterval = setInterval(() => this.flush(), 5000);
  }
  
  async ingest(log: LogEntry) {
    this.logBuffer.push(log);
    
    if (this.logBuffer.length >= 100) {
      await this.flush();
    }
  }
  
  private async flush() {
    if (this.logBuffer.length === 0) return;
    
    const logs = [...this.logBuffer];
    this.logBuffer = [];
    
    const body = logs.flatMap(log => [
      { index: { _index: `logs-${log.service}-${this.getDateString()}` } },
      log
    ]);
    
    try {
      await this.elasticsearch.bulk({ body });
    } catch (error) {
      console.error('Failed to flush logs:', error);
      // Re-add to buffer for retry
      this.logBuffer.unshift(...logs);
    }
  }
}
```

## 10.4 Distributed Tracing

### OpenTelemetry Implementation
```typescript
// OpenTelemetry Setup
import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { Resource } from '@opentelemetry/resources';
import { SemanticResourceAttributes } from '@opentelemetry/semantic-conventions';
import { JaegerExporter } from '@opentelemetry/exporter-jaeger';
import { BatchSpanProcessor } from '@opentelemetry/sdk-trace-base';

export function initializeTracing() {
  const jaegerExporter = new JaegerExporter({
    endpoint: process.env.JAEGER_ENDPOINT || 'http://localhost:14268/api/traces',
    serviceName: 'tripsync-api'
  });
  
  const sdk = new NodeSDK({
    resource: new Resource({
      [SemanticResourceAttributes.SERVICE_NAME]: 'tripsync-api',
      [SemanticResourceAttributes.SERVICE_VERSION]: process.env.APP_VERSION,
      [SemanticResourceAttributes.DEPLOYMENT_ENVIRONMENT]: process.env.NODE_ENV
    }),
    spanProcessor: new BatchSpanProcessor(jaegerExporter, {
      maxQueueSize: 100,
      maxExportBatchSize: 10,
      scheduledDelayMillis: 500,
      exportTimeoutMillis: 30000
    }),
    instrumentations: [
      getNodeAutoInstrumentations({
        '@opentelemetry/instrumentation-fs': {
          enabled: false // Disable to reduce noise
        }
      })
    ]
  });
  
  sdk.start();
  
  return sdk;
}

// Custom Span Creation
import { trace, context, SpanKind, SpanStatusCode } from '@opentelemetry/api';

export class TracingService {
  private tracer = trace.getTracer('tripsync-api');
  
  async traceOperation<T>(
    name: string,
    operation: () => Promise<T>,
    attributes?: Record<string, any>
  ): Promise<T> {
    const span = this.tracer.startSpan(name, {
      kind: SpanKind.INTERNAL,
      attributes
    });
    
    return context.with(trace.setSpan(context.active(), span), async () => {
      try {
        const result = await operation();
        
        span.setStatus({ code: SpanStatusCode.OK });
        return result;
      } catch (error) {
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: error.message
        });
        
        span.recordException(error);
        throw error;
      } finally {
        span.end();
      }
    });
  }
  
  // Trace HTTP requests
  traceHttpMiddleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      const span = this.tracer.startSpan(`${req.method} ${req.path}`, {
        kind: SpanKind.SERVER,
        attributes: {
          'http.method': req.method,
          'http.url': req.url,
          'http.target': req.path,
          'http.host': req.hostname,
          'http.scheme': req.protocol,
          'http.user_agent': req.headers['user-agent'],
          'user.id': req.user?.id
        }
      });
      
      // Inject span context into request
      req.span = span;
      
      // Track response
      const originalEnd = res.end;
      res.end = function(...args) {
        span.setAttributes({
          'http.status_code': res.statusCode,
          'http.response_content_length': res.get('content-length')
        });
        
        if (res.statusCode >= 400) {
          span.setStatus({
            code: SpanStatusCode.ERROR,
            message: `HTTP ${res.statusCode}`
          });
        }
        
        span.end();
        originalEnd.apply(res, args);
      };
      
      context.with(trace.setSpan(context.active(), span), () => {
        next();
      });
    };
  }
}
```

## 10.5 Health Checks & Readiness

### Health Check Implementation
```typescript
// Health Check Service
export class HealthCheckService {
  private checks: Map<string, HealthCheck> = new Map();
  
  constructor() {
    this.registerDefaultChecks();
  }
  
  private registerDefaultChecks() {
    // Database health check
    this.register('database', async () => {
      try {
        await prisma.$queryRaw`SELECT 1`;
        return { status: 'healthy', latency: 0 };
      } catch (error) {
        return { status: 'unhealthy', error: error.message };
      }
    });
    
    // Redis health check
    this.register('redis', async () => {
      try {
        const start = Date.now();
        await redis.ping();
        return {
          status: 'healthy',
          latency: Date.now() - start
        };
      } catch (error) {
        return { status: 'unhealthy', error: error.message };
      }
    });
    
    // External service health check
    this.register('payment-gateway', async () => {
      try {
        const response = await axios.get('https://api.stripe.com/v1/health', {
          timeout: 5000
        });
        return {
          status: response.status === 200 ? 'healthy' : 'degraded'
        };
      } catch (error) {
        return { status: 'unhealthy', error: error.message };
      }
    });
    
    // Disk space check
    this.register('disk-space', async () => {
      const stats = await checkDiskSpace('/');
      const usagePercent = (stats.used / stats.total) * 100;
      
      if (usagePercent > 90) {
        return { status: 'unhealthy', usage: `${usagePercent.toFixed(2)}%` };
      } else if (usagePercent > 80) {
        return { status: 'degraded', usage: `${usagePercent.toFixed(2)}%` };
      }
      
      return { status: 'healthy', usage: `${usagePercent.toFixed(2)}%` };
    });
  }
  
  register(name: string, check: () => Promise<HealthStatus>) {
    this.checks.set(name, { name, check });
  }
  
  async checkHealth(): Promise<HealthReport> {
    const results = await Promise.allSettled(
      Array.from(this.checks.values()).map(async (check) => ({
        name: check.name,
        result: await check.check()
      }))
    );
    
    const checks = results.map(result => {
      if (result.status === 'fulfilled') {
        return result.value;
      }
      return {
        name: 'unknown',
        result: { status: 'unhealthy', error: result.reason }
      };
    });
    
    const overallStatus = this.calculateOverallStatus(checks);
    
    return {
      status: overallStatus,
      timestamp: new Date().toISOString(),
      version: process.env.APP_VERSION,
      checks
    };
  }
  
  private calculateOverallStatus(checks: any[]): HealthStatus {
    const hasUnhealthy = checks.some(c => c.result.status === 'unhealthy');
    const hasDegraded = checks.some(c => c.result.status === 'degraded');
    
    if (hasUnhealthy) return 'unhealthy';
    if (hasDegraded) return 'degraded';
    return 'healthy';
  }
}

// Kubernetes Probes
export const healthEndpoints = {
  // Liveness probe - is the application running?
  '/health/live': async (req: Request, res: Response) => {
    res.status(200).json({
      status: 'alive',
      timestamp: new Date().toISOString()
    });
  },
  
  // Readiness probe - is the application ready to serve traffic?
  '/health/ready': async (req: Request, res: Response) => {
    const health = await healthService.checkHealth();
    
    if (health.status === 'unhealthy') {
      res.status(503).json(health);
    } else {
      res.status(200).json(health);
    }
  },
  
  // Startup probe - has the application started successfully?
  '/health/startup': async (req: Request, res: Response) => {
    if (!applicationStarted) {
      res.status(503).json({
        status: 'starting',
        progress: startupProgress
      });
    } else {
      res.status(200).json({
        status: 'started',
        startupTime: startupDuration
      });
    }
  }
};
```

## 10.6 Alerting & Incident Management

### Alert Rules Configuration
```yaml
# alerts/application.yml
groups:
  - name: application
    interval: 30s
    rules:
      - alert: HighErrorRate
        expr: rate(http_requests_total{status=~"5.."}[5m]) > 0.05
        for: 2m
        labels:
          severity: critical
          team: backend
        annotations:
          summary: "High error rate on {{ $labels.instance }}"
          description: "Error rate is {{ $value }} errors per second"
          
      - alert: SlowResponseTime
        expr: histogram_quantile(0.95, http_request_duration_seconds) > 1
        for: 5m
        labels:
          severity: warning
          team: backend
        annotations:
          summary: "95th percentile response time > 1s"
          description: "Response time is {{ $value }} seconds"
          
      - alert: LowCacheHitRate
        expr: cache_hit_rate < 0.8
        for: 10m
        labels:
          severity: warning
          team: backend
        annotations:
          summary: "Cache hit rate below 80%"
          description: "Cache hit rate is {{ $value }}"

  - name: business
    interval: 1m
    rules:
      - alert: NoTripsCreated
        expr: increase(tripsync_trips_created_total[1h]) == 0
        for: 2h
        labels:
          severity: warning
          team: product
        annotations:
          summary: "No trips created in the last hour"
          description: "Check if there's an issue with trip creation"
          
      - alert: PaymentFailureRate
        expr: rate(tripsync_payments_processed_total{status="failed"}[1h]) > 0.1
        for: 15m
        labels:
          severity: critical
          team: payments
        annotations:
          summary: "High payment failure rate"
          description: "Payment failure rate is {{ $value }}"
```

### Incident Response Automation
```typescript
// Incident Manager
export class IncidentManager {
  private pagerDuty: PagerDutyClient;
  private slack: SlackClient;
  private jira: JiraClient;
  
  async handleAlert(alert: Alert): Promise<void> {
    // Determine incident severity
    const severity = this.calculateSeverity(alert);
    
    // Create incident
    const incident = await this.createIncident(alert, severity);
    
    // Route to appropriate team
    await this.routeIncident(incident);
    
    // Start automated remediation if available
    await this.attemptAutoRemediation(incident);
    
    // Set up monitoring
    await this.setupIncidentMonitoring(incident);
  }
  
  private async createIncident(alert: Alert, severity: Severity): Promise<Incident> {
    const incident: Incident = {
      id: uuidv4(),
      title: alert.annotations.summary,
      description: alert.annotations.description,
      severity,
      status: 'open',
      createdAt: new Date(),
      affectedServices: this.identifyAffectedServices(alert),
      metrics: await this.gatherMetrics(alert),
      logs: await this.gatherLogs(alert),
      traces: await this.gatherTraces(alert)
    };
    
    // Create PagerDuty incident for critical issues
    if (severity === 'critical') {
      const pdIncident = await this.pagerDuty.createIncident({
        title: incident.title,
        service_id: this.getServiceId(alert.labels.team),
        urgency: 'high',
        body: {
          type: 'incident_body',
          details: incident.description
        }
      });
      
      incident.pagerDutyId = pdIncident.id;
    }
    
    // Create JIRA ticket
    const ticket = await this.jira.createIssue({
      project: 'INC',
      summary: incident.title,
      description: this.formatIncidentDescription(incident),
      issuetype: 'Incident',
      priority: this.mapSeverityToPriority(severity),
      labels: ['incident', alert.labels.team]
    });
    
    incident.jiraKey = ticket.key;
    
    // Notify Slack
    await this.notifySlack(incident);
    
    return incident;
  }
  
  private async attemptAutoRemediation(incident: Incident): Promise<void> {
    const remediations: Record<string, () => Promise<void>> = {
      'HighMemoryUsage': async () => {
        await this.kubernetes.restartPods(incident.affectedServices);
      },
      'DatabaseConnectionPoolExhausted': async () => {
        await this.database.increaseConnectionPool();
      },
      'CacheConnectionFailed': async () => {
        await this.redis.reconnect();
      },
      'HighErrorRate': async () => {
        await this.deploymentManager.rollback();
      }
    };
    
    const remediation = remediations[incident.alertName];
    if (remediation) {
      try {
        await remediation();
        incident.remediationAttempted = true;
        incident.remediationStatus = 'success';
      } catch (error) {
        incident.remediationStatus = 'failed';
        incident.remediationError = error.message;
      }
    }
  }
}
```

## 10.7 Performance Profiling

### Continuous Profiling
```typescript
// CPU and Memory Profiling
import * as v8Profiler from 'v8-profiler-next';
import * as fs from 'fs';

export class ContinuousProfiler {
  private profileInterval: NodeJS.Timeout;
  private heapSnapshotInterval: NodeJS.Timeout;
  
  start() {
    // CPU profiling every 10 minutes
    this.profileInterval = setInterval(() => {
      this.takeCPUProfile();
    }, 600000);
    
    // Heap snapshot every hour
    this.heapSnapshotInterval = setInterval(() => {
      this.takeHeapSnapshot();
    }, 3600000);
    
    // Profile on high CPU usage
    this.monitorCPU();
  }
  
  private async takeCPUProfile() {
    const id = `cpu-${Date.now()}`;
    
    v8Profiler.startProfiling(id, true);
    
    setTimeout(() => {
      const profile = v8Profiler.stopProfiling(id);
      
      profile.export((error, result) => {
        if (!error) {
          // Upload to storage
          this.uploadProfile('cpu', result);
        }
        profile.delete();
      });
    }, 30000); // Profile for 30 seconds
  }
  
  private async takeHeapSnapshot() {
    const snapshot = v8Profiler.takeSnapshot();
    
    snapshot.export((error, result) => {
      if (!error) {
        // Upload to storage
        this.uploadProfile('heap', result);
      }
      snapshot.delete();
    });
  }
  
  private monitorCPU() {
    setInterval(() => {
      const usage = process.cpuUsage();
      const cpuPercent = (usage.user + usage.system) / 1000000 * 100;
      
      if (cpuPercent > 80) {
        this.takeCPUProfile();
      }
    }, 5000);
  }
  
  private async uploadProfile(type: string, data: string) {
    const filename = `${type}-${Date.now()}.json`;
    const buffer = Buffer.from(data);
    
    await s3.putObject({
      Bucket: 'tripsync-profiles',
      Key: `profiles/${filename}`,
      Body: buffer,
      ContentType: 'application/json'
    }).promise();
  }
}

// Async Profiling
import asyncHooks from 'async_hooks';

export class AsyncProfiler {
  private asyncResources = new Map<number, AsyncResource>();
  
  start() {
    const hook = asyncHooks.createHook({
      init: (asyncId, type, triggerAsyncId, resource) => {
        this.asyncResources.set(asyncId, {
          id: asyncId,
          type,
          triggerId: triggerAsyncId,
          startTime: Date.now(),
          stack: new Error().stack
        });
      },
      
      destroy: (asyncId) => {
        const resource = this.asyncResources.get(asyncId);
        if (resource) {
          const duration = Date.now() - resource.startTime;
          
          if (duration > 1000) {
            // Log slow async operations
            logger.warn('Slow async operation', {
              type: resource.type,
              duration,
              stack: resource.stack
            });
          }
          
          this.asyncResources.delete(asyncId);
        }
      }
    });
    
    hook.enable();
  }
}
```

## 10.8 Business Intelligence Dashboard

### Dashboard Configuration
```typescript
// Grafana Dashboard as Code
export const dashboardConfig = {
  uid: 'tripsync-overview',
  title: 'TripSync Overview',
  panels: [
    {
      id: 1,
      title: 'Request Rate',
      type: 'graph',
      targets: [{
        expr: 'sum(rate(http_requests_total[5m])) by (method)',
        legendFormat: '{{method}}'
      }],
      gridPos: { h: 8, w: 12, x: 0, y: 0 }
    },
    {
      id: 2,
      title: 'Error Rate',
      type: 'graph',
      targets: [{
        expr: 'sum(rate(http_requests_total{status=~"5.."}[5m]))',
        legendFormat: 'Errors'
      }],
      gridPos: { h: 8, w: 12, x: 12, y: 0 }
    },
    {
      id: 3,
      title: 'Response Time (p95)',
      type: 'graph',
      targets: [{
        expr: 'histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m]))',
        legendFormat: 'p95'
      }],
      gridPos: { h: 8, w: 12, x: 0, y: 8 }
    },
    {
      id: 4,
      title: 'Active Users',
      type: 'stat',
      targets: [{
        expr: 'count(increase(user_activity_total[5m]) > 0)',
        legendFormat: 'Active Users'
      }],
      gridPos: { h: 4, w: 6, x: 12, y: 8 }
    },
    {
      id: 5,
      title: 'Trips Created Today',
      type: 'stat',
      targets: [{
        expr: 'increase(tripsync_trips_created_total[1d])',
        legendFormat: 'Trips'
      }],
      gridPos: { h: 4, w: 6, x: 18, y: 8 }
    },
    {
      id: 6,
      title: 'Database Connections',
      type: 'graph',
      targets: [{
        expr: 'pg_stat_activity_count',
        legendFormat: 'Connections'
      }],
      gridPos: { h: 8, w: 12, x: 0, y: 16 }
    },
    {
      id: 7,
      title: 'Cache Hit Rate',
      type: 'gauge',
      targets: [{
        expr: 'cache_hit_rate',
        legendFormat: 'Hit Rate'
      }],
      gridPos: { h: 8, w: 6, x: 12, y: 16 }
    },
    {
      id: 8,
      title: 'Payment Success Rate',
      type: 'gauge',
      targets: [{
        expr: 'sum(rate(tripsync_payments_processed_total{status="success"}[1h])) / sum(rate(tripsync_payments_processed_total[1h]))',
        legendFormat: 'Success Rate'
      }],
      gridPos: { h: 8, w: 6, x: 18, y: 16 }
    }
  ]
};

// Real-time Metrics Stream
export class MetricsStream {
  private ws: WebSocketServer;
  
  constructor() {
    this.ws = new WebSocketServer({ port: 8081 });
    
    this.ws.on('connection', (socket) => {
      const interval = setInterval(async () => {
        const metrics = await this.collectRealTimeMetrics();
        socket.send(JSON.stringify(metrics));
      }, 1000);
      
      socket.on('close', () => {
        clearInterval(interval);
      });
    });
  }
  
  private async collectRealTimeMetrics() {
    return {
      timestamp: Date.now(),
      requests: await this.getRequestRate(),
      errors: await this.getErrorRate(),
      responseTime: await this.getResponseTime(),
      activeUsers: await this.getActiveUsers(),
      cpu: process.cpuUsage(),
      memory: process.memoryUsage()
    };
  }
}
```

## 10.9 SLI/SLO Monitoring

### Service Level Indicators
```typescript
// SLI Definitions
export const SLIs = {
  availability: {
    name: 'API Availability',
    query: 'sum(rate(http_requests_total{status!~"5.."}[5m])) / sum(rate(http_requests_total[5m]))',
    unit: 'ratio'
  },
  latency: {
    name: 'Request Latency',
    query: 'histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m]))',
    unit: 'seconds'
  },
  errorRate: {
    name: 'Error Rate',
    query: 'sum(rate(http_requests_total{status=~"5.."}[5m])) / sum(rate(http_requests_total[5m]))',
    unit: 'ratio'
  },
  throughput: {
    name: 'Request Throughput',
    query: 'sum(rate(http_requests_total[5m]))',
    unit: 'requests/sec'
  }
};

// SLO Monitoring
export class SLOMonitor {
  private slos: SLO[] = [
    {
      name: 'API Availability',
      sli: 'availability',
      target: 0.999,  // 99.9%
      window: '30d'
    },
    {
      name: 'Request Latency',
      sli: 'latency',
      target: 0.5,    // 500ms
      window: '7d'
    },
    {
      name: 'Error Budget',
      sli: 'errorRate',
      target: 0.001,  // 0.1%
      window: '30d'
    }
  ];
  
  async checkSLOs(): Promise<SLOStatus[]> {
    const results: SLOStatus[] = [];
    
    for (const slo of this.slos) {
      const current = await this.querySLI(slo.sli, slo.window);
      const budget = this.calculateErrorBudget(slo, current);
      
      results.push({
        name: slo.name,
        target: slo.target,
        current,
        budgetRemaining: budget,
        status: current >= slo.target ? 'meeting' : 'violation',
        burnRate: this.calculateBurnRate(slo, current)
      });
    }
    
    return results;
  }
  
  private calculateErrorBudget(slo: SLO, current: number): number {
    const totalBudget = 1 - slo.target;
    const consumed = 1 - current;
    return Math.max(0, (totalBudget - consumed) / totalBudget);
  }
  
  private calculateBurnRate(slo: SLO, current: number): number {
    const targetErrorRate = 1 - slo.target;
    const actualErrorRate = 1 - current;
    return actualErrorRate / targetErrorRate;
  }
}
```

## 10.10 Synthetic Monitoring

### Synthetic Tests
```typescript
// Synthetic Monitoring
export class SyntheticMonitor {
  private tests: SyntheticTest[] = [];
  
  constructor() {
    this.registerTests();
    this.startMonitoring();
  }
  
  private registerTests() {
    // User journey test
    this.tests.push({
      name: 'User Journey - Create Trip',
      interval: 300000, // 5 minutes
      locations: ['us-east-1', 'eu-west-1', 'ap-southeast-1'],
      test: async () => {
        const client = new APIClient();
        
        // Login
        const loginStart = Date.now();
        const auth = await client.login('synthetic@test.com', 'password');
        metrics.histogram('synthetic.login.duration', Date.now() - loginStart);
        
        // Create trip
        const createStart = Date.now();
        const trip = await client.createTrip({
          title: 'Synthetic Test Trip',
          startDate: new Date(),
          endDate: new Date(Date.now() + 86400000)
        });
        metrics.histogram('synthetic.create_trip.duration', Date.now() - createStart);
        
        // Add expense
        const expenseStart = Date.now();
        await client.addExpense(trip.id, {
          title: 'Test Expense',
          amount: 100,
          category: 'test'
        });
        metrics.histogram('synthetic.add_expense.duration', Date.now() - expenseStart);
        
        // Cleanup
        await client.deleteTrip(trip.id);
        
        return { success: true };
      }
    });
    
    // API availability test
    this.tests.push({
      name: 'API Health Check',
      interval: 60000, // 1 minute
      locations: ['us-east-1', 'eu-west-1'],
      test: async () => {
        const response = await axios.get('https://api.tripsync.com/health', {
          timeout: 5000
        });
        
        if (response.status !== 200) {
          throw new Error(`Health check failed: ${response.status}`);
        }
        
        return { success: true, latency: response.headers['x-response-time'] };
      }
    });
  }
  
  private startMonitoring() {
    for (const test of this.tests) {
      setInterval(async () => {
        for (const location of test.locations) {
          await this.runTest(test, location);
        }
      }, test.interval);
    }
  }
  
  private async runTest(test: SyntheticTest, location: string) {
    const startTime = Date.now();
    
    try {
      const result = await test.test();
      
      metrics.histogram('synthetic.test.duration', Date.now() - startTime, {
        test: test.name,
        location,
        status: 'success'
      });
      
      logger.info('Synthetic test passed', {
        test: test.name,
        location,
        duration: Date.now() - startTime,
        result
      });
    } catch (error) {
      metrics.increment('synthetic.test.failure', {
        test: test.name,
        location
      });
      
      logger.error('Synthetic test failed', {
        test: test.name,
        location,
        error: error.message,
        duration: Date.now() - startTime
      });
      
      // Alert on failure
      await this.alertOnFailure(test, location, error);
    }
  }
}
```