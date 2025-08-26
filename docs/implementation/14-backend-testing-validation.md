# Backend Testing & Validation Guide for Brownfield Development

## Overview

This guide provides comprehensive testing strategies for the Trip Sync v2 backend to ensure existing functionality is preserved while adding new features. Focused on brownfield development where breaking changes must be avoided.

## Testing Philosophy for Brownfield

### Core Principles

1. **Never Break Existing Functionality** - Every change must be validated against current behavior
2. **Test Before and After** - Capture baseline behavior before changes
3. **Incremental Validation** - Test each small change immediately
4. **Automated Regression** - Continuous validation of existing features
5. **Production Parity** - Test environment must mirror production exactly

## 1. Pre-Development Validation

### 1.1 Baseline Test Creation

```typescript
// packages/api/src/__tests__/baseline/capture-baseline.ts
import { describe, it, expect, beforeAll } from '@jest/globals';
import { BaselineCapture } from '../../testing/baseline-capture';

describe('Baseline API Behavior', () => {
  let baseline: BaselineCapture;

  beforeAll(async () => {
    baseline = new BaselineCapture();
    await baseline.initialize();
  });

  it('should capture all existing endpoints', async () => {
    const endpoints = await baseline.discoverEndpoints();
    
    // Record all existing endpoints
    for (const endpoint of endpoints) {
      const response = await baseline.captureResponse(endpoint);
      
      await baseline.save({
        endpoint,
        method: endpoint.method,
        response: {
          status: response.status,
          headers: response.headers,
          body: response.body,
          timing: response.timing
        }
      });
    }

    expect(endpoints.length).toBeGreaterThan(0);
  });

  it('should capture database schema', async () => {
    const schema = await baseline.captureDatabaseSchema();
    await baseline.saveSchema(schema);
    
    expect(schema.tables).toBeDefined();
    expect(schema.indexes).toBeDefined();
    expect(schema.constraints).toBeDefined();
  });

  it('should capture Redis keys patterns', async () => {
    const patterns = await baseline.captureRedisPatterns();
    await baseline.saveRedisPatterns(patterns);
    
    expect(patterns.keyPatterns).toBeDefined();
    expect(patterns.ttlSettings).toBeDefined();
  });
});
```

### 1.2 Baseline Comparison Framework

```typescript
// packages/api/src/testing/baseline-validator.ts
export class BaselineValidator {
  private baseline: BaselineData;
  private tolerance = {
    responseTime: 1.2, // 20% slower is acceptable
    errorRate: 0.01,   // 1% error rate increase acceptable
  };

  async validateAgainstBaseline(
    endpoint: string,
    currentResponse: APIResponse
  ): Promise<ValidationResult> {
    const baselineResponse = await this.baseline.getResponse(endpoint);
    
    const validation = {
      endpoint,
      passed: true,
      issues: [] as ValidationIssue[]
    };

    // Check response structure
    if (!this.isStructureCompatible(baselineResponse, currentResponse)) {
      validation.passed = false;
      validation.issues.push({
        type: 'BREAKING_CHANGE',
        message: 'Response structure changed',
        baseline: baselineResponse.structure,
        current: currentResponse.structure
      });
    }

    // Check response time
    if (currentResponse.timing > baselineResponse.timing * this.tolerance.responseTime) {
      validation.issues.push({
        type: 'PERFORMANCE_DEGRADATION',
        message: 'Response time increased significantly',
        baseline: baselineResponse.timing,
        current: currentResponse.timing
      });
    }

    // Check status codes
    if (baselineResponse.status !== currentResponse.status) {
      validation.passed = false;
      validation.issues.push({
        type: 'STATUS_CODE_CHANGE',
        message: 'HTTP status code changed',
        baseline: baselineResponse.status,
        current: currentResponse.status
      });
    }

    return validation;
  }

  private isStructureCompatible(baseline: any, current: any): boolean {
    // All baseline fields must exist in current response
    for (const key in baseline) {
      if (!(key in current)) {
        return false; // Breaking change: field removed
      }
      
      if (typeof baseline[key] !== typeof current[key]) {
        return false; // Breaking change: type changed
      }
    }
    
    // New fields are OK (backward compatible)
    return true;
  }
}
```

## 2. Integration Testing Strategy

### 2.1 API Backward Compatibility Tests

```typescript
// packages/api/src/__tests__/integration/backward-compatibility.test.ts
import { describe, it, expect } from '@jest/globals';
import { app } from '../../app';
import { testClient } from '../utils/test-client';
import baseline from '../fixtures/baseline-responses.json';

describe('API Backward Compatibility', () => {
  const client = testClient(app);

  describe('V1 Endpoints', () => {
    baseline.v1Endpoints.forEach(endpoint => {
      it(`should maintain compatibility for ${endpoint.method} ${endpoint.path}`, async () => {
        const response = await client.request(
          endpoint.method,
          endpoint.path,
          endpoint.samplePayload
        );

        // Verify response structure matches baseline
        expect(response.status).toBe(endpoint.expectedStatus);
        
        // Check all required fields exist
        endpoint.requiredFields.forEach(field => {
          expect(response.body).toHaveProperty(field);
        });

        // Verify field types match
        endpoint.fieldTypes.forEach(({ field, type }) => {
          expect(typeof response.body[field]).toBe(type);
        });
      });
    });
  });

  describe('Authentication Compatibility', () => {
    it('should accept existing JWT format', async () => {
      const legacyToken = generateLegacyJWT();
      
      const response = await client
        .get('/api/v1/user/profile')
        .set('Authorization', `Bearer ${legacyToken}`);

      expect(response.status).toBe(200);
    });

    it('should maintain session compatibility', async () => {
      const legacySession = createLegacySession();
      
      const response = await client
        .get('/api/v1/trips')
        .set('Cookie', `session=${legacySession}`);

      expect(response.status).toBe(200);
    });
  });

  describe('Database Compatibility', () => {
    it('should read existing data formats', async () => {
      // Insert data in old format
      await db.raw(`
        INSERT INTO trips (id, data) 
        VALUES ('test-1', '${JSON.stringify(legacyTripFormat)}')
      `);

      // Verify new code can read old format
      const trip = await tripRepository.findById('test-1');
      expect(trip).toBeDefined();
      expect(trip.title).toBe(legacyTripFormat.title);
    });

    it('should maintain index compatibility', async () => {
      const indexes = await db.raw(`
        SELECT indexname, indexdef 
        FROM pg_indexes 
        WHERE tablename = 'trips'
      `);

      // Verify all baseline indexes still exist
      baseline.databaseIndexes.forEach(index => {
        expect(indexes.rows).toContainEqual(
          expect.objectContaining({ indexname: index })
        );
      });
    });
  });
});
```

### 2.2 Contract Testing

```typescript
// packages/api/src/__tests__/contract/api-contracts.test.ts
import { describe, it, expect } from '@jest/globals';
import { Pact } from '@pact-foundation/pact';
import { app } from '../../app';

describe('API Contract Tests', () => {
  const provider = new Pact({
    consumer: 'trip-sync-mobile',
    provider: 'trip-sync-api',
    port: 3001,
    dir: './pacts'
  });

  beforeAll(() => provider.setup());
  afterAll(() => provider.finalize());

  describe('Trip Management Contract', () => {
    it('should maintain GET /trips contract', async () => {
      await provider.addInteraction({
        state: 'user has trips',
        uponReceiving: 'a request for trips',
        withRequest: {
          method: 'GET',
          path: '/api/v1/trips',
          headers: {
            'Accept': 'application/json',
            'Authorization': 'Bearer token'
          }
        },
        willRespondWith: {
          status: 200,
          headers: {
            'Content-Type': 'application/json'
          },
          body: {
            success: true,
            data: Matchers.eachLike({
              id: Matchers.uuid(),
              title: Matchers.string(),
              startDate: Matchers.iso8601DateTime(),
              endDate: Matchers.iso8601DateTime(),
              destination: Matchers.string(),
              members: Matchers.eachLike({
                id: Matchers.uuid(),
                name: Matchers.string(),
                role: Matchers.term({
                  matcher: 'owner|member|viewer',
                  generate: 'member'
                })
              })
            }),
            pagination: {
              page: Matchers.integer(),
              limit: Matchers.integer(),
              total: Matchers.integer()
            }
          }
        }
      });

      // Verify provider honors contract
      await provider.verify();
    });
  });
});
```

## 3. Database Migration Testing

### 3.1 Migration Safety Validator

```typescript
// packages/api/src/testing/migration-validator.ts
export class MigrationValidator {
  async validateMigration(migrationFile: string): Promise<MigrationSafety> {
    const migration = await this.parseMigration(migrationFile);
    const safety = {
      safe: true,
      warnings: [] as string[],
      blockers: [] as string[]
    };

    // Check for destructive operations
    if (migration.includes('DROP TABLE')) {
      safety.safe = false;
      safety.blockers.push('DROP TABLE detected - data loss risk');
    }

    if (migration.includes('DROP COLUMN')) {
      safety.safe = false;
      safety.blockers.push('DROP COLUMN detected - breaking change');
    }

    if (migration.includes('ALTER COLUMN') && migration.includes('NOT NULL')) {
      safety.warnings.push('Adding NOT NULL - ensure default values exist');
    }

    // Check for index operations that lock tables
    if (migration.includes('CREATE INDEX') && !migration.includes('CONCURRENTLY')) {
      safety.warnings.push('Non-concurrent index creation - will lock table');
    }

    // Validate rollback exists
    const rollbackFile = migrationFile.replace('.up.sql', '.down.sql');
    if (!await this.fileExists(rollbackFile)) {
      safety.safe = false;
      safety.blockers.push('No rollback migration found');
    }

    return safety;
  }

  async testMigrationRollback(migration: string): Promise<boolean> {
    const testDb = await this.createTestDatabase();
    
    try {
      // Apply migration
      await testDb.migrate.up(migration);
      
      // Capture state
      const afterMigration = await this.captureSchema(testDb);
      
      // Rollback
      await testDb.migrate.down(migration);
      
      // Capture state
      const afterRollback = await this.captureSchema(testDb);
      
      // Verify we're back to original state
      return this.schemasMatch(this.originalSchema, afterRollback);
    } finally {
      await this.dropTestDatabase(testDb);
    }
  }
}
```

### 3.2 Data Migration Testing

```typescript
// packages/api/src/__tests__/migrations/data-migration.test.ts
describe('Data Migration Safety', () => {
  let testDb: TestDatabase;
  
  beforeEach(async () => {
    testDb = await createTestDatabase();
    await seedWithProductionSample(testDb);
  });

  afterEach(async () => {
    await testDb.destroy();
  });

  it('should migrate existing trip data correctly', async () => {
    // Insert old format data
    await testDb.raw(`
      INSERT INTO trips (id, title, data) VALUES 
      ('1', 'Paris Trip', '{"destination": "Paris"}'),
      ('2', 'Tokyo Trip', '{"destination": "Tokyo"}')
    `);

    // Run migration
    await testDb.migrate.latest();

    // Verify data migrated correctly
    const trips = await testDb('trips').select('*');
    
    trips.forEach(trip => {
      expect(trip.destination).toBeDefined();
      expect(trip.title).toBeDefined();
      // Old data field should be preserved or properly migrated
      expect(trip.legacy_data).toBeDefined();
    });
  });

  it('should handle null values gracefully', async () => {
    await testDb.raw(`
      INSERT INTO users (id, email) VALUES 
      ('1', 'user@example.com')
    `);

    // Migration adds new required field
    await testDb.migrate.latest();

    const user = await testDb('users').where('id', '1').first();
    expect(user.created_at).toBeDefined(); // Should have default value
  });

  it('should maintain referential integrity', async () => {
    // Check foreign keys still valid after migration
    const constraints = await testDb.raw(`
      SELECT 
        tc.constraint_name, 
        tc.table_name, 
        kcu.column_name,
        ccu.table_name AS foreign_table_name,
        ccu.column_name AS foreign_column_name
      FROM information_schema.table_constraints AS tc
      JOIN information_schema.key_column_usage AS kcu
        ON tc.constraint_name = kcu.constraint_name
      JOIN information_schema.constraint_column_usage AS ccu
        ON ccu.constraint_name = tc.constraint_name
      WHERE tc.constraint_type = 'FOREIGN KEY'
    `);

    // Verify all expected foreign keys exist
    expect(constraints.rows).toContainEqual(
      expect.objectContaining({
        table_name: 'trips',
        column_name: 'owner_id',
        foreign_table_name: 'users'
      })
    );
  });
});
```

## 4. Performance Regression Testing

### 4.1 Load Testing with Baseline Comparison

```javascript
// packages/api/k6/performance-regression.js
import http from 'k6/http';
import { check } from 'k6';
import baseline from './baseline-performance.json';

export const options = {
  stages: [
    { duration: '1m', target: baseline.normalLoad },
    { duration: '3m', target: baseline.normalLoad },
    { duration: '1m', target: 0 }
  ],
  thresholds: {
    // Response time should not degrade more than 20%
    http_req_duration: [`p(95)<${baseline.p95ResponseTime * 1.2}`],
    // Error rate should not increase
    http_req_failed: [`rate<${baseline.errorRate}`],
    // Throughput should be maintained
    http_reqs: [`rate>${baseline.throughput * 0.9}`]
  }
};

export default function() {
  // Test each endpoint against baseline
  baseline.endpoints.forEach(endpoint => {
    const response = http.get(endpoint.url, {
      headers: endpoint.headers
    });

    check(response, {
      [`${endpoint.name} status is ${endpoint.expectedStatus}`]: 
        (r) => r.status === endpoint.expectedStatus,
      [`${endpoint.name} response time < ${endpoint.maxDuration}ms`]: 
        (r) => r.timings.duration < endpoint.maxDuration,
      [`${endpoint.name} has expected structure`]: 
        (r) => {
          const body = JSON.parse(r.body);
          return endpoint.requiredFields.every(field => field in body);
        }
    });
  });
}
```

### 4.2 Query Performance Testing

```typescript
// packages/api/src/__tests__/performance/query-performance.test.ts
describe('Database Query Performance', () => {
  const performanceBaseline = {
    getUserTrips: 50,        // ms
    getTripDetails: 30,      // ms
    searchTrips: 100,        // ms
    complexAggregation: 200  // ms
  };

  it('should maintain query performance', async () => {
    const queries = [
      {
        name: 'getUserTrips',
        sql: 'SELECT * FROM trips WHERE owner_id = $1',
        params: ['user-123']
      },
      {
        name: 'getTripDetails',
        sql: `
          SELECT t.*, 
                 array_agg(a.*) as activities,
                 array_agg(m.*) as members
          FROM trips t
          LEFT JOIN activities a ON a.trip_id = t.id
          LEFT JOIN trip_members m ON m.trip_id = t.id
          WHERE t.id = $1
          GROUP BY t.id
        `,
        params: ['trip-456']
      }
    ];

    for (const query of queries) {
      const start = performance.now();
      await db.raw(query.sql, query.params);
      const duration = performance.now() - start;

      const baseline = performanceBaseline[query.name];
      expect(duration).toBeLessThan(baseline * 1.2); // 20% tolerance
      
      console.log(`Query ${query.name}: ${duration}ms (baseline: ${baseline}ms)`);
    }
  });

  it('should use indexes efficiently', async () => {
    const explainResult = await db.raw(`
      EXPLAIN (ANALYZE, BUFFERS) 
      SELECT * FROM trips 
      WHERE owner_id = 'user-123' 
        AND created_at > NOW() - INTERVAL '30 days'
    `);

    const plan = explainResult.rows[0]['QUERY PLAN'];
    
    // Should use index scan, not sequential scan
    expect(plan).toContain('Index Scan');
    expect(plan).not.toContain('Seq Scan');
  });
});
```

## 5. Cache Validation Testing

### 5.1 Redis Cache Compatibility

```typescript
// packages/api/src/__tests__/cache/redis-compatibility.test.ts
describe('Redis Cache Compatibility', () => {
  it('should read existing cache entries', async () => {
    // Set cache in old format
    await redis.set('user:123:trips', JSON.stringify({
      version: 1,
      data: oldFormatTripList
    }));

    // New code should handle old format
    const cached = await cacheService.get('user:123:trips');
    expect(cached).toBeDefined();
    expect(Array.isArray(cached)).toBe(true);
  });

  it('should maintain TTL compatibility', async () => {
    const key = 'session:abc123';
    const ttl = await redis.ttl(key);
    
    // Update with new code
    await cacheService.extend(key, { newField: 'value' });
    
    // TTL should be preserved or extended, never shortened
    const newTtl = await redis.ttl(key);
    expect(newTtl).toBeGreaterThanOrEqual(ttl);
  });

  it('should preserve cache key patterns', async () => {
    const patterns = [
      'user:*:trips',
      'trip:*:details',
      'session:*',
      'rate_limit:*'
    ];

    for (const pattern of patterns) {
      const keys = await redis.keys(pattern);
      
      // Process with new code
      await cacheService.refresh(pattern);
      
      // Same keys should still exist
      const newKeys = await redis.keys(pattern);
      expect(newKeys.sort()).toEqual(keys.sort());
    }
  });
});
```

## 6. End-to-End Validation

### 6.1 Critical User Journey Tests

```typescript
// packages/api/src/__tests__/e2e/critical-journeys.test.ts
describe('Critical User Journeys', () => {
  describe('Existing User Login Flow', () => {
    it('should maintain login compatibility', async () => {
      const user = await createTestUser();
      
      // Test with old client format
      const loginResponse = await request(app)
        .post('/api/auth/login')
        .send({
          username: user.email, // Old field name
          password: user.password
        });

      expect(loginResponse.status).toBe(200);
      expect(loginResponse.body.token).toBeDefined();
      
      // Verify token works with protected endpoints
      const profileResponse = await request(app)
        .get('/api/user/profile')
        .set('Authorization', `Bearer ${loginResponse.body.token}`);
        
      expect(profileResponse.status).toBe(200);
    });
  });

  describe('Trip Creation and Sharing', () => {
    it('should maintain trip sharing workflow', async () => {
      const owner = await authenticateUser('owner@example.com');
      const member = await authenticateUser('member@example.com');
      
      // Create trip with old API
      const createResponse = await owner
        .post('/api/trips')
        .send(legacyTripPayload);
        
      expect(createResponse.status).toBe(201);
      const tripId = createResponse.body.data.id;
      
      // Share trip using existing format
      const shareResponse = await owner
        .post(`/api/trips/${tripId}/share`)
        .send({
          user_email: 'member@example.com', // Old field name
          permission: 'read' // Old permission format
        });
        
      expect(shareResponse.status).toBe(200);
      
      // Verify member can access
      const accessResponse = await member
        .get(`/api/trips/${tripId}`);
        
      expect(accessResponse.status).toBe(200);
    });
  });
});
```

### 6.2 WebSocket Compatibility Tests

```typescript
// packages/api/src/__tests__/realtime/websocket-compatibility.test.ts
describe('WebSocket Backward Compatibility', () => {
  let io: Server;
  let clientSocket: Socket;
  let legacyClient: Socket;

  beforeAll((done) => {
    io = new Server(3001);
    
    // Modern client
    clientSocket = Client('http://localhost:3001', {
      transports: ['websocket']
    });
    
    // Legacy client with old protocol
    legacyClient = Client('http://localhost:3001', {
      transports: ['websocket'],
      query: { version: 'v1' } // Old version indicator
    });
    
    io.on('connection', (socket) => {
      // Handle both old and new protocols
      const version = socket.handshake.query.version || 'v2';
      socket.join(`version:${version}`);
    });
    
    done();
  });

  it('should handle legacy event formats', (done) => {
    legacyClient.on('connect', () => {
      // Send in old format
      legacyClient.emit('subscribe_trip', { 
        trip_id: 'trip-123' // Old field name
      });
    });

    legacyClient.on('trip_subscribed', (data) => {
      expect(data.success).toBe(true);
      done();
    });
  });

  it('should maintain message format compatibility', (done) => {
    const testMessage = {
      type: 'trip_update', // Old event name
      data: {
        trip_id: 'trip-123',
        changes: { title: 'Updated Title' }
      }
    };

    io.emit('message', testMessage);

    legacyClient.on('trip_update', (data) => {
      expect(data.trip_id).toBe('trip-123');
      expect(data.changes.title).toBe('Updated Title');
      done();
    });
  });
});
```

## 7. Continuous Validation

### 7.1 CI/CD Integration Tests

```yaml
# .github/workflows/brownfield-validation.yml
name: Brownfield Compatibility Validation

on:
  pull_request:
    paths:
      - 'packages/api/**'
      - 'packages/worker/**'
      - 'prisma/**'

jobs:
  compatibility-check:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:15
        env:
          POSTGRES_PASSWORD: test
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
      redis:
        image: redis:7
        options: >-
          --health-cmd "redis-cli ping"
          --health-interval 10s

    steps:
      - uses: actions/checkout@v3
      
      - name: Setup production-like database
        run: |
          # Restore production schema
          psql -h localhost -U postgres < ./tests/fixtures/production-schema.sql
          # Load sample production data
          psql -h localhost -U postgres < ./tests/fixtures/sample-data.sql
      
      - name: Capture baseline
        run: |
          pnpm test:baseline:capture
          
      - name: Apply changes
        run: |
          pnpm db:migrate
          pnpm build
          
      - name: Run compatibility tests
        run: |
          pnpm test:compatibility
          pnpm test:contracts
          pnpm test:performance:regression
          
      - name: Generate compatibility report
        if: always()
        run: |
          pnpm test:report:compatibility > compatibility-report.md
          
      - name: Comment on PR
        if: always()
        uses: actions/github-script@v6
        with:
          script: |
            const fs = require('fs');
            const report = fs.readFileSync('compatibility-report.md', 'utf8');
            github.rest.issues.createComment({
              issue_number: context.issue.number,
              owner: context.repo.owner,
              repo: context.repo.repo,
              body: report
            });
```

### 7.2 Monitoring-Based Validation

```typescript
// packages/api/src/monitoring/compatibility-monitor.ts
export class CompatibilityMonitor {
  async checkCompatibility(): Promise<void> {
    const metrics = await this.collectMetrics();
    
    // Check for deprecated endpoint usage
    const deprecatedUsage = await this.prometheus.query(`
      sum(rate(http_requests_total{endpoint=~"/api/v1/deprecated/.*"}[5m]))
    `);
    
    if (deprecatedUsage > 0) {
      this.logger.warn('Deprecated endpoints still in use', {
        usage: deprecatedUsage,
        message: 'Clients need updating before removal'
      });
    }
    
    // Check for old format requests
    const oldFormatRequests = await this.prometheus.query(`
      sum(rate(api_format_version{version="1"}[5m]))
    `);
    
    if (oldFormatRequests > 0) {
      this.logger.info('Legacy format requests detected', {
        count: oldFormatRequests,
        action: 'Maintain backward compatibility'
      });
    }
    
    // Monitor migration success rate
    const migrationErrors = await this.prometheus.query(`
      sum(rate(data_migration_errors_total[1h]))
    `);
    
    if (migrationErrors > 0) {
      this.alert('Data migration issues detected', {
        errors: migrationErrors,
        severity: 'high'
      });
    }
  }
}
```

## 8. Testing Checklist

### Pre-Deployment Validation

- [ ] Baseline tests captured and passing
- [ ] All existing API endpoints tested
- [ ] Database migrations tested with rollback
- [ ] Performance benchmarks met
- [ ] Cache compatibility verified
- [ ] WebSocket protocols tested
- [ ] Contract tests passing
- [ ] Load tests show no degradation
- [ ] Critical user journeys validated
- [ ] Monitoring shows no anomalies

### Post-Deployment Validation

- [ ] Error rates at baseline levels
- [ ] Response times within tolerance
- [ ] No increase in 4xx/5xx errors
- [ ] Database query performance stable
- [ ] Cache hit rates maintained
- [ ] WebSocket connections stable
- [ ] Background jobs processing normally
- [ ] No deprecated endpoint failures
- [ ] User reports monitored
- [ ] Rollback procedure ready if needed

## Testing Scripts

```json
// package.json scripts for backend testing
{
  "scripts": {
    "test:baseline:capture": "jest --testMatch='**/baseline/*.test.ts'",
    "test:compatibility": "jest --testMatch='**/compatibility/*.test.ts'",
    "test:contracts": "jest --testMatch='**/contract/*.test.ts'",
    "test:performance:regression": "k6 run k6/performance-regression.js",
    "test:migration:safety": "node scripts/validate-migration.js",
    "test:brownfield": "npm run test:baseline:capture && npm run test:compatibility && npm run test:contracts",
    "test:pre-deploy": "npm run test:brownfield && npm run test:performance:regression",
    "test:report:compatibility": "node scripts/generate-compatibility-report.js"
  }
}
```

## Cost Considerations

- **Testing Infrastructure**: Uses Docker Compose locally (no additional cost)
- **CI/CD Testing**: GitHub Actions free tier (2000 minutes/month)
- **Performance Testing**: k6 open source (free)
- **Contract Testing**: Pact open source (free)
- **Total Additional Cost**: $0/month (all open-source tools)