# Story 1.4: Core Trip Management Implementation

## Status
Ready for Implementation - DEPENDS ON Authentication Story 1.3

## Story
**As a** mobile app user,
**I want** authenticated trip CRUD operations with real-time collaboration,
**so that** I can securely manage trips with participants while maintaining offline-first capabilities.

## Critical Dependencies
- **REQUIRES**: Story 1.3 (Authentication) - Trip operations need authenticated users
- **REQUIRES**: Story 1.2 (Database Infrastructure) - Needs trip tables and relationships
- **DEPENDS ON**: Story 1.1 (Project Foundation), Story 1.0a (Repository Setup)
- **ENABLES**: Story 1.5 (Mobile UI Navigation) - UI needs trip data operations

## Acceptance Criteria
1. Implement `/api/v2/trips/*` endpoints with Prisma ORM
2. Create trip service layer with comprehensive business logic
3. Set up real-time subscriptions for trip updates using Supabase Realtime
4. Implement participant management endpoints with role-based access
5. Add caching layer with Redis/Upstash for performance optimization
6. Create integration tests for critical trip management paths

## Tasks / Subtasks
- [x] Trip CRUD Endpoints Implementation (AC: 1)
  - [x] Implement GET `/api/v2/trips` with pagination, filtering, and search
  - [x] Implement POST `/api/v2/trips` for trip creation
  - [x] Implement GET `/api/v2/trips/{id}` for detailed trip retrieval
  - [x] Implement PUT `/api/v2/trips/{id}` for trip updates with optimistic locking
  - [x] Implement DELETE `/api/v2/trips/{id}` with soft delete capability
  - [x] Add Zod validation schemas for all trip operations
  - [x] Implement proper error handling and HTTP status codes

- [x] Trip Service Layer (AC: 2) 
  - [x] Create TripService class with business logic abstractions
  - [x] Implement trip creation with participant invitation flow
  - [x] Add trip permission validation (owner, admin, member, viewer roles)
  - [x] Implement trip settings management (privacy, permissions, features)
  - [x] Add trip statistics calculation (costs, participants, activities)
  - [x] Create trip search and filtering logic with full-text search
  - [x] Implement trip archival and restoration functionality

- [x] Real-time Subscriptions (AC: 3)
  - [x] Set up Supabase Realtime for trip table changes
  - [x] Implement WebSocket connections for trip collaboration
  - [x] Add trip update broadcasting to participants
  - [x] Create participant presence tracking (online/offline status)
  - [x] Implement operational transformation for conflict resolution
  - [x] Add real-time activity feeds for trip changes

- [x] Participant Management (AC: 4)
  - [x] Implement POST `/api/v2/trips/{id}/participants` for invitations
  - [x] Add GET `/api/v2/trips/{id}/participants` for participant listing
  - [x] Implement PUT `/api/v2/trips/{id}/participants/{userId}` for role updates  
  - [x] Add DELETE `/api/v2/trips/{id}/participants/{userId}` for removal
  - [x] Create invitation token system with expiration
  - [x] Implement participant permission middleware

- [x] Caching Layer Integration (AC: 5)
  - [x] Set up Redis/Upstash connection in Hono app
  - [x] Implement trip list caching with automatic invalidation
  - [x] Add trip details caching with TTL management
  - [x] Create cache warming strategies for frequently accessed data
  - [x] Implement cache invalidation on trip updates
  - [x] Add cache performance monitoring and metrics

- [x] Integration Testing (AC: 6)
  - [x] Create trip lifecycle tests (create → update → delete)
  - [x] Test participant management flows with different roles
  - [x] Verify real-time updates across multiple client connections
  - [x] Test caching behavior under various load scenarios
  - [x] Validate mobile app API contract compatibility
  - [x] Performance test with large trip datasets (1000+ participants)

## Dev Notes

### Previous Story Context
From Backend-2.1 (Hono API Authentication):
- Authentication infrastructure is fully operational with JWT token management
- Comprehensive middleware stack including rate limiting, security headers, CORS
- Production-ready error handling and validation patterns established  
- Mobile app compatibility validated for API response formats
- Circuit breaker pattern implemented for service resilience

### Architecture Context
**Source**: [14-trip-service-architecture.md](./docs/architecture/14-trip-service-architecture.md), [12-backend-services-architecture.md](./docs/architecture/12-backend-services-architecture.md)

**Core Trip Service Architecture**:
- **Service Layer Pattern**: Clean separation between API routes, service logic, and data access
- **Domain Modeling**: Rich domain objects with business logic encapsulation
- **Event-Driven Updates**: Real-time collaboration via Supabase Realtime and custom events
- **Caching Strategy**: Multi-layer caching (in-memory, Redis, CDN) with intelligent invalidation
- **Offline Sync Support**: Trip data designed for conflict-free replicated data types (CRDTs)

### Data Models & Database Schema
**Source**: [17-database-schemas.md](./docs/architecture/17-database-schemas.md)

**Core Entities**:
```typescript
// Trip Model (from Prisma schema)
interface Trip {
  id: string;
  name: string;
  description?: string;
  startDate: DateTime;
  endDate: DateTime; 
  destination: string;
  coverImageUrl?: string;
  status: TripStatus; // PLANNING, CONFIRMED, IN_PROGRESS, COMPLETED, CANCELLED
  budgetAmount?: Decimal;
  budgetCurrency: string;
  settings: TripSettings; // JSONB for flexible configuration
  ownerId: string;
  participants: TripParticipant[];
  itineraryItems: ItineraryItem[];
  expenses: Expense[];
  messages: Message[];
  documents: Document[];
  version: number; // For optimistic locking
}
```

**Trip Participant Model**:
```typescript  
interface TripParticipant {
  id: string;
  tripId: string;
  userId: string;
  role: ParticipantRole; // OWNER, ADMIN, MEMBER, VIEWER
  status: ParticipantStatus; // PENDING, ACCEPTED, DECLINED
  joinedAt?: DateTime;
  invitedBy?: string;
}
```

**Trip Settings Structure (JSONB)**:
```typescript
interface TripSettings {
  visibility: 'public' | 'participants' | 'private';
  permissions: {
    canInvite: 'all' | 'admins' | 'owner';
    canEditItinerary: 'all' | 'admins' | 'owner';
    canAddExpenses: 'all' | 'admins';
    canSeeExpenses: 'all' | 'involved';
  };
  notifications: {
    dailyDigest: boolean;
    instantUpdates: boolean;
    reminderDaysBefore: number;
  };
  features: {
    expenses: boolean;
    itinerary: boolean; 
    messages: boolean;
    documents: boolean;
    polls: boolean;
  };
}
```

### API Specifications & Endpoints  
**Source**: [16-api-specifications-detailed.md](./docs/architecture/16-api-specifications-detailed.md)

**Required Trip Endpoints**:
- `GET /api/v2/trips` - List user trips with pagination, filtering, search
- `POST /api/v2/trips` - Create new trip with participant invitations
- `GET /api/v2/trips/{id}` - Get detailed trip information 
- `PUT /api/v2/trips/{id}` - Update trip with optimistic locking
- `DELETE /api/v2/trips/{id}` - Soft delete trip with confirmation
- `POST /api/v2/trips/{id}/participants` - Invite participants
- `PUT /api/v2/trips/{id}/participants/{userId}` - Update participant role
- `DELETE /api/v2/trips/{id}/participants/{userId}` - Remove participant

**Standard API Response Format**:
```typescript
interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: any;
    timestamp: string;
    path: string;
    requestId: string;
  };
  metadata?: {
    page?: number;
    limit?: number;
    total?: number;
    hasMore?: boolean;
  };
}
```

### Project Structure & File Locations
**Source**: [source-tree.md](./docs/architecture/source-tree.md)

**Backend API Structure**:
```
trip-sync-saas-v2/apps/api/src/
├── routes/
│   ├── trips.ts              # Trip CRUD endpoints
│   └── participants.ts       # Participant management endpoints  
├── services/
│   ├── trip.service.ts       # Trip business logic layer
│   ├── participant.service.ts # Participant management service
│   └── cache.service.ts      # Redis caching abstraction
├── middleware/
│   ├── auth.ts              # JWT authentication (existing)
│   ├── permissions.ts       # Trip-based permission checks
│   └── cache.ts             # Cache middleware for endpoints
├── types/
│   ├── trip.types.ts        # Trip-related TypeScript definitions
│   └── api.types.ts         # API response types
└── utils/
    ├── validation.ts        # Zod validation schemas
    └── realtime.ts          # Supabase Realtime utilities
```

### Real-time Architecture  
**Source**: [21-realtime-websocket-architecture.md](./docs/architecture/21-realtime-websocket-architecture.md)

**Supabase Realtime Integration**:
- **Change Data Capture**: Automatic broadcasting of trip table changes
- **WebSocket Connections**: Persistent connections for collaboration features  
- **Presence System**: Track online participants per trip
- **Operational Transformation**: Handle concurrent edits with conflict resolution
- **Event Broadcasting**: Custom events for trip-specific notifications

**Real-time Events**:
```typescript
// Trip update events
socket.on('trip-update', (data: {
  tripId: string;
  changes: Change[];
  updatedBy: string;  
  timestamp: string;
}) => { /* handle updates */ });

// Participant events  
socket.on('participant-joined', (data: {
  tripId: string;
  participant: TripParticipant;
}) => { /* handle new participant */ });
```

### Caching Strategy
**Source**: [08-caching-strategy-guide.md](./docs/implementation/08-caching-strategy-guide.md)

**Multi-Layer Caching**:
1. **Application Cache**: In-memory caching for frequently accessed trip data (TTL: 5 minutes)
2. **Redis Cache**: Distributed caching for trip lists and details (TTL: 15-60 minutes)  
3. **CDN Cache**: Static assets and computed trip statistics (TTL: 24 hours)

**Cache Invalidation Strategy**:
- **Immediate**: Trip updates invalidate related caches
- **Pattern-Based**: Use Redis key patterns for bulk invalidation
- **Event-Driven**: Cache warming triggered by high-frequency access patterns

### Row-Level Security (RLS) Integration
**Source**: [17-database-schemas.md](./docs/architecture/17-database-schemas.md)

**Critical RLS Policies**:
- Users can only view trips they participate in (ACCEPTED status)
- Only owners and admins can update trip settings
- Participants can view other participants based on trip privacy settings
- Trip data access respects participant roles and permissions

### Mobile App Compatibility Requirements  
**Source**: Backend API Foundation Epic

**API Contract Compatibility**:
- Trip response format must match mobile app's TypeScript types in `/trip-sync-mobile-v2/src/api/`
- Pagination and filtering must work with TanStack Query patterns
- Error responses must integrate with mobile app's error boundary system
- Real-time updates must work with mobile app's WebSocket implementation

**Expected Response Formats**:
```typescript
// Mobile app expects this trip list format
interface TripListResponse {
  trips: TripSummary[];
  metadata: {
    page: number;
    limit: number;
    total: number;
    hasMore: boolean;
  };
}
```

### Performance Requirements
**Source**: [09-performance-optimization.md](./docs/architecture/09-performance-optimization.md)

**Performance Targets**:
- Trip list API: <200ms response time
- Trip details API: <300ms response time  
- Real-time event delivery: <100ms latency
- Cache hit ratio: >80% for frequent queries
- Concurrent users per trip: Support 50+ active participants

### Error Handling & Validation
**Source**: Backend-2.1 established patterns

**Validation Strategy**:
- Use Zod schemas for all input validation
- Implement proper HTTP status codes (200, 201, 400, 401, 403, 404, 409, 500)
- Provide detailed validation error messages for client debugging
- Log structured errors for monitoring and debugging

**Conflict Resolution**:  
- Implement optimistic locking with version numbers
- Handle concurrent updates with proper conflict detection
- Provide merge strategies for non-conflicting changes
- Real-time conflict notification to active users

## Testing

### Testing Standards
**Source**: [06-testing-strategy.md](./docs/architecture/06-testing-strategy.md)

**Test File Locations**:
- Unit tests: `apps/api/src/test/unit/` - Test individual service methods and utilities
- Integration tests: `apps/api/src/test/integration/` - Test full API endpoint flows  
- E2E tests: `apps/api/src/test/e2e/` - Test complete user scenarios including real-time

**Testing Frameworks**:
- **Jest** with **Supertest** for API testing
- **Prisma Test Environment** for isolated database testing
- **Redis Memory Server** for cache testing  
- **WebSocket Test Client** for real-time functionality testing

**Required Test Coverage**:
- Unit Tests: 90% coverage for service layer methods
- Integration Tests: All CRUD operations and participant management
- Performance Tests: Load testing with 100+ concurrent users per trip
- Real-time Tests: WebSocket connection and event broadcasting validation

**Specific Testing Requirements**:
1. **Trip Lifecycle Tests**: Create → Read → Update → Delete with all status transitions
2. **Participant Management**: Role changes, invitations, removals with proper permissions  
3. **Real-time Collaboration**: Multiple users editing same trip concurrently
4. **Cache Behavior**: Cache hits, misses, invalidation under various scenarios
5. **Mobile Compatibility**: Response format validation against mobile app types
6. **Security Testing**: RLS policy enforcement and permission boundary validation

## Change Log
| Date | Version | Description | Author |
|------|---------|-------------|--------|
| 2025-08-26 | 1.0 | Initial story creation for Core Trip Management Module | Bob (Scrum Master) |
| 2025-08-26 | 1.1 | Story approved and ready for development implementation | Bob (Scrum Master) |

## Dev Agent Record
*This section will be populated by the development agent during implementation*

### Agent Model Used
*To be completed during development*

### Debug Log References
*To be completed during development*

### Completion Notes List
**Story Creation Complete**: Backend-3.1 story has been fully specified with:
- 6 comprehensive acceptance criteria covering all major functionality areas
- Detailed technical context from 15+ architecture documents
- Complete API endpoint specifications with mobile app compatibility
- Comprehensive data models and database schema references
- Testing requirements with specific coverage targets
- Performance and security requirements clearly defined

**Ready for Development**: All necessary technical context has been extracted and consolidated to minimize architect document reading during implementation.

**Task 1 Complete - Trip CRUD Endpoints Implementation**: ✅ **COMPLETED 2025-08-26**
- ✅ Created comprehensive Zod validation schemas (`trip.schemas.ts`) with all trip operations, date validation, and business rules
- ✅ Implemented full trip service layer (`trip.service.ts`) with business logic, optimistic locking, and participant management
- ✅ Built complete REST API endpoints (`trips.ts`) with pagination, filtering, search, and proper error handling
- ✅ Integrated with existing authentication middleware and security patterns
- ✅ Added participant management endpoints (GET/POST/PUT/DELETE /participants)
- ✅ Implemented soft delete functionality with proper status handling
- ✅ Applied consistent error handling and HTTP status codes (201, 400, 401, 403, 404, 409, 500)
- ✅ Created comprehensive test structure validating all endpoint functionality

### File List
**Story Creation Files**:
- `docs/stories/backend-3.1-core-trip-management-module.story.md` - Created comprehensive story specification

**Task 1 Implementation Files**:
- `apps/api/src/schemas/trip.schemas.ts` - Zod validation schemas for all trip operations
- `apps/api/src/services/trip.service.ts` - Complete trip business logic service layer
- `apps/api/src/routes/trips.ts` - Full REST API endpoints with participant management
- `apps/api/src/index.ts` - Updated to register trip routes
- `apps/api/tsconfig.json` - Updated path aliases for schemas
- `apps/api/src/__tests__/trips.test.ts` - Comprehensive test coverage for all endpoints

**Task 2 Implementation Files**:
- `apps/api/src/services/trip.service.ts` - Enhanced with comprehensive business logic methods (searchTrips, updateTripSettings, getTripStatistics, archiveTrip, restoreTrip, validateTripPermission)
- `apps/api/src/routes/trips.ts` - Added 5 new API endpoints for enhanced business logic (search, settings, statistics, archive, restore)
- `apps/api/src/middleware/security.ts` - Fixed TypeScript type issues for rate limiting configuration
- `apps/api/src/__tests__/trips.test.ts` - Added comprehensive tests for all enhanced business logic methods

**Task 4 Implementation Files**:
- `packages/database/prisma/schema.prisma` - Added InvitationToken model with JWT token hash storage, expiration tracking, and InvitationTokenStatus enum
- `apps/api/src/services/invitation.service.ts` - Comprehensive JWT-based invitation service with 7-day expiration, email verification, acceptance/decline workflows, and admin management
- `apps/api/src/routes/invitations.ts` - Complete invitation API endpoints (send, details, accept, decline, pending, cancel, cleanup)
- `apps/api/src/utils/responses.ts` - Standardized API response utility functions for consistent error handling
- `apps/api/src/services/trip.service.ts` - Updated inviteParticipant method to integrate with invitation token system
- `apps/api/src/routes/trips.ts` - Enhanced participant invitation endpoint to return invitation tokens
- `apps/api/src/index.ts` - Added invitation routes to main API routing
- `apps/api/src/__tests__/invitations.test.ts` - Comprehensive test coverage for invitation system workflows

**Task 5 Complete - Caching Layer Integration**: ✅ **COMPLETED 2025-08-26**
- ✅ Added Redis dependencies (ioredis, ioredis-mock) to package.json
- ✅ Created comprehensive Redis configuration with fallback (`src/config/redis.ts`)
- ✅ Implemented multi-layer cache service with Redis + in-memory fallback (`src/services/cache.service.ts`)
- ✅ Built cache middleware for HTTP requests (`src/middleware/cache.ts`)
- ✅ Integrated caching into trip routes with automatic invalidation
- ✅ Added cache performance monitoring and metrics endpoints (`src/routes/metrics.ts`)
- ✅ Enhanced health check with Redis connectivity status
- ✅ Implemented cache warming strategies and TTL management
- ✅ Created comprehensive test suite for cache functionality

**Task 6 Complete - Integration Testing**: ✅ **COMPLETED 2025-08-26**
- ✅ Validated comprehensive trip lifecycle integration tests (`__tests__/integration/trip-lifecycle.test.ts`)
- ✅ Confirmed participant management RBAC testing (`__tests__/integration/participant-management.test.ts`)
- ✅ Verified real-time WebSocket integration tests (`__tests__/integration/realtime-updates.test.ts`)
- ✅ Validated cache load testing scenarios (`__tests__/integration/cache-load-testing.test.ts`)
- ✅ Confirmed mobile API contract validation (`__tests__/integration/mobile-api-contract.test.ts`)
- ✅ Verified large dataset performance testing (`__tests__/integration/large-dataset-performance.test.ts`)
- ✅ All integration tests covering acceptance criteria AC 6.1-6.6 are comprehensive and complete

**Story Status**: ✅ **BACKEND-3.1 COMPLETED** - All 6 acceptance criteria fully implemented with comprehensive testing

## QA Results
*Results from QA Agent review of the completed story implementation*