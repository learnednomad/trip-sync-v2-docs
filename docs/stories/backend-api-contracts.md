# Backend API Contract Specifications

## Overview
API contracts based on the mobile app's existing expectations from `/trip-sync-mobile-v2/src/api/` implementations.

---

## Authentication Contracts

### POST /api/v2/auth/signup
**Request:**
```typescript
interface SignupRequest {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  username?: string;
}
```

**Response:**
```typescript
interface SignupResponse {
  user: {
    id: string;
    email: string;
    username: string | null;
    firstName: string;
    lastName: string;
    avatarUrl: string | null;
    createdAt: string;
  };
  session: {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    expiresAt: number;
  };
}
```

**Error Responses:**
```typescript
// 400 - Validation Error
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid input data",
    "details": {
      "email": "Email already exists",
      "password": "Password must be at least 8 characters"
    }
  }
}

// 409 - Conflict
{
  "error": {
    "code": "USER_EXISTS",
    "message": "User with this email already exists"
  }
}
```

### POST /api/v2/auth/login
**Request:**
```typescript
interface LoginRequest {
  email: string;
  password: string;
  deviceInfo?: {
    platform: 'ios' | 'android' | 'web';
    deviceId: string;
    appVersion: string;
  };
}
```

**Response:**
```typescript
interface LoginResponse {
  user: User;
  session: Session;
  requiresMfa?: boolean;
  mfaChallenge?: {
    challengeId: string;
    methods: ('totp' | 'sms')[];
  };
}
```

### POST /api/v2/auth/refresh
**Request:**
```typescript
interface RefreshRequest {
  refreshToken: string;
}
```

**Response:**
```typescript
interface RefreshResponse {
  session: {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    expiresAt: number;
  };
}
```

### POST /api/v2/auth/logout
**Request:**
```typescript
interface LogoutRequest {
  refreshToken?: string;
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

### POST /api/v2/auth/oauth/:provider
**Request:**
```typescript
interface OAuthRequest {
  provider: 'google' | 'apple' | 'facebook';
  idToken?: string;  // For Apple/Google
  accessToken?: string;  // For Facebook
  userData?: {
    email: string;
    firstName?: string;
    lastName?: string;
  };
}
```

**Response:**
```typescript
// Same as LoginResponse
```

---

## Trip Management Contracts

### GET /api/v2/trips
**Query Parameters:**
```typescript
interface TripListQuery {
  page?: number;        // Default: 1
  limit?: number;       // Default: 20, Max: 100
  status?: TripStatus;  // 'planning' | 'confirmed' | 'in_progress' | 'completed'
  role?: ParticipantRole; // 'owner' | 'admin' | 'member' | 'viewer'
  search?: string;      // Search in name and destination
  sortBy?: 'startDate' | 'createdAt' | 'name';
  sortOrder?: 'asc' | 'desc';
  startDate?: string;   // ISO date
  endDate?: string;     // ISO date
}
```

**Response:**
```typescript
interface TripListResponse {
  data: TripSummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
  };
}

interface TripSummary {
  id: string;
  name: string;
  destination: string;
  startDate: string;
  endDate: string;
  coverImage: string | null;
  status: TripStatus;
  participantCount: number;
  myRole: ParticipantRole;
  unreadMessages: number;
  lastActivity: string;
}
```

### POST /api/v2/trips
**Request:**
```typescript
interface CreateTripRequest {
  name: string;
  description?: string;
  destination: string;
  startDate: string;  // ISO date
  endDate: string;    // ISO date
  coverImage?: string;
  isPrivate?: boolean;
  currency?: string;  // Default: 'USD'
  timezone?: string;  // Default: user's timezone
  participants?: {
    email: string;
    role: ParticipantRole;
  }[];
}
```

**Response:**
```typescript
interface CreateTripResponse {
  trip: Trip;
  invitations: {
    email: string;
    status: 'sent' | 'failed';
    error?: string;
  }[];
}

interface Trip {
  id: string;
  name: string;
  description: string | null;
  destination: string;
  startDate: string;
  endDate: string;
  coverImage: string | null;
  status: TripStatus;
  currency: string;
  timezone: string;
  shareCode: string;
  isPrivate: boolean;
  owner: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    avatarUrl: string | null;
  };
  participants: TripParticipant[];
  metadata: {
    totalExpenses: number;
    settledExpenses: number;
    myBalance: number;
    lastModified: string;
  };
  createdAt: string;
  updatedAt: string;
}
```

### GET /api/v2/trips/:id
**Response:**
```typescript
interface TripDetailResponse {
  trip: Trip;
  itinerary: ItineraryItem[];
  expenses: ExpenseSummary;
  activities: RecentActivity[];
}

interface ItineraryItem {
  id: string;
  tripId: string;
  type: 'flight' | 'accommodation' | 'activity' | 'transport' | 'meal' | 'other';
  title: string;
  description?: string;
  startTime: string;
  endTime?: string;
  location?: {
    name: string;
    address?: string;
    latitude?: number;
    longitude?: number;
  };
  attachments?: {
    id: string;
    type: 'document' | 'image' | 'link';
    url: string;
    name: string;
  }[];
  createdBy: string;
  createdAt: string;
}
```

### PUT /api/v2/trips/:id
**Request:**
```typescript
interface UpdateTripRequest {
  name?: string;
  description?: string;
  destination?: string;
  startDate?: string;
  endDate?: string;
  coverImage?: string;
  status?: TripStatus;
  isPrivate?: boolean;
  currency?: string;
  timezone?: string;
}
```

**Response:**
```typescript
interface UpdateTripResponse {
  trip: Trip;
  changes: {
    field: string;
    oldValue: any;
    newValue: any;
  }[];
}
```

### DELETE /api/v2/trips/:id
**Query Parameters:**
```typescript
interface DeleteTripQuery {
  permanent?: boolean;  // Default: false (soft delete)
}
```

**Response:**
```typescript
interface DeleteTripResponse {
  success: boolean;
  message: string;
  recoveryToken?: string;  // For soft deletes
  expiresAt?: string;      // Recovery expiration
}
```

---

## Participant Management Contracts

### GET /api/v2/trips/:id/participants
**Response:**
```typescript
interface ParticipantListResponse {
  participants: TripParticipant[];
  pending: PendingInvitation[];
}

interface TripParticipant {
  id: string;
  userId: string;
  tripId: string;
  role: ParticipantRole;
  status: 'pending' | 'accepted' | 'declined';
  joinedAt: string | null;
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    avatarUrl: string | null;
    phone?: string;
  };
  permissions: {
    canEditTrip: boolean;
    canInviteOthers: boolean;
    canManageExpenses: boolean;
    canDeleteTrip: boolean;
  };
  stats?: {
    expensesCreated: number;
    totalSpent: number;
    balance: number;
  };
}
```

### POST /api/v2/trips/:id/participants
**Request:**
```typescript
interface AddParticipantRequest {
  email?: string;
  userId?: string;
  role: ParticipantRole;
  sendInvitation?: boolean;  // Default: true
  customMessage?: string;
}
```

**Response:**
```typescript
interface AddParticipantResponse {
  participant: TripParticipant;
  invitation?: {
    id: string;
    status: 'sent' | 'failed';
    error?: string;
  };
}
```

### PUT /api/v2/trips/:id/participants/:userId
**Request:**
```typescript
interface UpdateParticipantRequest {
  role?: ParticipantRole;
  status?: 'accepted' | 'declined';
}
```

### DELETE /api/v2/trips/:id/participants/:userId
**Response:**
```typescript
interface RemoveParticipantResponse {
  success: boolean;
  message: string;
  reassignedTo?: string;  // If owner removed themselves
}
```

---

## Real-time Contracts

### WebSocket Connection
**Connection URL:**
```
wss://api.tripsync.app/realtime/v1/websocket
```

**Authentication:**
```typescript
interface WSAuthMessage {
  type: 'auth';
  payload: {
    accessToken: string;
  };
}
```

### Subscription Channels

**Trip Updates Channel:**
```typescript
// Subscribe
interface SubscribeMessage {
  type: 'subscribe';
  channel: `trip:${tripId}`;
  events: ('update' | 'participant' | 'expense' | 'itinerary')[];
}

// Incoming Events
interface TripUpdateEvent {
  type: 'trip:update';
  payload: {
    tripId: string;
    changes: Partial<Trip>;
    updatedBy: string;
    timestamp: string;
  };
}

interface ParticipantEvent {
  type: 'trip:participant:added' | 'trip:participant:removed' | 'trip:participant:updated';
  payload: {
    tripId: string;
    participant: TripParticipant;
    action: 'added' | 'removed' | 'updated';
    timestamp: string;
  };
}
```

**Presence Channel:**
```typescript
// Track Presence
interface PresenceMessage {
  type: 'presence:track';
  channel: `trip:${tripId}:presence`;
  payload: {
    userId: string;
    status: 'online' | 'away' | 'offline';
    lastSeen?: string;
    device?: string;
  };
}

// Presence State
interface PresenceState {
  type: 'presence:sync';
  payload: {
    [userId: string]: {
      status: 'online' | 'away' | 'offline';
      lastSeen: string;
      devices: string[];
    };
  };
}
```

---

## Error Response Standards

### Error Structure
```typescript
interface ErrorResponse {
  error: {
    code: string;           // Machine-readable error code
    message: string;        // Human-readable message
    details?: any;          // Additional error context
    traceId?: string;       // For debugging
    documentation?: string; // Link to docs
  };
}
```

### Standard Error Codes
```typescript
enum ErrorCodes {
  // Authentication
  AUTH_INVALID_CREDENTIALS = 'AUTH_INVALID_CREDENTIALS',
  AUTH_TOKEN_EXPIRED = 'AUTH_TOKEN_EXPIRED',
  AUTH_TOKEN_INVALID = 'AUTH_TOKEN_INVALID',
  AUTH_UNAUTHORIZED = 'AUTH_UNAUTHORIZED',
  AUTH_MFA_REQUIRED = 'AUTH_MFA_REQUIRED',
  
  // Validation
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  INVALID_REQUEST = 'INVALID_REQUEST',
  MISSING_REQUIRED_FIELD = 'MISSING_REQUIRED_FIELD',
  
  // Resources
  RESOURCE_NOT_FOUND = 'RESOURCE_NOT_FOUND',
  RESOURCE_ALREADY_EXISTS = 'RESOURCE_ALREADY_EXISTS',
  RESOURCE_CONFLICT = 'RESOURCE_CONFLICT',
  
  // Permissions
  PERMISSION_DENIED = 'PERMISSION_DENIED',
  INSUFFICIENT_PRIVILEGES = 'INSUFFICIENT_PRIVILEGES',
  
  // Rate Limiting
  RATE_LIMIT_EXCEEDED = 'RATE_LIMIT_EXCEEDED',
  
  // Server
  INTERNAL_ERROR = 'INTERNAL_ERROR',
  SERVICE_UNAVAILABLE = 'SERVICE_UNAVAILABLE',
  DATABASE_ERROR = 'DATABASE_ERROR',
}
```

---

## Headers and Metadata

### Request Headers
```typescript
interface RequestHeaders {
  'Authorization': `Bearer ${accessToken}`;
  'Content-Type': 'application/json';
  'X-Client-Version': string;  // e.g., '2.0.0'
  'X-Platform': 'ios' | 'android' | 'web';
  'X-Device-Id'?: string;
  'X-Request-Id'?: string;  // For tracing
  'Accept-Language'?: string;  // For i18n
}
```

### Response Headers
```typescript
interface ResponseHeaders {
  'X-Request-Id': string;
  'X-Rate-Limit-Limit': string;
  'X-Rate-Limit-Remaining': string;
  'X-Rate-Limit-Reset': string;
  'Cache-Control': string;
  'ETag'?: string;
}
```

---

## Pagination Standards

### Request Parameters
```typescript
interface PaginationRequest {
  page?: number;     // 1-based, default: 1
  limit?: number;    // default: 20, max: 100
  cursor?: string;   // For cursor-based pagination
}
```

### Response Format
```typescript
interface PaginationResponse<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
    nextCursor?: string;
    prevCursor?: string;
  };
}
```

---

## Mobile App Compatibility Notes

### Authentication Flow
1. Mobile app stores tokens in MMKV (React Native)
2. Expects JWT in `accessToken` field
3. Auto-refresh when token expires in <5 minutes
4. Biometric auth stores refresh token securely

### Data Sync Requirements
1. Optimistic updates with rollback capability
2. Conflict resolution favors last-write-wins
3. Offline queue for failed requests
4. Batch sync on reconnection

### Real-time Expectations
1. Automatic reconnection with exponential backoff
2. Message ordering must be preserved
3. Presence updates every 30 seconds
4. Typing indicators with 3-second timeout

### Error Handling
1. Mobile app expects consistent error format
2. Retry logic for 5xx errors (3 attempts)
3. User-friendly messages in `error.message`
4. Network errors trigger offline mode