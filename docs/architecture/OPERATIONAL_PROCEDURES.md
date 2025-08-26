# Operational Procedures Guide

## Table of Contents
1. [Deployment Pipeline](#deployment-pipeline)
2. [Rollback Procedures](#rollback-procedures)
3. [Monitoring & Alerting](#monitoring--alerting)
4. [Performance Monitoring](#performance-monitoring)
5. [Testing Implementation](#testing-implementation)
6. [Wave Orchestration System](#wave-orchestration-system)

## Deployment Pipeline

### Overview
Trip Sync v2 uses a multi-stage deployment pipeline with automated testing and gradual rollout.

### Deployment Environments

```yaml
environments:
  development:
    url: https://dev.tripsync.app
    database: supabase-dev
    auto_deploy: true
    branch: develop
    
  staging:
    url: https://staging.tripsync.app
    database: supabase-staging
    auto_deploy: true
    branch: staging
    approval: automatic
    
  production:
    url: https://tripsync.app
    database: supabase-prod
    auto_deploy: false
    branch: main
    approval: manual
```

### CI/CD Pipeline (GitHub Actions)

#### Mobile App Deployment

```yaml
# .github/workflows/mobile-deploy.yml
name: Mobile Deployment

on:
  push:
    branches: [main, staging, develop]
    paths:
      - 'trip-sync-mobile-v2/**'

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
      - run: pnpm install
      - run: pnpm test:ci
      - run: pnpm lint
      - run: pnpm type-check

  build:
    needs: test
    runs-on: ubuntu-latest
    strategy:
      matrix:
        platform: [ios, android]
        env: [development, staging, production]
    steps:
      - uses: expo/expo-github-action@v8
      - run: eas build --platform ${{ matrix.platform }} --profile ${{ matrix.env }}
      
  deploy:
    needs: build
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    steps:
      - run: eas submit --platform all --profile production
```

#### Backend API Deployment

```yaml
# .github/workflows/api-deploy.yml
name: API Deployment

on:
  push:
    branches: [main, staging]
    paths:
      - 'trip-sync-saas-v2/apps/api/**'

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: pnpm install
      - run: pnpm test:api
      - run: pnpm prisma migrate deploy --preview-feature
      
  deploy:
    needs: test
    runs-on: ubuntu-latest
    steps:
      - name: Deploy to Coolify
        run: |
          curl -X POST ${{ secrets.COOLIFY_WEBHOOK }} \
            -H "Authorization: Bearer ${{ secrets.COOLIFY_TOKEN }}" \
            -d '{"branch": "${{ github.ref_name }}"}'
```

### Deployment Checklist

```markdown
## Pre-Deployment
- [ ] All tests passing
- [ ] Code review approved
- [ ] Database migrations reviewed
- [ ] Performance benchmarks met
- [ ] Security scan completed
- [ ] Documentation updated

## Deployment
- [ ] Create deployment tag
- [ ] Run database migrations
- [ ] Deploy backend services
- [ ] Deploy web application
- [ ] Submit mobile builds
- [ ] Verify health checks

## Post-Deployment
- [ ] Smoke tests passing
- [ ] Monitor error rates
- [ ] Check performance metrics
- [ ] Verify feature flags
- [ ] Update status page
- [ ] Notify stakeholders
```

## Rollback Procedures

### Automated Rollback Triggers

```typescript
// monitoring/rollback-triggers.ts
export const rollbackTriggers = {
  errorRate: {
    threshold: 0.05, // 5% error rate
    duration: 300,   // 5 minutes
    action: 'automatic_rollback'
  },
  responseTime: {
    p95: 2000,       // 2 seconds
    duration: 300,   // 5 minutes
    action: 'alert_then_rollback'
  },
  healthCheck: {
    failures: 3,
    duration: 60,    // 1 minute
    action: 'immediate_rollback'
  }
};
```

### Manual Rollback Process

#### 1. Backend API Rollback
```bash
#!/bin/bash
# scripts/rollback-api.sh

# Get previous deployment
PREV_VERSION=$(git tag | grep -E '^api-v' | sort -V | tail -2 | head -1)

# Rollback database if needed
prisma migrate resolve --rolled-back $MIGRATION_ID

# Deploy previous version
git checkout $PREV_VERSION
coolify deploy --app=api --tag=$PREV_VERSION

# Verify rollback
curl -f https://api.tripsync.com/health || exit 1
```

#### 2. Web Application Rollback
```bash
#!/bin/bash
# scripts/rollback-web.sh

# Vercel automatic rollback
vercel rollback --project=trip-sync-web

# Or manual rollback
vercel deploy --prod --force $PREVIOUS_DEPLOYMENT_URL
```

#### 3. Mobile App Rollback
```bash
#!/bin/bash
# scripts/rollback-mobile.sh

# Cannot rollback app store releases
# Use feature flags for emergency disable
curl -X POST https://api.tripsync.com/features/disable \
  -d '{"feature": "problematic_feature"}'

# Or push hotfix OTA update
eas update --branch=hotfix --message="Emergency fix"
```

### Rollback Communication

```typescript
// utils/rollback-notification.ts
export async function notifyRollback(reason: string) {
  // Notify team
  await slack.send({
    channel: '#deployments',
    text: `🔴 Rollback initiated: ${reason}`,
    urgency: 'high'
  });
  
  // Update status page
  await statusPage.createIncident({
    title: 'Service Disruption',
    status: 'investigating',
    affected: ['API', 'Web App']
  });
  
  // Log for audit
  await audit.log({
    event: 'rollback',
    reason,
    timestamp: new Date(),
    initiator: process.env.USER
  });
}
```

## Monitoring & Alerting

### Stack Overview

```yaml
monitoring_stack:
  application:
    - service: Sentry
      purpose: Error tracking & performance
      tier: Pro
    - service: PostHog
      purpose: Product analytics
      tier: Scale
      
  infrastructure:
    - service: Coolify
      purpose: Container monitoring
      builtin: true
    - service: Upstash
      purpose: Redis monitoring
      builtin: true
      
  synthetic:
    - service: Checkly
      purpose: API monitoring
      checks: 50/month
    - service: Pingdom
      purpose: Uptime monitoring
      checks: 10 endpoints
```

### Sentry Configuration

```typescript
// lib/monitoring/sentry.ts
import * as Sentry from '@sentry/node';

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV,
  
  tracesSampleRate: 
    process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
  
  profilesSampleRate: 0.1,
  
  integrations: [
    new Sentry.Integrations.Http({ tracing: true }),
    new Sentry.Integrations.Postgres({ tracing: true }),
    new Sentry.Integrations.Redis(),
    new ProfilingIntegration(),
  ],
  
  beforeSend(event, hint) {
    // Scrub sensitive data
    if (event.request?.cookies) {
      delete event.request.cookies;
    }
    return event;
  },
});
```

### Alert Rules

```yaml
alert_rules:
  critical:
    - name: API Down
      condition: health_check_failed > 2
      channels: [pagerduty, slack]
      
    - name: Database Connection Lost
      condition: db_connections == 0
      channels: [pagerduty, slack, email]
      
    - name: High Error Rate
      condition: error_rate > 0.05
      duration: 5m
      channels: [slack, email]
      
  warning:
    - name: Slow Response Time
      condition: p95_response_time > 1000ms
      duration: 10m
      channels: [slack]
      
    - name: Memory Usage High
      condition: memory_usage > 80%
      duration: 15m
      channels: [slack]
      
    - name: Queue Backlog
      condition: queue_size > 1000
      channels: [slack]
```

## Performance Monitoring

### Mobile App Performance

```typescript
// mobile/lib/performance.ts
import analytics from '@react-native-firebase/analytics';
import perf from '@react-native-firebase/perf';

export class PerformanceMonitor {
  private traces = new Map<string, FirebasePerformanceTypes.Trace>();
  
  async startTrace(name: string) {
    const trace = await perf().startTrace(name);
    this.traces.set(name, trace);
    return trace;
  }
  
  async stopTrace(name: string, metrics?: Record<string, number>) {
    const trace = this.traces.get(name);
    if (!trace) return;
    
    // Add custom metrics
    if (metrics) {
      Object.entries(metrics).forEach(([key, value]) => {
        trace.putMetric(key, value);
      });
    }
    
    await trace.stop();
    this.traces.delete(name);
  }
  
  // Screen load monitoring
  async measureScreenLoad(screenName: string) {
    const trace = await this.startTrace(`screen_load_${screenName}`);
    
    return {
      markInteractive: () => trace.putMetric('time_to_interactive', Date.now()),
      markContentLoaded: () => trace.putMetric('content_loaded', Date.now()),
      complete: () => this.stopTrace(`screen_load_${screenName}`)
    };
  }
  
  // API call monitoring
  async measureApiCall(endpoint: string, method: string) {
    const trace = await this.startTrace(`api_${method}_${endpoint}`);
    
    return {
      setResponseSize: (bytes: number) => trace.putMetric('response_size', bytes),
      setStatusCode: (code: number) => trace.putMetric('status_code', code),
      complete: () => this.stopTrace(`api_${method}_${endpoint}`)
    };
  }
}
```

### Web Performance Monitoring

```typescript
// web/lib/performance.ts
export class WebVitals {
  static init() {
    // Core Web Vitals
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.entryType === 'largest-contentful-paint') {
          analytics.track('LCP', {
            value: entry.startTime,
            url: window.location.href
          });
        }
      }
    }).observe({ entryTypes: ['largest-contentful-paint'] });
    
    // First Input Delay
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const fid = entry.processingStart - entry.startTime;
        analytics.track('FID', {
          value: fid,
          eventType: entry.name
        });
      }
    }).observe({ entryTypes: ['first-input'] });
    
    // Cumulative Layout Shift
    let cls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) {
          cls += entry.value;
        }
      }
      analytics.track('CLS', { value: cls });
    }).observe({ entryTypes: ['layout-shift'] });
  }
}
```

## Testing Implementation

### Testing Strategy Overview

```yaml
testing_pyramid:
  unit_tests: 60%
    tools: [Jest, React Testing Library]
    target: Business logic, utilities, hooks
    
  integration_tests: 30%
    tools: [Jest, Supertest, Prisma]
    target: API endpoints, database operations
    
  e2e_tests: 10%
    tools: [Maestro (mobile), Playwright (web)]
    target: Critical user journeys
```

### Mobile Testing (Maestro)

```yaml
# .maestro/auth-flow.yaml
appId: com.tripsync.app
---
- launchApp:
    clearState: true
    
- assertVisible: "Welcome to Trip Sync"

- tapOn: "Sign In"

- inputText:
    id: "email-input"
    text: "test@example.com"
    
- inputText:
    id: "password-input"
    text: "Test123!"
    
- tapOn: "Continue"

- waitForAnimationToEnd

- assertVisible:
    id: "dashboard-screen"
    timeout: 5000
```

### Web Testing (Playwright)

```typescript
// e2e/trip-creation.spec.ts
import { test, expect } from '@playwright/test';

test.describe('Trip Creation Flow', () => {
  test('should create a new trip', async ({ page }) => {
    // Login
    await page.goto('/login');
    await page.fill('[name="email"]', 'test@example.com');
    await page.fill('[name="password"]', 'Test123!');
    await page.click('button[type="submit"]');
    
    // Navigate to trips
    await page.waitForURL('/dashboard');
    await page.click('text="Create Trip"');
    
    // Fill trip details
    await page.fill('[name="destination"]', 'Paris, France');
    await page.fill('[name="startDate"]', '2024-06-01');
    await page.fill('[name="endDate"]', '2024-06-10');
    
    // Submit
    await page.click('button[type="submit"]');
    
    // Verify
    await expect(page).toHaveURL(/\/trips\/[a-zA-Z0-9]+/);
    await expect(page.locator('h1')).toContainText('Paris, France');
  });
});
```

### API Testing

```typescript
// __tests__/api/trips.test.ts
import { createMockApp } from '../utils/mock-app';
import { prismaMock } from '../utils/prisma-mock';

describe('Trips API', () => {
  let app: HonoApp;
  
  beforeEach(() => {
    app = createMockApp();
  });
  
  test('POST /trips creates a new trip', async () => {
    const tripData = {
      destination: 'Tokyo',
      startDate: '2024-07-01',
      endDate: '2024-07-15'
    };
    
    prismaMock.trip.create.mockResolvedValue({
      id: 'trip-123',
      ...tripData,
      ownerId: 'user-123'
    });
    
    const response = await app.request('/trips', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer valid-token'
      },
      body: JSON.stringify(tripData)
    });
    
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.data.destination).toBe('Tokyo');
  });
});
```

## Wave Orchestration System

### Overview
The Wave Orchestration System is a multi-stage execution pattern for complex operations that require progressive enhancement and compound intelligence.

### Wave Architecture

```typescript
// lib/wave-orchestration/types.ts
export interface WaveConfiguration {
  name: string;
  stages: WaveStage[];
  strategy: 'progressive' | 'systematic' | 'adaptive' | 'enterprise';
  validation: boolean;
  maxWaves: number;
  autoTrigger: WaveTrigger;
}

export interface WaveStage {
  id: string;
  type: 'analysis' | 'planning' | 'implementation' | 'validation';
  agents: string[];
  dependencies: string[];
  outputs: string[];
  successCriteria: Criteria[];
}

export interface WaveTrigger {
  complexity: number;  // 0.0 - 1.0
  fileCount: number;
  operationTypes: number;
  domains: string[];
}
```

### Wave Implementation

```typescript
// lib/wave-orchestration/orchestrator.ts
export class WaveOrchestrator {
  private waves: Map<string, Wave> = new Map();
  
  async executeWave(config: WaveConfiguration, context: Context) {
    const wave = new Wave(config);
    this.waves.set(wave.id, wave);
    
    try {
      // Stage 1: Analysis
      const analysis = await this.runStage(wave.stages[0], context);
      
      // Stage 2: Planning
      const plan = await this.runStage(wave.stages[1], {
        ...context,
        analysis
      });
      
      // Stage 3: Implementation
      const implementation = await this.runStage(wave.stages[2], {
        ...context,
        analysis,
        plan
      });
      
      // Stage 4: Validation
      const validation = await this.runStage(wave.stages[3], {
        ...context,
        analysis,
        plan,
        implementation
      });
      
      return {
        success: validation.passed,
        results: { analysis, plan, implementation, validation },
        metrics: wave.getMetrics()
      };
    } catch (error) {
      await this.rollbackWave(wave.id);
      throw error;
    }
  }
  
  private async runStage(stage: WaveStage, context: Context) {
    // Check dependencies
    for (const dep of stage.dependencies) {
      if (!context[dep]) {
        throw new Error(`Missing dependency: ${dep}`);
      }
    }
    
    // Execute agents in parallel
    const results = await Promise.all(
      stage.agents.map(agent => 
        this.executeAgent(agent, context)
      )
    );
    
    // Validate success criteria
    for (const criteria of stage.successCriteria) {
      if (!this.validateCriteria(criteria, results)) {
        throw new Error(`Stage ${stage.id} failed: ${criteria.name}`);
      }
    }
    
    return this.aggregateResults(results);
  }
}
```

### Wave Strategies

```typescript
// lib/wave-orchestration/strategies.ts
export const waveStrategies = {
  progressive: {
    description: 'Incremental enhancement with feedback loops',
    stages: ['assess', 'enhance', 'validate', 'iterate'],
    bestFor: ['performance optimization', 'quality improvement']
  },
  
  systematic: {
    description: 'Methodical analysis and implementation',
    stages: ['analyze', 'design', 'implement', 'verify'],
    bestFor: ['large refactoring', 'architecture changes']
  },
  
  adaptive: {
    description: 'Dynamic configuration based on context',
    stages: ['discover', 'adapt', 'execute', 'optimize'],
    bestFor: ['unknown complexity', 'exploratory tasks']
  },
  
  enterprise: {
    description: 'Large-scale orchestration with checkpoints',
    stages: ['survey', 'plan', 'coordinate', 'deploy', 'monitor'],
    bestFor: ['100+ files', 'system-wide changes']
  }
};
```

### Auto-Activation Rules

```typescript
// lib/wave-orchestration/auto-trigger.ts
export class WaveAutoTrigger {
  static shouldTriggerWave(context: AnalysisContext): boolean {
    const score = this.calculateComplexityScore(context);
    
    return (
      score.complexity >= 0.7 &&
      score.fileCount > 20 &&
      score.operationTypes > 2
    );
  }
  
  private static calculateComplexityScore(context: AnalysisContext) {
    return {
      complexity: this.assessComplexity(context),
      fileCount: context.files.length,
      operationTypes: new Set(context.operations).size,
      domains: this.identifyDomains(context)
    };
  }
  
  static selectStrategy(context: AnalysisContext): WaveStrategy {
    const { domains, operations, scale } = context;
    
    if (scale > 100) return 'enterprise';
    if (domains.includes('security')) return 'systematic';
    if (operations.includes('optimize')) return 'progressive';
    
    return 'adaptive';
  }
}
```

---

*This document provides the complete operational procedures for Trip Sync v2. It should be reviewed and updated regularly as the system evolves.*