# Section 14: Trip Service Architecture

## 14.1 Trip Service Overview

### Service Responsibilities
The Trip Service is the core business domain service for Trip Sync v2, managing:
- Trip lifecycle (creation, modification, deletion, archival)
- Itinerary and activity management
- Participant collaboration and permissions
- Real-time trip updates and notifications
- Trip templates and duplication
- Media attachments and documents
- Trip analytics and insights
- Export/Import functionality

### Domain Model
```typescript
// Core Domain Principles
export const TripDomainPrinciples = {
  collaboration: 'Real-time multi-user collaboration with conflict resolution',
  flexibility: 'Support diverse trip types and planning styles',
  scalability: 'Handle millions of trips with sub-second response times',
  reliability: 'Zero data loss with eventual consistency',
  intelligence: 'Smart suggestions and automated planning assistance'
};
```

## 14.2 Domain-Driven Design

### Bounded Context
```typescript
// Trip Bounded Context
export namespace TripDomain {
  // Aggregate Roots
  export class Trip extends AggregateRoot {
    private readonly id: TripId;
    private title: Title;
    private description: Description;
    private dateRange: DateRange;
    private participants: Participants;
    private itinerary: Itinerary;
    private expenses: ExpenseCollection;
    private status: TripStatus;
    private visibility: Visibility;
    private metadata: TripMetadata;
    private version: Version;
    
    private constructor(params: TripParams) {
      super();
      this.id = params.id;
      this.title = params.title;
      // ... initialize all properties
    }
    
    // Factory method
    static create(command: CreateTripCommand): Trip {
      // Validate command
      Guard.against.nullOrEmpty(command.title, 'title');
      Guard.against.invalidDateRange(command.startDate, command.endDate);
      
      const trip = new Trip({
        id: TripId.generate(),
        title: Title.create(command.title),
        description: Description.create(command.description),
        dateRange: DateRange.create(command.startDate, command.endDate),
        participants: Participants.createWithOwner(command.ownerId),
        itinerary: Itinerary.empty(),
        expenses: ExpenseCollection.empty(),
        status: TripStatus.DRAFT,
        visibility: command.visibility || Visibility.PRIVATE,
        metadata: TripMetadata.create(command.ownerId),
        version: Version.initial()
      });
      
      // Raise domain event
      trip.addDomainEvent(new TripCreatedEvent({
        tripId: trip.id.value,
        ownerId: command.ownerId,
        title: command.title,
        startDate: command.startDate,
        endDate: command.endDate
      }));
      
      return trip;
    }
    
    // Domain methods
    addParticipant(command: AddParticipantCommand): void {
      // Business rule: Only owners and admins can add participants
      if (!this.participants.hasPermission(command.inviterId, Permission.MANAGE_PARTICIPANTS)) {
        throw new InsufficientPermissionsError();
      }
      
      // Business rule: Cannot add participant to past trips
      if (this.dateRange.isInPast()) {
        throw new CannotModifyPastTripError();
      }
      
      // Business rule: Maximum 50 participants per trip
      if (this.participants.count() >= 50) {
        throw new MaxParticipantsExceededError();
      }
      
      const participant = Participant.create({
        userId: command.userId,
        role: command.role || ParticipantRole.VIEWER,
        addedBy: command.inviterId,
        permissions: this.getDefaultPermissions(command.role)
      });
      
      this.participants.add(participant);
      this.updateVersion();
      
      this.addDomainEvent(new ParticipantAddedEvent({
        tripId: this.id.value,
        participantId: participant.userId.value,
        role: participant.role,
        addedBy: command.inviterId
      }));
    }
    
    updateItinerary(command: UpdateItineraryCommand): void {
      // Permission check
      if (!this.participants.hasPermission(command.userId, Permission.EDIT_ITINERARY)) {
        throw new InsufficientPermissionsError();
      }
      
      // Validate itinerary items
      const updatedItinerary = Itinerary.from(command.items);
      
      // Check for conflicts with existing bookings
      const conflicts = this.itinerary.findConflicts(updatedItinerary);
      if (conflicts.length > 0) {
        throw new ItineraryConflictError(conflicts);
      }
      
      this.itinerary = updatedItinerary;
      this.updateVersion();
      
      this.addDomainEvent(new ItineraryUpdatedEvent({
        tripId: this.id.value,
        updatedBy: command.userId,
        changes: this.itinerary.getChanges()
      }));
    }
    
    // Collaborative editing
    applyCollaborativeChange(change: CollaborativeChange): void {
      // Operational Transformation for conflict resolution
      const transformed = this.transformChange(change);
      
      switch (transformed.type) {
        case ChangeType.TITLE_UPDATE:
          this.title = Title.create(transformed.value);
          break;
        case ChangeType.ITINERARY_ITEM_ADD:
          this.itinerary.addItem(transformed.value);
          break;
        case ChangeType.PARTICIPANT_PERMISSION_UPDATE:
          this.participants.updatePermissions(transformed.userId, transformed.permissions);
          break;
        // ... handle other change types
      }
      
      this.updateVersion();
      
      this.addDomainEvent(new CollaborativeChangeAppliedEvent({
        tripId: this.id.value,
        change: transformed,
        version: this.version.value
      }));
    }
    
    private transformChange(change: CollaborativeChange): CollaborativeChange {
      // Implement Operational Transformation algorithm
      // to resolve conflicts between concurrent edits
      return change; // Simplified - actual implementation would transform
    }
  }
  
  // Value Objects
  export class DateRange {
    constructor(
      private readonly startDate: Date,
      private readonly endDate: Date
    ) {
      this.validate();
    }
    
    static create(start: Date, end: Date): DateRange {
      return new DateRange(start, end);
    }
    
    private validate(): void {
      if (this.startDate >= this.endDate) {
        throw new InvalidDateRangeError();
      }
      
      const maxTripDuration = 365; // days
      const duration = this.getDurationInDays();
      
      if (duration > maxTripDuration) {
        throw new TripDurationExceededError(maxTripDuration);
      }
    }
    
    getDurationInDays(): number {
      return Math.ceil(
        (this.endDate.getTime() - this.startDate.getTime()) / (1000 * 60 * 60 * 24)
      );
    }
    
    isInPast(): boolean {
      return this.endDate < new Date();
    }
    
    overlaps(other: DateRange): boolean {
      return this.startDate <= other.endDate && this.endDate >= other.startDate;
    }
  }
  
  export class Itinerary {
    constructor(private readonly items: ItineraryItem[]) {}
    
    static empty(): Itinerary {
      return new Itinerary([]);
    }
    
    static from(items: ItineraryItemData[]): Itinerary {
      const itineraryItems = items.map(item => ItineraryItem.create(item));
      return new Itinerary(itineraryItems);
    }
    
    addItem(item: ItineraryItem): void {
      // Validate no time conflicts
      const conflicts = this.items.filter(existing => 
        existing.timeSlot.overlaps(item.timeSlot)
      );
      
      if (conflicts.length > 0) {
        throw new ItineraryTimeConflictError(conflicts);
      }
      
      this.items.push(item);
      this.sortByTime();
    }
    
    findConflicts(other: Itinerary): ConflictInfo[] {
      const conflicts: ConflictInfo[] = [];
      
      for (const item of other.items) {
        const conflictingItems = this.items.filter(existing =>
          existing.timeSlot.overlaps(item.timeSlot)
        );
        
        if (conflictingItems.length > 0) {
          conflicts.push({
            newItem: item,
            existingItems: conflictingItems
          });
        }
      }
      
      return conflicts;
    }
    
    private sortByTime(): void {
      this.items.sort((a, b) => 
        a.timeSlot.startTime.getTime() - b.timeSlot.startTime.getTime()
      );
    }
  }
}
```

## 14.3 Service Architecture

### Trip Service Implementation
```typescript
// Trip Service with CQRS Pattern
@Injectable()
export class TripService {
  constructor(
    private readonly tripRepository: TripRepository,
    private readonly eventBus: EventBus,
    private readonly queryService: TripQueryService,
    private readonly collaborationService: CollaborationService,
    private readonly notificationService: NotificationService,
    private readonly aiAssistant: TripAIAssistant,
    private readonly cache: CacheService,
    private readonly logger: Logger
  ) {}
  
  // Command Side
  async createTrip(command: CreateTripCommand): Promise<TripId> {
    const trip = Trip.create(command);
    
    // Persist trip
    await this.tripRepository.save(trip);
    
    // Publish events
    for (const event of trip.getUncommittedEvents()) {
      await this.eventBus.publish(event);
    }
    
    // Clear user's trip cache
    await this.cache.invalidate(`trips:user:${command.ownerId}`);
    
    return trip.id;
  }
  
  async updateTrip(command: UpdateTripCommand): Promise<void> {
    const trip = await this.tripRepository.findById(command.tripId);
    
    if (!trip) {
      throw new TripNotFoundError(command.tripId);
    }
    
    // Apply updates based on command type
    switch (command.type) {
      case 'UPDATE_DETAILS':
        trip.updateDetails(command.details);
        break;
      case 'UPDATE_ITINERARY':
        trip.updateItinerary(command.itinerary);
        break;
      case 'ADD_PARTICIPANT':
        trip.addParticipant(command.participant);
        break;
      // ... other update types
    }
    
    // Save changes
    await this.tripRepository.save(trip);
    
    // Publish events
    for (const event of trip.getUncommittedEvents()) {
      await this.eventBus.publish(event);
    }
    
    // Notify participants
    await this.notifyParticipants(trip, command);
    
    // Invalidate caches
    await this.invalidateTripCaches(trip.id);
  }
  
  // Query Side
  async getTripDetails(
    tripId: string,
    userId: string
  ): Promise<TripDetailsView> {
    // Check cache first
    const cacheKey = `trip:${tripId}:user:${userId}`;
    const cached = await this.cache.get<TripDetailsView>(cacheKey);
    
    if (cached) {
      return cached;
    }
    
    // Get from read model
    const trip = await this.queryService.getTripDetails(tripId);
    
    if (!trip) {
      throw new TripNotFoundError(tripId);
    }
    
    // Check user permissions
    if (!trip.participants.includes(userId) && trip.visibility !== 'PUBLIC') {
      throw new UnauthorizedTripAccessError();
    }
    
    // Enrich with user-specific data
    const enrichedTrip = await this.enrichTripForUser(trip, userId);
    
    // Cache result
    await this.cache.set(cacheKey, enrichedTrip, 300); // 5 minutes
    
    return enrichedTrip;
  }
  
  async searchTrips(
    userId: string,
    criteria: TripSearchCriteria
  ): Promise<PaginatedTrips> {
    // Build search query
    const query = this.buildSearchQuery(userId, criteria);
    
    // Execute search
    const results = await this.queryService.searchTrips(query);
    
    // Enrich results
    const enrichedResults = await Promise.all(
      results.items.map(trip => this.enrichTripSummary(trip, userId))
    );
    
    return {
      items: enrichedResults,
      total: results.total,
      page: criteria.page,
      pageSize: criteria.pageSize
    };
  }
  
  // Collaboration Features
  async handleCollaborativeEdit(
    tripId: string,
    userId: string,
    change: CollaborativeChange
  ): Promise<void> {
    // Get trip with lock
    const trip = await this.tripRepository.findByIdWithLock(tripId);
    
    if (!trip) {
      throw new TripNotFoundError(tripId);
    }
    
    // Verify permissions
    if (!trip.participants.hasEditPermission(userId)) {
      throw new InsufficientPermissionsError();
    }
    
    // Apply change with OT
    trip.applyCollaborativeChange(change);
    
    // Save
    await this.tripRepository.save(trip);
    
    // Broadcast to other participants
    await this.collaborationService.broadcastChange(tripId, change, userId);
  }
  
  // AI Assistant Integration
  async getSuggestions(
    tripId: string,
    userId: string,
    context: SuggestionContext
  ): Promise<TripSuggestions> {
    const trip = await this.getTripDetails(tripId, userId);
    
    // Get AI suggestions based on context
    const suggestions = await this.aiAssistant.generateSuggestions({
      trip,
      context,
      userPreferences: await this.getUserPreferences(userId),
      historicalData: await this.getHistoricalTripData(userId)
    });
    
    return suggestions;
  }
  
  // Trip Templates
  async createFromTemplate(
    templateId: string,
    userId: string,
    customization: TripCustomization
  ): Promise<TripId> {
    const template = await this.getTemplate(templateId);
    
    if (!template) {
      throw new TemplateNotFoundError(templateId);
    }
    
    // Create trip from template
    const command = this.buildCreateCommandFromTemplate(
      template,
      userId,
      customization
    );
    
    return this.createTrip(command);
  }
  
  async duplicateTrip(
    sourceTripId: string,
    userId: string,
    options: DuplicationOptions
  ): Promise<TripId> {
    const sourceTrip = await this.getTripDetails(sourceTripId, userId);
    
    // Build new trip from source
    const command: CreateTripCommand = {
      ownerId: userId,
      title: `${sourceTrip.title} (Copy)`,
      description: sourceTrip.description,
      startDate: options.newStartDate || sourceTrip.startDate,
      endDate: options.newEndDate || sourceTrip.endDate,
      visibility: options.visibility || sourceTrip.visibility
    };
    
    const newTripId = await this.createTrip(command);
    
    // Copy itinerary if requested
    if (options.includeItinerary) {
      await this.copyItinerary(sourceTripId, newTripId, options.dateOffset);
    }
    
    // Copy participants if requested
    if (options.includeParticipants) {
      await this.copyParticipants(sourceTripId, newTripId, userId);
    }
    
    return newTripId;
  }
}
```

## 14.4 Real-time Collaboration

### Collaboration Service
```typescript
// Real-time Collaboration with Operational Transformation
export class CollaborationService {
  private readonly connections: Map<string, Set<WebSocket>> = new Map();
  private readonly documentStates: Map<string, DocumentState> = new Map();
  
  constructor(
    private readonly redis: RedisClient,
    private readonly pubsub: PubSubClient,
    private readonly otEngine: OperationalTransformEngine
  ) {
    this.setupPubSubListeners();
  }
  
  async joinTripSession(
    tripId: string,
    userId: string,
    ws: WebSocket
  ): Promise<void> {
    // Add to connection pool
    if (!this.connections.has(tripId)) {
      this.connections.set(tripId, new Set());
    }
    this.connections.get(tripId)!.add(ws);
    
    // Get current document state
    const state = await this.getDocumentState(tripId);
    
    // Send initial state to client
    ws.send(JSON.stringify({
      type: 'INITIAL_STATE',
      state,
      version: state.version,
      participants: await this.getActiveParticipants(tripId)
    }));
    
    // Subscribe to trip channel
    await this.pubsub.subscribe(`trip:${tripId}`, (message) => {
      this.handlePubSubMessage(tripId, message, ws);
    });
    
    // Notify other participants
    await this.broadcastParticipantJoined(tripId, userId);
    
    // Setup heartbeat
    this.setupHeartbeat(ws, tripId, userId);
  }
  
  async handleOperation(
    tripId: string,
    userId: string,
    operation: Operation
  ): Promise<void> {
    // Get current state
    const state = await this.getDocumentState(tripId);
    
    // Transform operation against concurrent operations
    const transformed = await this.transformOperation(
      operation,
      state.pendingOperations
    );
    
    // Apply operation
    state.applyOperation(transformed);
    
    // Save state
    await this.saveDocumentState(tripId, state);
    
    // Broadcast to other participants
    await this.broadcastOperation(tripId, transformed, userId);
    
    // Persist to database periodically
    if (state.pendingOperations.length >= 10) {
      await this.persistToDatabase(tripId, state);
    }
  }
  
  private async transformOperation(
    operation: Operation,
    pendingOps: Operation[]
  ): Promise<Operation> {
    let transformed = operation;
    
    for (const pending of pendingOps) {
      transformed = this.otEngine.transform(transformed, pending);
    }
    
    return transformed;
  }
  
  async handleCursorUpdate(
    tripId: string,
    userId: string,
    cursor: CursorPosition
  ): Promise<void> {
    // Broadcast cursor position to other participants
    await this.broadcastCursorPosition(tripId, userId, cursor);
  }
  
  async handlePresenceUpdate(
    tripId: string,
    userId: string,
    presence: PresenceInfo
  ): Promise<void> {
    // Update user presence
    await this.redis.setex(
      `presence:${tripId}:${userId}`,
      30, // 30 seconds TTL
      JSON.stringify(presence)
    );
    
    // Broadcast to other participants
    await this.broadcastPresence(tripId, userId, presence);
  }
  
  private async broadcastOperation(
    tripId: string,
    operation: Operation,
    excludeUserId: string
  ): Promise<void> {
    const connections = this.connections.get(tripId);
    
    if (!connections) return;
    
    const message = JSON.stringify({
      type: 'OPERATION',
      operation,
      userId: excludeUserId,
      timestamp: Date.now()
    });
    
    for (const ws of connections) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(message);
      }
    }
    
    // Also publish to Redis for other server instances
    await this.pubsub.publish(`trip:${tripId}`, message);
  }
  
  private async getActiveParticipants(tripId: string): Promise<ParticipantPresence[]> {
    const pattern = `presence:${tripId}:*`;
    const keys = await this.redis.keys(pattern);
    
    const participants: ParticipantPresence[] = [];
    
    for (const key of keys) {
      const data = await this.redis.get(key);
      if (data) {
        const presence = JSON.parse(data);
        const userId = key.split(':').pop()!;
        
        participants.push({
          userId,
          ...presence,
          isActive: true
        });
      }
    }
    
    return participants;
  }
}

// Operational Transform Engine
export class OperationalTransformEngine {
  transform(op1: Operation, op2: Operation): Operation {
    // Implementation of OT algorithm for different operation types
    
    if (op1.type === 'INSERT' && op2.type === 'INSERT') {
      return this.transformInsertInsert(op1, op2);
    }
    
    if (op1.type === 'DELETE' && op2.type === 'DELETE') {
      return this.transformDeleteDelete(op1, op2);
    }
    
    if (op1.type === 'INSERT' && op2.type === 'DELETE') {
      return this.transformInsertDelete(op1, op2);
    }
    
    if (op1.type === 'DELETE' && op2.type === 'INSERT') {
      return this.transformDeleteInsert(op1, op2);
    }
    
    // Handle other operation types
    return op1;
  }
  
  private transformInsertInsert(
    op1: InsertOperation,
    op2: InsertOperation
  ): Operation {
    if (op1.position < op2.position) {
      return op1;
    } else if (op1.position > op2.position) {
      return {
        ...op1,
        position: op1.position + op2.text.length
      };
    } else {
      // Same position - use user ID for deterministic ordering
      if (op1.userId < op2.userId) {
        return op1;
      } else {
        return {
          ...op1,
          position: op1.position + op2.text.length
        };
      }
    }
  }
  
  private transformDeleteDelete(
    op1: DeleteOperation,
    op2: DeleteOperation
  ): Operation {
    if (op1.position + op1.length <= op2.position) {
      return op1;
    } else if (op1.position >= op2.position + op2.length) {
      return {
        ...op1,
        position: op1.position - op2.length
      };
    } else {
      // Overlapping deletes
      const start = Math.min(op1.position, op2.position);
      const end = Math.max(
        op1.position + op1.length,
        op2.position + op2.length
      );
      
      return {
        ...op1,
        position: start,
        length: end - start - op2.length
      };
    }
  }
  
  // ... other transformation methods
}
```

## 14.5 Query Service & Read Models

### Trip Query Service
```typescript
// Optimized Read Models for Queries
@Injectable()
export class TripQueryService {
  constructor(
    private readonly readDb: ReadDatabase,
    private readonly elasticsearch: ElasticsearchClient,
    private readonly cache: CacheService
  ) {}
  
  async getTripDetails(tripId: string): Promise<TripDetailsView | null> {
    // Try cache first
    const cached = await this.cache.get<TripDetailsView>(`trip:${tripId}`);
    if (cached) return cached;
    
    // Query denormalized view
    const trip = await this.readDb
      .selectFrom('trip_details_view')
      .where('id', '=', tripId)
      .executeTakeFirst();
    
    if (!trip) return null;
    
    // Transform to view model
    const view = this.mapToDetailsView(trip);
    
    // Cache for future requests
    await this.cache.set(`trip:${tripId}`, view, 300);
    
    return view;
  }
  
  async getUserTrips(
    userId: string,
    options: QueryOptions
  ): Promise<PaginatedResult<TripSummaryView>> {
    const query = this.readDb
      .selectFrom('user_trips_view')
      .where('user_id', '=', userId);
    
    // Apply filters
    if (options.status) {
      query.where('status', '=', options.status);
    }
    
    if (options.dateRange) {
      query.where('start_date', '>=', options.dateRange.start)
           .where('end_date', '<=', options.dateRange.end);
    }
    
    // Apply sorting
    const sortColumn = options.sortBy || 'start_date';
    const sortOrder = options.sortOrder || 'desc';
    query.orderBy(sortColumn, sortOrder);
    
    // Apply pagination
    const offset = (options.page - 1) * options.pageSize;
    query.limit(options.pageSize).offset(offset);
    
    // Execute query
    const [trips, totalCount] = await Promise.all([
      query.execute(),
      this.countUserTrips(userId, options)
    ]);
    
    return {
      items: trips.map(this.mapToSummaryView),
      total: totalCount,
      page: options.page,
      pageSize: options.pageSize,
      hasMore: offset + trips.length < totalCount
    };
  }
  
  async searchTrips(criteria: TripSearchCriteria): Promise<SearchResult<TripSearchView>> {
    // Build Elasticsearch query
    const query = {
      bool: {
        must: [],
        filter: [],
        should: []
      }
    };
    
    // Text search
    if (criteria.searchText) {
      query.bool.must.push({
        multi_match: {
          query: criteria.searchText,
          fields: ['title^3', 'description^2', 'destinations', 'activities'],
          type: 'best_fields',
          fuzziness: 'AUTO'
        }
      });
    }
    
    // Filters
    if (criteria.destinations) {
      query.bool.filter.push({
        terms: { 'destinations.keyword': criteria.destinations }
      });
    }
    
    if (criteria.dateRange) {
      query.bool.filter.push({
        range: {
          start_date: {
            gte: criteria.dateRange.start,
            lte: criteria.dateRange.end
          }
        }
      });
    }
    
    if (criteria.priceRange) {
      query.bool.filter.push({
        range: {
          estimated_cost: {
            gte: criteria.priceRange.min,
            lte: criteria.priceRange.max
          }
        }
      });
    }
    
    // Boost recent and popular trips
    query.bool.should.push(
      {
        range: {
          created_at: {
            gte: 'now-30d',
            boost: 2
          }
        }
      },
      {
        range: {
          participant_count: {
            gte: 5,
            boost: 1.5
          }
        }
      }
    );
    
    // Execute search
    const response = await this.elasticsearch.search({
      index: 'trips',
      body: {
        query,
        sort: this.buildSortCriteria(criteria),
        from: (criteria.page - 1) * criteria.pageSize,
        size: criteria.pageSize,
        highlight: {
          fields: {
            title: {},
            description: {}
          }
        },
        aggs: {
          destinations: {
            terms: { field: 'destinations.keyword' }
          },
          price_ranges: {
            range: {
              field: 'estimated_cost',
              ranges: [
                { to: 500 },
                { from: 500, to: 1500 },
                { from: 1500, to: 5000 },
                { from: 5000 }
              ]
            }
          }
        }
      }
    });
    
    return {
      items: response.hits.hits.map(hit => ({
        ...hit._source,
        score: hit._score,
        highlights: hit.highlight
      })),
      total: response.hits.total.value,
      aggregations: response.aggregations,
      page: criteria.page,
      pageSize: criteria.pageSize
    };
  }
  
  async getTripAnalytics(tripId: string): Promise<TripAnalytics> {
    const [
      basicStats,
      participantStats,
      activityStats,
      expenseStats
    ] = await Promise.all([
      this.getBasicTripStats(tripId),
      this.getParticipantStats(tripId),
      this.getActivityStats(tripId),
      this.getExpenseStats(tripId)
    ]);
    
    return {
      tripId,
      ...basicStats,
      participants: participantStats,
      activities: activityStats,
      expenses: expenseStats,
      insights: await this.generateInsights(tripId, {
        basicStats,
        participantStats,
        activityStats,
        expenseStats
      })
    };
  }
  
  private async generateInsights(
    tripId: string,
    stats: any
  ): Promise<TripInsights> {
    const insights: TripInsights = {
      recommendations: [],
      warnings: [],
      tips: []
    };
    
    // Analyze for insights
    if (stats.activityStats.totalActivities === 0) {
      insights.recommendations.push({
        type: 'ADD_ACTIVITIES',
        message: 'Start planning your trip by adding activities',
        priority: 'HIGH'
      });
    }
    
    if (stats.expenseStats.totalExpenses > stats.expenseStats.budget * 0.8) {
      insights.warnings.push({
        type: 'BUDGET_WARNING',
        message: 'You are approaching your budget limit',
        severity: 'MEDIUM'
      });
    }
    
    if (stats.participantStats.pendingInvitations > 0) {
      insights.tips.push({
        type: 'PENDING_INVITATIONS',
        message: `${stats.participantStats.pendingInvitations} participants haven't responded yet`
      });
    }
    
    return insights;
  }
}
```

## 14.6 Event Handlers

### Domain Event Processing
```typescript
// Event Handlers for Trip Domain Events
@Injectable()
export class TripEventHandlers {
  constructor(
    private readonly readModelUpdater: ReadModelUpdater,
    private readonly notificationService: NotificationService,
    private readonly analyticsService: AnalyticsService,
    private readonly searchIndexer: SearchIndexer,
    private readonly auditLogger: AuditLogger
  ) {}
  
  @EventHandler(TripCreatedEvent)
  async handleTripCreated(event: TripCreatedEvent): Promise<void> {
    await Promise.all([
      // Update read models
      this.readModelUpdater.createTripView(event),
      
      // Index for search
      this.searchIndexer.indexTrip(event.tripId),
      
      // Send notifications
      this.notificationService.sendTripCreatedNotification(event),
      
      // Track analytics
      this.analyticsService.trackTripCreated(event),
      
      // Audit log
      this.auditLogger.logTripCreation(event)
    ]);
  }
  
  @EventHandler(ParticipantAddedEvent)
  async handleParticipantAdded(event: ParticipantAddedEvent): Promise<void> {
    await Promise.all([
      // Update read models
      this.readModelUpdater.addParticipantToViews(event),
      
      // Send invitation
      this.notificationService.sendTripInvitation(event),
      
      // Update search index
      this.searchIndexer.updateTripParticipants(event.tripId),
      
      // Track analytics
      this.analyticsService.trackParticipantAdded(event)
    ]);
  }
  
  @EventHandler(ItineraryUpdatedEvent)
  async handleItineraryUpdated(event: ItineraryUpdatedEvent): Promise<void> {
    await Promise.all([
      // Update read models
      this.readModelUpdater.updateItineraryView(event),
      
      // Notify participants
      this.notificationService.notifyItineraryChange(event),
      
      // Update search index
      this.searchIndexer.updateTripItinerary(event.tripId),
      
      // Check for conflicts
      this.checkAndNotifyConflicts(event)
    ]);
  }
  
  @EventHandler(CollaborativeChangeAppliedEvent)
  async handleCollaborativeChange(event: CollaborativeChangeAppliedEvent): Promise<void> {
    // Update read models in real-time
    await this.readModelUpdater.applyCollaborativeChange(event);
    
    // Broadcast to connected clients
    await this.broadcastCollaborativeChange(event);
    
    // Update version vector for conflict resolution
    await this.updateVersionVector(event);
  }
  
  private async checkAndNotifyConflicts(event: ItineraryUpdatedEvent): Promise<void> {
    // Check for booking conflicts
    const conflicts = await this.detectBookingConflicts(event.changes);
    
    if (conflicts.length > 0) {
      await this.notificationService.sendConflictAlert({
        tripId: event.tripId,
        conflicts,
        affectedUsers: await this.getAffectedUsers(conflicts)
      });
    }
  }
}
```

## 14.7 Integration Points

### External Service Integration
```typescript
// Integration with External Services
export class TripIntegrationService {
  constructor(
    private readonly bookingService: BookingIntegrationService,
    private readonly weatherService: WeatherService,
    private readonly mapsService: MapsService,
    private readonly currencyService: CurrencyService,
    private readonly translationService: TranslationService
  ) {}
  
  async enrichTripWithExternalData(trip: Trip): Promise<EnrichedTrip> {
    const [
      weather,
      maps,
      currency,
      bookings
    ] = await Promise.all([
      this.getWeatherData(trip),
      this.getMapsData(trip),
      this.getCurrencyData(trip),
      this.getBookingData(trip)
    ]);
    
    return {
      ...trip,
      weather,
      maps,
      currency,
      bookings
    };
  }
  
  private async getWeatherData(trip: Trip): Promise<WeatherInfo> {
    const forecasts = await Promise.all(
      trip.destinations.map(destination =>
        this.weatherService.getForecast({
          location: destination,
          startDate: trip.startDate,
          endDate: trip.endDate
        })
      )
    );
    
    return {
      forecasts,
      summary: this.summarizeWeather(forecasts),
      warnings: this.getWeatherWarnings(forecasts)
    };
  }
  
  private async getMapsData(trip: Trip): Promise<MapsInfo> {
    const routes = await this.mapsService.calculateRoutes(
      trip.itinerary.items.map(item => item.location)
    );
    
    return {
      routes,
      totalDistance: routes.reduce((sum, r) => sum + r.distance, 0),
      totalDuration: routes.reduce((sum, r) => sum + r.duration, 0),
      mapUrl: await this.mapsService.generateStaticMap(trip)
    };
  }
  
  async syncWithBookingProviders(trip: Trip): Promise<SyncResult> {
    const providers = [
      'booking.com',
      'airbnb',
      'expedia',
      'kayak'
    ];
    
    const syncResults = await Promise.allSettled(
      providers.map(provider =>
        this.bookingService.syncTripBookings(trip.id, provider)
      )
    );
    
    return {
      successful: syncResults.filter(r => r.status === 'fulfilled').length,
      failed: syncResults.filter(r => r.status === 'rejected').length,
      details: syncResults
    };
  }
}
```

## 14.8 Testing Strategy

### Trip Service Tests
```typescript
// Comprehensive Trip Service Testing
describe('TripService', () => {
  let tripService: TripService;
  let tripRepository: MockTripRepository;
  let eventBus: MockEventBus;
  
  beforeEach(() => {
    tripRepository = new MockTripRepository();
    eventBus = new MockEventBus();
    tripService = new TripService(tripRepository, eventBus, ...);
  });
  
  describe('createTrip', () => {
    it('should create trip with valid data', async () => {
      const command: CreateTripCommand = {
        ownerId: 'user123',
        title: 'European Adventure',
        description: 'Backpacking through Europe',
        startDate: new Date('2024-07-01'),
        endDate: new Date('2024-07-15')
      };
      
      const tripId = await tripService.createTrip(command);
      
      expect(tripId).toBeDefined();
      expect(tripRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          title: command.title,
          ownerId: command.ownerId
        })
      );
      
      expect(eventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'TripCreatedEvent',
          tripId: tripId.value
        })
      );
    });
    
    it('should reject invalid date ranges', async () => {
      const command: CreateTripCommand = {
        ownerId: 'user123',
        title: 'Invalid Trip',
        startDate: new Date('2024-07-15'),
        endDate: new Date('2024-07-01') // End before start
      };
      
      await expect(tripService.createTrip(command))
        .rejects.toThrow(InvalidDateRangeError);
    });
    
    it('should enforce trip duration limits', async () => {
      const command: CreateTripCommand = {
        ownerId: 'user123',
        title: 'Too Long Trip',
        startDate: new Date('2024-01-01'),
        endDate: new Date('2025-12-31') // > 365 days
      };
      
      await expect(tripService.createTrip(command))
        .rejects.toThrow(TripDurationExceededError);
    });
  });
  
  describe('collaborative editing', () => {
    it('should handle concurrent edits', async () => {
      const tripId = 'trip123';
      
      // Simulate concurrent edits
      const change1: CollaborativeChange = {
        type: ChangeType.TITLE_UPDATE,
        value: 'New Title 1',
        userId: 'user1',
        version: 1
      };
      
      const change2: CollaborativeChange = {
        type: ChangeType.TITLE_UPDATE,
        value: 'New Title 2',
        userId: 'user2',
        version: 1
      };
      
      await Promise.all([
        tripService.handleCollaborativeEdit(tripId, 'user1', change1),
        tripService.handleCollaborativeEdit(tripId, 'user2', change2)
      ]);
      
      const trip = await tripService.getTripDetails(tripId, 'user1');
      
      // One change should win based on OT
      expect(trip.title).toMatch(/New Title [12]/);
      expect(trip.version).toBe(3); // Initial + 2 changes
    });
  });
});

// Integration Tests
describe('Trip Service Integration', () => {
  let app: TestingModule;
  let tripService: TripService;
  
  beforeAll(async () => {
    app = await Test.createTestingModule({
      imports: [TripModule, DatabaseModule, EventBusModule],
    }).compile();
    
    tripService = app.get<TripService>(TripService);
    
    // Setup test database
    await setupTestDatabase();
  });
  
  afterAll(async () => {
    await cleanupTestDatabase();
    await app.close();
  });
  
  it('should handle complete trip lifecycle', async () => {
    // Create trip
    const createCommand: CreateTripCommand = {
      ownerId: 'owner123',
      title: 'Integration Test Trip',
      startDate: new Date('2024-08-01'),
      endDate: new Date('2024-08-10')
    };
    
    const tripId = await tripService.createTrip(createCommand);
    
    // Add participants
    await tripService.updateTrip({
      tripId: tripId.value,
      type: 'ADD_PARTICIPANT',
      participant: {
        userId: 'participant1',
        role: ParticipantRole.EDITOR
      }
    });
    
    // Update itinerary
    await tripService.updateTrip({
      tripId: tripId.value,
      type: 'UPDATE_ITINERARY',
      itinerary: {
        items: [
          {
            type: 'FLIGHT',
            startTime: new Date('2024-08-01T10:00:00'),
            endTime: new Date('2024-08-01T14:00:00'),
            location: 'JFK -> CDG'
          }
        ]
      }
    });
    
    // Verify final state
    const trip = await tripService.getTripDetails(tripId.value, 'owner123');
    
    expect(trip).toMatchObject({
      id: tripId.value,
      title: 'Integration Test Trip',
      participants: expect.arrayContaining([
        expect.objectContaining({ userId: 'owner123' }),
        expect.objectContaining({ userId: 'participant1' })
      ]),
      itinerary: expect.objectContaining({
        items: expect.arrayContaining([
          expect.objectContaining({ type: 'FLIGHT' })
        ])
      })
    });
  });
});
```

This completes the comprehensive Trip Service Architecture with domain-driven design, real-time collaboration, and extensive testing coverage.