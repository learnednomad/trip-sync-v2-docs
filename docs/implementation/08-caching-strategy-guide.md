# Caching Strategy Implementation Guide

## Overview

This guide implements a comprehensive multi-layer caching strategy for Trip Sync v2, optimized for Coolify infrastructure with Redis as the primary cache store.

## Caching Architecture

```
┌─────────────────────────────────────────────┐
│           Browser Cache (L0)                │
│         Service Worker / PWA                │
└────────────────┬────────────────────────────┘
                 │
┌────────────────▼────────────────────────────┐
│        Application Cache (L1)               │
│     In-Memory (Node.js Process)             │
└────────────────┬────────────────────────────┘
                 │
┌────────────────▼────────────────────────────┐
│         Distributed Cache (L2)              │
│            Redis on Coolify                 │
└────────────────┬────────────────────────────┘
                 │
┌────────────────▼────────────────────────────┐
│         Database Cache (L3)                 │
│    PostgreSQL Materialized Views            │
└─────────────────────────────────────────────┘
```

## Cache Layers Implementation

### 1. L0: Browser Cache Configuration

```typescript
// packages/web/src/lib/cache/browser-cache.ts

export class BrowserCache {
  private static instance: BrowserCache;
  private cache: Cache | null = null;
  private readonly CACHE_NAME = 'trip-sync-v1';
  private readonly CACHE_VERSION = 1;

  private constructor() {}

  static getInstance(): BrowserCache {
    if (!BrowserCache.instance) {
      BrowserCache.instance = new BrowserCache();
    }
    return BrowserCache.instance;
  }

  async initialize(): Promise<void> {
    if ('caches' in window) {
      this.cache = await caches.open(this.CACHE_NAME);
    }
  }

  async get<T>(key: string): Promise<T | null> {
    if (!this.cache) return null;

    try {
      const response = await this.cache.match(key);
      if (!response) return null;

      const data = await response.json();
      
      // Check expiration
      if (data.expiresAt && Date.now() > data.expiresAt) {
        await this.cache.delete(key);
        return null;
      }

      return data.value as T;
    } catch (error) {
      console.error('Cache get error:', error);
      return null;
    }
  }

  async set<T>(key: string, value: T, ttl: number = 300): Promise<void> {
    if (!this.cache) return;

    const data = {
      value,
      expiresAt: Date.now() + (ttl * 1000),
      cachedAt: Date.now()
    };

    const response = new Response(JSON.stringify(data), {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': `max-age=${ttl}`
      }
    });

    await this.cache.put(key, response);
  }

  async invalidate(pattern?: string): Promise<void> {
    if (!this.cache) return;

    const keys = await this.cache.keys();
    
    for (const request of keys) {
      if (!pattern || request.url.includes(pattern)) {
        await this.cache.delete(request);
      }
    }
  }

  async clear(): Promise<void> {
    if ('caches' in window) {
      await caches.delete(this.CACHE_NAME);
      this.cache = await caches.open(this.CACHE_NAME);
    }
  }
}

// Service Worker for advanced caching
// packages/web/public/service-worker.js

const CACHE_NAME = 'trip-sync-v1';
const urlsToCache = [
  '/',
  '/static/css/main.css',
  '/static/js/main.js',
  '/offline.html'
];

// Cache strategies
const cacheStrategies = {
  networkFirst: async (request) => {
    try {
      const networkResponse = await fetch(request);
      if (networkResponse.ok) {
        const cache = await caches.open(CACHE_NAME);
        cache.put(request, networkResponse.clone());
      }
      return networkResponse;
    } catch (error) {
      const cachedResponse = await caches.match(request);
      return cachedResponse || new Response('Offline', { status: 503 });
    }
  },

  cacheFirst: async (request) => {
    const cachedResponse = await caches.match(request);
    if (cachedResponse) {
      return cachedResponse;
    }
    
    const networkResponse = await fetch(request);
    const cache = await caches.open(CACHE_NAME);
    cache.put(request, networkResponse.clone());
    return networkResponse;
  },

  staleWhileRevalidate: async (request) => {
    const cache = await caches.open(CACHE_NAME);
    const cachedResponse = await cache.match(request);
    
    const fetchPromise = fetch(request).then((networkResponse) => {
      cache.put(request, networkResponse.clone());
      return networkResponse;
    });

    return cachedResponse || fetchPromise;
  }
};

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // API calls - network first
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(cacheStrategies.networkFirst(request));
  }
  // Static assets - cache first
  else if (url.pathname.match(/\.(js|css|png|jpg|jpeg|svg|gif)$/)) {
    event.respondWith(cacheStrategies.cacheFirst(request));
  }
  // HTML - stale while revalidate
  else {
    event.respondWith(cacheStrategies.staleWhileRevalidate(request));
  }
});
```

### 2. L1: In-Memory Application Cache

```typescript
// packages/api/src/infrastructure/cache/memory-cache.ts

import { LRUCache } from 'lru-cache';
import { CacheService } from './cache.interface';
import { injectable } from 'inversify';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  tags: string[];
}

@injectable()
export class MemoryCache implements CacheService {
  private cache: LRUCache<string, CacheEntry<any>>;
  private tagIndex: Map<string, Set<string>> = new Map();

  constructor() {
    this.cache = new LRUCache({
      max: 500, // Maximum number of items
      maxSize: 50 * 1024 * 1024, // 50MB max size
      sizeCalculation: (value) => {
        return JSON.stringify(value).length;
      },
      ttl: 1000 * 60 * 5, // 5 minutes default TTL
      updateAgeOnGet: true,
      updateAgeOnHas: true
    });
  }

  async get<T>(key: string): Promise<T | null> {
    const entry = this.cache.get(key);
    
    if (!entry) return null;
    
    if (Date.now() > entry.expiresAt) {
      await this.delete(key);
      return null;
    }

    return entry.value as T;
  }

  async set<T>(
    key: string, 
    value: T, 
    ttl: number = 300,
    tags: string[] = []
  ): Promise<void> {
    const entry: CacheEntry<T> = {
      value,
      expiresAt: Date.now() + (ttl * 1000),
      tags
    };

    this.cache.set(key, entry);

    // Update tag index
    for (const tag of tags) {
      if (!this.tagIndex.has(tag)) {
        this.tagIndex.set(tag, new Set());
      }
      this.tagIndex.get(tag)!.add(key);
    }
  }

  async delete(key: string): Promise<boolean> {
    const entry = this.cache.get(key);
    if (entry) {
      // Remove from tag index
      for (const tag of entry.tags) {
        this.tagIndex.get(tag)?.delete(key);
      }
    }
    return this.cache.delete(key);
  }

  async flush(): Promise<void> {
    this.cache.clear();
    this.tagIndex.clear();
  }

  async invalidateTag(tag: string): Promise<void> {
    const keys = this.tagIndex.get(tag);
    if (keys) {
      for (const key of keys) {
        await this.delete(key);
      }
      this.tagIndex.delete(tag);
    }
  }

  async mget<T>(keys: string[]): Promise<(T | null)[]> {
    return Promise.all(keys.map(key => this.get<T>(key)));
  }

  async mset(entries: Array<{ key: string; value: any; ttl?: number }>): Promise<void> {
    for (const entry of entries) {
      await this.set(entry.key, entry.value, entry.ttl);
    }
  }

  getStats(): {
    size: number;
    itemCount: number;
    hits: number;
    misses: number;
  } {
    return {
      size: this.cache.calculatedSize || 0,
      itemCount: this.cache.size,
      hits: 0, // Would need to track this
      misses: 0 // Would need to track this
    };
  }
}
```

### 3. L2: Redis Distributed Cache

```typescript
// packages/api/src/infrastructure/cache/redis-cache.ts

import { injectable, inject } from 'inversify';
import Redis from 'ioredis';
import { CacheService } from './cache.interface';
import { Logger } from '../logging/logger';
import { TYPES } from '../di/types';
import { createHash } from 'crypto';

@injectable()
export class RedisCache implements CacheService {
  private client: Redis;
  private readonly prefix = 'cache:';
  private readonly lockPrefix = 'lock:';

  constructor(
    @inject(TYPES.Logger) private logger: Logger
  ) {
    this.client = new Redis({
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD,
      db: 0,
      retryStrategy: (times) => Math.min(times * 50, 2000),
      enableReadyCheck: true,
      maxRetriesPerRequest: 3
    });

    this.client.on('error', (error) => {
      this.logger.error('Redis cache error', { error });
    });

    this.client.on('connect', () => {
      this.logger.info('Redis cache connected');
    });
  }

  async get<T>(key: string): Promise<T | null> {
    try {
      const data = await this.client.get(this.prefix + key);
      
      if (!data) return null;

      const parsed = JSON.parse(data);
      
      // Check if data structure includes metadata
      if (parsed._meta) {
        if (parsed._meta.expiresAt && Date.now() > parsed._meta.expiresAt) {
          await this.delete(key);
          return null;
        }
        return parsed.value as T;
      }

      return parsed as T;
    } catch (error) {
      this.logger.error('Cache get error', { key, error });
      return null;
    }
  }

  async set<T>(
    key: string,
    value: T,
    ttl: number = 300,
    tags: string[] = []
  ): Promise<void> {
    try {
      const data = {
        value,
        _meta: {
          cachedAt: Date.now(),
          expiresAt: Date.now() + (ttl * 1000),
          tags
        }
      };

      await this.client.setex(
        this.prefix + key,
        ttl,
        JSON.stringify(data)
      );

      // Add to tag sets
      if (tags.length > 0) {
        const pipeline = this.client.pipeline();
        for (const tag of tags) {
          pipeline.sadd(`tag:${tag}`, key);
          pipeline.expire(`tag:${tag}`, ttl);
        }
        await pipeline.exec();
      }
    } catch (error) {
      this.logger.error('Cache set error', { key, error });
    }
  }

  async delete(key: string): Promise<boolean> {
    try {
      const result = await this.client.del(this.prefix + key);
      return result === 1;
    } catch (error) {
      this.logger.error('Cache delete error', { key, error });
      return false;
    }
  }

  async flush(): Promise<void> {
    try {
      const keys = await this.client.keys(this.prefix + '*');
      if (keys.length > 0) {
        await this.client.del(...keys);
      }
    } catch (error) {
      this.logger.error('Cache flush error', { error });
    }
  }

  async invalidateTag(tag: string): Promise<void> {
    try {
      const keys = await this.client.smembers(`tag:${tag}`);
      if (keys.length > 0) {
        const pipeline = this.client.pipeline();
        for (const key of keys) {
          pipeline.del(this.prefix + key);
        }
        pipeline.del(`tag:${tag}`);
        await pipeline.exec();
      }
    } catch (error) {
      this.logger.error('Tag invalidation error', { tag, error });
    }
  }

  async mget<T>(keys: string[]): Promise<(T | null)[]> {
    try {
      const prefixedKeys = keys.map(k => this.prefix + k);
      const values = await this.client.mget(...prefixedKeys);
      
      return values.map(value => {
        if (!value) return null;
        try {
          const parsed = JSON.parse(value);
          return parsed._meta ? parsed.value : parsed;
        } catch {
          return null;
        }
      });
    } catch (error) {
      this.logger.error('Cache mget error', { keys, error });
      return keys.map(() => null);
    }
  }

  async mset(entries: Array<{ key: string; value: any; ttl?: number }>): Promise<void> {
    try {
      const pipeline = this.client.pipeline();
      
      for (const entry of entries) {
        const ttl = entry.ttl || 300;
        const data = {
          value: entry.value,
          _meta: {
            cachedAt: Date.now(),
            expiresAt: Date.now() + (ttl * 1000)
          }
        };
        pipeline.setex(this.prefix + entry.key, ttl, JSON.stringify(data));
      }
      
      await pipeline.exec();
    } catch (error) {
      this.logger.error('Cache mset error', { error });
    }
  }

  // Advanced features

  async getOrSet<T>(
    key: string,
    factory: () => Promise<T>,
    ttl: number = 300
  ): Promise<T> {
    // Try to get from cache
    let value = await this.get<T>(key);
    if (value !== null) {
      return value;
    }

    // Implement cache stampede protection
    const lockKey = this.lockPrefix + key;
    const lockValue = Date.now().toString();
    
    try {
      // Try to acquire lock
      const acquired = await this.client.set(
        lockKey,
        lockValue,
        'PX',
        5000, // 5 second lock timeout
        'NX'
      );

      if (acquired) {
        // We have the lock, generate the value
        value = await factory();
        await this.set(key, value, ttl);
        
        // Release lock
        await this.releaseLock(lockKey, lockValue);
        
        return value;
      } else {
        // Someone else is generating, wait and retry
        await new Promise(resolve => setTimeout(resolve, 100));
        
        // Try to get again
        value = await this.get<T>(key);
        if (value !== null) {
          return value;
        }
        
        // If still not available, generate it ourselves
        return await factory();
      }
    } catch (error) {
      // Make sure to release lock on error
      await this.releaseLock(lockKey, lockValue);
      throw error;
    }
  }

  private async releaseLock(lockKey: string, lockValue: string): Promise<void> {
    const script = `
      if redis.call("get", KEYS[1]) == ARGV[1] then
        return redis.call("del", KEYS[1])
      else
        return 0
      end
    `;
    
    await this.client.eval(script, 1, lockKey, lockValue);
  }

  async increment(key: string, value: number = 1): Promise<number> {
    return await this.client.incrby(this.prefix + key, value);
  }

  async decrement(key: string, value: number = 1): Promise<number> {
    return await this.client.decrby(this.prefix + key, value);
  }

  async remember<T>(
    key: string,
    ttl: number,
    callback: () => Promise<T>
  ): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) {
      return cached;
    }

    const value = await callback();
    await this.set(key, value, ttl);
    return value;
  }
}
```

### 4. L3: Database Materialized Views

```sql
-- migrations/create_materialized_views.sql

-- Trip statistics view
CREATE MATERIALIZED VIEW trip_statistics AS
SELECT 
  t.id as trip_id,
  t.owner_id,
  t.destination,
  t.status,
  COUNT(DISTINCT tp.user_id) as participant_count,
  COUNT(DISTINCT e.id) as expense_count,
  COALESCE(SUM(e.amount), 0) as total_expenses,
  COUNT(DISTINCT a.id) as activity_count,
  t.start_date,
  t.end_date,
  t.created_at,
  t.updated_at
FROM trips t
LEFT JOIN trip_participants tp ON t.id = tp.trip_id
LEFT JOIN expenses e ON t.id = e.trip_id
LEFT JOIN activities a ON t.id = a.trip_id
GROUP BY t.id;

CREATE INDEX idx_trip_stats_owner ON trip_statistics(owner_id);
CREATE INDEX idx_trip_stats_status ON trip_statistics(status);

-- User statistics view
CREATE MATERIALIZED VIEW user_statistics AS
SELECT 
  u.id as user_id,
  COUNT(DISTINCT t.id) as total_trips,
  COUNT(DISTINCT CASE WHEN t.status = 'completed' THEN t.id END) as completed_trips,
  COUNT(DISTINCT CASE WHEN t.status = 'active' THEN t.id END) as active_trips,
  COALESCE(SUM(e.amount), 0) as total_spent,
  COUNT(DISTINCT tp.trip_id) as participated_trips,
  u.created_at as member_since
FROM users u
LEFT JOIN trips t ON u.id = t.owner_id
LEFT JOIN trip_participants tp ON u.id = tp.user_id
LEFT JOIN expenses e ON u.id = e.paid_by
GROUP BY u.id;

CREATE INDEX idx_user_stats_user ON user_statistics(user_id);

-- Popular destinations view
CREATE MATERIALIZED VIEW popular_destinations AS
SELECT 
  destination,
  COUNT(*) as trip_count,
  AVG(EXTRACT(EPOCH FROM (end_date - start_date))/86400) as avg_duration_days,
  AVG(participant_count) as avg_participants
FROM (
  SELECT 
    t.destination,
    t.start_date,
    t.end_date,
    COUNT(tp.user_id) as participant_count
  FROM trips t
  LEFT JOIN trip_participants tp ON t.id = tp.trip_id
  WHERE t.status != 'cancelled'
  GROUP BY t.id
) trip_data
GROUP BY destination
ORDER BY trip_count DESC;

-- Refresh function
CREATE OR REPLACE FUNCTION refresh_all_materialized_views()
RETURNS void AS $$
BEGIN
  REFRESH MATERIALIZED VIEW CONCURRENTLY trip_statistics;
  REFRESH MATERIALIZED VIEW CONCURRENTLY user_statistics;
  REFRESH MATERIALIZED VIEW CONCURRENTLY popular_destinations;
END;
$$ LANGUAGE plpgsql;

-- Schedule refresh (using pg_cron if available)
-- SELECT cron.schedule('refresh-views', '*/10 * * * *', 'SELECT refresh_all_materialized_views()');
```

### 5. Multi-Layer Cache Manager

```typescript
// packages/api/src/infrastructure/cache/multi-layer-cache.ts

import { injectable, inject } from 'inversify';
import { CacheService } from './cache.interface';
import { TYPES } from '../di/types';
import { Logger } from '../logging/logger';

interface CacheLayer {
  name: string;
  cache: CacheService;
  ttl: number;
  priority: number;
}

@injectable()
export class MultiLayerCache implements CacheService {
  private layers: CacheLayer[] = [];

  constructor(
    @inject(TYPES.MemoryCache) private memoryCache: CacheService,
    @inject(TYPES.RedisCache) private redisCache: CacheService,
    @inject(TYPES.Logger) private logger: Logger
  ) {
    // Configure cache layers
    this.layers = [
      { name: 'L1-Memory', cache: memoryCache, ttl: 60, priority: 1 },
      { name: 'L2-Redis', cache: redisCache, ttl: 300, priority: 2 }
    ];

    // Sort by priority
    this.layers.sort((a, b) => a.priority - b.priority);
  }

  async get<T>(key: string): Promise<T | null> {
    const missingLayers: CacheLayer[] = [];

    // Try each layer in order
    for (const layer of this.layers) {
      try {
        const value = await layer.cache.get<T>(key);
        
        if (value !== null) {
          // Backfill missing layers
          await this.backfillLayers(key, value, missingLayers);
          
          this.logger.debug('Cache hit', {
            key,
            layer: layer.name
          });
          
          return value;
        }
        
        missingLayers.push(layer);
      } catch (error) {
        this.logger.error('Cache layer error', {
          layer: layer.name,
          key,
          error
        });
      }
    }

    this.logger.debug('Cache miss', { key });
    return null;
  }

  async set<T>(
    key: string,
    value: T,
    ttl?: number,
    tags: string[] = []
  ): Promise<void> {
    // Set in all layers with appropriate TTLs
    const promises = this.layers.map(layer => 
      layer.cache.set(
        key,
        value,
        ttl || layer.ttl,
        tags
      ).catch(error => {
        this.logger.error('Failed to set cache', {
          layer: layer.name,
          key,
          error
        });
      })
    );

    await Promise.all(promises);
  }

  async delete(key: string): Promise<boolean> {
    // Delete from all layers
    const results = await Promise.all(
      this.layers.map(layer => 
        layer.cache.delete(key).catch(() => false)
      )
    );

    return results.some(r => r);
  }

  async flush(): Promise<void> {
    await Promise.all(
      this.layers.map(layer => 
        layer.cache.flush().catch(error => {
          this.logger.error('Failed to flush cache', {
            layer: layer.name,
            error
          });
        })
      )
    );
  }

  async invalidateTag(tag: string): Promise<void> {
    await Promise.all(
      this.layers.map(layer => 
        layer.cache.invalidateTag(tag).catch(error => {
          this.logger.error('Failed to invalidate tag', {
            layer: layer.name,
            tag,
            error
          });
        })
      )
    );
  }

  private async backfillLayers<T>(
    key: string,
    value: T,
    layers: CacheLayer[]
  ): Promise<void> {
    const promises = layers.map(layer =>
      layer.cache.set(key, value, layer.ttl).catch(error => {
        this.logger.error('Failed to backfill cache', {
          layer: layer.name,
          key,
          error
        });
      })
    );

    await Promise.all(promises);
  }

  async mget<T>(keys: string[]): Promise<(T | null)[]> {
    // Try to get all from fastest layer first
    const results = await this.layers[0].cache.mget<T>(keys);
    
    // Find missing keys
    const missing: number[] = [];
    results.forEach((value, index) => {
      if (value === null) missing.push(index);
    });

    if (missing.length > 0 && this.layers.length > 1) {
      // Try next layer for missing keys
      const missingKeys = missing.map(i => keys[i]);
      const missingValues = await this.layers[1].cache.mget<T>(missingKeys);
      
      // Update results and backfill
      for (let i = 0; i < missing.length; i++) {
        const index = missing[i];
        const value = missingValues[i];
        if (value !== null) {
          results[index] = value;
          // Backfill to faster layer
          this.layers[0].cache.set(keys[index], value, this.layers[0].ttl);
        }
      }
    }

    return results;
  }

  async mset(entries: Array<{ key: string; value: any; ttl?: number }>): Promise<void> {
    await Promise.all(
      this.layers.map(layer =>
        layer.cache.mset(
          entries.map(e => ({
            ...e,
            ttl: e.ttl || layer.ttl
          }))
        )
      )
    );
  }
}
```

### 6. Cache Warming and Preloading

```typescript
// packages/api/src/infrastructure/cache/cache-warmer.ts

import { injectable, inject } from 'inversify';
import { CacheService } from './cache.interface';
import { TripRepository } from '@/domain/trips/repositories/trip.repository.interface';
import { UserRepository } from '@/domain/users/repositories/user.repository.interface';
import { Logger } from '../logging/logger';
import { TYPES } from '../di/types';
import cron from 'node-cron';

@injectable()
export class CacheWarmer {
  private tasks: Map<string, cron.ScheduledTask> = new Map();

  constructor(
    @inject(TYPES.Cache) private cache: CacheService,
    @inject(TYPES.TripRepository) private tripRepo: TripRepository,
    @inject(TYPES.UserRepository) private userRepo: UserRepository,
    @inject(TYPES.Logger) private logger: Logger
  ) {}

  initialize(): void {
    // Warm popular trips every 5 minutes
    this.scheduleTask('warm-popular-trips', '*/5 * * * *', () => 
      this.warmPopularTrips()
    );

    // Warm user statistics every 10 minutes
    this.scheduleTask('warm-user-stats', '*/10 * * * *', () => 
      this.warmUserStatistics()
    );

    // Warm trending destinations daily
    this.scheduleTask('warm-destinations', '0 0 * * *', () => 
      this.warmTrendingDestinations()
    );

    this.logger.info('Cache warmer initialized');
  }

  private scheduleTask(
    name: string,
    schedule: string,
    task: () => Promise<void>
  ): void {
    const scheduledTask = cron.schedule(schedule, async () => {
      try {
        await task();
        this.logger.debug(`Cache warming task completed: ${name}`);
      } catch (error) {
        this.logger.error(`Cache warming task failed: ${name}`, { error });
      }
    });

    this.tasks.set(name, scheduledTask);
    scheduledTask.start();
  }

  async warmPopularTrips(): Promise<void> {
    const trips = await this.tripRepo.findMany(
      { status: 'active' },
      { limit: 50, orderBy: 'participantCount', orderDirection: 'desc' }
    );

    for (const trip of trips) {
      await this.cache.set(
        `trip:${trip.id}`,
        trip,
        600, // 10 minutes
        ['popular-trips']
      );
    }

    this.logger.info(`Warmed ${trips.length} popular trips`);
  }

  async warmUserStatistics(): Promise<void> {
    // Get active users
    const activeUsers = await this.userRepo.findMany(
      { isActive: true },
      { limit: 100, orderBy: 'lastActivityAt', orderDirection: 'desc' }
    );

    for (const user of activeUsers) {
      const stats = await this.calculateUserStats(user.id);
      await this.cache.set(
        `user:stats:${user.id}`,
        stats,
        900, // 15 minutes
        ['user-stats']
      );
    }

    this.logger.info(`Warmed statistics for ${activeUsers.length} users`);
  }

  async warmTrendingDestinations(): Promise<void> {
    const destinations = await this.tripRepo.getPopularDestinations(20);
    
    await this.cache.set(
      'trending:destinations',
      destinations,
      86400, // 24 hours
      ['trending']
    );

    this.logger.info(`Warmed ${destinations.length} trending destinations`);
  }

  private async calculateUserStats(userId: string): Promise<any> {
    // Implementation would calculate user statistics
    return {
      userId,
      totalTrips: 0,
      activeTrips: 0,
      totalSpent: 0
    };
  }

  async warmOnDemand(pattern: string): Promise<void> {
    switch (pattern) {
      case 'trips':
        await this.warmPopularTrips();
        break;
      case 'users':
        await this.warmUserStatistics();
        break;
      case 'destinations':
        await this.warmTrendingDestinations();
        break;
      default:
        throw new Error(`Unknown warming pattern: ${pattern}`);
    }
  }

  stop(): void {
    for (const task of this.tasks.values()) {
      task.stop();
    }
    this.tasks.clear();
  }
}
```

### 7. Cache Decorators

```typescript
// packages/api/src/core/decorators/cache.decorators.ts

import { CacheService } from '@/infrastructure/cache/cache.interface';

export function Cacheable(ttl: number = 300, keyPrefix?: string) {
  return function (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ) {
    const originalMethod = descriptor.value;

    descriptor.value = async function (...args: any[]) {
      const cache = (this as any).cache as CacheService;
      if (!cache) {
        return originalMethod.apply(this, args);
      }

      const key = generateCacheKey(
        keyPrefix || `${target.constructor.name}:${propertyKey}`,
        args
      );

      // Try to get from cache
      const cached = await cache.get(key);
      if (cached !== null) {
        return cached;
      }

      // Execute method and cache result
      const result = await originalMethod.apply(this, args);
      
      // Only cache successful results
      if (result && result.success !== false) {
        await cache.set(key, result, ttl);
      }

      return result;
    };

    return descriptor;
  };
}

export function CacheEvict(keyPattern: string | ((args: any[]) => string)) {
  return function (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ) {
    const originalMethod = descriptor.value;

    descriptor.value = async function (...args: any[]) {
      const result = await originalMethod.apply(this, args);
      
      const cache = (this as any).cache as CacheService;
      if (cache) {
        const key = typeof keyPattern === 'function' 
          ? keyPattern(args)
          : keyPattern;
        
        await cache.delete(key);
      }

      return result;
    };

    return descriptor;
  };
}

export function CacheInvalidate(tag: string) {
  return function (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ) {
    const originalMethod = descriptor.value;

    descriptor.value = async function (...args: any[]) {
      const result = await originalMethod.apply(this, args);
      
      const cache = (this as any).cache as CacheService;
      if (cache) {
        await cache.invalidateTag(tag);
      }

      return result;
    };

    return descriptor;
  };
}

function generateCacheKey(prefix: string, args: any[]): string {
  const hash = JSON.stringify(args);
  return `${prefix}:${hash}`;
}

// Usage example
class TripService {
  constructor(private cache: CacheService) {}

  @Cacheable(600, 'trip')
  async getTrip(id: string) {
    // Method implementation
  }

  @CacheEvict((args) => `trip:${args[0]}`)
  async updateTrip(id: string, data: any) {
    // Method implementation
  }

  @CacheInvalidate('popular-trips')
  async deleteTrip(id: string) {
    // Method implementation
  }
}
```

## Cache Configuration

### Environment Variables

```env
# Cache Configuration
CACHE_ENABLED=true
CACHE_DEFAULT_TTL=300

# Memory Cache
MEMORY_CACHE_MAX_SIZE=52428800  # 50MB
MEMORY_CACHE_MAX_ITEMS=500

# Redis Cache
REDIS_CACHE_HOST=redis
REDIS_CACHE_PORT=6379
REDIS_CACHE_PASSWORD=your-password
REDIS_CACHE_DB=0

# Cache Warming
CACHE_WARMING_ENABLED=true
CACHE_WARM_ON_STARTUP=true
```

## Cache Strategies

### 1. Cache-Aside Pattern
```typescript
const data = await cache.get(key) || await cache.set(key, await fetchData(), ttl);
```

### 2. Write-Through Pattern
```typescript
await cache.set(key, data, ttl);
await database.save(data);
```

### 3. Write-Behind Pattern
```typescript
await cache.set(key, data, ttl);
queue.push(() => database.save(data)); // Async write
```

## Monitoring and Metrics

```typescript
// packages/api/src/infrastructure/cache/cache-metrics.ts

export class CacheMetrics {
  private hits = 0;
  private misses = 0;
  private sets = 0;
  private deletes = 0;

  recordHit(): void { this.hits++; }
  recordMiss(): void { this.misses++; }
  recordSet(): void { this.sets++; }
  recordDelete(): void { this.deletes++; }

  getHitRate(): number {
    const total = this.hits + this.misses;
    return total > 0 ? this.hits / total : 0;
  }

  getStats() {
    return {
      hits: this.hits,
      misses: this.misses,
      hitRate: this.getHitRate(),
      sets: this.sets,
      deletes: this.deletes
    };
  }
}
```

## Best Practices

1. **Cache Keys**: Use consistent, hierarchical naming
2. **TTL Strategy**: Shorter for frequently changing data
3. **Cache Stampede**: Implement lock-based protection
4. **Monitoring**: Track hit rates and adjust strategies
5. **Invalidation**: Use tags for group invalidation
6. **Warming**: Pre-load critical data
7. **Fallback**: Always have database fallback

## Next Steps

1. Implement cache warming strategies
2. Set up cache monitoring dashboard
3. Configure Redis cluster for scale
4. Add cache compression for large objects
5. Implement cache analytics