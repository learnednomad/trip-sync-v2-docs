# Tech Stack Architecture Decision Record

## Decision Date: December 2024

## Status: APPROVED ✅

## Context
Trip Sync v2 requires a modern, scalable architecture that balances feature richness with development velocity and maintainability. After evaluating various approaches, we've decided on a Supabase-first strategy with proper abstractions.

## Decision: Supabase + Abstractions Architecture

### Core Philosophy
**"Leverage managed services intelligently while maintaining architectural flexibility"**

We will use Supabase as our primary backend infrastructure while implementing clean abstraction layers to prevent vendor lock-in and maintain testability.

## Approved Technology Stack

### 🗄️ Database Layer
**Primary: Supabase (PostgreSQL 15.1)**
```typescript
// Abstraction layer example
interface IDatabase {
  users: IUserRepository;
  trips: ITripRepository;
  expenses: IExpenseRepository;
}

// Supabase implementation
class SupabaseDatabase implements IDatabase {
  // Implementation using Supabase client
}

// Test implementation
class MockDatabase implements IDatabase {
  // In-memory implementation for testing
}
```

**What We Use from Supabase:**
- PostgreSQL database (primary data store)
- Row Level Security (RLS) for multi-tenancy
- Real-time subscriptions for collaboration
- Auth service (with abstraction)
- Storage for media files
- Edge Functions for serverless compute

**What We DON'T Use:**
- ❌ Direct Supabase client calls from frontend
- ❌ Tight coupling to Supabase-specific features
- ❌ Supabase as the only authentication provider

### 🔧 Backend Architecture
**Monolithic API with Domain Separation**

```typescript
// Backend structure
/trip-sync-saas-v2/
  /apps/
    /api/                    # Hono + Prisma monolith
      /src/
        /modules/           # Domain modules
          /auth/           # Authentication domain
          /trips/          # Trip management domain
          /expenses/       # Financial domain
          /sync/           # Synchronization domain
        /infrastructure/   # Cross-cutting concerns
          /database/       # Database abstractions
          /cache/          # Redis abstractions
          /queue/          # BullMQ abstractions
          /storage/        # File storage abstractions
```

**Technology Choices:**
- **Framework**: Hono v4.6.13 (edge-compatible, fast)
- **ORM**: Prisma v6.1.0 (type-safe, migrations)
- **Validation**: Zod v3.24.1 (runtime type checking)
- **Authentication**: Abstracted (Supabase Auth + Auth0 ready)
- **Caching**: Redis v7.4 (via Upstash for edge)
- **Queues**: BullMQ v5.30.2 for background jobs
- **Real-time**: Socket.io v4.8.1 with Supabase Realtime fallback

### 📱 Mobile Architecture
**React Native + Expo with Offline-First**

```typescript
// Data layer abstraction
interface ISyncEngine {
  sync(): Promise<SyncResult>;
  resolveConflicts(conflicts: Conflict[]): Promise<void>;
}

class SupabaseSyncEngine implements ISyncEngine {
  // Supabase real-time implementation
}

class CustomSyncEngine implements ISyncEngine {
  // Alternative WebSocket implementation
}
```

**Stack:**
- React Native 0.79.4 + Expo SDK 53
- TypeScript v5.7 for type safety
- Zustand v5.0 for local state
- TanStack Query v5.62 with offline persistence
- MMKV v3.0 for secure local storage
- Abstracted sync engine

### 🌐 Web & Dashboard Architecture
**Next.js with Shared Components**

```typescript
// Shared data fetching abstraction
interface IApiClient {
  trips: ITripService;
  users: IUserService;
  expenses: IExpenseService;
}

// Implementation can use Supabase or REST API
class ApiClient implements IApiClient {
  constructor(private transport: ITransport) {}
}
```

**Stack:**
- Next.js v15.1 with App Router
- React v19 with Server Components for SEO
- Tailwind CSS v3.4 + shadcn/ui
- Shared component library with Radix UI
- Abstracted API client

## Abstraction Patterns

### 1. Repository Pattern for Data Access
```typescript
// Domain repository interface
interface ITripRepository {
  findById(id: string): Promise<Trip>;
  findByUser(userId: string): Promise<Trip[]>;
  create(trip: CreateTripDto): Promise<Trip>;
  update(id: string, trip: UpdateTripDto): Promise<Trip>;
  delete(id: string): Promise<void>;
}

// Implementations
class PrismaTripRepository implements ITripRepository {
  // Uses Prisma ORM
}

class SupabaseTripRepository implements ITripRepository {
  // Direct Supabase queries if needed
}
```

### 2. Service Layer for Business Logic
```typescript
// Business logic abstracted from infrastructure
class TripService {
  constructor(
    private repo: ITripRepository,
    private events: IEventBus,
    private auth: IAuthService
  ) {}

  async createTrip(dto: CreateTripDto): Promise<Trip> {
    // Business logic here
    const trip = await this.repo.create(dto);
    await this.events.publish('trip.created', trip);
    return trip;
  }
}
```

### 3. Event-Driven Architecture
```typescript
// Event bus abstraction
interface IEventBus {
  publish<T>(event: string, data: T): Promise<void>;
  subscribe<T>(event: string, handler: (data: T) => void): void;
}

// Can be implemented with Supabase Realtime, Redis Pub/Sub, or in-memory
```

## Version Compatibility Notes

### Verified Compatibility (December 2024)
- **Supabase + PostgreSQL 15.1**: Full support for all Supabase features
- **Prisma v6.1.0 + PostgreSQL 15.1**: Native PostgreSQL adapter support
- **Hono v4.6.13**: Edge runtime compatible, works with Cloudflare Workers, Deno, Bun
- **Next.js v15.1 + React v19**: Full App Router support with Server Components
- **React Native 0.79.4 + Expo SDK 53**: Stable combination for production apps
- **BullMQ v5.30.2 + Redis v7.4**: Compatible with Upstash Redis for edge deployments
- **TypeScript v5.7**: Latest stable with all frameworks

### Important Version Constraints
- Prisma v6+ requires Node.js 18.12.0 or higher
- Next.js 15 requires React 19 for Server Components
- Expo SDK 53 is pinned to React Native 0.79.4
- Socket.io v4.8.1 requires compatible client versions for mobile apps

## Migration from Current Documentation

### What Changes:
1. **Remove Microservices Complexity**: Single monolithic API instead of multiple services
2. **Consolidate Databases**: PostgreSQL (Supabase) as single source of truth
3. **Simplify Infrastructure**: Managed services over Kubernetes
4. **Abstract Supabase Features**: Clean interfaces for all Supabase integrations

### What Stays:
1. **Domain-Driven Design**: Maintain clear domain boundaries
2. **Offline-First Mobile**: Keep synchronization architecture
3. **Real-time Collaboration**: Use Supabase Realtime with abstractions
4. **Type Safety**: TypeScript throughout the stack

## Benefits of This Approach

### ✅ Immediate Benefits
- **Faster Development**: Leverage Supabase's built-in features
- **Lower Complexity**: Single database, monolithic backend
- **Cost Effective**: Managed services reduce operational overhead
- **Type Safety**: End-to-end TypeScript with Prisma

### ✅ Long-term Benefits
- **No Vendor Lock-in**: Abstractions allow provider changes
- **Testability**: Clean interfaces enable comprehensive testing
- **Scalability Path**: Can evolve to microservices if needed
- **Maintainability**: Clear separation of concerns

## Implementation Priority

### Phase 1: Foundation (Current)
1. Set up Supabase project with RLS
2. Implement Prisma schema with migrations
3. Create abstraction interfaces
4. Build authentication with abstractions

### Phase 2: Core Features
1. Trip management with offline sync
2. Expense tracking with real-time updates
3. File storage abstraction
4. Background job processing

### Phase 3: Advanced Features
1. AI-powered travel intelligence
2. Advanced analytics
3. Third-party integrations
4. Performance optimizations

## Risks and Mitigations

| Risk | Mitigation |
|------|------------|
| Supabase service disruption | Abstraction layer allows quick provider switch |
| Scaling limitations | Monitor usage, prepare microservices extraction path |
| Feature limitations | Use Prisma for complex queries, custom functions for business logic |
| Testing complexity | Comprehensive interface mocking, in-memory implementations |

## Alternatives Considered and Rejected

### ❌ Full Microservices Architecture
- **Rejected Because**: Premature optimization, operational complexity
- **Revisit When**: DAU > 100k, team > 20 developers

### ❌ Multiple Databases (MongoDB, TimescaleDB)
- **Rejected Because**: Unnecessary complexity, PostgreSQL handles all needs
- **Revisit When**: Specific performance requirements emerge

### ❌ Direct Supabase SDK Usage
- **Rejected Because**: Vendor lock-in, testing difficulties
- **Keep**: Abstraction layer for flexibility

## Success Metrics

- **Development Velocity**: Features shipped per sprint
- **System Reliability**: 99.9% uptime target
- **Performance**: <100ms API response time (p95)
- **Cost Efficiency**: Infrastructure cost per active user
- **Code Quality**: 80% test coverage, clean architecture

## Decision Makers

- **Architect**: System design and patterns
- **Product Owner**: Feature requirements and priorities
- **Tech Lead**: Implementation approach
- **DevOps**: Infrastructure and deployment

## Review Schedule

This decision will be reviewed:
- After Phase 1 completion (3 months)
- When reaching 10k active users
- If significant scaling issues emerge
- Annually for architecture health check

---

*This document represents the authoritative technical architecture for Trip Sync v2. All implementation should align with these decisions.*