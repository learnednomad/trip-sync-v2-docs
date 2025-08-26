# Repository Pattern Implementation Guide

## Overview

This guide provides a complete implementation of the Repository Pattern for Trip Sync v2, ensuring clean separation between business logic and data access layers.

## Architecture Benefits

- **Testability**: Mock repositories for unit testing
- **Flexibility**: Swap data sources without changing business logic
- **Consistency**: Standardized data access patterns
- **Caching**: Centralized cache management
- **Migration**: Easy transition from PostgreSQL to other databases if needed

## Core Implementation

### 1. Base Repository Interface

```typescript
// packages/api/src/core/repositories/base.repository.ts

export interface QueryOptions {
  limit?: number;
  offset?: number;
  orderBy?: string;
  orderDirection?: 'asc' | 'desc';
  include?: string[];
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export interface BaseRepository<T, CreateDTO, UpdateDTO> {
  findById(id: string): Promise<T | null>;
  findOne(criteria: Partial<T>): Promise<T | null>;
  findMany(criteria: Partial<T>, options?: QueryOptions): Promise<T[]>;
  findPaginated(criteria: Partial<T>, options: QueryOptions): Promise<PaginatedResult<T>>;
  create(data: CreateDTO): Promise<T>;
  update(id: string, data: UpdateDTO): Promise<T>;
  delete(id: string): Promise<boolean>;
  exists(criteria: Partial<T>): Promise<boolean>;
  count(criteria: Partial<T>): Promise<number>;
}

// Transaction support
export interface TransactionContext {
  tx: any; // Prisma transaction or SQL transaction
}

export interface TransactionalRepository<T, CreateDTO, UpdateDTO> 
  extends BaseRepository<T, CreateDTO, UpdateDTO> {
  withTransaction(ctx: TransactionContext): this;
}
```

### 2. Generic Prisma Repository Implementation

```typescript
// packages/api/src/infrastructure/repositories/prisma-base.repository.ts

import { PrismaClient } from '@prisma/client';
import type { 
  BaseRepository, 
  QueryOptions, 
  PaginatedResult,
  TransactionContext,
  TransactionalRepository 
} from '@/core/repositories/base.repository';

export abstract class PrismaBaseRepository<T, CreateDTO, UpdateDTO> 
  implements TransactionalRepository<T, CreateDTO, UpdateDTO> {
  
  protected prisma: PrismaClient | any;
  protected model: any;
  
  constructor(prisma: PrismaClient, modelName: string) {
    this.prisma = prisma;
    this.model = (prisma as any)[modelName];
  }

  withTransaction(ctx: TransactionContext): this {
    const clone = Object.create(Object.getPrototypeOf(this));
    Object.assign(clone, this);
    clone.model = (ctx.tx as any)[this.model.name];
    return clone;
  }

  async findById(id: string): Promise<T | null> {
    return await this.model.findUnique({
      where: { id }
    });
  }

  async findOne(criteria: Partial<T>): Promise<T | null> {
    return await this.model.findFirst({
      where: criteria
    });
  }

  async findMany(
    criteria: Partial<T>, 
    options?: QueryOptions
  ): Promise<T[]> {
    const query: any = {
      where: criteria
    };

    if (options) {
      if (options.limit) query.take = options.limit;
      if (options.offset) query.skip = options.offset;
      if (options.orderBy) {
        query.orderBy = {
          [options.orderBy]: options.orderDirection || 'asc'
        };
      }
      if (options.include) {
        query.include = options.include.reduce((acc, rel) => {
          acc[rel] = true;
          return acc;
        }, {} as any);
      }
    }

    return await this.model.findMany(query);
  }

  async findPaginated(
    criteria: Partial<T>,
    options: QueryOptions
  ): Promise<PaginatedResult<T>> {
    const [data, total] = await Promise.all([
      this.findMany(criteria, options),
      this.count(criteria)
    ]);

    return {
      data,
      total,
      limit: options.limit || 10,
      offset: options.offset || 0,
      hasMore: (options.offset || 0) + data.length < total
    };
  }

  async create(data: CreateDTO): Promise<T> {
    return await this.model.create({
      data
    });
  }

  async update(id: string, data: UpdateDTO): Promise<T> {
    return await this.model.update({
      where: { id },
      data
    });
  }

  async delete(id: string): Promise<boolean> {
    try {
      await this.model.delete({
        where: { id }
      });
      return true;
    } catch (error) {
      return false;
    }
  }

  async exists(criteria: Partial<T>): Promise<boolean> {
    const count = await this.count(criteria);
    return count > 0;
  }

  async count(criteria: Partial<T>): Promise<number> {
    return await this.model.count({
      where: criteria
    });
  }
}
```

### 3. Domain-Specific Repository Interfaces

```typescript
// packages/api/src/domain/trips/repositories/trip.repository.interface.ts

import { Trip, TripStatus } from '../entities/trip.entity';
import { CreateTripDTO, UpdateTripDTO } from '../dto/trip.dto';
import { BaseRepository } from '@/core/repositories/base.repository';

export interface TripRepository extends BaseRepository<Trip, CreateTripDTO, UpdateTripDTO> {
  // Domain-specific methods
  findByUserId(userId: string): Promise<Trip[]>;
  findActiveTrips(userId: string): Promise<Trip[]>;
  findByDateRange(userId: string, startDate: Date, endDate: Date): Promise<Trip[]>;
  findWithParticipants(tripId: string): Promise<Trip | null>;
  updateStatus(tripId: string, status: TripStatus): Promise<Trip>;
  addParticipant(tripId: string, userId: string): Promise<Trip>;
  removeParticipant(tripId: string, userId: string): Promise<Trip>;
  findNearbyTrips(lat: number, lng: number, radiusKm: number): Promise<Trip[]>;
  getPopularDestinations(limit: number): Promise<{ destination: string; count: number }[]>;
}

// User Repository
export interface UserRepository extends BaseRepository<User, CreateUserDTO, UpdateUserDTO> {
  findByEmail(email: string): Promise<User | null>;
  findByUsername(username: string): Promise<User | null>;
  updateLastLogin(userId: string): Promise<void>;
  findWithTrips(userId: string): Promise<User | null>;
  searchUsers(query: string): Promise<User[]>;
  updateProfile(userId: string, profile: UpdateProfileDTO): Promise<User>;
  verifyEmail(userId: string): Promise<void>;
}
```

### 4. Concrete Repository Implementation

```typescript
// packages/api/src/infrastructure/repositories/trip.repository.prisma.ts

import { PrismaClient } from '@prisma/client';
import { PrismaBaseRepository } from './prisma-base.repository';
import { Trip, TripStatus } from '@/domain/trips/entities/trip.entity';
import { CreateTripDTO, UpdateTripDTO } from '@/domain/trips/dto/trip.dto';
import { TripRepository } from '@/domain/trips/repositories/trip.repository.interface';
import { CacheService } from '@/infrastructure/cache/cache.service';

export class PrismaTripRepository 
  extends PrismaBaseRepository<Trip, CreateTripDTO, UpdateTripDTO>
  implements TripRepository {
  
  private cache: CacheService;
  private readonly CACHE_TTL = 300; // 5 minutes

  constructor(prisma: PrismaClient, cache: CacheService) {
    super(prisma, 'trip');
    this.cache = cache;
  }

  async findById(id: string): Promise<Trip | null> {
    // Check cache first
    const cacheKey = `trip:${id}`;
    const cached = await this.cache.get<Trip>(cacheKey);
    if (cached) return cached;

    // Fetch from database
    const trip = await super.findById(id);
    
    // Cache the result
    if (trip) {
      await this.cache.set(cacheKey, trip, this.CACHE_TTL);
    }

    return trip;
  }

  async findByUserId(userId: string): Promise<Trip[]> {
    return await this.model.findMany({
      where: {
        OR: [
          { ownerId: userId },
          { participants: { some: { userId } } }
        ]
      },
      include: {
        owner: true,
        participants: {
          include: { user: true }
        }
      },
      orderBy: { startDate: 'desc' }
    });
  }

  async findActiveTrips(userId: string): Promise<Trip[]> {
    const now = new Date();
    return await this.model.findMany({
      where: {
        OR: [
          { ownerId: userId },
          { participants: { some: { userId } } }
        ],
        status: 'active',
        startDate: { lte: now },
        endDate: { gte: now }
      },
      include: {
        owner: true,
        participants: true
      }
    });
  }

  async findByDateRange(
    userId: string, 
    startDate: Date, 
    endDate: Date
  ): Promise<Trip[]> {
    return await this.model.findMany({
      where: {
        OR: [
          { ownerId: userId },
          { participants: { some: { userId } } }
        ],
        AND: [
          { startDate: { gte: startDate } },
          { endDate: { lte: endDate } }
        ]
      },
      orderBy: { startDate: 'asc' }
    });
  }

  async findWithParticipants(tripId: string): Promise<Trip | null> {
    return await this.model.findUnique({
      where: { id: tripId },
      include: {
        participants: {
          include: {
            user: {
              select: {
                id: true,
                username: true,
                email: true,
                profileImage: true
              }
            }
          }
        },
        owner: {
          select: {
            id: true,
            username: true,
            email: true,
            profileImage: true
          }
        }
      }
    });
  }

  async updateStatus(tripId: string, status: TripStatus): Promise<Trip> {
    const trip = await this.model.update({
      where: { id: tripId },
      data: { status }
    });

    // Invalidate cache
    await this.cache.delete(`trip:${tripId}`);
    
    return trip;
  }

  async addParticipant(tripId: string, userId: string): Promise<Trip> {
    const trip = await this.model.update({
      where: { id: tripId },
      data: {
        participants: {
          create: {
            userId,
            role: 'participant',
            joinedAt: new Date()
          }
        }
      },
      include: {
        participants: true
      }
    });

    // Invalidate cache
    await this.cache.delete(`trip:${tripId}`);
    
    return trip;
  }

  async removeParticipant(tripId: string, userId: string): Promise<Trip> {
    await this.prisma.tripParticipant.delete({
      where: {
        tripId_userId: {
          tripId,
          userId
        }
      }
    });

    const trip = await this.findById(tripId);
    
    // Invalidate cache
    await this.cache.delete(`trip:${tripId}`);
    
    return trip!;
  }

  async findNearbyTrips(
    lat: number, 
    lng: number, 
    radiusKm: number
  ): Promise<Trip[]> {
    // Using PostGIS or raw SQL for geospatial query
    const trips = await this.prisma.$queryRaw<Trip[]>`
      SELECT * FROM trips
      WHERE ST_DWithin(
        location::geography,
        ST_MakePoint(${lng}, ${lat})::geography,
        ${radiusKm * 1000}
      )
      AND status = 'active'
      ORDER BY ST_Distance(
        location::geography,
        ST_MakePoint(${lng}, ${lat})::geography
      )
      LIMIT 50
    `;

    return trips;
  }

  async getPopularDestinations(limit: number): Promise<{ destination: string; count: number }[]> {
    const destinations = await this.prisma.trip.groupBy({
      by: ['destination'],
      _count: {
        destination: true
      },
      orderBy: {
        _count: {
          destination: 'desc'
        }
      },
      take: limit
    });

    return destinations.map(d => ({
      destination: d.destination,
      count: d._count.destination
    }));
  }
}
```

### 5. Repository Factory

```typescript
// packages/api/src/infrastructure/repositories/repository.factory.ts

import { PrismaClient } from '@prisma/client';
import { CacheService } from '@/infrastructure/cache/cache.service';
import { TripRepository } from '@/domain/trips/repositories/trip.repository.interface';
import { UserRepository } from '@/domain/users/repositories/user.repository.interface';
import { PrismaTripRepository } from './trip.repository.prisma';
import { PrismaUserRepository } from './user.repository.prisma';

export interface RepositoryFactory {
  createTripRepository(): TripRepository;
  createUserRepository(): UserRepository;
}

export class PrismaRepositoryFactory implements RepositoryFactory {
  constructor(
    private prisma: PrismaClient,
    private cache: CacheService
  ) {}

  createTripRepository(): TripRepository {
    return new PrismaTripRepository(this.prisma, this.cache);
  }

  createUserRepository(): UserRepository {
    return new PrismaUserRepository(this.prisma, this.cache);
  }
}

// For testing
export class InMemoryRepositoryFactory implements RepositoryFactory {
  createTripRepository(): TripRepository {
    return new InMemoryTripRepository();
  }

  createUserRepository(): UserRepository {
    return new InMemoryUserRepository();
  }
}
```

### 6. Unit of Work Pattern

```typescript
// packages/api/src/core/repositories/unit-of-work.ts

import { PrismaClient } from '@prisma/client';
import { RepositoryFactory } from '@/infrastructure/repositories/repository.factory';

export interface UnitOfWork {
  trips: TripRepository;
  users: UserRepository;
  commit(): Promise<void>;
  rollback(): Promise<void>;
}

export class PrismaUnitOfWork implements UnitOfWork {
  private prisma: PrismaClient;
  private transaction: any;
  public trips: TripRepository;
  public users: UserRepository;

  constructor(
    prisma: PrismaClient,
    factory: RepositoryFactory
  ) {
    this.prisma = prisma;
    this.trips = factory.createTripRepository();
    this.users = factory.createUserRepository();
  }

  async executeTransaction<T>(
    work: (uow: UnitOfWork) => Promise<T>
  ): Promise<T> {
    return await this.prisma.$transaction(async (tx) => {
      // Create transactional repositories
      this.transaction = tx;
      this.trips = this.trips.withTransaction({ tx });
      this.users = this.users.withTransaction({ tx });
      
      return await work(this);
    });
  }

  async commit(): Promise<void> {
    // Handled by Prisma transaction
  }

  async rollback(): Promise<void> {
    // Handled by Prisma transaction
  }
}
```

### 7. Dependency Injection Setup

```typescript
// packages/api/src/infrastructure/di/container.ts

import { Container } from 'inversify';
import { PrismaClient } from '@prisma/client';
import { CacheService } from '@/infrastructure/cache/cache.service';
import { RedisCacheService } from '@/infrastructure/cache/redis-cache.service';
import { PrismaRepositoryFactory } from '@/infrastructure/repositories/repository.factory';
import { TYPES } from './types';

const container = new Container();

// Infrastructure
container.bind<PrismaClient>(TYPES.PrismaClient)
  .toConstantValue(new PrismaClient());

container.bind<CacheService>(TYPES.CacheService)
  .to(RedisCacheService)
  .inSingletonScope();

// Repository Factory
container.bind<RepositoryFactory>(TYPES.RepositoryFactory)
  .to(PrismaRepositoryFactory)
  .inSingletonScope();

// Repositories
container.bind<TripRepository>(TYPES.TripRepository)
  .toDynamicValue((context) => {
    const factory = context.container.get<RepositoryFactory>(TYPES.RepositoryFactory);
    return factory.createTripRepository();
  });

container.bind<UserRepository>(TYPES.UserRepository)
  .toDynamicValue((context) => {
    const factory = context.container.get<RepositoryFactory>(TYPES.RepositoryFactory);
    return factory.createUserRepository();
  });

export { container };
```

### 8. Usage in Services

```typescript
// packages/api/src/domain/trips/services/trip.service.ts

import { inject, injectable } from 'inversify';
import { TripRepository } from '../repositories/trip.repository.interface';
import { UserRepository } from '@/domain/users/repositories/user.repository.interface';
import { CreateTripDTO, UpdateTripDTO } from '../dto/trip.dto';
import { Trip } from '../entities/trip.entity';
import { TYPES } from '@/infrastructure/di/types';
import { UnitOfWork } from '@/core/repositories/unit-of-work';

@injectable()
export class TripService {
  constructor(
    @inject(TYPES.TripRepository) private tripRepo: TripRepository,
    @inject(TYPES.UserRepository) private userRepo: UserRepository,
    @inject(TYPES.UnitOfWork) private uow: UnitOfWork
  ) {}

  async createTrip(userId: string, data: CreateTripDTO): Promise<Trip> {
    // Validate user exists
    const user = await this.userRepo.findById(userId);
    if (!user) {
      throw new Error('User not found');
    }

    // Create trip with transaction
    return await this.uow.executeTransaction(async (uow) => {
      // Create the trip
      const trip = await uow.trips.create({
        ...data,
        ownerId: userId,
        status: 'draft'
      });

      // Add owner as participant
      await uow.trips.addParticipant(trip.id, userId);

      // Update user's trip count
      await uow.users.update(userId, {
        tripCount: user.tripCount + 1
      });

      return trip;
    });
  }

  async getUserActiveTrips(userId: string): Promise<Trip[]> {
    return await this.tripRepo.findActiveTrips(userId);
  }

  async inviteParticipant(
    tripId: string, 
    inviterId: string, 
    inviteeEmail: string
  ): Promise<void> {
    const trip = await this.tripRepo.findById(tripId);
    if (!trip) {
      throw new Error('Trip not found');
    }

    if (trip.ownerId !== inviterId) {
      throw new Error('Only trip owner can invite participants');
    }

    const invitee = await this.userRepo.findByEmail(inviteeEmail);
    if (!invitee) {
      throw new Error('User not found');
    }

    await this.tripRepo.addParticipant(tripId, invitee.id);
    
    // Send invitation email (handled by notification service)
  }
}
```

### 9. Testing Repositories

```typescript
// packages/api/src/domain/trips/repositories/trip.repository.test.ts

import { describe, it, expect, beforeEach } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { PrismaTripRepository } from '@/infrastructure/repositories/trip.repository.prisma';
import { CacheService } from '@/infrastructure/cache/cache.service';

describe('TripRepository', () => {
  let prisma: DeepMockProxy<PrismaClient>;
  let cache: DeepMockProxy<CacheService>;
  let repository: PrismaTripRepository;

  beforeEach(() => {
    prisma = mockDeep<PrismaClient>();
    cache = mockDeep<CacheService>();
    repository = new PrismaTripRepository(prisma as any, cache);
  });

  describe('findById', () => {
    it('should return cached trip if available', async () => {
      const tripId = 'trip-123';
      const cachedTrip = { id: tripId, title: 'Cached Trip' };
      
      cache.get.mockResolvedValue(cachedTrip);
      
      const result = await repository.findById(tripId);
      
      expect(result).toEqual(cachedTrip);
      expect(cache.get).toHaveBeenCalledWith(`trip:${tripId}`);
      expect(prisma.trip.findUnique).not.toHaveBeenCalled();
    });

    it('should fetch from database if not cached', async () => {
      const tripId = 'trip-123';
      const dbTrip = { id: tripId, title: 'Database Trip' };
      
      cache.get.mockResolvedValue(null);
      prisma.trip.findUnique.mockResolvedValue(dbTrip);
      
      const result = await repository.findById(tripId);
      
      expect(result).toEqual(dbTrip);
      expect(cache.set).toHaveBeenCalledWith(
        `trip:${tripId}`,
        dbTrip,
        300
      );
    });
  });

  describe('findByUserId', () => {
    it('should find trips where user is owner or participant', async () => {
      const userId = 'user-123';
      const trips = [
        { id: 'trip-1', ownerId: userId },
        { id: 'trip-2', participants: [{ userId }] }
      ];
      
      prisma.trip.findMany.mockResolvedValue(trips);
      
      const result = await repository.findByUserId(userId);
      
      expect(result).toEqual(trips);
      expect(prisma.trip.findMany).toHaveBeenCalledWith({
        where: {
          OR: [
            { ownerId: userId },
            { participants: { some: { userId } } }
          ]
        },
        include: {
          owner: true,
          participants: {
            include: { user: true }
          }
        },
        orderBy: { startDate: 'desc' }
      });
    });
  });
});
```

### 10. In-Memory Repository for Testing

```typescript
// packages/api/src/infrastructure/repositories/in-memory/trip.repository.memory.ts

export class InMemoryTripRepository implements TripRepository {
  private trips: Map<string, Trip> = new Map();
  private idCounter = 1;

  async findById(id: string): Promise<Trip | null> {
    return this.trips.get(id) || null;
  }

  async findByUserId(userId: string): Promise<Trip[]> {
    return Array.from(this.trips.values()).filter(
      trip => trip.ownerId === userId || 
      trip.participants.some(p => p.userId === userId)
    );
  }

  async create(data: CreateTripDTO): Promise<Trip> {
    const trip: Trip = {
      id: `trip-${this.idCounter++}`,
      ...data,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    this.trips.set(trip.id, trip);
    return trip;
  }

  async update(id: string, data: UpdateTripDTO): Promise<Trip> {
    const trip = this.trips.get(id);
    if (!trip) throw new Error('Trip not found');
    
    const updated = {
      ...trip,
      ...data,
      updatedAt: new Date()
    };
    this.trips.set(id, updated);
    return updated;
  }

  async delete(id: string): Promise<boolean> {
    return this.trips.delete(id);
  }

  // Implement other methods...
}
```

## Migration Strategy

### From Direct Prisma Usage

```typescript
// Before: Direct Prisma usage in services
class TripService {
  async getTrip(id: string) {
    return await prisma.trip.findUnique({
      where: { id }
    });
  }
}

// After: Using repository pattern
class TripService {
  constructor(private tripRepo: TripRepository) {}
  
  async getTrip(id: string) {
    return await this.tripRepo.findById(id);
  }
}
```

## Best Practices

1. **Keep repositories focused** - One repository per aggregate root
2. **Use interfaces** - Always program against interfaces, not implementations
3. **Cache strategically** - Cache at repository level for transparent optimization
4. **Test with in-memory** - Use in-memory repositories for fast unit tests
5. **Transaction boundaries** - Use Unit of Work for complex transactions
6. **Avoid leaking ORM** - Don't expose Prisma types in repository interfaces

## Next Steps

1. Implement repositories for all domain entities
2. Add caching layer with Redis
3. Create migration scripts from direct database access
4. Set up dependency injection container
5. Write comprehensive tests for each repository
6. Add performance monitoring for repository methods