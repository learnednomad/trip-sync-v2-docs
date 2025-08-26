# Section 9: Performance Optimization

## 9.1 Performance Goals & Metrics

### Performance Targets
```yaml
response_times:
  p50: < 100ms
  p95: < 300ms
  p99: < 500ms
  max: < 2000ms

throughput:
  api_requests: 10000 req/s
  database_queries: 50000 qps
  cache_hits: 100000 ops/s
  message_processing: 20000 msg/s

availability:
  uptime: 99.99%  # 52.56 minutes downtime/year
  error_rate: < 0.01%
  success_rate: > 99.99%

resource_utilization:
  cpu: < 70%
  memory: < 80%
  disk_io: < 60%
  network: < 50%
```

### Core Web Vitals
```typescript
// Performance Budget
export const performanceBudget = {
  // Largest Contentful Paint
  LCP: {
    target: 2500,  // ms
    budget: 3000   // ms
  },
  
  // First Input Delay
  FID: {
    target: 100,   // ms
    budget: 200    // ms
  },
  
  // Cumulative Layout Shift
  CLS: {
    target: 0.1,
    budget: 0.15
  },
  
  // Time to First Byte
  TTFB: {
    target: 200,   // ms
    budget: 600    // ms
  },
  
  // First Contentful Paint
  FCP: {
    target: 1800,  // ms
    budget: 2400   // ms
  },
  
  // Total Blocking Time
  TBT: {
    target: 200,   // ms
    budget: 300    // ms
  }
};
```

## 9.2 Frontend Optimization

### Code Splitting & Lazy Loading
```typescript
// React Native Code Splitting
import { lazy, Suspense } from 'react';
import { Routes, Route } from 'react-router-native';

// Lazy load heavy components
const TripDetails = lazy(() => 
  import(/* webpackChunkName: "trip-details" */ './screens/TripDetails')
);

const ExpenseForm = lazy(() => 
  import(/* webpackChunkName: "expense-form" */ './screens/ExpenseForm')
);

const Analytics = lazy(() => 
  import(/* webpackChunkName: "analytics" */ './screens/Analytics')
);

// Route-based code splitting
export function AppRouter() {
  return (
    <Suspense fallback={<LoadingScreen />}>
      <Routes>
        <Route path="/" element={<HomeScreen />} />
        <Route path="/trips/:id" element={<TripDetails />} />
        <Route path="/expenses/new" element={<ExpenseForm />} />
        <Route path="/analytics" element={<Analytics />} />
      </Routes>
    </Suspense>
  );
}

// Component-level lazy loading
const HeavyComponent = lazy(() => {
  return new Promise(resolve => {
    // Delay loading for non-critical components
    requestIdleCallback(() => {
      import('./components/HeavyComponent').then(resolve);
    });
  });
});
```

### Image Optimization
```typescript
// Progressive Image Loading
import { useState, useEffect } from 'react';
import { Image, Animated } from 'react-native';

export function ProgressiveImage({ source, thumbnail, ...props }) {
  const [imageOpacity] = useState(new Animated.Value(0));
  const [thumbnailOpacity] = useState(new Animated.Value(1));
  
  const onImageLoad = () => {
    Animated.parallel([
      Animated.timing(imageOpacity, {
        toValue: 1,
        duration: 250,
        useNativeDriver: true
      }),
      Animated.timing(thumbnailOpacity, {
        toValue: 0,
        duration: 250,
        useNativeDriver: true
      })
    ]).start();
  };
  
  return (
    <View>
      <Animated.Image
        {...props}
        source={thumbnail}
        style={[props.style, { opacity: thumbnailOpacity }]}
        blurRadius={2}
      />
      <Animated.Image
        {...props}
        source={source}
        style={[props.style, { opacity: imageOpacity, position: 'absolute' }]}
        onLoad={onImageLoad}
      />
    </View>
  );
}

// Image CDN Integration
export class ImageOptimizer {
  private cdnUrl = 'https://cdn.tripsync.com';
  
  getOptimizedUrl(originalUrl: string, options: ImageOptions): string {
    const params = new URLSearchParams({
      w: options.width?.toString() || 'auto',
      h: options.height?.toString() || 'auto',
      q: options.quality?.toString() || '85',
      f: options.format || 'webp',
      fit: options.fit || 'cover'
    });
    
    return `${this.cdnUrl}/optimize?url=${encodeURIComponent(originalUrl)}&${params}`;
  }
  
  generateResponsiveSrcSet(url: string): string {
    const widths = [320, 640, 768, 1024, 1366, 1920];
    
    return widths
      .map(w => `${this.getOptimizedUrl(url, { width: w })} ${w}w`)
      .join(', ');
  }
}
```

### Bundle Optimization
```javascript
// webpack.config.js
module.exports = {
  optimization: {
    splitChunks: {
      chunks: 'all',
      cacheGroups: {
        vendor: {
          test: /[\\/]node_modules[\\/]/,
          name: 'vendors',
          priority: 10,
          reuseExistingChunk: true
        },
        common: {
          minChunks: 2,
          priority: 5,
          reuseExistingChunk: true
        },
        // Separate heavy libraries
        lodash: {
          test: /[\\/]node_modules[\\/]lodash/,
          name: 'lodash',
          priority: 20
        },
        react: {
          test: /[\\/]node_modules[\\/](react|react-dom|react-native)/,
          name: 'react',
          priority: 20
        }
      }
    },
    minimizer: [
      new TerserPlugin({
        terserOptions: {
          compress: {
            drop_console: true,
            drop_debugger: true,
            pure_funcs: ['console.log', 'console.info']
          },
          mangle: {
            safari10: true
          },
          output: {
            comments: false,
            ascii_only: true
          }
        }
      }),
      new CssMinimizerPlugin()
    ]
  },
  plugins: [
    new CompressionPlugin({
      algorithm: 'brotli',
      test: /\.(js|css|html|svg)$/,
      threshold: 10240,
      minRatio: 0.8
    }),
    new BundleAnalyzerPlugin({
      analyzerMode: 'static',
      openAnalyzer: false,
      reportFilename: 'bundle-report.html'
    })
  ]
};
```

## 9.3 Backend Optimization

### Database Query Optimization
```typescript
// Query Optimization Service
export class QueryOptimizer {
  // Use DataLoader for N+1 query prevention
  private userLoader = new DataLoader<string, User>(
    async (userIds) => {
      const users = await prisma.user.findMany({
        where: { id: { in: userIds as string[] } }
      });
      
      const userMap = new Map(users.map(u => [u.id, u]));
      return userIds.map(id => userMap.get(id)!);
    },
    { cache: true, maxBatchSize: 100 }
  );
  
  // Optimized trip query with selective loading
  async getTripsOptimized(userId: string, options: QueryOptions) {
    // Use query builder for dynamic queries
    const query = prisma.trip.findMany({
      where: { participants: { some: { userId } } },
      select: {
        id: true,
        title: true,
        startDate: true,
        endDate: true,
        // Only load counts, not full relations
        _count: {
          select: {
            expenses: true,
            participants: true
          }
        }
      },
      // Pagination
      skip: options.offset,
      take: options.limit,
      // Indexed ordering
      orderBy: { createdAt: 'desc' }
    });
    
    // Add includes only if needed
    if (options.includeExpenses) {
      query.include = {
        expenses: {
          select: {
            id: true,
            amount: true,
            category: true
          },
          take: 5 // Limit nested data
        }
      };
    }
    
    return query;
  }
  
  // Batch operations for bulk updates
  async batchUpdateExpenses(updates: ExpenseUpdate[]) {
    // Group by operation type
    const updateGroups = this.groupByOperation(updates);
    
    // Execute in parallel transactions
    return prisma.$transaction([
      // Bulk update amounts
      prisma.expense.updateMany({
        where: { id: { in: updateGroups.amountUpdates.map(u => u.id) } },
        data: { amount: { increment: updateGroups.amountIncrement } }
      }),
      
      // Bulk update categories
      ...updateGroups.categoryUpdates.map(group =>
        prisma.expense.updateMany({
          where: { id: { in: group.ids } },
          data: { category: group.category }
        })
      )
    ]);
  }
}

// Database Indexing Strategy
/*
CREATE INDEX CONCURRENTLY idx_trips_user_date 
  ON trips(user_id, start_date DESC) 
  WHERE deleted_at IS NULL;

CREATE INDEX CONCURRENTLY idx_expenses_trip_category 
  ON expenses(trip_id, category) 
  INCLUDE (amount, date);

CREATE INDEX CONCURRENTLY idx_payments_user_status 
  ON payments(user_id, status) 
  WHERE status IN ('pending', 'processing');

-- Partial index for active trips
CREATE INDEX CONCURRENTLY idx_active_trips 
  ON trips(start_date, end_date) 
  WHERE status = 'active' AND deleted_at IS NULL;

-- JSON index for metadata
CREATE INDEX CONCURRENTLY idx_expense_metadata 
  ON expenses USING GIN (metadata jsonb_path_ops);
*/
```

### Caching Strategy
```typescript
// Multi-Layer Caching
export class CacheManager {
  private memoryCache = new LRUCache<string, any>({
    max: 1000,
    ttl: 60000, // 1 minute
    updateAgeOnGet: true
  });
  
  private redisCache: Redis;
  private cdnCache: CloudflareKV;
  
  // Cache-aside pattern with multi-layer fallback
  async get<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
    // L1: Memory cache
    const memoryResult = this.memoryCache.get(key);
    if (memoryResult) {
      this.metrics.recordHit('memory');
      return memoryResult;
    }
    
    // L2: Redis cache
    const redisResult = await this.redisCache.get(key);
    if (redisResult) {
      this.metrics.recordHit('redis');
      const parsed = JSON.parse(redisResult);
      this.memoryCache.set(key, parsed);
      return parsed;
    }
    
    // L3: CDN edge cache
    const cdnResult = await this.cdnCache.get(key);
    if (cdnResult) {
      this.metrics.recordHit('cdn');
      const parsed = JSON.parse(cdnResult);
      await this.warmUpperCaches(key, parsed);
      return parsed;
    }
    
    // Cache miss - fetch from source
    this.metrics.recordMiss();
    const result = await fetcher();
    
    // Write-through to all cache layers
    await this.setMultiLayer(key, result);
    
    return result;
  }
  
  private async setMultiLayer(key: string, value: any): Promise<void> {
    const serialized = JSON.stringify(value);
    const ttl = this.calculateTTL(key, value);
    
    // Write to all layers in parallel
    await Promise.all([
      this.memoryCache.set(key, value),
      this.redisCache.setex(key, ttl, serialized),
      this.cdnCache.put(key, serialized, { expirationTtl: ttl })
    ]);
  }
  
  // Intelligent cache invalidation
  async invalidate(pattern: string): Promise<void> {
    // Clear memory cache
    for (const [key] of this.memoryCache.entries()) {
      if (this.matchesPattern(key, pattern)) {
        this.memoryCache.delete(key);
      }
    }
    
    // Clear Redis with pattern
    const keys = await this.redisCache.keys(pattern);
    if (keys.length > 0) {
      await this.redisCache.del(...keys);
    }
    
    // Purge CDN cache
    await this.cdnCache.purge({ pattern });
  }
}

// Cache Warming Strategy
export class CacheWarmer {
  async warmCache(): Promise<void> {
    const criticalQueries = [
      () => this.warmPopularTrips(),
      () => this.warmUserProfiles(),
      () => this.warmRecentExpenses(),
      () => this.warmExchangeRates()
    ];
    
    // Warm caches in parallel with rate limiting
    await pLimit(5)(criticalQueries);
  }
  
  private async warmPopularTrips(): Promise<void> {
    const trips = await prisma.trip.findMany({
      where: {
        status: 'active',
        participants: { some: {} }
      },
      orderBy: { participantCount: 'desc' },
      take: 100
    });
    
    for (const trip of trips) {
      await this.cache.set(`trip:${trip.id}`, trip, 3600);
    }
  }
}
```

### API Response Compression
```typescript
// Response Compression Middleware
import compression from 'compression';
import { Request, Response } from 'express';

export const compressionMiddleware = compression({
  filter: (req: Request, res: Response) => {
    // Don't compress responses with this request header
    if (req.headers['x-no-compression']) {
      return false;
    }
    
    // Compress everything else
    return compression.filter(req, res);
  },
  level: 6, // Balance between compression ratio and CPU usage
  threshold: 1024, // Only compress responses > 1KB
  strategy: zlib.constants.Z_DEFAULT_STRATEGY,
  memLevel: 8
});

// Custom compression for specific endpoints
export class ResponseOptimizer {
  optimizeResponse(data: any, acceptEncoding: string): OptimizedResponse {
    // Choose compression algorithm based on client support
    const encoding = this.selectEncoding(acceptEncoding);
    
    // Remove unnecessary fields
    const cleaned = this.removeNullFields(data);
    
    // Compress based on encoding
    let compressed: Buffer;
    switch (encoding) {
      case 'br':
        compressed = zlib.brotliCompressSync(JSON.stringify(cleaned), {
          params: {
            [zlib.constants.BROTLI_PARAM_QUALITY]: 4
          }
        });
        break;
      case 'gzip':
        compressed = zlib.gzipSync(JSON.stringify(cleaned), { level: 6 });
        break;
      default:
        return { data: cleaned, encoding: 'identity' };
    }
    
    return {
      data: compressed,
      encoding,
      originalSize: JSON.stringify(data).length,
      compressedSize: compressed.length
    };
  }
}
```

## 9.4 Database Performance

### Connection Pooling
```typescript
// Optimized Database Connection Pool
import { Pool } from 'pg';

export const dbPool = new Pool({
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  
  // Connection pool settings
  max: 20,                     // Maximum pool size
  min: 5,                      // Minimum pool size
  idleTimeoutMillis: 30000,    // Close idle clients after 30s
  connectionTimeoutMillis: 2000, // Timeout for new connections
  
  // Performance settings
  statement_timeout: 10000,     // Kill queries running > 10s
  query_timeout: 10000,
  
  // Connection lifecycle
  allowExitOnIdle: true
});

// Connection pool monitoring
dbPool.on('connect', (client) => {
  metrics.gauge('db.connections.active', dbPool.totalCount);
});

dbPool.on('remove', (client) => {
  metrics.gauge('db.connections.idle', dbPool.idleCount);
});

dbPool.on('error', (err) => {
  logger.error('Database pool error:', err);
  metrics.increment('db.pool.errors');
});
```

### Read Replicas & Sharding
```typescript
// Read/Write Splitting
export class DatabaseRouter {
  private primaryPool: Pool;
  private readPools: Pool[];
  private currentReadIndex = 0;
  
  constructor() {
    // Primary (write) connection
    this.primaryPool = new Pool({
      host: process.env.DB_PRIMARY_HOST,
      ...commonConfig
    });
    
    // Read replica connections
    this.readPools = [
      process.env.DB_READ_HOST_1,
      process.env.DB_READ_HOST_2,
      process.env.DB_READ_HOST_3
    ].map(host => new Pool({ host, ...commonConfig }));
  }
  
  // Route queries to appropriate pool
  async query(sql: string, params?: any[], options?: QueryOptions) {
    const isWrite = this.isWriteQuery(sql);
    const pool = isWrite ? this.primaryPool : this.getReadPool();
    
    // Add query timing
    const start = Date.now();
    try {
      const result = await pool.query(sql, params);
      metrics.histogram('db.query.duration', Date.now() - start, {
        type: isWrite ? 'write' : 'read'
      });
      return result;
    } catch (error) {
      metrics.increment('db.query.errors');
      throw error;
    }
  }
  
  private getReadPool(): Pool {
    // Round-robin load balancing
    this.currentReadIndex = (this.currentReadIndex + 1) % this.readPools.length;
    return this.readPools[this.currentReadIndex];
  }
  
  private isWriteQuery(sql: string): boolean {
    const writeKeywords = ['INSERT', 'UPDATE', 'DELETE', 'CREATE', 'ALTER', 'DROP'];
    const normalizedSql = sql.trim().toUpperCase();
    return writeKeywords.some(keyword => normalizedSql.startsWith(keyword));
  }
}

// Horizontal Sharding
export class ShardManager {
  private shards: Map<string, Pool> = new Map();
  
  constructor() {
    // Initialize shards
    for (let i = 0; i < 4; i++) {
      this.shards.set(`shard_${i}`, new Pool({
        host: process.env[`DB_SHARD_${i}_HOST`],
        ...commonConfig
      }));
    }
  }
  
  // Consistent hashing for shard selection
  getShardForKey(key: string): Pool {
    const hash = this.hashCode(key);
    const shardIndex = hash % this.shards.size;
    return this.shards.get(`shard_${shardIndex}`)!;
  }
  
  private hashCode(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return Math.abs(hash);
  }
}
```

## 9.5 Asynchronous Processing

### Message Queue Optimization
```typescript
// Optimized Message Queue Processing
import { Queue, Worker, QueueEvents } from 'bullmq';

export class QueueManager {
  private queues = new Map<string, Queue>();
  private workers = new Map<string, Worker>();
  
  initializeQueue(name: string, options: QueueOptions) {
    // Create queue with optimized settings
    const queue = new Queue(name, {
      connection: {
        host: process.env.REDIS_HOST,
        port: parseInt(process.env.REDIS_PORT || '6379'),
        maxRetriesPerRequest: 3,
        enableReadyCheck: false,
        lazyConnect: true
      },
      defaultJobOptions: {
        removeOnComplete: {
          age: 3600, // Keep completed jobs for 1 hour
          count: 100 // Keep last 100 completed jobs
        },
        removeOnFail: {
          age: 86400 // Keep failed jobs for 24 hours
        },
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 2000
        }
      }
    });
    
    // Create worker with concurrency
    const worker = new Worker(
      name,
      async (job) => {
        return this.processJob(name, job);
      },
      {
        connection: queue.opts.connection,
        concurrency: options.concurrency || 10,
        limiter: {
          max: options.rateLimit || 100,
          duration: 1000 // Per second
        }
      }
    );
    
    // Worker event handlers
    worker.on('completed', (job) => {
      metrics.increment(`queue.${name}.completed`);
    });
    
    worker.on('failed', (job, err) => {
      metrics.increment(`queue.${name}.failed`);
      logger.error(`Job ${job?.id} failed:`, err);
    });
    
    this.queues.set(name, queue);
    this.workers.set(name, worker);
  }
  
  // Batch processing for efficiency
  async addBatch(queueName: string, jobs: any[]) {
    const queue = this.queues.get(queueName);
    if (!queue) throw new Error(`Queue ${queueName} not found`);
    
    // Add jobs in batches of 100
    const batches = this.chunk(jobs, 100);
    
    for (const batch of batches) {
      await queue.addBulk(
        batch.map(data => ({
          name: 'process',
          data,
          opts: {
            priority: this.calculatePriority(data)
          }
        }))
      );
    }
  }
}

// Event-Driven Processing
export class EventProcessor {
  private eventStream = new EventEmitter();
  private buffers = new Map<string, any[]>();
  private flushIntervals = new Map<string, NodeJS.Timeout>();
  
  constructor() {
    // Set up event batching
    this.setupBatching();
  }
  
  private setupBatching() {
    const batchConfig = {
      'expense.created': { size: 50, interval: 1000 },
      'payment.processed': { size: 20, interval: 2000 },
      'user.updated': { size: 100, interval: 5000 }
    };
    
    for (const [event, config] of Object.entries(batchConfig)) {
      this.buffers.set(event, []);
      
      // Flush on size
      this.eventStream.on(event, (data) => {
        const buffer = this.buffers.get(event)!;
        buffer.push(data);
        
        if (buffer.length >= config.size) {
          this.flush(event);
        }
      });
      
      // Flush on interval
      this.flushIntervals.set(
        event,
        setInterval(() => this.flush(event), config.interval)
      );
    }
  }
  
  private async flush(event: string) {
    const buffer = this.buffers.get(event);
    if (!buffer || buffer.length === 0) return;
    
    const items = [...buffer];
    buffer.length = 0;
    
    // Process batch
    await this.processBatch(event, items);
  }
}
```

## 9.6 Network Optimization

### HTTP/2 & HTTP/3 Configuration
```typescript
// HTTP/2 Server Setup
import http2 from 'http2';
import fs from 'fs';

const server = http2.createSecureServer({
  key: fs.readFileSync('server.key'),
  cert: fs.readFileSync('server.crt'),
  
  // HTTP/2 settings
  settings: {
    headerTableSize: 4096,
    enablePush: true,
    initialWindowSize: 65535,
    maxFrameSize: 16384,
    maxConcurrentStreams: 100,
    maxHeaderListSize: 8192
  },
  
  // Performance optimizations
  paddingStrategy: http2.constants.PADDING_STRATEGY_NONE,
  peerMaxConcurrentStreams: 100,
  maxSessionMemory: 10, // MB
  
  // TLS optimizations
  allowHTTP1: true, // Fallback support
  sessionTimeout: 300
});

// Server Push for critical resources
server.on('stream', (stream, headers) => {
  if (headers[':path'] === '/') {
    // Push critical CSS
    stream.pushStream({ ':path': '/critical.css' }, (err, pushStream) => {
      if (!err) {
        pushStream.respond({
          'content-type': 'text/css',
          'cache-control': 'max-age=31536000'
        });
        pushStream.end(criticalCSS);
      }
    });
    
    // Push critical JS
    stream.pushStream({ ':path': '/app.js' }, (err, pushStream) => {
      if (!err) {
        pushStream.respond({
          'content-type': 'application/javascript',
          'cache-control': 'max-age=3600'
        });
        pushStream.end(appBundle);
      }
    });
  }
});
```

### CDN Configuration
```typescript
// CDN Integration
export class CDNManager {
  private cdnProviders = {
    cloudflare: new CloudflareAPI(),
    fastly: new FastlyAPI(),
    cloudfront: new CloudFrontAPI()
  };
  
  async optimizeDelivery(resource: Resource): Promise<CDNConfig> {
    const config: CDNConfig = {
      url: '',
      cacheControl: '',
      vary: [],
      purgeStrategy: 'tag'
    };
    
    // Determine optimal CDN based on resource type
    if (resource.type === 'static') {
      config.url = `${this.cdnProviders.cloudflare.url}/${resource.path}`;
      config.cacheControl = 'public, max-age=31536000, immutable';
    } else if (resource.type === 'api') {
      config.url = `${this.cdnProviders.fastly.url}/${resource.path}`;
      config.cacheControl = 'public, max-age=300, stale-while-revalidate=600';
      config.vary = ['Accept', 'Authorization'];
    } else if (resource.type === 'media') {
      config.url = `${this.cdnProviders.cloudfront.url}/${resource.path}`;
      config.cacheControl = 'public, max-age=604800';
    }
    
    return config;
  }
  
  async purgeCache(pattern: string): Promise<void> {
    // Purge across all CDN providers
    await Promise.all([
      this.cdnProviders.cloudflare.purge(pattern),
      this.cdnProviders.fastly.purge(pattern),
      this.cdnProviders.cloudfront.createInvalidation(pattern)
    ]);
  }
}
```

## 9.7 Mobile App Performance

### React Native Optimization
```typescript
// Performance Monitoring
import { PerformanceObserver } from 'perf_hooks';
import analytics from '@react-native-firebase/analytics';

export class PerformanceMonitor {
  private observer: PerformanceObserver;
  private metrics: Map<string, number[]> = new Map();
  
  constructor() {
    this.observer = new PerformanceObserver((list) => {
      const entries = list.getEntries();
      
      entries.forEach((entry) => {
        // Track render performance
        if (entry.entryType === 'measure') {
          this.recordMetric(entry.name, entry.duration);
        }
        
        // Track navigation performance
        if (entry.entryType === 'navigation') {
          this.recordNavigationMetrics(entry as PerformanceNavigationTiming);
        }
      });
    });
    
    this.observer.observe({ entryTypes: ['measure', 'navigation'] });
  }
  
  measureRender(componentName: string, fn: () => void) {
    performance.mark(`${componentName}-start`);
    fn();
    performance.mark(`${componentName}-end`);
    performance.measure(
      componentName,
      `${componentName}-start`,
      `${componentName}-end`
    );
  }
  
  private recordMetric(name: string, value: number) {
    if (!this.metrics.has(name)) {
      this.metrics.set(name, []);
    }
    
    this.metrics.get(name)!.push(value);
    
    // Send to analytics if threshold exceeded
    if (value > 100) {
      analytics().logEvent('slow_render', {
        component: name,
        duration: value
      });
    }
  }
}

// Optimized List Rendering
import { FlashList } from '@shopify/flash-list';

export function OptimizedList({ data, renderItem }) {
  return (
    <FlashList
      data={data}
      renderItem={renderItem}
      estimatedItemSize={85}
      // Performance optimizations
      drawDistance={200}
      removeClippedSubviews={true}
      maxToRenderPerBatch={10}
      updateCellsBatchingPeriod={50}
      initialNumToRender={10}
      windowSize={10}
      // Memory optimization
      maintainVisibleContentPosition={{
        minIndexForVisible: 0,
        autoscrollToTopThreshold: 10
      }}
      // Recycling
      recycleItems={true}
      keyExtractor={(item) => item.id}
    />
  );
}
```

### Native Module Optimization
```objective-c
// iOS Native Module Optimization
@implementation RCTPerformanceModule

RCT_EXPORT_MODULE(Performance);

// Use background queue for heavy operations
- (dispatch_queue_t)methodQueue {
    return dispatch_get_global_queue(DISPATCH_QUEUE_PRIORITY_DEFAULT, 0);
}

// Batch native calls
RCT_EXPORT_METHOD(batchOperation:(NSArray *)operations
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
    
    dispatch_async(dispatch_get_global_queue(DISPATCH_QUEUE_PRIORITY_HIGH, 0), ^{
        NSMutableArray *results = [NSMutableArray array];
        
        // Process in parallel using GCD
        dispatch_group_t group = dispatch_group_create();
        
        for (NSDictionary *op in operations) {
            dispatch_group_async(group, dispatch_get_global_queue(DISPATCH_QUEUE_PRIORITY_DEFAULT, 0), ^{
                id result = [self processOperation:op];
                @synchronized (results) {
                    [results addObject:result];
                }
            });
        }
        
        dispatch_group_wait(group, DISPATCH_TIME_FOREVER);
        resolve(results);
    });
}

@end
```

## 9.8 Search Performance

### Elasticsearch Optimization
```typescript
// Elasticsearch Query Optimization
export class SearchOptimizer {
  private client: Client;
  
  async optimizedSearch(query: SearchQuery): Promise<SearchResult> {
    const body = {
      query: {
        bool: {
          must: this.buildMustClauses(query),
          filter: this.buildFilterClauses(query),
          should: this.buildShouldClauses(query),
          minimum_should_match: 1
        }
      },
      // Source filtering
      _source: {
        includes: query.fields || ['id', 'title', 'description'],
        excludes: ['internal_*', 'debug_*']
      },
      // Aggregations for faceted search
      aggs: this.buildAggregations(query),
      // Performance optimizations
      size: query.limit || 20,
      from: query.offset || 0,
      track_total_hits: false, // Disable exact count for performance
      timeout: '2s',
      // Sorting
      sort: this.buildSort(query),
      // Highlighting
      highlight: {
        fields: {
          title: { number_of_fragments: 0 },
          description: { fragment_size: 150 }
        }
      }
    };
    
    // Use search template for complex queries
    if (query.template) {
      return this.client.searchTemplate({
        index: 'trips',
        body: {
          id: query.template,
          params: query.params
        }
      });
    }
    
    return this.client.search({
      index: 'trips',
      body,
      request_cache: true, // Enable request caching
      preference: '_local' // Prefer local shards
    });
  }
  
  // Pre-computed search suggestions
  async buildSearchSuggestions(prefix: string): Promise<string[]> {
    const response = await this.client.search({
      index: 'trips',
      body: {
        suggest: {
          trip_suggest: {
            prefix,
            completion: {
              field: 'title.suggest',
              size: 10,
              skip_duplicates: true,
              fuzzy: {
                fuzziness: 'AUTO',
                min_length: 3
              }
            }
          }
        }
      }
    });
    
    return response.body.suggest.trip_suggest[0].options.map(o => o.text);
  }
}
```

## 9.9 Real-time Performance

### WebSocket Optimization
```typescript
// Optimized WebSocket Server
import { WebSocketServer } from 'ws';
import { RateLimiter } from 'limiter';

export class OptimizedWebSocketServer {
  private wss: WebSocketServer;
  private connections = new Map<string, Set<WebSocket>>();
  private messageBuffer = new Map<string, any[]>();
  private rateLimiters = new Map<string, RateLimiter>();
  
  constructor() {
    this.wss = new WebSocketServer({
      port: 8080,
      perMessageDeflate: {
        zlibDeflateOptions: {
          level: 1, // Fast compression
          memLevel: 4,
          strategy: 0
        },
        threshold: 1024, // Only compress messages > 1KB
        clientNoContextTakeover: true,
        serverNoContextTakeover: true
      },
      maxPayload: 100 * 1024, // 100KB max message size
      clientTracking: true,
      handleProtocols: (protocols) => {
        // Prefer binary protocol for efficiency
        if (protocols.has('binary')) return 'binary';
        return 'json';
      }
    });
    
    this.setupConnectionHandling();
    this.setupBatching();
  }
  
  private setupBatching() {
    // Batch messages every 100ms
    setInterval(() => {
      for (const [userId, messages] of this.messageBuffer) {
        if (messages.length > 0) {
          this.sendBatch(userId, messages);
          messages.length = 0;
        }
      }
    }, 100);
  }
  
  private sendBatch(userId: string, messages: any[]) {
    const connections = this.connections.get(userId);
    if (!connections) return;
    
    const batch = {
      type: 'batch',
      messages,
      timestamp: Date.now()
    };
    
    const data = this.serialize(batch);
    
    for (const ws of connections) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(data);
      }
    }
  }
  
  private serialize(data: any): string | Buffer {
    // Use MessagePack for binary protocol
    if (this.protocol === 'binary') {
      return msgpack.encode(data);
    }
    return JSON.stringify(data);
  }
}
```

## 9.10 Performance Monitoring

### Application Performance Monitoring (APM)
```typescript
// Custom APM Implementation
export class APM {
  private traces = new Map<string, Trace>();
  private metrics = new MetricsCollector();
  
  startTrace(name: string, metadata?: any): TraceContext {
    const traceId = generateTraceId();
    const span = {
      id: generateSpanId(),
      traceId,
      name,
      startTime: Date.now(),
      metadata
    };
    
    this.traces.set(traceId, { spans: [span] });
    
    return {
      traceId,
      spanId: span.id,
      addSpan: (name: string) => this.addSpan(traceId, name),
      end: () => this.endTrace(traceId)
    };
  }
  
  async measureAsync<T>(
    name: string,
    fn: () => Promise<T>,
    metadata?: any
  ): Promise<T> {
    const trace = this.startTrace(name, metadata);
    const startTime = process.hrtime.bigint();
    
    try {
      const result = await fn();
      const duration = Number(process.hrtime.bigint() - startTime) / 1000000;
      
      this.metrics.histogram(`operation.${name}.duration`, duration);
      this.metrics.increment(`operation.${name}.success`);
      
      return result;
    } catch (error) {
      this.metrics.increment(`operation.${name}.error`);
      throw error;
    } finally {
      trace.end();
    }
  }
  
  // Real User Monitoring (RUM)
  collectRUMData(data: RUMData) {
    // Core Web Vitals
    this.metrics.histogram('rum.lcp', data.lcp);
    this.metrics.histogram('rum.fid', data.fid);
    this.metrics.histogram('rum.cls', data.cls);
    
    // Additional metrics
    this.metrics.histogram('rum.ttfb', data.ttfb);
    this.metrics.histogram('rum.fcp', data.fcp);
    this.metrics.histogram('rum.tti', data.tti);
    
    // Device and network info
    this.metrics.gauge('rum.connection.speed', data.connectionSpeed);
    this.metrics.increment(`rum.device.${data.deviceType}`);
  }
}
```