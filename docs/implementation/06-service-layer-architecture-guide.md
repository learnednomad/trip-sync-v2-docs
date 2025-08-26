# Service Layer Architecture Guide

## Overview

This guide implements a robust service layer architecture for Trip Sync v2, providing clean separation between presentation, business logic, and data access layers.

## Architecture Principles

- **Single Responsibility**: Each service handles one domain area
- **Business Logic Encapsulation**: All business rules in services
- **Framework Agnostic**: Services don't depend on HTTP/GraphQL specifics
- **Testability**: Services are easily unit tested
- **Transaction Management**: Services handle transaction boundaries

## Layer Architecture

```
┌─────────────────────────────────────┐
│     Presentation Layer (API)        │
│   (REST Controllers / GraphQL)      │
└──────────────┬──────────────────────┘
               │ DTOs
┌──────────────▼──────────────────────┐
│      Application Service Layer      │
│   (Use Cases / Orchestration)       │
└──────────────┬──────────────────────┘
               │ Domain Objects
┌──────────────▼──────────────────────┐
│       Domain Service Layer          │
│    (Business Rules / Logic)         │
└──────────────┬──────────────────────┘
               │ Entities
┌──────────────▼──────────────────────┐
│      Infrastructure Layer           │
│  (Repositories / External APIs)     │
└─────────────────────────────────────┘
```

## Core Implementation

### 1. Base Service Interface

```typescript
// packages/api/src/core/services/base.service.ts

export interface ServiceResult<T> {
  success: boolean;
  data?: T;
  error?: ServiceError;
  metadata?: Record<string, any>;
}

export interface ServiceError {
  code: string;
  message: string;
  details?: Record<string, any>;
  statusCode?: number;
}

export abstract class BaseService {
  protected success<T>(data: T, metadata?: Record<string, any>): ServiceResult<T> {
    return {
      success: true,
      data,
      metadata
    };
  }

  protected failure(error: ServiceError): ServiceResult<never> {
    return {
      success: false,
      error
    };
  }

  protected async executeWithRetry<T>(
    operation: () => Promise<T>,
    retries = 3,
    delay = 1000
  ): Promise<T> {
    for (let i = 0; i < retries; i++) {
      try {
        return await operation();
      } catch (error) {
        if (i === retries - 1) throw error;
        await new Promise(resolve => setTimeout(resolve, delay * Math.pow(2, i)));
      }
    }
    throw new Error('Retry failed');
  }
}

// Service context for passing user info, etc.
export interface ServiceContext {
  userId?: string;
  tenantId?: string;
  correlationId: string;
  permissions?: string[];
  locale?: string;
}
```

### 2. Domain Service Implementation

```typescript
// packages/api/src/domain/trips/services/trip.domain.service.ts

import { injectable } from 'inversify';
import { BaseService, ServiceResult, ServiceContext } from '@/core/services/base.service';
import { Trip, TripStatus } from '../entities/trip.entity';
import { TripValidator } from '../validators/trip.validator';
import { TripPolicy } from '../policies/trip.policy';

@injectable()
export class TripDomainService extends BaseService {
  constructor(
    private validator: TripValidator,
    private policy: TripPolicy
  ) {
    super();
  }

  /**
   * Core business logic for trip validation
   */
  validateTripDates(startDate: Date, endDate: Date): ServiceResult<void> {
    if (startDate >= endDate) {
      return this.failure({
        code: 'INVALID_DATES',
        message: 'Start date must be before end date'
      });
    }

    const now = new Date();
    if (startDate < now) {
      return this.failure({
        code: 'PAST_DATE',
        message: 'Cannot create trip in the past'
      });
    }

    const maxDuration = 365; // days
    const duration = (endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24);
    if (duration > maxDuration) {
      return this.failure({
        code: 'TRIP_TOO_LONG',
        message: `Trip cannot exceed ${maxDuration} days`
      });
    }

    return this.success(undefined);
  }

  /**
   * Calculate trip budget with business rules
   */
  calculateTripBudget(
    trip: Trip,
    participants: number
  ): ServiceResult<{ total: number; perPerson: number }> {
    // Business rule: Minimum budget per day
    const minBudgetPerDay = 50;
    const days = Math.ceil(
      (trip.endDate.getTime() - trip.startDate.getTime()) / (1000 * 60 * 60 * 24)
    );

    const minimumBudget = days * minBudgetPerDay * participants;
    
    if (trip.estimatedBudget && trip.estimatedBudget < minimumBudget) {
      return this.failure({
        code: 'BUDGET_TOO_LOW',
        message: `Minimum budget for ${days} days is $${minimumBudget}`
      });
    }

    const total = trip.estimatedBudget || minimumBudget;
    const perPerson = Math.ceil(total / participants);

    return this.success({
      total,
      perPerson
    });
  }

  /**
   * Determine if a user can modify a trip
   */
  canUserModifyTrip(
    trip: Trip,
    userId: string,
    context: ServiceContext
  ): boolean {
    // Owner can always modify
    if (trip.ownerId === userId) return true;

    // Check if user is a co-organizer
    const participant = trip.participants.find(p => p.userId === userId);
    if (participant?.role === 'co-organizer') return true;

    // Check admin permission
    if (context.permissions?.includes('admin.trips.modify')) return true;

    return false;
  }

  /**
   * Apply trip status transition rules
   */
  validateStatusTransition(
    currentStatus: TripStatus,
    newStatus: TripStatus
  ): ServiceResult<void> {
    const validTransitions: Record<TripStatus, TripStatus[]> = {
      draft: ['planned', 'cancelled'],
      planned: ['active', 'cancelled'],
      active: ['completed', 'cancelled'],
      completed: ['archived'],
      cancelled: ['archived'],
      archived: []
    };

    if (!validTransitions[currentStatus].includes(newStatus)) {
      return this.failure({
        code: 'INVALID_STATUS_TRANSITION',
        message: `Cannot transition from ${currentStatus} to ${newStatus}`
      });
    }

    return this.success(undefined);
  }
}
```

### 3. Application Service Layer

```typescript
// packages/api/src/application/services/trip.application.service.ts

import { inject, injectable } from 'inversify';
import { BaseService, ServiceResult, ServiceContext } from '@/core/services/base.service';
import { TripDomainService } from '@/domain/trips/services/trip.domain.service';
import { TripRepository } from '@/domain/trips/repositories/trip.repository.interface';
import { UserRepository } from '@/domain/users/repositories/user.repository.interface';
import { NotificationService } from '@/infrastructure/notifications/notification.service';
import { EventBus } from '@/infrastructure/events/event-bus';
import { UnitOfWork } from '@/core/repositories/unit-of-work';
import { CreateTripDTO, UpdateTripDTO, TripResponseDTO } from '../dto/trip.dto';
import { TripCreatedEvent, TripUpdatedEvent } from '@/domain/trips/events/trip.events';
import { TYPES } from '@/infrastructure/di/types';
import { Logger } from '@/infrastructure/logging/logger';
import { CacheService } from '@/infrastructure/cache/cache.service';

@injectable()
export class TripApplicationService extends BaseService {
  constructor(
    @inject(TYPES.TripRepository) private tripRepo: TripRepository,
    @inject(TYPES.UserRepository) private userRepo: UserRepository,
    @inject(TYPES.TripDomainService) private tripDomain: TripDomainService,
    @inject(TYPES.NotificationService) private notifications: NotificationService,
    @inject(TYPES.EventBus) private eventBus: EventBus,
    @inject(TYPES.UnitOfWork) private uow: UnitOfWork,
    @inject(TYPES.Logger) private logger: Logger,
    @inject(TYPES.CacheService) private cache: CacheService
  ) {
    super();
  }

  /**
   * Create a new trip with full orchestration
   */
  async createTrip(
    dto: CreateTripDTO,
    context: ServiceContext
  ): Promise<ServiceResult<TripResponseDTO>> {
    try {
      // Log the operation
      this.logger.info('Creating trip', {
        userId: context.userId,
        correlationId: context.correlationId,
        destination: dto.destination
      });

      // Validate user exists and is active
      const user = await this.userRepo.findById(context.userId!);
      if (!user || !user.isActive) {
        return this.failure({
          code: 'USER_NOT_FOUND',
          message: 'User not found or inactive',
          statusCode: 404
        });
      }

      // Validate business rules
      const dateValidation = this.tripDomain.validateTripDates(
        dto.startDate,
        dto.endDate
      );
      if (!dateValidation.success) {
        return dateValidation;
      }

      // Check user limits
      const userTrips = await this.tripRepo.count({ ownerId: context.userId });
      if (userTrips >= 10) {
        return this.failure({
          code: 'TRIP_LIMIT_EXCEEDED',
          message: 'Maximum of 10 active trips allowed',
          statusCode: 400
        });
      }

      // Execute in transaction
      const trip = await this.uow.executeTransaction(async (uow) => {
        // Create the trip
        const trip = await uow.trips.create({
          ...dto,
          ownerId: context.userId!,
          status: 'draft',
          inviteCode: this.generateInviteCode()
        });

        // Add owner as participant
        await uow.trips.addParticipant(trip.id, context.userId!);

        // Update user statistics
        await uow.users.update(context.userId!, {
          tripCount: userTrips + 1,
          lastActivityAt: new Date()
        });

        return trip;
      });

      // Publish events
      await this.eventBus.publish(new TripCreatedEvent({
        tripId: trip.id,
        ownerId: trip.ownerId,
        destination: trip.destination,
        startDate: trip.startDate,
        createdAt: new Date()
      }));

      // Send notifications
      await this.notifications.send({
        userId: context.userId!,
        type: 'trip_created',
        data: {
          tripId: trip.id,
          destination: trip.destination
        }
      });

      // Cache the new trip
      await this.cache.set(`trip:${trip.id}`, trip, 300);

      // Log success
      this.logger.info('Trip created successfully', {
        tripId: trip.id,
        correlationId: context.correlationId
      });

      return this.success(this.mapToDTO(trip), {
        cached: true,
        notificationSent: true
      });

    } catch (error) {
      this.logger.error('Failed to create trip', {
        error,
        context,
        dto
      });

      return this.failure({
        code: 'TRIP_CREATION_FAILED',
        message: 'Failed to create trip',
        statusCode: 500
      });
    }
  }

  /**
   * Update trip with validation and notifications
   */
  async updateTrip(
    tripId: string,
    dto: UpdateTripDTO,
    context: ServiceContext
  ): Promise<ServiceResult<TripResponseDTO>> {
    // Check permissions
    const trip = await this.tripRepo.findById(tripId);
    if (!trip) {
      return this.failure({
        code: 'TRIP_NOT_FOUND',
        message: 'Trip not found',
        statusCode: 404
      });
    }

    if (!this.tripDomain.canUserModifyTrip(trip, context.userId!, context)) {
      return this.failure({
        code: 'PERMISSION_DENIED',
        message: 'You do not have permission to modify this trip',
        statusCode: 403
      });
    }

    // Validate status transition if status is being changed
    if (dto.status && dto.status !== trip.status) {
      const statusValidation = this.tripDomain.validateStatusTransition(
        trip.status,
        dto.status
      );
      if (!statusValidation.success) {
        return statusValidation;
      }
    }

    // Update in transaction
    const updatedTrip = await this.uow.executeTransaction(async (uow) => {
      const updated = await uow.trips.update(tripId, dto);

      // Log status changes
      if (dto.status && dto.status !== trip.status) {
        await uow.activityLogs.create({
          entityType: 'trip',
          entityId: tripId,
          action: 'status_changed',
          userId: context.userId!,
          metadata: {
            from: trip.status,
            to: dto.status
          }
        });
      }

      return updated;
    });

    // Invalidate cache
    await this.cache.delete(`trip:${tripId}`);

    // Notify participants of changes
    if (trip.participants.length > 0) {
      await this.notifyParticipants(trip, 'trip_updated', {
        updatedBy: context.userId,
        changes: dto
      });
    }

    // Publish event
    await this.eventBus.publish(new TripUpdatedEvent({
      tripId,
      updatedBy: context.userId!,
      changes: dto,
      updatedAt: new Date()
    }));

    return this.success(this.mapToDTO(updatedTrip));
  }

  /**
   * Get trip with caching and permission checks
   */
  async getTrip(
    tripId: string,
    context: ServiceContext
  ): Promise<ServiceResult<TripResponseDTO>> {
    // Try cache first
    const cacheKey = `trip:${tripId}:${context.userId}`;
    const cached = await this.cache.get<TripResponseDTO>(cacheKey);
    if (cached) {
      return this.success(cached, { fromCache: true });
    }

    // Fetch from database
    const trip = await this.tripRepo.findWithParticipants(tripId);
    if (!trip) {
      return this.failure({
        code: 'TRIP_NOT_FOUND',
        message: 'Trip not found',
        statusCode: 404
      });
    }

    // Check if user has access
    const hasAccess = 
      trip.ownerId === context.userId ||
      trip.participants.some(p => p.userId === context.userId) ||
      trip.isPublic ||
      context.permissions?.includes('admin.trips.read');

    if (!hasAccess) {
      return this.failure({
        code: 'ACCESS_DENIED',
        message: 'You do not have access to this trip',
        statusCode: 403
      });
    }

    const dto = this.mapToDTO(trip);
    
    // Cache the result
    await this.cache.set(cacheKey, dto, 300);

    return this.success(dto);
  }

  /**
   * List user's trips with pagination and filtering
   */
  async listUserTrips(
    context: ServiceContext,
    options: {
      page?: number;
      limit?: number;
      status?: string;
      sortBy?: string;
    } = {}
  ): Promise<ServiceResult<{ trips: TripResponseDTO[]; total: number }>> {
    const { page = 1, limit = 10, status, sortBy = 'startDate' } = options;

    const criteria: any = {
      OR: [
        { ownerId: context.userId },
        { participants: { some: { userId: context.userId } } }
      ]
    };

    if (status) {
      criteria.status = status;
    }

    const result = await this.tripRepo.findPaginated(criteria, {
      limit,
      offset: (page - 1) * limit,
      orderBy: sortBy,
      include: ['owner', 'participants']
    });

    const trips = result.data.map(trip => this.mapToDTO(trip));

    return this.success({
      trips,
      total: result.total
    });
  }

  /**
   * Private helper methods
   */
  private generateInviteCode(): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let code = '';
    for (let i = 0; i < 8; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  }

  private async notifyParticipants(
    trip: Trip,
    type: string,
    data: any
  ): Promise<void> {
    const notifications = trip.participants.map(p => 
      this.notifications.send({
        userId: p.userId,
        type,
        data: {
          tripId: trip.id,
          ...data
        }
      })
    );

    await Promise.all(notifications);
  }

  private mapToDTO(trip: Trip): TripResponseDTO {
    return {
      id: trip.id,
      title: trip.title,
      description: trip.description,
      destination: trip.destination,
      startDate: trip.startDate,
      endDate: trip.endDate,
      status: trip.status,
      estimatedBudget: trip.estimatedBudget,
      inviteCode: trip.inviteCode,
      owner: {
        id: trip.owner.id,
        username: trip.owner.username,
        profileImage: trip.owner.profileImage
      },
      participants: trip.participants?.map(p => ({
        id: p.user.id,
        username: p.user.username,
        profileImage: p.user.profileImage,
        role: p.role,
        joinedAt: p.joinedAt
      })) || [],
      createdAt: trip.createdAt,
      updatedAt: trip.updatedAt
    };
  }
}
```

### 4. Service Registry and Dependency Injection

```typescript
// packages/api/src/infrastructure/di/service.registry.ts

import { Container } from 'inversify';
import { TYPES } from './types';

// Domain Services
import { TripDomainService } from '@/domain/trips/services/trip.domain.service';
import { UserDomainService } from '@/domain/users/services/user.domain.service';
import { ExpenseDomainService } from '@/domain/expenses/services/expense.domain.service';

// Application Services
import { TripApplicationService } from '@/application/services/trip.application.service';
import { UserApplicationService } from '@/application/services/user.application.service';
import { AuthenticationService } from '@/application/services/authentication.service';
import { NotificationApplicationService } from '@/application/services/notification.application.service';

export function registerServices(container: Container): void {
  // Domain Services
  container.bind<TripDomainService>(TYPES.TripDomainService)
    .to(TripDomainService)
    .inSingletonScope();

  container.bind<UserDomainService>(TYPES.UserDomainService)
    .to(UserDomainService)
    .inSingletonScope();

  container.bind<ExpenseDomainService>(TYPES.ExpenseDomainService)
    .to(ExpenseDomainService)
    .inSingletonScope();

  // Application Services
  container.bind<TripApplicationService>(TYPES.TripApplicationService)
    .to(TripApplicationService)
    .inRequestScope();

  container.bind<UserApplicationService>(TYPES.UserApplicationService)
    .to(UserApplicationService)
    .inRequestScope();

  container.bind<AuthenticationService>(TYPES.AuthenticationService)
    .to(AuthenticationService)
    .inRequestScope();

  container.bind<NotificationApplicationService>(TYPES.NotificationApplicationService)
    .to(NotificationApplicationService)
    .inRequestScope();
}
```

### 5. Service Composition Pattern

```typescript
// packages/api/src/application/services/trip-planning.composite.service.ts

@injectable()
export class TripPlanningCompositeService extends BaseService {
  constructor(
    @inject(TYPES.TripApplicationService) private tripService: TripApplicationService,
    @inject(TYPES.ItineraryService) private itineraryService: ItineraryService,
    @inject(TYPES.AccommodationService) private accommodationService: AccommodationService,
    @inject(TYPES.TransportService) private transportService: TransportService,
    @inject(TYPES.ActivityService) private activityService: ActivityService,
    @inject(TYPES.BudgetService) private budgetService: BudgetService
  ) {
    super();
  }

  /**
   * Complete trip planning workflow
   */
  async planCompleteTrip(
    dto: CompleteTripPlanDTO,
    context: ServiceContext
  ): Promise<ServiceResult<CompleteTripPlan>> {
    // Create base trip
    const tripResult = await this.tripService.createTrip(dto.trip, context);
    if (!tripResult.success) return tripResult;

    const tripId = tripResult.data!.id;

    try {
      // Plan all components in parallel where possible
      const [itinerary, accommodations, transport] = await Promise.all([
        this.itineraryService.createItinerary({
          tripId,
          days: dto.itinerary
        }, context),
        
        this.accommodationService.bookAccommodations({
          tripId,
          accommodations: dto.accommodations
        }, context),
        
        this.transportService.arrangeTransport({
          tripId,
          flights: dto.flights,
          localTransport: dto.localTransport
        }, context)
      ]);

      // Add activities to itinerary
      for (const activity of dto.activities) {
        await this.activityService.addActivity({
          tripId,
          ...activity
        }, context);
      }

      // Calculate and set budget
      const budget = await this.budgetService.calculateTripBudget(tripId, context);

      return this.success({
        trip: tripResult.data!,
        itinerary: itinerary.data!,
        accommodations: accommodations.data!,
        transport: transport.data!,
        budget: budget.data!
      });

    } catch (error) {
      // Rollback trip creation on failure
      await this.tripService.deleteTrip(tripId, context);
      
      return this.failure({
        code: 'TRIP_PLANNING_FAILED',
        message: 'Failed to complete trip planning',
        details: { error: error.message }
      });
    }
  }
}
```

### 6. Service Decorators

```typescript
// packages/api/src/core/decorators/service.decorators.ts

import { performance } from 'perf_hooks';
import { Logger } from '@/infrastructure/logging/logger';
import { MetricsCollector } from '@/infrastructure/metrics/metrics.collector';

/**
 * Log service method execution
 */
export function LogExecution(level: 'info' | 'debug' = 'info') {
  return function (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ) {
    const originalMethod = descriptor.value;

    descriptor.value = async function (...args: any[]) {
      const logger = (this as any).logger as Logger;
      const startTime = performance.now();

      logger[level](`Executing ${propertyKey}`, {
        class: target.constructor.name,
        method: propertyKey,
        args: args.length
      });

      try {
        const result = await originalMethod.apply(this, args);
        const duration = performance.now() - startTime;

        logger[level](`Completed ${propertyKey}`, {
          class: target.constructor.name,
          method: propertyKey,
          duration: `${duration.toFixed(2)}ms`
        });

        return result;
      } catch (error) {
        const duration = performance.now() - startTime;

        logger.error(`Failed ${propertyKey}`, {
          class: target.constructor.name,
          method: propertyKey,
          duration: `${duration.toFixed(2)}ms`,
          error
        });

        throw error;
      }
    };

    return descriptor;
  };
}

/**
 * Track service method metrics
 */
export function TrackMetrics(metricName?: string) {
  return function (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ) {
    const originalMethod = descriptor.value;

    descriptor.value = async function (...args: any[]) {
      const metrics = (this as any).metrics as MetricsCollector;
      const name = metricName || `${target.constructor.name}.${propertyKey}`;
      const startTime = performance.now();

      try {
        const result = await originalMethod.apply(this, args);
        const duration = performance.now() - startTime;

        metrics.recordDuration(name, duration);
        metrics.incrementCounter(`${name}.success`);

        return result;
      } catch (error) {
        const duration = performance.now() - startTime;

        metrics.recordDuration(name, duration);
        metrics.incrementCounter(`${name}.failure`);

        throw error;
      }
    };

    return descriptor;
  };
}

/**
 * Validate service method input
 */
export function ValidateInput(schema: any) {
  return function (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ) {
    const originalMethod = descriptor.value;

    descriptor.value = async function (...args: any[]) {
      const validation = schema.safeParse(args[0]);
      
      if (!validation.success) {
        return {
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid input',
            details: validation.error.errors
          }
        };
      }

      return originalMethod.apply(this, args);
    };

    return descriptor;
  };
}

/**
 * Cache service method results
 */
export function CacheResult(ttl: number = 300) {
  return function (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ) {
    const originalMethod = descriptor.value;

    descriptor.value = async function (...args: any[]) {
      const cache = (this as any).cache;
      const cacheKey = `${target.constructor.name}:${propertyKey}:${JSON.stringify(args)}`;

      // Try to get from cache
      const cached = await cache.get(cacheKey);
      if (cached) {
        return cached;
      }

      // Execute method and cache result
      const result = await originalMethod.apply(this, args);
      
      if (result.success) {
        await cache.set(cacheKey, result, ttl);
      }

      return result;
    };

    return descriptor;
  };
}

/**
 * Require specific permissions
 */
export function RequirePermission(permission: string) {
  return function (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ) {
    const originalMethod = descriptor.value;

    descriptor.value = async function (...args: any[]) {
      const context = args.find(arg => arg.permissions !== undefined);
      
      if (!context?.permissions?.includes(permission)) {
        return {
          success: false,
          error: {
            code: 'PERMISSION_DENIED',
            message: `Permission ${permission} required`,
            statusCode: 403
          }
        };
      }

      return originalMethod.apply(this, args);
    };

    return descriptor;
  };
}
```

### 7. Service Testing

```typescript
// packages/api/src/application/services/trip.application.service.test.ts

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TripApplicationService } from './trip.application.service';
import { mockDeep } from 'jest-mock-extended';

describe('TripApplicationService', () => {
  let service: TripApplicationService;
  let mockTripRepo: any;
  let mockUserRepo: any;
  let mockNotifications: any;
  let mockEventBus: any;
  let mockUow: any;

  beforeEach(() => {
    mockTripRepo = mockDeep<TripRepository>();
    mockUserRepo = mockDeep<UserRepository>();
    mockNotifications = mockDeep<NotificationService>();
    mockEventBus = mockDeep<EventBus>();
    mockUow = mockDeep<UnitOfWork>();

    service = new TripApplicationService(
      mockTripRepo,
      mockUserRepo,
      new TripDomainService(),
      mockNotifications,
      mockEventBus,
      mockUow,
      mockDeep<Logger>(),
      mockDeep<CacheService>()
    );
  });

  describe('createTrip', () => {
    it('should create trip successfully', async () => {
      const dto: CreateTripDTO = {
        title: 'Test Trip',
        destination: 'Paris',
        startDate: new Date('2025-06-01'),
        endDate: new Date('2025-06-10')
      };

      const context: ServiceContext = {
        userId: 'user-123',
        correlationId: 'corr-123'
      };

      mockUserRepo.findById.mockResolvedValue({
        id: 'user-123',
        isActive: true
      });

      mockTripRepo.count.mockResolvedValue(0);

      mockUow.executeTransaction.mockImplementation(async (fn) => {
        const trip = {
          id: 'trip-123',
          ...dto,
          ownerId: 'user-123',
          status: 'draft'
        };
        return trip;
      });

      const result = await service.createTrip(dto, context);

      expect(result.success).toBe(true);
      expect(result.data?.id).toBe('trip-123');
      expect(mockEventBus.publish).toHaveBeenCalled();
      expect(mockNotifications.send).toHaveBeenCalled();
    });

    it('should fail if user not found', async () => {
      mockUserRepo.findById.mockResolvedValue(null);

      const result = await service.createTrip({} as any, {
        userId: 'user-123',
        correlationId: 'corr-123'
      });

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('USER_NOT_FOUND');
    });

    it('should fail if trip limit exceeded', async () => {
      mockUserRepo.findById.mockResolvedValue({
        id: 'user-123',
        isActive: true
      });

      mockTripRepo.count.mockResolvedValue(10);

      const result = await service.createTrip({} as any, {
        userId: 'user-123',
        correlationId: 'corr-123'
      });

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('TRIP_LIMIT_EXCEEDED');
    });
  });
});
```

## Service Patterns

### 1. Query Service Pattern

```typescript
// Separate read and write services
@injectable()
export class TripQueryService {
  async searchTrips(criteria: SearchCriteria): Promise<Trip[]> {
    // Optimized read queries
  }

  async getTripStatistics(userId: string): Promise<Statistics> {
    // Aggregated data queries
  }
}
```

### 2. Saga Pattern for Distributed Transactions

```typescript
@injectable()
export class BookingTripInvitationService invitationSaga {
  async execute(data: BookingData): Promise<void> {
    const steps = [
      () => this.reserveFlights(data),
      () => this.bookHotels(data),
      () => this.arrangeTransport(data),
      () => this.processPayment(data)
    ];

    const compensations = [];

    for (const step of steps) {
      try {
        const compensation = await step();
        compensations.push(compensation);
      } catch (error) {
        // Rollback in reverse order
        for (const compensate of compensations.reverse()) {
          await compensate();
        }
        throw error;
      }
    }
  }
}
```

## Best Practices

1. **Keep services focused** - One service per domain area
2. **Use dependency injection** - Never instantiate dependencies directly
3. **Return consistent results** - Always use ServiceResult wrapper
4. **Handle transactions properly** - Use Unit of Work for complex operations
5. **Log everything** - Use decorators for consistent logging
6. **Test thoroughly** - Mock dependencies and test business logic
7. **Cache strategically** - Cache at service level for transparency
8. **Validate early** - Check permissions and validate input first

## Next Steps

1. Implement services for all domain areas
2. Add service decorators for cross-cutting concerns
3. Set up dependency injection container
4. Create service documentation
5. Add performance monitoring
6. Implement circuit breakers for external services