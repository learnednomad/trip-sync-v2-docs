/**
 * Event Sourcing System for Trip Sync
 * Provides complete audit trail, time-travel debugging, and CQRS support
 */

import { EventEmitter } from 'events';
import { v4 as uuidv4 } from 'uuid';

// ==========================================
// Event Types
// ==========================================

export enum EventType {
  // User Events
  USER_REGISTERED = 'USER_REGISTERED',
  USER_PROFILE_UPDATED = 'USER_PROFILE_UPDATED',
  USER_PREFERENCES_UPDATED = 'USER_PREFERENCES_UPDATED',
  USER_VERIFIED = 'USER_VERIFIED',
  USER_SUSPENDED = 'USER_SUSPENDED',
  USER_DELETED = 'USER_DELETED',
  
  // Trip Events
  TRIP_CREATED = 'TRIP_CREATED',
  TRIP_UPDATED = 'TRIP_UPDATED',
  TRIP_DELETED = 'TRIP_DELETED',
  TRIP_STATUS_CHANGED = 'TRIP_STATUS_CHANGED',
  TRIP_PARTICIPANT_ADDED = 'TRIP_PARTICIPANT_ADDED',
  TRIP_PARTICIPANT_REMOVED = 'TRIP_PARTICIPANT_REMOVED',
  TRIP_PARTICIPANT_ROLE_CHANGED = 'TRIP_PARTICIPANT_ROLE_CHANGED',
  
  // Itinerary Events
  ITINERARY_ITEM_ADDED = 'ITINERARY_ITEM_ADDED',
  ITINERARY_ITEM_UPDATED = 'ITINERARY_ITEM_UPDATED',
  ITINERARY_ITEM_DELETED = 'ITINERARY_ITEM_DELETED',
  ITINERARY_REORDERED = 'ITINERARY_REORDERED',
  
  // Expense Events
  EXPENSE_CREATED = 'EXPENSE_CREATED',
  EXPENSE_UPDATED = 'EXPENSE_UPDATED',
  EXPENSE_DELETED = 'EXPENSE_DELETED',
  EXPENSE_SPLIT_UPDATED = 'EXPENSE_SPLIT_UPDATED',
  EXPENSE_SETTLED = 'EXPENSE_SETTLED',
  
  // Payment Events
  PAYMENT_INITIATED = 'PAYMENT_INITIATED',
  PAYMENT_PROCESSED = 'PAYMENT_PROCESSED',
  PAYMENT_FAILED = 'PAYMENT_FAILED',
  PAYMENT_REFUNDED = 'PAYMENT_REFUNDED',
  
  // Media Events
  MEDIA_UPLOADED = 'MEDIA_UPLOADED',
  MEDIA_DELETED = 'MEDIA_DELETED',
  MEDIA_METADATA_UPDATED = 'MEDIA_METADATA_UPDATED',
  
  // Notification Events
  NOTIFICATION_SENT = 'NOTIFICATION_SENT',
  NOTIFICATION_READ = 'NOTIFICATION_READ',
  NOTIFICATION_DELETED = 'NOTIFICATION_DELETED',
  
  // Friend Events
  FRIEND_REQUEST_SENT = 'FRIEND_REQUEST_SENT',
  FRIEND_REQUEST_ACCEPTED = 'FRIEND_REQUEST_ACCEPTED',
  FRIEND_REQUEST_REJECTED = 'FRIEND_REQUEST_REJECTED',
  FRIEND_REMOVED = 'FRIEND_REMOVED',
}

// ==========================================
// Event Interfaces
// ==========================================

export interface Event {
  id: string;
  aggregateId: string;
  aggregateType: string;
  type: EventType;
  version: number;
  timestamp: Date;
  userId: string;
  data: any;
  metadata: EventMetadata;
}

export interface EventMetadata {
  correlationId?: string;
  causationId?: string;
  ipAddress?: string;
  userAgent?: string;
  sessionId?: string;
  deviceId?: string;
  location?: {
    latitude: number;
    longitude: number;
    accuracy?: number;
  };
}

export interface EventStore {
  append(event: Event): Promise<void>;
  getEvents(aggregateId: string, fromVersion?: number): Promise<Event[]>;
  getEventsByType(type: EventType, limit?: number): Promise<Event[]>;
  getEventsByUser(userId: string, limit?: number): Promise<Event[]>;
  getEventsByDateRange(start: Date, end: Date): Promise<Event[]>;
  getAllEvents(): Promise<Event[]>;
}

export interface Snapshot {
  aggregateId: string;
  aggregateType: string;
  version: number;
  timestamp: Date;
  state: any;
}

export interface SnapshotStore {
  save(snapshot: Snapshot): Promise<void>;
  get(aggregateId: string): Promise<Snapshot | null>;
  delete(aggregateId: string): Promise<void>;
}

// ==========================================
// Aggregate Base Class
// ==========================================

export abstract class AggregateRoot {
  protected _id: string;
  protected _version: number = 0;
  protected _uncommittedEvents: Event[] = [];
  protected _eventHandlers: Map<EventType, (event: Event) => void> = new Map();

  constructor(id?: string) {
    this._id = id || uuidv4();
    this.registerEventHandlers();
  }

  get id(): string {
    return this._id;
  }

  get version(): number {
    return this._version;
  }

  get uncommittedEvents(): Event[] {
    return this._uncommittedEvents;
  }

  protected abstract registerEventHandlers(): void;

  protected apply(event: Omit<Event, 'id' | 'version' | 'timestamp'>): void {
    const fullEvent: Event = {
      ...event,
      id: uuidv4(),
      version: this._version + 1,
      timestamp: new Date(),
    };

    // Apply the event to update state
    const handler = this._eventHandlers.get(fullEvent.type);
    if (handler) {
      handler.call(this, fullEvent);
    }

    this._version = fullEvent.version;
    this._uncommittedEvents.push(fullEvent);
  }

  markEventsAsCommitted(): void {
    this._uncommittedEvents = [];
  }

  loadFromHistory(events: Event[]): void {
    events.forEach(event => {
      const handler = this._eventHandlers.get(event.type);
      if (handler) {
        handler.call(this, event);
      }
      this._version = event.version;
    });
  }

  toSnapshot(): any {
    // Override in derived classes to create snapshot
    return {};
  }

  loadFromSnapshot(snapshot: Snapshot): void {
    // Override in derived classes to load from snapshot
    this._version = snapshot.version;
  }
}

// ==========================================
// Domain Aggregates
// ==========================================

export class TripAggregate extends AggregateRoot {
  private title: string = '';
  private description: string = '';
  private startDate: Date | null = null;
  private endDate: Date | null = null;
  private status: string = 'DRAFT';
  private participants: Set<string> = new Set();
  private creatorId: string = '';

  protected registerEventHandlers(): void {
    this._eventHandlers.set(EventType.TRIP_CREATED, this.onTripCreated.bind(this));
    this._eventHandlers.set(EventType.TRIP_UPDATED, this.onTripUpdated.bind(this));
    this._eventHandlers.set(EventType.TRIP_STATUS_CHANGED, this.onTripStatusChanged.bind(this));
    this._eventHandlers.set(EventType.TRIP_PARTICIPANT_ADDED, this.onParticipantAdded.bind(this));
    this._eventHandlers.set(EventType.TRIP_PARTICIPANT_REMOVED, this.onParticipantRemoved.bind(this));
  }

  // Command methods
  create(data: {
    title: string;
    description: string;
    startDate: Date;
    endDate: Date;
    creatorId: string;
  }): void {
    this.apply({
      aggregateId: this._id,
      aggregateType: 'Trip',
      type: EventType.TRIP_CREATED,
      userId: data.creatorId,
      data,
      metadata: {},
    });
  }

  update(data: Partial<{
    title: string;
    description: string;
    startDate: Date;
    endDate: Date;
  }>, userId: string): void {
    this.apply({
      aggregateId: this._id,
      aggregateType: 'Trip',
      type: EventType.TRIP_UPDATED,
      userId,
      data,
      metadata: {},
    });
  }

  changeStatus(status: string, userId: string): void {
    this.apply({
      aggregateId: this._id,
      aggregateType: 'Trip',
      type: EventType.TRIP_STATUS_CHANGED,
      userId,
      data: { status, previousStatus: this.status },
      metadata: {},
    });
  }

  addParticipant(participantId: string, role: string, addedBy: string): void {
    if (this.participants.has(participantId)) {
      throw new Error('Participant already added');
    }

    this.apply({
      aggregateId: this._id,
      aggregateType: 'Trip',
      type: EventType.TRIP_PARTICIPANT_ADDED,
      userId: addedBy,
      data: { participantId, role },
      metadata: {},
    });
  }

  removeParticipant(participantId: string, removedBy: string): void {
    if (!this.participants.has(participantId)) {
      throw new Error('Participant not found');
    }

    this.apply({
      aggregateId: this._id,
      aggregateType: 'Trip',
      type: EventType.TRIP_PARTICIPANT_REMOVED,
      userId: removedBy,
      data: { participantId },
      metadata: {},
    });
  }

  // Event handlers
  private onTripCreated(event: Event): void {
    this.title = event.data.title;
    this.description = event.data.description;
    this.startDate = event.data.startDate;
    this.endDate = event.data.endDate;
    this.creatorId = event.data.creatorId;
    this.status = 'DRAFT';
    this.participants.add(event.data.creatorId);
  }

  private onTripUpdated(event: Event): void {
    if (event.data.title) this.title = event.data.title;
    if (event.data.description) this.description = event.data.description;
    if (event.data.startDate) this.startDate = event.data.startDate;
    if (event.data.endDate) this.endDate = event.data.endDate;
  }

  private onTripStatusChanged(event: Event): void {
    this.status = event.data.status;
  }

  private onParticipantAdded(event: Event): void {
    this.participants.add(event.data.participantId);
  }

  private onParticipantRemoved(event: Event): void {
    this.participants.delete(event.data.participantId);
  }

  // Snapshot support
  toSnapshot(): any {
    return {
      title: this.title,
      description: this.description,
      startDate: this.startDate,
      endDate: this.endDate,
      status: this.status,
      participants: Array.from(this.participants),
      creatorId: this.creatorId,
    };
  }

  loadFromSnapshot(snapshot: Snapshot): void {
    super.loadFromSnapshot(snapshot);
    this.title = snapshot.state.title;
    this.description = snapshot.state.description;
    this.startDate = snapshot.state.startDate;
    this.endDate = snapshot.state.endDate;
    this.status = snapshot.state.status;
    this.participants = new Set(snapshot.state.participants);
    this.creatorId = snapshot.state.creatorId;
  }

  // Getters for read model
  getState() {
    return {
      id: this._id,
      version: this._version,
      title: this.title,
      description: this.description,
      startDate: this.startDate,
      endDate: this.endDate,
      status: this.status,
      participants: Array.from(this.participants),
      creatorId: this.creatorId,
    };
  }
}

// ==========================================
// Event Store Implementation
// ==========================================

export class InMemoryEventStore implements EventStore {
  private events: Event[] = [];

  async append(event: Event): Promise<void> {
    this.events.push(event);
  }

  async getEvents(aggregateId: string, fromVersion?: number): Promise<Event[]> {
    return this.events.filter(e => 
      e.aggregateId === aggregateId && 
      (!fromVersion || e.version > fromVersion)
    );
  }

  async getEventsByType(type: EventType, limit?: number): Promise<Event[]> {
    const filtered = this.events.filter(e => e.type === type);
    return limit ? filtered.slice(-limit) : filtered;
  }

  async getEventsByUser(userId: string, limit?: number): Promise<Event[]> {
    const filtered = this.events.filter(e => e.userId === userId);
    return limit ? filtered.slice(-limit) : filtered;
  }

  async getEventsByDateRange(start: Date, end: Date): Promise<Event[]> {
    return this.events.filter(e => 
      e.timestamp >= start && e.timestamp <= end
    );
  }

  async getAllEvents(): Promise<Event[]> {
    return [...this.events];
  }
}

// ==========================================
// Snapshot Store Implementation
// ==========================================

export class InMemorySnapshotStore implements SnapshotStore {
  private snapshots: Map<string, Snapshot> = new Map();

  async save(snapshot: Snapshot): Promise<void> {
    this.snapshots.set(snapshot.aggregateId, snapshot);
  }

  async get(aggregateId: string): Promise<Snapshot | null> {
    return this.snapshots.get(aggregateId) || null;
  }

  async delete(aggregateId: string): Promise<void> {
    this.snapshots.delete(aggregateId);
  }
}

// ==========================================
// Event Sourcing Repository
// ==========================================

export class EventSourcingRepository<T extends AggregateRoot> {
  constructor(
    private eventStore: EventStore,
    private snapshotStore: SnapshotStore,
    private aggregateFactory: (id: string) => T,
    private snapshotFrequency: number = 10
  ) {}

  async save(aggregate: T): Promise<void> {
    const events = aggregate.uncommittedEvents;
    
    for (const event of events) {
      await this.eventStore.append(event);
    }

    // Create snapshot if needed
    if (aggregate.version % this.snapshotFrequency === 0) {
      await this.snapshotStore.save({
        aggregateId: aggregate.id,
        aggregateType: aggregate.constructor.name,
        version: aggregate.version,
        timestamp: new Date(),
        state: aggregate.toSnapshot(),
      });
    }

    aggregate.markEventsAsCommitted();
  }

  async getById(id: string): Promise<T | null> {
    const aggregate = this.aggregateFactory(id);
    
    // Try to load from snapshot first
    const snapshot = await this.snapshotStore.get(id);
    let fromVersion = 0;
    
    if (snapshot) {
      aggregate.loadFromSnapshot(snapshot);
      fromVersion = snapshot.version;
    }

    // Load remaining events
    const events = await this.eventStore.getEvents(id, fromVersion);
    
    if (events.length === 0 && !snapshot) {
      return null;
    }

    aggregate.loadFromHistory(events);
    return aggregate;
  }
}

// ==========================================
// CQRS Command Bus
// ==========================================

export interface Command {
  aggregateId: string;
  type: string;
  data: any;
  metadata?: EventMetadata;
}

export interface CommandHandler<T extends Command = Command> {
  handle(command: T): Promise<void>;
}

export class CommandBus {
  private handlers: Map<string, CommandHandler> = new Map();

  register(commandType: string, handler: CommandHandler): void {
    this.handlers.set(commandType, handler);
  }

  async execute(command: Command): Promise<void> {
    const handler = this.handlers.get(command.type);
    
    if (!handler) {
      throw new Error(`No handler registered for command type: ${command.type}`);
    }

    await handler.handle(command);
  }
}

// ==========================================
// CQRS Query Bus
// ==========================================

export interface Query {
  type: string;
  criteria: any;
}

export interface QueryHandler<T extends Query = Query, R = any> {
  handle(query: T): Promise<R>;
}

export class QueryBus {
  private handlers: Map<string, QueryHandler> = new Map();

  register(queryType: string, handler: QueryHandler): void {
    this.handlers.set(queryType, handler);
  }

  async execute<R = any>(query: Query): Promise<R> {
    const handler = this.handlers.get(query.type);
    
    if (!handler) {
      throw new Error(`No handler registered for query type: ${query.type}`);
    }

    return handler.handle(query);
  }
}

// ==========================================
// Event Projections
// ==========================================

export abstract class Projection {
  abstract handle(event: Event): Promise<void>;
}

export class TripListProjection extends Projection {
  private trips: Map<string, any> = new Map();

  async handle(event: Event): Promise<void> {
    switch (event.type) {
      case EventType.TRIP_CREATED:
        this.trips.set(event.aggregateId, {
          id: event.aggregateId,
          ...event.data,
          participantCount: 1,
          lastUpdated: event.timestamp,
        });
        break;
        
      case EventType.TRIP_UPDATED:
        const trip = this.trips.get(event.aggregateId);
        if (trip) {
          Object.assign(trip, event.data, {
            lastUpdated: event.timestamp,
          });
        }
        break;
        
      case EventType.TRIP_PARTICIPANT_ADDED:
        const tripToAddParticipant = this.trips.get(event.aggregateId);
        if (tripToAddParticipant) {
          tripToAddParticipant.participantCount++;
          tripToAddParticipant.lastUpdated = event.timestamp;
        }
        break;
        
      case EventType.TRIP_PARTICIPANT_REMOVED:
        const tripToRemoveParticipant = this.trips.get(event.aggregateId);
        if (tripToRemoveParticipant) {
          tripToRemoveParticipant.participantCount--;
          tripToRemoveParticipant.lastUpdated = event.timestamp;
        }
        break;
        
      case EventType.TRIP_DELETED:
        this.trips.delete(event.aggregateId);
        break;
    }
  }

  getTrips(): any[] {
    return Array.from(this.trips.values());
  }

  getTripById(id: string): any | null {
    return this.trips.get(id) || null;
  }
}

// ==========================================
// Event Processor
// ==========================================

export class EventProcessor extends EventEmitter {
  private projections: Projection[] = [];

  registerProjection(projection: Projection): void {
    this.projections.push(projection);
  }

  async processEvent(event: Event): Promise<void> {
    // Process through all projections
    await Promise.all(
      this.projections.map(projection => projection.handle(event))
    );

    // Emit event for real-time subscribers
    this.emit('event', event);
    this.emit(event.type, event);
  }
}

// ==========================================
// Saga Orchestrator
// ==========================================

export abstract class Saga {
  protected commandBus: CommandBus;

  constructor(commandBus: CommandBus) {
    this.commandBus = commandBus;
  }

  abstract handle(event: Event): Promise<void>;
}

export class TripBookingSaga extends Saga {
  async handle(event: Event): Promise<void> {
    switch (event.type) {
      case EventType.TRIP_CREATED:
        // Send welcome email
        await this.commandBus.execute({
          aggregateId: event.userId,
          type: 'SEND_TRIP_WELCOME_EMAIL',
          data: {
            tripId: event.aggregateId,
            userId: event.userId,
          },
        });
        
        // Create default itinerary
        await this.commandBus.execute({
          aggregateId: event.aggregateId,
          type: 'CREATE_DEFAULT_ITINERARY',
          data: {
            tripId: event.aggregateId,
          },
        });
        break;
        
      case EventType.TRIP_PARTICIPANT_ADDED:
        // Send invitation email
        await this.commandBus.execute({
          aggregateId: event.data.participantId,
          type: 'SEND_TRIP_INVITATION',
          data: {
            tripId: event.aggregateId,
            participantId: event.data.participantId,
          },
        });
        
        // Update expense splits
        await this.commandBus.execute({
          aggregateId: event.aggregateId,
          type: 'RECALCULATE_EXPENSE_SPLITS',
          data: {
            tripId: event.aggregateId,
          },
        });
        break;
    }
  }
}

// ==========================================
// Event Sourcing System
// ==========================================

export class EventSourcingSystem {
  private eventStore: EventStore;
  private snapshotStore: SnapshotStore;
  private commandBus: CommandBus;
  private queryBus: QueryBus;
  private eventProcessor: EventProcessor;
  private sagas: Saga[] = [];

  constructor() {
    this.eventStore = new InMemoryEventStore();
    this.snapshotStore = new InMemorySnapshotStore();
    this.commandBus = new CommandBus();
    this.queryBus = new QueryBus();
    this.eventProcessor = new EventProcessor();
  }

  registerSaga(saga: Saga): void {
    this.sagas.push(saga);
  }

  registerProjection(projection: Projection): void {
    this.eventProcessor.registerProjection(projection);
  }

  registerCommandHandler(commandType: string, handler: CommandHandler): void {
    this.commandBus.register(commandType, handler);
  }

  registerQueryHandler(queryType: string, handler: QueryHandler): void {
    this.queryBus.register(queryType, handler);
  }

  async processEvent(event: Event): Promise<void> {
    // Store event
    await this.eventStore.append(event);
    
    // Process projections
    await this.eventProcessor.processEvent(event);
    
    // Process sagas
    await Promise.all(
      this.sagas.map(saga => saga.handle(event))
    );
  }

  async executeCommand(command: Command): Promise<void> {
    await this.commandBus.execute(command);
  }

  async executeQuery<R = any>(query: Query): Promise<R> {
    return this.queryBus.execute<R>(query);
  }

  getEventStore(): EventStore {
    return this.eventStore;
  }

  getSnapshotStore(): SnapshotStore {
    return this.snapshotStore;
  }

  getEventProcessor(): EventProcessor {
    return this.eventProcessor;
  }
}

// ==========================================
// Time Travel Debugging
// ==========================================

export class TimeTravelDebugger {
  constructor(
    private eventStore: EventStore,
    private aggregateFactory: (id: string) => AggregateRoot
  ) {}

  async getStateAtVersion(aggregateId: string, version: number): Promise<any> {
    const events = await this.eventStore.getEvents(aggregateId);
    const eventsUpToVersion = events.filter(e => e.version <= version);
    
    const aggregate = this.aggregateFactory(aggregateId);
    aggregate.loadFromHistory(eventsUpToVersion);
    
    return aggregate.toSnapshot();
  }

  async getStateAtTime(aggregateId: string, timestamp: Date): Promise<any> {
    const events = await this.eventStore.getEvents(aggregateId);
    const eventsUpToTime = events.filter(e => e.timestamp <= timestamp);
    
    const aggregate = this.aggregateFactory(aggregateId);
    aggregate.loadFromHistory(eventsUpToTime);
    
    return aggregate.toSnapshot();
  }

  async replayEvents(
    aggregateId: string,
    fromVersion?: number,
    toVersion?: number
  ): Promise<any[]> {
    const events = await this.eventStore.getEvents(aggregateId);
    const filteredEvents = events.filter(e => {
      if (fromVersion && e.version < fromVersion) return false;
      if (toVersion && e.version > toVersion) return false;
      return true;
    });

    const states: any[] = [];
    const aggregate = this.aggregateFactory(aggregateId);

    for (const event of filteredEvents) {
      aggregate.loadFromHistory([event]);
      states.push({
        version: event.version,
        timestamp: event.timestamp,
        state: aggregate.toSnapshot(),
      });
    }

    return states;
  }
}

export default EventSourcingSystem;