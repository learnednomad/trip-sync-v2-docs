/**
 * Offline-First Data Architecture for Trip Sync v2
 * Progressive Web App capabilities with offline support
 */

import { z } from 'zod'

/**
 * Offline Data Manager
 * Handles local storage, sync, and conflict resolution
 */
export class OfflineDataManager {
  private localStorage: LocalStorageAdapter
  private indexedDB: IndexedDBAdapter
  private syncManager: SyncManager
  private conflictResolver: OfflineConflictResolver
  private networkMonitor: NetworkMonitor
  
  constructor(config: OfflineConfig) {
    this.localStorage = new LocalStorageAdapter(config.localStorage)
    this.indexedDB = new IndexedDBAdapter(config.indexedDB)
    this.syncManager = new SyncManager(config.sync)
    this.conflictResolver = new OfflineConflictResolver()
    this.networkMonitor = new NetworkMonitor()
    
    this.initialize()
  }
  
  private async initialize(): Promise<void> {
    // Setup network monitoring
    this.networkMonitor.on('online', () => this.handleOnline())
    this.networkMonitor.on('offline', () => this.handleOffline())
    
    // Initialize local databases
    await this.indexedDB.initialize()
    
    // Load pending operations
    await this.syncManager.loadPendingOperations()
    
    // Start background sync
    this.startBackgroundSync()
  }
  
  /**
   * Service Worker Integration
   */
  async registerServiceWorker(): Promise<void> {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.register('/sw.js')
      
      // Handle updates
      registration.addEventListener('updatefound', () => {
        const newWorker = registration.installing
        newWorker?.addEventListener('statechange', () => {
          if (newWorker.state === 'activated') {
            this.handleServiceWorkerUpdate()
          }
        })
      })
      
      // Setup sync
      if ('sync' in registration) {
        await registration.sync.register('trip-sync-background')
      }
      
      // Setup push notifications
      if ('pushManager' in registration) {
        await this.setupPushNotifications(registration)
      }
    }
  }
  
  /**
   * Local-First CRUD Operations
   */
  async create<T>(entity: string, data: T): Promise<T> {
    const id = this.generateLocalId()
    const timestamp = Date.now()
    
    const record: LocalRecord<T> = {
      id,
      entity,
      data,
      localVersion: 1,
      serverVersion: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
      syncStatus: 'pending',
      operations: [{
        type: 'create',
        timestamp,
        data
      }]
    }
    
    // Save locally first
    await this.indexedDB.save(entity, record)
    
    // Queue for sync
    await this.syncManager.queueOperation({
      id: this.generateOperationId(),
      entity,
      entityId: id,
      type: 'create',
      data,
      timestamp,
      retries: 0
    })
    
    // Attempt immediate sync if online
    if (this.networkMonitor.isOnline()) {
      this.syncManager.syncEntity(entity, id).catch(console.error)
    }
    
    return { ...data, id } as T
  }
  
  async read<T>(entity: string, id: string): Promise<T | null> {
    // Try local first
    const local = await this.indexedDB.get<T>(entity, id)
    
    if (local) {
      // Check if we need to fetch updates
      if (this.shouldFetchUpdates(local)) {
        this.fetchAndMerge(entity, id).catch(console.error)
      }
      return local.data
    }
    
    // If not found locally and online, try server
    if (this.networkMonitor.isOnline()) {
      try {
        const remote = await this.fetchFromServer<T>(entity, id)
        if (remote) {
          await this.cacheRemoteData(entity, remote)
          return remote
        }
      } catch (error) {
        console.error('Failed to fetch from server:', error)
      }
    }
    
    return null
  }
  
  async update<T>(entity: string, id: string, updates: Partial<T>): Promise<T> {
    const existing = await this.indexedDB.get<T>(entity, id)
    if (!existing) throw new Error('Entity not found')
    
    const timestamp = Date.now()
    const updated = {
      ...existing.data,
      ...updates
    }
    
    // Update local record
    existing.data = updated
    existing.localVersion++
    existing.updatedAt = timestamp
    existing.syncStatus = 'pending'
    existing.operations.push({
      type: 'update',
      timestamp,
      data: updates
    })
    
    await this.indexedDB.save(entity, existing)
    
    // Queue for sync
    await this.syncManager.queueOperation({
      id: this.generateOperationId(),
      entity,
      entityId: id,
      type: 'update',
      data: updates,
      timestamp,
      retries: 0
    })
    
    // Attempt sync if online
    if (this.networkMonitor.isOnline()) {
      this.syncManager.syncEntity(entity, id).catch(console.error)
    }
    
    return updated
  }
  
  async delete(entity: string, id: string): Promise<void> {
    const timestamp = Date.now()
    
    // Mark as deleted (soft delete for sync)
    const existing = await this.indexedDB.get(entity, id)
    if (existing) {
      existing.syncStatus = 'pending'
      existing.deletedAt = timestamp
      existing.operations.push({
        type: 'delete',
        timestamp
      })
      
      await this.indexedDB.save(entity, existing)
    }
    
    // Queue for sync
    await this.syncManager.queueOperation({
      id: this.generateOperationId(),
      entity,
      entityId: id,
      type: 'delete',
      timestamp,
      retries: 0
    })
    
    // Attempt sync if online
    if (this.networkMonitor.isOnline()) {
      this.syncManager.syncEntity(entity, id).catch(console.error)
    }
  }
  
  /**
   * Query with Offline Support
   */
  async query<T>(entity: string, filter: QueryFilter): Promise<T[]> {
    // Get local results
    const localResults = await this.indexedDB.query<T>(entity, filter)
    
    // If online, fetch updates in background
    if (this.networkMonitor.isOnline()) {
      this.syncQuery(entity, filter).catch(console.error)
    }
    
    return localResults.map(r => r.data)
  }
  
  /**
   * Sync Management
   */
  private async startBackgroundSync(): Promise<void> {
    // Periodic sync
    setInterval(async () => {
      if (this.networkMonitor.isOnline()) {
        await this.syncManager.syncAll()
      }
    }, 30000) // Every 30 seconds
    
    // Sync on reconnect
    this.networkMonitor.on('online', async () => {
      await this.syncManager.syncAll()
    })
  }
  
  private async handleOnline(): Promise<void> {
    console.log('📶 Back online, starting sync...')
    
    // Process pending operations
    const pending = await this.syncManager.getPendingOperations()
    console.log(`Found ${pending.length} pending operations`)
    
    // Sync in batches
    await this.syncManager.processPendingOperations(pending)
    
    // Fetch latest data
    await this.fetchLatestData()
    
    // Notify UI
    this.emit('sync:complete')
  }
  
  private async handleOffline(): Promise<void> {
    console.log('📵 Gone offline, switching to local mode')
    
    // Notify UI
    this.emit('offline')
    
    // Ensure all data is cached
    await this.ensureCriticalDataCached()
  }
  
  /**
   * Conflict Resolution
   */
  private async resolveConflict<T>(
    local: LocalRecord<T>,
    remote: T
  ): Promise<T> {
    const strategy = this.getConflictStrategy(local.entity)
    
    switch (strategy) {
      case 'local-wins':
        return local.data
        
      case 'remote-wins':
        return remote
        
      case 'merge':
        return this.mergeData(local.data, remote)
        
      case 'manual':
        await this.queueForManualResolution(local, remote)
        return local.data // Use local until resolved
        
      default:
        return remote
    }
  }
  
  private mergeData<T>(local: T, remote: T): T {
    // Deep merge with conflict markers
    const merged = {} as T
    
    for (const key in local) {
      if (local[key] !== remote[key]) {
        // Mark conflict
        merged[`${key}_local`] = local[key]
        merged[`${key}_remote`] = remote[key]
        merged[key] = local[key] // Default to local
      } else {
        merged[key] = local[key]
      }
    }
    
    return merged
  }
  
  /**
   * Cache Management
   */
  async preloadCriticalData(): Promise<void> {
    const criticalEntities = ['trips', 'users', 'expenses']
    
    for (const entity of criticalEntities) {
      await this.cacheEntity(entity)
    }
  }
  
  async clearCache(entity?: string): Promise<void> {
    if (entity) {
      await this.indexedDB.clear(entity)
    } else {
      await this.indexedDB.clearAll()
    }
  }
  
  async getCacheSize(): Promise<CacheStats> {
    const estimate = await navigator.storage.estimate()
    const localSize = await this.indexedDB.getSize()
    
    return {
      used: estimate.usage || 0,
      quota: estimate.quota || 0,
      localRecords: localSize.records,
      entities: localSize.entities,
      pendingOperations: await this.syncManager.getPendingCount()
    }
  }
  
  /**
   * Data Compression
   */
  private compressData(data: any): ArrayBuffer {
    // Use CompressionStream API if available
    if ('CompressionStream' in window) {
      const stream = new CompressionStream('gzip')
      // Implementation
    }
    
    // Fallback to pako or other library
    return new ArrayBuffer(0)
  }
  
  private decompressData(compressed: ArrayBuffer): any {
    // Use DecompressionStream API if available
    if ('DecompressionStream' in window) {
      const stream = new DecompressionStream('gzip')
      // Implementation
    }
    
    // Fallback
    return {}
  }
  
  // Helper methods
  private generateLocalId(): string {
    return `local_${Date.now()}_${Math.random().toString(36).substring(7)}`
  }
  
  private generateOperationId(): string {
    return `op_${Date.now()}_${Math.random().toString(36).substring(7)}`
  }
  
  private shouldFetchUpdates(record: LocalRecord<any>): boolean {
    // Fetch if older than 5 minutes and online
    const fiveMinutes = 5 * 60 * 1000
    return (
      this.networkMonitor.isOnline() &&
      Date.now() - record.updatedAt > fiveMinutes
    )
  }
  
  private async fetchAndMerge<T>(entity: string, id: string): Promise<void> {
    try {
      const remote = await this.fetchFromServer<T>(entity, id)
      if (remote) {
        const local = await this.indexedDB.get<T>(entity, id)
        if (local && local.localVersion > local.serverVersion) {
          // Has local changes, need to merge
          const merged = await this.resolveConflict(local, remote)
          local.data = merged
          local.serverVersion = (remote as any).version || local.serverVersion + 1
          await this.indexedDB.save(entity, local)
        } else {
          // No local changes, update with remote
          await this.cacheRemoteData(entity, remote)
        }
      }
    } catch (error) {
      console.error('Failed to fetch and merge:', error)
    }
  }
  
  private async fetchFromServer<T>(entity: string, id: string): Promise<T | null> {
    // API call implementation
    return null
  }
  
  private async cacheRemoteData<T>(entity: string, data: T): Promise<void> {
    const record: LocalRecord<T> = {
      id: (data as any).id,
      entity,
      data,
      localVersion: 0,
      serverVersion: (data as any).version || 1,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      syncStatus: 'synced',
      operations: []
    }
    
    await this.indexedDB.save(entity, record)
  }
  
  private getConflictStrategy(entity: string): ConflictStrategy {
    // Entity-specific strategies
    const strategies: Record<string, ConflictStrategy> = {
      trips: 'merge',
      expenses: 'remote-wins',
      messages: 'local-wins',
      users: 'remote-wins'
    }
    
    return strategies[entity] || 'remote-wins'
  }
  
  private async queueForManualResolution<T>(
    local: LocalRecord<T>,
    remote: T
  ): Promise<void> {
    // Store conflict for user resolution
    await this.indexedDB.save('conflicts', {
      id: this.generateOperationId(),
      entity: local.entity,
      entityId: local.id,
      local: local.data,
      remote,
      timestamp: Date.now()
    })
  }
  
  private async ensureCriticalDataCached(): Promise<void> {
    // Cache critical data when going offline
    const criticalQueries = [
      { entity: 'trips', filter: { active: true } },
      { entity: 'expenses', filter: { synced: false } },
      { entity: 'users', filter: { related: true } }
    ]
    
    for (const query of criticalQueries) {
      await this.cacheQuery(query.entity, query.filter)
    }
  }
  
  private async cacheEntity(entity: string): Promise<void> {
    // Cache entire entity
    try {
      const data = await this.fetchAllFromServer(entity)
      for (const item of data) {
        await this.cacheRemoteData(entity, item)
      }
    } catch (error) {
      console.error(`Failed to cache entity ${entity}:`, error)
    }
  }
  
  private async cacheQuery(entity: string, filter: any): Promise<void> {
    // Cache query results
    try {
      const data = await this.fetchQueryFromServer(entity, filter)
      for (const item of data) {
        await this.cacheRemoteData(entity, item)
      }
    } catch (error) {
      console.error(`Failed to cache query:`, error)
    }
  }
  
  private async syncQuery(entity: string, filter: QueryFilter): Promise<void> {
    // Sync query results in background
    try {
      const remote = await this.fetchQueryFromServer(entity, filter)
      for (const item of remote) {
        await this.cacheRemoteData(entity, item)
      }
    } catch (error) {
      console.error('Failed to sync query:', error)
    }
  }
  
  private async fetchAllFromServer(entity: string): Promise<any[]> {
    // API call implementation
    return []
  }
  
  private async fetchQueryFromServer(entity: string, filter: any): Promise<any[]> {
    // API call implementation
    return []
  }
  
  private async fetchLatestData(): Promise<void> {
    // Fetch latest data for active entities
    const activeEntities = await this.getActiveEntities()
    
    for (const entity of activeEntities) {
      await this.syncEntity(entity)
    }
  }
  
  private async getActiveEntities(): Promise<string[]> {
    // Get list of entities with recent activity
    return ['trips', 'expenses', 'messages']
  }
  
  private async syncEntity(entity: string): Promise<void> {
    // Sync entire entity
    const lastSync = await this.getLastSyncTime(entity)
    const updates = await this.fetchUpdatesSince(entity, lastSync)
    
    for (const update of updates) {
      await this.cacheRemoteData(entity, update)
    }
    
    await this.setLastSyncTime(entity, Date.now())
  }
  
  private async getLastSyncTime(entity: string): Promise<number> {
    const meta = await this.localStorage.get(`sync_${entity}`)
    return meta?.lastSync || 0
  }
  
  private async setLastSyncTime(entity: string, time: number): Promise<void> {
    await this.localStorage.set(`sync_${entity}`, { lastSync: time })
  }
  
  private async fetchUpdatesSince(entity: string, since: number): Promise<any[]> {
    // API call implementation
    return []
  }
  
  private handleServiceWorkerUpdate(): void {
    // Handle service worker updates
    console.log('Service worker updated')
    this.emit('sw:updated')
  }
  
  private async setupPushNotifications(registration: ServiceWorkerRegistration): Promise<void> {
    // Setup push notifications
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: this.urlBase64ToUint8Array(process.env.VAPID_PUBLIC_KEY!)
    })
    
    // Send subscription to server
    await this.sendSubscriptionToServer(subscription)
  }
  
  private urlBase64ToUint8Array(base64String: string): Uint8Array {
    const padding = '='.repeat((4 - base64String.length % 4) % 4)
    const base64 = (base64String + padding)
      .replace(/\-/g, '+')
      .replace(/_/g, '/')
    
    const rawData = window.atob(base64)
    const outputArray = new Uint8Array(rawData.length)
    
    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i)
    }
    return outputArray
  }
  
  private async sendSubscriptionToServer(subscription: PushSubscription): Promise<void> {
    // Send to server
  }
  
  private emit(event: string, data?: any): void {
    // Event emitter implementation
    window.dispatchEvent(new CustomEvent(event, { detail: data }))
  }
}

/**
 * IndexedDB Adapter
 */
export class IndexedDBAdapter {
  private db: IDBDatabase | null = null
  private dbName: string
  private version: number
  
  constructor(config: IndexedDBConfig) {
    this.dbName = config.name
    this.version = config.version
  }
  
  async initialize(): Promise<void> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.dbName, this.version)
      
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        this.db = request.result
        resolve()
      }
      
      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result
        
        // Create object stores
        const stores = ['trips', 'users', 'expenses', 'messages', 'conflicts']
        
        for (const store of stores) {
          if (!db.objectStoreNames.contains(store)) {
            const objectStore = db.createObjectStore(store, { keyPath: 'id' })
            
            // Create indexes
            objectStore.createIndex('syncStatus', 'syncStatus', { unique: false })
            objectStore.createIndex('updatedAt', 'updatedAt', { unique: false })
            objectStore.createIndex('entity', 'entity', { unique: false })
          }
        }
      }
    })
  }
  
  async save<T>(entity: string, record: LocalRecord<T>): Promise<void> {
    if (!this.db) throw new Error('Database not initialized')
    
    const transaction = this.db.transaction([entity], 'readwrite')
    const store = transaction.objectStore(entity)
    
    return new Promise((resolve, reject) => {
      const request = store.put(record)
      request.onsuccess = () => resolve()
      request.onerror = () => reject(request.error)
    })
  }
  
  async get<T>(entity: string, id: string): Promise<LocalRecord<T> | null> {
    if (!this.db) throw new Error('Database not initialized')
    
    const transaction = this.db.transaction([entity], 'readonly')
    const store = transaction.objectStore(entity)
    
    return new Promise((resolve, reject) => {
      const request = store.get(id)
      request.onsuccess = () => resolve(request.result || null)
      request.onerror = () => reject(request.error)
    })
  }
  
  async query<T>(entity: string, filter: QueryFilter): Promise<LocalRecord<T>[]> {
    if (!this.db) throw new Error('Database not initialized')
    
    const transaction = this.db.transaction([entity], 'readonly')
    const store = transaction.objectStore(entity)
    const results: LocalRecord<T>[] = []
    
    return new Promise((resolve, reject) => {
      const request = store.openCursor()
      
      request.onsuccess = (event) => {
        const cursor = (event.target as IDBRequest).result
        
        if (cursor) {
          const record = cursor.value
          
          // Apply filter
          if (this.matchesFilter(record, filter)) {
            results.push(record)
          }
          
          cursor.continue()
        } else {
          resolve(results)
        }
      }
      
      request.onerror = () => reject(request.error)
    })
  }
  
  async clear(entity: string): Promise<void> {
    if (!this.db) throw new Error('Database not initialized')
    
    const transaction = this.db.transaction([entity], 'readwrite')
    const store = transaction.objectStore(entity)
    
    return new Promise((resolve, reject) => {
      const request = store.clear()
      request.onsuccess = () => resolve()
      request.onerror = () => reject(request.error)
    })
  }
  
  async clearAll(): Promise<void> {
    if (!this.db) throw new Error('Database not initialized')
    
    const stores = Array.from(this.db.objectStoreNames)
    
    for (const store of stores) {
      await this.clear(store)
    }
  }
  
  async getSize(): Promise<{ records: number; entities: number }> {
    if (!this.db) throw new Error('Database not initialized')
    
    let totalRecords = 0
    const entities = Array.from(this.db.objectStoreNames)
    
    for (const entity of entities) {
      const count = await this.count(entity)
      totalRecords += count
    }
    
    return {
      records: totalRecords,
      entities: entities.length
    }
  }
  
  private async count(entity: string): Promise<number> {
    if (!this.db) throw new Error('Database not initialized')
    
    const transaction = this.db.transaction([entity], 'readonly')
    const store = transaction.objectStore(entity)
    
    return new Promise((resolve, reject) => {
      const request = store.count()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  }
  
  private matchesFilter(record: any, filter: QueryFilter): boolean {
    for (const [key, value] of Object.entries(filter)) {
      if (record.data[key] !== value) {
        return false
      }
    }
    return true
  }
}

/**
 * Local Storage Adapter (for small data)
 */
export class LocalStorageAdapter {
  private prefix: string
  
  constructor(config: LocalStorageConfig) {
    this.prefix = config.prefix || 'trip_sync_'
  }
  
  async get(key: string): Promise<any> {
    const data = localStorage.getItem(this.prefix + key)
    return data ? JSON.parse(data) : null
  }
  
  async set(key: string, value: any): Promise<void> {
    localStorage.setItem(this.prefix + key, JSON.stringify(value))
  }
  
  async remove(key: string): Promise<void> {
    localStorage.removeItem(this.prefix + key)
  }
  
  async clear(): Promise<void> {
    const keys = Object.keys(localStorage)
    for (const key of keys) {
      if (key.startsWith(this.prefix)) {
        localStorage.removeItem(key)
      }
    }
  }
}

/**
 * Network Monitor
 */
export class NetworkMonitor extends EventTarget {
  private online: boolean = navigator.onLine
  
  constructor() {
    super()
    
    window.addEventListener('online', () => {
      this.online = true
      this.dispatchEvent(new Event('online'))
    })
    
    window.addEventListener('offline', () => {
      this.online = false
      this.dispatchEvent(new Event('offline'))
    })
    
    // Periodic connectivity check
    setInterval(() => this.checkConnectivity(), 30000)
  }
  
  isOnline(): boolean {
    return this.online
  }
  
  async checkConnectivity(): Promise<boolean> {
    try {
      const response = await fetch('/api/ping', {
        method: 'HEAD',
        cache: 'no-cache'
      })
      
      const isOnline = response.ok
      
      if (isOnline !== this.online) {
        this.online = isOnline
        this.dispatchEvent(new Event(isOnline ? 'online' : 'offline'))
      }
      
      return isOnline
    } catch {
      if (this.online) {
        this.online = false
        this.dispatchEvent(new Event('offline'))
      }
      return false
    }
  }
}

/**
 * Sync Manager
 */
export class SyncManager {
  private pendingOperations: Map<string, PendingOperation> = new Map()
  private syncInProgress: boolean = false
  
  constructor(private config: SyncConfig) {}
  
  async loadPendingOperations(): Promise<void> {
    // Load from IndexedDB
  }
  
  async queueOperation(operation: PendingOperation): Promise<void> {
    this.pendingOperations.set(operation.id, operation)
    // Persist to IndexedDB
  }
  
  async getPendingOperations(): Promise<PendingOperation[]> {
    return Array.from(this.pendingOperations.values())
  }
  
  async getPendingCount(): Promise<number> {
    return this.pendingOperations.size
  }
  
  async syncAll(): Promise<void> {
    if (this.syncInProgress) return
    
    this.syncInProgress = true
    
    try {
      const pending = await this.getPendingOperations()
      await this.processPendingOperations(pending)
    } finally {
      this.syncInProgress = false
    }
  }
  
  async syncEntity(entity: string, id: string): Promise<void> {
    // Sync specific entity
  }
  
  async processPendingOperations(operations: PendingOperation[]): Promise<void> {
    for (const operation of operations) {
      try {
        await this.processOperation(operation)
        this.pendingOperations.delete(operation.id)
      } catch (error) {
        operation.retries++
        if (operation.retries > 3) {
          // Move to failed operations
          console.error('Operation failed after 3 retries:', operation)
          this.pendingOperations.delete(operation.id)
        }
      }
    }
  }
  
  private async processOperation(operation: PendingOperation): Promise<void> {
    // Send to server
    const response = await fetch(`/api/${operation.entity}/${operation.entityId}`, {
      method: operation.type === 'create' ? 'POST' : operation.type === 'update' ? 'PUT' : 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(operation.data)
    })
    
    if (!response.ok) {
      throw new Error(`Failed to sync: ${response.statusText}`)
    }
  }
}

/**
 * Offline Conflict Resolver
 */
export class OfflineConflictResolver {
  async resolve<T>(conflicts: Conflict<T>[]): Promise<T[]> {
    const resolved: T[] = []
    
    for (const conflict of conflicts) {
      const resolution = await this.resolveConflict(conflict)
      resolved.push(resolution)
    }
    
    return resolved
  }
  
  private async resolveConflict<T>(conflict: Conflict<T>): Promise<T> {
    // Conflict resolution logic
    return conflict.local // Default to local
  }
}

// Type Definitions
export interface OfflineConfig {
  localStorage: LocalStorageConfig
  indexedDB: IndexedDBConfig
  sync: SyncConfig
}

export interface LocalStorageConfig {
  prefix?: string
}

export interface IndexedDBConfig {
  name: string
  version: number
}

export interface SyncConfig {
  interval?: number
  batchSize?: number
}

export interface LocalRecord<T> {
  id: string
  entity: string
  data: T
  localVersion: number
  serverVersion: number
  createdAt: number
  updatedAt: number
  deletedAt?: number
  syncStatus: 'pending' | 'syncing' | 'synced' | 'error'
  operations: Operation[]
}

export interface Operation {
  type: 'create' | 'update' | 'delete'
  timestamp: number
  data?: any
}

export interface PendingOperation {
  id: string
  entity: string
  entityId: string
  type: 'create' | 'update' | 'delete'
  data?: any
  timestamp: number
  retries: number
}

export interface QueryFilter {
  [key: string]: any
}

export interface CacheStats {
  used: number
  quota: number
  localRecords: number
  entities: number
  pendingOperations: number
}

export interface Conflict<T> {
  local: T
  remote: T
  timestamp: number
}

export type ConflictStrategy = 'local-wins' | 'remote-wins' | 'merge' | 'manual'