# Supabase Setup and Configuration Guide

## Prerequisites

- Node.js 18+ and pnpm installed
- Supabase account created at [supabase.com](https://supabase.com)
- Git repository cloned locally

## Step 1: Create Supabase Project

1. **Log into Supabase Dashboard**
   - Navigate to [app.supabase.com](https://app.supabase.com)
   - Click "New Project"

2. **Configure Project Settings**
   ```yaml
   Project Name: trip-sync-v2
   Database Password: [Generate strong password]
   Region: Select closest to target users
   Pricing Plan: Start with Free tier
   ```

3. **Save Connection Details**
   ```bash
   # Project URL
   SUPABASE_URL=https://[PROJECT_ID].supabase.co
   
   # Anon/Public Key (safe for frontend)
   SUPABASE_ANON_KEY=[YOUR_ANON_KEY]
   
   # Service Role Key (backend only - NEVER expose)
   SUPABASE_SERVICE_KEY=[YOUR_SERVICE_KEY]
   
   # Database URL (for Prisma)
   DATABASE_URL=postgresql://postgres:[PASSWORD]@db.[PROJECT_ID].supabase.co:5432/postgres
   ```

## Step 2: Environment Configuration

### Backend API (.env files)

Create environment files in `/trip-sync-saas-v2/apps/api/`:

```bash
# .env.development
NODE_ENV=development
PORT=3000

# Supabase
SUPABASE_URL=https://[PROJECT_ID].supabase.co
SUPABASE_SERVICE_KEY=[YOUR_SERVICE_KEY]

# Database (for Prisma)
DATABASE_URL=postgresql://postgres:[PASSWORD]@db.[PROJECT_ID].supabase.co:5432/postgres

# Redis (Upstash)
REDIS_URL=redis://default:[PASSWORD]@[ENDPOINT].upstash.io:6379

# Auth
JWT_SECRET=[GENERATE_SECRET]
AUTH_DOMAIN=trip-sync-v2.auth0.com
AUTH_CLIENT_ID=[AUTH0_CLIENT_ID]
AUTH_CLIENT_SECRET=[AUTH0_CLIENT_SECRET]
```

### Mobile App (.env files)

Update environment files in `/trip-sync-mobile-v2/`:

```bash
# .env.development
# API Configuration
API_URL=http://localhost:3000
WS_URL=ws://localhost:3000

# Supabase (for real-time features)
SUPABASE_URL=https://[PROJECT_ID].supabase.co
SUPABASE_ANON_KEY=[YOUR_ANON_KEY]

# Auth0
AUTH0_DOMAIN=trip-sync-v2.auth0.com
AUTH0_CLIENT_ID=[AUTH0_CLIENT_ID]
```

## Step 3: Database Setup

### Enable Row Level Security (RLS)

1. **Navigate to Database → Tables**
2. **Enable RLS for all tables**
3. **Create RLS Policies**

```sql
-- Enable RLS on core tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;

-- Policy: Users can read their own data
CREATE POLICY "Users can view own profile" ON users
  FOR SELECT USING (auth.uid() = id);

-- Policy: Users can update their own data
CREATE POLICY "Users can update own profile" ON users
  FOR UPDATE USING (auth.uid() = id);

-- Policy: Users can view trips they participate in
CREATE POLICY "View participating trips" ON trips
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM trip_participants
      WHERE trip_participants.trip_id = trips.id
      AND trip_participants.user_id = auth.uid()
    )
  );

-- Policy: Trip owners can update their trips
CREATE POLICY "Owners can update trips" ON trips
  FOR UPDATE USING (owner_id = auth.uid());

-- Policy: Users can view expenses for their trips
CREATE POLICY "View trip expenses" ON expenses
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM trip_participants
      WHERE trip_participants.trip_id = expenses.trip_id
      AND trip_participants.user_id = auth.uid()
    )
  );
```

### Configure Real-time Subscriptions

```sql
-- Enable real-time for specific tables
ALTER PUBLICATION supabase_realtime ADD TABLE trips;
ALTER PUBLICATION supabase_realtime ADD TABLE expenses;
ALTER PUBLICATION supabase_realtime ADD TABLE messages;
ALTER PUBLICATION supabase_realtime ADD TABLE notifications;

-- Create real-time triggers for updates
CREATE OR REPLACE FUNCTION notify_trip_changes()
RETURNS trigger AS $$
BEGIN
  PERFORM pg_notify(
    'trip_changes',
    json_build_object(
      'action', TG_OP,
      'trip_id', NEW.id,
      'updated_at', NEW.updated_at
    )::text
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trip_changes_trigger
AFTER INSERT OR UPDATE OR DELETE ON trips
FOR EACH ROW EXECUTE FUNCTION notify_trip_changes();
```

## Step 4: Storage Configuration

### Setup Storage Buckets

```javascript
// Using Supabase Dashboard or SDK
const { data, error } = await supabase
  .storage
  .createBucket('trip-media', {
    public: false,
    fileSizeLimit: 10485760, // 10MB
    allowedMimeTypes: ['image/*', 'application/pdf']
  });

const { data: receipts } = await supabase
  .storage
  .createBucket('expense-receipts', {
    public: false,
    fileSizeLimit: 5242880, // 5MB
    allowedMimeTypes: ['image/*', 'application/pdf']
  });
```

### Storage Policies

```sql
-- Policy: Users can upload to their trip folders
CREATE POLICY "Upload trip media" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'trip-media' AND
    auth.uid()::text = (storage.foldername(name))[1]
  );

-- Policy: Users can view media for their trips
CREATE POLICY "View trip media" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'trip-media' AND
    EXISTS (
      SELECT 1 FROM trip_participants
      WHERE trip_participants.trip_id = (storage.foldername(name))[2]::uuid
      AND trip_participants.user_id = auth.uid()
    )
  );
```

## Step 5: Edge Functions Setup

### Deploy Edge Functions

```bash
# Install Supabase CLI
npm install -g supabase

# Login to Supabase
supabase login

# Initialize project
supabase init

# Create edge function
supabase functions new process-expense

# Deploy function
supabase functions deploy process-expense
```

### Example Edge Function

```typescript
// supabase/functions/process-expense/index.ts
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

serve(async (req) => {
  const { expense_id, action } = await req.json();
  
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  );

  // Process expense logic
  const { data, error } = await supabase
    .from('expenses')
    .update({ 
      status: action === 'approve' ? 'approved' : 'rejected',
      processed_at: new Date().toISOString()
    })
    .eq('id', expense_id);

  return new Response(
    JSON.stringify({ success: !error, data }),
    { headers: { "Content-Type": "application/json" } }
  );
});
```

## Step 6: Authentication Integration

### Configure Auth Providers

1. **Navigate to Authentication → Providers**
2. **Enable Email/Password**
3. **Configure OAuth Providers**

```javascript
// Example: Configure Google OAuth
const { data, error } = await supabase.auth.signInWithOAuth({
  provider: 'google',
  options: {
    redirectTo: 'https://yourapp.com/auth/callback',
    scopes: 'email profile'
  }
});
```

### Auth Hooks

```sql
-- Create user profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
  INSERT INTO public.users (id, email, created_at)
  VALUES (new.id, new.email, now());
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
```

## Step 7: Monitoring and Logging

### Enable Database Logging

```sql
-- Enable query logging for debugging
ALTER DATABASE postgres SET log_statement = 'all';
ALTER DATABASE postgres SET log_duration = on;
```

### Setup Monitoring Alerts

1. **Navigate to Database → Monitoring**
2. **Configure alerts for:**
   - Database size > 80%
   - Connection pool exhaustion
   - Slow queries > 1s
   - Failed authentication attempts

## Step 8: Security Hardening

### API Security

```javascript
// Rate limiting configuration
const rateLimitRules = {
  'auth/*': { 
    points: 5, 
    duration: 60, 
    blockDuration: 600 
  },
  'api/*': { 
    points: 100, 
    duration: 60, 
    blockDuration: 60 
  }
};
```

### Database Security

```sql
-- Revoke unnecessary permissions
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON DATABASE postgres FROM PUBLIC;

-- Create application role with minimal permissions
CREATE ROLE app_user WITH LOGIN PASSWORD '[SECURE_PASSWORD]';
GRANT USAGE ON SCHEMA public TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
```

## Step 9: Backup Configuration

### Automated Backups

1. **Navigate to Database → Backups**
2. **Configure daily backups**
3. **Set retention period (7-30 days)**
4. **Enable Point-in-Time Recovery (PITR)**

### Manual Backup Script

```bash
#!/bin/bash
# backup.sh
pg_dump $DATABASE_URL > backup_$(date +%Y%m%d_%H%M%S).sql
aws s3 cp backup_*.sql s3://trip-sync-backups/
```

## Step 10: Development Workflow

### Local Development with Supabase

```bash
# Start local Supabase
supabase start

# Local URLs
# API URL: http://localhost:54321
# DB URL: postgresql://postgres:postgres@localhost:54322/postgres
# Studio URL: http://localhost:54323

# Stop local Supabase
supabase stop
```

### Database Migrations

```bash
# Generate migration from schema changes
supabase db diff -f "add_user_preferences"

# Apply migrations
supabase db push

# Reset database (development only)
supabase db reset
```

## Troubleshooting

### Common Issues

1. **RLS Policies Blocking Access**
   ```sql
   -- Debug RLS policies
   SET ROLE postgres;
   SELECT * FROM trips; -- Should work
   SET ROLE authenticated;
   SELECT * FROM trips; -- Test with user context
   ```

2. **Real-time Not Working**
   - Check if table is added to publication
   - Verify WebSocket connection is established
   - Check browser console for errors

3. **Storage Upload Failures**
   - Verify bucket policies
   - Check file size limits
   - Ensure correct MIME types

## Next Steps

1. Complete [Abstraction Layer Implementation](./02-abstraction-layer-examples.md)
2. Setup [Domain Module Structure](./03-domain-module-structure.md)
3. Configure [Prisma Migrations](./04-prisma-migration-guide.md)

---

*For detailed API documentation, visit the [Supabase Docs](https://supabase.com/docs)*