# Backend Architecture - Trip Sync v2

> **Status**: APPROVED ✅  
> **Last Updated**: January 2025  
> **Architecture Decision**: Supabase + Abstractions with Domain-Driven Monolith

## Executive Summary

Trip Sync v2 uses a **monolithic API architecture** with clear domain boundaries, leveraging Supabase as the primary backend infrastructure while maintaining clean abstractions for flexibility.

### Core Philosophy
**"Leverage managed services intelligently while maintaining architectural flexibility"**

## Technology Stack Overview

### 🗄️ **Database Layer**
- **Primary**: Supabase (PostgreSQL 15.1)
- **Caching**: Redis for session management and high-frequency data
- **Search**: PostgreSQL full-text search with pgvector for AI features

### 🚀 **API Layer** 
- **Framework**: Hono (Lightweight, edge-optimized)
- **Runtime**: Node.js 20+ / Bun (for development)
- **Validation**: Zod schemas with TypeScript
- **Authentication**: Supabase Auth with JWT

### 🔄 **Background Processing**
- **Queue**: BullMQ with Redis
- **Workers**: Separate Node.js processes
- **Scheduling**: Cron jobs for maintenance tasks

### 📊 **Observability**
- **Logging**: Structured JSON with correlation IDs
- **Metrics**: Prometheus + Grafana
- **Tracing**: OpenTelemetry
- **Error Tracking**: Sentry

## Domain Architecture

### Monolithic Structure with Domain Separation

```typescript
// Domain Module Structure
export interface DomainModule {
  name: string;
  version: string;
  routes: RouteDefinition[];
  services: ServiceDefinition[];
  repositories: RepositoryDefinition[];
  events: EventDefinition[];
}

// Core Domain Modules
export const domainModules: DomainModule[] = [
  {
    name: 'auth',
    version: '2.0.0',
    routes: ['/auth/*'],
    services: ['AuthService', 'TokenService', 'MfaService'],
    repositories: ['UserRepository', 'SessionRepository'],
    events: ['user.authenticated', 'user.logged_out']
  },
  {
    name: 'trips',
    version: '2.0.0', 
    routes: ['/trips/*', '/trips/:id/*'],
    services: ['TripService', 'ParticipantService'],
    repositories: ['TripRepository', 'ParticipantRepository'],
    events: ['trip.created', 'trip.updated', 'participant.invited']
  },
  {
    name: 'logistics',
    version: '2.0.0',
    routes: ['/flights/*', '/accommodations/*', '/transportation/*'],
    services: ['FlightService', 'AccommodationService', 'TransportationService'],
    repositories: ['FlightRepository', 'AccommodationRepository'],
    events: ['booking.created', 'booking.confirmed']
  }
];
```

### Service Layer Pattern

```typescript
// Clean abstraction over Supabase
interface IDatabase {
  users: IUserRepository;
  trips: ITripRepository;
  expenses: IExpenseRepository;
}

class SupabaseDatabase implements IDatabase {
  constructor(private supabase: SupabaseClient) {}
  
  get users(): IUserRepository {
    return new SupabaseUserRepository(this.supabase);
  }
}

// Service layer with business logic
export class TripService {
  constructor(private db: IDatabase) {}
  
  async createTrip(userId: string, tripData: CreateTripRequest): Promise<Trip> {
    // Business logic here
    const trip = await this.db.trips.create({
      ...tripData,
      organizerId: userId,
      status: 'draft'
    });
    
    // Event emission
    this.eventBus.emit('trip.created', { tripId: trip.id, userId });
    
    return trip;
  }
}
```

## Security Architecture

### Authentication & Authorization
- **Primary**: Supabase Auth with Row-Level Security (RLS)
- **JWT Tokens**: Short-lived access tokens (15 min) + refresh tokens (30 days)
- **Multi-Factor Auth**: TOTP support for enhanced security
- **Social Logins**: Google, Apple, Facebook OAuth integration

### Row-Level Security Policies
```sql
-- Trips are only accessible to participants or organizers
CREATE POLICY "trip_access" ON trips FOR ALL USING (
  auth.uid() = organizer_id OR 
  auth.uid() IN (
    SELECT user_id FROM trip_participants 
    WHERE trip_id = trips.id
  )
);

-- Users can only see their own profile data
CREATE POLICY "user_privacy" ON profiles FOR ALL USING (
  auth.uid() = id
);
```

## Performance & Scalability

### Caching Strategy
- **Redis Layers**:
  - L1: Application cache (user sessions, frequent queries)
  - L2: Database query cache (trip data, participant lists)
  - L3: API response cache (read-heavy endpoints)

### Database Optimization
- **Indexing Strategy**: Composite indexes on frequently queried columns
- **Connection Pooling**: PgBouncer for connection management
- **Read Replicas**: Planned for high-traffic scenarios (post-MVP)

### API Performance
- **Response Compression**: gzip/brotli for large responses
- **Pagination**: Cursor-based pagination for large datasets
- **Rate Limiting**: Per-user and per-IP limits with Redis

## Real-time Features

### WebSocket Architecture
```typescript
// Real-time trip updates
export class RealtimeService {
  private supabase: SupabaseClient;
  
  subscribeToTrip(tripId: string, callback: (update: TripUpdate) => void) {
    return this.supabase
      .channel(`trip:${tripId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public', 
        table: 'trips',
        filter: `id=eq.${tripId}`
      }, callback)
      .subscribe();
  }
}
```

## Background Job Processing

### Queue Architecture
```typescript
// Background job definitions
export const jobQueues = {
  email: 'email-notifications',
  sync: 'data-synchronization', 
  cleanup: 'maintenance-tasks',
  analytics: 'analytics-processing'
};

// Email notification job
export class EmailNotificationJob {
  async process(job: Job<EmailJobData>) {
    const { recipientId, templateId, variables } = job.data;
    
    await this.emailService.send({
      to: recipientId,
      template: templateId,
      variables
    });
  }
}
```

## Error Handling & Monitoring

### Structured Error Response
```typescript
interface APIError {
  error: {
    code: string;
    message: string;
    details?: any;
    correlationId: string;
    timestamp: string;
  };
}

// Example error response
{
  "error": {
    "code": "TRIP_NOT_FOUND",
    "message": "Trip with ID 'abc-123' does not exist",
    "correlationId": "req_abc123",
    "timestamp": "2025-01-27T10:30:00Z"
  }
}
```

### Health Checks
```typescript
export const healthChecks = {
  database: () => db.raw('SELECT 1'),
  redis: () => redis.ping(),
  supabase: () => supabase.from('health_check').select('1').single(),
  email: () => emailService.healthCheck()
};
```

## Deployment Architecture

### Container Strategy
- **API Server**: Single Docker container with health checks
- **Worker Processes**: Separate containers for background jobs
- **Database**: Supabase managed service
- **Cache**: Redis managed service

### Environment Configuration
```typescript
export const config = {
  database: {
    url: process.env.SUPABASE_DB_URL,
    maxConnections: parseInt(process.env.DB_MAX_CONNECTIONS || '10')
  },
  redis: {
    url: process.env.REDIS_URL,
    maxRetries: 3
  },
  auth: {
    jwtSecret: process.env.SUPABASE_JWT_SECRET,
    tokenExpiry: '15m'
  }
};
```

## Migration Strategy

### Database Migrations
- **Tool**: Supabase CLI migrations
- **Strategy**: Forward-only migrations with rollback scripts
- **Testing**: All migrations tested on staging before production
- **Monitoring**: Migration status tracking in production

### API Versioning
- **Strategy**: Semantic versioning with backward compatibility
- **Deprecation**: 6-month deprecation notice for breaking changes
- **Documentation**: OpenAPI specs for each version

## Testing Strategy

### Testing Pyramid
1. **Unit Tests**: Service layer and utility functions (Jest)
2. **Integration Tests**: Database and external service interactions
3. **Contract Tests**: API contract validation with mobile clients
4. **Load Tests**: Performance testing under expected traffic

### Test Data Management
```typescript
// Test factories for consistent data generation
export const testFactories = {
  user: () => ({
    id: faker.datatype.uuid(),
    email: faker.internet.email(),
    created_at: faker.date.recent()
  }),
  
  trip: (organizerId: string) => ({
    id: faker.datatype.uuid(),
    name: faker.lorem.words(3),
    organizer_id: organizerId,
    start_date: faker.date.future(),
    status: 'draft'
  })
};
```

## Security Considerations

### Data Protection
- **Encryption**: All PII encrypted at rest and in transit
- **Audit Logging**: All data access and modifications logged
- **Data Retention**: Automatic cleanup of expired data
- **GDPR Compliance**: User data export and deletion capabilities

### API Security
- **CORS**: Strict origin policies for web clients
- **CSRF**: CSRF tokens for state-changing operations
- **Input Validation**: All inputs validated with Zod schemas
- **SQL Injection**: Parameterized queries only, no dynamic SQL

## Operational Procedures

### Monitoring & Alerting
- **Uptime**: 99.9% SLA with automated failover
- **Response Time**: <200ms for 95th percentile API responses
- **Error Rate**: <0.1% error rate threshold with alerting
- **Database Performance**: Query performance monitoring with slow query alerts

### Backup & Recovery
- **Database**: Automated daily backups with 30-day retention
- **Point-in-Time Recovery**: 24-hour recovery window
- **Disaster Recovery**: Multi-region backup storage
- **Recovery Testing**: Monthly disaster recovery drills

## Future Considerations

### Post-MVP Enhancements
- **Read Replicas**: Database read scaling for high traffic
- **CDN Integration**: Static asset distribution optimization  
- **Microservices**: Potential domain extraction for scale
- **Event Sourcing**: Audit trail and data consistency improvements

### Scalability Roadmap
- **Phase 1** (MVP): Single region, managed services
- **Phase 2** (Scale): Read replicas, advanced caching
- **Phase 3** (Global): Multi-region deployment, CDN optimization

---

This architecture provides a solid foundation for Trip Sync v2 while maintaining flexibility for future growth and optimization.