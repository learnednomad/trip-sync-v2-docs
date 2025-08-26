# Rollback Procedures Guide

## Overview

This guide provides comprehensive rollback procedures for Trip Sync v2 deployed on Coolify infrastructure. Every deployment must have a clear rollback path to minimize downtime and data loss.

## Rollback Decision Matrix

### When to Rollback

| Severity | Indicators | Decision Time | Action |
|----------|-----------|---------------|--------|
| **Critical** | >50% errors, data corruption, security breach | Immediate | Automatic rollback |
| **High** | >20% errors, key features broken | 5 minutes | Manual rollback |
| **Medium** | >5% errors, degraded performance | 15 minutes | Evaluate options |
| **Low** | Minor issues, cosmetic bugs | Next deploy | Forward fix |

## 1. Coolify-Specific Rollback

### 1.1 Application Rollback

```bash
# List all deployments
coolify deployment list --app trip-sync-api

# Rollback to previous version
coolify deployment rollback --app trip-sync-api --version {previous-version}

# Or rollback to specific deployment
coolify deployment rollback --app trip-sync-api --deployment-id {deployment-id}

# Emergency rollback (immediate, skips health checks)
coolify deployment rollback --app trip-sync-api --emergency
```

### 1.2 Docker Image Rollback

```yaml
# docker-compose.rollback.yml
version: '3.8'

services:
  api:
    image: trip-sync-api:${ROLLBACK_VERSION:-previous}
    environment:
      ROLLBACK_MODE: "true"
      
  worker:
    image: trip-sync-worker:${ROLLBACK_VERSION:-previous}
    environment:
      ROLLBACK_MODE: "true"
```

```bash
# Execute rollback
ROLLBACK_VERSION=v1.2.3 docker-compose -f docker-compose.rollback.yml up -d

# Verify rollback
docker-compose ps
docker-compose logs --tail=100 api
```

### 1.3 Environment Variable Rollback

```bash
# Backup current environment
coolify env export --app trip-sync-api > env.backup.$(date +%Y%m%d_%H%M%S).json

# Restore previous environment
coolify env import --app trip-sync-api < env.backup.20240825_120000.json

# Restart with restored environment
coolify app restart --app trip-sync-api
```

## 2. Database Rollback Procedures

### 2.1 PostgreSQL Migration Rollback

```sql
-- Every migration must have a corresponding rollback
-- migrations/001_create_trips_table.up.sql
CREATE TABLE trips (
  id UUID PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

-- migrations/001_create_trips_table.down.sql
DROP TABLE IF EXISTS trips CASCADE;
```

```bash
# Prisma migration rollback
pnpm prisma migrate resolve --rolled-back {migration-name}

# Manual rollback with backup
pg_dump -h localhost -U postgres tripsync > backup_$(date +%Y%m%d_%H%M%S).sql
psql -h localhost -U postgres tripsync < rollback_scripts/rollback_to_v1.sql

# Point-in-time recovery
pg_restore -h localhost -U postgres -d tripsync_restore -t "2024-08-25 10:00:00" backup.dump
```

### 2.2 Data Preservation Strategy

```typescript
// packages/api/src/rollback/data-preservation.ts
export class DataPreservation {
  async beforeMigration(): Promise<void> {
    // Create shadow tables
    await this.db.$executeRaw`
      CREATE TABLE trips_backup AS SELECT * FROM trips;
      CREATE TABLE bookings_backup AS SELECT * FROM bookings;
    `;
    
    // Log migration start
    await this.auditLog.record({
      action: 'MIGRATION_START',
      timestamp: new Date(),
      backup_tables: ['trips_backup', 'bookings_backup']
    });
  }

  async validateMigration(): Promise<boolean> {
    // Check data integrity
    const originalCount = await this.db.$queryRaw`
      SELECT COUNT(*) FROM trips_backup
    `;
    
    const newCount = await this.db.$queryRaw`
      SELECT COUNT(*) FROM trips
    `;
    
    return originalCount === newCount;
  }

  async rollbackData(): Promise<void> {
    await this.db.$transaction(async (tx) => {
      // Restore from backup
      await tx.$executeRaw`
        TRUNCATE trips CASCADE;
        INSERT INTO trips SELECT * FROM trips_backup;
      `;
      
      // Clean up backup
      await tx.$executeRaw`DROP TABLE trips_backup`;
    });
  }
}
```

### 2.3 Redis Cache Rollback

```typescript
// packages/api/src/rollback/cache-rollback.ts
export class CacheRollback {
  async clearNewCacheKeys(): Promise<void> {
    // Clear keys added during failed deployment
    const pattern = `v${process.env.FAILED_VERSION}:*`;
    const keys = await this.redis.keys(pattern);
    
    if (keys.length > 0) {
      await this.redis.del(...keys);
    }
  }

  async restoreCacheState(): Promise<void> {
    // Restore previous cache version markers
    await this.redis.set('app:version', process.env.ROLLBACK_VERSION);
    await this.redis.set('cache:version', process.env.ROLLBACK_VERSION);
    
    // Flush problematic cache segments
    await this.redis.eval(`
      local keys = redis.call('keys', ARGV[1])
      for i=1,#keys,5000 do
        redis.call('del', unpack(keys, i, math.min(i+4999, #keys)))
      end
    `, 0, 'session:*');
  }
}
```

## 3. Service-Specific Rollback

### 3.1 API Service Rollback

```yaml
# rollback/api-rollback.yml
steps:
  - name: "Disable new traffic"
    action: "update_load_balancer"
    config:
      service: "api"
      status: "draining"
      
  - name: "Wait for active requests"
    action: "wait"
    timeout: 30
    
  - name: "Switch to previous version"
    action: "deploy"
    config:
      image: "trip-sync-api:${PREVIOUS_VERSION}"
      
  - name: "Health check"
    action: "health_check"
    endpoints:
      - "/health"
      - "/api/v1/status"
      
  - name: "Enable traffic"
    action: "update_load_balancer"
    config:
      service: "api"
      status: "active"
```

### 3.2 Worker Service Rollback

```typescript
// packages/worker/src/rollback/graceful-rollback.ts
export class WorkerRollback {
  async initiateRollback(): Promise<void> {
    // Stop accepting new jobs
    await this.queue.pause();
    
    // Wait for current jobs to complete
    await this.waitForActiveJobs(timeout: 60000);
    
    // Save job state
    const activeJobs = await this.queue.getActive();
    await this.saveJobState(activeJobs);
    
    // Signal rollback ready
    await this.redis.set('worker:rollback:ready', 'true');
  }

  async completeRollback(): Promise<void> {
    // Restore job state with previous version
    const savedJobs = await this.loadJobState();
    
    // Re-queue with previous job processor version
    for (const job of savedJobs) {
      await this.queue.add(job.name, job.data, {
        ...job.opts,
        processorVersion: process.env.ROLLBACK_VERSION
      });
    }
    
    // Resume processing
    await this.queue.resume();
  }
}
```

### 3.3 WebSocket Service Rollback

```typescript
// packages/api/src/rollback/websocket-rollback.ts
export class WebSocketRollback {
  async gracefulRollback(): Promise<void> {
    // Notify connected clients
    this.io.emit('maintenance', {
      message: 'Service update in progress',
      reconnectIn: 30000
    });
    
    // Save connection state
    const connections = await this.saveConnectionState();
    
    // Graceful disconnect
    this.io.disconnectSockets(true);
    
    // Store state for new version
    await this.redis.set(
      'ws:connections:rollback',
      JSON.stringify(connections),
      'EX',
      300
    );
  }
}
```

## 4. Mobile App Rollback

### 4.1 EAS Update Rollback

```bash
# List all updates
eas update:list --branch production

# Rollback to previous update
eas update:rollback --branch production --update-group-id {previous-update-group}

# Emergency: Disable updates entirely
eas update:configure --disable

# Create hotfix branch
eas update:publish --branch hotfix --message "Emergency rollback to v1.2.3"
```

### 4.2 App Store Rollback

```yaml
# rollback/mobile-app-rollback.yml
ios_rollback:
  - step: "Pause phased release"
    action: "app_store_connect"
    command: "pause_phased_release"
    
  - step: "Submit previous version"
    action: "expedited_review"
    version: "${PREVIOUS_VERSION}"
    justification: "Critical bug affecting user data"
    
android_rollback:
  - step: "Halt rollout"
    action: "play_console"
    command: "halt_rollout"
    
  - step: "Increase previous version"
    action: "update_rollout"
    previous_version_percentage: 100
```

### 4.3 Feature Flag Rollback

```typescript
// trip-sync-mobile-v2/src/lib/feature-flags.ts
export class FeatureFlags {
  async emergencyDisable(feature: string): Promise<void> {
    // Immediately disable feature
    await this.storage.set(`feature:${feature}:enabled`, false);
    
    // Sync with remote
    await this.api.post('/api/feature-flags/disable', {
      feature,
      reason: 'emergency_rollback',
      timestamp: Date.now()
    });
    
    // Force app refresh
    this.eventEmitter.emit('feature:disabled', feature);
  }
}
```

## 5. Rollback Automation

### 5.1 Automated Rollback Triggers

```typescript
// packages/api/src/monitoring/auto-rollback.ts
export class AutoRollback {
  private readonly thresholds = {
    errorRate: 0.5,        // 50% error rate
    responseTime: 5000,    // 5 second response time
    availability: 0.95,    // 95% availability
    memoryUsage: 0.9      // 90% memory usage
  };

  async checkHealth(): Promise<void> {
    const metrics = await this.collectMetrics();
    
    if (metrics.errorRate > this.thresholds.errorRate) {
      await this.initiateRollback('High error rate detected');
    }
    
    if (metrics.responseTime > this.thresholds.responseTime) {
      await this.initiateRollback('Response time degradation');
    }
    
    if (metrics.availability < this.thresholds.availability) {
      await this.initiateRollback('Service availability below threshold');
    }
  }

  async initiateRollback(reason: string): Promise<void> {
    // Log rollback initiation
    this.logger.error('AUTO_ROLLBACK_INITIATED', { reason });
    
    // Execute rollback
    await this.executeRollback();
    
    // Notify team
    await this.notifyTeam(reason);
  }
}
```

### 5.2 Rollback Verification

```bash
#!/bin/bash
# scripts/verify-rollback.sh

echo "🔍 Verifying rollback completion..."

# Check service versions
API_VERSION=$(curl -s http://localhost:3000/version | jq -r '.version')
WORKER_VERSION=$(docker inspect trip-sync-worker | jq -r '.[0].Config.Labels.version')

if [ "$API_VERSION" != "$ROLLBACK_VERSION" ]; then
  echo "❌ API rollback failed: current=$API_VERSION, expected=$ROLLBACK_VERSION"
  exit 1
fi

# Verify database state
MIGRATION_STATUS=$(pnpm prisma migrate status --schema=./prisma/schema.prisma)
if echo "$MIGRATION_STATUS" | grep -q "Database schema is not up to date"; then
  echo "⚠️ Database schema mismatch detected"
fi

# Check error rates
ERROR_RATE=$(curl -s http://localhost:9090/api/v1/query?query=rate(http_requests_total{status=~"5.."}[5m]) | jq -r '.data.result[0].value[1]')
if (( $(echo "$ERROR_RATE > 0.01" | bc -l) )); then
  echo "⚠️ High error rate after rollback: $ERROR_RATE"
fi

echo "✅ Rollback verification complete"
```

## 6. Rollback Communication

### 6.1 Stakeholder Notification

```typescript
// packages/api/src/rollback/notifications.ts
export class RollbackNotification {
  async notifyStakeholders(rollback: RollbackEvent): Promise<void> {
    const message = this.formatMessage(rollback);
    
    // Notify different channels based on severity
    if (rollback.severity === 'critical') {
      await Promise.all([
        this.slack.send('#incidents', message),
        this.pagerDuty.trigger(message),
        this.email.sendToTeam(message),
        this.sms.sendToCTO(message)
      ]);
    }
    
    // Update status page
    await this.statusPage.createIncident({
      name: `Service Rollback: ${rollback.service}`,
      status: 'investigating',
      message: rollback.userFacingMessage
    });
  }

  formatMessage(rollback: RollbackEvent): string {
    return `
🔄 ROLLBACK INITIATED
Service: ${rollback.service}
Version: ${rollback.fromVersion} → ${rollback.toVersion}
Reason: ${rollback.reason}
Started: ${rollback.timestamp}
Impact: ${rollback.estimatedImpact}
    `;
  }
}
```

### 6.2 User Communication

```typescript
// In-app notification for mobile users
export const RollbackUserNotification = {
  title: "Temporary Service Update",
  message: "We're performing maintenance to ensure the best experience. Some features may be temporarily unavailable.",
  actions: [
    { text: "OK", style: "default" },
    { text: "More Info", url: "https://status.tripsync.com" }
  ]
};
```

## 7. Post-Rollback Procedures

### 7.1 Root Cause Analysis

```yaml
# rollback/post-rollback-rca.yml
rca_template:
  incident_details:
    - rollback_timestamp
    - affected_services
    - impact_duration
    - user_impact_count
    
  timeline:
    - deployment_start
    - first_error_detected
    - rollback_decision
    - rollback_complete
    
  root_cause:
    - immediate_cause
    - contributing_factors
    - missed_signals
    
  action_items:
    - immediate_fixes
    - process_improvements
    - monitoring_additions
```

### 7.2 Recovery Validation

```typescript
// packages/api/src/rollback/recovery-validation.ts
export class RecoveryValidation {
  async validateFullRecovery(): Promise<ValidationReport> {
    const checks = await Promise.all([
      this.checkDataIntegrity(),
      this.checkServiceHealth(),
      this.checkUserSessions(),
      this.checkBackgroundJobs(),
      this.checkCacheConsistency()
    ]);

    return {
      timestamp: new Date(),
      allChecksPassed: checks.every(c => c.passed),
      details: checks,
      recommendation: this.getRecommendation(checks)
    };
  }

  private async checkDataIntegrity(): Promise<Check> {
    // Verify no data loss during rollback
    const preRollbackCount = await this.getBackupCounts();
    const currentCount = await this.getCurrentCounts();
    
    return {
      name: 'Data Integrity',
      passed: this.compareCountsMatch(preRollbackCount, currentCount),
      details: { preRollbackCount, currentCount }
    };
  }
}
```

## 8. Rollback Runbook

### Quick Reference Commands

```bash
# 1. STOP - Prevent new traffic
coolify app pause --app trip-sync-api

# 2. ASSESS - Check current state
./scripts/assess-health.sh

# 3. BACKUP - Save current state
./scripts/backup-current-state.sh

# 4. ROLLBACK - Execute rollback
coolify deployment rollback --app trip-sync-api --emergency

# 5. VERIFY - Confirm rollback success
./scripts/verify-rollback.sh

# 6. RESTORE - Re-enable traffic
coolify app resume --app trip-sync-api

# 7. MONITOR - Watch for issues
./scripts/monitor-post-rollback.sh
```

### Emergency Contacts

```yaml
on_call:
  primary: "+1-XXX-XXX-XXXX"
  secondary: "+1-XXX-XXX-XXXX"
  
escalation:
  - level_1: "DevOps Team"
  - level_2: "Backend Lead"
  - level_3: "CTO"
  
external:
  coolify_support: "support@coolify.io"
  database_admin: "dba@company.com"
```

## Rollback Testing

### Monthly Rollback Drill

```yaml
rollback_drill:
  schedule: "First Tuesday of each month"
  environment: "staging"
  
  scenarios:
    - database_migration_failure
    - api_high_error_rate
    - worker_memory_leak
    - mobile_app_crash
    
  success_criteria:
    - rollback_time: "< 5 minutes"
    - data_integrity: "100%"
    - user_impact: "< 1%"
    
  documentation:
    - update_runbook
    - review_automation
    - train_new_team_members
```

## Cost Considerations

- **Backup Storage**: ~$2/month for daily PostgreSQL backups on Coolify
- **Monitoring**: Using open-source Prometheus/Grafana (no additional cost)
- **Rollback Automation**: Implemented with bash scripts and Node.js (no additional cost)
- **Total Additional Cost**: ~$2/month for backup storage