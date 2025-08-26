# Trip Sync v2 Backend Coding Standards

## 1. Introduction

This document outlines the comprehensive backend coding standards for Trip Sync v2, covering API development with Hono, database operations with Prisma/Supabase, background jobs with BullMQ, and infrastructure patterns. It serves as the definitive guide for backend development, ensuring consistency with VERSION_ALIGNMENT.md and the existing coding standards.

**Relationship to General Coding Standards:**
This document extends `docs/architecture/coding-standards.md` with backend-specific patterns and must be used in conjunction with the general standards. All version specifications reference `docs/architecture/VERSION_ALIGNMENT.md` as the single source of truth.

## 2. Version Alignment

All backend components must use the versions specified in `docs/architecture/VERSION_ALIGNMENT.md`:

```json
{
  "hono": "^4.6.13",
  "prisma": "^6.1.0",
  "@prisma/client": "^6.1.0",
  "typescript": "^5.8.3",
  "zod": "^3.23.8",
  "bullmq": "^5.30.2",
  "socket.io": "^4.8.1",
  "redis": "^7.4.0",
  "@supabase/supabase-js": "^2.47.10"
}
```

## 3. Project Structure

```
trip-sync-saas-v2/
├── apps/
│   ├── api/                      # Hono API service
│   │   ├── src/
│   │   │   ├── routes/           # Route handlers
│   │   │   ├── services/         # Business logic
│   │   │   ├── repositories/     # Data access layer
│   │   │   ├── middleware/       # Custom middleware
│   │   │   ├── validators/       # Zod schemas
│   │   │   ├── utils/            # Utilities
│   │   │   └── types/            # TypeScript types
│   │   └── tests/                # Test files
│   ├── workers/                  # Background job workers
│   │   ├── src/
│   │   │   ├── queues/           # Queue definitions
│   │   │   ├── workers/          # Worker implementations
│   │   │   └── jobs/             # Job handlers
│   │   └── tests/
│   └── realtime/                 # Socket.io server
│       ├── src/
│       │   ├── handlers/         # Event handlers
│       │   ├── middleware/       # Socket middleware
│       │   └── rooms/            # Room management
│       └── tests/
├── packages/
│   ├── database/                 # Prisma schema and migrations
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   ├── migrations/
│   │   │   └── seed.ts
│   │   └── src/
│   │       └── client.ts         # Prisma client
│   ├── shared/                   # Shared utilities
│   │   ├── types/                # Shared TypeScript types
│   │   ├── constants/            # Shared constants
│   │   └── utils/                # Shared utilities
│   └── supabase/                 # Supabase client and types
│       ├── src/
│       │   ├── client.ts
│       │   └── types.ts
│       └── migrations/           # Supabase-specific migrations
└── infrastructure/               # IaC and deployment configs
```

## 4. API Development Standards (Hono)

### 4.1 Application Structure

```typescript
// apps/api/src/app.ts
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { compress } from 'hono/compress';
import { secureHeaders } from 'hono/secure-headers';
import { errorHandler } from './middleware/error-handler';

export const createApp = () => {
  const app = new Hono();
  
  // Global middleware (order matters)
  app.use('*', logger());
  app.use('*', secureHeaders());
  app.use('*', cors({
    origin: process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:3000'],
    credentials: true,
  }));
  app.use('*', compress());
  
  // API versioning
  const v1 = new Hono();
  
  // Mount route modules
  v1.route('/trips', tripsRouter);
  v1.route('/users', usersRouter);
  v1.route('/auth', authRouter);
  
  // Mount versioned API
  app.route('/api/v1', v1);
  
  // Global error handler
  app.onError(errorHandler);
  
  // Health check
  app.get('/health', (c) => c.json({ status: 'ok', timestamp: Date.now() }));
  
  return app;
};
```

### 4.2 Route Handler Patterns

```typescript
// apps/api/src/routes/trips.ts
import { Hono } from 'hono';
import { validator } from 'hono/validator';
import { authMiddleware } from '../middleware/auth';
import { CreateTripSchema, UpdateTripSchema } from '../validators/trip';
import { TripService } from '../services/trip-service';

export const tripsRouter = new Hono();

// Dependency injection
const tripService = new TripService();

// GET /trips - List user's trips
tripsRouter.get(
  '/',
  authMiddleware(),
  async (c) => {
    const userId = c.get('userId');
    const query = c.req.query();
    
    const trips = await tripService.getUserTrips(userId, {
      page: parseInt(query.page || '1'),
      limit: parseInt(query.limit || '10'),
      status: query.status,
    });
    
    return c.json({
      success: true,
      data: trips,
      meta: {
        page: trips.page,
        total: trips.total,
      },
    });
  }
);

// POST /trips - Create new trip
tripsRouter.post(
  '/',
  authMiddleware(),
  validator('json', CreateTripSchema),
  async (c) => {
    const data = c.req.valid('json');
    const userId = c.get('userId');
    
    const trip = await tripService.createTrip(data, userId);
    
    return c.json({
      success: true,
      data: trip,
    }, 201);
  }
);

// PUT /trips/:id - Update trip
tripsRouter.put(
  '/:id',
  authMiddleware(),
  validator('json', UpdateTripSchema),
  async (c) => {
    const tripId = c.req.param('id');
    const updates = c.req.valid('json');
    const userId = c.get('userId');
    
    const trip = await tripService.updateTrip(tripId, updates, userId);
    
    return c.json({
      success: true,
      data: trip,
    });
  }
);
```

### 4.3 Validation Patterns (Zod)

```typescript
// apps/api/src/validators/trip.ts
import { z } from 'zod';

// Base schemas
const DateStringSchema = z.string().datetime();

const CoordinatesSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

// Request schemas
export const CreateTripSchema = z.object({
  title: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  startDate: DateStringSchema,
  endDate: DateStringSchema,
  destination: z.string().min(1).max(100),
  coordinates: CoordinatesSchema.optional(),
  budget: z.number().positive().optional(),
  isPrivate: z.boolean().default(false),
}).refine(
  (data) => new Date(data.endDate) > new Date(data.startDate),
  {
    message: "End date must be after start date",
    path: ["endDate"],
  }
);

export const UpdateTripSchema = CreateTripSchema.partial();

// Response schemas
export const TripResponseSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  description: z.string().nullable(),
  startDate: z.string(),
  endDate: z.string(),
  destination: z.string(),
  coordinates: CoordinatesSchema.nullable(),
  budget: z.number().nullable(),
  spent: z.number(),
  userId: z.string().uuid(),
  participants: z.array(z.object({
    id: z.string().uuid(),
    name: z.string(),
    email: z.string().email(),
    avatar: z.string().url().nullable(),
  })),
  createdAt: z.string(),
  updatedAt: z.string(),
});

// Type inference
export type CreateTripDto = z.infer<typeof CreateTripSchema>;
export type UpdateTripDto = z.infer<typeof UpdateTripSchema>;
export type TripResponse = z.infer<typeof TripResponseSchema>;
```

## 5. Service Layer Patterns

### 5.1 Service Implementation

```typescript
// apps/api/src/services/trip-service.ts
import { TripRepository } from '../repositories/trip-repository';
import { UserRepository } from '../repositories/user-repository';
import { NotificationService } from './notification-service';
import { EmailQueue } from '../queues/email-queue';
import { CreateTripDto, UpdateTripDto, TripResponse } from '../validators/trip';
import { AppError, ConflictError, NotFoundError, AuthorizationError } from '../utils/errors';

export class TripService {
  constructor(
    private tripRepo = new TripRepository(),
    private userRepo = new UserRepository(),
    private notificationService = new NotificationService(),
    private emailQueue = new EmailQueue()
  ) {}

  async createTrip(data: CreateTripDto, userId: string): Promise<TripResponse> {
    // Business validation
    await this.validateTripDates(data.startDate, data.endDate, userId);
    await this.checkUserTripLimit(userId);
    
    // Generate trip code
    const code = this.generateTripCode();
    
    // Create trip
    const trip = await this.tripRepo.create({
      ...data,
      userId,
      code,
      status: 'PLANNING',
    });
    
    // Trigger side effects
    await this.notificationService.notifyTripCreated(trip);
    await this.emailQueue.add('trip-welcome', {
      tripId: trip.id,
      userId,
    });
    
    return this.toResponse(trip);
  }

  async updateTrip(
    tripId: string,
    updates: UpdateTripDto,
    userId: string
  ): Promise<TripResponse> {
    // Check permissions
    const trip = await this.tripRepo.findById(tripId);
    if (!trip) throw new NotFoundError('Trip', tripId);
    
    if (!this.userCanModifyTrip(trip, userId)) {
      throw new AuthorizationError('You cannot modify this trip');
    }
    
    // Validate updates
    if (updates.startDate || updates.endDate) {
      await this.validateTripDates(
        updates.startDate || trip.startDate,
        updates.endDate || trip.endDate,
        userId,
        tripId
      );
    }
    
    // Update trip
    const updated = await this.tripRepo.update(tripId, updates);
    
    // Notify participants
    if (trip.participants.length > 0) {
      await this.notificationService.notifyTripUpdated(updated, trip.participants);
    }
    
    return this.toResponse(updated);
  }

  private async validateTripDates(
    startDate: string,
    endDate: string,
    userId: string,
    excludeTripId?: string
  ): Promise<void> {
    // Check for overlapping trips
    const userTrips = await this.tripRepo.findByUser(userId);
    
    const overlapping = userTrips.find(trip => {
      if (trip.id === excludeTripId) return false;
      
      const tripStart = new Date(trip.startDate);
      const tripEnd = new Date(trip.endDate);
      const newStart = new Date(startDate);
      const newEnd = new Date(endDate);
      
      return (
        (newStart >= tripStart && newStart <= tripEnd) ||
        (newEnd >= tripStart && newEnd <= tripEnd) ||
        (newStart <= tripStart && newEnd >= tripEnd)
      );
    });
    
    if (overlapping) {
      throw new ConflictError('Trip dates overlap with existing trip');
    }
  }

  private async checkUserTripLimit(userId: string): Promise<void> {
    const user = await this.userRepo.findById(userId);
    const tripCount = await this.tripRepo.countByUser(userId);
    
    const limit = user.subscription === 'PREMIUM' ? 50 : 10;
    
    if (tripCount >= limit) {
      throw new ConflictError(`Trip limit reached (${limit} trips)`);
    }
  }

  private generateTripCode(): string {
    return Math.random().toString(36).substring(2, 10).toUpperCase();
  }

  private userCanModifyTrip(trip: any, userId: string): boolean {
    return trip.userId === userId || 
           trip.participants.some((p: any) => p.id === userId && p.role === 'ADMIN');
  }

  private toResponse(trip: any): TripResponse {
    return TripResponseSchema.parse(trip);
  }
}
```

## 6. Repository Layer Patterns

### 6.1 Repository Implementation

```typescript
// apps/api/src/repositories/trip-repository.ts
import { PrismaClient, Prisma, Trip } from '@prisma/client';
import { prisma } from '@trip-sync/database';

export class TripRepository {
  constructor(private db: PrismaClient = prisma) {}

  async findById(id: string): Promise<Trip | null> {
    return this.db.trip.findUnique({
      where: { id },
      include: this.defaultIncludes(),
    });
  }

  async findByUser(
    userId: string,
    options?: {
      page?: number;
      limit?: number;
      status?: string;
    }
  ): Promise<Trip[]> {
    const page = options?.page || 1;
    const limit = options?.limit || 10;
    
    return this.db.trip.findMany({
      where: {
        OR: [
          { userId },
          { participants: { some: { id: userId } } },
        ],
        ...(options?.status && { status: options.status }),
      },
      include: this.defaultIncludes(),
      orderBy: { startDate: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    });
  }

  async create(data: Prisma.TripCreateInput): Promise<Trip> {
    return this.db.trip.create({
      data,
      include: this.defaultIncludes(),
    });
  }

  async update(id: string, data: Prisma.TripUpdateInput): Promise<Trip> {
    return this.db.trip.update({
      where: { id },
      data,
      include: this.defaultIncludes(),
    });
  }

  async delete(id: string): Promise<void> {
    await this.db.trip.delete({ where: { id } });
  }

  async countByUser(userId: string): Promise<number> {
    return this.db.trip.count({
      where: {
        OR: [
          { userId },
          { participants: { some: { id: userId } } },
        ],
      },
    });
  }

  async addParticipant(tripId: string, userId: string): Promise<void> {
    await this.db.trip.update({
      where: { id: tripId },
      data: {
        participants: {
          connect: { id: userId },
        },
      },
    });
  }

  async removeParticipant(tripId: string, userId: string): Promise<void> {
    await this.db.trip.update({
      where: { id: tripId },
      data: {
        participants: {
          disconnect: { id: userId },
        },
      },
    });
  }

  // Transaction example
  async transferOwnership(
    tripId: string,
    fromUserId: string,
    toUserId: string
  ): Promise<Trip> {
    return this.db.$transaction(async (tx) => {
      // Verify current owner
      const trip = await tx.trip.findUnique({
        where: { id: tripId, userId: fromUserId },
      });
      
      if (!trip) {
        throw new Error('Trip not found or not owned by user');
      }
      
      // Transfer ownership
      const updated = await tx.trip.update({
        where: { id: tripId },
        data: { userId: toUserId },
        include: this.defaultIncludes(),
      });
      
      // Create audit log
      await tx.auditLog.create({
        data: {
          action: 'TRIP_OWNERSHIP_TRANSFER',
          entityType: 'TRIP',
          entityId: tripId,
          userId: fromUserId,
          metadata: {
            from: fromUserId,
            to: toUserId,
          },
        },
      });
      
      return updated;
    });
  }

  private defaultIncludes() {
    return {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          avatar: true,
        },
      },
      participants: {
        select: {
          id: true,
          name: true,
          email: true,
          avatar: true,
        },
      },
      itinerary: true,
      _count: {
        select: {
          expenses: true,
          photos: true,
        },
      },
    };
  }
}
```

## 7. Database Standards (Prisma/Supabase)

### 7.1 Schema Conventions

```prisma
// packages/database/prisma/schema.prisma

generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// Enum naming: PascalCase
enum TripStatus {
  PLANNING
  ACTIVE
  COMPLETED
  CANCELLED
}

enum UserRole {
  USER
  ADMIN
  SUPER_ADMIN
}

// Table naming: snake_case (maps to PascalCase model)
model User {
  id            String    @id @default(uuid())
  email         String    @unique
  name          String?
  passwordHash  String?   @map("password_hash")
  role          UserRole  @default(USER)
  emailVerified Boolean   @default(false) @map("email_verified")
  
  // Timestamps (always include)
  createdAt     DateTime  @default(now()) @map("created_at")
  updatedAt     DateTime  @updatedAt @map("updated_at")
  deletedAt     DateTime? @map("deleted_at") // Soft delete
  
  // Relations
  trips         Trip[]    @relation("TripOwner")
  participations Trip[]   @relation("TripParticipants")
  
  // Indexes
  @@index([email])
  @@index([createdAt])
  @@map("users")
}

model Trip {
  id            String     @id @default(uuid())
  title         String
  description   String?
  code          String     @unique
  status        TripStatus @default(PLANNING)
  
  // Foreign keys: camelCase with suffix
  userId        String     @map("user_id")
  user          User       @relation("TripOwner", fields: [userId], references: [id])
  
  // Dates
  startDate     DateTime   @map("start_date")
  endDate       DateTime   @map("end_date")
  
  // Money fields: use Decimal
  totalBudget   Decimal?   @map("total_budget") @db.Decimal(10, 2)
  spentBudget   Decimal    @default(0) @map("spent_budget") @db.Decimal(10, 2)
  
  // JSON fields
  metadata      Json?      @db.JsonB
  
  // Timestamps
  createdAt     DateTime   @default(now()) @map("created_at")
  updatedAt     DateTime   @updatedAt @map("updated_at")
  
  // Relations
  participants  User[]     @relation("TripParticipants")
  itinerary     ItineraryItem[]
  expenses      Expense[]
  
  // Composite indexes
  @@index([userId, status])
  @@index([startDate, endDate])
  @@index([code])
  @@map("trips")
}
```

### 7.2 Migration Patterns

```typescript
// Migration naming: packages/database/prisma/migrations/YYYYMMDDHHMMSS_descriptive_name

// Safe migration practices
// 1. Always create indexes CONCURRENTLY in production
// 2. Add columns with NULL first, then populate, then add NOT NULL
// 3. Never rename columns directly - add new, migrate data, drop old

// Example: scripts/safe-migration.ts
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export async function addTripPriorityColumn() {
  // Step 1: Add nullable column
  await prisma.$executeRaw`
    ALTER TABLE trips 
    ADD COLUMN IF NOT EXISTS priority INTEGER;
  `;
  
  // Step 2: Populate with default values
  await prisma.$executeRaw`
    UPDATE trips 
    SET priority = 
      CASE 
        WHEN status = 'ACTIVE' THEN 1
        WHEN status = 'PLANNING' THEN 2
        ELSE 3
      END
    WHERE priority IS NULL;
  `;
  
  // Step 3: Add NOT NULL constraint
  await prisma.$executeRaw`
    ALTER TABLE trips 
    ALTER COLUMN priority SET NOT NULL,
    ALTER COLUMN priority SET DEFAULT 2;
  `;
  
  // Step 4: Add index
  await prisma.$executeRaw`
    CREATE INDEX CONCURRENTLY IF NOT EXISTS 
    trips_priority_idx ON trips(priority);
  `;
}
```

## 8. Supabase Integration

### 8.1 Client Configuration

```typescript
// packages/supabase/src/client.ts
import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';

// Service client for backend
export const supabaseAdmin = createClient<Database>(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_KEY!,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      headers: {
        'x-application': 'trip-sync-backend',
      },
    },
  }
);

// Anon client for public operations
export const supabaseAnon = createClient<Database>(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_ANON_KEY!
);
```

### 8.2 Row-Level Security (RLS) Patterns

```sql
-- Supabase RLS policies

-- Enable RLS
ALTER TABLE trips ENABLE ROW LEVEL SECURITY;

-- Policy: Users can view their own trips
CREATE POLICY "Users can view own trips" ON trips
  FOR SELECT
  USING (
    auth.uid() = user_id OR
    auth.uid() IN (
      SELECT user_id FROM trip_participants 
      WHERE trip_id = trips.id
    )
  );

-- Policy: Users can create trips
CREATE POLICY "Users can create trips" ON trips
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Policy: Only trip owners can update
CREATE POLICY "Owners can update trips" ON trips
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Policy: Only trip owners can delete
CREATE POLICY "Owners can delete trips" ON trips
  FOR DELETE
  USING (auth.uid() = user_id);

-- Function: Check user trip limit
CREATE OR REPLACE FUNCTION check_trip_limit()
RETURNS TRIGGER AS $$
DECLARE
  trip_count INTEGER;
  user_subscription TEXT;
  max_trips INTEGER;
BEGIN
  -- Get user's current trip count
  SELECT COUNT(*) INTO trip_count
  FROM trips
  WHERE user_id = NEW.user_id;
  
  -- Get user subscription
  SELECT subscription INTO user_subscription
  FROM users
  WHERE id = NEW.user_id;
  
  -- Set limit based on subscription
  max_trips := CASE user_subscription
    WHEN 'PREMIUM' THEN 50
    ELSE 10
  END;
  
  -- Check limit
  IF trip_count >= max_trips THEN
    RAISE EXCEPTION 'Trip limit exceeded (% trips)', max_trips;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger: Enforce trip limit
CREATE TRIGGER enforce_trip_limit
  BEFORE INSERT ON trips
  FOR EACH ROW
  EXECUTE FUNCTION check_trip_limit();
```

### 8.3 Realtime Subscriptions

```typescript
// apps/api/src/services/supabase-realtime.ts
import { supabaseAdmin } from '@trip-sync/supabase';

export class SupabaseRealtimeService {
  subscribeToTripUpdates(tripId: string, callback: (payload: any) => void) {
    return supabaseAdmin
      .channel(`trip:${tripId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'trips',
          filter: `id=eq.${tripId}`,
        },
        callback
      )
      .subscribe();
  }

  subscribeToUserNotifications(userId: string, callback: (payload: any) => void) {
    return supabaseAdmin
      .channel(`user:${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`,
        },
        callback
      )
      .subscribe();
  }

  broadcastPresence(tripId: string, userId: string, status: 'online' | 'offline') {
    return supabaseAdmin
      .channel(`trip:${tripId}:presence`)
      .track({
        user_id: userId,
        online_at: new Date().toISOString(),
        status,
      });
  }
}
```

## 9. Background Jobs (BullMQ)

### 9.1 Queue Configuration

```typescript
// apps/workers/src/queues/index.ts
import { Queue, QueueOptions } from 'bullmq';
import { Redis } from 'ioredis';

const redis = new Redis({
  host: process.env.REDIS_HOST,
  port: parseInt(process.env.REDIS_PORT || '6379'),
  password: process.env.REDIS_PASSWORD,
  maxRetriesPerRequest: null,
});

const defaultQueueOptions: QueueOptions = {
  connection: redis,
  defaultJobOptions: {
    removeOnComplete: {
      age: 3600, // 1 hour
      count: 100,
    },
    removeOnFail: {
      age: 86400, // 24 hours
      count: 1000,
    },
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 2000,
    },
  },
};

// Queue definitions
export const queues = {
  email: new Queue('email', defaultQueueOptions),
  notifications: new Queue('notifications', defaultQueueOptions),
  sync: new Queue('sync', defaultQueueOptions),
  exports: new Queue('exports', defaultQueueOptions),
  cleanup: new Queue('cleanup', defaultQueueOptions),
};

// Priority queue example
export const priorityQueue = new Queue('priority', {
  ...defaultQueueOptions,
  defaultJobOptions: {
    ...defaultQueueOptions.defaultJobOptions,
    priority: 1,
  },
});
```

### 9.2 Worker Implementation

```typescript
// apps/workers/src/workers/email-worker.ts
import { Worker, Job } from 'bullmq';
import { EmailService } from '../services/email-service';

export class EmailWorker {
  private worker: Worker;
  private emailService = new EmailService();

  constructor() {
    this.worker = new Worker(
      'email',
      async (job: Job) => {
        const { type, payload } = job.data;
        
        switch (type) {
          case 'TRIP_INVITATION':
            return await this.sendTripInvitation(payload);
          case 'TRIP_REMINDER':
            return await this.sendTripReminder(payload);
          case 'TRIP_SUMMARY':
            return await this.sendTripSummary(payload);
          default:
            throw new Error(`Unknown email type: ${type}`);
        }
      },
      {
        connection: redis,
        concurrency: 5,
        limiter: {
          max: 100,
          duration: 60000, // 100 emails per minute
        },
      }
    );

    // Event handlers
    this.worker.on('completed', (job) => {
      console.log(`Email job ${job.id} completed`);
    });

    this.worker.on('failed', (job, err) => {
      console.error(`Email job ${job?.id} failed:`, err);
      // Send to error tracking
      Sentry.captureException(err, {
        extra: { jobId: job?.id, jobData: job?.data },
      });
    });
  }

  private async sendTripInvitation(payload: any) {
    const { email, tripName, inviterName, inviteCode } = payload;
    
    await this.emailService.send({
      to: email,
      subject: `You're invited to ${tripName}!`,
      template: 'trip-invitation',
      data: {
        tripName,
        inviterName,
        inviteCode,
        acceptUrl: `${process.env.APP_URL}/trips/join/${inviteCode}`,
      },
    });
  }

  async shutdown() {
    await this.worker.close();
  }
}
```

## 10. Error Handling

### 10.1 Error Classes

```typescript
// apps/api/src/utils/errors.ts
export class AppError extends Error {
  constructor(
    message: string,
    public statusCode: number = 500,
    public code: string = 'INTERNAL_ERROR',
    public isOperational: boolean = true
  ) {
    super(message);
    this.name = this.constructor.name;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, public errors?: any) {
    super(message, 400, 'VALIDATION_ERROR');
  }
}

export class AuthenticationError extends AppError {
  constructor(message: string = 'Authentication required') {
    super(message, 401, 'AUTH_ERROR');
  }
}

export class AuthorizationError extends AppError {
  constructor(message: string = 'Insufficient permissions') {
    super(message, 403, 'AUTHZ_ERROR');
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string, id?: string) {
    const message = id 
      ? `${resource} with id ${id} not found`
      : `${resource} not found`;
    super(message, 404, 'NOT_FOUND');
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(message, 409, 'CONFLICT');
  }
}

export class RateLimitError extends AppError {
  constructor(public retryAfter?: number) {
    super('Too many requests', 429, 'RATE_LIMIT');
  }
}
```

### 10.2 Global Error Handler

```typescript
// apps/api/src/middleware/error-handler.ts
import { Context } from 'hono';
import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';
import { AppError } from '../utils/errors';

export const errorHandler = (err: Error, c: Context) => {
  // Log error
  console.error({
    error: err.message,
    stack: err.stack,
    url: c.req.url,
    method: c.req.method,
    userId: c.get('userId'),
    correlationId: c.get('correlationId'),
  });
  
  // Handle known errors
  if (err instanceof AppError) {
    return c.json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
      },
      correlationId: c.get('correlationId'),
    }, err.statusCode);
  }
  
  // Handle Prisma errors
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      return c.json({
        success: false,
        error: {
          code: 'DUPLICATE_ENTRY',
          message: 'A record with this value already exists',
        },
      }, 409);
    }
  }
  
  // Handle Zod errors
  if (err instanceof ZodError) {
    return c.json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request data',
        details: err.errors,
      },
    }, 400);
  }
  
  // Default error
  return c.json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: process.env.NODE_ENV === 'production' 
        ? 'An unexpected error occurred'
        : err.message,
    },
    correlationId: c.get('correlationId'),
  }, 500);
};
```

## 11. Testing Standards

### 11.1 Unit Testing

```typescript
// apps/api/tests/services/trip-service.test.ts
import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { TripService } from '../../src/services/trip-service';
import { TripRepository } from '../../src/repositories/trip-repository';
import { ConflictError } from '../../src/utils/errors';

jest.mock('../../src/repositories/trip-repository');

describe('TripService', () => {
  let service: TripService;
  let tripRepo: jest.Mocked<TripRepository>;
  
  beforeEach(() => {
    tripRepo = new TripRepository() as jest.Mocked<TripRepository>;
    service = new TripService(tripRepo);
  });
  
  describe('createTrip', () => {
    it('should create a trip successfully', async () => {
      const createDto = {
        title: 'Test Trip',
        startDate: '2024-07-01',
        endDate: '2024-07-15',
      };
      
      tripRepo.findByUser.mockResolvedValue([]);
      tripRepo.create.mockResolvedValue({
        id: 'trip-1',
        ...createDto,
        userId: 'user-1',
      });
      
      const result = await service.createTrip(createDto, 'user-1');
      
      expect(result).toHaveProperty('id', 'trip-1');
      expect(tripRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Test Trip',
          status: 'PLANNING',
        })
      );
    });
    
    it('should throw error for overlapping dates', async () => {
      const existingTrip = {
        startDate: new Date('2024-07-10'),
        endDate: new Date('2024-07-20'),
      };
      
      tripRepo.findByUser.mockResolvedValue([existingTrip]);
      
      const createDto = {
        title: 'Overlapping Trip',
        startDate: '2024-07-15',
        endDate: '2024-07-25',
      };
      
      await expect(
        service.createTrip(createDto, 'user-1')
      ).rejects.toThrow(ConflictError);
    });
  });
});
```

### 11.2 Integration Testing

```typescript
// apps/api/tests/integration/trips.test.ts
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { createApp } from '../../src/app';
import { PrismaClient } from '@prisma/client';

const app = createApp();
const prisma = new PrismaClient();

describe('Trip API Integration', () => {
  beforeAll(async () => {
    // Setup test data
    await prisma.user.create({
      data: {
        id: 'test-user',
        email: 'test@example.com',
        name: 'Test User',
      },
    });
  });
  
  afterAll(async () => {
    // Cleanup
    await prisma.$executeRaw`TRUNCATE TABLE trips CASCADE`;
    await prisma.$disconnect();
  });
  
  describe('POST /api/v1/trips', () => {
    it('should create trip with valid data', async () => {
      const response = await app.request('/api/v1/trips', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer valid-token',
        },
        body: JSON.stringify({
          title: 'Integration Test Trip',
          startDate: '2024-07-01T00:00:00Z',
          endDate: '2024-07-15T00:00:00Z',
        }),
      });
      
      expect(response.status).toBe(201);
      const body = await response.json();
      expect(body.success).toBe(true);
      expect(body.data).toHaveProperty('id');
    });
  });
});
```

## 12. Security Standards

### 12.1 Authentication Middleware

```typescript
// apps/api/src/middleware/auth.ts
import { Context, Next } from 'hono';
import { verify } from 'hono/jwt';
import { AuthenticationError } from '../utils/errors';

export const authMiddleware = (options?: { optional?: boolean }) => {
  return async (c: Context, next: Next) => {
    const token = c.req.header('Authorization')?.replace('Bearer ', '');
    
    if (!token) {
      if (options?.optional) {
        return next();
      }
      throw new AuthenticationError('Token required');
    }
    
    try {
      const payload = await verify(token, process.env.JWT_SECRET!);
      c.set('userId', payload.sub);
      c.set('user', payload);
      await next();
    } catch (error) {
      throw new AuthenticationError('Invalid token');
    }
  };
};
```

### 12.2 Rate Limiting

```typescript
// apps/api/src/middleware/rate-limit.ts
import { Context, Next } from 'hono';
import { Redis } from 'ioredis';
import { RateLimitError } from '../utils/errors';

const redis = new Redis(process.env.REDIS_URL!);

export const rateLimiter = (options: {
  max: number;
  window: string;
  keyGenerator?: (c: Context) => string;
}) => {
  return async (c: Context, next: Next) => {
    const key = options.keyGenerator?.(c) || 
                `rate-limit:${c.req.header('x-forwarded-for')}`;
    
    const current = await redis.incr(key);
    
    if (current === 1) {
      await redis.expire(key, parseWindow(options.window));
    }
    
    if (current > options.max) {
      const ttl = await redis.ttl(key);
      throw new RateLimitError(ttl);
    }
    
    c.header('X-RateLimit-Limit', options.max.toString());
    c.header('X-RateLimit-Remaining', (options.max - current).toString());
    
    await next();
  };
};

function parseWindow(window: string): number {
  const match = window.match(/(\d+)([smhd])/);
  if (!match) return 60;
  
  const [, value, unit] = match;
  const multipliers = { s: 1, m: 60, h: 3600, d: 86400 };
  return parseInt(value) * multipliers[unit as keyof typeof multipliers];
}
```

## 13. Real-time Communication

### 13.1 Socket.io Integration

```typescript
// apps/realtime/src/server.ts
import { Server } from 'socket.io';
import { createServer } from 'http';
import { createAdapter } from '@socket.io/redis-adapter';
import { Redis } from 'ioredis';

const pubClient = new Redis(process.env.REDIS_URL!);
const subClient = pubClient.duplicate();

export const setupSocketServer = (app: any) => {
  const server = createServer(app.fetch);
  
  const io = new Server(server, {
    cors: {
      origin: process.env.CLIENT_URL,
      credentials: true,
    },
    adapter: createAdapter(pubClient, subClient),
  });
  
  // Authentication
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth.token;
      const user = await verifyToken(token);
      socket.data.user = user;
      next();
    } catch (err) {
      next(new Error('Authentication failed'));
    }
  });
  
  // Connection handling
  io.on('connection', (socket) => {
    const userId = socket.data.user.id;
    
    // Join user room
    socket.join(`user:${userId}`);
    
    // Handle trip room joins
    socket.on('join:trip', async (tripId: string) => {
      const hasAccess = await checkTripAccess(tripId, userId);
      if (hasAccess) {
        socket.join(`trip:${tripId}`);
        socket.emit('joined:trip', { tripId });
      }
    });
    
    // Handle trip updates
    socket.on('trip:update', async (data) => {
      // Broadcast to trip participants
      io.to(`trip:${data.tripId}`).emit('trip:updated', data);
    });
    
    // Handle disconnect
    socket.on('disconnect', () => {
      console.log(`User ${userId} disconnected`);
    });
  });
  
  return { server, io };
};
```

## 14. Performance Optimization

### 14.1 Caching Strategy

```typescript
// apps/api/src/utils/cache.ts
import { Redis } from 'ioredis';

const redis = new Redis(process.env.REDIS_URL!);

export class CacheService {
  async get<T>(key: string): Promise<T | null> {
    const data = await redis.get(key);
    return data ? JSON.parse(data) : null;
  }
  
  async set(key: string, value: any, ttl?: number): Promise<void> {
    const data = JSON.stringify(value);
    if (ttl) {
      await redis.setex(key, ttl, data);
    } else {
      await redis.set(key, data);
    }
  }
  
  async invalidate(pattern: string): Promise<void> {
    const keys = await redis.keys(pattern);
    if (keys.length > 0) {
      await redis.del(...keys);
    }
  }
  
  // Cache decorator
  static cacheable(ttl: number = 3600) {
    return function (target: any, propertyName: string, descriptor: PropertyDescriptor) {
      const method = descriptor.value;
      
      descriptor.value = async function (...args: any[]) {
        const key = `${target.constructor.name}:${propertyName}:${JSON.stringify(args)}`;
        
        const cached = await redis.get(key);
        if (cached) {
          return JSON.parse(cached);
        }
        
        const result = await method.apply(this, args);
        await redis.setex(key, ttl, JSON.stringify(result));
        
        return result;
      };
    };
  }
}

// Usage
class TripService {
  @CacheService.cacheable(300) // Cache for 5 minutes
  async getPopularDestinations(): Promise<string[]> {
    // Expensive operation
    return await this.tripRepo.getPopularDestinations();
  }
}
```

## 15. Monitoring and Logging

### 15.1 Structured Logging

```typescript
// apps/api/src/utils/logger.ts
import pino from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  transport: {
    target: 'pino-pretty',
    options: {
      colorize: true,
    },
  },
  base: {
    env: process.env.NODE_ENV,
    revision: process.env.VERCEL_GIT_COMMIT_SHA,
  },
  serializers: {
    req: (req) => ({
      method: req.method,
      url: req.url,
      headers: req.headers,
    }),
    res: (res) => ({
      statusCode: res.statusCode,
    }),
    err: pino.stdSerializers.err,
  },
});

// Usage
logger.info({ userId, tripId }, 'Trip created successfully');
logger.error({ err, userId }, 'Failed to create trip');
```

## 16. Code Review Checklist

### Backend PR Checklist

- [ ] All endpoints have proper validation (Zod schemas)
- [ ] Authentication/authorization implemented correctly
- [ ] Error handling follows AppError patterns
- [ ] Repository methods use proper Prisma patterns
- [ ] Service layer contains business logic (not in routes)
- [ ] Database queries are optimized (proper indexes, includes)
- [ ] Transactions used where data consistency required
- [ ] Background jobs for long-running operations
- [ ] Rate limiting on sensitive endpoints
- [ ] Unit tests for services (>80% coverage)
- [ ] Integration tests for API endpoints
- [ ] No hardcoded secrets or credentials
- [ ] Proper logging with correlation IDs
- [ ] API documentation updated
- [ ] Migration scripts are safe and reversible

---

*Last Updated: December 28, 2024*
*Version: 1.0.0*
*Aligned with VERSION_ALIGNMENT.md*