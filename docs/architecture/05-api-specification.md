# Section 5: API Specification

## 5.1 API Architecture

### RESTful API Design
```yaml
base_url: https://api.tripsync.com/v1
authentication: Bearer JWT
rate_limiting: 100 req/min (standard), 1000 req/min (premium)
pagination: cursor-based
versioning: URL path versioning
```

### GraphQL API Design
```yaml
endpoint: https://api.tripsync.com/graphql
authentication: Bearer JWT
rate_limiting: 1000 complexity points/min
subscriptions: WebSocket (wss://api.tripsync.com/graphql)
introspection: disabled in production
```

## 5.2 REST API Endpoints

### Authentication Endpoints
```typescript
// Authentication
POST   /auth/register          // User registration
POST   /auth/login             // User login
POST   /auth/refresh           // Refresh token
POST   /auth/logout            // User logout
POST   /auth/verify-email      // Email verification
POST   /auth/reset-password    // Password reset
POST   /auth/change-password   // Change password
POST   /auth/mfa/enable        // Enable MFA
POST   /auth/mfa/verify        // Verify MFA code
DELETE /auth/mfa/disable       // Disable MFA

// OAuth
GET    /auth/oauth/:provider   // OAuth redirect
GET    /auth/oauth/callback    // OAuth callback
POST   /auth/oauth/disconnect  // Disconnect OAuth
```

### User Management
```typescript
// User Profile
GET    /users/me               // Get current user
PATCH  /users/me               // Update current user
DELETE /users/me               // Delete account
POST   /users/me/avatar        // Upload avatar
DELETE /users/me/avatar        // Delete avatar

// User Search
GET    /users/search           // Search users
GET    /users/:id              // Get user by ID
GET    /users/:id/trips        // Get user's trips
GET    /users/:id/stats        // Get user statistics
```

### Trip Management
```typescript
// CRUD Operations
GET    /trips                  // List trips (paginated)
POST   /trips                  // Create trip
GET    /trips/:id              // Get trip details
PUT    /trips/:id              // Update trip
DELETE /trips/:id              // Delete trip
POST   /trips/:id/duplicate    // Duplicate trip

// Trip Participants
GET    /trips/:id/participants // List participants
POST   /trips/:id/participants // Add participant
PATCH  /trips/:id/participants/:userId // Update participant
DELETE /trips/:id/participants/:userId // Remove participant

// Trip Invitations
POST   /trips/:id/invite       // Send invitation
GET    /trips/invitations      // List invitations
POST   /trips/invitations/:id/accept  // Accept invitation
POST   /trips/invitations/:id/decline // Decline invitation
```

### Expense Management
```typescript
// Expense CRUD
GET    /trips/:id/expenses     // List expenses
POST   /trips/:id/expenses     // Create expense
GET    /expenses/:id           // Get expense
PUT    /expenses/:id           // Update expense
DELETE /expenses/:id           // Delete expense

// Expense Categories
GET    /expense-categories     // List categories
POST   /expense-categories     // Create category
PUT    /expense-categories/:id // Update category
DELETE /expense-categories/:id // Delete category

// Expense Splits
GET    /expenses/:id/splits    // Get splits
PUT    /expenses/:id/splits    // Update splits
POST   /expenses/:id/splits/calculate // Auto-calculate splits
```

### Payment & Settlement
```typescript
// Payments
GET    /trips/:id/payments     // List payments
POST   /trips/:id/payments     // Record payment
GET    /payments/:id           // Get payment
PUT    /payments/:id           // Update payment
DELETE /payments/:id           // Delete payment

// Settlements
GET    /trips/:id/balances     // Get balances
GET    /trips/:id/settlements  // Get settlements
POST   /trips/:id/settlements/calculate // Calculate settlements
POST   /trips/:id/settlements/mark-paid // Mark as paid
```

### Media Management
```typescript
// Media Operations
GET    /trips/:id/media        // List media
POST   /trips/:id/media        // Upload media
GET    /media/:id              // Get media metadata
GET    /media/:id/download     // Download media
DELETE /media/:id              // Delete media
POST   /media/:id/tag          // Add tags
DELETE /media/:id/tag/:tagId   // Remove tag

// Batch Operations
POST   /media/batch-upload     // Batch upload
POST   /media/batch-delete     // Batch delete
POST   /media/batch-tag        // Batch tag
```

### Notifications
```typescript
// Notification Management
GET    /notifications           // List notifications
GET    /notifications/unread    // Count unread
POST   /notifications/:id/read  // Mark as read
POST   /notifications/read-all  // Mark all as read
DELETE /notifications/:id       // Delete notification

// Notification Preferences
GET    /notifications/preferences      // Get preferences
PUT    /notifications/preferences      // Update preferences
POST   /notifications/subscribe-push    // Subscribe to push
DELETE /notifications/unsubscribe-push  // Unsubscribe from push
```

### Analytics & Reports
```typescript
// Analytics
GET    /analytics/trips        // Trip analytics
GET    /analytics/expenses     // Expense analytics
GET    /analytics/users        // User analytics
GET    /analytics/usage        // Usage analytics

// Reports
POST   /reports/generate       // Generate report
GET    /reports                // List reports
GET    /reports/:id            // Get report
GET    /reports/:id/download   // Download report
DELETE /reports/:id            // Delete report
```

## 5.3 GraphQL Schema Extensions

### Query Operations
```graphql
type Query {
  # User Queries
  me: User!
  user(id: ID!): User
  searchUsers(query: String!, limit: Int = 10): [User!]!
  
  # Trip Queries
  trips(
    filter: TripFilter
    sort: TripSort
    pagination: PaginationInput
  ): TripConnection!
  trip(id: ID!): Trip
  
  # Expense Queries
  expenses(
    tripId: ID!
    filter: ExpenseFilter
    sort: ExpenseSort
    pagination: PaginationInput
  ): ExpenseConnection!
  expense(id: ID!): Expense
  
  # Analytics Queries
  tripAnalytics(tripId: ID!, timeRange: TimeRange): TripAnalytics!
  expenseAnalytics(filter: AnalyticsFilter): ExpenseAnalytics!
  userAnalytics(userId: ID!): UserAnalytics!
}

type Mutation {
  # Authentication
  register(input: RegisterInput!): AuthPayload!
  login(input: LoginInput!): AuthPayload!
  refreshToken(token: String!): AuthPayload!
  logout: Boolean!
  
  # Trip Mutations
  createTrip(input: CreateTripInput!): Trip!
  updateTrip(id: ID!, input: UpdateTripInput!): Trip!
  deleteTrip(id: ID!): Boolean!
  inviteToTrip(tripId: ID!, input: InviteInput!): Invitation!
  
  # Expense Mutations
  createExpense(input: CreateExpenseInput!): Expense!
  updateExpense(id: ID!, input: UpdateExpenseInput!): Expense!
  deleteExpense(id: ID!): Boolean!
  splitExpense(id: ID!, input: SplitInput!): [ExpenseSplit!]!
  
  # Payment Mutations
  recordPayment(input: RecordPaymentInput!): Payment!
  updatePayment(id: ID!, input: UpdatePaymentInput!): Payment!
  deletePayment(id: ID!): Boolean!
  settleBalances(tripId: ID!): [Settlement!]!
}

type Subscription {
  # Real-time Trip Updates
  tripUpdated(tripId: ID!): Trip!
  expenseAdded(tripId: ID!): Expense!
  expenseUpdated(tripId: ID!): Expense!
  expenseDeleted(tripId: ID!): ID!
  
  # Real-time Payment Updates
  paymentRecorded(tripId: ID!): Payment!
  balancesUpdated(tripId: ID!): [Balance!]!
  
  # Real-time Notifications
  notificationReceived: Notification!
  
  # Real-time Presence
  participantJoined(tripId: ID!): User!
  participantLeft(tripId: ID!): User!
  participantTyping(tripId: ID!): TypingIndicator!
}
```

## 5.4 API Request/Response Examples

### Authentication Flow
```typescript
// Registration Request
POST /auth/register
{
  "email": "user@example.com",
  "password": "SecurePassword123!",
  "name": "John Doe",
  "preferredCurrency": "USD"
}

// Registration Response
{
  "user": {
    "id": "usr_123456",
    "email": "user@example.com",
    "name": "John Doe",
    "emailVerified": false
  },
  "tokens": {
    "accessToken": "eyJhbGciOiJIUzI1NiIs...",
    "refreshToken": "eyJhbGciOiJIUzI1NiIs...",
    "expiresIn": 3600
  }
}

// Login Request
POST /auth/login
{
  "email": "user@example.com",
  "password": "SecurePassword123!"
}

// Login Response with MFA
{
  "requiresMFA": true,
  "mfaToken": "mfa_token_123456",
  "methods": ["totp", "sms"]
}
```

### Trip Management Flow
```typescript
// Create Trip Request
POST /trips
{
  "title": "Summer Europe Trip 2024",
  "description": "Backpacking through Western Europe",
  "startDate": "2024-07-01",
  "endDate": "2024-07-21",
  "currency": "EUR",
  "categories": ["accommodation", "food", "transport", "activities"],
  "participants": [
    { "userId": "usr_123456", "role": "organizer" }
  ]
}

// Create Trip Response
{
  "id": "trip_789012",
  "title": "Summer Europe Trip 2024",
  "description": "Backpacking through Western Europe",
  "startDate": "2024-07-01T00:00:00Z",
  "endDate": "2024-07-21T23:59:59Z",
  "currency": "EUR",
  "status": "planning",
  "shareCode": "EURO2024",
  "participants": [
    {
      "userId": "usr_123456",
      "name": "John Doe",
      "role": "organizer",
      "joinedAt": "2024-01-15T10:00:00Z"
    }
  ],
  "stats": {
    "totalExpenses": 0,
    "totalParticipants": 1,
    "daysRemaining": 167
  },
  "createdAt": "2024-01-15T10:00:00Z",
  "updatedAt": "2024-01-15T10:00:00Z"
}
```

### Expense Management Flow
```typescript
// Create Expense Request
POST /trips/trip_789012/expenses
{
  "title": "Hotel in Paris",
  "amount": 450.00,
  "currency": "EUR",
  "category": "accommodation",
  "date": "2024-07-05",
  "paidBy": "usr_123456",
  "splitType": "equal",
  "participants": ["usr_123456", "usr_234567", "usr_345678"],
  "notes": "3 nights at Hotel Montmartre",
  "attachments": ["receipt_123.jpg"]
}

// Create Expense Response
{
  "id": "exp_345678",
  "tripId": "trip_789012",
  "title": "Hotel in Paris",
  "amount": 450.00,
  "currency": "EUR",
  "category": "accommodation",
  "date": "2024-07-05T00:00:00Z",
  "paidBy": {
    "userId": "usr_123456",
    "name": "John Doe"
  },
  "splits": [
    {
      "userId": "usr_123456",
      "amount": 150.00,
      "percentage": 33.33,
      "isPaid": true
    },
    {
      "userId": "usr_234567",
      "amount": 150.00,
      "percentage": 33.33,
      "isPaid": false
    },
    {
      "userId": "usr_345678",
      "amount": 150.00,
      "percentage": 33.33,
      "isPaid": false
    }
  ],
  "attachments": [
    {
      "id": "att_901234",
      "filename": "receipt_123.jpg",
      "url": "https://storage.tripsync.com/receipts/receipt_123.jpg",
      "mimeType": "image/jpeg",
      "size": 245632
    }
  ],
  "createdAt": "2024-07-01T14:30:00Z",
  "updatedAt": "2024-07-01T14:30:00Z"
}
```

### Balance Calculation
```typescript
// Get Trip Balances Request
GET /trips/trip_789012/balances

// Get Trip Balances Response
{
  "tripId": "trip_789012",
  "currency": "EUR",
  "balances": [
    {
      "userId": "usr_123456",
      "name": "John Doe",
      "totalPaid": 750.00,
      "totalOwed": 250.00,
      "balance": 500.00
    },
    {
      "userId": "usr_234567",
      "name": "Jane Smith",
      "totalPaid": 200.00,
      "totalOwed": 450.00,
      "balance": -250.00
    },
    {
      "userId": "usr_345678",
      "name": "Bob Johnson",
      "totalPaid": 100.00,
      "totalOwed": 350.00,
      "balance": -250.00
    }
  ],
  "settlements": [
    {
      "from": { "userId": "usr_234567", "name": "Jane Smith" },
      "to": { "userId": "usr_123456", "name": "John Doe" },
      "amount": 250.00,
      "currency": "EUR"
    },
    {
      "from": { "userId": "usr_345678", "name": "Bob Johnson" },
      "to": { "userId": "usr_123456", "name": "John Doe" },
      "amount": 250.00,
      "currency": "EUR"
    }
  ],
  "summary": {
    "totalExpenses": 1050.00,
    "averagePerPerson": 350.00,
    "settlementsNeeded": 2
  },
  "calculatedAt": "2024-07-10T10:00:00Z"
}
```

## 5.5 API Error Handling

### Error Response Format
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request parameters",
    "details": [
      {
        "field": "email",
        "message": "Invalid email format"
      },
      {
        "field": "password",
        "message": "Password must be at least 8 characters"
      }
    ],
    "requestId": "req_abc123def456",
    "timestamp": "2024-01-15T10:00:00Z"
  }
}
```

### Error Codes
```typescript
enum ErrorCode {
  // Authentication Errors (4xx)
  UNAUTHORIZED = 'UNAUTHORIZED',
  FORBIDDEN = 'FORBIDDEN',
  TOKEN_EXPIRED = 'TOKEN_EXPIRED',
  TOKEN_INVALID = 'TOKEN_INVALID',
  MFA_REQUIRED = 'MFA_REQUIRED',
  MFA_INVALID = 'MFA_INVALID',
  
  // Validation Errors (4xx)
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  INVALID_INPUT = 'INVALID_INPUT',
  MISSING_FIELD = 'MISSING_FIELD',
  INVALID_FORMAT = 'INVALID_FORMAT',
  
  // Resource Errors (4xx)
  NOT_FOUND = 'NOT_FOUND',
  ALREADY_EXISTS = 'ALREADY_EXISTS',
  CONFLICT = 'CONFLICT',
  GONE = 'GONE',
  
  // Rate Limiting (429)
  RATE_LIMIT_EXCEEDED = 'RATE_LIMIT_EXCEEDED',
  QUOTA_EXCEEDED = 'QUOTA_EXCEEDED',
  
  // Server Errors (5xx)
  INTERNAL_ERROR = 'INTERNAL_ERROR',
  SERVICE_UNAVAILABLE = 'SERVICE_UNAVAILABLE',
  DATABASE_ERROR = 'DATABASE_ERROR',
  EXTERNAL_SERVICE_ERROR = 'EXTERNAL_SERVICE_ERROR',
  
  // Business Logic Errors
  INSUFFICIENT_BALANCE = 'INSUFFICIENT_BALANCE',
  TRIP_FULL = 'TRIP_FULL',
  INVALID_SPLIT = 'INVALID_SPLIT',
  SETTLEMENT_FAILED = 'SETTLEMENT_FAILED'
}
```

## 5.6 API Rate Limiting

### Rate Limit Headers
```http
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 95
X-RateLimit-Reset: 1642262400
X-RateLimit-Retry-After: 60
```

### Rate Limit Tiers
```yaml
free_tier:
  requests_per_minute: 60
  requests_per_hour: 1000
  requests_per_day: 10000
  concurrent_requests: 5

standard_tier:
  requests_per_minute: 100
  requests_per_hour: 5000
  requests_per_day: 50000
  concurrent_requests: 10

premium_tier:
  requests_per_minute: 1000
  requests_per_hour: 50000
  requests_per_day: 500000
  concurrent_requests: 50

enterprise_tier:
  requests_per_minute: custom
  requests_per_hour: custom
  requests_per_day: custom
  concurrent_requests: custom
```

## 5.7 API Versioning Strategy

### Version Lifecycle
```yaml
version_lifecycle:
  alpha: 3 months
  beta: 6 months
  stable: 24 months minimum
  deprecated: 6 months notice
  sunset: 3 months grace period
```

### Version Compatibility
```typescript
// Version Detection
GET /api/versions
{
  "current": "v1",
  "supported": ["v1"],
  "deprecated": [],
  "sunset": []
}

// Version-Specific Headers
Request:  API-Version: v1
Response: API-Version: v1
          API-Deprecation-Date: 2025-01-01 (if applicable)
          API-Sunset-Date: 2025-07-01 (if applicable)
```

## 5.8 API Security

### Authentication Methods
```yaml
jwt_auth:
  algorithm: RS256
  access_token_ttl: 15 minutes
  refresh_token_ttl: 30 days
  rotation: enabled

api_key_auth:
  key_length: 32 bytes
  rate_limit: custom
  ip_whitelist: optional
  
oauth2:
  providers: [google, apple, facebook]
  scopes: [profile, email]
  pkce: required
```

### Security Headers
```http
Content-Security-Policy: default-src 'self'
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
X-XSS-Protection: 1; mode=block
Strict-Transport-Security: max-age=31536000; includeSubDomains
```

### CORS Configuration
```typescript
const corsOptions = {
  origin: [
    'https://app.tripsync.com',
    'https://staging.tripsync.com',
    'http://localhost:3000' // Development only
  ],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'API-Version'],
  exposedHeaders: ['X-RateLimit-Limit', 'X-RateLimit-Remaining'],
  maxAge: 86400 // 24 hours
};
```

## 5.9 API Documentation

### OpenAPI Specification
```yaml
openapi: 3.1.0
info:
  title: Trip Sync API
  version: 1.0.0
  description: Collaborative trip expense management API
  contact:
    email: api@tripsync.com
  license:
    name: MIT
    url: https://opensource.org/licenses/MIT

servers:
  - url: https://api.tripsync.com/v1
    description: Production
  - url: https://staging-api.tripsync.com/v1
    description: Staging
  - url: http://localhost:4000/v1
    description: Development

components:
  securitySchemes:
    bearerAuth:
      type: http
      scheme: bearer
      bearerFormat: JWT
    apiKeyAuth:
      type: apiKey
      in: header
      name: X-API-Key
```

### API Client SDKs
```typescript
// TypeScript/JavaScript SDK
import { TripSyncClient } from '@tripsync/sdk';

const client = new TripSyncClient({
  apiKey: process.env.TRIPSYNC_API_KEY,
  environment: 'production'
});

// Python SDK
from tripsync import Client

client = Client(
    api_key=os.environ['TRIPSYNC_API_KEY'],
    environment='production'
)

// Go SDK
import "github.com/tripsync/go-sdk"

client := tripsync.NewClient(
    tripsync.WithAPIKey(os.Getenv("TRIPSYNC_API_KEY")),
    tripsync.WithEnvironment(tripsync.Production),
)
```

## 5.10 API Monitoring & Analytics

### Metrics Collection
```yaml
request_metrics:
  - response_time_p50
  - response_time_p95
  - response_time_p99
  - request_count
  - error_rate
  - success_rate

endpoint_metrics:
  - calls_per_endpoint
  - errors_per_endpoint
  - latency_per_endpoint
  - bandwidth_per_endpoint

user_metrics:
  - requests_per_user
  - errors_per_user
  - rate_limit_hits
  - api_key_usage
```

### Health Check Endpoints
```typescript
// Basic Health Check
GET /health
{
  "status": "healthy",
  "timestamp": "2024-01-15T10:00:00Z"
}

// Detailed Health Check
GET /health/detailed
{
  "status": "healthy",
  "services": {
    "database": "healthy",
    "redis": "healthy",
    "storage": "healthy",
    "email": "healthy"
  },
  "metrics": {
    "uptime": 8640000,
    "memory": { "used": 512, "total": 2048 },
    "cpu": 15.5,
    "activeConnections": 1234
  },
  "version": "1.0.0",
  "timestamp": "2024-01-15T10:00:00Z"
}
```