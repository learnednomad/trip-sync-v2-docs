# Section 12: Backend Services Architecture

> **⚠️ IMPORTANT ARCHITECTURAL UPDATE**
> 
> This document has been updated to reflect the approved architecture decision:
> **Monolithic API with Domain Separation using Supabase + Abstractions**
> 
> See [TECH_STACK_DECISION.md](./TECH_STACK_DECISION.md) for the authoritative technical architecture.

## 12.1 Service Architecture Overview

### Monolithic Architecture with Domain-Driven Design

Trip Sync v2 uses a **monolithic API architecture** with clear domain boundaries, leveraging Supabase as the primary backend infrastructure while maintaining clean abstractions for flexibility.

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
    routes: [
      { path: '/auth/login', method: 'POST' },
      { path: '/auth/logout', method: 'POST' },
      { path: '/auth/refresh', method: 'POST' },
      { path: '/auth/verify', method: 'POST' },
      { path: '/auth/mfa/*', method: 'ALL' }
    ],
    services: ['AuthService', 'TokenService', 'MfaService'],
    repositories: ['UserRepository', 'SessionRepository'],
    events: ['user.authenticated', 'user.logged_out', 'mfa.enabled']
  },
  {
    name: 'trips',
    version: '2.0.0',
    routes: [
      { path: '/trips', method: 'GET' },
      { path: '/trips', method: 'POST' },
      { path: '/trips/:id', method: 'GET' },
      { path: '/trips/:id', method: 'PUT' },
      { path: '/trips/:id', method: 'DELETE' },
      { path: '/trips/:id/participants', method: 'ALL' },
      { path: '/trips/:id/itinerary', method: 'ALL' }
    ],
    services: ['TripService', 'ItineraryService', 'ParticipantService'],
    repositories: ['TripRepository', 'ItineraryRepository'],
    events: ['trip.created', 'trip.updated', 'participant.added']
  },
  {
    name: 'expenses',
    version: '2.0.0',
    routes: [
      { path: '/trips/:tripId/expenses', method: 'ALL' },
      { path: '/expenses/:id', method: 'ALL' },
      { path: '/expenses/:id/splits', method: 'ALL' },
      { path: '/expenses/settlements', method: 'GET' }
    ],
    services: ['ExpenseService', 'SplitService', 'SettlementService'],
    repositories: ['ExpenseRepository', 'SplitRepository'],
    events: ['expense.created', 'expense.settled', 'split.updated']
  },
  {
    name: 'sync',
    version: '2.0.0',
    routes: [
      { path: '/sync/pull', method: 'POST' },
      { path: '/sync/push', method: 'POST' },
      { path: '/sync/conflicts', method: 'GET' },
      { path: '/sync/resolve', method: 'POST' }
    ],
    services: ['SyncService', 'ConflictService', 'VersionService'],
    repositories: ['SyncRepository', 'ConflictRepository'],
    events: ['sync.started', 'sync.completed', 'conflict.detected']
  }
];
```

## 12.2 Technology Stack

### Core Backend Technologies

```typescript
// Backend Stack Configuration
export const backendStack = {
  // API Framework
  framework: 'Hono',
  version: '4.x',
  features: [
    'Edge-compatible',
    'TypeScript-first',
    'Middleware ecosystem',
    'Fast performance'
  ],

  // Database
  database: {
    primary: 'Supabase (PostgreSQL)',
    orm: 'Prisma',
    features: [
      'Type-safe queries',
      'Migrations',
      'Row Level Security (RLS)',
      'Real-time subscriptions'
    ]
  },

  // Caching
  cache: {
    provider: 'Redis (Upstash)',
    features: [
      'Edge-compatible',
      'Serverless Redis',
      'Auto-scaling',
      'Global replication'
    ]
  },

  // Queue System
  queue: {
    provider: 'BullMQ',
    backend: 'Redis',
    features: [
      'Job scheduling',
      'Retries',
      'Rate limiting',
      'Dashboard UI'
    ]
  },

  // Real-time
  realtime: {
    primary: 'Supabase Realtime',
    fallback: 'Socket.io',
    features: [
      'PostgreSQL CDC',
      'Presence',
      'Broadcast',
      'WebSocket fallback'
    ]
  },

  // File Storage
  storage: {
    provider: 'Supabase Storage',
    features: [
      'S3-compatible API',
      'CDN integration',
      'Image transformations',
      'Access policies'
    ]
  }
};
```

## 12.3 Abstraction Layer Architecture

### Clean Architecture Principles

```typescript
// Abstraction Interfaces
export namespace Abstractions {
  // Repository Pattern
  export interface IRepository<T> {
    findById(id: string): Promise<T | null>;
    findMany(filter: FilterQuery<T>): Promise<T[]>;
    create(data: CreateDto<T>): Promise<T>;
    update(id: string, data: UpdateDto<T>): Promise<T>;
    delete(id: string): Promise<void>;
  }

  // Service Layer
  export interface IService<T> {
    execute(input: T): Promise<Result>;
  }

  // Event Bus
  export interface IEventBus {
    publish<T>(event: string, data: T): Promise<void>;
    subscribe<T>(event: string, handler: EventHandler<T>): void;
    unsubscribe(event: string, handler: EventHandler): void;
  }

  // Cache Manager
  export interface ICacheManager {
    get<T>(key: string): Promise<T | null>;
    set<T>(key: string, value: T, ttl?: number): Promise<void>;
    delete(key: string): Promise<void>;
    flush(pattern?: string): Promise<void>;
  }

  // Storage Service
  export interface IStorageService {
    upload(file: File, path: string): Promise<string>;
    download(path: string): Promise<Blob>;
    delete(path: string): Promise<void>;
    getSignedUrl(path: string, expires?: number): Promise<string>;
  }

  // Authentication Service
  export interface IAuthService {
    authenticate(credentials: Credentials): Promise<AuthResult>;
    verify(token: string): Promise<User | null>;
    refresh(refreshToken: string): Promise<TokenPair>;
    logout(userId: string): Promise<void>;
  }
}
```

### Implementation Examples

```typescript
// Supabase Implementation
class SupabaseTripRepository implements Abstractions.IRepository<Trip> {
  constructor(private supabase: SupabaseClient, private prisma: PrismaClient) {}

  async findById(id: string): Promise<Trip | null> {
    // Use Prisma for complex queries
    return this.prisma.trip.findUnique({
      where: { id },
      include: {
        participants: true,
        itinerary: true,
        expenses: true
      }
    });
  }

  async create(data: CreateTripDto): Promise<Trip> {
    // Use Prisma for writes
    const trip = await this.prisma.trip.create({
      data,
      include: { participants: true }
    });

    // Publish real-time event via Supabase
    await this.supabase.channel('trips').send({
      type: 'broadcast',
      event: 'trip.created',
      payload: trip
    });

    return trip;
  }
}

// Alternative Implementation (for testing or migration)
class InMemoryTripRepository implements Abstractions.IRepository<Trip> {
  private trips: Map<string, Trip> = new Map();

  async findById(id: string): Promise<Trip | null> {
    return this.trips.get(id) || null;
  }

  async create(data: CreateTripDto): Promise<Trip> {
    const trip = { ...data, id: generateId() } as Trip;
    this.trips.set(trip.id, trip);
    return trip;
  }
}
```

## 12.4 API Structure

### Hono Application Setup

```typescript
// Main API Application
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { compress } from 'hono/compress';
import { secureHeaders } from 'hono/secure-headers';

// Domain Routers
import { authRouter } from './modules/auth/auth.router';
import { tripRouter } from './modules/trips/trip.router';
import { expenseRouter } from './modules/expenses/expense.router';
import { syncRouter } from './modules/sync/sync.router';

// Create app with middleware
const app = new Hono();

// Global Middleware
app.use('*', logger());
app.use('*', cors({
  origin: process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:3000'],
  credentials: true
}));
app.use('*', secureHeaders());
app.use('*', compress());

// Health Check
app.get('/health', (c) => {
  return c.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    version: process.env.API_VERSION || '2.0.0'
  });
});

// Mount Domain Routes
app.route('/api/v2/auth', authRouter);
app.route('/api/v2/trips', tripRouter);
app.route('/api/v2/expenses', expenseRouter);
app.route('/api/v2/sync', syncRouter);

// Error Handling
app.onError((err, c) => {
  console.error(`${err}`);
  return c.json({
    error: {
      message: err.message,
      code: err.code || 'INTERNAL_ERROR'
    }
  }, 500);
});

// 404 Handler
app.notFound((c) => {
  return c.json({
    error: {
      message: 'Route not found',
      code: 'NOT_FOUND'
    }
  }, 404);
});

export default app;
```

### Domain Module Structure

```typescript
// Example: Trip Module Structure
// /src/modules/trips/

// trip.router.ts
import { Hono } from 'hono';
import { TripController } from './trip.controller';
import { authMiddleware } from '../../middleware/auth';
import { validateMiddleware } from '../../middleware/validate';
import { CreateTripSchema, UpdateTripSchema } from './trip.schemas';

const router = new Hono();
const controller = new TripController();

// Apply auth to all routes
router.use('*', authMiddleware());

// Trip CRUD
router.get('/', controller.list);
router.post('/', validateMiddleware(CreateTripSchema), controller.create);
router.get('/:id', controller.get);
router.put('/:id', validateMiddleware(UpdateTripSchema), controller.update);
router.delete('/:id', controller.delete);

// Participants
router.get('/:id/participants', controller.listParticipants);
router.post('/:id/participants', controller.addParticipant);
router.delete('/:id/participants/:userId', controller.removeParticipant);

export { router as tripRouter };

// trip.service.ts
export class TripService {
  constructor(
    private tripRepo: ITripRepository,
    private eventBus: IEventBus,
    private cache: ICacheManager
  ) {}

  async createTrip(userId: string, data: CreateTripDto): Promise<Trip> {
    // Business logic
    const trip = await this.tripRepo.create({
      ...data,
      ownerId: userId,
      participants: [{ userId, role: 'owner' }]
    });

    // Publish event
    await this.eventBus.publish('trip.created', {
      tripId: trip.id,
      userId,
      timestamp: new Date()
    });

    // Invalidate cache
    await this.cache.delete(`user:${userId}:trips`);

    return trip;
  }

  async updateTrip(tripId: string, userId: string, data: UpdateTripDto): Promise<Trip> {
    // Check permissions
    const trip = await this.tripRepo.findById(tripId);
    if (!trip) throw new NotFoundError('Trip not found');
    
    const participant = trip.participants.find(p => p.userId === userId);
    if (!participant || !['owner', 'admin'].includes(participant.role)) {
      throw new ForbiddenError('Insufficient permissions');
    }

    // Update trip
    const updated = await this.tripRepo.update(tripId, data);

    // Publish event
    await this.eventBus.publish('trip.updated', {
      tripId,
      userId,
      changes: data,
      timestamp: new Date()
    });

    return updated;
  }
}
```

## 12.5 Database Integration

### Prisma Schema with Supabase

```prisma
// prisma/schema.prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL")
  directUrl = env("DIRECT_URL")
}

// User model
model User {
  id              String    @id @default(uuid())
  email           String    @unique
  username        String?   @unique
  firstName       String    @map("first_name")
  lastName        String    @map("last_name")
  avatarUrl       String?   @map("avatar_url")
  
  // Relations
  ownedTrips      Trip[]    @relation("TripOwner")
  participations  TripParticipant[]
  expenses        Expense[]
  expenseSplits   ExpenseSplit[]
  
  createdAt       DateTime  @default(now()) @map("created_at")
  updatedAt       DateTime  @updatedAt @map("updated_at")
  
  @@map("users")
}

// Trip model
model Trip {
  id              String    @id @default(uuid())
  name            String
  description     String?
  startDate       DateTime  @map("start_date")
  endDate         DateTime  @map("end_date")
  destination     String
  coverImage      String?   @map("cover_image")
  status          TripStatus @default(PLANNING)
  
  // Relations
  ownerId         String    @map("owner_id")
  owner           User      @relation("TripOwner", fields: [ownerId], references: [id])
  participants    TripParticipant[]
  itinerary       ItineraryItem[]
  expenses        Expense[]
  
  // Metadata
  metadata        Json?     @default("{}")
  createdAt       DateTime  @default(now()) @map("created_at")
  updatedAt       DateTime  @updatedAt @map("updated_at")
  
  @@index([ownerId])
  @@index([status])
  @@index([startDate, endDate])
  @@map("trips")
}

// Trip Participant junction table
model TripParticipant {
  id              String    @id @default(uuid())
  tripId          String    @map("trip_id")
  userId          String    @map("user_id")
  role            ParticipantRole @default(MEMBER)
  status          ParticipantStatus @default(PENDING)
  joinedAt        DateTime? @map("joined_at")
  
  // Relations
  trip            Trip      @relation(fields: [tripId], references: [id], onDelete: Cascade)
  user            User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  
  createdAt       DateTime  @default(now()) @map("created_at")
  updatedAt       DateTime  @updatedAt @map("updated_at")
  
  @@unique([tripId, userId])
  @@index([userId])
  @@map("trip_participants")
}

// Enums
enum TripStatus {
  PLANNING
  CONFIRMED
  IN_PROGRESS
  COMPLETED
  CANCELLED
}

enum ParticipantRole {
  OWNER
  ADMIN
  MEMBER
  VIEWER
}

enum ParticipantStatus {
  PENDING
  ACCEPTED
  DECLINED
}
```

### Row-Level Security (RLS) with Supabase

```sql
-- Enable RLS on all tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_participants ENABLE ROW LEVEL SECURITY;

-- Users can only see their own profile and friends
CREATE POLICY "Users can view own profile" ON users
  FOR SELECT USING (auth.uid() = id);

CREATE POLICY "Users can update own profile" ON users
  FOR UPDATE USING (auth.uid() = id);

-- Trip visibility based on participation
CREATE POLICY "Users can view trips they participate in" ON trips
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM trip_participants
      WHERE trip_participants.trip_id = trips.id
      AND trip_participants.user_id = auth.uid()
      AND trip_participants.status = 'ACCEPTED'
    )
  );

-- Only trip owners can delete trips
CREATE POLICY "Only owners can delete trips" ON trips
  FOR DELETE USING (owner_id = auth.uid());

-- Participants can only be added by trip admins
CREATE POLICY "Trip admins can add participants" ON trip_participants
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM trip_participants existing
      WHERE existing.trip_id = trip_participants.trip_id
      AND existing.user_id = auth.uid()
      AND existing.role IN ('OWNER', 'ADMIN')
    )
  );
```

## 12.6 Real-time Features

### Supabase Realtime Integration

```typescript
// Real-time Service with Abstraction
export class RealtimeService {
  private supabase: SupabaseClient;
  private channels: Map<string, RealtimeChannel> = new Map();

  constructor(supabase: SupabaseClient) {
    this.supabase = supabase;
  }

  // Subscribe to trip updates
  subscribeTripUpdates(tripId: string, handlers: {
    onUpdate?: (payload: Trip) => void;
    onParticipantJoined?: (payload: TripParticipant) => void;
    onExpenseAdded?: (payload: Expense) => void;
  }): () => void {
    const channel = this.supabase
      .channel(`trip:${tripId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'trips',
          filter: `id=eq.${tripId}`
        },
        (payload) => handlers.onUpdate?.(payload.new as Trip)
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'trip_participants',
          filter: `trip_id=eq.${tripId}`
        },
        (payload) => handlers.onParticipantJoined?.(payload.new as TripParticipant)
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'expenses',
          filter: `trip_id=eq.${tripId}`
        },
        (payload) => handlers.onExpenseAdded?.(payload.new as Expense)
      )
      .subscribe();

    this.channels.set(`trip:${tripId}`, channel);

    // Return unsubscribe function
    return () => {
      channel.unsubscribe();
      this.channels.delete(`trip:${tripId}`);
    };
  }

  // Presence tracking for trip participants
  async trackPresence(tripId: string, userId: string): Promise<() => void> {
    const channel = this.supabase.channel(`trip:${tripId}:presence`);

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        console.log('Presence state:', state);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({
            userId,
            onlineAt: new Date().toISOString()
          });
        }
      });

    return () => {
      channel.untrack();
      channel.unsubscribe();
    };
  }

  // Broadcast messages to trip participants
  async broadcastToTrip(tripId: string, event: string, payload: any): Promise<void> {
    const channel = this.supabase.channel(`trip:${tripId}`);
    
    await channel.send({
      type: 'broadcast',
      event,
      payload
    });
  }
}
```

## 12.7 Background Jobs

### BullMQ Job Processing

```typescript
// Job Queue Setup
import { Queue, Worker, QueueEvents } from 'bullmq';
import { Redis } from 'ioredis';

// Redis connection
const connection = new Redis({
  host: process.env.REDIS_HOST,
  port: parseInt(process.env.REDIS_PORT || '6379'),
  password: process.env.REDIS_PASSWORD,
  maxRetriesPerRequest: null
});

// Define job queues
export const queues = {
  email: new Queue('email', { connection }),
  sync: new Queue('sync', { connection }),
  notifications: new Queue('notifications', { connection }),
  analytics: new Queue('analytics', { connection })
};

// Email Worker
const emailWorker = new Worker('email', async (job) => {
  const { to, subject, template, data } = job.data;
  
  // Send email using provider
  await emailService.send({
    to,
    subject,
    template,
    data
  });
  
  return { sent: true, timestamp: new Date() };
}, {
  connection,
  concurrency: 5,
  limiter: {
    max: 100,
    duration: 60000 // 100 emails per minute
  }
});

// Sync Worker
const syncWorker = new Worker('sync', async (job) => {
  const { userId, tripId, changes } = job.data;
  
  // Process sync operation
  await syncService.processSync({
    userId,
    tripId,
    changes
  });
  
  return { synced: true, timestamp: new Date() };
}, {
  connection,
  concurrency: 10
});

// Job Scheduling Examples
export class JobScheduler {
  // Schedule email notification
  async scheduleEmail(data: EmailJobData, delay?: number): Promise<void> {
    await queues.email.add('send-email', data, {
      delay,
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000
      }
    });
  }

  // Schedule sync operation
  async scheduleSync(data: SyncJobData): Promise<void> {
    await queues.sync.add('sync-changes', data, {
      priority: data.priority || 0,
      removeOnComplete: true,
      removeOnFail: false
    });
  }

  // Recurring jobs
  async setupRecurringJobs(): Promise<void> {
    // Daily analytics aggregation
    await queues.analytics.add(
      'daily-aggregation',
      {},
      {
        repeat: {
          pattern: '0 2 * * *' // 2 AM daily
        }
      }
    );

    // Hourly sync check
    await queues.sync.add(
      'sync-check',
      {},
      {
        repeat: {
          every: 3600000 // Every hour
        }
      }
    );
  }
}
```

## 12.8 Error Handling & Monitoring

### Centralized Error Handling

```typescript
// Error Types
export class AppError extends Error {
  constructor(
    public message: string,
    public code: string,
    public statusCode: number = 500,
    public details?: any
  ) {
    super(message);
    this.name = this.constructor.name;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: any) {
    super(message, 'VALIDATION_ERROR', 400, details);
  }
}

export class NotFoundError extends AppError {
  constructor(message: string) {
    super(message, 'NOT_FOUND', 404);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message: string = 'Unauthorized') {
    super(message, 'UNAUTHORIZED', 401);
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string = 'Forbidden') {
    super(message, 'FORBIDDEN', 403);
  }
}

// Global Error Handler Middleware
export const errorHandler = (err: Error, c: Context) => {
  // Log error
  console.error({
    error: err.message,
    stack: err.stack,
    timestamp: new Date().toISOString(),
    path: c.req.path,
    method: c.req.method
  });

  // Handle known errors
  if (err instanceof AppError) {
    return c.json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details
      }
    }, err.statusCode);
  }

  // Handle Prisma errors
  if (err.name === 'PrismaClientKnownRequestError') {
    return c.json({
      error: {
        code: 'DATABASE_ERROR',
        message: 'Database operation failed'
      }
    }, 400);
  }

  // Default error
  return c.json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred'
    }
  }, 500);
};
```

### Monitoring & Observability

```typescript
// Monitoring Service
export class MonitoringService {
  // Track API metrics
  trackRequest(c: Context, duration: number): void {
    metrics.httpRequestDuration.observe(
      {
        method: c.req.method,
        route: c.req.path,
        status: c.res.status.toString()
      },
      duration
    );

    metrics.httpRequestTotal.inc({
      method: c.req.method,
      route: c.req.path,
      status: c.res.status.toString()
    });
  }

  // Track business metrics
  trackBusinessEvent(event: string, properties?: Record<string, any>): void {
    metrics.businessEvents.inc({
      event,
      ...properties
    });
  }

  // Health checks
  async checkHealth(): Promise<HealthStatus> {
    const checks = await Promise.allSettled([
      this.checkDatabase(),
      this.checkRedis(),
      this.checkSupabase(),
      this.checkStorage()
    ]);

    const status = checks.every(c => c.status === 'fulfilled') 
      ? 'healthy' 
      : 'degraded';

    return {
      status,
      timestamp: new Date().toISOString(),
      checks: {
        database: checks[0].status === 'fulfilled',
        redis: checks[1].status === 'fulfilled',
        supabase: checks[2].status === 'fulfilled',
        storage: checks[3].status === 'fulfilled'
      }
    };
  }

  private async checkDatabase(): Promise<boolean> {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  }

  private async checkRedis(): Promise<boolean> {
    await redis.ping();
    return true;
  }

  private async checkSupabase(): Promise<boolean> {
    const { error } = await supabase.from('health_check').select('*').limit(1);
    if (error) throw error;
    return true;
  }

  private async checkStorage(): Promise<boolean> {
    const { data, error } = await supabase.storage.getBucket('health-check');
    if (error) throw error;
    return true;
  }
}
```

## 12.9 Deployment Architecture

### Edge Deployment with Vercel

```yaml
# vercel.json
{
  "functions": {
    "api/index.ts": {
      "runtime": "@vercel/node@3",
      "maxDuration": 30,
      "environment": {
        "DATABASE_URL": "@supabase_database_url",
        "DIRECT_URL": "@supabase_direct_url",
        "REDIS_URL": "@upstash_redis_url",
        "SUPABASE_URL": "@supabase_url",
        "SUPABASE_ANON_KEY": "@supabase_anon_key",
        "SUPABASE_SERVICE_KEY": "@supabase_service_key"
      }
    }
  },
  "rewrites": [
    {
      "source": "/api/(.*)",
      "destination": "/api"
    }
  ],
  "headers": [
    {
      "source": "/api/(.*)",
      "headers": [
        {
          "key": "Access-Control-Allow-Origin",
          "value": "*"
        },
        {
          "key": "Access-Control-Allow-Methods",
          "value": "GET,POST,PUT,DELETE,OPTIONS"
        }
      ]
    }
  ]
}
```

### Environment Configuration

```typescript
// config/env.ts
import { z } from 'zod';

const envSchema = z.object({
  // Database
  DATABASE_URL: z.string().url(),
  DIRECT_URL: z.string().url(),
  
  // Supabase
  SUPABASE_URL: z.string().url(),
  SUPABASE_ANON_KEY: z.string(),
  SUPABASE_SERVICE_KEY: z.string(),
  
  // Redis
  REDIS_URL: z.string().url(),
  
  // API
  API_VERSION: z.string().default('2.0.0'),
  NODE_ENV: z.enum(['development', 'staging', 'production']),
  
  // Auth
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().default('7d'),
  
  // External Services
  SENDGRID_API_KEY: z.string().optional(),
  STRIPE_SECRET_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional()
});

export const env = envSchema.parse(process.env);
```

## 12.10 Migration Path

### From Microservices to Monolith

This architecture represents a strategic simplification from the originally proposed microservices architecture. The monolithic approach with domain separation provides:

1. **Reduced Complexity**: Single deployment, single database
2. **Faster Development**: No inter-service communication overhead
3. **Easier Testing**: Simplified test setup
4. **Cost Efficiency**: Fewer resources required
5. **Future Flexibility**: Can extract to microservices when needed

### When to Consider Microservices

Consider migrating to microservices when:
- Daily active users exceed 100,000
- Team size grows beyond 20 developers
- Specific domains require independent scaling
- Regulatory requirements demand service isolation
- Performance bottlenecks can't be resolved within monolith

### Extraction Strategy

```typescript
// Current: Monolith with domain modules
app.route('/api/v2/trips', tripRouter);

// Future: Extract to microservice
// 1. Deploy trip service separately
// 2. Proxy requests from monolith to service
// 3. Gradually migrate clients to direct service calls
// 4. Remove trip module from monolith
```

---

*This architecture prioritizes simplicity, developer velocity, and cost-effectiveness while maintaining the flexibility to scale and evolve as the product grows.*