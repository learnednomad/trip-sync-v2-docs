# Detailed API Specifications

## Table of Contents
1. [Overview](#overview)
2. [API Design Principles](#api-design-principles)
3. [Authentication Service APIs](#authentication-service-apis)
4. [Trip Service APIs](#trip-service-apis)
5. [Travel Logistics APIs](#travel-logistics-apis)
6. [Sync Service APIs](#sync-service-apis)
7. [User Service APIs](#user-service-apis)
8. [Notification Service APIs](#notification-service-apis)
9. [GraphQL Federation Schema](#graphql-federation-schema)
10. [WebSocket Events](#websocket-events)
11. [Error Handling](#error-handling)
12. [Rate Limiting](#rate-limiting)
13. [API Versioning](#api-versioning)

## Overview

This document provides comprehensive API specifications for Trip Sync v2's monolithic API with Supabase integration, including REST endpoints, real-time subscriptions, and storage operations.

### API Architecture with Supabase
- **REST API**: Primary interface via Hono framework
- **Supabase Realtime**: Live updates and subscriptions
- **Supabase Storage**: File and media management
- **Row-Level Security**: Multi-tenant data isolation
- **Edge Functions**: Serverless compute for specialized operations

### Base URLs
```yaml
production:
  api: https://api.tripsync.com/v2          # Hono API on Coolify
  supabase: https://[project].supabase.co   # Supabase services
  realtime: wss://[project].supabase.co     # Supabase Realtime
  storage: https://[project].supabase.co/storage/v1

staging:
  api: https://api-staging.tripsync.com/v2
  supabase: https://[project-staging].supabase.co
  realtime: wss://[project-staging].supabase.co
  storage: https://[project-staging].supabase.co/storage/v1

local:
  api: http://localhost:3000/v2
  supabase: http://localhost:54321
  realtime: ws://localhost:54321
  storage: http://localhost:54321/storage/v1
```

## API Design Principles

### RESTful Conventions
- Use nouns for resources: `/trips`, `/users`, `/activities`
- HTTP methods for operations: GET, POST, PUT, PATCH, DELETE
- Nested resources for relationships: `/trips/{id}/activities`
- Query parameters for filtering: `?status=active&limit=20`
- Consistent error responses with problem details

### Response Format
```typescript
interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: any;
    timestamp: string;
    path: string;
    requestId: string;
  };
  metadata?: {
    page?: number;
    limit?: number;
    total?: number;
    hasMore?: boolean;
  };
}
```

## Authentication Service APIs (Supabase Auth Integration)

### REST Endpoints (Abstraction Layer)

#### POST /auth/register
Register a new user account via Supabase Auth.

**Request:**
```typescript
interface RegisterRequest {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phoneNumber?: string;
  acceptTerms: boolean;
  marketingConsent?: boolean;
}
```

**Response:**
```typescript
interface RegisterResponse {
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    createdAt: string;
  };
  tokens: {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
  };
  requiresVerification: boolean;
}
```

**Example:**
```bash
curl -X POST https://api.tripsync.com/v2/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "user@example.com",
    "password": "SecurePass123!",
    "firstName": "John",
    "lastName": "Doe",
    "acceptTerms": true
  }'
```

#### POST /auth/login
Authenticate user and obtain tokens.

**Request:**
```typescript
interface LoginRequest {
  email: string;
  password: string;
  deviceId?: string;
  deviceName?: string;
  rememberMe?: boolean;
}
```

**Response:**
```typescript
interface LoginResponse {
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    avatar?: string;
    roles: string[];
  };
  tokens: {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
  };
  mfaRequired?: boolean;
  mfaToken?: string;
}
```

#### POST /auth/mfa/verify
Verify MFA code for two-factor authentication.

**Request:**
```typescript
interface MFAVerifyRequest {
  mfaToken: string;
  code: string;
  trustDevice?: boolean;
}
```

**Response:**
```typescript
interface MFAVerifyResponse {
  success: boolean;
  tokens: {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
  };
  trustedDevice?: {
    id: string;
    expiresAt: string;
  };
}
```

#### POST /auth/refresh
Refresh access token using refresh token.

**Request:**
```typescript
interface RefreshRequest {
  refreshToken: string;
}
```

**Response:**
```typescript
interface RefreshResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}
```

#### POST /auth/logout
Logout and invalidate tokens.

**Request:**
```typescript
interface LogoutRequest {
  refreshToken: string;
  allDevices?: boolean;
}
```

**Response:**
```typescript
interface LogoutResponse {
  success: boolean;
  message: string;
}
```

#### POST /auth/password/reset
Request password reset.

**Request:**
```typescript
interface PasswordResetRequest {
  email: string;
}
```

**Response:**
```typescript
interface PasswordResetResponse {
  success: boolean;
  message: string;
}
```

#### POST /auth/password/confirm
Confirm password reset with token.

**Request:**
```typescript
interface PasswordConfirmRequest {
  token: string;
  password: string;
  confirmPassword: string;
}
```

**Response:**
```typescript
interface PasswordConfirmResponse {
  success: boolean;
  message: string;
}
```

### OAuth Endpoints

#### GET /auth/oauth/{provider}
Initiate OAuth flow.

**Providers:** google, facebook, apple, github

**Query Parameters:**
- `redirect_uri`: Callback URL after authentication
- `state`: CSRF protection token
- `scope`: Requested permissions

**Response:** Redirect to provider's authorization page

#### GET /auth/oauth/{provider}/callback
OAuth callback handler.

**Query Parameters:**
- `code`: Authorization code
- `state`: CSRF token
- `error`: Error code if authentication failed

**Response:**
```typescript
interface OAuthCallbackResponse {
  user: User;
  tokens: TokenPair;
  isNewUser: boolean;
}
```

## Trip Service APIs

### REST Endpoints

#### GET /trips
List user's trips with pagination and filtering.

**Query Parameters:**
```typescript
interface TripListParams {
  page?: number;        // Default: 1
  limit?: number;       // Default: 20, Max: 100
  status?: 'planning' | 'active' | 'completed' | 'cancelled';
  role?: 'owner' | 'collaborator' | 'viewer';
  search?: string;      // Search in title and description
  sortBy?: 'createdAt' | 'startDate' | 'title';
  sortOrder?: 'asc' | 'desc';
  tags?: string[];      // Filter by tags
}
```

**Response:**
```typescript
interface TripListResponse {
  trips: TripSummary[];
  metadata: {
    page: number;
    limit: number;
    total: number;
    hasMore: boolean;
  };
}

interface TripSummary {
  id: string;
  title: string;
  description?: string;
  startDate: string;
  endDate: string;
  destination: string;
  coverImage?: string;
  status: string;
  role: string;
  participantCount: number;
  activityCount: number;
  lastModified: string;
  tags: string[];
}
```

#### POST /trips
Create a new trip.

**Request:**
```typescript
interface CreateTripRequest {
  title: string;
  description?: string;
  startDate: string;
  endDate: string;
  destination: {
    name: string;
    country: string;
    coordinates?: {
      latitude: number;
      longitude: number;
    };
  };
  privacy: 'private' | 'shared' | 'public';
  tags?: string[];
  settings?: {
    allowGuestCollaborators: boolean;
    requireApprovalForChanges: boolean;
    enableComments: boolean;
    enableVoting: boolean;
  };
}
```

**Response:**
```typescript
interface CreateTripResponse {
  trip: Trip;
  inviteLink?: string;
  shareCode?: string;
}
```

#### GET /trips/{id}
Get trip details.

**Response:**
```typescript
interface Trip {
  id: string;
  title: string;
  description?: string;
  startDate: string;
  endDate: string;
  destination: Destination;
  status: TripStatus;
  privacy: Privacy;
  participants: Participant[];
  activities: Activity[];
  accommodations: Accommodation[];
  transportation: Transportation[];
  budget?: Budget;
  documents: Document[];
  photos: Photo[];
  tags: string[];
  settings: TripSettings;
  statistics: {
    totalCost: number;
    confirmedActivities: number;
    pendingDecisions: number;
    participantActivity: Map<string, number>;
  };
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}
```

#### PUT /trips/{id}
Update trip details.

**Request:**
```typescript
interface UpdateTripRequest {
  title?: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  destination?: Destination;
  privacy?: Privacy;
  tags?: string[];
  settings?: Partial<TripSettings>;
  version: number; // For optimistic locking
}
```

**Response:**
```typescript
interface UpdateTripResponse {
  trip: Trip;
  changes: Change[];
  conflictResolution?: ConflictResolution;
}
```

#### DELETE /trips/{id}
Delete or cancel a trip.

**Query Parameters:**
- `mode`: 'soft' | 'hard' (default: 'soft')
- `reason`: Cancellation reason

**Response:**
```typescript
interface DeleteTripResponse {
  success: boolean;
  message: string;
  refundInfo?: RefundInformation;
}
```

#### POST /trips/{id}/activities
Add activity to trip.

**Request:**
```typescript
interface AddActivityRequest {
  title: string;
  description?: string;
  type: ActivityType;
  date: string;
  startTime?: string;
  endTime?: string;
  location: Location;
  cost?: Money;
  bookingRequired: boolean;
  bookingUrl?: string;
  maxParticipants?: number;
  notes?: string;
  attachments?: string[];
}
```

**Response:**
```typescript
interface AddActivityResponse {
  activity: Activity;
  suggestions?: Activity[]; // AI-powered suggestions
}
```

#### POST /trips/{id}/participants
Invite participants to trip.

**Request:**
```typescript
interface InviteParticipantRequest {
  email?: string;
  userId?: string;
  role: 'collaborator' | 'viewer';
  message?: string;
  permissions?: {
    canEditItinerary: boolean;
    canInviteOthers: boolean;
    canManageBudget: boolean;
    canDeleteContent: boolean;
  };
}
```

**Response:**
```typescript
interface InviteParticipantResponse {
  invitation: {
    id: string;
    token: string;
    expiresAt: string;
    inviteUrl: string;
  };
  participant?: Participant; // If user already exists
}
```

#### POST /trips/{id}/collaborate
Real-time collaboration session.

**Request:**
```typescript
interface CollaborateRequest {
  sessionId?: string;
  operation: Operation;
  vectorClock: VectorClock;
}
```

**Response:**
```typescript
interface CollaborateResponse {
  sessionId: string;
  applied: boolean;
  transformed?: Operation;
  conflicts?: Conflict[];
  otherParticipants: CollaboratorPresence[];
}
```

## Travel Logistics APIs

### Flight Management API

Trip Sync v2 includes comprehensive flight management capabilities for tracking and organizing travel logistics.

#### GET /flights
List flights for a specific trip with pagination and filtering.

**Query Parameters:**
```typescript
interface FlightListParams {
  tripId: string;                    // Required - UUID of the trip
  status?: FlightStatus;             // SCHEDULED | DELAYED | CANCELLED | BOARDING | DEPARTED | ARRIVED | DIVERTED
  departureAirport?: string;         // IATA airport code (e.g., JFK)
  arrivalAirport?: string;           // IATA airport code (e.g., LAX)
  page?: number;                     // Default: 1
  limit?: number;                    // Default: 20, Max: 100
}

enum FlightStatus {
  SCHEDULED = 'SCHEDULED',
  DELAYED = 'DELAYED',
  CANCELLED = 'CANCELLED',
  BOARDING = 'BOARDING',
  DEPARTED = 'DEPARTED',
  ARRIVED = 'ARRIVED',
  DIVERTED = 'DIVERTED'
}
```

**Response:**
```typescript
interface FlightListResponse {
  flights: Flight[];
  metadata: {
    page: number;
    limit: number;
    total: number;
    hasMore: boolean;
  };
}

interface Flight {
  id: string;
  tripId: string;
  airline: string;
  flightNumber: string;
  confirmationNumber?: string;
  departureAirport: string;
  arrivalAirport: string;
  departureTime: string;             // ISO 8601 datetime
  arrivalTime: string;               // ISO 8601 datetime
  departureTerminal?: string;
  arrivalTerminal?: string;
  departureGate?: string;
  arrivalGate?: string;
  seatNumber?: string;
  ticketNumber?: string;
  status: FlightStatus;
  boardingPassUrl?: string;
  ticketUrl?: string;
  cost?: number;
  currency?: string;
  additionalInfo?: {
    aircraft?: string;
    meal?: string;
    baggage?: string;
  };
  createdAt: string;
  updatedAt: string;
}
```

**Example:**
```bash
curl -X GET "https://api.tripsync.com/v2/flights?tripId=trip_123&status=SCHEDULED" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

#### POST /flights
Create a new flight booking.

**Request:**
```typescript
interface CreateFlightRequest {
  tripId: string;
  airline: string;
  flightNumber: string;
  confirmationNumber?: string;
  departureAirport: string;          // IATA code
  arrivalAirport: string;            // IATA code
  departureTime: string;             // ISO 8601 datetime
  arrivalTime: string;               // ISO 8601 datetime
  departureTerminal?: string;
  arrivalTerminal?: string;
  seatNumber?: string;
  ticketNumber?: string;
  cost?: number;
  currency?: string;
  additionalInfo?: {
    aircraft?: string;
    meal?: string;
    baggage?: string;
  };
}
```

**Response:**
```typescript
interface CreateFlightResponse {
  flight: Flight;
  suggestions?: {
    relatedFlights: Flight[];        // AI-powered connection suggestions
    alternativeRoutes: Route[];
  };
}
```

**Validation Rules:**
- `tripId`: Must be valid UUID and user must have access to trip
- `departureTime`: Must be valid ISO 8601 datetime
- `arrivalTime`: Must be after departureTime
- `departureAirport`/`arrivalAirport`: Must be valid IATA codes (3-4 characters)
- `cost`: Must be positive number if provided
- `currency`: Must be valid ISO 4217 currency code

#### GET /flights/{id}
Get detailed flight information.

**Response:** `Flight` object with full details

#### PUT /flights/{id}
Update flight details.

**Request:** Partial<CreateFlightRequest> with version for optimistic locking

#### DELETE /flights/{id}
Delete a flight booking.

**Query Parameters:**
- `reason`: Optional cancellation reason

---

### Transportation Management API

Manage ground transportation including trains, buses, car rentals, and rideshares.

#### GET /transportation
List transportation bookings for a specific trip.

**Query Parameters:**
```typescript
interface TransportationListParams {
  tripId: string;                    // Required - UUID of the trip
  type?: TransportationType;
  status?: TransportationStatus;
  departureLocation?: string;
  page?: number;
  limit?: number;
}

enum TransportationType {
  BUS = 'BUS',
  TRAIN = 'TRAIN',
  CAR_RENTAL = 'CAR_RENTAL',
  TAXI = 'TAXI',
  RIDESHARE = 'RIDESHARE',
  METRO = 'METRO',
  FERRY = 'FERRY',
  WALKING = 'WALKING',
  CYCLING = 'CYCLING',
  OTHER = 'OTHER'
}

enum TransportationStatus {
  BOOKED = 'BOOKED',
  CONFIRMED = 'CONFIRMED',
  IN_TRANSIT = 'IN_TRANSIT',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
  REFUNDED = 'REFUNDED'
}
```

**Response:**
```typescript
interface TransportationListResponse {
  transportation: Transportation[];
  metadata: {
    page: number;
    limit: number;
    total: number;
    hasMore: boolean;
  };
}

interface Transportation {
  id: string;
  tripId: string;
  type: TransportationType;
  provider?: string;
  serviceName?: string;
  confirmationNumber?: string;
  departureLocation: string;
  arrivalLocation: string;
  departureAddress?: string;
  arrivalAddress?: string;
  departureTime: string;             // ISO 8601 datetime
  arrivalTime: string;               // ISO 8601 datetime
  duration?: number;                 // Duration in minutes
  cost?: number;
  currency?: string;
  status: TransportationStatus;
  ticketUrl?: string;
  vehicleInfo?: {
    license?: string;
    make?: string;
    model?: string;
    color?: string;
    trainNumber?: string;
    carNumber?: string;
    seatNumber?: string;
  };
  driverInfo?: {
    name?: string;
    phone?: string;
    photo?: string;
  };
  notes?: string;
  createdAt: string;
  updatedAt: string;
}
```

#### POST /transportation
Create a new transportation booking.

**Request:**
```typescript
interface CreateTransportationRequest {
  tripId: string;
  type: TransportationType;
  provider?: string;
  serviceName?: string;
  confirmationNumber?: string;
  departureLocation: string;
  arrivalLocation: string;
  departureAddress?: string;
  arrivalAddress?: string;
  departureTime: string;
  arrivalTime: string;
  cost?: number;
  currency?: string;
  vehicleInfo?: {
    license?: string;
    make?: string;
    model?: string;
    color?: string;
  };
  notes?: string;
}
```

#### GET /transportation/{id}
Get detailed transportation information.

#### PUT /transportation/{id}
Update transportation details.

#### DELETE /transportation/{id}
Delete a transportation booking.

---

### Accommodation Management API

Manage hotel bookings, Airbnb reservations, and other accommodation types.

#### GET /accommodations
List accommodations for a specific trip.

**Query Parameters:**
```typescript
interface AccommodationListParams {
  tripId: string;                    // Required - UUID of the trip
  type?: AccommodationType;
  city?: string;
  status?: AccommodationStatus;
  checkInDate?: string;              // ISO 8601 date
  checkOutDate?: string;             // ISO 8601 date
  page?: number;
  limit?: number;
}

enum AccommodationType {
  HOTEL = 'HOTEL',
  MOTEL = 'MOTEL',
  RESORT = 'RESORT',
  AIRBNB = 'AIRBNB',
  HOSTEL = 'HOSTEL',
  GUESTHOUSE = 'GUESTHOUSE',
  APARTMENT = 'APARTMENT',
  VILLA = 'VILLA',
  CAMPING = 'CAMPING',
  OTHER = 'OTHER'
}

enum AccommodationStatus {
  BOOKED = 'BOOKED',
  CONFIRMED = 'CONFIRMED',
  CHECKED_IN = 'CHECKED_IN',
  CHECKED_OUT = 'CHECKED_OUT',
  CANCELLED = 'CANCELLED',
  REFUNDED = 'REFUNDED'
}
```

**Response:**
```typescript
interface AccommodationListResponse {
  accommodations: Accommodation[];
  metadata: {
    page: number;
    limit: number;
    total: number;
    hasMore: boolean;
  };
}

interface Accommodation {
  id: string;
  tripId: string;
  name: string;
  type: AccommodationType;
  confirmationNumber?: string;
  address: string;
  city: string;
  country: string;
  locationLat?: number;
  locationLng?: number;
  checkInDate: string;               // ISO 8601 datetime
  checkOutDate: string;              // ISO 8601 datetime
  checkInTime?: string;              // HH:MM format
  checkOutTime?: string;             // HH:MM format
  roomType?: string;
  roomNumber?: string;
  guestCount: number;
  costPerNight?: number;
  totalCost?: number;
  currency?: string;
  contactPhone?: string;
  contactEmail?: string;
  bookingUrl?: string;
  status: AccommodationStatus;
  amenities?: string[];
  specialRequests?: string;
  rating?: number;                   // 0.0 to 5.0
  cancellationPolicy?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}
```

#### POST /accommodations
Create a new accommodation booking.

**Request:**
```typescript
interface CreateAccommodationRequest {
  tripId: string;
  name: string;
  type: AccommodationType;
  confirmationNumber?: string;
  address: string;
  city: string;
  country: string;
  locationLat?: number;              // -90 to 90
  locationLng?: number;              // -180 to 180
  checkInDate: string;
  checkOutDate: string;
  checkInTime?: string;
  checkOutTime?: string;
  roomType?: string;
  guestCount: number;
  costPerNight?: number;
  totalCost?: number;
  currency?: string;
  contactPhone?: string;
  contactEmail?: string;
  amenities?: string[];
  specialRequests?: string;
  rating?: number;
  cancellationPolicy?: string;
  notes?: string;
}
```

**Validation Rules:**
- `checkInDate`: Must be valid ISO 8601 datetime
- `checkOutDate`: Must be after checkInDate
- `locationLat`: Must be between -90 and 90 if provided
- `locationLng`: Must be between -180 and 180 if provided
- `guestCount`: Must be positive integer
- `costPerNight`/`totalCost`: Must be positive numbers if provided
- `rating`: Must be between 0.0 and 5.0 if provided
- `contactEmail`: Must be valid email format if provided

#### GET /accommodations/{id}
Get detailed accommodation information.

#### PUT /accommodations/{id}
Update accommodation details.

#### DELETE /accommodations/{id}
Delete an accommodation booking.

---

### Enhanced Trip Integration

The existing Trip API has been enhanced to include travel logistics data:

#### GET /trips/{id}
Enhanced response now includes comprehensive travel logistics:

```typescript
interface EnhancedTrip extends Trip {
  flights: Flight[];
  transportation: Transportation[];
  accommodations: Accommodation[];
  travelStatistics: {
    totalFlights: number;
    totalTransportation: number;
    totalAccommodations: number;
    totalTravelCost: {
      amount: number;
      currency: string;
    };
    upcomingDepartures: {
      flights: Flight[];
      transportation: Transportation[];
    };
  };
}
```

---

### Travel Logistics WebSocket Events

Real-time updates for travel logistics:

**flight:status_changed**
```typescript
socket.on('flight:status_changed', (data: {
  flightId: string;
  tripId: string;
  oldStatus: FlightStatus;
  newStatus: FlightStatus;
  delay?: number;                    // Minutes
  newGate?: string;
  message?: string;
}) => {
  // Handle flight status update
});
```

**transportation:updated**
```typescript
socket.on('transportation:updated', (data: {
  transportationId: string;
  tripId: string;
  changes: Partial<Transportation>;
  updatedBy: string;
}) => {
  // Handle transportation update
});
```

**accommodation:confirmed**
```typescript
socket.on('accommodation:confirmed', (data: {
  accommodationId: string;
  tripId: string;
  accommodation: Accommodation;
  confirmationDetails: {
    roomNumber?: string;
    checkInInstructions?: string;
    contactInfo?: ContactInfo;
  };
}) => {
  // Handle accommodation confirmation
});
```

## Sync Service APIs

### REST Endpoints

#### POST /sync/push
Push local changes to server.

**Request:**
```typescript
interface PushRequest {
  deviceId: string;
  changes: ChangeSet[];
  lastSyncToken: string;
  vectorClock: VectorClock;
}
```

**Response:**
```typescript
interface PushResponse {
  accepted: string[]; // Change IDs that were accepted
  rejected: RejectedChange[];
  conflicts: Conflict[];
  syncToken: string;
  serverVectorClock: VectorClock;
}
```

#### POST /sync/pull
Pull remote changes from server.

**Request:**
```typescript
interface PullRequest {
  deviceId: string;
  lastSyncToken: string;
  collections?: string[]; // Specific collections to sync
  filter?: SyncFilter;
}
```

**Response:**
```typescript
interface PullResponse {
  changes: ChangeSet[];
  deletions: string[];
  syncToken: string;
  hasMore: boolean;
  vectorClock: VectorClock;
}
```

#### POST /sync/resolve
Resolve sync conflicts.

**Request:**
```typescript
interface ResolveConflictRequest {
  conflictId: string;
  resolution: 'local' | 'remote' | 'merge' | 'custom';
  customResolution?: any;
}
```

**Response:**
```typescript
interface ResolveConflictResponse {
  resolved: boolean;
  appliedChanges: Change[];
  remainingConflicts: Conflict[];
}
```

### WebSocket API

#### Connection
```typescript
// Connect with authentication
const socket = io('wss://realtime.tripsync.com', {
  auth: {
    token: 'jwt_token'
  },
  query: {
    deviceId: 'device_uuid'
  }
});
```

#### Events

**sync:changes**
```typescript
socket.on('sync:changes', (data: {
  changes: Change[];
  vectorClock: VectorClock;
  source: string;
}) => {
  // Handle incoming changes
});
```

**sync:conflict**
```typescript
socket.on('sync:conflict', (data: {
  conflict: Conflict;
  suggestedResolution: Resolution;
}) => {
  // Handle conflict
});
```

## User Service APIs

### REST Endpoints

#### GET /users/profile
Get current user profile.

**Response:**
```typescript
interface UserProfile {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  displayName?: string;
  avatar?: string;
  bio?: string;
  phoneNumber?: string;
  preferences: UserPreferences;
  statistics: {
    tripsCreated: number;
    tripsJoined: number;
    countriesVisited: number;
    totalDistance: number;
  };
  badges: Badge[];
  createdAt: string;
  updatedAt: string;
}
```

#### PUT /users/profile
Update user profile.

**Request:**
```typescript
interface UpdateProfileRequest {
  firstName?: string;
  lastName?: string;
  displayName?: string;
  bio?: string;
  phoneNumber?: string;
  avatar?: string; // Base64 or URL
}
```

**Response:**
```typescript
interface UpdateProfileResponse {
  profile: UserProfile;
  validationErrors?: ValidationError[];
}
```

#### GET /users/preferences
Get user preferences.

**Response:**
```typescript
interface UserPreferences {
  language: string;
  timezone: string;
  currency: string;
  dateFormat: string;
  notifications: {
    email: NotificationSettings;
    push: NotificationSettings;
    sms: NotificationSettings;
  };
  privacy: {
    profileVisibility: 'public' | 'friends' | 'private';
    showEmail: boolean;
    showPhone: boolean;
    allowInvites: boolean;
  };
  accessibility: {
    highContrast: boolean;
    largeText: boolean;
    reduceMotion: boolean;
    screenReader: boolean;
  };
}
```

#### PUT /users/preferences
Update user preferences.

**Request:** Partial<UserPreferences>

**Response:**
```typescript
interface UpdatePreferencesResponse {
  preferences: UserPreferences;
  applied: string[]; // List of applied preference keys
}
```

#### GET /users/search
Search for users.

**Query Parameters:**
```typescript
interface UserSearchParams {
  q: string;          // Search query
  limit?: number;     // Max results
  offset?: number;    // Pagination offset
  context?: 'invite' | 'friends' | 'global';
}
```

**Response:**
```typescript
interface UserSearchResponse {
  users: UserSearchResult[];
  total: number;
  hasMore: boolean;
}

interface UserSearchResult {
  id: string;
  displayName: string;
  avatar?: string;
  mutualTrips?: number;
  isFriend: boolean;
}
```

## Notification Service APIs

### REST Endpoints

#### GET /notifications
Get user notifications.

**Query Parameters:**
```typescript
interface NotificationParams {
  status?: 'unread' | 'read' | 'all';
  type?: NotificationType;
  limit?: number;
  offset?: number;
}
```

**Response:**
```typescript
interface NotificationListResponse {
  notifications: Notification[];
  unreadCount: number;
  total: number;
  hasMore: boolean;
}

interface Notification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  data?: any;
  actionUrl?: string;
  actions?: NotificationAction[];
  read: boolean;
  createdAt: string;
  expiresAt?: string;
}
```

#### POST /notifications/mark-read
Mark notifications as read.

**Request:**
```typescript
interface MarkReadRequest {
  notificationIds: string[];
  markAll?: boolean;
}
```

**Response:**
```typescript
interface MarkReadResponse {
  updated: number;
  unreadCount: number;
}
```

#### POST /notifications/subscribe
Subscribe to push notifications.

**Request:**
```typescript
interface SubscribeRequest {
  token: string;
  platform: 'ios' | 'android' | 'web';
  deviceId: string;
  deviceName?: string;
}
```

**Response:**
```typescript
interface SubscribeResponse {
  subscriptionId: string;
  topics: string[];
}
```

### WebSocket Events

**notification:new**
```typescript
socket.on('notification:new', (notification: Notification) => {
  // Handle new notification
});
```

**notification:update**
```typescript
socket.on('notification:update', (data: {
  notificationId: string;
  changes: Partial<Notification>;
}) => {
  // Handle notification update
});
```

## GraphQL Federation Schema

### Schema Definition

```graphql
# Root Schema
type Query {
  # User queries
  me: User
  user(id: ID!): User
  users(filter: UserFilter, pagination: PaginationInput): UserConnection
  
  # Trip queries
  trip(id: ID!): Trip
  trips(filter: TripFilter, pagination: PaginationInput): TripConnection
  myTrips(status: TripStatus): [Trip!]!
  
  # Activity queries
  activity(id: ID!): Activity
  activities(tripId: ID!, filter: ActivityFilter): [Activity!]!
  
  # Travel Logistics queries
  flight(id: ID!): Flight
  flights(tripId: ID!, filter: FlightFilter): [Flight!]!
  transportation(id: ID!): Transportation
  transportations(tripId: ID!, filter: TransportationFilter): [Transportation!]!
  accommodation(id: ID!): Accommodation
  accommodations(tripId: ID!, filter: AccommodationFilter): [Accommodation!]!
  
  # Search
  search(query: String!, type: SearchType): SearchResults
}

type Mutation {
  # Authentication
  login(input: LoginInput!): AuthPayload
  register(input: RegisterInput!): AuthPayload
  logout: Boolean
  refreshToken(token: String!): AuthPayload
  
  # Trip mutations
  createTrip(input: CreateTripInput!): Trip
  updateTrip(id: ID!, input: UpdateTripInput!): Trip
  deleteTrip(id: ID!): Boolean
  
  # Activity mutations
  addActivity(tripId: ID!, input: ActivityInput!): Activity
  updateActivity(id: ID!, input: UpdateActivityInput!): Activity
  deleteActivity(id: ID!): Boolean
  
  # Travel Logistics mutations
  addFlight(tripId: ID!, input: FlightInput!): Flight
  updateFlight(id: ID!, input: UpdateFlightInput!): Flight
  deleteFlight(id: ID!): Boolean
  addTransportation(tripId: ID!, input: TransportationInput!): Transportation
  updateTransportation(id: ID!, input: UpdateTransportationInput!): Transportation
  deleteTransportation(id: ID!): Boolean
  addAccommodation(tripId: ID!, input: AccommodationInput!): Accommodation
  updateAccommodation(id: ID!, input: UpdateAccommodationInput!): Accommodation
  deleteAccommodation(id: ID!): Boolean
  
  # Collaboration
  inviteToTrip(tripId: ID!, input: InviteInput!): Invitation
  acceptInvitation(token: String!): Trip
  removeParticipant(tripId: ID!, userId: ID!): Boolean
}

type Subscription {
  # Trip subscriptions
  tripUpdated(id: ID!): Trip
  tripDeleted(id: ID!): ID
  
  # Activity subscriptions
  activityAdded(tripId: ID!): Activity
  activityUpdated(tripId: ID!): Activity
  activityDeleted(tripId: ID!): ID
  
  # Travel Logistics subscriptions
  flightAdded(tripId: ID!): Flight
  flightUpdated(tripId: ID!): Flight
  flightStatusChanged(tripId: ID!): FlightStatusUpdate
  flightDeleted(tripId: ID!): ID
  transportationAdded(tripId: ID!): Transportation
  transportationUpdated(tripId: ID!): Transportation
  transportationDeleted(tripId: ID!): ID
  accommodationAdded(tripId: ID!): Accommodation
  accommodationUpdated(tripId: ID!): Accommodation
  accommodationConfirmed(tripId: ID!): AccommodationConfirmation
  accommodationDeleted(tripId: ID!): ID
  
  # Collaboration subscriptions
  participantJoined(tripId: ID!): Participant
  participantLeft(tripId: ID!): ID
  collaborationUpdate(tripId: ID!): CollaborationUpdate
  
  # Notification subscriptions
  notificationReceived: Notification
}
```

### Type Definitions

```graphql
type User @key(fields: "id") {
  id: ID!
  email: String!
  firstName: String!
  lastName: String!
  displayName: String
  avatar: String
  bio: String
  trips: [Trip!]! @resolver
  notifications: [Notification!]! @resolver
  preferences: UserPreferences
  statistics: UserStatistics
  createdAt: DateTime!
  updatedAt: DateTime!
}

type Trip @key(fields: "id") {
  id: ID!
  title: String!
  description: String
  startDate: Date!
  endDate: Date!
  destination: Destination!
  status: TripStatus!
  privacy: Privacy!
  owner: User! @resolver
  participants: [Participant!]!
  activities: [Activity!]!
  flights: [Flight!]!
  transportation: [Transportation!]!
  accommodations: [Accommodation!]!
  budget: Budget
  documents: [Document!]!
  photos: [Photo!]!
  tags: [String!]!
  settings: TripSettings!
  statistics: TripStatistics
  createdAt: DateTime!
  updatedAt: DateTime!
  version: Int!
}

type Activity {
  id: ID!
  trip: Trip!
  title: String!
  description: String
  type: ActivityType!
  date: Date!
  startTime: Time
  endTime: Time
  location: Location!
  cost: Money
  booking: BookingInfo
  participants: [User!]!
  votes: [Vote!]!
  comments: [Comment!]!
  attachments: [Attachment!]!
  status: ActivityStatus!
  createdBy: User!
  createdAt: DateTime!
  updatedAt: DateTime!
}

# Travel Logistics Types
type Flight {
  id: ID!
  trip: Trip!
  airline: String!
  flightNumber: String!
  confirmationNumber: String
  departureAirport: String!      # IATA code
  arrivalAirport: String!        # IATA code
  departureTime: DateTime!
  arrivalTime: DateTime!
  departureTerminal: String
  arrivalTerminal: String
  departureGate: String
  arrivalGate: String
  seatNumber: String
  ticketNumber: String
  status: FlightStatus!
  boardingPassUrl: String
  ticketUrl: String
  cost: Money
  additionalInfo: FlightAdditionalInfo
  createdBy: User!
  createdAt: DateTime!
  updatedAt: DateTime!
}

type Transportation {
  id: ID!
  trip: Trip!
  type: TransportationType!
  provider: String
  serviceName: String
  confirmationNumber: String
  departureLocation: String!
  arrivalLocation: String!
  departureAddress: String
  arrivalAddress: String
  departureTime: DateTime!
  arrivalTime: DateTime!
  duration: Int                  # Duration in minutes
  cost: Money
  status: TransportationStatus!
  ticketUrl: String
  vehicleInfo: VehicleInfo
  driverInfo: DriverInfo
  notes: String
  createdBy: User!
  createdAt: DateTime!
  updatedAt: DateTime!
}

type Accommodation {
  id: ID!
  trip: Trip!
  name: String!
  type: AccommodationType!
  confirmationNumber: String
  address: String!
  city: String!
  country: String!
  location: Coordinates
  checkInDate: DateTime!
  checkOutDate: DateTime!
  checkInTime: String            # HH:MM format
  checkOutTime: String           # HH:MM format
  roomType: String
  roomNumber: String
  guestCount: Int!
  costPerNight: Money
  totalCost: Money
  contactPhone: String
  contactEmail: String
  bookingUrl: String
  status: AccommodationStatus!
  amenities: [String!]!
  specialRequests: String
  rating: Float                  # 0.0 to 5.0
  cancellationPolicy: String
  notes: String
  createdBy: User!
  createdAt: DateTime!
  updatedAt: DateTime!
}

# Supporting Types
type FlightAdditionalInfo {
  aircraft: String
  meal: String
  baggage: String
}

type VehicleInfo {
  license: String
  make: String
  model: String
  color: String
  trainNumber: String
  carNumber: String
  seatNumber: String
}

type DriverInfo {
  name: String
  phone: String
  photo: String
}

# Subscription Event Types
type FlightStatusUpdate {
  flightId: ID!
  oldStatus: FlightStatus!
  newStatus: FlightStatus!
  delay: Int                     # Minutes
  newGate: String
  message: String
}

type AccommodationConfirmation {
  accommodationId: ID!
  accommodation: Accommodation!
  roomNumber: String
  checkInInstructions: String
  contactInfo: ContactInfo
}

type ContactInfo {
  phone: String
  email: String
  address: String
}

# Complex Types
type Destination {
  name: String!
  country: String!
  region: String
  coordinates: Coordinates
  timezone: String!
  weather: Weather @resolver
  localInfo: LocalInfo @resolver
}

type Coordinates {
  latitude: Float!
  longitude: Float!
}

type Money {
  amount: Float!
  currency: String!
}

type Budget {
  total: Money!
  spent: Money!
  remaining: Money!
  categories: [BudgetCategory!]!
  perPerson: Money
}

# Input Types
input CreateTripInput {
  title: String!
  description: String
  startDate: Date!
  endDate: Date!
  destination: DestinationInput!
  privacy: Privacy
  tags: [String!]
  settings: TripSettingsInput
}

input ActivityInput {
  title: String!
  description: String
  type: ActivityType!
  date: Date!
  startTime: Time
  endTime: Time
  location: LocationInput!
  cost: MoneyInput
  bookingRequired: Boolean
  bookingUrl: String
  maxParticipants: Int
}

# Travel Logistics Input Types
input FlightInput {
  airline: String!
  flightNumber: String!
  confirmationNumber: String
  departureAirport: String!      # IATA code
  arrivalAirport: String!        # IATA code
  departureTime: DateTime!
  arrivalTime: DateTime!
  departureTerminal: String
  arrivalTerminal: String
  seatNumber: String
  ticketNumber: String
  cost: MoneyInput
  additionalInfo: FlightAdditionalInfoInput
}

input UpdateFlightInput {
  airline: String
  flightNumber: String
  confirmationNumber: String
  departureAirport: String
  arrivalAirport: String
  departureTime: DateTime
  arrivalTime: DateTime
  departureTerminal: String
  arrivalTerminal: String
  departureGate: String
  arrivalGate: String
  seatNumber: String
  ticketNumber: String
  status: FlightStatus
  cost: MoneyInput
  additionalInfo: FlightAdditionalInfoInput
}

input TransportationInput {
  type: TransportationType!
  provider: String
  serviceName: String
  confirmationNumber: String
  departureLocation: String!
  arrivalLocation: String!
  departureAddress: String
  arrivalAddress: String
  departureTime: DateTime!
  arrivalTime: DateTime!
  cost: MoneyInput
  vehicleInfo: VehicleInfoInput
  notes: String
}

input UpdateTransportationInput {
  type: TransportationType
  provider: String
  serviceName: String
  confirmationNumber: String
  departureLocation: String
  arrivalLocation: String
  departureAddress: String
  arrivalAddress: String
  departureTime: DateTime
  arrivalTime: DateTime
  duration: Int
  cost: MoneyInput
  status: TransportationStatus
  vehicleInfo: VehicleInfoInput
  driverInfo: DriverInfoInput
  notes: String
}

input AccommodationInput {
  name: String!
  type: AccommodationType!
  confirmationNumber: String
  address: String!
  city: String!
  country: String!
  location: CoordinatesInput
  checkInDate: DateTime!
  checkOutDate: DateTime!
  checkInTime: String
  checkOutTime: String
  roomType: String
  guestCount: Int!
  costPerNight: MoneyInput
  totalCost: MoneyInput
  contactPhone: String
  contactEmail: String
  amenities: [String!]
  specialRequests: String
  rating: Float
  cancellationPolicy: String
  notes: String
}

input UpdateAccommodationInput {
  name: String
  type: AccommodationType
  confirmationNumber: String
  address: String
  city: String
  country: String
  location: CoordinatesInput
  checkInDate: DateTime
  checkOutDate: DateTime
  checkInTime: String
  checkOutTime: String
  roomType: String
  roomNumber: String
  guestCount: Int
  costPerNight: MoneyInput
  totalCost: MoneyInput
  contactPhone: String
  contactEmail: String
  bookingUrl: String
  status: AccommodationStatus
  amenities: [String!]
  specialRequests: String
  rating: Float
  cancellationPolicy: String
  notes: String
}

# Supporting Input Types
input FlightAdditionalInfoInput {
  aircraft: String
  meal: String
  baggage: String
}

input VehicleInfoInput {
  license: String
  make: String
  model: String
  color: String
  trainNumber: String
  carNumber: String
  seatNumber: String
}

input DriverInfoInput {
  name: String
  phone: String
  photo: String
}

input CoordinatesInput {
  latitude: Float!
  longitude: Float!
}

# Filter Input Types
input FlightFilter {
  status: FlightStatus
  departureAirport: String
  arrivalAirport: String
  dateRange: DateRangeInput
}

input TransportationFilter {
  type: TransportationType
  status: TransportationStatus
  departureLocation: String
  dateRange: DateRangeInput
}

input AccommodationFilter {
  type: AccommodationType
  status: AccommodationStatus
  city: String
  dateRange: DateRangeInput
}

input DateRangeInput {
  from: Date
  to: Date
}

# Enums
enum TripStatus {
  PLANNING
  CONFIRMED
  ACTIVE
  COMPLETED
  CANCELLED
}

enum Privacy {
  PRIVATE
  SHARED
  PUBLIC
}

enum ActivityType {
  SIGHTSEEING
  DINING
  ADVENTURE
  CULTURAL
  SHOPPING
  RELAXATION
  TRANSPORTATION
  ACCOMMODATION
  CUSTOM
}

# Travel Logistics Enums
enum FlightStatus {
  SCHEDULED
  DELAYED
  CANCELLED
  BOARDING
  DEPARTED
  ARRIVED
  DIVERTED
}

enum TransportationType {
  BUS
  TRAIN
  CAR_RENTAL
  TAXI
  RIDESHARE
  METRO
  FERRY
  WALKING
  CYCLING
  OTHER
}

enum TransportationStatus {
  BOOKED
  CONFIRMED
  IN_TRANSIT
  COMPLETED
  CANCELLED
  REFUNDED
}

enum AccommodationType {
  HOTEL
  MOTEL
  RESORT
  AIRBNB
  HOSTEL
  GUESTHOUSE
  APARTMENT
  VILLA
  CAMPING
  OTHER
}

enum AccommodationStatus {
  BOOKED
  CONFIRMED
  CHECKED_IN
  CHECKED_OUT
  CANCELLED
  REFUNDED
}

# Pagination
type TripConnection {
  edges: [TripEdge!]!
  pageInfo: PageInfo!
  totalCount: Int!
}

type TripEdge {
  node: Trip!
  cursor: String!
}

type PageInfo {
  hasNextPage: Boolean!
  hasPreviousPage: Boolean!
  startCursor: String
  endCursor: String
}
```

### Federation Configuration

```graphql
# Auth Service Schema Extension
extend type User @key(fields: "id") {
  id: ID! @external
  email: String! @external
  sessions: [Session!]! @requires(fields: "email")
  securitySettings: SecuritySettings!
}

type Session {
  id: ID!
  deviceId: String!
  deviceName: String
  ipAddress: String!
  userAgent: String!
  lastActive: DateTime!
  createdAt: DateTime!
}

# Trip Service Schema Extension
extend type Trip @key(fields: "id") {
  id: ID! @external
  collaborationSession: CollaborationSession @resolver
  realtimeUpdates: Boolean!
}

type CollaborationSession {
  id: ID!
  participants: [CollaboratorPresence!]!
  activeEdits: [ActiveEdit!]!
  lastSync: DateTime!
}
```

## WebSocket Events

### Connection Management

```typescript
// Client connection
const socket = io('wss://realtime.tripsync.com', {
  auth: { token: 'jwt_token' },
  transports: ['websocket'],
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionAttempts: 5
});

// Connection events
socket.on('connect', () => {
  console.log('Connected with ID:', socket.id);
});

socket.on('disconnect', (reason) => {
  console.log('Disconnected:', reason);
});

socket.on('error', (error) => {
  console.error('Socket error:', error);
});
```

### Trip Collaboration Events

**join-trip**
```typescript
socket.emit('join-trip', {
  tripId: 'trip_123',
  participantId: 'user_456'
});
```

**trip-update**
```typescript
socket.on('trip-update', (data: {
  tripId: string;
  changes: Change[];
  updatedBy: string;
  timestamp: string;
}) => {
  // Handle trip updates
});
```

**participant-cursor**
```typescript
socket.on('participant-cursor', (data: {
  participantId: string;
  cursor: {
    x: number;
    y: number;
    element?: string;
  };
}) => {
  // Show participant cursor
});
```

**participant-selection**
```typescript
socket.on('participant-selection', (data: {
  participantId: string;
  selection: {
    start: number;
    end: number;
    element: string;
  };
}) => {
  // Show participant selection
});
```

### Activity Events

**activity-added**
```typescript
socket.on('activity-added', (data: {
  tripId: string;
  activity: Activity;
  addedBy: string;
}) => {
  // Handle new activity
});
```

**activity-voted**
```typescript
socket.on('activity-voted', (data: {
  activityId: string;
  vote: Vote;
  currentVotes: VoteSummary;
}) => {
  // Update vote display
});
```

### Notification Events

**notification**
```typescript
socket.on('notification', (data: {
  type: NotificationType;
  title: string;
  message: string;
  data?: any;
  priority: 'low' | 'normal' | 'high';
}) => {
  // Display notification
});
```

## Error Handling

### Error Response Format

```typescript
interface ErrorResponse {
  error: {
    code: string;
    message: string;
    details?: any;
    timestamp: string;
    path: string;
    requestId: string;
    retryAfter?: number; // For rate limiting
  };
}
```

### Error Codes

```typescript
enum ErrorCode {
  // Authentication errors (401)
  UNAUTHORIZED = 'UNAUTHORIZED',
  TOKEN_EXPIRED = 'TOKEN_EXPIRED',
  TOKEN_INVALID = 'TOKEN_INVALID',
  MFA_REQUIRED = 'MFA_REQUIRED',
  
  // Authorization errors (403)
  FORBIDDEN = 'FORBIDDEN',
  INSUFFICIENT_PERMISSIONS = 'INSUFFICIENT_PERMISSIONS',
  ACCOUNT_SUSPENDED = 'ACCOUNT_SUSPENDED',
  
  // Client errors (400)
  BAD_REQUEST = 'BAD_REQUEST',
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  DUPLICATE_RESOURCE = 'DUPLICATE_RESOURCE',
  INVALID_INPUT = 'INVALID_INPUT',
  
  // Not found errors (404)
  NOT_FOUND = 'NOT_FOUND',
  RESOURCE_NOT_FOUND = 'RESOURCE_NOT_FOUND',
  ENDPOINT_NOT_FOUND = 'ENDPOINT_NOT_FOUND',
  
  // Conflict errors (409)
  CONFLICT = 'CONFLICT',
  VERSION_MISMATCH = 'VERSION_MISMATCH',
  DUPLICATE_REQUEST = 'DUPLICATE_REQUEST',
  
  // Rate limiting (429)
  RATE_LIMITED = 'RATE_LIMITED',
  QUOTA_EXCEEDED = 'QUOTA_EXCEEDED',
  
  // Server errors (500)
  INTERNAL_ERROR = 'INTERNAL_ERROR',
  DATABASE_ERROR = 'DATABASE_ERROR',
  SERVICE_UNAVAILABLE = 'SERVICE_UNAVAILABLE',
  TIMEOUT = 'TIMEOUT'
}
```

### Error Examples

**Validation Error:**
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid input data",
    "details": {
      "fields": [
        {
          "field": "email",
          "message": "Invalid email format",
          "value": "invalid-email"
        },
        {
          "field": "password",
          "message": "Password must be at least 8 characters",
          "value": null
        }
      ]
    },
    "timestamp": "2024-01-15T10:30:00Z",
    "path": "/auth/register",
    "requestId": "req_abc123"
  }
}
```

**Rate Limit Error:**
```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many requests",
    "details": {
      "limit": 100,
      "remaining": 0,
      "resetAt": "2024-01-15T11:00:00Z"
    },
    "retryAfter": 1800,
    "timestamp": "2024-01-15T10:30:00Z",
    "path": "/trips",
    "requestId": "req_xyz789"
  }
}
```

## Rate Limiting

### Rate Limit Headers

```http
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 45
X-RateLimit-Reset: 1642255200
X-RateLimit-Policy: 100;w=3600
```

### Rate Limit Tiers

```typescript
interface RateLimitTier {
  tier: 'free' | 'basic' | 'pro' | 'enterprise';
  limits: {
    requestsPerHour: number;
    requestsPerMinute: number;
    burstLimit: number;
    concurrentRequests: number;
  };
  endpoints: {
    [endpoint: string]: {
      requestsPerHour: number;
      requestsPerMinute: number;
    };
  };
}

const rateLimits: Record<string, RateLimitTier> = {
  free: {
    tier: 'free',
    limits: {
      requestsPerHour: 1000,
      requestsPerMinute: 50,
      burstLimit: 10,
      concurrentRequests: 5
    },
    endpoints: {
      '/trips': { requestsPerHour: 100, requestsPerMinute: 10 },
      '/sync/*': { requestsPerHour: 500, requestsPerMinute: 30 }
    }
  },
  pro: {
    tier: 'pro',
    limits: {
      requestsPerHour: 10000,
      requestsPerMinute: 500,
      burstLimit: 50,
      concurrentRequests: 20
    },
    endpoints: {
      '/trips': { requestsPerHour: 1000, requestsPerMinute: 100 },
      '/sync/*': { requestsPerHour: 5000, requestsPerMinute: 300 }
    }
  }
};
```

## API Versioning

### Versioning Strategy

- **URL Path Versioning**: `/v2/resource`
- **Header Versioning**: `X-API-Version: 2.0`
- **Accept Header**: `Accept: application/vnd.tripsync.v2+json`

### Version Deprecation

```typescript
interface VersionInfo {
  version: string;
  status: 'current' | 'deprecated' | 'sunset';
  deprecatedAt?: string;
  sunsetAt?: string;
  migrationGuide?: string;
}

const apiVersions: VersionInfo[] = [
  {
    version: 'v2',
    status: 'current'
  },
  {
    version: 'v1',
    status: 'deprecated',
    deprecatedAt: '2024-01-01',
    sunsetAt: '2024-07-01',
    migrationGuide: 'https://docs.tripsync.com/migration/v1-to-v2'
  }
];
```

### Deprecation Headers

```http
Deprecation: Mon, 01 Jan 2024 00:00:00 GMT
Sunset: Mon, 01 Jul 2024 00:00:00 GMT
Link: <https://docs.tripsync.com/migration/v1-to-v2>; rel="deprecation"
```

## SDK Examples

### JavaScript/TypeScript SDK

```typescript
import { TripSyncClient } from '@tripsync/sdk';

const client = new TripSyncClient({
  apiKey: 'your_api_key',
  environment: 'production',
  version: 'v2'
});

// Authentication
const { user, tokens } = await client.auth.login({
  email: 'user@example.com',
  password: 'password'
});

client.setAccessToken(tokens.accessToken);

// Create a trip
const trip = await client.trips.create({
  title: 'Summer Vacation',
  startDate: '2024-07-01',
  endDate: '2024-07-15',
  destination: {
    name: 'Paris',
    country: 'France'
  }
});

// Real-time updates
client.realtime.on('trip-update', (data) => {
  console.log('Trip updated:', data);
});

client.realtime.joinTrip(trip.id);
```

### Mobile SDK (React Native)

```typescript
import TripSync from '@tripsync/react-native';

// Initialize
await TripSync.initialize({
  apiKey: 'your_api_key',
  enableOfflineSync: true,
  enablePushNotifications: true
});

// Offline-first sync
const syncManager = TripSync.getSyncManager();

syncManager.on('sync:complete', (result) => {
  console.log('Sync completed:', result);
});

// Auto-sync when online
syncManager.enableAutoSync({
  interval: 30000, // 30 seconds
  wifiOnly: false
});
```

## Testing

### API Testing with Postman

```json
{
  "info": {
    "name": "TripSync API v2",
    "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"
  },
  "auth": {
    "type": "bearer",
    "bearer": [{
      "key": "token",
      "value": "{{access_token}}",
      "type": "string"
    }]
  },
  "variable": [
    {
      "key": "base_url",
      "value": "https://api.tripsync.com/v2"
    },
    {
      "key": "access_token",
      "value": ""
    }
  ]
}
```

### cURL Examples

```bash
# Login
curl -X POST https://api.tripsync.com/v2/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"user@example.com","password":"password"}'

# Create Trip
curl -X POST https://api.tripsync.com/v2/trips \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Weekend Getaway",
    "startDate": "2024-03-01",
    "endDate": "2024-03-03",
    "destination": {
      "name": "New York",
      "country": "USA"
    }
  }'

# GraphQL Query
curl -X POST https://api.tripsync.com/graphql \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "query": "{ me { id email trips { title status } } }"
  }'
```