# Domain Module Structure Guide

## Overview

This guide details the domain-driven design structure for Trip Sync v2's monolithic API. Each domain module is self-contained with clear boundaries, making future extraction to microservices straightforward.

## Directory Structure

```
trip-sync-saas-v2/
├── apps/
│   └── api/
│       ├── src/
│       │   ├── modules/                 # Domain modules
│       │   │   ├── auth/               # Authentication domain
│       │   │   ├── trips/              # Trip management domain
│       │   │   ├── expenses/           # Financial domain
│       │   │   ├── sync/               # Synchronization domain
│       │   │   ├── notifications/      # Notification domain
│       │   │   └── analytics/          # Analytics domain
│       │   ├── infrastructure/         # Cross-cutting concerns
│       │   │   ├── database/          # Database abstractions
│       │   │   ├── cache/             # Caching layer
│       │   │   ├── queue/             # Job queue
│       │   │   ├── storage/           # File storage
│       │   │   ├── events/            # Event bus
│       │   │   └── container/         # DI container
│       │   ├── shared/                # Shared utilities
│       │   │   ├── types/             # Common types
│       │   │   ├── errors/            # Error classes
│       │   │   ├── validators/        # Common validators
│       │   │   └── utils/             # Utility functions
│       │   └── index.ts               # Application entry
│       ├── prisma/
│       │   ├── schema.prisma          # Database schema
│       │   └── migrations/            # Database migrations
│       └── tests/                     # Test files
```

## Domain Module Template

Each domain module follows this consistent structure:

```
modules/{domain}/
├── controllers/           # HTTP request handlers
│   ├── {Entity}Controller.ts
│   └── index.ts
├── services/             # Business logic
│   ├── {Entity}Service.ts
│   └── index.ts
├── repositories/         # Data access
│   ├── {Entity}Repository.ts
│   └── index.ts
├── validators/           # Input validation
│   ├── {entity}.validator.ts
│   └── index.ts
├── types/               # Domain types
│   ├── dto.ts          # Data transfer objects
│   ├── entities.ts     # Domain entities
│   └── index.ts
├── events/              # Domain events
│   ├── handlers/       # Event handlers
│   ├── publishers/     # Event publishers
│   └── index.ts
├── jobs/                # Background jobs
│   ├── {Entity}Jobs.ts
│   └── index.ts
├── middleware/          # Domain-specific middleware
│   └── index.ts
├── routes.ts           # Route definitions
└── index.ts            # Module exports
```

## Auth Module Implementation

### Module Structure

```typescript
// modules/auth/index.ts
export * from './types';
export * from './services';
export * from './controllers';
export { authRoutes } from './routes';
```

### Types Definition

```typescript
// modules/auth/types/dto.ts
import { z } from 'zod';

export const LoginDtoSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8)
});

export const RegisterDtoSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(2),
  phone: z.string().optional()
});

export const RefreshTokenDtoSchema = z.object({
  refreshToken: z.string()
});

export type LoginDto = z.infer<typeof LoginDtoSchema>;
export type RegisterDto = z.infer<typeof RegisterDtoSchema>;
export type RefreshTokenDto = z.infer<typeof RefreshTokenDtoSchema>;

// modules/auth/types/entities.ts
export interface User {
  id: string;
  email: string;
  name: string;
  phone?: string;
  emailVerified: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface Session {
  userId: string;
  deviceId: string;
  ipAddress: string;
  userAgent: string;
  createdAt: Date;
  expiresAt: Date;
}
```

### Controller Implementation

```typescript
// modules/auth/controllers/AuthController.ts
import { Hono } from 'hono';
import { container } from '@/infrastructure/container';
import { IAuthService } from '../services/interfaces';
import { LoginDtoSchema, RegisterDtoSchema } from '../types/dto';
import { validate } from '@/shared/validators';

export class AuthController {
  private authService: IAuthService;

  constructor() {
    this.authService = container.resolve<IAuthService>('IAuthService');
  }

  register = async (c: any) => {
    try {
      const body = await c.req.json();
      const dto = validate(RegisterDtoSchema, body);
      
      const result = await this.authService.register(dto);
      
      return c.json(result, 201);
    } catch (error) {
      if (error instanceof ValidationError) {
        return c.json({ error: error.message }, 400);
      }
      if (error instanceof ConflictError) {
        return c.json({ error: 'User already exists' }, 409);
      }
      throw error;
    }
  };

  login = async (c: any) => {
    try {
      const body = await c.req.json();
      const dto = validate(LoginDtoSchema, body);
      
      const tokens = await this.authService.login(dto);
      
      // Set refresh token as httpOnly cookie
      c.cookie('refreshToken', tokens.refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
      });
      
      return c.json({
        accessToken: tokens.accessToken,
        expiresIn: tokens.expiresIn
      });
    } catch (error) {
      if (error instanceof UnauthorizedError) {
        return c.json({ error: 'Invalid credentials' }, 401);
      }
      throw error;
    }
  };

  refreshToken = async (c: any) => {
    try {
      const refreshToken = c.req.cookie('refreshToken');
      if (!refreshToken) {
        return c.json({ error: 'Refresh token required' }, 401);
      }
      
      const tokens = await this.authService.refreshTokens(refreshToken);
      
      c.cookie('refreshToken', tokens.refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 7 * 24 * 60 * 60 * 1000
      });
      
      return c.json({
        accessToken: tokens.accessToken,
        expiresIn: tokens.expiresIn
      });
    } catch (error) {
      if (error instanceof UnauthorizedError) {
        return c.json({ error: 'Invalid refresh token' }, 401);
      }
      throw error;
    }
  };

  logout = async (c: any) => {
    try {
      const userId = c.get('userId');
      const refreshToken = c.req.cookie('refreshToken');
      
      if (refreshToken) {
        await this.authService.logout(userId, refreshToken);
      }
      
      c.cookie('refreshToken', '', { maxAge: 0 });
      
      return c.json({ message: 'Logged out successfully' });
    } catch (error) {
      // Always return success for logout
      return c.json({ message: 'Logged out successfully' });
    }
  };

  getProfile = async (c: any) => {
    try {
      const userId = c.get('userId');
      const user = await this.authService.getUserById(userId);
      
      if (!user) {
        return c.json({ error: 'User not found' }, 404);
      }
      
      return c.json(user);
    } catch (error) {
      throw error;
    }
  };
}
```

### Service Implementation

```typescript
// modules/auth/services/AuthService.ts
import { injectable, inject } from 'tsyringe';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { IAuthService } from './interfaces';
import { IUserRepository } from '../repositories/interfaces';
import { ICacheManager } from '@/infrastructure/cache/interfaces';
import { IEventBus } from '@/infrastructure/events/interfaces';
import { LoginDto, RegisterDto } from '../types/dto';
import { AuthTokens, User } from '../types/entities';

@injectable()
export class AuthService implements IAuthService {
  constructor(
    @inject('IUserRepository') private userRepo: IUserRepository,
    @inject('ICacheManager') private cache: ICacheManager,
    @inject('IEventBus') private eventBus: IEventBus
  ) {}

  async register(dto: RegisterDto): Promise<User> {
    // Check if user exists
    const existing = await this.userRepo.findByEmail(dto.email);
    if (existing) {
      throw new ConflictError('User already exists');
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(dto.password, 10);

    // Create user
    const user = await this.userRepo.create({
      ...dto,
      password: hashedPassword,
      emailVerified: false
    });

    // Publish event
    await this.eventBus.publish('user.registered', {
      userId: user.id,
      email: user.email,
      timestamp: new Date()
    });

    // Remove password from response
    const { password, ...userWithoutPassword } = user;
    return userWithoutPassword as User;
  }

  async login(dto: LoginDto): Promise<AuthTokens> {
    // Find user
    const user = await this.userRepo.findByEmail(dto.email);
    if (!user) {
      throw new UnauthorizedError('Invalid credentials');
    }

    // Verify password
    const isValid = await bcrypt.compare(dto.password, user.password);
    if (!isValid) {
      throw new UnauthorizedError('Invalid credentials');
    }

    // Generate tokens
    const tokens = this.generateTokens(user.id);

    // Store refresh token
    await this.cache.set(
      `refresh_token:${tokens.refreshToken}`,
      user.id,
      7 * 24 * 60 * 60 // 7 days
    );

    // Publish event
    await this.eventBus.publish('user.logged_in', {
      userId: user.id,
      timestamp: new Date()
    });

    return tokens;
  }

  async refreshTokens(refreshToken: string): Promise<AuthTokens> {
    // Verify refresh token
    const userId = await this.cache.get<string>(`refresh_token:${refreshToken}`);
    if (!userId) {
      throw new UnauthorizedError('Invalid refresh token');
    }

    // Delete old refresh token
    await this.cache.delete(`refresh_token:${refreshToken}`);

    // Generate new tokens
    const tokens = this.generateTokens(userId);

    // Store new refresh token
    await this.cache.set(
      `refresh_token:${tokens.refreshToken}`,
      userId,
      7 * 24 * 60 * 60
    );

    return tokens;
  }

  async logout(userId: string, refreshToken: string): Promise<void> {
    // Delete refresh token
    await this.cache.delete(`refresh_token:${refreshToken}`);

    // Publish event
    await this.eventBus.publish('user.logged_out', {
      userId,
      timestamp: new Date()
    });
  }

  async getUserById(id: string): Promise<User | null> {
    // Check cache first
    const cached = await this.cache.get<User>(`user:${id}`);
    if (cached) return cached;

    // Get from database
    const user = await this.userRepo.findById(id);
    if (!user) return null;

    // Remove password
    const { password, ...userWithoutPassword } = user;
    const userData = userWithoutPassword as User;

    // Cache user
    await this.cache.set(`user:${id}`, userData, 3600);

    return userData;
  }

  private generateTokens(userId: string): AuthTokens {
    const accessToken = jwt.sign(
      { userId, type: 'access' },
      process.env.JWT_SECRET!,
      { expiresIn: '15m' }
    );

    const refreshToken = jwt.sign(
      { userId, type: 'refresh' },
      process.env.JWT_SECRET!,
      { expiresIn: '7d' }
    );

    return {
      accessToken,
      refreshToken,
      expiresIn: 900 // 15 minutes
    };
  }
}
```

### Routes Configuration

```typescript
// modules/auth/routes.ts
import { Hono } from 'hono';
import { AuthController } from './controllers/AuthController';
import { authMiddleware } from '@/shared/middleware/auth';

const authRoutes = new Hono();
const controller = new AuthController();

// Public routes
authRoutes.post('/register', controller.register);
authRoutes.post('/login', controller.login);
authRoutes.post('/refresh', controller.refreshToken);

// Protected routes
authRoutes.use('/profile', authMiddleware);
authRoutes.get('/profile', controller.getProfile);

authRoutes.use('/logout', authMiddleware);
authRoutes.post('/logout', controller.logout);

export { authRoutes };
```

## Trip Module Implementation

### Service with Domain Logic

```typescript
// modules/trips/services/TripService.ts
import { injectable, inject } from 'tsyringe';
import { ITripService } from './interfaces';
import { ITripRepository } from '../repositories/interfaces';
import { IEventBus } from '@/infrastructure/events/interfaces';
import { ICacheManager } from '@/infrastructure/cache/interfaces';
import { IQueueService } from '@/infrastructure/queue/interfaces';
import { CreateTripDto, UpdateTripDto } from '../types/dto';
import { Trip, TripStatus } from '../types/entities';

@injectable()
export class TripService implements ITripService {
  constructor(
    @inject('ITripRepository') private tripRepo: ITripRepository,
    @inject('IEventBus') private eventBus: IEventBus,
    @inject('ICacheManager') private cache: ICacheManager,
    @inject('IQueueService') private queue: IQueueService
  ) {}

  async createTrip(userId: string, dto: CreateTripDto): Promise<Trip> {
    // Validate dates
    if (dto.startDate >= dto.endDate) {
      throw new ValidationError('End date must be after start date');
    }

    // Create trip
    const trip = await this.tripRepo.create({
      ...dto,
      ownerId: userId,
      status: TripStatus.PLANNING
    });

    // Add owner as participant
    await this.tripRepo.addParticipant(trip.id, userId, 'owner');

    // Queue welcome email
    await this.queue.add('emails', 'trip.welcome', {
      tripId: trip.id,
      userId,
      tripName: trip.name
    });

    // Publish event
    await this.eventBus.publish('trip.created', {
      tripId: trip.id,
      ownerId: userId,
      timestamp: new Date()
    });

    // Cache trip
    await this.cache.set(`trip:${trip.id}`, trip, 3600);

    return trip;
  }

  async inviteParticipants(
    tripId: string, 
    userId: string, 
    emails: string[]
  ): Promise<void> {
    // Verify user can invite
    const trip = await this.tripRepo.findById(tripId);
    if (!trip) throw new NotFoundError('Trip not found');
    
    if (trip.ownerId !== userId) {
      const participant = await this.tripRepo.getParticipant(tripId, userId);
      if (!participant || participant.role !== 'admin') {
        throw new ForbiddenError('Not authorized to invite participants');
      }
    }

    // Process invitations
    for (const email of emails) {
      await this.queue.add('invitations', 'trip.invite', {
        tripId,
        email,
        invitedBy: userId,
        tripName: trip.name
      });

      await this.eventBus.publish('participant.invited', {
        tripId,
        email,
        invitedBy: userId,
        timestamp: new Date()
      });
    }

    // Invalidate cache
    await this.cache.delete(`trip:${tripId}`);
  }

  async updateTripStatus(
    tripId: string, 
    userId: string, 
    status: TripStatus
  ): Promise<void> {
    // Verify ownership
    const trip = await this.tripRepo.findById(tripId);
    if (!trip) throw new NotFoundError('Trip not found');
    if (trip.ownerId !== userId) {
      throw new ForbiddenError('Only owner can change trip status');
    }

    // Validate status transition
    const validTransitions: Record<TripStatus, TripStatus[]> = {
      [TripStatus.PLANNING]: [TripStatus.CONFIRMED, TripStatus.CANCELLED],
      [TripStatus.CONFIRMED]: [TripStatus.IN_PROGRESS, TripStatus.CANCELLED],
      [TripStatus.IN_PROGRESS]: [TripStatus.COMPLETED],
      [TripStatus.COMPLETED]: [],
      [TripStatus.CANCELLED]: []
    };

    if (!validTransitions[trip.status].includes(status)) {
      throw new ValidationError(
        `Cannot transition from ${trip.status} to ${status}`
      );
    }

    // Update status
    await this.tripRepo.updateStatus(tripId, status);

    // Handle status-specific logic
    if (status === TripStatus.CONFIRMED) {
      await this.handleTripConfirmed(tripId);
    } else if (status === TripStatus.CANCELLED) {
      await this.handleTripCancelled(tripId);
    }

    // Invalidate cache
    await this.cache.delete(`trip:${tripId}`);

    // Publish event
    await this.eventBus.publish('trip.status_changed', {
      tripId,
      oldStatus: trip.status,
      newStatus: status,
      timestamp: new Date()
    });
  }

  private async handleTripConfirmed(tripId: string): Promise<void> {
    // Notify all participants
    const participants = await this.tripRepo.getParticipants(tripId);
    
    for (const participant of participants) {
      await this.queue.add('notifications', 'trip.confirmed', {
        tripId,
        userId: participant.userId
      });
    }

    // Schedule reminders
    await this.queue.add('reminders', 'trip.schedule_reminders', {
      tripId
    }, {
      delay: 24 * 60 * 60 * 1000 // 24 hours before
    });
  }

  private async handleTripCancelled(tripId: string): Promise<void> {
    // Notify all participants
    const participants = await this.tripRepo.getParticipants(tripId);
    
    for (const participant of participants) {
      await this.queue.add('notifications', 'trip.cancelled', {
        tripId,
        userId: participant.userId
      });
    }

    // Cancel all pending expenses
    await this.queue.add('expenses', 'trip.cancel_expenses', {
      tripId
    });
  }
}
```

### Background Jobs

```typescript
// modules/trips/jobs/TripJobs.ts
import { Job } from 'bullmq';
import { container } from '@/infrastructure/container';
import { IEmailService } from '@/infrastructure/email/interfaces';
import { ITripRepository } from '../repositories/interfaces';

export class TripJobs {
  private emailService: IEmailService;
  private tripRepo: ITripRepository;

  constructor() {
    this.emailService = container.resolve('IEmailService');
    this.tripRepo = container.resolve('ITripRepository');
  }

  async processTripInvite(job: Job) {
    const { tripId, email, invitedBy, tripName } = job.data;

    // Send invitation email
    await this.emailService.send({
      to: email,
      subject: `You're invited to ${tripName}`,
      template: 'trip-invitation',
      data: {
        tripName,
        inviterName: await this.getUserName(invitedBy),
        joinUrl: `${process.env.APP_URL}/trips/${tripId}/join`
      }
    });

    return { sent: true, email };
  }

  async scheduleReminders(job: Job) {
    const { tripId } = job.data;

    const trip = await this.tripRepo.findById(tripId);
    if (!trip) return;

    const participants = await this.tripRepo.getParticipants(tripId);

    // Schedule different reminder types
    const reminderTimes = [
      { delay: 7 * 24 * 60 * 60 * 1000, type: 'week_before' },
      { delay: 24 * 60 * 60 * 1000, type: 'day_before' },
      { delay: 60 * 60 * 1000, type: 'hour_before' }
    ];

    for (const reminder of reminderTimes) {
      const sendAt = new Date(trip.startDate).getTime() - reminder.delay;
      
      if (sendAt > Date.now()) {
        for (const participant of participants) {
          await this.queue.add('notifications', 'trip.reminder', {
            tripId,
            userId: participant.userId,
            reminderType: reminder.type
          }, {
            delay: sendAt - Date.now()
          });
        }
      }
    }

    return { scheduled: true, count: participants.length * reminderTimes.length };
  }

  private async getUserName(userId: string): Promise<string> {
    const userRepo = container.resolve('IUserRepository');
    const user = await userRepo.findById(userId);
    return user?.name || 'A friend';
  }
}
```

## Shared Module Components

### Error Classes

```typescript
// shared/errors/index.ts
export class AppError extends Error {
  constructor(
    public message: string,
    public statusCode: number,
    public code?: string
  ) {
    super(message);
    this.name = this.constructor.name;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, code?: string) {
    super(message, 400, code || 'VALIDATION_ERROR');
  }
}

export class UnauthorizedError extends AppError {
  constructor(message: string = 'Unauthorized') {
    super(message, 401, 'UNAUTHORIZED');
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string = 'Forbidden') {
    super(message, 403, 'FORBIDDEN');
  }
}

export class NotFoundError extends AppError {
  constructor(message: string = 'Not found') {
    super(message, 404, 'NOT_FOUND');
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(message, 409, 'CONFLICT');
  }
}
```

### Common Validators

```typescript
// shared/validators/index.ts
import { z } from 'zod';

export function validate<T>(schema: z.ZodSchema<T>, data: unknown): T {
  try {
    return schema.parse(data);
  } catch (error) {
    if (error instanceof z.ZodError) {
      const message = error.errors
        .map(e => `${e.path.join('.')}: ${e.message}`)
        .join(', ');
      throw new ValidationError(message);
    }
    throw error;
  }
}

// Common validation schemas
export const UUIDSchema = z.string().uuid();
export const EmailSchema = z.string().email();
export const DateSchema = z.string().datetime();
export const PaginationSchema = z.object({
  page: z.number().min(1).default(1),
  pageSize: z.number().min(1).max(100).default(20),
  sortBy: z.string().optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc')
});
```

### Middleware

```typescript
// shared/middleware/auth.ts
import { verify } from 'jsonwebtoken';
import { UnauthorizedError } from '@/shared/errors';

export const authMiddleware = async (c: any, next: any) => {
  try {
    const token = c.req.header('Authorization')?.replace('Bearer ', '');
    
    if (!token) {
      throw new UnauthorizedError('No token provided');
    }

    const decoded = verify(token, process.env.JWT_SECRET!) as any;
    
    if (decoded.type !== 'access') {
      throw new UnauthorizedError('Invalid token type');
    }

    c.set('userId', decoded.userId);
    
    await next();
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return c.json({ error: error.message }, 401);
    }
    return c.json({ error: 'Invalid token' }, 401);
  }
};

// shared/middleware/rateLimit.ts
import { RateLimiterMemory } from 'rate-limiter-flexible';

const rateLimiter = new RateLimiterMemory({
  points: 100, // requests
  duration: 60, // per minute
});

export const rateLimitMiddleware = async (c: any, next: any) => {
  try {
    const key = c.req.header('x-forwarded-for') || c.req.ip;
    await rateLimiter.consume(key);
    await next();
  } catch (error) {
    return c.json({ error: 'Too many requests' }, 429);
  }
};
```

## Application Bootstrap

```typescript
// src/index.ts
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { compress } from 'hono/compress';
import { secureHeaders } from 'hono/secure-headers';
import { container } from './infrastructure/container';

// Import domain routes
import { authRoutes } from './modules/auth';
import { tripRoutes } from './modules/trips';
import { expenseRoutes } from './modules/expenses';
import { notificationRoutes } from './modules/notifications';
import { analyticsRoutes } from './modules/analytics';

// Import middleware
import { errorHandler } from './shared/middleware/errorHandler';
import { rateLimitMiddleware } from './shared/middleware/rateLimit';

// Create app
const app = new Hono();

// Global middleware
app.use('*', logger());
app.use('*', cors({
  origin: process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:3000'],
  credentials: true
}));
app.use('*', compress());
app.use('*', secureHeaders());
app.use('/api/*', rateLimitMiddleware);

// Health check
app.get('/health', (c) => c.json({ status: 'healthy' }));

// Mount domain routes
app.route('/api/auth', authRoutes);
app.route('/api/trips', tripRoutes);
app.route('/api/expenses', expenseRoutes);
app.route('/api/notifications', notificationRoutes);
app.route('/api/analytics', analyticsRoutes);

// Error handling
app.onError(errorHandler);

// 404 handler
app.notFound((c) => c.json({ error: 'Not found' }, 404));

// Start server
const port = process.env.PORT || 3000;

export default {
  port,
  fetch: app.fetch,
};

console.log(`🚀 Server running on port ${port}`);
```

## Testing Structure

```typescript
// tests/modules/trips/TripService.test.ts
import { TripService } from '@/modules/trips/services/TripService';
import { MockTripRepository } from '@/tests/mocks/repositories';
import { MockEventBus } from '@/tests/mocks/infrastructure';

describe('TripService', () => {
  let service: TripService;
  let tripRepo: MockTripRepository;
  let eventBus: MockEventBus;

  beforeEach(() => {
    tripRepo = new MockTripRepository();
    eventBus = new MockEventBus();
    
    service = new TripService(
      tripRepo,
      eventBus,
      new MockCacheManager(),
      new MockQueueService()
    );
  });

  describe('createTrip', () => {
    it('should create trip and publish event', async () => {
      const dto = {
        name: 'Test Trip',
        startDate: new Date('2024-06-01'),
        endDate: new Date('2024-06-07')
      };

      const result = await service.createTrip('user-1', dto);

      expect(result).toBeDefined();
      expect(tripRepo.createCalled).toBe(true);
      expect(eventBus.hasPublished('trip.created')).toBe(true);
    });

    it('should reject invalid date range', async () => {
      const dto = {
        name: 'Test Trip',
        startDate: new Date('2024-06-07'),
        endDate: new Date('2024-06-01')
      };

      await expect(service.createTrip('user-1', dto))
        .rejects.toThrow(ValidationError);
    });
  });
});
```

## Module Registration

```typescript
// infrastructure/container/modules.ts
import { container } from 'tsyringe';

// Auth module
import { AuthService } from '@/modules/auth/services/AuthService';
import { UserRepository } from '@/modules/auth/repositories/UserRepository';

container.register('IAuthService', { useClass: AuthService });
container.register('IUserRepository', { useClass: UserRepository });

// Trip module
import { TripService } from '@/modules/trips/services/TripService';
import { TripRepository } from '@/modules/trips/repositories/TripRepository';

container.register('ITripService', { useClass: TripService });
container.register('ITripRepository', { useClass: TripRepository });

// Expense module
import { ExpenseService } from '@/modules/expenses/services/ExpenseService';
import { ExpenseRepository } from '@/modules/expenses/repositories/ExpenseRepository';

container.register('IExpenseService', { useClass: ExpenseService });
container.register('IExpenseRepository', { useClass: ExpenseRepository });

// Export configured container
export { container };
```

## Benefits of This Structure

1. **Clear Boundaries**: Each domain is self-contained
2. **Easy Testing**: Mock dependencies at module boundaries
3. **Future Extraction**: Can extract to microservices easily
4. **Type Safety**: Full TypeScript support throughout
5. **Dependency Injection**: Clean dependency management
6. **Event-Driven**: Loose coupling between domains
7. **Scalability**: Can scale specific domains independently

This structure provides a clean, maintainable monolith that can evolve into microservices when needed, while leveraging Supabase effectively through our abstraction layers.