# Prisma Migration and Seeding Guide

## Overview

This guide covers Prisma setup, migration management, and database seeding for Trip Sync v2. We use Prisma as our ORM to maintain type safety while working with Supabase's PostgreSQL database.

## Initial Setup

### Install Dependencies

```bash
cd trip-sync-saas-v2/apps/api
pnpm add prisma @prisma/client
pnpm add -D @types/node tsx
```

### Initialize Prisma

```bash
npx prisma init
```

This creates:
- `prisma/schema.prisma` - Schema definition file
- `.env` - Environment variables (update with Supabase connection string)

## Complete Prisma Schema

```prisma
// prisma/schema.prisma
generator client {
  provider        = "prisma-client-js"
  previewFeatures = ["postgresqlExtensions"]
}

datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL")
  directUrl = env("DIRECT_DATABASE_URL")
  extensions = [uuid_ossp(map: "uuid-ossp"), pgcrypto]
}

// ==================== USER DOMAIN ====================

model User {
  id               String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  email            String    @unique @db.VarChar(255)
  password         String    @db.VarChar(255)
  name             String    @db.VarChar(255)
  phone            String?   @db.VarChar(20)
  avatar           String?   @db.Text
  emailVerified    Boolean   @default(false) @map("email_verified")
  phoneVerified    Boolean   @default(false) @map("phone_verified")
  preferences      Json      @default("{}")
  lastLoginAt      DateTime? @map("last_login_at")
  createdAt        DateTime  @default(now()) @map("created_at")
  updatedAt        DateTime  @updatedAt @map("updated_at")

  // Relations
  ownedTrips       Trip[]              @relation("TripOwner")
  participations   TripParticipant[]
  expenses         Expense[]           @relation("ExpensePaidBy")
  expenseSplits    ExpenseSplit[]
  messages         Message[]
  notifications    Notification[]
  sessions         Session[]
  devices          Device[]

  @@index([email])
  @@index([createdAt])
  @@map("users")
}

model Session {
  id           String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  userId       String   @map("user_id") @db.Uuid
  deviceId     String?  @map("device_id") @db.Uuid
  token        String   @unique @db.VarChar(255)
  refreshToken String?  @unique @map("refresh_token") @db.VarChar(255)
  ipAddress    String?  @map("ip_address") @db.VarChar(45)
  userAgent    String?  @map("user_agent") @db.Text
  expiresAt    DateTime @map("expires_at")
  createdAt    DateTime @default(now()) @map("created_at")

  // Relations
  user   User    @relation(fields: [userId], references: [id], onDelete: Cascade)
  device Device? @relation(fields: [deviceId], references: [id])

  @@index([userId])
  @@index([token])
  @@index([expiresAt])
  @@map("sessions")
}

model Device {
  id           String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  userId       String   @map("user_id") @db.Uuid
  deviceId     String   @map("device_id") @db.VarChar(255)
  deviceType   String   @map("device_type") @db.VarChar(50)
  deviceName   String?  @map("device_name") @db.VarChar(255)
  pushToken    String?  @unique @map("push_token") @db.VarChar(255)
  lastActiveAt DateTime @default(now()) @map("last_active_at")
  createdAt    DateTime @default(now()) @map("created_at")

  // Relations
  user     User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  sessions Session[]

  @@unique([userId, deviceId])
  @@index([userId])
  @@index([pushToken])
  @@map("devices")
}

// ==================== TRIP DOMAIN ====================

enum TripStatus {
  DRAFT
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
  INVITED
  PENDING
  ACCEPTED
  DECLINED
  REMOVED
}

model Trip {
  id          String     @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  name        String     @db.VarChar(255)
  description String?    @db.Text
  destination String?    @db.VarChar(255)
  startDate   DateTime   @map("start_date")
  endDate     DateTime   @map("end_date")
  status      TripStatus @default(PLANNING)
  coverImage  String?    @map("cover_image") @db.Text
  budget      Decimal?   @db.Decimal(10, 2)
  currency    String     @default("USD") @db.VarChar(3)
  settings    Json       @default("{}")
  metadata    Json       @default("{}")
  ownerId     String     @map("owner_id") @db.Uuid
  createdAt   DateTime   @default(now()) @map("created_at")
  updatedAt   DateTime   @updatedAt @map("updated_at")

  // Relations
  owner         User               @relation("TripOwner", fields: [ownerId], references: [id])
  participants  TripParticipant[]
  expenses      Expense[]
  itinerary     ItineraryItem[]
  messages      Message[]
  media         TripMedia[]
  checklistItems ChecklistItem[]

  @@index([ownerId])
  @@index([status])
  @@index([startDate, endDate])
  @@map("trips")
}

model TripParticipant {
  id        String            @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  tripId    String            @map("trip_id") @db.Uuid
  userId    String            @map("user_id") @db.Uuid
  role      ParticipantRole   @default(MEMBER)
  status    ParticipantStatus @default(PENDING)
  joinedAt  DateTime?         @map("joined_at")
  leftAt    DateTime?         @map("left_at")
  invitedBy String?           @map("invited_by") @db.Uuid
  notes     String?           @db.Text
  createdAt DateTime          @default(now()) @map("created_at")
  updatedAt DateTime          @updatedAt @map("updated_at")

  // Relations
  trip Trip @relation(fields: [tripId], references: [id], onDelete: Cascade)
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([tripId, userId])
  @@index([tripId])
  @@index([userId])
  @@index([status])
  @@map("trip_participants")
}

// ==================== EXPENSE DOMAIN ====================

enum ExpenseStatus {
  PENDING
  APPROVED
  REJECTED
  SETTLED
}

enum SplitType {
  EQUAL
  PERCENTAGE
  AMOUNT
  SHARES
}

model Expense {
  id          String        @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  tripId      String        @map("trip_id") @db.Uuid
  paidById    String        @map("paid_by_id") @db.Uuid
  amount      Decimal       @db.Decimal(10, 2)
  currency    String        @default("USD") @db.VarChar(3)
  category    String        @db.VarChar(50)
  description String        @db.Text
  receiptUrl  String?       @map("receipt_url") @db.Text
  splitType   SplitType     @default(EQUAL) @map("split_type")
  status      ExpenseStatus @default(PENDING)
  date        DateTime      @default(now())
  metadata    Json          @default("{}")
  createdAt   DateTime      @default(now()) @map("created_at")
  updatedAt   DateTime      @updatedAt @map("updated_at")

  // Relations
  trip    Trip           @relation(fields: [tripId], references: [id], onDelete: Cascade)
  paidBy  User           @relation("ExpensePaidBy", fields: [paidById], references: [id])
  splits  ExpenseSplit[]
  
  @@index([tripId])
  @@index([paidById])
  @@index([status])
  @@index([date])
  @@map("expenses")
}

model ExpenseSplit {
  id         String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  expenseId  String   @map("expense_id") @db.Uuid
  userId     String   @map("user_id") @db.Uuid
  amount     Decimal  @db.Decimal(10, 2)
  percentage Decimal? @db.Decimal(5, 2)
  shares     Int?
  isPaid     Boolean  @default(false) @map("is_paid")
  paidAt     DateTime? @map("paid_at")
  createdAt  DateTime @default(now()) @map("created_at")

  // Relations
  expense Expense @relation(fields: [expenseId], references: [id], onDelete: Cascade)
  user    User    @relation(fields: [userId], references: [id])

  @@unique([expenseId, userId])
  @@index([expenseId])
  @@index([userId])
  @@index([isPaid])
  @@map("expense_splits")
}

// ==================== ITINERARY DOMAIN ====================

enum ItemType {
  FLIGHT
  ACCOMMODATION
  ACTIVITY
  RESTAURANT
  TRANSPORT
  OTHER
}

model ItineraryItem {
  id          String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  tripId      String    @map("trip_id") @db.Uuid
  type        ItemType
  title       String    @db.VarChar(255)
  description String?   @db.Text
  location    String?   @db.VarChar(255)
  startTime   DateTime  @map("start_time")
  endTime     DateTime? @map("end_time")
  cost        Decimal?  @db.Decimal(10, 2)
  currency    String?   @db.VarChar(3)
  bookingRef  String?   @map("booking_ref") @db.VarChar(255)
  bookingUrl  String?   @map("booking_url") @db.Text
  notes       String?   @db.Text
  metadata    Json      @default("{}")
  createdAt   DateTime  @default(now()) @map("created_at")
  updatedAt   DateTime  @updatedAt @map("updated_at")

  // Relations
  trip Trip @relation(fields: [tripId], references: [id], onDelete: Cascade)

  @@index([tripId])
  @@index([startTime])
  @@index([type])
  @@map("itinerary_items")
}

// ==================== COMMUNICATION DOMAIN ====================

model Message {
  id        String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  tripId    String   @map("trip_id") @db.Uuid
  userId    String   @map("user_id") @db.Uuid
  content   String   @db.Text
  type      String   @default("text") @db.VarChar(20)
  metadata  Json     @default("{}")
  editedAt  DateTime? @map("edited_at")
  deletedAt DateTime? @map("deleted_at")
  createdAt DateTime @default(now()) @map("created_at")

  // Relations
  trip Trip @relation(fields: [tripId], references: [id], onDelete: Cascade)
  user User @relation(fields: [userId], references: [id])

  @@index([tripId, createdAt])
  @@index([userId])
  @@map("messages")
}

model Notification {
  id        String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  userId    String    @map("user_id") @db.Uuid
  type      String    @db.VarChar(50)
  title     String    @db.VarChar(255)
  body      String    @db.Text
  data      Json      @default("{}")
  isRead    Boolean   @default(false) @map("is_read")
  readAt    DateTime? @map("read_at")
  createdAt DateTime  @default(now()) @map("created_at")

  // Relations
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, isRead])
  @@index([createdAt])
  @@map("notifications")
}

// ==================== MEDIA DOMAIN ====================

model TripMedia {
  id         String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  tripId     String   @map("trip_id") @db.Uuid
  uploadedBy String   @map("uploaded_by") @db.Uuid
  type       String   @db.VarChar(20) // photo, video, document
  url        String   @db.Text
  thumbnailUrl String? @map("thumbnail_url") @db.Text
  caption    String?  @db.Text
  metadata   Json     @default("{}")
  createdAt  DateTime @default(now()) @map("created_at")

  // Relations
  trip Trip @relation(fields: [tripId], references: [id], onDelete: Cascade)

  @@index([tripId])
  @@index([uploadedBy])
  @@map("trip_media")
}

// ==================== CHECKLIST DOMAIN ====================

model ChecklistItem {
  id          String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  tripId      String   @map("trip_id") @db.Uuid
  title       String   @db.VarChar(255)
  isCompleted Boolean  @default(false) @map("is_completed")
  completedBy String?  @map("completed_by") @db.Uuid
  completedAt DateTime? @map("completed_at")
  assignedTo  String?  @map("assigned_to") @db.Uuid
  dueDate     DateTime? @map("due_date")
  priority    Int      @default(0)
  category    String?  @db.VarChar(50)
  notes       String?  @db.Text
  createdAt   DateTime @default(now()) @map("created_at")
  updatedAt   DateTime @updatedAt @map("updated_at")

  // Relations
  trip Trip @relation(fields: [tripId], references: [id], onDelete: Cascade)

  @@index([tripId, isCompleted])
  @@index([assignedTo])
  @@map("checklist_items")
}
```

## Migration Commands

### Create Initial Migration

```bash
# Generate migration from schema
npx prisma migrate dev --name init

# This will:
# 1. Create migration SQL files in prisma/migrations/
# 2. Apply migration to database
# 3. Generate Prisma Client
```

### Common Migration Scenarios

#### Add New Field

```prisma
// Update schema.prisma
model User {
  // ... existing fields
  bio String? @db.Text // New field
}
```

```bash
npx prisma migrate dev --name add_user_bio
```

#### Create New Model

```prisma
model TripReview {
  id        String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  tripId    String   @map("trip_id") @db.Uuid
  userId    String   @map("user_id") @db.Uuid
  rating    Int
  comment   String?  @db.Text
  createdAt DateTime @default(now()) @map("created_at")

  trip Trip @relation(fields: [tripId], references: [id])
  user User @relation(fields: [userId], references: [id])

  @@unique([tripId, userId])
  @@map("trip_reviews")
}
```

```bash
npx prisma migrate dev --name add_trip_reviews
```

#### Add Index

```prisma
model Trip {
  // ... existing fields
  
  @@index([status, startDate]) // New composite index
}
```

```bash
npx prisma migrate dev --name add_trip_status_date_index
```

### Production Migrations

```bash
# Generate migration without applying
npx prisma migrate dev --create-only --name feature_name

# Review generated SQL
cat prisma/migrations/*/migration.sql

# Apply migration in production
npx prisma migrate deploy
```

## Database Seeding

### Create Seed File

```typescript
// prisma/seed.ts
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { faker } from '@faker-js/faker';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting database seed...');

  // Clean existing data (development only!)
  if (process.env.NODE_ENV === 'development') {
    await cleanDatabase();
  }

  // Create users
  const users = await createUsers();
  
  // Create trips
  const trips = await createTrips(users);
  
  // Create expenses
  await createExpenses(trips, users);
  
  // Create itinerary items
  await createItineraryItems(trips);
  
  // Create messages
  await createMessages(trips, users);

  console.log('✅ Seed completed successfully');
}

async function cleanDatabase() {
  console.log('🧹 Cleaning database...');
  
  // Delete in order of dependencies
  await prisma.message.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.checklistItem.deleteMany();
  await prisma.tripMedia.deleteMany();
  await prisma.itineraryItem.deleteMany();
  await prisma.expenseSplit.deleteMany();
  await prisma.expense.deleteMany();
  await prisma.tripParticipant.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.session.deleteMany();
  await prisma.device.deleteMany();
  await prisma.user.deleteMany();
}

async function createUsers() {
  console.log('👥 Creating users...');

  const hashedPassword = await bcrypt.hash('Password123!', 10);

  const users = await Promise.all([
    // Test users with known credentials
    prisma.user.create({
      data: {
        email: 'alice@example.com',
        password: hashedPassword,
        name: 'Alice Johnson',
        phone: '+1234567890',
        emailVerified: true,
        preferences: {
          notifications: true,
          theme: 'light',
          language: 'en'
        }
      }
    }),
    prisma.user.create({
      data: {
        email: 'bob@example.com',
        password: hashedPassword,
        name: 'Bob Smith',
        phone: '+1234567891',
        emailVerified: true,
        preferences: {
          notifications: true,
          theme: 'dark',
          language: 'en'
        }
      }
    }),
    prisma.user.create({
      data: {
        email: 'charlie@example.com',
        password: hashedPassword,
        name: 'Charlie Brown',
        emailVerified: true
      }
    }),
    // Random users
    ...Array.from({ length: 7 }, () => ({
      email: faker.internet.email(),
      password: hashedPassword,
      name: faker.person.fullName(),
      phone: faker.phone.number(),
      emailVerified: faker.datatype.boolean()
    })).map(data => prisma.user.create({ data }))
  ]);

  console.log(`✅ Created ${users.length} users`);
  return users;
}

async function createTrips(users: any[]) {
  console.log('✈️ Creating trips...');

  const trips = [];

  // Create past trip
  const pastTrip = await prisma.trip.create({
    data: {
      name: 'Summer in Europe',
      description: 'Backpacking through Western Europe',
      destination: 'Europe',
      startDate: new Date('2024-06-01'),
      endDate: new Date('2024-06-15'),
      status: 'COMPLETED',
      budget: 5000,
      currency: 'EUR',
      ownerId: users[0].id,
      participants: {
        create: [
          {
            userId: users[0].id,
            role: 'OWNER',
            status: 'ACCEPTED',
            joinedAt: new Date('2024-05-01')
          },
          {
            userId: users[1].id,
            role: 'ADMIN',
            status: 'ACCEPTED',
            joinedAt: new Date('2024-05-02')
          },
          {
            userId: users[2].id,
            role: 'MEMBER',
            status: 'ACCEPTED',
            joinedAt: new Date('2024-05-03')
          }
        ]
      }
    }
  });
  trips.push(pastTrip);

  // Create current trip
  const currentTrip = await prisma.trip.create({
    data: {
      name: 'Winter Ski Trip',
      description: 'Skiing in the Alps',
      destination: 'Switzerland',
      startDate: new Date('2024-12-20'),
      endDate: new Date('2024-12-27'),
      status: 'CONFIRMED',
      budget: 3000,
      currency: 'CHF',
      ownerId: users[1].id,
      participants: {
        create: [
          {
            userId: users[1].id,
            role: 'OWNER',
            status: 'ACCEPTED',
            joinedAt: new Date('2024-11-01')
          },
          {
            userId: users[0].id,
            role: 'MEMBER',
            status: 'ACCEPTED',
            joinedAt: new Date('2024-11-02')
          },
          {
            userId: users[3].id,
            role: 'MEMBER',
            status: 'PENDING'
          }
        ]
      }
    }
  });
  trips.push(currentTrip);

  // Create future trip
  const futureTrip = await prisma.trip.create({
    data: {
      name: 'Japan Adventure',
      description: 'Exploring Japanese culture and cuisine',
      destination: 'Japan',
      startDate: new Date('2025-03-15'),
      endDate: new Date('2025-03-30'),
      status: 'PLANNING',
      budget: 8000,
      currency: 'JPY',
      ownerId: users[0].id,
      participants: {
        create: [
          {
            userId: users[0].id,
            role: 'OWNER',
            status: 'ACCEPTED',
            joinedAt: new Date()
          }
        ]
      }
    }
  });
  trips.push(futureTrip);

  console.log(`✅ Created ${trips.length} trips`);
  return trips;
}

async function createExpenses(trips: any[], users: any[]) {
  console.log('💰 Creating expenses...');

  const expenses = [];
  const categories = ['accommodation', 'food', 'transport', 'activities', 'shopping', 'other'];

  // Create expenses for completed trip
  for (let i = 0; i < 10; i++) {
    const expense = await prisma.expense.create({
      data: {
        tripId: trips[0].id,
        paidById: users[i % 3].id,
        amount: faker.number.float({ min: 20, max: 500, precision: 0.01 }),
        currency: 'EUR',
        category: faker.helpers.arrayElement(categories),
        description: faker.commerce.productDescription(),
        date: faker.date.between({ 
          from: new Date('2024-06-01'), 
          to: new Date('2024-06-15') 
        }),
        status: 'SETTLED',
        splitType: 'EQUAL',
        splits: {
          create: [
            {
              userId: users[0].id,
              amount: faker.number.float({ min: 10, max: 200, precision: 0.01 }),
              isPaid: true,
              paidAt: new Date('2024-06-20')
            },
            {
              userId: users[1].id,
              amount: faker.number.float({ min: 10, max: 200, precision: 0.01 }),
              isPaid: true,
              paidAt: new Date('2024-06-20')
            },
            {
              userId: users[2].id,
              amount: faker.number.float({ min: 10, max: 200, precision: 0.01 }),
              isPaid: true,
              paidAt: new Date('2024-06-20')
            }
          ]
        }
      }
    });
    expenses.push(expense);
  }

  // Create expenses for current trip
  for (let i = 0; i < 5; i++) {
    const expense = await prisma.expense.create({
      data: {
        tripId: trips[1].id,
        paidById: users[i % 2].id,
        amount: faker.number.float({ min: 50, max: 300, precision: 0.01 }),
        currency: 'CHF',
        category: faker.helpers.arrayElement(categories),
        description: faker.commerce.productDescription(),
        date: new Date(),
        status: 'PENDING',
        splitType: 'EQUAL',
        splits: {
          create: [
            {
              userId: users[0].id,
              amount: faker.number.float({ min: 25, max: 150, precision: 0.01 }),
              isPaid: false
            },
            {
              userId: users[1].id,
              amount: faker.number.float({ min: 25, max: 150, precision: 0.01 }),
              isPaid: false
            }
          ]
        }
      }
    });
    expenses.push(expense);
  }

  console.log(`✅ Created ${expenses.length} expenses`);
  return expenses;
}

async function createItineraryItems(trips: any[]) {
  console.log('📅 Creating itinerary items...');

  const items = [];
  const types: any[] = ['FLIGHT', 'ACCOMMODATION', 'ACTIVITY', 'RESTAURANT', 'TRANSPORT'];

  for (const trip of trips.slice(0, 2)) { // Only for past and current trips
    for (let i = 0; i < 5; i++) {
      const item = await prisma.itineraryItem.create({
        data: {
          tripId: trip.id,
          type: faker.helpers.arrayElement(types),
          title: faker.company.name(),
          description: faker.lorem.sentence(),
          location: faker.location.city(),
          startTime: faker.date.between({ 
            from: trip.startDate, 
            to: trip.endDate 
          }),
          cost: faker.number.float({ min: 50, max: 500, precision: 0.01 }),
          currency: trip.currency,
          bookingRef: faker.string.alphanumeric(8).toUpperCase()
        }
      });
      items.push(item);
    }
  }

  console.log(`✅ Created ${items.length} itinerary items`);
  return items;
}

async function createMessages(trips: any[], users: any[]) {
  console.log('💬 Creating messages...');

  const messages = [];

  for (const trip of trips.slice(0, 2)) { // Only for past and current trips
    for (let i = 0; i < 10; i++) {
      const message = await prisma.message.create({
        data: {
          tripId: trip.id,
          userId: users[i % 3].id,
          content: faker.lorem.sentence(),
          type: 'text',
          createdAt: faker.date.recent({ days: 30 })
        }
      });
      messages.push(message);
    }
  }

  console.log(`✅ Created ${messages.length} messages`);
  return messages;
}

// Execute seed
main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
```

### Add Seed Script to package.json

```json
{
  "scripts": {
    "db:seed": "tsx prisma/seed.ts",
    "db:seed:prod": "NODE_ENV=production tsx prisma/seed.ts",
    "db:reset": "prisma migrate reset --force",
    "db:push": "prisma db push",
    "db:pull": "prisma db pull",
    "db:generate": "prisma generate",
    "db:studio": "prisma studio"
  },
  "prisma": {
    "seed": "tsx prisma/seed.ts"
  }
}
```

## Environment-Specific Configuration

### Development

```env
# .env.development
DATABASE_URL="postgresql://postgres:postgres@localhost:54322/postgres"
DIRECT_DATABASE_URL="postgresql://postgres:postgres@localhost:54322/postgres"
```

### Staging

```env
# .env.staging
DATABASE_URL="postgresql://postgres:[PASSWORD]@db.[PROJECT_ID].supabase.co:6543/postgres?pgbouncer=true"
DIRECT_DATABASE_URL="postgresql://postgres:[PASSWORD]@db.[PROJECT_ID].supabase.co:5432/postgres"
```

### Production

```env
# .env.production
DATABASE_URL="postgresql://postgres:[PASSWORD]@db.[PROJECT_ID].supabase.co:6543/postgres?pgbouncer=true&connection_limit=1"
DIRECT_DATABASE_URL="postgresql://postgres:[PASSWORD]@db.[PROJECT_ID].supabase.co:5432/postgres"
```

## Migration Best Practices

### 1. Review Before Applying

```bash
# Generate migration without applying
npx prisma migrate dev --create-only

# Review the SQL
cat prisma/migrations/*/migration.sql

# Apply if correct
npx prisma migrate dev
```

### 2. Handle Breaking Changes

```typescript
// prisma/migrations/custom/backfill.ts
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function backfillData() {
  // Update existing records before schema change
  await prisma.$executeRaw`
    UPDATE users 
    SET preferences = '{}' 
    WHERE preferences IS NULL
  `;
}

backfillData()
  .then(() => console.log('Backfill complete'))
  .catch(console.error)
  .finally(() => prisma.$disconnect());
```

### 3. Rollback Strategy

```bash
# Create backup before migration
pg_dump $DATABASE_URL > backup_$(date +%Y%m%d_%H%M%S).sql

# If migration fails, restore
psql $DATABASE_URL < backup_[timestamp].sql

# Reset to specific migration
npx prisma migrate resolve --applied [migration_name]
```

## Database Maintenance

### Analyze Tables

```sql
-- Update statistics for query optimizer
ANALYZE users;
ANALYZE trips;
ANALYZE expenses;
```

### Vacuum Tables

```sql
-- Reclaim storage and update statistics
VACUUM ANALYZE users;
VACUUM ANALYZE trips;
VACUUM ANALYZE expenses;
```

### Check Index Usage

```sql
-- Find unused indexes
SELECT 
  schemaname,
  tablename,
  indexname,
  idx_scan,
  idx_tup_read,
  idx_tup_fetch
FROM pg_stat_user_indexes
WHERE idx_scan = 0
ORDER BY schemaname, tablename;
```

## Common Issues and Solutions

### Issue: Migration Locked

```bash
# Check for locks
SELECT * FROM pg_locks WHERE NOT granted;

# Kill blocking process
SELECT pg_terminate_backend(pid) 
FROM pg_stat_activity 
WHERE state = 'idle in transaction';
```

### Issue: Schema Drift

```bash
# Reset database to match schema
npx prisma db push --force-reset

# Or pull current database state
npx prisma db pull
```

### Issue: Connection Pool Exhausted

```typescript
// Use connection pooling
const prisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DATABASE_URL,
    },
  },
  log: ['error', 'warn'],
  errorFormat: 'minimal',
});

// Implement connection middleware
prisma.$use(async (params, next) => {
  const before = Date.now();
  const result = await next(params);
  const after = Date.now();
  
  if (after - before > 1000) {
    console.warn(`Slow query: ${params.model}.${params.action} took ${after - before}ms`);
  }
  
  return result;
});
```

## Summary

This migration and seeding guide provides:

1. **Complete Schema**: All models with proper relationships
2. **Migration Strategy**: Development and production workflows
3. **Seeding System**: Comprehensive test data generation
4. **Best Practices**: Review, backup, and rollback procedures
5. **Maintenance**: Database optimization and monitoring

The setup ensures type-safe database operations while maintaining flexibility through Prisma's migration system.