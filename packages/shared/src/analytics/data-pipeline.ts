/**
 * Data Analytics Pipeline for Trip Sync
 * Real-time and batch analytics processing with ML capabilities
 */

import { EventEmitter } from 'events';
import { Transform, Writable } from 'stream';

// ==========================================
// Analytics Types and Interfaces
// ==========================================

export enum MetricType {
  COUNTER = 'COUNTER',
  GAUGE = 'GAUGE',
  HISTOGRAM = 'HISTOGRAM',
  SUMMARY = 'SUMMARY',
  TIMESERIES = 'TIMESERIES',
}

export enum AggregationType {
  SUM = 'SUM',
  AVERAGE = 'AVERAGE',
  MEDIAN = 'MEDIAN',
  MIN = 'MIN',
  MAX = 'MAX',
  COUNT = 'COUNT',
  DISTINCT = 'DISTINCT',
  PERCENTILE = 'PERCENTILE',
  STDDEV = 'STDDEV',
}

export enum WindowType {
  TUMBLING = 'TUMBLING',
  SLIDING = 'SLIDING',
  SESSION = 'SESSION',
  HOPPING = 'HOPPING',
}

export interface DataPoint {
  timestamp: Date;
  metric: string;
  value: number;
  tags: Record<string, string>;
  metadata?: Record<string, any>;
}

export interface Metric {
  name: string;
  type: MetricType;
  description: string;
  unit?: string;
  tags: string[];
  aggregations: AggregationType[];
  retention: number; // days
}

export interface TimeWindow {
  type: WindowType;
  size: number; // milliseconds
  slide?: number; // for sliding windows
  gap?: number; // for session windows
}

export interface StreamProcessor {
  name: string;
  input: string;
  output: string;
  transform: (data: any) => any;
  window?: TimeWindow;
  filter?: (data: any) => boolean;
}

export interface AnalyticsQuery {
  metric: string;
  aggregation: AggregationType;
  groupBy?: string[];
  filters?: Record<string, any>;
  timeRange: {
    start: Date;
    end: Date;
  };
  granularity?: 'minute' | 'hour' | 'day' | 'week' | 'month';
  limit?: number;
}

export interface AnalyticsResult {
  query: AnalyticsQuery;
  data: Array<{
    timestamp?: Date;
    dimensions?: Record<string, string>;
    value: number;
  }>;
  metadata: {
    executionTime: number;
    rowCount: number;
    cached: boolean;
  };
}

// ==========================================
// Data Collectors
// ==========================================

export class MetricsCollector extends EventEmitter {
  private metrics: Map<string, DataPoint[]> = new Map();
  private bufferSize: number = 1000;
  private flushInterval: number = 10000; // 10 seconds
  private flushTimer?: NodeJS.Timeout;

  constructor(options: {
    bufferSize?: number;
    flushInterval?: number;
  } = {}) {
    super();
    this.bufferSize = options.bufferSize || this.bufferSize;
    this.flushInterval = options.flushInterval || this.flushInterval;
    this.startFlushTimer();
  }

  /**
   * Record a metric
   */
  record(metric: string, value: number, tags: Record<string, string> = {}): void {
    const dataPoint: DataPoint = {
      timestamp: new Date(),
      metric,
      value,
      tags,
    };

    if (!this.metrics.has(metric)) {
      this.metrics.set(metric, []);
    }

    const buffer = this.metrics.get(metric)!;
    buffer.push(dataPoint);

    if (buffer.length >= this.bufferSize) {
      this.flush(metric);
    }
  }

  /**
   * Increment a counter
   */
  increment(metric: string, value: number = 1, tags: Record<string, string> = {}): void {
    this.record(metric, value, tags);
  }

  /**
   * Set a gauge value
   */
  gauge(metric: string, value: number, tags: Record<string, string> = {}): void {
    this.record(metric, value, tags);
  }

  /**
   * Record a timing
   */
  timing(metric: string, duration: number, tags: Record<string, string> = {}): void {
    this.record(`${metric}.duration`, duration, tags);
  }

  /**
   * Record a histogram value
   */
  histogram(metric: string, value: number, tags: Record<string, string> = {}): void {
    this.record(`${metric}.histogram`, value, tags);
  }

  /**
   * Flush metrics
   */
  private flush(metric?: string): void {
    if (metric) {
      const buffer = this.metrics.get(metric);
      if (buffer && buffer.length > 0) {
        this.emit('flush', metric, [...buffer]);
        buffer.length = 0;
      }
    } else {
      // Flush all metrics
      this.metrics.forEach((buffer, metricName) => {
        if (buffer.length > 0) {
          this.emit('flush', metricName, [...buffer]);
          buffer.length = 0;
        }
      });
    }
  }

  private startFlushTimer(): void {
    this.flushTimer = setInterval(() => {
      this.flush();
    }, this.flushInterval);
  }

  destroy(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
    }
    this.flush();
  }
}

// ==========================================
// Stream Processing
// ==========================================

export class DataTransformer extends Transform {
  constructor(
    private transformer: (data: any) => any,
    private filter?: (data: any) => boolean
  ) {
    super({ objectMode: true });
  }

  _transform(chunk: any, encoding: string, callback: Function): void {
    try {
      // Apply filter if provided
      if (this.filter && !this.filter(chunk)) {
        callback();
        return;
      }

      // Transform the data
      const transformed = this.transformer(chunk);
      
      if (transformed !== null && transformed !== undefined) {
        this.push(transformed);
      }
      
      callback();
    } catch (error) {
      callback(error);
    }
  }
}

export class WindowAggregator extends Transform {
  private window: any[] = [];
  private windowStart: number = 0;

  constructor(
    private windowConfig: TimeWindow,
    private aggregator: (window: any[]) => any
  ) {
    super({ objectMode: true });
    this.windowStart = Date.now();
  }

  _transform(chunk: any, encoding: string, callback: Function): void {
    const now = Date.now();
    
    switch (this.windowConfig.type) {
      case WindowType.TUMBLING:
        this.processTumblingWindow(chunk, now, callback);
        break;
      
      case WindowType.SLIDING:
        this.processSlidingWindow(chunk, now, callback);
        break;
      
      case WindowType.SESSION:
        this.processSessionWindow(chunk, now, callback);
        break;
      
      case WindowType.HOPPING:
        this.processHoppingWindow(chunk, now, callback);
        break;
      
      default:
        callback();
    }
  }

  private processTumblingWindow(chunk: any, now: number, callback: Function): void {
    // Check if window should close
    if (now - this.windowStart >= this.windowConfig.size) {
      // Emit aggregated result
      if (this.window.length > 0) {
        const result = this.aggregator(this.window);
        this.push(result);
      }
      
      // Reset window
      this.window = [];
      this.windowStart = now;
    }
    
    // Add to current window
    this.window.push(chunk);
    callback();
  }

  private processSlidingWindow(chunk: any, now: number, callback: Function): void {
    // Add to window
    this.window.push({ ...chunk, timestamp: now });
    
    // Remove old entries
    const cutoff = now - this.windowConfig.size;
    this.window = this.window.filter(item => item.timestamp > cutoff);
    
    // Emit if slide interval passed
    if (this.windowConfig.slide && now - this.windowStart >= this.windowConfig.slide) {
      const result = this.aggregator(this.window);
      this.push(result);
      this.windowStart = now;
    }
    
    callback();
  }

  private processSessionWindow(chunk: any, now: number, callback: Function): void {
    // Check for session gap
    const lastItem = this.window[this.window.length - 1];
    const gap = this.windowConfig.gap || 30000; // 30 seconds default
    
    if (lastItem && now - lastItem.timestamp > gap) {
      // Session ended, emit result
      if (this.window.length > 0) {
        const result = this.aggregator(this.window);
        this.push(result);
      }
      
      // Start new session
      this.window = [];
    }
    
    // Add to current session
    this.window.push({ ...chunk, timestamp: now });
    callback();
  }

  private processHoppingWindow(chunk: any, now: number, callback: Function): void {
    // Similar to sliding but with fixed hop intervals
    this.window.push({ ...chunk, timestamp: now });
    
    // Check if hop interval passed
    const hop = this.windowConfig.slide || this.windowConfig.size / 2;
    if (now - this.windowStart >= hop) {
      // Keep only recent data
      const cutoff = now - this.windowConfig.size;
      this.window = this.window.filter(item => item.timestamp > cutoff);
      
      // Emit result
      if (this.window.length > 0) {
        const result = this.aggregator(this.window);
        this.push(result);
      }
      
      this.windowStart = now;
    }
    
    callback();
  }

  _final(callback: Function): void {
    // Emit final window
    if (this.window.length > 0) {
      const result = this.aggregator(this.window);
      this.push(result);
    }
    callback();
  }
}

// ==========================================
// Analytics Engine
// ==========================================

export class AnalyticsEngine extends EventEmitter {
  private collectors: Map<string, MetricsCollector> = new Map();
  private processors: Map<string, StreamProcessor> = new Map();
  private storage: Map<string, DataPoint[]> = new Map();
  private cache: Map<string, { result: any; timestamp: number }> = new Map();
  private cacheTimeout: number = 60000; // 1 minute

  /**
   * Register a metric collector
   */
  registerCollector(name: string, collector: MetricsCollector): void {
    this.collectors.set(name, collector);
    
    // Listen for flush events
    collector.on('flush', (metric: string, data: DataPoint[]) => {
      this.storeMetrics(metric, data);
    });
  }

  /**
   * Register a stream processor
   */
  registerProcessor(processor: StreamProcessor): void {
    this.processors.set(processor.name, processor);
  }

  /**
   * Store metrics data
   */
  private storeMetrics(metric: string, data: DataPoint[]): void {
    if (!this.storage.has(metric)) {
      this.storage.set(metric, []);
    }
    
    const storage = this.storage.get(metric)!;
    storage.push(...data);
    
    // Emit for real-time processing
    this.emit('metrics', metric, data);
    
    // Apply retention policy
    this.applyRetention(metric);
  }

  /**
   * Apply data retention policy
   */
  private applyRetention(metric: string, retentionDays: number = 30): void {
    const storage = this.storage.get(metric);
    if (!storage) return;
    
    const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
    const retained = storage.filter(point => point.timestamp > cutoff);
    
    this.storage.set(metric, retained);
  }

  /**
   * Execute analytics query
   */
  async query(query: AnalyticsQuery): Promise<AnalyticsResult> {
    const startTime = Date.now();
    
    // Check cache
    const cacheKey = this.getCacheKey(query);
    const cached = this.cache.get(cacheKey);
    
    if (cached && Date.now() - cached.timestamp < this.cacheTimeout) {
      return {
        query,
        data: cached.result,
        metadata: {
          executionTime: 0,
          rowCount: cached.result.length,
          cached: true,
        },
      };
    }
    
    // Get raw data
    const rawData = this.getRawData(query.metric, query.timeRange);
    
    // Apply filters
    const filtered = this.applyFilters(rawData, query.filters);
    
    // Apply aggregation
    const aggregated = this.aggregate(filtered, query);
    
    // Cache result
    this.cache.set(cacheKey, {
      result: aggregated,
      timestamp: Date.now(),
    });
    
    return {
      query,
      data: aggregated,
      metadata: {
        executionTime: Date.now() - startTime,
        rowCount: aggregated.length,
        cached: false,
      },
    };
  }

  private getCacheKey(query: AnalyticsQuery): string {
    return JSON.stringify({
      metric: query.metric,
      aggregation: query.aggregation,
      groupBy: query.groupBy,
      filters: query.filters,
      timeRange: query.timeRange,
      granularity: query.granularity,
    });
  }

  private getRawData(metric: string, timeRange: { start: Date; end: Date }): DataPoint[] {
    const data = this.storage.get(metric) || [];
    
    return data.filter(point => 
      point.timestamp >= timeRange.start && 
      point.timestamp <= timeRange.end
    );
  }

  private applyFilters(data: DataPoint[], filters?: Record<string, any>): DataPoint[] {
    if (!filters) return data;
    
    return data.filter(point => {
      for (const [key, value] of Object.entries(filters)) {
        if (point.tags[key] !== value) {
          return false;
        }
      }
      return true;
    });
  }

  private aggregate(data: DataPoint[], query: AnalyticsQuery): any[] {
    // Group data
    const groups = this.groupData(data, query);
    
    // Apply aggregation to each group
    const results: any[] = [];
    
    groups.forEach((groupData, groupKey) => {
      const value = this.applyAggregation(
        groupData.map(d => d.value),
        query.aggregation
      );
      
      const dimensions = query.groupBy ? 
        this.parseDimensions(groupKey, query.groupBy) : 
        undefined;
      
      results.push({
        timestamp: query.granularity ? 
          this.getTimeBucket(groupData[0].timestamp, query.granularity) : 
          undefined,
        dimensions,
        value,
      });
    });
    
    // Apply limit
    if (query.limit) {
      return results.slice(0, query.limit);
    }
    
    return results;
  }

  private groupData(
    data: DataPoint[],
    query: AnalyticsQuery
  ): Map<string, DataPoint[]> {
    const groups = new Map<string, DataPoint[]>();
    
    data.forEach(point => {
      const keys: string[] = [];
      
      // Add time bucket if granularity specified
      if (query.granularity) {
        const bucket = this.getTimeBucket(point.timestamp, query.granularity);
        keys.push(bucket.toISOString());
      }
      
      // Add groupBy dimensions
      if (query.groupBy) {
        query.groupBy.forEach(dimension => {
          keys.push(point.tags[dimension] || 'null');
        });
      }
      
      const key = keys.join('|') || 'all';
      
      if (!groups.has(key)) {
        groups.set(key, []);
      }
      
      groups.get(key)!.push(point);
    });
    
    return groups;
  }

  private getTimeBucket(
    timestamp: Date,
    granularity: 'minute' | 'hour' | 'day' | 'week' | 'month'
  ): Date {
    const date = new Date(timestamp);
    
    switch (granularity) {
      case 'minute':
        date.setSeconds(0, 0);
        break;
      case 'hour':
        date.setMinutes(0, 0, 0);
        break;
      case 'day':
        date.setHours(0, 0, 0, 0);
        break;
      case 'week':
        const day = date.getDay();
        date.setDate(date.getDate() - day);
        date.setHours(0, 0, 0, 0);
        break;
      case 'month':
        date.setDate(1);
        date.setHours(0, 0, 0, 0);
        break;
    }
    
    return date;
  }

  private parseDimensions(key: string, dimensions: string[]): Record<string, string> {
    const parts = key.split('|');
    const result: Record<string, string> = {};
    
    // Skip time bucket if present
    const startIndex = parts.length > dimensions.length ? 1 : 0;
    
    dimensions.forEach((dimension, index) => {
      result[dimension] = parts[startIndex + index];
    });
    
    return result;
  }

  private applyAggregation(values: number[], type: AggregationType): number {
    if (values.length === 0) return 0;
    
    switch (type) {
      case AggregationType.SUM:
        return values.reduce((sum, val) => sum + val, 0);
      
      case AggregationType.AVERAGE:
        return values.reduce((sum, val) => sum + val, 0) / values.length;
      
      case AggregationType.MEDIAN:
        const sorted = [...values].sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
      
      case AggregationType.MIN:
        return Math.min(...values);
      
      case AggregationType.MAX:
        return Math.max(...values);
      
      case AggregationType.COUNT:
        return values.length;
      
      case AggregationType.DISTINCT:
        return new Set(values).size;
      
      case AggregationType.PERCENTILE:
        // Default to 95th percentile
        const p = 0.95;
        const sortedP = [...values].sort((a, b) => a - b);
        const index = Math.ceil(sortedP.length * p) - 1;
        return sortedP[index];
      
      case AggregationType.STDDEV:
        const avg = values.reduce((sum, val) => sum + val, 0) / values.length;
        const squaredDiffs = values.map(val => Math.pow(val - avg, 2));
        const variance = squaredDiffs.reduce((sum, val) => sum + val, 0) / values.length;
        return Math.sqrt(variance);
      
      default:
        return 0;
    }
  }
}

// ==========================================
// Machine Learning Analytics
// ==========================================

export class MLAnalytics {
  /**
   * Detect anomalies using statistical methods
   */
  detectAnomalies(
    data: number[],
    method: 'zscore' | 'iqr' | 'isolation' = 'zscore',
    threshold: number = 3
  ): number[] {
    const anomalies: number[] = [];
    
    switch (method) {
      case 'zscore':
        const mean = data.reduce((sum, val) => sum + val, 0) / data.length;
        const stdDev = Math.sqrt(
          data.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / data.length
        );
        
        data.forEach((value, index) => {
          const zScore = Math.abs((value - mean) / stdDev);
          if (zScore > threshold) {
            anomalies.push(index);
          }
        });
        break;
      
      case 'iqr':
        const sorted = [...data].sort((a, b) => a - b);
        const q1 = sorted[Math.floor(sorted.length * 0.25)];
        const q3 = sorted[Math.floor(sorted.length * 0.75)];
        const iqr = q3 - q1;
        const lowerBound = q1 - threshold * iqr;
        const upperBound = q3 + threshold * iqr;
        
        data.forEach((value, index) => {
          if (value < lowerBound || value > upperBound) {
            anomalies.push(index);
          }
        });
        break;
      
      case 'isolation':
        // Simplified isolation forest
        // In production, use a proper ML library
        const isolationScores = data.map((value, index) => {
          let score = 0;
          for (let i = 0; i < data.length; i++) {
            if (i !== index) {
              score += Math.abs(value - data[i]);
            }
          }
          return score / (data.length - 1);
        });
        
        const scoreThreshold = 
          isolationScores.reduce((sum, s) => sum + s, 0) / isolationScores.length * threshold;
        
        isolationScores.forEach((score, index) => {
          if (score > scoreThreshold) {
            anomalies.push(index);
          }
        });
        break;
    }
    
    return anomalies;
  }

  /**
   * Forecast future values using simple methods
   */
  forecast(
    data: Array<{ timestamp: Date; value: number }>,
    periods: number,
    method: 'linear' | 'exponential' | 'moving_average' = 'linear'
  ): Array<{ timestamp: Date; value: number; confidence: number }> {
    const forecasts: Array<{ timestamp: Date; value: number; confidence: number }> = [];
    
    if (data.length < 2) return forecasts;
    
    // Calculate time interval
    const intervals = [];
    for (let i = 1; i < data.length; i++) {
      intervals.push(data[i].timestamp.getTime() - data[i - 1].timestamp.getTime());
    }
    const avgInterval = intervals.reduce((sum, int) => sum + int, 0) / intervals.length;
    
    switch (method) {
      case 'linear':
        // Simple linear regression
        const n = data.length;
        const x = data.map((_, i) => i);
        const y = data.map(d => d.value);
        
        const sumX = x.reduce((sum, val) => sum + val, 0);
        const sumY = y.reduce((sum, val) => sum + val, 0);
        const sumXY = x.reduce((sum, val, i) => sum + val * y[i], 0);
        const sumX2 = x.reduce((sum, val) => sum + val * val, 0);
        
        const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
        const intercept = (sumY - slope * sumX) / n;
        
        for (let i = 0; i < periods; i++) {
          const nextX = n + i;
          const nextValue = slope * nextX + intercept;
          const lastTimestamp = data[data.length - 1].timestamp;
          
          forecasts.push({
            timestamp: new Date(lastTimestamp.getTime() + (i + 1) * avgInterval),
            value: Math.max(0, nextValue),
            confidence: Math.max(0, 1 - (i * 0.1)), // Confidence decreases with distance
          });
        }
        break;
      
      case 'exponential':
        // Exponential smoothing
        const alpha = 0.3; // Smoothing factor
        let level = data[data.length - 1].value;
        let trend = (data[data.length - 1].value - data[0].value) / (data.length - 1);
        
        for (let i = 0; i < periods; i++) {
          const nextValue = level + trend * (i + 1);
          const lastTimestamp = data[data.length - 1].timestamp;
          
          forecasts.push({
            timestamp: new Date(lastTimestamp.getTime() + (i + 1) * avgInterval),
            value: Math.max(0, nextValue),
            confidence: Math.max(0, 1 - (i * 0.15)),
          });
          
          // Update level and trend
          level = alpha * nextValue + (1 - alpha) * (level + trend);
          trend = alpha * (level - data[data.length - 1].value) + (1 - alpha) * trend;
        }
        break;
      
      case 'moving_average':
        // Simple moving average
        const windowSize = Math.min(5, data.length);
        const recentValues = data.slice(-windowSize).map(d => d.value);
        const avgValue = recentValues.reduce((sum, val) => sum + val, 0) / windowSize;
        
        for (let i = 0; i < periods; i++) {
          const lastTimestamp = data[data.length - 1].timestamp;
          
          forecasts.push({
            timestamp: new Date(lastTimestamp.getTime() + (i + 1) * avgInterval),
            value: Math.max(0, avgValue),
            confidence: Math.max(0, 0.8 - (i * 0.1)),
          });
        }
        break;
    }
    
    return forecasts;
  }

  /**
   * Cluster data points
   */
  cluster(
    data: Array<Record<string, number>>,
    k: number,
    maxIterations: number = 100
  ): Array<{ centroid: Record<string, number>; points: number[] }> {
    if (data.length === 0 || k <= 0) return [];
    
    const dimensions = Object.keys(data[0]);
    
    // Initialize centroids randomly
    const centroids: Array<Record<string, number>> = [];
    for (let i = 0; i < k; i++) {
      const randomIndex = Math.floor(Math.random() * data.length);
      centroids.push({ ...data[randomIndex] });
    }
    
    let iterations = 0;
    let changed = true;
    
    const assignments: number[] = new Array(data.length);
    
    while (changed && iterations < maxIterations) {
      changed = false;
      
      // Assign points to nearest centroid
      for (let i = 0; i < data.length; i++) {
        let minDistance = Infinity;
        let nearestCentroid = 0;
        
        for (let j = 0; j < k; j++) {
          const distance = this.euclideanDistance(data[i], centroids[j], dimensions);
          if (distance < minDistance) {
            minDistance = distance;
            nearestCentroid = j;
          }
        }
        
        if (assignments[i] !== nearestCentroid) {
          assignments[i] = nearestCentroid;
          changed = true;
        }
      }
      
      // Update centroids
      for (let i = 0; i < k; i++) {
        const clusterPoints = data.filter((_, index) => assignments[index] === i);
        
        if (clusterPoints.length > 0) {
          const newCentroid: Record<string, number> = {};
          
          dimensions.forEach(dim => {
            newCentroid[dim] = 
              clusterPoints.reduce((sum, point) => sum + point[dim], 0) / clusterPoints.length;
          });
          
          centroids[i] = newCentroid;
        }
      }
      
      iterations++;
    }
    
    // Build result
    const clusters: Array<{ centroid: Record<string, number>; points: number[] }> = [];
    
    for (let i = 0; i < k; i++) {
      clusters.push({
        centroid: centroids[i],
        points: assignments
          .map((assignment, index) => assignment === i ? index : -1)
          .filter(index => index !== -1),
      });
    }
    
    return clusters;
  }

  private euclideanDistance(
    point1: Record<string, number>,
    point2: Record<string, number>,
    dimensions: string[]
  ): number {
    let sum = 0;
    
    dimensions.forEach(dim => {
      sum += Math.pow(point1[dim] - point2[dim], 2);
    });
    
    return Math.sqrt(sum);
  }
}

// ==========================================
// Real-time Dashboard
// ==========================================

export class RealtimeDashboard extends EventEmitter {
  private metrics: Map<string, any> = new Map();
  private subscriptions: Map<string, Set<string>> = new Map();
  private updateInterval: number = 1000; // 1 second
  private updateTimer?: NodeJS.Timeout;

  constructor(private analyticsEngine: AnalyticsEngine) {
    super();
    this.startUpdateTimer();
  }

  /**
   * Subscribe to metrics
   */
  subscribe(clientId: string, metrics: string[]): void {
    metrics.forEach(metric => {
      if (!this.subscriptions.has(metric)) {
        this.subscriptions.set(metric, new Set());
      }
      this.subscriptions.get(metric)!.add(clientId);
    });
  }

  /**
   * Unsubscribe from metrics
   */
  unsubscribe(clientId: string, metrics?: string[]): void {
    if (metrics) {
      metrics.forEach(metric => {
        const subscribers = this.subscriptions.get(metric);
        if (subscribers) {
          subscribers.delete(clientId);
        }
      });
    } else {
      // Unsubscribe from all
      this.subscriptions.forEach(subscribers => {
        subscribers.delete(clientId);
      });
    }
  }

  /**
   * Update dashboard metrics
   */
  private async updateMetrics(): Promise<void> {
    const updates: Map<string, any> = new Map();
    
    // Update each subscribed metric
    for (const [metric, subscribers] of this.subscriptions.entries()) {
      if (subscribers.size > 0) {
        try {
          // Query recent data
          const result = await this.analyticsEngine.query({
            metric,
            aggregation: AggregationType.AVERAGE,
            timeRange: {
              start: new Date(Date.now() - 60000), // Last minute
              end: new Date(),
            },
          });
          
          updates.set(metric, result.data);
        } catch (error) {
          console.error(`Failed to update metric ${metric}:`, error);
        }
      }
    }
    
    // Emit updates to subscribers
    updates.forEach((data, metric) => {
      const subscribers = this.subscriptions.get(metric);
      if (subscribers) {
        subscribers.forEach(clientId => {
          this.emit('update', {
            clientId,
            metric,
            data,
            timestamp: new Date(),
          });
        });
      }
    });
  }

  private startUpdateTimer(): void {
    this.updateTimer = setInterval(() => {
      this.updateMetrics();
    }, this.updateInterval);
  }

  destroy(): void {
    if (this.updateTimer) {
      clearInterval(this.updateTimer);
    }
  }
}

// ==========================================
// Analytics Pipeline Orchestrator
// ==========================================

export class AnalyticsPipeline {
  private analyticsEngine: AnalyticsEngine;
  private mlAnalytics: MLAnalytics;
  private dashboard: RealtimeDashboard;
  private collectors: Map<string, MetricsCollector> = new Map();

  constructor() {
    this.analyticsEngine = new AnalyticsEngine();
    this.mlAnalytics = new MLAnalytics();
    this.dashboard = new RealtimeDashboard(this.analyticsEngine);
  }

  /**
   * Initialize pipeline
   */
  async initialize(): Promise<void> {
    // Set up default collectors
    this.setupDefaultCollectors();
    
    // Set up stream processors
    this.setupStreamProcessors();
    
    // Set up ML pipelines
    this.setupMLPipelines();
  }

  private setupDefaultCollectors(): void {
    // Trip metrics collector
    const tripCollector = new MetricsCollector();
    this.collectors.set('trips', tripCollector);
    this.analyticsEngine.registerCollector('trips', tripCollector);
    
    // Expense metrics collector
    const expenseCollector = new MetricsCollector();
    this.collectors.set('expenses', expenseCollector);
    this.analyticsEngine.registerCollector('expenses', expenseCollector);
    
    // User activity collector
    const activityCollector = new MetricsCollector();
    this.collectors.set('activity', activityCollector);
    this.analyticsEngine.registerCollector('activity', activityCollector);
    
    // Performance metrics collector
    const performanceCollector = new MetricsCollector();
    this.collectors.set('performance', performanceCollector);
    this.analyticsEngine.registerCollector('performance', performanceCollector);
  }

  private setupStreamProcessors(): void {
    // Trip activity processor
    this.analyticsEngine.registerProcessor({
      name: 'trip-activity',
      input: 'raw-events',
      output: 'trip-metrics',
      transform: (event) => {
        if (event.type.startsWith('TRIP_')) {
          return {
            metric: 'trip.activity',
            value: 1,
            tags: {
              action: event.type,
              tripId: event.tripId,
              userId: event.userId,
            },
          };
        }
        return null;
      },
      window: {
        type: WindowType.TUMBLING,
        size: 60000, // 1 minute
      },
    });
    
    // Expense aggregator
    this.analyticsEngine.registerProcessor({
      name: 'expense-aggregator',
      input: 'expense-events',
      output: 'expense-metrics',
      transform: (event) => {
        if (event.type === 'EXPENSE_CREATED') {
          return {
            metric: 'expense.total',
            value: event.amount,
            tags: {
              category: event.category,
              tripId: event.tripId,
              currency: event.currency,
            },
          };
        }
        return null;
      },
      window: {
        type: WindowType.SLIDING,
        size: 3600000, // 1 hour
        slide: 60000, // 1 minute
      },
    });
  }

  private setupMLPipelines(): void {
    // Anomaly detection for expenses
    this.analyticsEngine.on('metrics', async (metric: string, data: DataPoint[]) => {
      if (metric === 'expense.total') {
        const values = data.map(d => d.value);
        const anomalies = this.mlAnalytics.detectAnomalies(values);
        
        if (anomalies.length > 0) {
          this.dashboard.emit('anomaly', {
            metric,
            anomalies: anomalies.map(index => data[index]),
            timestamp: new Date(),
          });
        }
      }
    });
    
    // Forecasting for trip bookings
    setInterval(async () => {
      const result = await this.analyticsEngine.query({
        metric: 'trip.created',
        aggregation: AggregationType.COUNT,
        timeRange: {
          start: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), // Last 30 days
          end: new Date(),
        },
        granularity: 'day',
      });
      
      if (result.data.length > 7) {
        const timeseries = result.data.map(d => ({
          timestamp: d.timestamp!,
          value: d.value,
        }));
        
        const forecast = this.mlAnalytics.forecast(timeseries, 7); // 7 days ahead
        
        this.dashboard.emit('forecast', {
          metric: 'trip.created',
          forecast,
          timestamp: new Date(),
        });
      }
    }, 3600000); // Every hour
  }

  /**
   * Record an event
   */
  recordEvent(event: any): void {
    // Route to appropriate collector
    if (event.type.startsWith('TRIP_')) {
      this.collectors.get('trips')?.record('trip.event', 1, {
        type: event.type,
        tripId: event.tripId,
      });
    } else if (event.type.startsWith('EXPENSE_')) {
      this.collectors.get('expenses')?.record('expense.event', event.amount || 1, {
        type: event.type,
        category: event.category,
      });
    } else if (event.type.startsWith('USER_')) {
      this.collectors.get('activity')?.record('user.activity', 1, {
        type: event.type,
        userId: event.userId,
      });
    }
  }

  /**
   * Get analytics engine
   */
  getAnalyticsEngine(): AnalyticsEngine {
    return this.analyticsEngine;
  }

  /**
   * Get ML analytics
   */
  getMLAnalytics(): MLAnalytics {
    return this.mlAnalytics;
  }

  /**
   * Get dashboard
   */
  getDashboard(): RealtimeDashboard {
    return this.dashboard;
  }

  /**
   * Destroy pipeline
   */
  destroy(): void {
    this.collectors.forEach(collector => collector.destroy());
    this.dashboard.destroy();
  }
}

export default AnalyticsPipeline;