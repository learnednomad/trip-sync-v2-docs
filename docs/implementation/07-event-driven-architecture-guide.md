# Event-Driven Architecture Implementation Guide

## Overview

This guide implements a robust event-driven architecture for Trip Sync v2, enabling loose coupling, scalability, and real-time features using Redis Pub/Sub on Coolify infrastructure.

## Architecture Benefits

- **Loose Coupling**: Services communicate through events, not direct calls
- **Scalability**: Async processing and event streaming
- **Auditability**: Complete event log for debugging and compliance
- **Real-time Updates**: Push notifications and live updates
- **Resilience**: Event replay and error recovery

## Event Architecture on Coolify

```
┌─────────────────────────────────────────────┐
│          Domain Events (Business)           │
├─────────────────────────────────────────────┤
│  TripCreated | TripUpdated | UserJoined    │
└────────────────┬────────────────────────────┘
                 │
┌────────────────▼────────────────────────────┐
│           Event Bus (Redis)                 │
├─────────────────────────────────────────────┤
│  Pub/Sub | Streams | Reliable Delivery     │
└────────────────┬────────────────────────────┘
                 │
┌────────────────▼────────────────────────────┐
│         Event Handlers (Consumers)          │
├─────────────────────────────────────────────┤
│  Notifications | Analytics | Sync | Cache  │
└─────────────────────────────────────────────┘
```

## Core Implementation

### 1. Base Event Infrastructure

```typescript
// packages/api/src/core/events/base.event.ts

export interface DomainEvent {
  eventId: string;
  eventType: string;
  aggregateId: string;
  aggregateType: string;
  eventVersion: number;
  occurredAt: Date;
  metadata: EventMetadata;
  payload: any;
}

export interface EventMetadata {
  correlationId: string;
  causationId?: string;
  userId?: string;
  tenantId?: string;
  source: string;
  ipAddress?: string;
}

export abstract class BaseEvent implements DomainEvent {
  public readonly eventId: string;
  public readonly eventType: string;
  public readonly eventVersion: number = 1;
  public readonly occurredAt: Date;
  public readonly metadata: EventMetadata;

  constructor(
    public readonly aggregateId: string,
    public readonly aggregateType: string,
    public readonly payload: any,
    metadata?: Partial<EventMetadata>
  ) {
    this.eventId = this.generateEventId();
    this.eventType = this.constructor.name;
    this.occurredAt = new Date();
    this.metadata = {
      correlationId: metadata?.correlationId || this.generateCorrelationId(),
      source: 'trip-sync-api',
      ...metadata
    };
  }

  private generateEventId(): string {
    return `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateCorrelationId(): string {
    return `corr_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  toJSON(): string {
    return JSON.stringify({
      eventId: this.eventId,
      eventType: this.eventType,
      aggregateId: this.aggregateId,
      aggregateType: this.aggregateType,
      eventVersion: this.eventVersion,
      occurredAt: this.occurredAt,
      metadata: this.metadata,
      payload: this.payload
    });
  }

  static fromJSON(json: string): DomainEvent {
    return JSON.parse(json);
  }
}
```

### 2. Domain Events Definition

```typescript
// packages/api/src/domain/trips/events/trip.events.ts

import { BaseEvent } from '@/core/events/base.event';

// Trip Events
export class TripCreatedEvent extends BaseEvent {
  constructor(
    payload: {
      tripId: string;
      ownerId: string;
      title: string;
      destination: string;
      startDate: Date;
      endDate: Date;
      createdAt: Date;
    },
    metadata?: Partial<EventMetadata>
  ) {
    super(payload.tripId, 'Trip', payload, metadata);
  }
}

export class TripUpdatedEvent extends BaseEvent {
  constructor(
    payload: {
      tripId: string;
      updatedBy: string;
      changes: Record<string, any>;
      updatedAt: Date;
    },
    metadata?: Partial<EventMetadata>
  ) {
    super(payload.tripId, 'Trip', payload, metadata);
  }
}

export class TripCancelledEvent extends BaseEvent {
  constructor(
    payload: {
      tripId: string;
      cancelledBy: string;
      reason: string;
      cancelledAt: Date;
    },
    metadata?: Partial<EventMetadata>
  ) {
    super(payload.tripId, 'Trip', payload, metadata);
  }
}

export class ParticipantJoinedEvent extends BaseEvent {
  constructor(
    payload: {
      tripId: string;
      userId: string;
      role: string;
      joinedAt: Date;
    },
    metadata?: Partial<EventMetadata>
  ) {
    super(payload.tripId, 'Trip', payload, metadata);
  }
}

export class ParticipantLeftEvent extends BaseEvent {
  constructor(
    payload: {
      tripId: string;
      userId: string;
      leftAt: Date;
    },
    metadata?: Partial<EventMetadata>
  ) {
    super(payload.tripId, 'Trip', payload, metadata);
  }
}

// Expense Events
export class ExpenseAddedEvent extends BaseEvent {
  constructor(
    payload: {
      expenseId: string;
      tripId: string;
      amount: number;
      currency: string;
      paidBy: string;
      splitBetween: string[];
      addedAt: Date;
    },
    metadata?: Partial<EventMetadata>
  ) {
    super(payload.tripId, 'Trip', payload, metadata);
  }
}

// Itinerary Events
export class ItineraryItemAddedEvent extends BaseEvent {
  constructor(
    payload: {
      itemId: string;
      tripId: string;
      type: string;
      startTime: Date;
      endTime: Date;
      location: string;
      addedBy: string;
    },
    metadata?: Partial<EventMetadata>
  ) {
    super(payload.tripId, 'Trip', payload, metadata);
  }
}
```

### 3. Event Bus Implementation with Redis

```typescript
// packages/api/src/infrastructure/events/redis-event-bus.ts

import { inject, injectable } from 'inversify';
import Redis from 'ioredis';
import { EventBus } from './event-bus.interface';
import { DomainEvent } from '@/core/events/base.event';
import { EventHandler } from './event-handler.interface';
import { Logger } from '@/infrastructure/logging/logger';
import { TYPES } from '@/infrastructure/di/types';

@injectable()
export class RedisEventBus implements EventBus {
  private publisher: Redis;
  private subscriber: Redis;
  private handlers: Map<string, EventHandler[]> = new Map();
  private isConnected: boolean = false;

  constructor(
    @inject(TYPES.Logger) private logger: Logger
  ) {
    this.publisher = new Redis({
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD,
      retryStrategy: (times) => Math.min(times * 50, 2000)
    });

    this.subscriber = new Redis({
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD,
      retryStrategy: (times) => Math.min(times * 50, 2000)
    });

    this.setupSubscriber();
  }

  private setupSubscriber(): void {
    this.subscriber.on('message', async (channel, message) => {
      try {
        const event = JSON.parse(message) as DomainEvent;
        await this.handleEvent(event);
      } catch (error) {
        this.logger.error('Failed to handle event', { channel, error });
      }
    });

    this.subscriber.on('connect', () => {
      this.isConnected = true;
      this.logger.info('Event bus connected to Redis');
    });

    this.subscriber.on('error', (error) => {
      this.logger.error('Redis subscriber error', { error });
    });
  }

  async publish(event: DomainEvent): Promise<void> {
    const channel = this.getChannelName(event.eventType);
    const message = JSON.stringify(event);

    try {
      // Publish to Redis channel
      await this.publisher.publish(channel, message);

      // Also add to Redis stream for persistence
      await this.addToStream(event);

      this.logger.info('Event published', {
        eventId: event.eventId,
        eventType: event.eventType,
        channel
      });
    } catch (error) {
      this.logger.error('Failed to publish event', {
        eventId: event.eventId,
        error
      });
      throw error;
    }
  }

  async subscribe(eventType: string, handler: EventHandler): Promise<void> {
    // Add handler to local registry
    if (!this.handlers.has(eventType)) {
      this.handlers.set(eventType, []);
    }
    this.handlers.get(eventType)!.push(handler);

    // Subscribe to Redis channel
    const channel = this.getChannelName(eventType);
    await this.subscriber.subscribe(channel);

    this.logger.info('Subscribed to event', { eventType, channel });
  }

  async unsubscribe(eventType: string, handler: EventHandler): Promise<void> {
    const handlers = this.handlers.get(eventType);
    if (handlers) {
      const index = handlers.indexOf(handler);
      if (index > -1) {
        handlers.splice(index, 1);
      }

      // Unsubscribe from Redis if no more handlers
      if (handlers.length === 0) {
        const channel = this.getChannelName(eventType);
        await this.subscriber.unsubscribe(channel);
        this.handlers.delete(eventType);
      }
    }
  }

  private async handleEvent(event: DomainEvent): Promise<void> {
    const handlers = this.handlers.get(event.eventType) || [];

    // Execute handlers in parallel
    const promises = handlers.map(handler => 
      this.executeHandler(handler, event)
    );

    await Promise.allSettled(promises);
  }

  private async executeHandler(
    handler: EventHandler,
    event: DomainEvent
  ): Promise<void> {
    try {
      await handler.handle(event);
      this.logger.debug('Event handler executed', {
        eventId: event.eventId,
        handler: handler.constructor.name
      });
    } catch (error) {
      this.logger.error('Event handler failed', {
        eventId: event.eventId,
        handler: handler.constructor.name,
        error
      });

      // Add to dead letter queue
      await this.addToDeadLetterQueue(event, error);
    }
  }

  private async addToStream(event: DomainEvent): Promise<void> {
    const streamKey = `events:${event.aggregateType}:${event.aggregateId}`;
    
    await this.publisher.xadd(
      streamKey,
      '*',
      'eventId', event.eventId,
      'eventType', event.eventType,
      'payload', JSON.stringify(event.payload),
      'metadata', JSON.stringify(event.metadata),
      'occurredAt', event.occurredAt.toISOString()
    );
  }

  private async addToDeadLetterQueue(
    event: DomainEvent,
    error: any
  ): Promise<void> {
    const dlqKey = 'events:dlq';
    
    await this.publisher.xadd(
      dlqKey,
      '*',
      'event', JSON.stringify(event),
      'error', error.message,
      'failedAt', new Date().toISOString()
    );
  }

  private getChannelName(eventType: string): string {
    return `events:${eventType}`;
  }

  async close(): Promise<void> {
    await this.publisher.quit();
    await this.subscriber.quit();
    this.isConnected = false;
  }
}
```

### 4. Event Handlers

```typescript
// packages/api/src/application/event-handlers/notification.handler.ts

import { injectable, inject } from 'inversify';
import { EventHandler } from '@/infrastructure/events/event-handler.interface';
import { DomainEvent } from '@/core/events/base.event';
import { NotificationService } from '@/infrastructure/notifications/notification.service';
import { UserRepository } from '@/domain/users/repositories/user.repository.interface';
import { TYPES } from '@/infrastructure/di/types';

@injectable()
export class TripCreatedNotificationHandler implements EventHandler {
  constructor(
    @inject(TYPES.NotificationService) private notifications: NotificationService,
    @inject(TYPES.UserRepository) private userRepo: UserRepository
  ) {}

  async handle(event: DomainEvent): Promise<void> {
    if (event.eventType !== 'TripCreatedEvent') return;

    const { ownerId, title, destination } = event.payload;

    // Get user preferences
    const user = await this.userRepo.findById(ownerId);
    if (!user || !user.notificationPreferences.tripCreated) return;

    // Send notifications based on preferences
    const notifications = [];

    if (user.notificationPreferences.email) {
      notifications.push(
        this.notifications.sendEmail({
          to: user.email,
          subject: 'Trip Created Successfully',
          template: 'trip-created',
          data: {
            userName: user.name,
            tripTitle: title,
            destination
          }
        })
      );
    }

    if (user.notificationPreferences.push) {
      notifications.push(
        this.notifications.sendPush({
          userId: ownerId,
          title: 'Trip Created',
          body: `Your trip to ${destination} has been created!`,
          data: {
            type: 'trip_created',
            tripId: event.aggregateId
          }
        })
      );
    }

    if (user.notificationPreferences.inApp) {
      notifications.push(
        this.notifications.createInAppNotification({
          userId: ownerId,
          type: 'trip_created',
          title: 'Trip Created',
          message: `Your trip "${title}" to ${destination} has been created.`,
          actionUrl: `/trips/${event.aggregateId}`
        })
      );
    }

    await Promise.all(notifications);
  }
}

@injectable()
export class ExpenseAddedHandler implements EventHandler {
  constructor(
    @inject(TYPES.ExpenseService) private expenseService: ExpenseService,
    @inject(TYPES.NotificationService) private notifications: NotificationService
  ) {}

  async handle(event: DomainEvent): Promise<void> {
    if (event.eventType !== 'ExpenseAddedEvent') return;

    const { tripId, amount, paidBy, splitBetween } = event.payload;

    // Update balances
    await this.expenseService.updateBalances(tripId);

    // Notify participants
    const notifications = splitBetween
      .filter(userId => userId !== paidBy)
      .map(userId => 
        this.notifications.sendPush({
          userId,
          title: 'New Expense Added',
          body: `You owe $${(amount / splitBetween.length).toFixed(2)}`,
          data: {
            type: 'expense_added',
            tripId,
            expenseId: event.payload.expenseId
          }
        })
      );

    await Promise.all(notifications);
  }
}
```

### 5. Event Sourcing Implementation

```typescript
// packages/api/src/core/events/event-store.ts

import { injectable, inject } from 'inversify';
import { PrismaClient } from '@prisma/client';
import { DomainEvent } from './base.event';
import { TYPES } from '@/infrastructure/di/types';

export interface EventStream {
  aggregateId: string;
  aggregateType: string;
  events: DomainEvent[];
  version: number;
}

@injectable()
export class EventStore {
  constructor(
    @inject(TYPES.PrismaClient) private prisma: PrismaClient
  ) {}

  async append(event: DomainEvent): Promise<void> {
    await this.prisma.eventLog.create({
      data: {
        eventId: event.eventId,
        eventType: event.eventType,
        aggregateId: event.aggregateId,
        aggregateType: event.aggregateType,
        eventVersion: event.eventVersion,
        payload: event.payload,
        metadata: event.metadata,
        occurredAt: event.occurredAt
      }
    });
  }

  async getEvents(
    aggregateId: string,
    fromVersion?: number
  ): Promise<DomainEvent[]> {
    const events = await this.prisma.eventLog.findMany({
      where: {
        aggregateId,
        eventVersion: fromVersion ? { gt: fromVersion } : undefined
      },
      orderBy: {
        eventVersion: 'asc'
      }
    });

    return events.map(this.toDomainEvent);
  }

  async getEventStream(
    aggregateId: string,
    aggregateType: string
  ): Promise<EventStream> {
    const events = await this.getEvents(aggregateId);
    
    return {
      aggregateId,
      aggregateType,
      events,
      version: events.length > 0 
        ? events[events.length - 1].eventVersion 
        : 0
    };
  }

  async getEventsByType(
    eventType: string,
    limit: number = 100,
    offset: number = 0
  ): Promise<DomainEvent[]> {
    const events = await this.prisma.eventLog.findMany({
      where: { eventType },
      orderBy: { occurredAt: 'desc' },
      take: limit,
      skip: offset
    });

    return events.map(this.toDomainEvent);
  }

  async getEventsByTimeRange(
    startDate: Date,
    endDate: Date
  ): Promise<DomainEvent[]> {
    const events = await this.prisma.eventLog.findMany({
      where: {
        occurredAt: {
          gte: startDate,
          lte: endDate
        }
      },
      orderBy: { occurredAt: 'asc' }
    });

    return events.map(this.toDomainEvent);
  }

  private toDomainEvent(record: any): DomainEvent {
    return {
      eventId: record.eventId,
      eventType: record.eventType,
      aggregateId: record.aggregateId,
      aggregateType: record.aggregateType,
      eventVersion: record.eventVersion,
      payload: record.payload,
      metadata: record.metadata,
      occurredAt: record.occurredAt
    };
  }
}
```

### 6. Saga Pattern for Complex Workflows

```typescript
// packages/api/src/application/sagas/trip-booking.saga.ts

import { injectable, inject } from 'inversify';
import { EventBus } from '@/infrastructure/events/event-bus.interface';
import { DomainEvent } from '@/core/events/base.event';
import { TYPES } from '@/infrastructure/di/types';

interface SagaStep {
  execute(): Promise<void>;
  compensate(): Promise<void>;
}

@injectable()
export class TripBookingSaga {
  private steps: SagaStep[] = [];
  private executedSteps: SagaStep[] = [];

  constructor(
    @inject(TYPES.EventBus) private eventBus: EventBus,
    @inject(TYPES.FlightService) private flightService: FlightService,
    @inject(TYPES.HotelService) private hotelService: HotelService,
    @inject(TYPES.PaymentService) private paymentService: PaymentService
  ) {}

  async execute(bookingData: any): Promise<void> {
    this.steps = [
      {
        execute: async () => {
          const reservation = await this.flightService.reserve(bookingData.flight);
          bookingData.flightReservationId = reservation.id;
          await this.eventBus.publish(new FlightReservedEvent(reservation));
        },
        compensate: async () => {
          await this.flightService.cancelReservation(bookingData.flightReservationId);
          await this.eventBus.publish(new FlightCancelledEvent(bookingData.flightReservationId));
        }
      },
      {
        execute: async () => {
          const booking = await this.hotelService.book(bookingData.hotel);
          bookingData.hotelBookingId = booking.id;
          await this.eventBus.publish(new HotelBookedEvent(booking));
        },
        compensate: async () => {
          await this.hotelService.cancelBooking(bookingData.hotelBookingId);
          await this.eventBus.publish(new HotelCancelledEvent(bookingData.hotelBookingId));
        }
      },
      {
        execute: async () => {
          const payment = await this.paymentService.charge(bookingData.payment);
          bookingData.paymentId = payment.id;
          await this.eventBus.publish(new PaymentProcessedEvent(payment));
        },
        compensate: async () => {
          await this.paymentService.refund(bookingData.paymentId);
          await this.eventBus.publish(new PaymentRefundedEvent(bookingData.paymentId));
        }
      }
    ];

    try {
      // Execute all steps
      for (const step of this.steps) {
        await step.execute();
        this.executedSteps.push(step);
      }

      // Publish success event
      await this.eventBus.publish(new TripBookingCompletedEvent(bookingData));

    } catch (error) {
      // Compensate in reverse order
      await this.compensate();
      
      // Publish failure event
      await this.eventBus.publish(new TripBookingFailedEvent({
        bookingData,
        error: error.message
      }));

      throw error;
    }
  }

  private async compensate(): Promise<void> {
    for (const step of this.executedSteps.reverse()) {
      try {
        await step.compensate();
      } catch (error) {
        // Log compensation failure but continue
        console.error('Compensation failed:', error);
      }
    }
  }
}
```

### 7. Event Replay and Projection

```typescript
// packages/api/src/infrastructure/events/event-projector.ts

import { injectable, inject } from 'inversify';
import { EventStore } from '@/core/events/event-store';
import { DomainEvent } from '@/core/events/base.event';
import { TYPES } from '@/infrastructure/di/types';

export interface Projection {
  name: string;
  handle(event: DomainEvent): Promise<void>;
  reset(): Promise<void>;
}

@injectable()
export class TripStatisticsProjection implements Projection {
  name = 'TripStatistics';

  constructor(
    @inject(TYPES.PrismaClient) private prisma: PrismaClient
  ) {}

  async handle(event: DomainEvent): Promise<void> {
    switch (event.eventType) {
      case 'TripCreatedEvent':
        await this.handleTripCreated(event);
        break;
      case 'TripCompletedEvent':
        await this.handleTripCompleted(event);
        break;
      case 'ExpenseAddedEvent':
        await this.handleExpenseAdded(event);
        break;
    }
  }

  private async handleTripCreated(event: DomainEvent): Promise<void> {
    await this.prisma.userStatistics.upsert({
      where: { userId: event.payload.ownerId },
      create: {
        userId: event.payload.ownerId,
        totalTrips: 1,
        totalExpenses: 0
      },
      update: {
        totalTrips: { increment: 1 }
      }
    });
  }

  private async handleTripCompleted(event: DomainEvent): Promise<void> {
    await this.prisma.userStatistics.update({
      where: { userId: event.payload.ownerId },
      data: {
        completedTrips: { increment: 1 }
      }
    });
  }

  private async handleExpenseAdded(event: DomainEvent): Promise<void> {
    await this.prisma.userStatistics.update({
      where: { userId: event.payload.paidBy },
      data: {
        totalExpenses: { increment: event.payload.amount }
      }
    });
  }

  async reset(): Promise<void> {
    await this.prisma.userStatistics.deleteMany();
  }
}

@injectable()
export class EventProjector {
  private projections: Map<string, Projection> = new Map();

  constructor(
    @inject(TYPES.EventStore) private eventStore: EventStore
  ) {}

  register(projection: Projection): void {
    this.projections.set(projection.name, projection);
  }

  async replayEvents(
    aggregateId: string,
    projectionName?: string
  ): Promise<void> {
    const events = await this.eventStore.getEvents(aggregateId);
    
    const projections = projectionName
      ? [this.projections.get(projectionName)!]
      : Array.from(this.projections.values());

    for (const event of events) {
      for (const projection of projections) {
        await projection.handle(event);
      }
    }
  }

  async rebuildProjection(projectionName: string): Promise<void> {
    const projection = this.projections.get(projectionName);
    if (!projection) {
      throw new Error(`Projection ${projectionName} not found`);
    }

    // Reset projection
    await projection.reset();

    // Replay all events
    const events = await this.eventStore.getEventsByTimeRange(
      new Date(0),
      new Date()
    );

    for (const event of events) {
      await projection.handle(event);
    }
  }
}
```

### 8. WebSocket Integration for Real-time Updates

```typescript
// packages/api/src/infrastructure/websocket/event-websocket.ts

import { Server as SocketServer } from 'socket.io';
import { injectable, inject } from 'inversify';
import { EventHandler } from '@/infrastructure/events/event-handler.interface';
import { DomainEvent } from '@/core/events/base.event';
import { AuthService } from '@/application/services/auth.service';
import { TYPES } from '@/infrastructure/di/types';

@injectable()
export class WebSocketEventBroadcaster implements EventHandler {
  private io: SocketServer;

  constructor(
    @inject(TYPES.AuthService) private authService: AuthService
  ) {}

  initialize(server: any): void {
    this.io = new SocketServer(server, {
      cors: {
        origin: process.env.FRONTEND_URL,
        credentials: true
      }
    });

    this.setupAuthentication();
    this.setupEventRooms();
  }

  private setupAuthentication(): void {
    this.io.use(async (socket, next) => {
      try {
        const token = socket.handshake.auth.token;
        const user = await this.authService.verifyToken(token);
        socket.data.user = user;
        next();
      } catch (error) {
        next(new Error('Authentication failed'));
      }
    });
  }

  private setupEventRooms(): void {
    this.io.on('connection', (socket) => {
      const userId = socket.data.user.id;

      // Join user's personal room
      socket.join(`user:${userId}`);

      // Join trip rooms
      socket.on('join:trip', async (tripId: string) => {
        // Verify user has access to trip
        const hasAccess = await this.verifyTripAccess(userId, tripId);
        if (hasAccess) {
          socket.join(`trip:${tripId}`);
          socket.emit('joined:trip', tripId);
        }
      });

      socket.on('leave:trip', (tripId: string) => {
        socket.leave(`trip:${tripId}`);
        socket.emit('left:trip', tripId);
      });

      socket.on('disconnect', () => {
        console.log('User disconnected:', userId);
      });
    });
  }

  async handle(event: DomainEvent): Promise<void> {
    // Broadcast to relevant rooms based on event type
    switch (event.eventType) {
      case 'TripUpdatedEvent':
        this.io.to(`trip:${event.aggregateId}`).emit('trip:updated', event.payload);
        break;

      case 'ParticipantJoinedEvent':
        this.io.to(`trip:${event.payload.tripId}`).emit('participant:joined', event.payload);
        this.io.to(`user:${event.payload.userId}`).emit('trip:joined', event.payload);
        break;

      case 'ExpenseAddedEvent':
        this.io.to(`trip:${event.payload.tripId}`).emit('expense:added', event.payload);
        break;

      case 'MessageSentEvent':
        this.io.to(`trip:${event.payload.tripId}`).emit('message:new', event.payload);
        break;

      default:
        // Broadcast to aggregate room
        this.io.to(`${event.aggregateType}:${event.aggregateId}`)
          .emit(event.eventType, event.payload);
    }
  }

  private async verifyTripAccess(userId: string, tripId: string): Promise<boolean> {
    // Implement access verification logic
    return true;
  }
}
```

## Configuration

### Docker Compose for Coolify

```yaml
# docker-compose.yml
services:
  redis:
    image: redis:7-alpine
    command: >
      redis-server
      --appendonly yes
      --appendfsync everysec
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5
```

### Environment Variables

```env
# Redis Configuration
REDIS_HOST=redis
REDIS_PORT=6379
REDIS_PASSWORD=your-secure-password

# Event Bus Configuration
EVENT_BUS_TYPE=redis
EVENT_STORE_ENABLED=true
EVENT_REPLAY_ENABLED=true

# WebSocket Configuration
WEBSOCKET_ENABLED=true
WEBSOCKET_PORT=3001
```

## Best Practices

1. **Event Naming**: Use past tense (TripCreated, not CreateTrip)
2. **Event Versioning**: Include version numbers for schema evolution
3. **Idempotency**: Ensure handlers can process events multiple times
4. **Error Handling**: Use dead letter queues for failed events
5. **Monitoring**: Track event processing metrics
6. **Testing**: Use in-memory event bus for unit tests
7. **Documentation**: Document all events and their schemas

## Next Steps

1. Implement event handlers for all domain events
2. Set up event store with PostgreSQL
3. Configure WebSocket broadcasting
4. Add event replay capabilities
5. Implement saga orchestration
6. Set up monitoring and alerting