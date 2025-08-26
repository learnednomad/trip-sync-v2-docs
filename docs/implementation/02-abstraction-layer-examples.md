# Abstraction Layer Implementation Examples

## Overview

This guide provides concrete implementation examples of the abstraction patterns defined in our architecture. These patterns ensure we can leverage Supabase while maintaining flexibility to switch providers if needed.

## Repository Pattern Implementation

### Base Repository Interface

```typescript
// src/infrastructure/repositories/interfaces/IRepository.ts
export interface IRepository<T> {
  findById(id: string): Promise<T | null>;
  findAll(filters?: Partial<T>): Promise<T[]>;
  findOne(filters: Partial<T>): Promise<T | null>;
  create(data: Omit<T, 'id' | 'created_at' | 'updated_at'>): Promise<T>;
  update(id: string, data: Partial<T>): Promise<T>;
  delete(id: string): Promise<boolean>;
  exists(id: string): Promise<boolean>;
}

export interface IPaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

export interface IPaginatedRepository<T> extends IRepository<T> {
  findPaginated(
    page: number, 
    pageSize: number, 
    filters?: Partial<T>
  ): Promise<IPaginatedResult<T>>;
}
```

### Prisma Implementation

```typescript
// src/infrastructure/repositories/prisma/PrismaTripRepository.ts
import { PrismaClient, Trip, Prisma } from '@prisma/client';
import { ITripRepository } from '../interfaces/ITripRepository';
import { IPaginatedResult } from '../interfaces/IRepository';

export class PrismaTripRepository implements ITripRepository {
  constructor(private prisma: PrismaClient) {}

  async findById(id: string): Promise<Trip | null> {
    return this.prisma.trip.findUnique({
      where: { id },
      include: {
        participants: {
          include: { user: true }
        },
        expenses: true,
        itineraryItems: true
      }
    });
  }

  async findByUser(userId: string): Promise<Trip[]> {
    return this.prisma.trip.findMany({
      where: {
        participants: {
          some: { userId }
        }
      },
      include: {
        participants: {
          include: { user: true }
        }
      },
      orderBy: { startDate: 'desc' }
    });
  }

  async findPaginated(
    page: number, 
    pageSize: number, 
    filters?: Partial<Trip>
  ): Promise<IPaginatedResult<Trip>> {
    const skip = (page - 1) * pageSize;
    
    const where: Prisma.TripWhereInput = filters ? {
      ...(filters.status && { status: filters.status }),
      ...(filters.ownerId && { ownerId: filters.ownerId })
    } : {};

    const [data, total] = await Promise.all([
      this.prisma.trip.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' }
      }),
      this.prisma.trip.count({ where })
    ]);

    return {
      data,
      total,
      page,
      pageSize,
      hasNext: skip + pageSize < total,
      hasPrevious: page > 1
    };
  }

  async create(data: Prisma.TripCreateInput): Promise<Trip> {
    return this.prisma.trip.create({
      data,
      include: {
        participants: true,
        expenses: true
      }
    });
  }

  async update(id: string, data: Prisma.TripUpdateInput): Promise<Trip> {
    return this.prisma.trip.update({
      where: { id },
      data,
      include: {
        participants: true,
        expenses: true
      }
    });
  }

  async delete(id: string): Promise<boolean> {
    try {
      await this.prisma.trip.delete({ where: { id } });
      return true;
    } catch (error) {
      return false;
    }
  }

  async exists(id: string): Promise<boolean> {
    const count = await this.prisma.trip.count({
      where: { id }
    });
    return count > 0;
  }

  // Domain-specific methods
  async addParticipant(tripId: string, userId: string, role: string): Promise<void> {
    await this.prisma.tripParticipant.create({
      data: {
        tripId,
        userId,
        role,
        status: 'pending'
      }
    });
  }

  async updateTripStatus(tripId: string, status: string): Promise<void> {
    await this.prisma.trip.update({
      where: { id: tripId },
      data: { status }
    });
  }
}
```

### Supabase Direct Implementation (Alternative)

```typescript
// src/infrastructure/repositories/supabase/SupabaseTripRepository.ts
import { SupabaseClient } from '@supabase/supabase-js';
import { ITripRepository } from '../interfaces/ITripRepository';

export class SupabaseTripRepository implements ITripRepository {
  constructor(private supabase: SupabaseClient) {}

  async findById(id: string): Promise<any> {
    const { data, error } = await this.supabase
      .from('trips')
      .select(`
        *,
        participants:trip_participants(
          *,
          user:users(*)
        ),
        expenses(*),
        itinerary_items(*)
      `)
      .eq('id', id)
      .single();

    if (error) throw new Error(error.message);
    return data;
  }

  async findByUser(userId: string): Promise<any[]> {
    const { data, error } = await this.supabase
      .from('trips')
      .select(`
        *,
        participants:trip_participants!inner(
          user_id,
          role,
          user:users(*)
        )
      `)
      .eq('participants.user_id', userId)
      .order('start_date', { ascending: false });

    if (error) throw new Error(error.message);
    return data || [];
  }

  async create(data: any): Promise<any> {
    const { data: trip, error } = await this.supabase
      .from('trips')
      .insert(data)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return trip;
  }

  // ... other methods
}
```

## Service Layer Implementation

### Service Interface

```typescript
// src/domain/trips/interfaces/ITripService.ts
export interface ITripService {
  createTrip(dto: CreateTripDto): Promise<TripDto>;
  updateTrip(id: string, dto: UpdateTripDto): Promise<TripDto>;
  getTripById(id: string, userId: string): Promise<TripDto>;
  getUserTrips(userId: string): Promise<TripDto[]>;
  inviteParticipant(tripId: string, email: string, role: string): Promise<void>;
  removeParticipant(tripId: string, participantId: string): Promise<void>;
  calculateTripStatistics(tripId: string): Promise<TripStatistics>;
}
```

### Service Implementation

```typescript
// src/domain/trips/services/TripService.ts
import { injectable, inject } from 'tsyringe';
import { ITripRepository } from '@/infrastructure/repositories/interfaces/ITripRepository';
import { IEventBus } from '@/infrastructure/events/interfaces/IEventBus';
import { ICacheManager } from '@/infrastructure/cache/interfaces/ICacheManager';
import { IAuthService } from '@/domain/auth/interfaces/IAuthService';
import { ITripService } from '../interfaces/ITripService';

@injectable()
export class TripService implements ITripService {
  constructor(
    @inject('ITripRepository') private tripRepo: ITripRepository,
    @inject('IEventBus') private eventBus: IEventBus,
    @inject('ICacheManager') private cache: ICacheManager,
    @inject('IAuthService') private auth: IAuthService
  ) {}

  async createTrip(dto: CreateTripDto): Promise<TripDto> {
    // Validate user authorization
    const user = await this.auth.getCurrentUser();
    if (!user) throw new UnauthorizedError();

    // Create trip with owner
    const trip = await this.tripRepo.create({
      ...dto,
      ownerId: user.id,
      status: 'planning'
    });

    // Add owner as participant
    await this.tripRepo.addParticipant(trip.id, user.id, 'owner');

    // Publish event for other services
    await this.eventBus.publish('trip.created', {
      tripId: trip.id,
      ownerId: user.id,
      timestamp: new Date()
    });

    // Cache for quick access
    await this.cache.set(`trip:${trip.id}`, trip, 3600);

    return this.mapToDto(trip);
  }

  async updateTrip(id: string, dto: UpdateTripDto): Promise<TripDto> {
    // Check authorization
    const canEdit = await this.canUserEditTrip(id);
    if (!canEdit) throw new ForbiddenError();

    // Update trip
    const trip = await this.tripRepo.update(id, dto);

    // Invalidate cache
    await this.cache.delete(`trip:${id}`);

    // Publish update event
    await this.eventBus.publish('trip.updated', {
      tripId: id,
      changes: dto,
      timestamp: new Date()
    });

    return this.mapToDto(trip);
  }

  async getTripById(id: string, userId: string): Promise<TripDto> {
    // Check cache first
    const cached = await this.cache.get<TripDto>(`trip:${id}`);
    if (cached) return cached;

    // Get from repository
    const trip = await this.tripRepo.findById(id);
    if (!trip) throw new NotFoundError('Trip not found');

    // Check user access
    const hasAccess = await this.userHasAccessToTrip(userId, id);
    if (!hasAccess) throw new ForbiddenError();

    // Cache and return
    const dto = this.mapToDto(trip);
    await this.cache.set(`trip:${id}`, dto, 3600);
    return dto;
  }

  async inviteParticipant(tripId: string, email: string, role: string): Promise<void> {
    // Validate trip exists
    const trip = await this.tripRepo.findById(tripId);
    if (!trip) throw new NotFoundError('Trip not found');

    // Check authorization
    const canInvite = await this.canUserEditTrip(tripId);
    if (!canInvite) throw new ForbiddenError();

    // Find or create user
    let user = await this.auth.findUserByEmail(email);
    if (!user) {
      // Send invitation email for new user
      await this.eventBus.publish('user.invited', {
        email,
        tripId,
        role,
        invitedBy: await this.auth.getCurrentUser()
      });
      return;
    }

    // Add as participant
    await this.tripRepo.addParticipant(tripId, user.id, role);

    // Notify user
    await this.eventBus.publish('participant.added', {
      tripId,
      userId: user.id,
      role,
      timestamp: new Date()
    });
  }

  private async canUserEditTrip(tripId: string): Promise<boolean> {
    const user = await this.auth.getCurrentUser();
    if (!user) return false;

    const trip = await this.tripRepo.findById(tripId);
    if (!trip) return false;

    // Owner can always edit
    if (trip.ownerId === user.id) return true;

    // Check if user is admin participant
    const participant = trip.participants?.find(p => p.userId === user.id);
    return participant?.role === 'admin';
  }

  private mapToDto(trip: any): TripDto {
    return {
      id: trip.id,
      name: trip.name,
      description: trip.description,
      startDate: trip.startDate,
      endDate: trip.endDate,
      status: trip.status,
      ownerId: trip.ownerId,
      participants: trip.participants?.map(p => ({
        userId: p.userId,
        role: p.role,
        status: p.status,
        user: p.user
      })),
      createdAt: trip.createdAt,
      updatedAt: trip.updatedAt
    };
  }
}
```

## Event Bus Implementation

### Event Bus Interface

```typescript
// src/infrastructure/events/interfaces/IEventBus.ts
export interface IEventBus {
  publish<T>(event: string, data: T): Promise<void>;
  subscribe<T>(event: string, handler: EventHandler<T>): void;
  unsubscribe(event: string, handler: EventHandler<any>): void;
}

export type EventHandler<T> = (data: T) => void | Promise<void>;
```

### Supabase Realtime Implementation

```typescript
// src/infrastructure/events/supabase/SupabaseEventBus.ts
import { SupabaseClient, RealtimeChannel } from '@supabase/supabase-js';
import { IEventBus, EventHandler } from '../interfaces/IEventBus';

export class SupabaseEventBus implements IEventBus {
  private channels: Map<string, RealtimeChannel> = new Map();
  private handlers: Map<string, Set<EventHandler<any>>> = new Map();

  constructor(private supabase: SupabaseClient) {}

  async publish<T>(event: string, data: T): Promise<void> {
    // Publish to Supabase Realtime
    const channel = this.getOrCreateChannel(event);
    
    await channel.send({
      type: 'broadcast',
      event,
      payload: data
    });

    // Also trigger local handlers
    const eventHandlers = this.handlers.get(event);
    if (eventHandlers) {
      for (const handler of eventHandlers) {
        try {
          await handler(data);
        } catch (error) {
          console.error(`Error in event handler for ${event}:`, error);
        }
      }
    }
  }

  subscribe<T>(event: string, handler: EventHandler<T>): void {
    // Add to local handlers
    if (!this.handlers.has(event)) {
      this.handlers.set(event, new Set());
    }
    this.handlers.get(event)!.add(handler);

    // Subscribe to Supabase channel
    const channel = this.getOrCreateChannel(event);
    
    channel.on('broadcast', { event }, (payload) => {
      handler(payload.payload as T);
    });

    channel.subscribe();
  }

  unsubscribe(event: string, handler: EventHandler<any>): void {
    const eventHandlers = this.handlers.get(event);
    if (eventHandlers) {
      eventHandlers.delete(handler);
      
      // Clean up channel if no more handlers
      if (eventHandlers.size === 0) {
        this.handlers.delete(event);
        const channel = this.channels.get(event);
        if (channel) {
          channel.unsubscribe();
          this.channels.delete(event);
        }
      }
    }
  }

  private getOrCreateChannel(event: string): RealtimeChannel {
    if (!this.channels.has(event)) {
      const channel = this.supabase.channel(`event:${event}`);
      this.channels.set(event, channel);
    }
    return this.channels.get(event)!;
  }

  async cleanup(): Promise<void> {
    for (const channel of this.channels.values()) {
      await channel.unsubscribe();
    }
    this.channels.clear();
    this.handlers.clear();
  }
}
```

### Redis Pub/Sub Implementation (Alternative)

```typescript
// src/infrastructure/events/redis/RedisEventBus.ts
import { Redis } from 'ioredis';
import { IEventBus, EventHandler } from '../interfaces/IEventBus';

export class RedisEventBus implements IEventBus {
  private publisher: Redis;
  private subscriber: Redis;
  private handlers: Map<string, Set<EventHandler<any>>> = new Map();

  constructor(redisUrl: string) {
    this.publisher = new Redis(redisUrl);
    this.subscriber = new Redis(redisUrl);
    this.setupSubscriber();
  }

  private setupSubscriber(): void {
    this.subscriber.on('message', (channel, message) => {
      const handlers = this.handlers.get(channel);
      if (handlers) {
        const data = JSON.parse(message);
        handlers.forEach(handler => {
          try {
            handler(data);
          } catch (error) {
            console.error(`Error in handler for ${channel}:`, error);
          }
        });
      }
    });
  }

  async publish<T>(event: string, data: T): Promise<void> {
    await this.publisher.publish(event, JSON.stringify(data));
  }

  subscribe<T>(event: string, handler: EventHandler<T>): void {
    if (!this.handlers.has(event)) {
      this.handlers.set(event, new Set());
      this.subscriber.subscribe(event);
    }
    this.handlers.get(event)!.add(handler);
  }

  unsubscribe(event: string, handler: EventHandler<any>): void {
    const eventHandlers = this.handlers.get(event);
    if (eventHandlers) {
      eventHandlers.delete(handler);
      if (eventHandlers.size === 0) {
        this.handlers.delete(event);
        this.subscriber.unsubscribe(event);
      }
    }
  }

  async cleanup(): Promise<void> {
    await this.publisher.quit();
    await this.subscriber.quit();
  }
}
```

## Cache Manager Implementation

### Cache Interface

```typescript
// src/infrastructure/cache/interfaces/ICacheManager.ts
export interface ICacheManager {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: any, ttl?: number): Promise<void>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  flush(): Promise<void>;
  increment(key: string, amount?: number): Promise<number>;
  decrement(key: string, amount?: number): Promise<number>;
}
```

### Redis Implementation

```typescript
// src/infrastructure/cache/redis/RedisCacheManager.ts
import { Redis } from 'ioredis';
import { ICacheManager } from '../interfaces/ICacheManager';

export class RedisCacheManager implements ICacheManager {
  private redis: Redis;

  constructor(redisUrl: string) {
    this.redis = new Redis(redisUrl);
  }

  async get<T>(key: string): Promise<T | null> {
    const value = await this.redis.get(key);
    if (!value) return null;
    
    try {
      return JSON.parse(value) as T;
    } catch {
      return value as unknown as T;
    }
  }

  async set(key: string, value: any, ttl: number = 3600): Promise<void> {
    const serialized = typeof value === 'string' 
      ? value 
      : JSON.stringify(value);
    
    await this.redis.setex(key, ttl, serialized);
  }

  async delete(key: string): Promise<void> {
    await this.redis.del(key);
  }

  async exists(key: string): Promise<boolean> {
    const result = await this.redis.exists(key);
    return result === 1;
  }

  async flush(): Promise<void> {
    await this.redis.flushdb();
  }

  async increment(key: string, amount: number = 1): Promise<number> {
    return this.redis.incrby(key, amount);
  }

  async decrement(key: string, amount: number = 1): Promise<number> {
    return this.redis.decrby(key, amount);
  }

  async cleanup(): Promise<void> {
    await this.redis.quit();
  }
}
```

### In-Memory Implementation (Development)

```typescript
// src/infrastructure/cache/memory/MemoryCacheManager.ts
import { ICacheManager } from '../interfaces/ICacheManager';

interface CacheEntry {
  value: any;
  expiresAt: number;
}

export class MemoryCacheManager implements ICacheManager {
  private cache: Map<string, CacheEntry> = new Map();

  async get<T>(key: string): Promise<T | null> {
    const entry = this.cache.get(key);
    if (!entry) return null;

    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }

    return entry.value as T;
  }

  async set(key: string, value: any, ttl: number = 3600): Promise<void> {
    this.cache.set(key, {
      value,
      expiresAt: Date.now() + (ttl * 1000)
    });
  }

  async delete(key: string): Promise<void> {
    this.cache.delete(key);
  }

  async exists(key: string): Promise<boolean> {
    const entry = this.cache.get(key);
    if (!entry) return false;

    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return false;
    }

    return true;
  }

  async flush(): Promise<void> {
    this.cache.clear();
  }

  async increment(key: string, amount: number = 1): Promise<number> {
    const current = await this.get<number>(key) || 0;
    const newValue = current + amount;
    await this.set(key, newValue);
    return newValue;
  }

  async decrement(key: string, amount: number = 1): Promise<number> {
    const current = await this.get<number>(key) || 0;
    const newValue = current - amount;
    await this.set(key, newValue);
    return newValue;
  }
}
```

## Dependency Injection Setup

### Container Configuration

```typescript
// src/infrastructure/container.ts
import 'reflect-metadata';
import { container } from 'tsyringe';
import { PrismaClient } from '@prisma/client';
import { createClient } from '@supabase/supabase-js';
import Redis from 'ioredis';

// Clients
const prisma = new PrismaClient();
const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_KEY!
);
const redis = new Redis(process.env.REDIS_URL!);

// Register repositories
import { PrismaTripRepository } from './repositories/prisma/PrismaTripRepository';
import { PrismaUserRepository } from './repositories/prisma/PrismaUserRepository';
import { PrismaExpenseRepository } from './repositories/prisma/PrismaExpenseRepository';

container.register('ITripRepository', {
  useFactory: () => new PrismaTripRepository(prisma)
});

container.register('IUserRepository', {
  useFactory: () => new PrismaUserRepository(prisma)
});

container.register('IExpenseRepository', {
  useFactory: () => new PrismaExpenseRepository(prisma)
});

// Register infrastructure services
import { SupabaseEventBus } from './events/supabase/SupabaseEventBus';
import { RedisCacheManager } from './cache/redis/RedisCacheManager';
import { SupabaseStorageService } from './storage/supabase/SupabaseStorageService';

container.register('IEventBus', {
  useFactory: () => new SupabaseEventBus(supabase)
});

container.register('ICacheManager', {
  useFactory: () => new RedisCacheManager(process.env.REDIS_URL!)
});

container.register('IStorageService', {
  useFactory: () => new SupabaseStorageService(supabase)
});

// Register domain services
import { TripService } from '@/domain/trips/services/TripService';
import { ExpenseService } from '@/domain/expenses/services/ExpenseService';
import { AuthService } from '@/domain/auth/services/AuthService';

container.register('ITripService', { useClass: TripService });
container.register('IExpenseService', { useClass: ExpenseService });
container.register('IAuthService', { useClass: AuthService });

export { container };
```

## Environment-Based Configuration

```typescript
// src/infrastructure/config/factory.ts
interface InfrastructureConfig {
  repositories: {
    trip: ITripRepository;
    user: IUserRepository;
    expense: IExpenseRepository;
  };
  services: {
    eventBus: IEventBus;
    cache: ICacheManager;
    storage: IStorageService;
  };
}

export function createInfrastructure(): InfrastructureConfig {
  const env = process.env.NODE_ENV;
  const useSupabase = process.env.USE_SUPABASE === 'true';

  if (env === 'test') {
    // Use in-memory implementations for testing
    return {
      repositories: {
        trip: new InMemoryTripRepository(),
        user: new InMemoryUserRepository(),
        expense: new InMemoryExpenseRepository()
      },
      services: {
        eventBus: new InMemoryEventBus(),
        cache: new MemoryCacheManager(),
        storage: new InMemoryStorageService()
      }
    };
  }

  if (useSupabase) {
    // Use Supabase implementations
    const supabase = createClient(
      process.env.SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_KEY!
    );

    return {
      repositories: {
        trip: new SupabaseTripRepository(supabase),
        user: new SupabaseUserRepository(supabase),
        expense: new SupabaseExpenseRepository(supabase)
      },
      services: {
        eventBus: new SupabaseEventBus(supabase),
        cache: new RedisCacheManager(process.env.REDIS_URL!),
        storage: new SupabaseStorageService(supabase)
      }
    };
  }

  // Default to Prisma + Redis
  const prisma = new PrismaClient();
  
  return {
    repositories: {
      trip: new PrismaTripRepository(prisma),
      user: new PrismaUserRepository(prisma),
      expense: new PrismaExpenseRepository(prisma)
    },
    services: {
      eventBus: new RedisEventBus(process.env.REDIS_URL!),
      cache: new RedisCacheManager(process.env.REDIS_URL!),
      storage: new S3StorageService(/* AWS config */)
    }
  };
}
```

## Testing with Abstractions

```typescript
// src/domain/trips/services/TripService.test.ts
import { TripService } from './TripService';
import { MockTripRepository } from '@/test/mocks/MockTripRepository';
import { MockEventBus } from '@/test/mocks/MockEventBus';
import { MockCacheManager } from '@/test/mocks/MockCacheManager';
import { MockAuthService } from '@/test/mocks/MockAuthService';

describe('TripService', () => {
  let service: TripService;
  let tripRepo: MockTripRepository;
  let eventBus: MockEventBus;
  let cache: MockCacheManager;
  let auth: MockAuthService;

  beforeEach(() => {
    tripRepo = new MockTripRepository();
    eventBus = new MockEventBus();
    cache = new MockCacheManager();
    auth = new MockAuthService();

    service = new TripService(tripRepo, eventBus, cache, auth);
  });

  describe('createTrip', () => {
    it('should create a trip and publish event', async () => {
      // Arrange
      const dto = {
        name: 'Test Trip',
        description: 'Test Description',
        startDate: new Date(),
        endDate: new Date()
      };

      auth.setCurrentUser({ id: 'user-1', email: 'test@example.com' });

      // Act
      const result = await service.createTrip(dto);

      // Assert
      expect(result).toBeDefined();
      expect(result.name).toBe(dto.name);
      expect(tripRepo.createCalled).toBe(true);
      expect(eventBus.hasPublished('trip.created')).toBe(true);
      expect(cache.hasKey(`trip:${result.id}`)).toBe(true);
    });

    it('should throw UnauthorizedError when no user', async () => {
      // Arrange
      auth.setCurrentUser(null);

      // Act & Assert
      await expect(service.createTrip({} as any))
        .rejects.toThrow(UnauthorizedError);
    });
  });
});
```

## Migration Strategy

### Step 1: Parallel Implementation

```typescript
// Start with both implementations available
const infrastructure = createInfrastructure();

// Can switch between implementations via environment
// USE_SUPABASE=true for Supabase
// USE_SUPABASE=false for custom implementation
```

### Step 2: Gradual Migration

```typescript
// Migrate service by service
if (process.env.MIGRATE_TRIPS === 'true') {
  container.register('ITripRepository', {
    useFactory: () => new CustomTripRepository()
  });
} else {
  container.register('ITripRepository', {
    useFactory: () => new SupabaseTripRepository(supabase)
  });
}
```

### Step 3: Complete Migration

```typescript
// Eventually remove Supabase implementations
// All interfaces remain the same
// Business logic unchanged
```

## Summary

This abstraction layer provides:

1. **Flexibility**: Switch between Supabase, Prisma, or custom implementations
2. **Testability**: Easy to mock for unit testing
3. **Maintainability**: Clear separation of concerns
4. **Type Safety**: Full TypeScript support throughout
5. **Future-Proofing**: Can evolve to microservices when needed

The key is that all business logic depends only on interfaces, never on concrete implementations. This allows us to leverage Supabase's features today while maintaining the ability to change providers tomorrow.