# Database Schemas - Supabase PostgreSQL

> **⚠️ IMPORTANT ARCHITECTURAL UPDATE**
> 
> This document has been updated to reflect the approved architecture decision:
> **Single PostgreSQL database via Supabase with Prisma ORM**
> 
> See [TECH_STACK_DECISION.md](./TECH_STACK_DECISION.md) for the authoritative technical architecture.

## Table of Contents
1. [Overview](#overview)
2. [Database Strategy](#database-strategy)
3. [Core Schema Design](#core-schema-design)
4. [User & Authentication Schema](#user--authentication-schema)
5. [Trip Management Schema](#trip-management-schema)
6. [Financial Schema](#financial-schema)
7. [Communication Schema](#communication-schema)
8. [Sync & Offline Schema](#sync--offline-schema)
9. [Row-Level Security (RLS)](#row-level-security-rls)
10. [Indexes & Performance](#indexes--performance)
11. [Migration Strategy](#migration-strategy)

## Overview

Trip Sync v2 uses a **single PostgreSQL database** hosted on Supabase, with Prisma as the ORM for type-safe database access. This approach simplifies our architecture while leveraging Supabase's powerful features.

### Technology Stack
- **Database**: PostgreSQL 15+ (via Supabase)
- **ORM**: Prisma for type-safe queries and migrations
- **Real-time**: Supabase Realtime for live updates
- **Storage**: Supabase Storage for files and media
- **Security**: Row-Level Security (RLS) for multi-tenancy

### Design Principles
- **Single Source of Truth**: One database for all data
- **Type Safety**: Prisma generates TypeScript types
- **Real-time Ready**: Tables designed for CDC (Change Data Capture)
- **Offline-First**: Sync-friendly schema design
- **Multi-tenant**: RLS policies for data isolation

## Database Strategy

### Supabase + Prisma Architecture

```typescript
// Database Connection Strategy
export const databaseStrategy = {
  // Primary Access via Prisma
  orm: {
    tool: 'Prisma',
    benefits: [
      'Type-safe queries',
      'Auto-generated types',
      'Migration management',
      'Query optimization'
    ]
  },
  
  // Direct Supabase Access for Special Features
  supabase: {
    features: [
      'Real-time subscriptions',
      'Row-Level Security',
      'Storage integration',
      'Edge Functions'
    ]
  },
  
  // Caching Layer
  cache: {
    tool: 'Redis (Upstash)',
    purpose: 'Query result caching',
    ttl: '5-60 minutes based on data type'
  }
};
```

## Core Schema Design

### Complete Prisma Schema

```prisma
// prisma/schema.prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL")
  directUrl = env("DIRECT_URL")
}

// ============================================
// USER & AUTHENTICATION
// ============================================

model User {
  id              String    @id @default(uuid())
  email           String    @unique
  emailVerified   Boolean   @default(false) @map("email_verified")
  username        String?   @unique
  firstName       String    @map("first_name")
  lastName        String    @map("last_name")
  displayName     String?   @map("display_name")
  avatarUrl       String?   @map("avatar_url")
  bio             String?
  phoneNumber     String?   @map("phone_number")
  phoneVerified   Boolean   @default(false) @map("phone_verified")
  
  // Profile
  dateOfBirth     DateTime? @map("date_of_birth")
  gender          String?
  nationality     String?   // ISO country code
  passportNumber  String?   @map("passport_number")
  passportExpiry  DateTime? @map("passport_expiry")
  
  // Preferences (JSONB)
  preferences     Json      @default("{}") @db.JsonB
  
  // Status
  status          UserStatus @default(ACTIVE)
  lastActiveAt    DateTime?  @map("last_active_at")
  
  // Relations
  sessions        Session[]
  ownedTrips      Trip[]     @relation("TripOwner")
  participations  TripParticipant[]
  expenses        Expense[]
  expenseSplits   ExpenseSplit[]
  messages        Message[]
  notifications   Notification[]
  syncRecords     SyncRecord[]
  
  // Metadata
  createdAt       DateTime   @default(now()) @map("created_at")
  updatedAt       DateTime   @updatedAt @map("updated_at")
  deletedAt       DateTime?  @map("deleted_at")
  
  @@index([email])
  @@index([username])
  @@index([status])
  @@map("users")
}

model Session {
  id              String    @id @default(uuid())
  userId          String    @map("user_id")
  token           String    @unique
  refreshToken    String?   @unique @map("refresh_token")
  deviceInfo      Json?     @map("device_info") @db.JsonB
  ipAddress       String?   @map("ip_address")
  userAgent       String?   @map("user_agent")
  expiresAt       DateTime  @map("expires_at")
  
  // Relations
  user            User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  
  createdAt       DateTime  @default(now()) @map("created_at")
  updatedAt       DateTime  @updatedAt @map("updated_at")
  
  @@index([userId])
  @@index([token])
  @@map("sessions")
}

// ============================================
// TRIP MANAGEMENT
// ============================================

model Trip {
  id              String    @id @default(uuid())
  name            String
  description     String?
  startDate       DateTime  @map("start_date")
  endDate         DateTime  @map("end_date")
  destination     String
  coverImageUrl   String?   @map("cover_image_url")
  status          TripStatus @default(PLANNING)
  
  // Budget
  budgetAmount    Decimal?  @map("budget_amount") @db.Decimal(10, 2)
  budgetCurrency  String?   @default("USD") @map("budget_currency")
  
  // Settings (JSONB)
  settings        Json      @default("{}") @db.JsonB
  
  // Relations
  ownerId         String    @map("owner_id")
  owner           User      @relation("TripOwner", fields: [ownerId], references: [id])
  participants    TripParticipant[]
  itineraryItems  ItineraryItem[]
  expenses        Expense[]
  messages        Message[]
  documents       Document[]
  
  // Metadata
  createdAt       DateTime  @default(now()) @map("created_at")
  updatedAt       DateTime  @updatedAt @map("updated_at")
  deletedAt       DateTime? @map("deleted_at")
  version         Int       @default(1)
  
  @@index([ownerId])
  @@index([status])
  @@index([startDate, endDate])
  @@map("trips")
}

model TripParticipant {
  id              String    @id @default(uuid())
  tripId          String    @map("trip_id")
  userId          String    @map("user_id")
  role            ParticipantRole @default(MEMBER)
  status          ParticipantStatus @default(PENDING)
  joinedAt        DateTime? @map("joined_at")
  invitedBy       String?   @map("invited_by")
  
  // Relations
  trip            Trip      @relation(fields: [tripId], references: [id], onDelete: Cascade)
  user            User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  
  createdAt       DateTime  @default(now()) @map("created_at")
  updatedAt       DateTime  @updatedAt @map("updated_at")
  
  @@unique([tripId, userId])
  @@index([userId])
  @@index([tripId, status])
  @@map("trip_participants")
}

model ItineraryItem {
  id              String    @id @default(uuid())
  tripId          String    @map("trip_id")
  title           String
  description     String?
  type            ItineraryType
  startTime       DateTime  @map("start_time")
  endTime         DateTime  @map("end_time")
  location        String?
  locationLat     Float?    @map("location_lat")
  locationLng     Float?    @map("location_lng")
  
  // Booking Details (JSONB)
  bookingDetails  Json?     @map("booking_details") @db.JsonB
  
  // Cost
  costAmount      Decimal?  @map("cost_amount") @db.Decimal(10, 2)
  costCurrency    String?   @default("USD") @map("cost_currency")
  
  // Relations
  trip            Trip      @relation(fields: [tripId], references: [id], onDelete: Cascade)
  documents       Document[]
  
  // Metadata
  createdAt       DateTime  @default(now()) @map("created_at")
  updatedAt       DateTime  @updatedAt @map("updated_at")
  createdBy       String    @map("created_by")
  
  @@index([tripId])
  @@index([startTime, endTime])
  @@map("itinerary_items")
}

// ============================================
// FINANCIAL MANAGEMENT
// ============================================

model Expense {
  id              String    @id @default(uuid())
  tripId          String    @map("trip_id")
  title           String
  description     String?
  amount          Decimal   @db.Decimal(10, 2)
  currency        String    @default("USD")
  category        ExpenseCategory
  date            DateTime
  
  // Payer
  paidById        String    @map("paid_by_id")
  paidBy          User      @relation(fields: [paidById], references: [id])
  
  // Receipt
  receiptUrl      String?   @map("receipt_url")
  
  // Relations
  trip            Trip      @relation(fields: [tripId], references: [id], onDelete: Cascade)
  splits          ExpenseSplit[]
  
  // Metadata
  createdAt       DateTime  @default(now()) @map("created_at")
  updatedAt       DateTime  @updatedAt @map("updated_at")
  createdBy       String    @map("created_by")
  
  @@index([tripId])
  @@index([paidById])
  @@index([category])
  @@index([date])
  @@map("expenses")
}

model ExpenseSplit {
  id              String    @id @default(uuid())
  expenseId       String    @map("expense_id")
  userId          String    @map("user_id")
  amount          Decimal   @db.Decimal(10, 2)
  percentage      Decimal?  @db.Decimal(5, 2)
  isPaid          Boolean   @default(false) @map("is_paid")
  paidAt          DateTime? @map("paid_at")
  
  // Relations
  expense         Expense   @relation(fields: [expenseId], references: [id], onDelete: Cascade)
  user            User      @relation(fields: [userId], references: [id])
  
  createdAt       DateTime  @default(now()) @map("created_at")
  updatedAt       DateTime  @updatedAt @map("updated_at")
  
  @@unique([expenseId, userId])
  @@index([userId])
  @@index([isPaid])
  @@map("expense_splits")
}

// ============================================
// COMMUNICATION
// ============================================

model Message {
  id              String    @id @default(uuid())
  tripId          String    @map("trip_id")
  userId          String    @map("user_id")
  content         String
  type            MessageType @default(TEXT)
  
  // For replies
  parentId        String?   @map("parent_id")
  parent          Message?  @relation("MessageReplies", fields: [parentId], references: [id])
  replies         Message[] @relation("MessageReplies")
  
  // Attachments (JSONB)
  attachments     Json?     @db.JsonB
  
  // Relations
  trip            Trip      @relation(fields: [tripId], references: [id], onDelete: Cascade)
  user            User      @relation(fields: [userId], references: [id])
  
  // Metadata
  createdAt       DateTime  @default(now()) @map("created_at")
  updatedAt       DateTime  @updatedAt @map("updated_at")
  editedAt        DateTime? @map("edited_at")
  deletedAt       DateTime? @map("deleted_at")
  
  @@index([tripId, createdAt])
  @@index([userId])
  @@map("messages")
}

model Notification {
  id              String    @id @default(uuid())
  userId          String    @map("user_id")
  type            NotificationType
  title           String
  message         String
  data            Json?     @db.JsonB
  isRead          Boolean   @default(false) @map("is_read")
  readAt          DateTime? @map("read_at")
  
  // Relations
  user            User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  
  createdAt       DateTime  @default(now()) @map("created_at")
  
  @@index([userId, isRead])
  @@index([createdAt])
  @@map("notifications")
}

// ============================================
// DOCUMENTS & MEDIA
// ============================================

model Document {
  id              String    @id @default(uuid())
  tripId          String?   @map("trip_id")
  itineraryItemId String?   @map("itinerary_item_id")
  type            DocumentType
  name            String
  url             String
  mimeType        String    @map("mime_type")
  size            Int       // in bytes
  
  // Relations
  trip            Trip?     @relation(fields: [tripId], references: [id], onDelete: Cascade)
  itineraryItem   ItineraryItem? @relation(fields: [itineraryItemId], references: [id], onDelete: Cascade)
  
  // Metadata
  uploadedBy      String    @map("uploaded_by")
  createdAt       DateTime  @default(now()) @map("created_at")
  
  @@index([tripId])
  @@index([itineraryItemId])
  @@map("documents")
}

// ============================================
// SYNC & OFFLINE
// ============================================

model SyncRecord {
  id              String    @id @default(uuid())
  userId          String    @map("user_id")
  deviceId        String    @map("device_id")
  tableName       String    @map("table_name")
  recordId        String    @map("record_id")
  operation       SyncOperation
  data            Json      @db.JsonB
  syncedAt        DateTime? @map("synced_at")
  conflictResolution String? @map("conflict_resolution")
  
  // Relations
  user            User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  
  createdAt       DateTime  @default(now()) @map("created_at")
  
  @@index([userId, deviceId])
  @@index([syncedAt])
  @@index([tableName, recordId])
  @@map("sync_records")
}

// ============================================
// ENUMS
// ============================================

enum UserStatus {
  ACTIVE
  SUSPENDED
  DELETED
}

enum TripStatus {
  PLANNING
  CONFIRMED
  IN_PROGRESS
  COMPLETED
  CANCELLED
}

enum ParticipantRole {
  OWNER
  ADMIN
  MEMBER
  VIEWER
}

enum ParticipantStatus {
  PENDING
  ACCEPTED
  DECLINED
}

enum ItineraryType {
  FLIGHT
  ACCOMMODATION
  TRANSPORT
  ACTIVITY
  RESTAURANT
  OTHER
}

enum ExpenseCategory {
  TRANSPORT
  ACCOMMODATION
  FOOD
  ACTIVITIES
  SHOPPING
  OTHER
}

enum MessageType {
  TEXT
  IMAGE
  FILE
  LOCATION
  SYSTEM
}

enum NotificationType {
  TRIP_INVITATION
  EXPENSE_ADDED
  EXPENSE_SETTLED
  ITINERARY_UPDATED
  MESSAGE_RECEIVED
  PARTICIPANT_JOINED
  REMINDER
  SYSTEM
}

enum DocumentType {
  PASSPORT
  TICKET
  BOOKING
  RECEIPT
  ITINERARY
  OTHER
}

enum SyncOperation {
  CREATE
  UPDATE
  DELETE
}
```

## User & Authentication Schema

### User Management
The user table stores all user information with JSONB preferences for flexibility:

```typescript
// User Preferences Structure (stored as JSONB)
interface UserPreferences {
  language: string;
  timezone: string;
  currency: string;
  dateFormat: string;
  notifications: {
    email: boolean;
    push: boolean;
    sms: boolean;
    tripUpdates: boolean;
    expenseAlerts: boolean;
    messages: boolean;
  };
  privacy: {
    profileVisibility: 'public' | 'friends' | 'private';
    showEmail: boolean;
    showPhone: boolean;
    shareLocation: boolean;
  };
  display: {
    theme: 'light' | 'dark' | 'auto';
    compactView: boolean;
    showMapsByDefault: boolean;
  };
}
```

## Trip Management Schema

### Trip Settings Structure
Trips use JSONB for flexible settings:

```typescript
// Trip Settings Structure (stored as JSONB)
interface TripSettings {
  visibility: 'public' | 'participants' | 'private';
  permissions: {
    canInvite: 'all' | 'admins' | 'owner';
    canEditItinerary: 'all' | 'admins' | 'owner';
    canAddExpenses: 'all' | 'admins';
    canSeeExpenses: 'all' | 'involved';
  };
  notifications: {
    dailyDigest: boolean;
    instantUpdates: boolean;
    reminderDaysBefore: number;
  };
  features: {
    expenses: boolean;
    itinerary: boolean;
    messages: boolean;
    documents: boolean;
    polls: boolean;
  };
}
```

## Financial Schema

### Expense Management
Expenses support multiple currencies and flexible splitting:

```sql
-- View for expense summaries
CREATE VIEW expense_summaries AS
SELECT 
  t.id as trip_id,
  e.currency,
  COUNT(e.id) as expense_count,
  SUM(e.amount) as total_amount,
  AVG(e.amount) as avg_amount
FROM trips t
LEFT JOIN expenses e ON t.id = e.trip_id
GROUP BY t.id, e.currency;

-- View for user balances
CREATE VIEW user_balances AS
SELECT 
  es.user_id,
  e.trip_id,
  e.currency,
  SUM(CASE WHEN e.paid_by_id = es.user_id THEN e.amount ELSE 0 END) as paid,
  SUM(es.amount) as owed,
  SUM(CASE WHEN e.paid_by_id = es.user_id THEN e.amount ELSE 0 END) - SUM(es.amount) as balance
FROM expense_splits es
JOIN expenses e ON es.expense_id = e.id
GROUP BY es.user_id, e.trip_id, e.currency;
```

## Communication Schema

### Message Attachments Structure
Messages support rich media attachments:

```typescript
// Message Attachments Structure (stored as JSONB)
interface MessageAttachments {
  images?: Array<{
    url: string;
    thumbnailUrl: string;
    width: number;
    height: number;
    size: number;
  }>;
  files?: Array<{
    url: string;
    name: string;
    mimeType: string;
    size: number;
  }>;
  location?: {
    lat: number;
    lng: number;
    name?: string;
    address?: string;
  };
}
```

## Sync & Offline Schema

### Conflict Resolution
The sync system tracks all offline changes:

```typescript
// Sync Data Structure (stored as JSONB)
interface SyncData {
  before: Record<string, any>; // State before change
  after: Record<string, any>;  // State after change
  metadata: {
    deviceId: string;
    deviceType: 'mobile' | 'web';
    appVersion: string;
    timestamp: string;
  };
}
```

## Row-Level Security (RLS)

### Core RLS Policies

```sql
-- Enable RLS on all tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE itinerary_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE sync_records ENABLE ROW LEVEL SECURITY;

-- ============================================
-- USER POLICIES
-- ============================================

-- Users can view their own profile
CREATE POLICY "Users can view own profile" ON users
  FOR SELECT USING (auth.uid() = id);

-- Users can update their own profile
CREATE POLICY "Users can update own profile" ON users
  FOR UPDATE USING (auth.uid() = id);

-- Users can view profiles of trip participants
CREATE POLICY "Users can view trip participant profiles" ON users
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM trip_participants tp1
      JOIN trip_participants tp2 ON tp1.trip_id = tp2.trip_id
      WHERE tp1.user_id = auth.uid()
      AND tp2.user_id = users.id
      AND tp1.status = 'ACCEPTED'
      AND tp2.status = 'ACCEPTED'
    )
  );

-- ============================================
-- TRIP POLICIES
-- ============================================

-- Users can view trips they participate in
CREATE POLICY "Users can view participated trips" ON trips
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM trip_participants
      WHERE trip_participants.trip_id = trips.id
      AND trip_participants.user_id = auth.uid()
      AND trip_participants.status = 'ACCEPTED'
    )
  );

-- Users can create trips (become owner)
CREATE POLICY "Users can create trips" ON trips
  FOR INSERT WITH CHECK (owner_id = auth.uid());

-- Only owners and admins can update trips
CREATE POLICY "Owners and admins can update trips" ON trips
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM trip_participants
      WHERE trip_participants.trip_id = trips.id
      AND trip_participants.user_id = auth.uid()
      AND trip_participants.role IN ('OWNER', 'ADMIN')
    )
  );

-- Only owners can delete trips
CREATE POLICY "Only owners can delete trips" ON trips
  FOR DELETE USING (owner_id = auth.uid());

-- ============================================
-- PARTICIPANT POLICIES
-- ============================================

-- Participants can view other participants in same trip
CREATE POLICY "View trip participants" ON trip_participants
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM trip_participants tp
      WHERE tp.trip_id = trip_participants.trip_id
      AND tp.user_id = auth.uid()
      AND tp.status = 'ACCEPTED'
    )
  );

-- Admins can add participants
CREATE POLICY "Admins can add participants" ON trip_participants
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM trip_participants tp
      WHERE tp.trip_id = trip_participants.trip_id
      AND tp.user_id = auth.uid()
      AND tp.role IN ('OWNER', 'ADMIN')
    )
  );

-- Users can update their own participation status
CREATE POLICY "Users can update own participation" ON trip_participants
  FOR UPDATE USING (user_id = auth.uid());

-- ============================================
-- EXPENSE POLICIES
-- ============================================

-- Participants can view trip expenses based on trip settings
CREATE POLICY "View trip expenses" ON expenses
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM trip_participants tp
      JOIN trips t ON tp.trip_id = t.id
      WHERE tp.trip_id = expenses.trip_id
      AND tp.user_id = auth.uid()
      AND tp.status = 'ACCEPTED'
      AND (
        -- All participants can see all expenses
        (t.settings->>'features'->>'expenses')::boolean = true
        OR
        -- Or user is involved in the expense
        expenses.paid_by_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM expense_splits
          WHERE expense_splits.expense_id = expenses.id
          AND expense_splits.user_id = auth.uid()
        )
      )
    )
  );

-- Participants can add expenses
CREATE POLICY "Participants can add expenses" ON expenses
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM trip_participants
      WHERE trip_participants.trip_id = expenses.trip_id
      AND trip_participants.user_id = auth.uid()
      AND trip_participants.status = 'ACCEPTED'
    )
  );

-- ============================================
-- MESSAGE POLICIES
-- ============================================

-- Participants can view and send messages
CREATE POLICY "Participants can view messages" ON messages
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM trip_participants
      WHERE trip_participants.trip_id = messages.trip_id
      AND trip_participants.user_id = auth.uid()
      AND trip_participants.status = 'ACCEPTED'
    )
  );

CREATE POLICY "Participants can send messages" ON messages
  FOR INSERT WITH CHECK (
    user_id = auth.uid() AND
    EXISTS (
      SELECT 1 FROM trip_participants
      WHERE trip_participants.trip_id = messages.trip_id
      AND trip_participants.user_id = auth.uid()
      AND trip_participants.status = 'ACCEPTED'
    )
  );

-- ============================================
-- NOTIFICATION POLICIES
-- ============================================

-- Users can only view their own notifications
CREATE POLICY "Users view own notifications" ON notifications
  FOR ALL USING (user_id = auth.uid());

-- ============================================
-- SYNC RECORD POLICIES
-- ============================================

-- Users can only manage their own sync records
CREATE POLICY "Users manage own sync records" ON sync_records
  FOR ALL USING (user_id = auth.uid());
```

## Indexes & Performance

### Critical Indexes

```sql
-- User lookups
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_username ON users(username) WHERE username IS NOT NULL;
CREATE INDEX idx_users_status ON users(status) WHERE status != 'DELETED';

-- Trip queries
CREATE INDEX idx_trips_owner ON trips(owner_id);
CREATE INDEX idx_trips_dates ON trips(start_date, end_date);
CREATE INDEX idx_trips_status ON trips(status);

-- Participant lookups
CREATE INDEX idx_participants_user ON trip_participants(user_id);
CREATE INDEX idx_participants_trip_status ON trip_participants(trip_id, status);

-- Expense queries
CREATE INDEX idx_expenses_trip ON expenses(trip_id);
CREATE INDEX idx_expenses_payer ON expenses(paid_by_id);
CREATE INDEX idx_expenses_date ON expenses(date);
CREATE INDEX idx_expenses_category ON expenses(category);

-- Message queries
CREATE INDEX idx_messages_trip_created ON messages(trip_id, created_at DESC);
CREATE INDEX idx_messages_user ON messages(user_id);

-- Notification queries
CREATE INDEX idx_notifications_user_unread ON notifications(user_id, is_read) WHERE is_read = false;
CREATE INDEX idx_notifications_created ON notifications(created_at DESC);

-- Sync queries
CREATE INDEX idx_sync_user_device ON sync_records(user_id, device_id);
CREATE INDEX idx_sync_pending ON sync_records(synced_at) WHERE synced_at IS NULL;
CREATE INDEX idx_sync_table_record ON sync_records(table_name, record_id);

-- Full-text search
CREATE INDEX idx_trips_search ON trips USING gin(to_tsvector('english', name || ' ' || COALESCE(description, '')));
CREATE INDEX idx_messages_search ON messages USING gin(to_tsvector('english', content));
```

### Query Optimization

```sql
-- Materialized view for trip statistics
CREATE MATERIALIZED VIEW trip_statistics AS
SELECT 
  t.id,
  t.name,
  COUNT(DISTINCT tp.user_id) as participant_count,
  COUNT(DISTINCT e.id) as expense_count,
  COUNT(DISTINCT m.id) as message_count,
  COUNT(DISTINCT i.id) as itinerary_count,
  MAX(m.created_at) as last_activity
FROM trips t
LEFT JOIN trip_participants tp ON t.id = tp.trip_id AND tp.status = 'ACCEPTED'
LEFT JOIN expenses e ON t.id = e.trip_id
LEFT JOIN messages m ON t.id = m.trip_id
LEFT JOIN itinerary_items i ON t.id = i.trip_id
GROUP BY t.id, t.name;

-- Refresh strategy
CREATE INDEX idx_trip_statistics_id ON trip_statistics(id);
```

## Migration Strategy

### Initial Setup

```bash
# Initialize Prisma
npx prisma init

# Generate Prisma client
npx prisma generate

# Create migration
npx prisma migrate dev --name init

# Deploy to production
npx prisma migrate deploy
```

### Migration Best Practices

```typescript
// Safe migration pattern
export async function safeMigration() {
  const prisma = new PrismaClient();
  
  try {
    // Start transaction
    await prisma.$transaction(async (tx) => {
      // 1. Add new columns with defaults
      await tx.$executeRaw`
        ALTER TABLE users 
        ADD COLUMN IF NOT EXISTS new_field VARCHAR(255) DEFAULT 'default_value'
      `;
      
      // 2. Migrate data
      await tx.$executeRaw`
        UPDATE users 
        SET new_field = COALESCE(old_field, 'default_value')
        WHERE new_field IS NULL
      `;
      
      // 3. Add constraints after data migration
      await tx.$executeRaw`
        ALTER TABLE users 
        ALTER COLUMN new_field SET NOT NULL
      `;
    });
  } finally {
    await prisma.$disconnect();
  }
}
```

### Supabase-Specific Features

```typescript
// Real-time subscription setup
export function setupRealtimeSubscriptions(supabase: SupabaseClient) {
  // Subscribe to trip updates
  const tripChannel = supabase
    .channel('trips')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'trips'
      },
      (payload) => {
        console.log('Trip change:', payload);
      }
    )
    .subscribe();
    
  // Subscribe to new messages
  const messageChannel = supabase
    .channel('messages')
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages'
      },
      (payload) => {
        console.log('New message:', payload);
      }
    )
    .subscribe();
}
```

---

*This schema is optimized for Supabase PostgreSQL with Prisma ORM, providing type safety, real-time capabilities, and robust security through RLS policies.*