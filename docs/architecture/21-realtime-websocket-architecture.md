# Section 21: Real-time & WebSocket Architecture

## 21.1 Overview

Trip Sync's real-time architecture enables instant collaboration, live updates, and seamless synchronization across all platforms. Built on Socket.io with Redis pub/sub for horizontal scaling, it provides low-latency communication with fallback mechanisms for reliability.

## 21.2 Real-time Technology Stack

### Core Technologies
```typescript
export const realtimeStack = {
  // Primary WebSocket Server
  websocket: {
    framework: 'Socket.io',
    version: '4.8.x',
    transport: ['websocket', 'polling', 'SSE'],
    features: [
      'Auto-reconnection',
      'Binary support',
      'Multiplexing',
      'Acknowledgments',
      'Broadcasting'
    ]
  },
  
  // Message Broker
  pubsub: {
    system: 'Redis',
    provider: 'Upstash',
    features: [
      'Pub/Sub channels',
      'Message persistence',
      'Pattern subscriptions',
      'Cluster support'
    ]
  },
  
  // Fallback Systems
  fallback: {
    primary: 'Server-Sent Events (SSE)',
    secondary: 'Long polling',
    offline: 'Service Worker + IndexedDB'
  },
  
  // Protocol
  protocol: {
    format: 'JSON with MessagePack option',
    compression: 'perMessageDeflate',
    heartbeat: '25s interval',
    timeout: '60s disconnect'
  }
};
```

## 21.3 Architecture Design

### System Architecture
```typescript
// Real-time System Architecture
export class RealtimeArchitecture {
  // Connection Management
  connections: Map<string, SocketConnection> = new Map();
  
  // Namespace Configuration
  namespaces = {
    '/trips': TripNamespace,        // Trip collaboration
    '/chat': ChatNamespace,          // Messaging
    '/presence': PresenceNamespace,  // User presence
    '/sync': SyncNamespace,          // Data synchronization
    '/notifications': NotificationNamespace
  };
  
  // Scaling Configuration
  scaling = {
    sticky: true, // Sticky sessions for Socket.io
    adapter: '@socket.io/redis-adapter',
    nodes: 'auto-scale 2-10 instances',
    loadBalancer: 'HAProxy with WebSocket support'
  };
}

// WebSocket Server Setup
import { Server as SocketIOServer } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { Redis } from 'ioredis';

export class WebSocketServer {
  private io: SocketIOServer;
  private pubClient: Redis;
  private subClient: Redis;
  
  constructor(httpServer: HttpServer) {
    this.setupRedis();
    this.setupSocketIO(httpServer);
    this.setupNamespaces();
    this.setupMiddleware();
  }
  
  private setupRedis() {
    this.pubClient = new Redis({
      host: process.env.REDIS_HOST,
      port: parseInt(process.env.REDIS_PORT),
      password: process.env.REDIS_PASSWORD,
      retryStrategy: (times) => Math.min(times * 50, 2000)
    });
    
    this.subClient = this.pubClient.duplicate();
  }
  
  private setupSocketIO(httpServer: HttpServer) {
    this.io = new SocketIOServer(httpServer, {
      cors: {
        origin: process.env.ALLOWED_ORIGINS?.split(','),
        credentials: true
      },
      transports: ['websocket', 'polling'],
      pingTimeout: 60000,
      pingInterval: 25000,
      upgradeTimeout: 30000,
      maxHttpBufferSize: 1e6, // 1MB
      perMessageDeflate: {
        threshold: 1024
      }
    });
    
    // Redis adapter for horizontal scaling
    this.io.adapter(createAdapter(this.pubClient, this.subClient));
  }
  
  private setupMiddleware() {
    // Authentication middleware
    this.io.use(async (socket, next) => {
      try {
        const token = socket.handshake.auth.token;
        const user = await this.authenticateToken(token);
        socket.data.user = user;
        socket.data.tenantId = user.tenant_id;
        next();
      } catch (error) {
        next(new Error('Authentication failed'));
      }
    });
    
    // Rate limiting middleware
    this.io.use(this.rateLimitMiddleware());
    
    // Logging middleware
    this.io.use((socket, next) => {
      console.log(`New connection: ${socket.id} from ${socket.handshake.address}`);
      next();
    });
  }
}
```

## 21.4 Event System Architecture

### Event Types and Handlers
```typescript
// Event System Design
export enum EventType {
  // Trip Events
  TRIP_CREATED = 'trip:created',
  TRIP_UPDATED = 'trip:updated',
  TRIP_DELETED = 'trip:deleted',
  TRIP_PARTICIPANT_ADDED = 'trip:participant:added',
  TRIP_PARTICIPANT_REMOVED = 'trip:participant:removed',
  
  // Itinerary Events
  ITINERARY_UPDATED = 'itinerary:updated',
  ACTIVITY_ADDED = 'activity:added',
  ACTIVITY_MODIFIED = 'activity:modified',
  ACTIVITY_DELETED = 'activity:deleted',
  
  // Expense Events
  EXPENSE_CREATED = 'expense:created',
  EXPENSE_UPDATED = 'expense:updated',
  EXPENSE_SETTLED = 'expense:settled',
  SPLIT_UPDATED = 'split:updated',
  
  // Chat Events
  MESSAGE_SENT = 'message:sent',
  MESSAGE_EDITED = 'message:edited',
  MESSAGE_DELETED = 'message:deleted',
  TYPING_START = 'typing:start',
  TYPING_STOP = 'typing:stop',
  
  // Presence Events
  USER_ONLINE = 'presence:online',
  USER_OFFLINE = 'presence:offline',
  USER_AWAY = 'presence:away',
  USER_ACTIVE = 'presence:active',
  
  // Sync Events
  SYNC_REQUIRED = 'sync:required',
  SYNC_STARTED = 'sync:started',
  SYNC_COMPLETED = 'sync:completed',
  CONFLICT_DETECTED = 'conflict:detected'
}

// Event Handler Architecture
export class EventHandler {
  private handlers: Map<EventType, EventCallback[]> = new Map();
  private eventQueue: EventQueue;
  
  constructor() {
    this.eventQueue = new EventQueue({
      maxRetries: 3,
      retryDelay: 1000,
      deadLetterQueue: true
    });
  }
  
  // Register event handler
  on(eventType: EventType, handler: EventCallback) {
    if (!this.handlers.has(eventType)) {
      this.handlers.set(eventType, []);
    }
    this.handlers.get(eventType)!.push(handler);
  }
  
  // Emit event with guarantees
  async emit(eventType: EventType, data: any, options?: EmitOptions) {
    const event: Event = {
      id: generateEventId(),
      type: eventType,
      data,
      timestamp: Date.now(),
      metadata: {
        userId: options?.userId,
        tenantId: options?.tenantId,
        correlation_id: options?.correlationId
      }
    };
    
    // Store event for reliability
    await this.storeEvent(event);
    
    // Queue for processing
    await this.eventQueue.add(event);
    
    // Broadcast to subscribers
    await this.broadcast(event);
    
    return event.id;
  }
  
  // Process queued events
  private async processEvent(event: Event) {
    const handlers = this.handlers.get(event.type) || [];
    
    const results = await Promise.allSettled(
      handlers.map(handler => 
        this.executeHandler(handler, event)
      )
    );
    
    // Handle failures
    const failures = results.filter(r => r.status === 'rejected');
    if (failures.length > 0) {
      await this.handleFailures(event, failures);
    }
    
    // Mark event as processed
    await this.markEventProcessed(event.id);
  }
  
  // Ensure exactly-once delivery
  private async executeHandler(handler: EventCallback, event: Event) {
    const idempotencyKey = `${event.id}:${handler.name}`;
    
    // Check if already processed
    if (await this.isProcessed(idempotencyKey)) {
      return { skipped: true };
    }
    
    try {
      const result = await handler(event);
      await this.markProcessed(idempotencyKey);
      return result;
    } catch (error) {
      await this.recordError(idempotencyKey, error);
      throw error;
    }
  }
}
```

## 21.5 Trip Collaboration Features

### Real-time Trip Collaboration
```typescript
// Trip Collaboration Namespace
export class TripNamespace {
  constructor(private io: SocketIOServer) {
    this.setupNamespace();
  }
  
  private setupNamespace() {
    const tripNsp = this.io.of('/trips');
    
    tripNsp.on('connection', (socket) => {
      // Join trip room
      socket.on('join_trip', async (tripId: string) => {
        // Validate access
        if (!await this.canAccessTrip(socket.data.user.id, tripId)) {
          socket.emit('error', { message: 'Access denied' });
          return;
        }
        
        // Join room
        socket.join(`trip:${tripId}`);
        
        // Send current state
        const tripState = await this.getTripState(tripId);
        socket.emit('trip_state', tripState);
        
        // Notify others
        socket.to(`trip:${tripId}`).emit('participant_joined', {
          userId: socket.data.user.id,
          userName: socket.data.user.name
        });
        
        // Track presence
        await this.updatePresence(tripId, socket.data.user.id, 'online');
      });
      
      // Handle trip updates
      socket.on('update_trip', async (data: TripUpdate) => {
        const { tripId, changes, version } = data;
        
        // Validate and apply changes
        try {
          const result = await this.applyTripUpdate(tripId, changes, version);
          
          // Broadcast to all participants
          tripNsp.to(`trip:${tripId}`).emit('trip_updated', {
            changes: result.changes,
            version: result.version,
            updatedBy: socket.data.user.id,
            timestamp: Date.now()
          });
          
          // Acknowledge to sender
          socket.emit('update_acknowledged', {
            success: true,
            version: result.version
          });
        } catch (error) {
          // Handle conflicts
          if (error.type === 'VERSION_CONFLICT') {
            socket.emit('conflict_detected', {
              currentVersion: error.currentVersion,
              attemptedVersion: version,
              conflicts: error.conflicts
            });
          } else {
            socket.emit('update_failed', {
              error: error.message
            });
          }
        }
      });
      
      // Collaborative editing
      socket.on('editing_start', async (data) => {
        const { tripId, field } = data;
        
        // Lock field for editing
        const lock = await this.acquireEditLock(tripId, field, socket.data.user.id);
        
        if (lock.success) {
          socket.to(`trip:${tripId}`).emit('field_locked', {
            field,
            lockedBy: socket.data.user.id,
            userName: socket.data.user.name
          });
        } else {
          socket.emit('lock_failed', {
            field,
            currentEditor: lock.currentEditor
          });
        }
      });
      
      socket.on('editing_end', async (data) => {
        const { tripId, field } = data;
        
        // Release lock
        await this.releaseEditLock(tripId, field, socket.data.user.id);
        
        socket.to(`trip:${tripId}`).emit('field_unlocked', {
          field
        });
      });
      
      // Handle disconnect
      socket.on('disconnect', async () => {
        // Release all locks
        await this.releaseAllLocks(socket.data.user.id);
        
        // Update presence
        const trips = await this.getUserTrips(socket.data.user.id);
        for (const tripId of trips) {
          await this.updatePresence(tripId, socket.data.user.id, 'offline');
          
          socket.to(`trip:${tripId}`).emit('participant_left', {
            userId: socket.data.user.id
          });
        }
      });
    });
  }
  
  // Optimistic locking for concurrent edits
  private async applyTripUpdate(
    tripId: string,
    changes: any,
    expectedVersion: number
  ) {
    const trip = await this.getTrip(tripId);
    
    if (trip.version !== expectedVersion) {
      // Attempt automatic merge
      const merged = await this.attemptMerge(trip, changes, expectedVersion);
      
      if (!merged.success) {
        throw new VersionConflictError({
          currentVersion: trip.version,
          conflicts: merged.conflicts
        });
      }
      
      changes = merged.changes;
    }
    
    // Apply changes
    const updated = await this.updateTrip(tripId, changes);
    
    return {
      changes: updated.changes,
      version: updated.version
    };
  }
}
```

## 21.6 Chat & Messaging System

### Real-time Chat Architecture
```typescript
// Chat System Implementation
export class ChatSystem {
  private io: SocketIOServer;
  private messageQueue: Queue;
  
  setupChatNamespace() {
    const chatNsp = this.io.of('/chat');
    
    chatNsp.on('connection', (socket) => {
      // Join conversation
      socket.on('join_conversation', async (conversationId: string) => {
        socket.join(`chat:${conversationId}`);
        
        // Load message history
        const messages = await this.loadMessages(conversationId, {
          limit: 50,
          before: Date.now()
        });
        
        socket.emit('message_history', messages);
        
        // Mark messages as read
        await this.markAsRead(conversationId, socket.data.user.id);
      });
      
      // Send message
      socket.on('send_message', async (data: MessageData) => {
        const message = await this.createMessage({
          ...data,
          sender_id: socket.data.user.id,
          timestamp: Date.now()
        });
        
        // Process message (links, mentions, etc.)
        const processed = await this.processMessage(message);
        
        // Store message
        await this.storeMessage(processed);
        
        // Broadcast to conversation
        chatNsp.to(`chat:${data.conversationId}`).emit('new_message', processed);
        
        // Send push notifications
        await this.sendNotifications(processed);
        
        // Update last read
        await this.updateLastActivity(data.conversationId);
      });
      
      // Typing indicators
      socket.on('typing_start', (conversationId: string) => {
        socket.to(`chat:${conversationId}`).emit('user_typing', {
          userId: socket.data.user.id,
          userName: socket.data.user.name,
          isTyping: true
        });
      });
      
      socket.on('typing_stop', (conversationId: string) => {
        socket.to(`chat:${conversationId}`).emit('user_typing', {
          userId: socket.data.user.id,
          isTyping: false
        });
      });
      
      // Message reactions
      socket.on('add_reaction', async (data) => {
        const reaction = await this.addReaction({
          messageId: data.messageId,
          userId: socket.data.user.id,
          emoji: data.emoji
        });
        
        chatNsp.to(`chat:${data.conversationId}`).emit('reaction_added', reaction);
      });
      
      // Message editing
      socket.on('edit_message', async (data) => {
        if (!await this.canEditMessage(data.messageId, socket.data.user.id)) {
          socket.emit('error', { message: 'Cannot edit this message' });
          return;
        }
        
        const edited = await this.editMessage(data.messageId, data.newContent);
        
        chatNsp.to(`chat:${data.conversationId}`).emit('message_edited', edited);
      });
      
      // Message deletion
      socket.on('delete_message', async (data) => {
        if (!await this.canDeleteMessage(data.messageId, socket.data.user.id)) {
          socket.emit('error', { message: 'Cannot delete this message' });
          return;
        }
        
        await this.deleteMessage(data.messageId);
        
        chatNsp.to(`chat:${data.conversationId}`).emit('message_deleted', {
          messageId: data.messageId
        });
      });
    });
  }
  
  // Message processing pipeline
  private async processMessage(message: Message) {
    // Extract mentions
    message.mentions = this.extractMentions(message.content);
    
    // Extract links and generate previews
    message.links = await this.extractAndPreviewLinks(message.content);
    
    // Detect and translate if needed
    if (await this.shouldTranslate(message)) {
      message.translations = await this.translateMessage(message);
    }
    
    // Apply content filtering
    message.filtered = await this.filterContent(message.content);
    
    return message;
  }
}
```

## 21.7 Presence System

### User Presence Management
```typescript
// Presence System Architecture
export class PresenceSystem {
  private presenceStore: Map<string, UserPresence> = new Map();
  private heartbeatInterval = 30000; // 30 seconds
  private inactivityTimeout = 300000; // 5 minutes
  
  setupPresenceTracking() {
    const presenceNsp = this.io.of('/presence');
    
    presenceNsp.on('connection', (socket) => {
      const userId = socket.data.user.id;
      
      // Initialize presence
      this.updatePresence(userId, {
        status: 'online',
        lastSeen: Date.now(),
        socketId: socket.id,
        device: this.detectDevice(socket),
        location: socket.handshake.query.location
      });
      
      // Broadcast presence update
      this.broadcastPresence(userId, 'online');
      
      // Heartbeat handling
      socket.on('heartbeat', () => {
        this.updatePresence(userId, {
          lastSeen: Date.now(),
          status: 'online'
        });
      });
      
      // Activity tracking
      socket.on('activity', (activity: ActivityData) => {
        this.updatePresence(userId, {
          lastSeen: Date.now(),
          status: 'online',
          currentActivity: activity
        });
        
        // Broadcast activity to relevant users
        this.broadcastActivity(userId, activity);
      });
      
      // Status updates
      socket.on('status_change', (status: PresenceStatus) => {
        this.updatePresence(userId, {
          status,
          lastSeen: Date.now()
        });
        
        this.broadcastPresence(userId, status);
      });
      
      // Handle disconnect
      socket.on('disconnect', () => {
        // Don't immediately mark as offline (might reconnect)
        this.updatePresence(userId, {
          status: 'away',
          lastSeen: Date.now()
        });
        
        // Set timer to mark offline
        setTimeout(() => {
          const presence = this.presenceStore.get(userId);
          if (presence && Date.now() - presence.lastSeen > this.heartbeatInterval * 2) {
            this.updatePresence(userId, {
              status: 'offline',
              lastSeen: Date.now()
            });
            this.broadcastPresence(userId, 'offline');
          }
        }, this.heartbeatInterval * 2);
      });
    });
    
    // Periodic cleanup
    setInterval(() => {
      this.cleanupInactivePresence();
    }, 60000); // Every minute
  }
  
  // Get presence for multiple users
  async getPresenceBulk(userIds: string[]) {
    const presence = await Promise.all(
      userIds.map(id => this.getPresence(id))
    );
    
    return presence.reduce((acc, p, index) => {
      acc[userIds[index]] = p;
      return acc;
    }, {} as Record<string, UserPresence>);
  }
  
  // Presence aggregation for trips
  async getTripPresence(tripId: string) {
    const participants = await this.getTripParticipants(tripId);
    const presence = await this.getPresenceBulk(participants);
    
    return {
      online: participants.filter(p => presence[p]?.status === 'online'),
      away: participants.filter(p => presence[p]?.status === 'away'),
      offline: participants.filter(p => 
        !presence[p] || presence[p].status === 'offline'
      ),
      activeNow: participants.filter(p => 
        presence[p]?.lastSeen && 
        Date.now() - presence[p].lastSeen < 60000
      )
    };
  }
}
```

## 21.8 Data Synchronization

### Sync Engine Architecture
```typescript
// Synchronization System
export class SyncEngine {
  private syncQueue: Queue;
  private conflictResolver: ConflictResolver;
  
  setupSyncNamespace() {
    const syncNsp = this.io.of('/sync');
    
    syncNsp.on('connection', (socket) => {
      // Initial sync
      socket.on('sync_request', async (data: SyncRequest) => {
        const { lastSyncTime, entities, clientId } = data;
        
        // Get changes since last sync
        const changes = await this.getChangesSince(
          lastSyncTime,
          entities,
          socket.data.user.id
        );
        
        // Send changes to client
        socket.emit('sync_response', {
          changes,
          serverTime: Date.now(),
          syncToken: this.generateSyncToken()
        });
      });
      
      // Push changes from client
      socket.on('push_changes', async (data: PushData) => {
        const { changes, clientVersion, syncToken } = data;
        
        try {
          // Validate sync token
          if (!this.validateSyncToken(syncToken)) {
            throw new Error('Invalid sync token');
          }
          
          // Process each change
          const results = await this.processChanges(changes, {
            userId: socket.data.user.id,
            clientId: data.clientId,
            clientVersion
          });
          
          // Handle conflicts
          const conflicts = results.filter(r => r.status === 'conflict');
          if (conflicts.length > 0) {
            socket.emit('sync_conflicts', {
              conflicts: conflicts.map(c => ({
                id: c.entityId,
                type: c.entityType,
                clientVersion: c.clientVersion,
                serverVersion: c.serverVersion,
                resolution: c.suggestedResolution
              }))
            });
          }
          
          // Acknowledge successful changes
          const successful = results.filter(r => r.status === 'success');
          socket.emit('push_acknowledged', {
            processed: successful.length,
            conflicts: conflicts.length,
            newSyncToken: this.generateSyncToken()
          });
          
          // Broadcast changes to other clients
          this.broadcastChanges(successful, socket.data.user.id);
        } catch (error) {
          socket.emit('sync_error', {
            error: error.message,
            code: error.code
          });
        }
      });
      
      // Conflict resolution
      socket.on('resolve_conflict', async (data: ConflictResolution) => {
        const result = await this.resolveConflict(data);
        
        socket.emit('conflict_resolved', {
          entityId: data.entityId,
          resolution: result.resolution,
          mergedVersion: result.version
        });
        
        // Notify other clients
        this.broadcastConflictResolution(result);
      });
      
      // Delta sync for specific entities
      socket.on('delta_sync', async (data: DeltaSyncRequest) => {
        const deltas = await this.computeDeltas(
          data.entities,
          data.versions,
          socket.data.user.id
        );
        
        socket.emit('delta_response', {
          deltas,
          compressed: true,
          encoding: 'messagepack'
        });
      });
    });
  }
  
  // Change processing with conflict detection
  private async processChanges(changes: Change[], context: ChangeContext) {
    const results = [];
    
    for (const change of changes) {
      try {
        // Check for conflicts
        const serverVersion = await this.getEntityVersion(
          change.entityId,
          change.entityType
        );
        
        if (serverVersion > change.baseVersion) {
          // Conflict detected
          const resolution = await this.suggestResolution(
            change,
            serverVersion
          );
          
          results.push({
            status: 'conflict',
            entityId: change.entityId,
            entityType: change.entityType,
            clientVersion: change.version,
            serverVersion,
            suggestedResolution: resolution
          });
        } else {
          // Apply change
          const applied = await this.applyChange(change, context);
          
          results.push({
            status: 'success',
            entityId: change.entityId,
            entityType: change.entityType,
            newVersion: applied.version
          });
        }
      } catch (error) {
        results.push({
          status: 'error',
          entityId: change.entityId,
          error: error.message
        });
      }
    }
    
    return results;
  }
}
```

## 21.9 Scalability & Performance

### Horizontal Scaling Strategy
```typescript
// Scaling Configuration
export const scalingStrategy = {
  // Load Balancing
  loadBalancer: {
    type: 'HAProxy',
    algorithm: 'least_connections',
    healthCheck: '/health',
    stickySession: {
      enabled: true,
      method: 'cookie',
      ttl: 86400 // 24 hours
    }
  },
  
  // Auto-scaling
  autoScaling: {
    minInstances: 2,
    maxInstances: 10,
    metrics: [
      {
        type: 'cpu',
        target: 70,
        scaleUp: 80,
        scaleDown: 30
      },
      {
        type: 'connections',
        target: 1000,
        scaleUp: 1200,
        scaleDown: 500
      },
      {
        type: 'memory',
        target: 70,
        scaleUp: 85,
        scaleDown: 40
      }
    ],
    cooldown: {
      scaleUp: 180, // 3 minutes
      scaleDown: 300 // 5 minutes
    }
  },
  
  // Redis Cluster
  redis: {
    mode: 'cluster',
    nodes: 6,
    replicas: 1,
    sharding: 'consistent_hashing',
    persistence: 'AOF with RDB snapshots'
  },
  
  // Connection Pooling
  connectionPool: {
    maxConnections: 10000,
    maxConnectionsPerIP: 100,
    idleTimeout: 600000, // 10 minutes
    handshakeTimeout: 30000 // 30 seconds
  }
};

// Performance Optimizations
export class PerformanceOptimizer {
  // Message batching
  private messageBatch: Map<string, Message[]> = new Map();
  private batchInterval = 50; // ms
  
  batchMessages(roomId: string, message: Message) {
    if (!this.messageBatch.has(roomId)) {
      this.messageBatch.set(roomId, []);
      
      setTimeout(() => {
        this.flushBatch(roomId);
      }, this.batchInterval);
    }
    
    this.messageBatch.get(roomId)!.push(message);
  }
  
  private flushBatch(roomId: string) {
    const messages = this.messageBatch.get(roomId);
    if (messages && messages.length > 0) {
      this.io.to(roomId).emit('message_batch', messages);
      this.messageBatch.delete(roomId);
    }
  }
  
  // Binary protocol for large data
  useBinaryProtocol(data: any) {
    if (JSON.stringify(data).length > 10240) { // 10KB
      return msgpack.encode(data);
    }
    return data;
  }
  
  // Compression for large payloads
  async compressPayload(data: any) {
    const json = JSON.stringify(data);
    if (json.length > 1024) { // 1KB
      const compressed = await gzip(json);
      return {
        compressed: true,
        data: compressed.toString('base64')
      };
    }
    return data;
  }
}
```

## 21.10 Reliability & Fault Tolerance

### Reliability Mechanisms
```typescript
// Reliability Implementation
export class ReliabilityLayer {
  // Message delivery guarantees
  async sendWithAcknowledgment(
    socket: Socket,
    event: string,
    data: any,
    timeout = 5000
  ) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('Acknowledgment timeout'));
      }, timeout);
      
      socket.emit(event, data, (response: any) => {
        clearTimeout(timer);
        resolve(response);
      });
    });
  }
  
  // Automatic reconnection with exponential backoff
  setupReconnection(socket: Socket) {
    let reconnectAttempts = 0;
    const maxAttempts = 10;
    const baseDelay = 1000;
    
    socket.on('disconnect', (reason) => {
      if (reason === 'io server disconnect') {
        // Server initiated disconnect, don't reconnect
        return;
      }
      
      const attemptReconnect = () => {
        if (reconnectAttempts >= maxAttempts) {
          socket.emit('reconnect_failed');
          return;
        }
        
        const delay = Math.min(
          baseDelay * Math.pow(2, reconnectAttempts),
          30000 // Max 30 seconds
        );
        
        setTimeout(() => {
          reconnectAttempts++;
          socket.connect();
        }, delay);
      };
      
      attemptReconnect();
    });
    
    socket.on('connect', () => {
      reconnectAttempts = 0;
      socket.emit('reconnected');
    });
  }
  
  // Message queue for offline support
  private offlineQueue: Message[] = [];
  
  queueOfflineMessage(message: Message) {
    this.offlineQueue.push(message);
    this.persistQueue();
  }
  
  async flushOfflineQueue(socket: Socket) {
    const messages = [...this.offlineQueue];
    this.offlineQueue = [];
    
    for (const message of messages) {
      try {
        await this.sendWithAcknowledgment(
          socket,
          message.event,
          message.data
        );
      } catch (error) {
        // Re-queue failed messages
        this.offlineQueue.push(message);
      }
    }
    
    if (this.offlineQueue.length > 0) {
      this.persistQueue();
    }
  }
  
  // Circuit breaker for failing connections
  private circuitBreaker = new CircuitBreaker({
    timeout: 5000,
    errorThresholdPercentage: 50,
    resetTimeout: 30000
  });
  
  async sendWithCircuitBreaker(socket: Socket, event: string, data: any) {
    return this.circuitBreaker.fire(async () => {
      return this.sendWithAcknowledgment(socket, event, data);
    });
  }
}
```

## 21.11 Security Considerations

### WebSocket Security
```typescript
// Security Implementation
export const websocketSecurity = {
  // Authentication
  authentication: {
    method: 'JWT',
    validation: 'On every connection and reconnection',
    tokenRefresh: 'Automatic before expiry',
    storage: 'httpOnly secure cookie'
  },
  
  // Authorization
  authorization: {
    roomAccess: 'Validate on join',
    eventPermissions: 'Check per event type',
    dataFiltering: 'Filter by user permissions'
  },
  
  // Rate Limiting
  rateLimiting: {
    connection: {
      perIP: '10 per minute',
      perUser: '5 per minute'
    },
    messages: {
      perUser: '60 per minute',
      perRoom: '300 per minute'
    },
    events: {
      global: '1000 per minute',
      perEvent: '100 per minute'
    }
  },
  
  // Input Validation
  validation: {
    maxMessageSize: '64KB',
    allowedEvents: 'Whitelist only',
    sanitization: 'HTML escape all user input',
    jsonSchema: 'Validate all payloads'
  },
  
  // Transport Security
  transport: {
    tls: 'Required (wss://)',
    version: 'TLS 1.3',
    ciphers: 'Strong ciphers only'
  },
  
  // DDoS Protection
  ddosProtection: {
    cloudflare: true,
    rateLimit: 'Per IP and per user',
    connectionLimit: 'Max 10K concurrent',
    slowloris: 'Protection enabled'
  }
};

// Security middleware
export function securityMiddleware(socket: Socket, next: Function) {
  // Validate origin
  const origin = socket.handshake.headers.origin;
  if (!isAllowedOrigin(origin)) {
    return next(new Error('Invalid origin'));
  }
  
  // Check rate limits
  if (isRateLimited(socket.handshake.address)) {
    return next(new Error('Rate limited'));
  }
  
  // Validate token
  const token = socket.handshake.auth.token;
  if (!validateToken(token)) {
    return next(new Error('Invalid token'));
  }
  
  // Input sanitization
  socket.use(([event, ...args], next) => {
    const sanitized = args.map(arg => sanitizeInput(arg));
    next();
  });
  
  next();
}
```

## 21.12 Monitoring & Debugging

### Real-time Monitoring
```typescript
// Monitoring System
export class RealtimeMonitoring {
  private metrics = {
    connections: new Map<string, ConnectionMetrics>(),
    events: new Map<string, EventMetrics>(),
    rooms: new Map<string, RoomMetrics>(),
    errors: []
  };
  
  // Connection tracking
  trackConnection(socket: Socket) {
    this.metrics.connections.set(socket.id, {
      id: socket.id,
      userId: socket.data.user?.id,
      connectedAt: Date.now(),
      ip: socket.handshake.address,
      transport: socket.conn.transport.name,
      events: []
    });
    
    socket.on('disconnect', () => {
      const metrics = this.metrics.connections.get(socket.id);
      if (metrics) {
        metrics.disconnectedAt = Date.now();
        metrics.duration = Date.now() - metrics.connectedAt;
        
        // Archive metrics
        this.archiveConnectionMetrics(metrics);
        this.metrics.connections.delete(socket.id);
      }
    });
  }
  
  // Event tracking
  trackEvent(socket: Socket, event: string, data: any) {
    const size = JSON.stringify(data).length;
    
    if (!this.metrics.events.has(event)) {
      this.metrics.events.set(event, {
        count: 0,
        totalSize: 0,
        avgSize: 0,
        lastOccurrence: null
      });
    }
    
    const eventMetrics = this.metrics.events.get(event)!;
    eventMetrics.count++;
    eventMetrics.totalSize += size;
    eventMetrics.avgSize = eventMetrics.totalSize / eventMetrics.count;
    eventMetrics.lastOccurrence = Date.now();
    
    // Track per connection
    const connMetrics = this.metrics.connections.get(socket.id);
    if (connMetrics) {
      connMetrics.events.push({
        event,
        timestamp: Date.now(),
        size
      });
    }
  }
  
  // Dashboard data
  getDashboardMetrics() {
    return {
      connections: {
        active: this.metrics.connections.size,
        byTransport: this.groupByTransport(),
        avgDuration: this.calculateAvgDuration()
      },
      events: {
        total: this.sumEventCounts(),
        byType: Array.from(this.metrics.events.entries()),
        rate: this.calculateEventRate()
      },
      rooms: {
        active: this.metrics.rooms.size,
        avgOccupancy: this.calculateAvgOccupancy(),
        largest: this.findLargestRooms(5)
      },
      errors: {
        recent: this.metrics.errors.slice(-10),
        rate: this.calculateErrorRate()
      }
    };
  }
  
  // Debug logging
  setupDebugLogging() {
    if (process.env.NODE_ENV === 'development') {
      this.io.on('connection', (socket) => {
        console.log(`[WS] New connection: ${socket.id}`);
        
        socket.onAny((event, ...args) => {
          console.log(`[WS] ${socket.id} -> ${event}`, args);
        });
        
        socket.onAnyOutgoing((event, ...args) => {
          console.log(`[WS] ${socket.id} <- ${event}`, args);
        });
      });
    }
  }
}
```

## 21.13 Client SDKs

### TypeScript Client SDK
```typescript
// Client SDK for real-time features
export class TripSyncRealtimeClient {
  private socket: Socket;
  private eventEmitter = new EventEmitter();
  
  constructor(private config: ClientConfig) {
    this.setupSocket();
    this.setupEventHandlers();
    this.setupReconnection();
  }
  
  private setupSocket() {
    this.socket = io(this.config.url, {
      auth: {
        token: this.config.token
      },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      reconnectionAttempts: 10
    });
  }
  
  // Trip collaboration
  async joinTrip(tripId: string) {
    return new Promise((resolve, reject) => {
      this.socket.emit('join_trip', tripId, (response: any) => {
        if (response.error) {
          reject(response.error);
        } else {
          resolve(response);
        }
      });
    });
  }
  
  onTripUpdate(callback: (update: TripUpdate) => void) {
    this.socket.on('trip_updated', callback);
  }
  
  // Chat functionality
  sendMessage(conversationId: string, content: string) {
    return this.emitWithAck('send_message', {
      conversationId,
      content
    });
  }
  
  onNewMessage(callback: (message: Message) => void) {
    this.socket.on('new_message', callback);
  }
  
  // Presence
  updatePresence(status: PresenceStatus) {
    this.socket.emit('status_change', status);
  }
  
  onPresenceUpdate(callback: (update: PresenceUpdate) => void) {
    this.socket.on('presence_update', callback);
  }
  
  // Helper methods
  private emitWithAck(event: string, data: any): Promise<any> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Request timeout'));
      }, 5000);
      
      this.socket.emit(event, data, (response: any) => {
        clearTimeout(timeout);
        if (response.error) {
          reject(response.error);
        } else {
          resolve(response);
        }
      });
    });
  }
}
```