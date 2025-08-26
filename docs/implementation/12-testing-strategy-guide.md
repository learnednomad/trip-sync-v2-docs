# Testing Strategy Guide

## Overview

This guide provides a comprehensive testing strategy for Trip Sync v2, covering unit, integration, E2E, and performance testing with open-source tools optimized for Coolify infrastructure.

## Testing Architecture

### 1. Testing Pyramid

```
         /\          E2E Tests (10%)
        /  \         - Critical user journeys
       /    \        - Smoke tests
      /      \       
     /________\      Integration Tests (30%)
    /          \     - API endpoints
   /            \    - Database operations
  /              \   - External services
 /________________\  
/                  \ Unit Tests (60%)
                     - Business logic
                     - Utilities
                     - Components
```

## Unit Testing

### Backend Unit Testing

```typescript
// packages/api/src/services/__tests__/trip.service.test.ts
import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { TripService } from '../trip.service';
import { TripRepository } from '../../repositories/trip.repository';
import { EventBus } from '../../events/event-bus';
import { CacheService } from '../../cache/cache.service';
import { ServiceContext } from '../base.service';

describe('TripService', () => {
  let tripService: TripService;
  let mockRepository: jest.Mocked<TripRepository>;
  let mockEventBus: jest.Mocked<EventBus>;
  let mockCache: jest.Mocked<CacheService>;

  beforeEach(() => {
    // Create mocks
    mockRepository = {
      findById: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      findPaginated: jest.fn()
    } as any;

    mockEventBus = {
      publish: jest.fn(),
      subscribe: jest.fn()
    } as any;

    mockCache = {
      get: jest.fn(),
      set: jest.fn(),
      delete: jest.fn(),
      flush: jest.fn()
    } as any;

    // Create service with mocks
    tripService = new TripService(
      mockRepository,
      mockEventBus,
      mockCache
    );
  });

  describe('createTrip', () => {
    it('should create a trip and publish event', async () => {
      // Arrange
      const dto = {
        title: 'Test Trip',
        startDate: new Date('2024-06-01'),
        endDate: new Date('2024-06-10'),
        destination: 'Paris'
      };

      const context: ServiceContext = {
        userId: 'user-123',
        tenantId: 'tenant-456',
        correlationId: 'corr-789'
      };

      const createdTrip = {
        id: 'trip-001',
        ...dto,
        ownerId: context.userId
      };

      mockRepository.create.mockResolvedValue(createdTrip);

      // Act
      const result = await tripService.createTrip(dto, context);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual(createdTrip);
      expect(mockRepository.create).toHaveBeenCalledWith({
        ...dto,
        ownerId: context.userId
      });
      expect(mockEventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'TripCreated',
          aggregateId: 'trip-001',
          payload: createdTrip
        })
      );
      expect(mockCache.delete).toHaveBeenCalledWith(
        `trips:user:${context.userId}`
      );
    });

    it('should handle validation errors', async () => {
      // Arrange
      const dto = {
        title: '', // Invalid
        startDate: new Date('2024-06-10'),
        endDate: new Date('2024-06-01'), // End before start
        destination: 'Paris'
      };

      const context: ServiceContext = {
        userId: 'user-123',
        tenantId: 'tenant-456',
        correlationId: 'corr-789'
      };

      // Act
      const result = await tripService.createTrip(dto, context);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error?.code).toBe('VALIDATION_ERROR');
      expect(mockRepository.create).not.toHaveBeenCalled();
      expect(mockEventBus.publish).not.toHaveBeenCalled();
    });

    it('should handle repository errors', async () => {
      // Arrange
      const dto = {
        title: 'Test Trip',
        startDate: new Date('2024-06-01'),
        endDate: new Date('2024-06-10'),
        destination: 'Paris'
      };

      const context: ServiceContext = {
        userId: 'user-123',
        tenantId: 'tenant-456',
        correlationId: 'corr-789'
      };

      mockRepository.create.mockRejectedValue(
        new Error('Database connection failed')
      );

      // Act
      const result = await tripService.createTrip(dto, context);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('DATABASE_ERROR');
      expect(mockEventBus.publish).not.toHaveBeenCalled();
    });
  });

  describe('getTrip', () => {
    it('should return cached trip if available', async () => {
      // Arrange
      const tripId = 'trip-001';
      const cachedTrip = {
        id: tripId,
        title: 'Cached Trip'
      };

      mockCache.get.mockResolvedValue(cachedTrip);

      // Act
      const result = await tripService.getTrip(tripId);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual(cachedTrip);
      expect(mockRepository.findById).not.toHaveBeenCalled();
    });

    it('should fetch from repository if not cached', async () => {
      // Arrange
      const tripId = 'trip-001';
      const trip = {
        id: tripId,
        title: 'Test Trip'
      };

      mockCache.get.mockResolvedValue(null);
      mockRepository.findById.mockResolvedValue(trip);

      // Act
      const result = await tripService.getTrip(tripId);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual(trip);
      expect(mockRepository.findById).toHaveBeenCalledWith(tripId);
      expect(mockCache.set).toHaveBeenCalledWith(
        `trip:${tripId}`,
        trip,
        300
      );
    });
  });
});
```

### Frontend Unit Testing

```typescript
// trip-sync-mobile-v2/src/components/__tests__/TripCard.test.tsx
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { TripCard } from '../TripCard';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false }
    }
  });

  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      {children}
    </QueryClientProvider>
  );
};

describe('TripCard', () => {
  const mockTrip = {
    id: '1',
    title: 'Paris Adventure',
    destination: 'Paris, France',
    startDate: '2024-06-01',
    endDate: '2024-06-10',
    imageUrl: 'https://example.com/paris.jpg',
    memberCount: 4
  };

  it('should render trip information correctly', () => {
    const { getByText, getByTestId } = render(
      <TripCard trip={mockTrip} onPress={jest.fn()} />,
      { wrapper: createWrapper() }
    );

    expect(getByText('Paris Adventure')).toBeTruthy();
    expect(getByText('Paris, France')).toBeTruthy();
    expect(getByText('4 members')).toBeTruthy();
    expect(getByTestId('trip-image')).toBeTruthy();
  });

  it('should call onPress when tapped', () => {
    const onPress = jest.fn();
    const { getByTestId } = render(
      <TripCard trip={mockTrip} onPress={onPress} />,
      { wrapper: createWrapper() }
    );

    fireEvent.press(getByTestId('trip-card'));
    expect(onPress).toHaveBeenCalledWith(mockTrip);
  });

  it('should show loading state while image loads', async () => {
    const { getByTestId, queryByTestId } = render(
      <TripCard trip={mockTrip} onPress={jest.fn()} />,
      { wrapper: createWrapper() }
    );

    expect(getByTestId('image-loading')).toBeTruthy();

    await waitFor(() => {
      expect(queryByTestId('image-loading')).toBeNull();
    });
  });

  it('should display date range correctly', () => {
    const { getByText } = render(
      <TripCard trip={mockTrip} onPress={jest.fn()} />,
      { wrapper: createWrapper() }
    );

    expect(getByText('Jun 1 - Jun 10, 2024')).toBeTruthy();
  });
});
```

## Integration Testing

### API Integration Tests

```typescript
// packages/api/src/__tests__/integration/trips.api.test.ts
import { describe, it, expect, beforeAll, afterAll, beforeEach } from '@jest/globals';
import { app } from '../../app';
import { DatabaseService } from '../../database/database.service';
import { RedisService } from '../../cache/redis.service';
import { testServer } from '../utils/test-server';
import { createAuthToken } from '../utils/auth-helper';

describe('Trips API Integration', () => {
  let server: any;
  let db: DatabaseService;
  let redis: RedisService;
  let authToken: string;
  let userId: string;

  beforeAll(async () => {
    // Start test server
    server = await testServer.start(app);
    
    // Initialize services
    db = new DatabaseService();
    redis = new RedisService();
    await db.connect();
    await redis.connect();
    
    // Create test user and auth token
    const user = await db.prisma.user.create({
      data: {
        email: 'test@example.com',
        name: 'Test User'
      }
    });
    userId = user.id;
    authToken = await createAuthToken(userId);
  });

  afterAll(async () => {
    await db.prisma.user.delete({ where: { id: userId } });
    await db.disconnect();
    await redis.disconnect();
    await server.close();
  });

  beforeEach(async () => {
    // Clean up trips before each test
    await db.prisma.trip.deleteMany({
      where: { ownerId: userId }
    });
    await redis.flush();
  });

  describe('POST /api/trips', () => {
    it('should create a new trip', async () => {
      const tripData = {
        title: 'Integration Test Trip',
        destination: 'Tokyo',
        startDate: '2024-07-01',
        endDate: '2024-07-10',
        description: 'Test trip description'
      };

      const response = await server
        .inject()
        .post('/api/trips')
        .headers({
          'Authorization': `Bearer ${authToken}`,
          'Content-Type': 'application/json'
        })
        .body(tripData)
        .end();

      expect(response.statusCode).toBe(201);
      expect(response.json()).toMatchObject({
        success: true,
        data: expect.objectContaining({
          id: expect.any(String),
          title: tripData.title,
          destination: tripData.destination,
          ownerId: userId
        })
      });

      // Verify database
      const dbTrip = await db.prisma.trip.findFirst({
        where: { ownerId: userId }
      });
      expect(dbTrip).toBeTruthy();
      expect(dbTrip?.title).toBe(tripData.title);
    });

    it('should validate required fields', async () => {
      const invalidData = {
        // Missing required fields
        description: 'Invalid trip'
      };

      const response = await server
        .inject()
        .post('/api/trips')
        .headers({
          'Authorization': `Bearer ${authToken}`,
          'Content-Type': 'application/json'
        })
        .body(invalidData)
        .end();

      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({
        success: false,
        error: expect.objectContaining({
          code: 'VALIDATION_ERROR'
        })
      });
    });

    it('should require authentication', async () => {
      const tripData = {
        title: 'Test Trip',
        destination: 'Paris',
        startDate: '2024-07-01',
        endDate: '2024-07-10'
      };

      const response = await server
        .inject()
        .post('/api/trips')
        .headers({
          'Content-Type': 'application/json'
        })
        .body(tripData)
        .end();

      expect(response.statusCode).toBe(401);
    });
  });

  describe('GET /api/trips', () => {
    beforeEach(async () => {
      // Create test trips
      await db.prisma.trip.createMany({
        data: [
          {
            title: 'Trip 1',
            destination: 'London',
            startDate: new Date('2024-06-01'),
            endDate: new Date('2024-06-05'),
            ownerId: userId
          },
          {
            title: 'Trip 2',
            destination: 'Rome',
            startDate: new Date('2024-07-01'),
            endDate: new Date('2024-07-10'),
            ownerId: userId
          }
        ]
      });
    });

    it('should return user trips', async () => {
      const response = await server
        .inject()
        .get('/api/trips')
        .headers({
          'Authorization': `Bearer ${authToken}`
        })
        .end();

      expect(response.statusCode).toBe(200);
      const data = response.json();
      expect(data.success).toBe(true);
      expect(data.data).toHaveLength(2);
      expect(data.data[0]).toHaveProperty('title');
      expect(data.data[0]).toHaveProperty('destination');
    });

    it('should support pagination', async () => {
      const response = await server
        .inject()
        .get('/api/trips?page=1&limit=1')
        .headers({
          'Authorization': `Bearer ${authToken}`
        })
        .end();

      expect(response.statusCode).toBe(200);
      const data = response.json();
      expect(data.data).toHaveLength(1);
      expect(data.pagination).toMatchObject({
        page: 1,
        limit: 1,
        total: 2,
        totalPages: 2
      });
    });

    it('should cache results', async () => {
      // First request
      const response1 = await server
        .inject()
        .get('/api/trips')
        .headers({
          'Authorization': `Bearer ${authToken}`
        })
        .end();

      // Check cache
      const cacheKey = `trips:user:${userId}:page:1:limit:10`;
      const cachedData = await redis.get(cacheKey);
      expect(cachedData).toBeTruthy();

      // Second request should be faster (from cache)
      const start = Date.now();
      const response2 = await server
        .inject()
        .get('/api/trips')
        .headers({
          'Authorization': `Bearer ${authToken}`
        })
        .end();
      const duration = Date.now() - start;

      expect(duration).toBeLessThan(50); // Should be fast from cache
      expect(response2.json()).toEqual(response1.json());
    });
  });
});
```

### Database Integration Tests

```typescript
// packages/api/src/repositories/__tests__/trip.repository.integration.test.ts
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { TripRepository } from '../trip.repository';
import { DatabaseService } from '../../database/database.service';
import { PrismaClient } from '@prisma/client';

describe('TripRepository Integration', () => {
  let repository: TripRepository;
  let db: DatabaseService;
  let prisma: PrismaClient;
  let testUserId: string;

  beforeAll(async () => {
    db = new DatabaseService();
    await db.connect();
    prisma = db.prisma;
    repository = new TripRepository(prisma);

    // Create test user
    const user = await prisma.user.create({
      data: {
        email: 'repo-test@example.com',
        name: 'Repository Test User'
      }
    });
    testUserId = user.id;
  });

  afterAll(async () => {
    await prisma.user.delete({ where: { id: testUserId } });
    await db.disconnect();
  });

  describe('Transaction Support', () => {
    it('should rollback on error', async () => {
      const tripData = {
        title: 'Transaction Test',
        destination: 'Berlin',
        startDate: new Date(),
        endDate: new Date(),
        ownerId: testUserId
      };

      try {
        await prisma.$transaction(async (tx) => {
          // Create trip
          const trip = await tx.trip.create({ data: tripData });
          
          // Force an error
          throw new Error('Rollback test');
        });
      } catch (error) {
        // Expected error
      }

      // Verify rollback
      const trips = await prisma.trip.findMany({
        where: { ownerId: testUserId }
      });
      expect(trips).toHaveLength(0);
    });

    it('should support nested transactions', async () => {
      const result = await prisma.$transaction(async (tx) => {
        const trip = await tx.trip.create({
          data: {
            title: 'Nested Transaction',
            destination: 'Vienna',
            startDate: new Date(),
            endDate: new Date(),
            ownerId: testUserId
          }
        });

        const activity = await tx.activity.create({
          data: {
            title: 'Museum Visit',
            tripId: trip.id,
            date: new Date()
          }
        });

        return { trip, activity };
      });

      expect(result.trip).toBeTruthy();
      expect(result.activity).toBeTruthy();
      expect(result.activity.tripId).toBe(result.trip.id);

      // Cleanup
      await prisma.activity.delete({ where: { id: result.activity.id } });
      await prisma.trip.delete({ where: { id: result.trip.id } });
    });
  });

  describe('Complex Queries', () => {
    it('should handle joins correctly', async () => {
      // Create trip with activities
      const trip = await prisma.trip.create({
        data: {
          title: 'Join Test Trip',
          destination: 'Amsterdam',
          startDate: new Date(),
          endDate: new Date(),
          ownerId: testUserId,
          activities: {
            create: [
              { title: 'Activity 1', date: new Date() },
              { title: 'Activity 2', date: new Date() }
            ]
          }
        },
        include: {
          activities: true,
          owner: true
        }
      });

      expect(trip.activities).toHaveLength(2);
      expect(trip.owner.id).toBe(testUserId);

      // Cleanup
      await prisma.trip.delete({ where: { id: trip.id } });
    });
  });
});
```

## End-to-End Testing

### Mobile E2E with Maestro

```yaml
# trip-sync-mobile-v2/maestro/create-trip.yaml
appId: com.tripsync.mobile
---
- launchApp
- assertVisible: "Welcome to Trip Sync"

# Login flow
- tapOn: "Sign In"
- inputText: "test@example.com"
- tapOn:
    id: "password-input"
- inputText: "TestPassword123!"
- tapOn: "Continue"
- assertVisible: "My Trips"

# Create trip flow
- tapOn:
    id: "create-trip-button"
- assertVisible: "Create New Trip"

# Fill trip details
- tapOn:
    id: "trip-title-input"
- inputText: "E2E Test Trip"

- tapOn:
    id: "destination-input"
- inputText: "Paris, France"

- tapOn:
    id: "start-date-picker"
- tapOn: "15" # Select date
- tapOn: "Done"

- tapOn:
    id: "end-date-picker"
- tapOn: "20" # Select date
- tapOn: "Done"

# Save trip
- tapOn: "Create Trip"
- assertVisible: "E2E Test Trip"
- assertVisible: "Paris, France"

# Verify trip details
- tapOn: "E2E Test Trip"
- assertVisible: "Trip Details"
- assertVisible: "June 15 - June 20"

# Cleanup
- tapOn:
    id: "trip-menu"
- tapOn: "Delete Trip"
- tapOn: "Confirm"
- assertNotVisible: "E2E Test Trip"
```

### Web E2E with Playwright

```typescript
// packages/web/e2e/trips.spec.ts
import { test, expect } from '@playwright/test';
import { login, createTrip, deleteTrip } from './helpers';

test.describe('Trip Management', () => {
  test.beforeEach(async ({ page }) => {
    await login(page, 'test@example.com', 'TestPassword123!');
  });

  test('should create a new trip', async ({ page }) => {
    // Navigate to trips page
    await page.goto('/trips');
    await expect(page.locator('h1')).toContainText('My Trips');

    // Click create button
    await page.click('[data-testid="create-trip-btn"]');
    
    // Fill form
    await page.fill('[name="title"]', 'Playwright Test Trip');
    await page.fill('[name="destination"]', 'Barcelona');
    await page.fill('[name="startDate"]', '2024-08-01');
    await page.fill('[name="endDate"]', '2024-08-10');
    await page.fill('[name="description"]', 'E2E test trip description');
    
    // Submit form
    await page.click('[type="submit"]');
    
    // Verify trip created
    await expect(page.locator('[data-testid="trip-card"]')).toContainText('Playwright Test Trip');
    await expect(page.locator('[data-testid="trip-card"]')).toContainText('Barcelona');
    
    // Cleanup
    const tripId = await page.getAttribute('[data-testid="trip-card"]', 'data-trip-id');
    await deleteTrip(page, tripId!);
  });

  test('should edit an existing trip', async ({ page }) => {
    // Create a trip first
    const tripId = await createTrip(page, {
      title: 'Original Trip',
      destination: 'London'
    });

    // Edit the trip
    await page.click(`[data-trip-id="${tripId}"]`);
    await page.click('[data-testid="edit-trip-btn"]');
    
    await page.fill('[name="title"]', 'Updated Trip');
    await page.fill('[name="destination"]', 'Paris');
    await page.click('[type="submit"]');
    
    // Verify changes
    await expect(page.locator(`[data-trip-id="${tripId}"]`)).toContainText('Updated Trip');
    await expect(page.locator(`[data-trip-id="${tripId}"]`)).toContainText('Paris');
    
    // Cleanup
    await deleteTrip(page, tripId);
  });

  test('should handle form validation', async ({ page }) => {
    await page.goto('/trips/new');
    
    // Try to submit empty form
    await page.click('[type="submit"]');
    
    // Check validation messages
    await expect(page.locator('.error-message')).toContainText('Title is required');
    await expect(page.locator('.error-message')).toContainText('Destination is required');
    
    // Fill partial form
    await page.fill('[name="title"]', 'Test');
    await page.click('[type="submit"]');
    
    // Should still show destination error
    await expect(page.locator('.error-message')).not.toContainText('Title is required');
    await expect(page.locator('.error-message')).toContainText('Destination is required');
  });

  test('should search and filter trips', async ({ page }) => {
    // Create multiple trips
    const trip1 = await createTrip(page, { title: 'Beach Trip', destination: 'Miami' });
    const trip2 = await createTrip(page, { title: 'Mountain Adventure', destination: 'Denver' });
    const trip3 = await createTrip(page, { title: 'City Break', destination: 'New York' });

    await page.goto('/trips');
    
    // Search functionality
    await page.fill('[data-testid="search-input"]', 'Beach');
    await expect(page.locator('[data-testid="trip-card"]')).toHaveCount(1);
    await expect(page.locator('[data-testid="trip-card"]')).toContainText('Beach Trip');
    
    // Clear search
    await page.fill('[data-testid="search-input"]', '');
    await expect(page.locator('[data-testid="trip-card"]')).toHaveCount(3);
    
    // Cleanup
    await deleteTrip(page, trip1);
    await deleteTrip(page, trip2);
    await deleteTrip(page, trip3);
  });
});
```

## Performance Testing

### Load Testing with k6

```javascript
// packages/api/k6/load-test.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate } from 'k6/metrics';

const errorRate = new Rate('errors');

export const options = {
  stages: [
    { duration: '30s', target: 10 },  // Ramp up to 10 users
    { duration: '1m', target: 10 },   // Stay at 10 users
    { duration: '30s', target: 50 },  // Ramp up to 50 users
    { duration: '2m', target: 50 },   // Stay at 50 users
    { duration: '30s', target: 100 }, // Ramp up to 100 users
    { duration: '3m', target: 100 },  // Stay at 100 users
    { duration: '1m', target: 0 },    // Ramp down to 0 users
  ],
  thresholds: {
    http_req_duration: ['p(95)<500'], // 95% of requests under 500ms
    errors: ['rate<0.1'],              // Error rate under 10%
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

export function setup() {
  // Login and get token
  const loginRes = http.post(`${BASE_URL}/api/auth/login`, JSON.stringify({
    email: 'loadtest@example.com',
    password: 'LoadTest123!'
  }), {
    headers: { 'Content-Type': 'application/json' }
  });

  const token = loginRes.json('data.token');
  return { token };
}

export default function(data) {
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${data.token}`
  };

  // Scenario 1: Get trips (most common)
  const getTripsRes = http.get(`${BASE_URL}/api/trips`, { headers });
  check(getTripsRes, {
    'get trips status is 200': (r) => r.status === 200,
    'get trips response time < 200ms': (r) => r.timings.duration < 200,
  });
  errorRate.add(getTripsRes.status !== 200);
  sleep(1);

  // Scenario 2: Create trip (less common)
  if (Math.random() < 0.1) { // 10% of users create trips
    const createTripRes = http.post(
      `${BASE_URL}/api/trips`,
      JSON.stringify({
        title: `Load Test Trip ${Date.now()}`,
        destination: 'Test City',
        startDate: '2024-08-01',
        endDate: '2024-08-10'
      }),
      { headers }
    );
    
    check(createTripRes, {
      'create trip status is 201': (r) => r.status === 201,
      'create trip response time < 500ms': (r) => r.timings.duration < 500,
    });
    errorRate.add(createTripRes.status !== 201);
    
    // Get the created trip
    const tripId = createTripRes.json('data.id');
    if (tripId) {
      const getTripRes = http.get(`${BASE_URL}/api/trips/${tripId}`, { headers });
      check(getTripRes, {
        'get single trip status is 200': (r) => r.status === 200,
      });
    }
  }
  
  sleep(2);

  // Scenario 3: Search trips
  const searchRes = http.get(`${BASE_URL}/api/trips/search?q=test`, { headers });
  check(searchRes, {
    'search status is 200': (r) => r.status === 200,
    'search response time < 300ms': (r) => r.timings.duration < 300,
  });
  
  sleep(1);
}

export function teardown(data) {
  // Clean up test data if needed
}
```

### Stress Testing

```javascript
// packages/api/k6/stress-test.js
import http from 'k6/http';
import { check } from 'k6';

export const options = {
  stages: [
    { duration: '2m', target: 100 },   // Below normal load
    { duration: '5m', target: 100 },   
    { duration: '2m', target: 200 },   // Normal load
    { duration: '5m', target: 200 },
    { duration: '2m', target: 300 },   // Around breaking point
    { duration: '5m', target: 300 },
    { duration: '2m', target: 400 },   // Beyond breaking point
    { duration: '5m', target: 400 },
    { duration: '10m', target: 0 },    // Recovery
  ],
};

export default function() {
  const response = http.get('http://localhost:3000/api/health');
  check(response, {
    'status is 200': (r) => r.status === 200,
  });
}
```

## Testing Infrastructure

### Docker Compose for Testing

```yaml
# docker-compose.test.yml
version: '3.8'

services:
  test-db:
    image: postgres:15-alpine
    environment:
      POSTGRES_DB: tripsync_test
      POSTGRES_USER: test
      POSTGRES_PASSWORD: test
    ports:
      - "5433:5432"
    tmpfs:
      - /var/lib/postgresql/data

  test-redis:
    image: redis:7-alpine
    ports:
      - "6380:6379"
    command: redis-server --save ""

  test-runner:
    build:
      context: .
      dockerfile: Dockerfile.test
    volumes:
      - ./packages:/app/packages
      - ./coverage:/app/coverage
    environment:
      DATABASE_URL: postgresql://test:test@test-db:5432/tripsync_test
      REDIS_URL: redis://test-redis:6379
      NODE_ENV: test
    depends_on:
      - test-db
      - test-redis
    command: pnpm test:ci
```

### CI/CD Pipeline

```yaml
# .github/workflows/test.yml
name: Test Suite

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]

jobs:
  unit-tests:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: pnpm/action-setup@v2
        with:
          version: 8
      - uses: actions/setup-node@v3
        with:
          node-version: '20'
          cache: 'pnpm'
      
      - run: pnpm install
      - run: pnpm test:unit
      
      - uses: codecov/codecov-action@v3
        with:
          files: ./coverage/lcov.info

  integration-tests:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:15
        env:
          POSTGRES_PASSWORD: test
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
      redis:
        image: redis:7
        options: >-
          --health-cmd "redis-cli ping"
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
    
    steps:
      - uses: actions/checkout@v3
      - uses: pnpm/action-setup@v2
      - uses: actions/setup-node@v3
      
      - run: pnpm install
      - run: pnpm db:push
      - run: pnpm test:integration

  e2e-tests:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: pnpm/action-setup@v2
      - uses: actions/setup-node@v3
      
      - run: pnpm install
      - run: pnpm build
      - run: pnpm test:e2e

  load-tests:
    runs-on: ubuntu-latest
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    steps:
      - uses: actions/checkout@v3
      - uses: grafana/k6-action@v0.2.0
        with:
          filename: packages/api/k6/load-test.js
```

## Testing Scripts

```json
// package.json scripts
{
  "scripts": {
    "test": "jest",
    "test:unit": "jest --testMatch='**/*.test.ts'",
    "test:integration": "jest --testMatch='**/*.integration.test.ts'",
    "test:e2e": "playwright test",
    "test:e2e:mobile": "maestro test maestro/",
    "test:load": "k6 run k6/load-test.js",
    "test:stress": "k6 run k6/stress-test.js",
    "test:ci": "jest --coverage --ci",
    "test:watch": "jest --watch",
    "test:debug": "node --inspect-brk ./node_modules/.bin/jest --runInBand"
  }
}
```

## Testing Best Practices

### Test Organization
- Group tests by feature/module
- Use descriptive test names
- Follow AAA pattern (Arrange, Act, Assert)
- Keep tests independent and isolated
- Mock external dependencies

### Coverage Goals
- Unit Tests: 80% code coverage
- Integration Tests: Critical paths covered
- E2E Tests: Main user journeys covered
- Performance Tests: Load patterns simulated

### Test Data Management
- Use factories for test data creation
- Clean up after tests
- Use separate test database
- Seed realistic test data

### Continuous Testing
- Run tests on every commit
- Fail fast on test failures
- Monitor test execution time
- Track coverage trends
- Regular performance testing

## Testing Checklist

### Unit Testing
- [ ] Business logic covered
- [ ] Edge cases tested
- [ ] Error handling verified
- [ ] Mocks properly configured
- [ ] Coverage > 80%

### Integration Testing
- [ ] API endpoints tested
- [ ] Database operations verified
- [ ] External service mocks
- [ ] Transaction handling tested
- [ ] Cache behavior verified

### E2E Testing
- [ ] Critical user journeys
- [ ] Cross-browser testing
- [ ] Mobile app flows
- [ ] Error scenarios
- [ ] Performance baseline

### Performance Testing
- [ ] Load patterns defined
- [ ] Stress limits identified
- [ ] Response time targets met
- [ ] Resource usage monitored
- [ ] Bottlenecks identified

## Cost Considerations

### Testing Infrastructure Costs
- **CI/CD**: GitHub Actions free tier (2000 minutes/month)
- **Testing Tools**: All open-source (Jest, Playwright, Maestro, k6)
- **Test Environment**: Reuses Coolify infrastructure
- **Total Additional Cost**: $0/month