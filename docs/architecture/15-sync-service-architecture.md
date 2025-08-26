# Sync Service Architecture

## Table of Contents
1. [Overview](#overview)
2. [Core Responsibilities](#core-responsibilities)
3. [Domain Model](#domain-model)
4. [Synchronization Engine](#synchronization-engine)
5. [Conflict Resolution](#conflict-resolution)
6. [Offline Support](#offline-support)
7. [Real-time Sync](#real-time-sync)
8. [Data Consistency](#data-consistency)
9. [Performance Optimization](#performance-optimization)
10. [Integration Points](#integration-points)
11. [Monitoring & Observability](#monitoring--observability)
12. [Testing Strategy](#testing-strategy)

## Overview

The Sync Service is a critical microservice responsible for maintaining data consistency across multiple devices, enabling offline-first functionality, and providing real-time synchronization capabilities for the Trip Sync v2 platform.

### Key Features
- Multi-device synchronization
- Offline-first architecture
- Conflict-free replicated data types (CRDTs)
- Real-time collaborative editing
- Incremental sync with delta compression
- Version vector clocks for causality tracking
- Automatic conflict resolution
- Cross-platform support

### Technology Stack
- **Runtime**: Node.js 20 LTS with TypeScript
- **Framework**: NestJS with CQRS module
- **Database**: MongoDB for sync metadata, Redis for caching
- **Message Queue**: Apache Kafka for event streaming
- **Real-time**: WebSocket with Socket.io
- **Protocols**: gRPC for service-to-service communication
- **Storage**: S3-compatible object storage for binary data

## Core Responsibilities

### 1. Data Synchronization
```typescript
interface SyncService {
  // Sync operations
  sync(request: SyncRequest): Promise<SyncResponse>;
  push(changes: ChangeSet): Promise<PushResult>;
  pull(since: Timestamp): Promise<PullResult>;
  
  // Batch operations
  batchSync(requests: SyncRequest[]): Promise<BatchSyncResponse>;
  bulkPush(changeSets: ChangeSet[]): Promise<BulkPushResult>;
  
  // Selective sync
  syncCollection(collection: string, filter: SyncFilter): Promise<SyncResult>;
  syncDocument(documentId: string): Promise<DocumentSyncResult>;
}
```

### 2. Conflict Resolution
```typescript
interface ConflictResolver {
  // Resolution strategies
  resolve(conflict: Conflict): Promise<Resolution>;
  applyStrategy(strategy: ResolutionStrategy, conflicts: Conflict[]): Promise<Resolution[]>;
  
  // Custom resolution
  registerResolver(type: string, resolver: CustomResolver): void;
  getResolver(type: string): CustomResolver;
  
  // Manual resolution
  presentConflict(conflict: Conflict): Promise<UserResolution>;
  applyUserResolution(resolution: UserResolution): Promise<void>;
}
```

### 3. Offline Queue Management
```typescript
interface OfflineQueueManager {
  // Queue operations
  enqueue(operation: OfflineOperation): Promise<void>;
  dequeue(): Promise<OfflineOperation | null>;
  peek(): Promise<OfflineOperation | null>;
  
  // Batch processing
  flush(): Promise<FlushResult>;
  process(batchSize: number): Promise<ProcessResult>;
  
  // Queue management
  getQueueSize(): Promise<number>;
  clear(): Promise<void>;
  getPendingOperations(): Promise<OfflineOperation[]>;
}
```

## Domain Model

### Sync Entities

```typescript
// Sync Session
export class SyncSession extends AggregateRoot {
  private readonly sessionId: string;
  private readonly userId: string;
  private readonly deviceId: string;
  private state: SyncState;
  private lastSyncTimestamp: Date;
  private pendingChanges: ChangeSet[];
  
  constructor(props: SyncSessionProps) {
    super();
    this.sessionId = props.sessionId;
    this.userId = props.userId;
    this.deviceId = props.deviceId;
    this.state = SyncState.IDLE;
    this.lastSyncTimestamp = props.lastSyncTimestamp || new Date(0);
    this.pendingChanges = [];
  }
  
  startSync(): void {
    if (this.state !== SyncState.IDLE) {
      throw new InvalidStateError('Sync already in progress');
    }
    
    this.state = SyncState.SYNCING;
    this.addDomainEvent(new SyncStartedEvent({
      sessionId: this.sessionId,
      deviceId: this.deviceId,
      timestamp: new Date()
    }));
  }
  
  addChanges(changes: ChangeSet): void {
    this.pendingChanges.push(changes);
    this.addDomainEvent(new ChangesQueuedEvent({
      sessionId: this.sessionId,
      changeCount: changes.changes.length
    }));
  }
  
  completeSync(timestamp: Date): void {
    this.state = SyncState.IDLE;
    this.lastSyncTimestamp = timestamp;
    this.pendingChanges = [];
    
    this.addDomainEvent(new SyncCompletedEvent({
      sessionId: this.sessionId,
      timestamp,
      syncedChanges: this.pendingChanges.length
    }));
  }
}

// Change Set
export class ChangeSet {
  readonly id: string;
  readonly deviceId: string;
  readonly timestamp: Date;
  readonly vectorClock: VectorClock;
  readonly changes: Change[];
  readonly metadata: ChangeMetadata;
  
  constructor(props: ChangeSetProps) {
    this.id = props.id;
    this.deviceId = props.deviceId;
    this.timestamp = props.timestamp;
    this.vectorClock = props.vectorClock;
    this.changes = props.changes;
    this.metadata = props.metadata;
  }
  
  merge(other: ChangeSet): ChangeSet {
    const mergedClock = this.vectorClock.merge(other.vectorClock);
    const mergedChanges = this.mergeChanges(this.changes, other.changes);
    
    return new ChangeSet({
      id: uuid(),
      deviceId: this.deviceId,
      timestamp: new Date(),
      vectorClock: mergedClock,
      changes: mergedChanges,
      metadata: this.mergeMetadata(this.metadata, other.metadata)
    });
  }
  
  private mergeChanges(local: Change[], remote: Change[]): Change[] {
    // Implement CRDT-based merge logic
    const merged: Change[] = [];
    const processed = new Set<string>();
    
    // Process all changes in causal order
    const allChanges = [...local, ...remote].sort((a, b) => 
      this.vectorClock.compare(a.vectorClock, b.vectorClock)
    );
    
    for (const change of allChanges) {
      if (!processed.has(change.id)) {
        merged.push(change);
        processed.add(change.id);
      }
    }
    
    return merged;
  }
}

// Vector Clock for causality tracking
export class VectorClock {
  private readonly clocks: Map<string, number>;
  
  constructor(clocks?: Map<string, number>) {
    this.clocks = clocks || new Map();
  }
  
  increment(nodeId: string): VectorClock {
    const newClocks = new Map(this.clocks);
    newClocks.set(nodeId, (newClocks.get(nodeId) || 0) + 1);
    return new VectorClock(newClocks);
  }
  
  merge(other: VectorClock): VectorClock {
    const merged = new Map(this.clocks);
    
    for (const [nodeId, timestamp] of other.clocks) {
      const current = merged.get(nodeId) || 0;
      merged.set(nodeId, Math.max(current, timestamp));
    }
    
    return new VectorClock(merged);
  }
  
  compare(a: VectorClock, b: VectorClock): number {
    let aGreater = false;
    let bGreater = false;
    
    const allNodes = new Set([...a.clocks.keys(), ...b.clocks.keys()]);
    
    for (const nodeId of allNodes) {
      const aTime = a.clocks.get(nodeId) || 0;
      const bTime = b.clocks.get(nodeId) || 0;
      
      if (aTime > bTime) aGreater = true;
      if (bTime > aTime) bGreater = true;
    }
    
    if (aGreater && !bGreater) return 1;
    if (bGreater && !aGreater) return -1;
    return 0; // Concurrent
  }
}
```

## Synchronization Engine

### Core Sync Algorithm

```typescript
export class SynchronizationEngine {
  constructor(
    private readonly storage: SyncStorage,
    private readonly conflictResolver: ConflictResolver,
    private readonly deltaCompressor: DeltaCompressor,
    private readonly eventBus: EventBus
  ) {}
  
  async synchronize(request: SyncRequest): Promise<SyncResponse> {
    const session = await this.createSyncSession(request);
    
    try {
      // 1. Pull remote changes
      const remoteChanges = await this.pullRemoteChanges(
        request.lastSyncTimestamp,
        request.deviceId
      );
      
      // 2. Push local changes
      const pushResult = await this.pushLocalChanges(
        request.localChanges,
        session
      );
      
      // 3. Detect and resolve conflicts
      const conflicts = await this.detectConflicts(
        request.localChanges,
        remoteChanges
      );
      
      const resolutions = await this.resolveConflicts(conflicts);
      
      // 4. Apply resolutions
      const appliedChanges = await this.applyResolutions(
        resolutions,
        session
      );
      
      // 5. Compress and prepare response
      const compressedChanges = await this.deltaCompressor.compress(
        appliedChanges
      );
      
      // 6. Update sync metadata
      await this.updateSyncMetadata(session, new Date());
      
      return {
        success: true,
        changes: compressedChanges,
        conflicts: resolutions,
        syncTimestamp: new Date(),
        vectorClock: session.getVectorClock()
      };
      
    } catch (error) {
      await this.handleSyncError(session, error);
      throw error;
    }
  }
  
  private async detectConflicts(
    local: ChangeSet[],
    remote: ChangeSet[]
  ): Promise<Conflict[]> {
    const conflicts: Conflict[] = [];
    
    for (const localChange of local) {
      for (const remoteChange of remote) {
        if (this.isConflicting(localChange, remoteChange)) {
          conflicts.push({
            id: uuid(),
            type: this.determineConflictType(localChange, remoteChange),
            local: localChange,
            remote: remoteChange,
            detectedAt: new Date()
          });
        }
      }
    }
    
    return conflicts;
  }
  
  private isConflicting(local: ChangeSet, remote: ChangeSet): boolean {
    // Check if changes affect the same entity
    const localEntities = new Set(local.changes.map(c => c.entityId));
    const remoteEntities = new Set(remote.changes.map(c => c.entityId));
    
    const overlap = [...localEntities].filter(e => remoteEntities.has(e));
    
    if (overlap.length === 0) return false;
    
    // Check vector clock relationship
    const comparison = local.vectorClock.compare(
      local.vectorClock,
      remote.vectorClock
    );
    
    // Concurrent changes to same entity = conflict
    return comparison === 0;
  }
}
```

### Delta Compression

```typescript
export class DeltaCompressor {
  compress(changes: Change[]): CompressedChanges {
    const operations: Operation[] = [];
    
    for (const change of changes) {
      const op = this.changeToOperation(change);
      operations.push(op);
    }
    
    // Merge consecutive operations
    const merged = this.mergeOperations(operations);
    
    // Apply compression
    const compressed = this.applyCompression(merged);
    
    return {
      version: '1.0',
      encoding: 'delta-v1',
      operations: compressed,
      checksum: this.calculateChecksum(compressed)
    };
  }
  
  private mergeOperations(operations: Operation[]): Operation[] {
    const merged: Operation[] = [];
    let current: Operation | null = null;
    
    for (const op of operations) {
      if (!current) {
        current = op;
        continue;
      }
      
      if (this.canMerge(current, op)) {
        current = this.merge(current, op);
      } else {
        merged.push(current);
        current = op;
      }
    }
    
    if (current) merged.push(current);
    
    return merged;
  }
  
  private canMerge(a: Operation, b: Operation): boolean {
    return a.type === b.type && 
           a.entityId === b.entityId &&
           a.field === b.field;
  }
}
```

## Conflict Resolution

### Resolution Strategies

```typescript
export enum ResolutionStrategy {
  LAST_WRITE_WINS = 'last_write_wins',
  FIRST_WRITE_WINS = 'first_write_wins',
  MANUAL = 'manual',
  MERGE = 'merge',
  CUSTOM = 'custom'
}

export class ConflictResolutionEngine {
  private readonly strategies = new Map<ResolutionStrategy, ResolutionHandler>();
  
  constructor() {
    this.registerDefaultStrategies();
  }
  
  private registerDefaultStrategies(): void {
    // Last Write Wins
    this.strategies.set(ResolutionStrategy.LAST_WRITE_WINS, {
      resolve: async (conflict: Conflict) => {
        const winner = conflict.local.timestamp > conflict.remote.timestamp
          ? conflict.local
          : conflict.remote;
        
        return {
          resolution: winner,
          strategy: ResolutionStrategy.LAST_WRITE_WINS,
          metadata: {
            localTimestamp: conflict.local.timestamp,
            remoteTimestamp: conflict.remote.timestamp
          }
        };
      }
    });
    
    // Merge Strategy (for compatible changes)
    this.strategies.set(ResolutionStrategy.MERGE, {
      resolve: async (conflict: Conflict) => {
        if (!this.canMerge(conflict)) {
          throw new Error('Cannot merge incompatible changes');
        }
        
        const merged = await this.performMerge(conflict);
        
        return {
          resolution: merged,
          strategy: ResolutionStrategy.MERGE,
          metadata: {
            mergedFields: this.getMergedFields(conflict)
          }
        };
      }
    });
  }
  
  async resolve(
    conflict: Conflict,
    strategy: ResolutionStrategy = ResolutionStrategy.LAST_WRITE_WINS
  ): Promise<Resolution> {
    const handler = this.strategies.get(strategy);
    
    if (!handler) {
      throw new Error(`Unknown resolution strategy: ${strategy}`);
    }
    
    const resolution = await handler.resolve(conflict);
    
    // Emit resolution event
    await this.eventBus.publish(new ConflictResolvedEvent({
      conflictId: conflict.id,
      strategy,
      resolution
    }));
    
    return resolution;
  }
  
  private canMerge(conflict: Conflict): boolean {
    // Check if changes affect different fields
    const localFields = new Set(conflict.local.changes.map(c => c.field));
    const remoteFields = new Set(conflict.remote.changes.map(c => c.field));
    
    const overlap = [...localFields].filter(f => remoteFields.has(f));
    
    // Can merge if no field overlap
    return overlap.length === 0;
  }
}
```

### CRDT Implementation

```typescript
// Grow-only Set CRDT
export class GSet<T> {
  private readonly elements: Set<T>;
  
  constructor(elements?: Set<T>) {
    this.elements = elements || new Set();
  }
  
  add(element: T): void {
    this.elements.add(element);
  }
  
  merge(other: GSet<T>): GSet<T> {
    const merged = new Set([...this.elements, ...other.elements]);
    return new GSet(merged);
  }
  
  toArray(): T[] {
    return Array.from(this.elements);
  }
}

// Last-Write-Wins Register CRDT
export class LWWRegister<T> {
  constructor(
    private value: T,
    private timestamp: number,
    private nodeId: string
  ) {}
  
  set(value: T, timestamp: number, nodeId: string): void {
    if (timestamp > this.timestamp || 
        (timestamp === this.timestamp && nodeId > this.nodeId)) {
      this.value = value;
      this.timestamp = timestamp;
      this.nodeId = nodeId;
    }
  }
  
  merge(other: LWWRegister<T>): LWWRegister<T> {
    if (other.timestamp > this.timestamp ||
        (other.timestamp === this.timestamp && other.nodeId > this.nodeId)) {
      return new LWWRegister(other.value, other.timestamp, other.nodeId);
    }
    return this;
  }
  
  getValue(): T {
    return this.value;
  }
}

// Counter CRDT
export class PNCounter {
  private readonly positive: Map<string, number>;
  private readonly negative: Map<string, number>;
  
  constructor() {
    this.positive = new Map();
    this.negative = new Map();
  }
  
  increment(nodeId: string, amount: number = 1): void {
    const current = this.positive.get(nodeId) || 0;
    this.positive.set(nodeId, current + amount);
  }
  
  decrement(nodeId: string, amount: number = 1): void {
    const current = this.negative.get(nodeId) || 0;
    this.negative.set(nodeId, current + amount);
  }
  
  merge(other: PNCounter): PNCounter {
    const merged = new PNCounter();
    
    // Merge positive counters
    this.mergeMap(merged.positive, this.positive, other.positive);
    
    // Merge negative counters
    this.mergeMap(merged.negative, this.negative, other.negative);
    
    return merged;
  }
  
  getValue(): number {
    const pos = Array.from(this.positive.values()).reduce((a, b) => a + b, 0);
    const neg = Array.from(this.negative.values()).reduce((a, b) => a + b, 0);
    return pos - neg;
  }
  
  private mergeMap(
    target: Map<string, number>,
    a: Map<string, number>,
    b: Map<string, number>
  ): void {
    const allKeys = new Set([...a.keys(), ...b.keys()]);
    
    for (const key of allKeys) {
      const aVal = a.get(key) || 0;
      const bVal = b.get(key) || 0;
      target.set(key, Math.max(aVal, bVal));
    }
  }
}
```

## Offline Support

### Offline Queue Implementation

```typescript
export class OfflineQueue {
  private readonly queue: PersistentQueue<OfflineOperation>;
  private readonly storage: LocalStorage;
  private processing = false;
  
  constructor(storage: LocalStorage) {
    this.storage = storage;
    this.queue = new PersistentQueue(storage);
  }
  
  async enqueue(operation: OfflineOperation): Promise<void> {
    // Add to queue
    await this.queue.push(operation);
    
    // Persist to local storage
    await this.storage.save(`queue:${operation.id}`, operation);
    
    // Try to process if online
    if (this.isOnline()) {
      await this.processQueue();
    }
  }
  
  async processQueue(): Promise<ProcessResult> {
    if (this.processing) return { processed: 0, failed: 0 };
    
    this.processing = true;
    const results = { processed: 0, failed: 0 };
    
    try {
      while (!this.queue.isEmpty()) {
        const operation = await this.queue.peek();
        if (!operation) break;
        
        try {
          await this.executeOperation(operation);
          await this.queue.dequeue();
          results.processed++;
        } catch (error) {
          if (this.isRetryable(error)) {
            await this.scheduleRetry(operation);
          } else {
            await this.moveToDeadLetter(operation);
            await this.queue.dequeue();
            results.failed++;
          }
        }
      }
    } finally {
      this.processing = false;
    }
    
    return results;
  }
  
  private async executeOperation(operation: OfflineOperation): Promise<void> {
    switch (operation.type) {
      case OperationType.CREATE:
        await this.syncService.create(operation.data);
        break;
      case OperationType.UPDATE:
        await this.syncService.update(operation.id, operation.data);
        break;
      case OperationType.DELETE:
        await this.syncService.delete(operation.id);
        break;
      case OperationType.SYNC:
        await this.syncService.sync(operation.data);
        break;
    }
  }
  
  private isRetryable(error: any): boolean {
    return error.code === 'NETWORK_ERROR' ||
           error.code === 'TIMEOUT' ||
           error.status >= 500;
  }
}
```

### Cache Management

```typescript
export class SyncCacheManager {
  private readonly memoryCache: LRUCache<string, any>;
  private readonly persistentCache: PersistentCache;
  
  constructor(
    maxMemoryItems: number = 1000,
    persistentStorage: Storage
  ) {
    this.memoryCache = new LRUCache({ max: maxMemoryItems });
    this.persistentCache = new PersistentCache(persistentStorage);
  }
  
  async get(key: string): Promise<any | null> {
    // Check memory cache first
    const memoryResult = this.memoryCache.get(key);
    if (memoryResult) return memoryResult;
    
    // Check persistent cache
    const persistentResult = await this.persistentCache.get(key);
    if (persistentResult) {
      // Promote to memory cache
      this.memoryCache.set(key, persistentResult);
      return persistentResult;
    }
    
    return null;
  }
  
  async set(key: string, value: any, ttl?: number): Promise<void> {
    // Set in memory cache
    this.memoryCache.set(key, value, { ttl });
    
    // Persist for offline access
    await this.persistentCache.set(key, value, ttl);
  }
  
  async invalidate(pattern: string): Promise<void> {
    // Invalidate memory cache
    for (const key of this.memoryCache.keys()) {
      if (this.matchesPattern(key, pattern)) {
        this.memoryCache.delete(key);
      }
    }
    
    // Invalidate persistent cache
    await this.persistentCache.invalidatePattern(pattern);
  }
}
```

## Real-time Sync

### WebSocket Handler

```typescript
export class RealtimeSyncHandler {
  private readonly io: Server;
  private readonly rooms: Map<string, Set<string>>;
  private readonly subscriptions: Map<string, Subscription>;
  
  constructor(server: HttpServer) {
    this.io = new Server(server, {
      cors: { origin: '*' },
      transports: ['websocket', 'polling']
    });
    
    this.rooms = new Map();
    this.subscriptions = new Map();
    
    this.setupHandlers();
  }
  
  private setupHandlers(): void {
    this.io.on('connection', (socket: Socket) => {
      this.handleConnection(socket);
      
      socket.on('subscribe', (data) => this.handleSubscribe(socket, data));
      socket.on('unsubscribe', (data) => this.handleUnsubscribe(socket, data));
      socket.on('sync', (data) => this.handleSync(socket, data));
      socket.on('change', (data) => this.handleChange(socket, data));
      socket.on('disconnect', () => this.handleDisconnect(socket));
    });
  }
  
  private async handleSync(socket: Socket, data: SyncData): Promise<void> {
    const { roomId, changes, vectorClock } = data;
    
    // Validate permissions
    if (!await this.hasPermission(socket.id, roomId)) {
      socket.emit('error', { code: 'FORBIDDEN' });
      return;
    }
    
    // Apply changes
    const result = await this.syncEngine.applyChanges(changes, vectorClock);
    
    // Broadcast to room except sender
    socket.to(roomId).emit('changes', {
      changes: result.changes,
      vectorClock: result.vectorClock,
      timestamp: result.timestamp
    });
    
    // Acknowledge to sender
    socket.emit('sync:ack', {
      success: true,
      vectorClock: result.vectorClock
    });
  }
  
  private async handleChange(socket: Socket, data: ChangeData): Promise<void> {
    const { entityId, operation, value, vectorClock } = data;
    
    // Transform operation if needed
    const transformed = await this.transformOperation(
      operation,
      vectorClock
    );
    
    // Apply and broadcast
    const result = await this.applyOperation(transformed);
    
    // Broadcast to all clients in the entity room
    this.io.to(`entity:${entityId}`).emit('operation', {
      operation: result.operation,
      vectorClock: result.vectorClock,
      appliedBy: socket.id
    });
  }
  
  private async transformOperation(
    operation: Operation,
    vectorClock: VectorClock
  ): Promise<Operation> {
    // Get concurrent operations
    const concurrent = await this.getConcurrentOperations(vectorClock);
    
    // Transform against concurrent operations
    let transformed = operation;
    for (const op of concurrent) {
      transformed = this.ot.transform(transformed, op);
    }
    
    return transformed;
  }
}
```

### Presence Management

```typescript
export class PresenceManager {
  private readonly presence: Map<string, UserPresence>;
  private readonly heartbeats: Map<string, Date>;
  private readonly timeout = 30000; // 30 seconds
  
  constructor(private readonly io: Server) {
    this.presence = new Map();
    this.heartbeats = new Map();
    
    // Start heartbeat checker
    setInterval(() => this.checkHeartbeats(), 10000);
  }
  
  async updatePresence(
    userId: string,
    roomId: string,
    data: PresenceData
  ): Promise<void> {
    const presence: UserPresence = {
      userId,
      roomId,
      cursor: data.cursor,
      selection: data.selection,
      status: data.status,
      lastSeen: new Date()
    };
    
    this.presence.set(`${roomId}:${userId}`, presence);
    this.heartbeats.set(userId, new Date());
    
    // Broadcast presence update
    this.io.to(roomId).emit('presence:update', {
      userId,
      presence
    });
  }
  
  async removePresence(userId: string, roomId: string): Promise<void> {
    this.presence.delete(`${roomId}:${userId}`);
    this.heartbeats.delete(userId);
    
    // Broadcast presence removal
    this.io.to(roomId).emit('presence:leave', {
      userId
    });
  }
  
  getRoomPresence(roomId: string): UserPresence[] {
    const roomPresence: UserPresence[] = [];
    
    for (const [key, presence] of this.presence) {
      if (key.startsWith(`${roomId}:`)) {
        roomPresence.push(presence);
      }
    }
    
    return roomPresence;
  }
  
  private checkHeartbeats(): void {
    const now = new Date();
    const timeout = this.timeout;
    
    for (const [userId, lastSeen] of this.heartbeats) {
      if (now.getTime() - lastSeen.getTime() > timeout) {
        // User is inactive, remove presence
        for (const [key] of this.presence) {
          if (key.includes(`:${userId}`)) {
            const [roomId] = key.split(':');
            this.removePresence(userId, roomId);
          }
        }
      }
    }
  }
}
```

## Data Consistency

### Consistency Guarantees

```typescript
export class ConsistencyManager {
  private readonly consistencyLevels = {
    EVENTUAL: new EventualConsistency(),
    CAUSAL: new CausalConsistency(),
    STRONG: new StrongConsistency()
  };
  
  async ensureConsistency(
    operation: Operation,
    level: ConsistencyLevel = ConsistencyLevel.CAUSAL
  ): Promise<ConsistencyResult> {
    const handler = this.consistencyLevels[level];
    
    if (!handler) {
      throw new Error(`Unknown consistency level: ${level}`);
    }
    
    return handler.ensure(operation);
  }
}

// Causal Consistency Implementation
export class CausalConsistency implements ConsistencyHandler {
  async ensure(operation: Operation): Promise<ConsistencyResult> {
    // Check dependencies
    const dependencies = await this.getDependencies(operation);
    
    // Wait for dependencies to be applied
    await this.waitForDependencies(dependencies);
    
    // Apply operation
    const result = await this.applyOperation(operation);
    
    // Update dependency graph
    await this.updateDependencyGraph(operation, result);
    
    return {
      success: true,
      appliedAt: result.timestamp,
      vectorClock: result.vectorClock
    };
  }
  
  private async getDependencies(operation: Operation): Promise<Dependency[]> {
    const deps: Dependency[] = [];
    
    // Check vector clock for causal dependencies
    for (const [nodeId, timestamp] of operation.vectorClock.entries()) {
      const lastKnown = await this.getLastKnownTimestamp(nodeId);
      
      if (timestamp > lastKnown) {
        deps.push({
          nodeId,
          requiredTimestamp: timestamp,
          currentTimestamp: lastKnown
        });
      }
    }
    
    return deps;
  }
  
  private async waitForDependencies(
    dependencies: Dependency[]
  ): Promise<void> {
    const promises = dependencies.map(dep =>
      this.waitForTimestamp(dep.nodeId, dep.requiredTimestamp)
    );
    
    await Promise.all(promises);
  }
}
```

### Integrity Verification

```typescript
export class IntegrityVerifier {
  async verifyIntegrity(
    data: SyncData,
    checksum: string
  ): Promise<IntegrityResult> {
    // Calculate checksum
    const calculated = await this.calculateChecksum(data);
    
    if (calculated !== checksum) {
      return {
        valid: false,
        error: 'Checksum mismatch',
        expected: checksum,
        actual: calculated
      };
    }
    
    // Verify vector clock consistency
    const clockValid = await this.verifyVectorClock(data.vectorClock);
    
    if (!clockValid) {
      return {
        valid: false,
        error: 'Vector clock inconsistency'
      };
    }
    
    // Verify operation order
    const orderValid = await this.verifyOperationOrder(data.operations);
    
    if (!orderValid) {
      return {
        valid: false,
        error: 'Operation order violation'
      };
    }
    
    return { valid: true };
  }
  
  private async calculateChecksum(data: SyncData): Promise<string> {
    const hash = crypto.createHash('sha256');
    hash.update(JSON.stringify(data));
    return hash.digest('hex');
  }
}
```

## Performance Optimization

### Batch Processing

```typescript
export class BatchProcessor {
  private readonly batchSize = 100;
  private readonly batchTimeout = 1000; // 1 second
  private batch: Operation[] = [];
  private batchTimer: NodeJS.Timeout | null = null;
  
  async addOperation(operation: Operation): Promise<void> {
    this.batch.push(operation);
    
    if (this.batch.length >= this.batchSize) {
      await this.processBatch();
    } else if (!this.batchTimer) {
      this.batchTimer = setTimeout(() => this.processBatch(), this.batchTimeout);
    }
  }
  
  private async processBatch(): Promise<void> {
    if (this.batchTimer) {
      clearTimeout(this.batchTimer);
      this.batchTimer = null;
    }
    
    if (this.batch.length === 0) return;
    
    const operations = [...this.batch];
    this.batch = [];
    
    // Process operations in parallel
    const chunks = this.chunkArray(operations, 10);
    const promises = chunks.map(chunk => this.processChunk(chunk));
    
    await Promise.all(promises);
  }
  
  private async processChunk(operations: Operation[]): Promise<void> {
    // Group by entity for efficient processing
    const grouped = this.groupByEntity(operations);
    
    for (const [entityId, ops] of grouped) {
      await this.applyEntityOperations(entityId, ops);
    }
  }
}
```

### Incremental Sync

```typescript
export class IncrementalSync {
  async sync(
    deviceId: string,
    lastSyncToken: string | null
  ): Promise<IncrementalSyncResult> {
    // Get changes since last sync
    const changes = await this.getChangesSince(lastSyncToken);
    
    // Filter changes originating from this device
    const filtered = changes.filter(c => c.deviceId !== deviceId);
    
    // Compress changes
    const compressed = await this.compressChanges(filtered);
    
    // Generate new sync token
    const newToken = await this.generateSyncToken(compressed);
    
    return {
      changes: compressed,
      syncToken: newToken,
      hasMore: changes.length === this.pageSize
    };
  }
  
  private async compressChanges(changes: Change[]): Promise<Change[]> {
    const compressed: Change[] = [];
    const entityMap = new Map<string, Change[]>();
    
    // Group by entity
    for (const change of changes) {
      const entity = entityMap.get(change.entityId) || [];
      entity.push(change);
      entityMap.set(change.entityId, entity);
    }
    
    // Compress each entity's changes
    for (const [entityId, entityChanges] of entityMap) {
      const compressedChange = this.compressEntityChanges(entityChanges);
      compressed.push(compressedChange);
    }
    
    return compressed;
  }
  
  private compressEntityChanges(changes: Change[]): Change {
    // Sort by timestamp
    changes.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
    
    // Merge consecutive updates
    let result = changes[0];
    
    for (let i = 1; i < changes.length; i++) {
      result = this.mergeChanges(result, changes[i]);
    }
    
    return result;
  }
}
```

## Integration Points

### Service Communication

```typescript
// gRPC Service Definition
@Injectable()
export class SyncGrpcService {
  @GrpcMethod('SyncService', 'Sync')
  async sync(request: SyncRequest): Promise<SyncResponse> {
    return this.syncEngine.synchronize(request);
  }
  
  @GrpcStreamMethod('SyncService', 'StreamSync')
  streamSync(stream: Observable<StreamSyncRequest>): Observable<StreamSyncResponse> {
    return stream.pipe(
      concatMap(request => this.handleStreamSync(request)),
      map(result => ({ 
        success: true, 
        data: result 
      })),
      catchError(error => of({ 
        success: false, 
        error: error.message 
      }))
    );
  }
}

// REST API
@Controller('sync')
@ApiTags('sync')
export class SyncController {
  constructor(
    private readonly syncService: SyncService,
    private readonly authGuard: AuthGuard
  ) {}
  
  @Post('sync')
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'Synchronize changes' })
  async sync(
    @Body() request: SyncRequest,
    @Request() req: AuthenticatedRequest
  ): Promise<SyncResponse> {
    const enrichedRequest = {
      ...request,
      userId: req.user.id,
      deviceId: req.deviceId
    };
    
    return this.syncService.sync(enrichedRequest);
  }
  
  @Get('changes')
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'Get changes since timestamp' })
  async getChanges(
    @Query('since') since: string,
    @Query('limit') limit: number = 100
  ): Promise<ChangesResponse> {
    const timestamp = new Date(since);
    return this.syncService.getChangesSince(timestamp, limit);
  }
}
```

### Event Integration

```typescript
@Injectable()
export class SyncEventHandler {
  constructor(
    private readonly syncService: SyncService,
    private readonly eventBus: EventBus
  ) {
    this.subscribeToEvents();
  }
  
  private subscribeToEvents(): void {
    // Trip events
    this.eventBus.subscribe(TripCreatedEvent, event => 
      this.handleTripCreated(event)
    );
    
    this.eventBus.subscribe(TripUpdatedEvent, event =>
      this.handleTripUpdated(event)
    );
    
    // User events
    this.eventBus.subscribe(UserJoinedTripEvent, event =>
      this.handleUserJoined(event)
    );
    
    // Sync events
    this.eventBus.subscribe(ConflictDetectedEvent, event =>
      this.handleConflict(event)
    );
  }
  
  private async handleTripUpdated(event: TripUpdatedEvent): Promise<void> {
    // Create change record
    const change: Change = {
      id: uuid(),
      entityId: event.tripId,
      entityType: 'Trip',
      operation: 'UPDATE',
      data: event.changes,
      timestamp: event.timestamp,
      userId: event.userId,
      deviceId: event.deviceId
    };
    
    // Queue for sync
    await this.syncService.queueChange(change);
    
    // Notify connected clients
    await this.notifyClients(event.tripId, change);
  }
}
```

## Monitoring & Observability

### Metrics Collection

```typescript
@Injectable()
export class SyncMetricsCollector {
  private readonly metrics = {
    syncOperations: new Counter({
      name: 'sync_operations_total',
      help: 'Total number of sync operations',
      labelNames: ['operation', 'status']
    }),
    
    syncDuration: new Histogram({
      name: 'sync_duration_seconds',
      help: 'Sync operation duration',
      buckets: [0.1, 0.5, 1, 2, 5, 10]
    }),
    
    conflictRate: new Gauge({
      name: 'sync_conflict_rate',
      help: 'Rate of sync conflicts',
      labelNames: ['resolution_strategy']
    }),
    
    queueSize: new Gauge({
      name: 'sync_queue_size',
      help: 'Number of pending sync operations'
    }),
    
    activeConnections: new Gauge({
      name: 'sync_active_connections',
      help: 'Number of active sync connections'
    })
  };
  
  recordSyncOperation(
    operation: string,
    status: 'success' | 'failure',
    duration: number
  ): void {
    this.metrics.syncOperations.labels(operation, status).inc();
    this.metrics.syncDuration.observe(duration);
  }
  
  recordConflict(strategy: string): void {
    this.metrics.conflictRate.labels(strategy).inc();
  }
  
  updateQueueSize(size: number): void {
    this.metrics.queueSize.set(size);
  }
}
```

### Health Checks

```typescript
@Injectable()
export class SyncHealthIndicator extends HealthIndicator {
  constructor(
    private readonly syncService: SyncService,
    private readonly queueManager: OfflineQueueManager
  ) {
    super();
  }
  
  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    try {
      // Check sync service
      const syncHealth = await this.syncService.health();
      
      // Check queue size
      const queueSize = await this.queueManager.getQueueSize();
      const queueHealthy = queueSize < 1000;
      
      // Check last sync time
      const lastSync = await this.syncService.getLastSyncTime();
      const syncRecent = Date.now() - lastSync.getTime() < 300000; // 5 minutes
      
      const isHealthy = syncHealth && queueHealthy && syncRecent;
      
      return this.getStatus(key, isHealthy, {
        queueSize,
        lastSync: lastSync.toISOString(),
        syncServiceHealthy: syncHealth
      });
      
    } catch (error) {
      return this.getStatus(key, false, { error: error.message });
    }
  }
}
```

## Testing Strategy

### Unit Tests

```typescript
describe('SyncEngine', () => {
  let syncEngine: SyncEngine;
  let conflictResolver: jest.Mocked<ConflictResolver>;
  let storage: jest.Mocked<SyncStorage>;
  
  beforeEach(() => {
    conflictResolver = createMock<ConflictResolver>();
    storage = createMock<SyncStorage>();
    syncEngine = new SyncEngine(conflictResolver, storage);
  });
  
  describe('synchronize', () => {
    it('should handle concurrent changes', async () => {
      const localChanges = createChangeSet('device1', ['change1']);
      const remoteChanges = createChangeSet('device2', ['change2']);
      
      storage.getRemoteChanges.mockResolvedValue(remoteChanges);
      conflictResolver.resolve.mockResolvedValue({
        resolution: localChanges,
        strategy: ResolutionStrategy.LAST_WRITE_WINS
      });
      
      const result = await syncEngine.synchronize({
        deviceId: 'device1',
        localChanges,
        lastSyncTimestamp: new Date()
      });
      
      expect(result.success).toBe(true);
      expect(result.changes).toContain('change1');
      expect(result.conflicts).toHaveLength(0);
    });
    
    it('should detect and resolve conflicts', async () => {
      const localChanges = createChangeSet('device1', ['change1'], 'entity1');
      const remoteChanges = createChangeSet('device2', ['change2'], 'entity1');
      
      storage.getRemoteChanges.mockResolvedValue(remoteChanges);
      
      const result = await syncEngine.synchronize({
        deviceId: 'device1',
        localChanges,
        lastSyncTimestamp: new Date()
      });
      
      expect(conflictResolver.resolve).toHaveBeenCalled();
      expect(result.conflicts).toHaveLength(1);
    });
  });
});
```

### Integration Tests

```typescript
describe('Sync Service Integration', () => {
  let app: INestApplication;
  let syncService: SyncService;
  
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [SyncModule, DatabaseModule, RedisModule]
    }).compile();
    
    app = moduleRef.createNestApplication();
    await app.init();
    
    syncService = app.get<SyncService>(SyncService);
  });
  
  it('should sync changes across multiple devices', async () => {
    // Device 1 creates changes
    const device1Changes = await syncService.createChanges('device1', {
      entityId: 'trip1',
      changes: [{ field: 'title', value: 'Updated Title' }]
    });
    
    // Device 2 syncs and receives changes
    const device2Sync = await syncService.sync({
      deviceId: 'device2',
      lastSyncTimestamp: new Date(0)
    });
    
    expect(device2Sync.changes).toContainEqual(
      expect.objectContaining({
        entityId: 'trip1',
        changes: expect.arrayContaining([
          expect.objectContaining({ field: 'title' })
        ])
      })
    );
  });
});
```

### E2E Tests

```typescript
describe('Sync E2E', () => {
  it('should handle offline queue processing', async () => {
    // Go offline
    await page.evaluate(() => {
      window.dispatchEvent(new Event('offline'));
    });
    
    // Make changes while offline
    await createTrip({ title: 'Offline Trip' });
    await updateTrip('trip1', { description: 'Updated offline' });
    
    // Verify changes are queued
    const queueSize = await page.evaluate(() => 
      window.syncManager.getQueueSize()
    );
    expect(queueSize).toBe(2);
    
    // Go online
    await page.evaluate(() => {
      window.dispatchEvent(new Event('online'));
    });
    
    // Wait for sync
    await page.waitForFunction(() => 
      window.syncManager.getQueueSize() === 0
    );
    
    // Verify changes were synced
    const trip = await getTrip('trip1');
    expect(trip.description).toBe('Updated offline');
  });
});
```

## Configuration

```yaml
# sync-service-config.yaml
sync:
  # Sync engine configuration
  engine:
    batchSize: 100
    batchTimeout: 1000
    compressionEnabled: true
    deltaCompressionLevel: 5
    
  # Conflict resolution
  conflicts:
    defaultStrategy: last_write_wins
    manualResolutionTimeout: 86400000 # 24 hours
    autoResolveNonConflicting: true
    
  # Offline support
  offline:
    queueMaxSize: 10000
    queuePersistence: true
    retryAttempts: 3
    retryDelay: 1000
    exponentialBackoff: true
    
  # Real-time sync
  realtime:
    transport: websocket
    pingInterval: 25000
    pingTimeout: 5000
    maxConnections: 10000
    
  # Performance
  performance:
    cacheEnabled: true
    cacheMaxSize: 1000
    cacheTTL: 3600000
    compressionThreshold: 1024
    
  # Monitoring
  monitoring:
    metricsEnabled: true
    metricsPort: 9090
    healthCheckInterval: 30000
    tracingEnabled: true
```

## Security Considerations

- **Authentication**: All sync operations require valid JWT tokens
- **Authorization**: Device-level and user-level permissions
- **Encryption**: End-to-end encryption for sensitive data
- **Rate Limiting**: Per-device and per-user rate limits
- **Audit Logging**: All sync operations are logged for audit
- **Data Validation**: Schema validation for all sync payloads
- **Integrity Checks**: Checksums and HMAC for data integrity

## Future Enhancements

- **Differential Sync**: Implement Google's diff-match-patch algorithm
- **Selective Sync**: Allow users to choose what to sync
- **Sync Analytics**: Detailed analytics on sync patterns
- **Predictive Sync**: Pre-fetch likely needed data
- **Blockchain Integration**: Immutable sync history
- **P2P Sync**: Direct device-to-device synchronization
- **ML Conflict Resolution**: Machine learning for better conflict resolution