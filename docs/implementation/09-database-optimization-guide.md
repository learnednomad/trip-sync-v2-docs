# Database Optimization Guide

## Overview

This guide provides comprehensive PostgreSQL optimization strategies for Trip Sync v2, designed to scale from 100 to 1M+ users on Coolify infrastructure.

## PostgreSQL Configuration Optimization

### 1. Memory Configuration

```ini
# postgresql.conf - Optimized for 4GB RAM VPS

# Memory Settings (25% of RAM for shared buffers)
shared_buffers = 1GB              # 25% of 4GB RAM
effective_cache_size = 3GB        # 75% of RAM
maintenance_work_mem = 256MB      # For VACUUM, CREATE INDEX
work_mem = 16MB                   # Per sort/hash operation
wal_buffers = 16MB               # Write-ahead log buffers

# Connection Settings
max_connections = 100             # Adjust based on app needs
superuser_reserved_connections = 3

# Checkpoint Settings
checkpoint_timeout = 15min
checkpoint_completion_target = 0.9
max_wal_size = 2GB
min_wal_size = 512MB

# Query Planner
random_page_cost = 1.1           # SSD optimization
effective_io_concurrency = 200   # SSD optimization
default_statistics_target = 100  # Better query plans

# Logging
log_min_duration_statement = 100 # Log slow queries > 100ms
log_checkpoints = on
log_connections = on
log_disconnections = on
log_lock_waits = on
log_temp_files = 0

# Autovacuum
autovacuum = on
autovacuum_max_workers = 4
autovacuum_naptime = 30s
autovacuum_vacuum_scale_factor = 0.1
autovacuum_analyze_scale_factor = 0.05

# Parallel Query Execution
max_parallel_workers_per_gather = 2
max_parallel_workers = 4
max_parallel_maintenance_workers = 2
```

### 2. Connection Pooling with PgBouncer

```ini
# pgbouncer.ini
[databases]
tripsync = host=localhost port=5432 dbname=tripsync

[pgbouncer]
listen_addr = *
listen_port = 6432
auth_type = md5
auth_file = /etc/pgbouncer/userlist.txt
pool_mode = transaction
max_client_conn = 1000
default_pool_size = 25
min_pool_size = 5
reserve_pool_size = 5
reserve_pool_timeout = 3
max_db_connections = 100
max_user_connections = 100

# Performance
server_idle_timeout = 600
server_lifetime = 3600
server_connect_timeout = 15
query_wait_timeout = 120

# Logging
log_connections = 1
log_disconnections = 1
log_pooler_errors = 1
stats_period = 60
```

## Schema Optimization

### 1. Optimal Table Design

```sql
-- Optimized trips table with proper data types and constraints
CREATE TABLE trips (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    destination VARCHAR(255) NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'draft',
    estimated_budget DECIMAL(10,2),
    actual_budget DECIMAL(10,2),
    currency CHAR(3) DEFAULT 'USD',
    max_participants SMALLINT DEFAULT 10,
    is_public BOOLEAN DEFAULT false,
    invite_code VARCHAR(20) UNIQUE,
    cover_image_url TEXT,
    
    -- Denormalized fields for performance
    participant_count SMALLINT DEFAULT 0,
    expense_count INTEGER DEFAULT 0,
    activity_count INTEGER DEFAULT 0,
    last_activity_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    
    -- Metadata
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMPTZ,
    
    -- Constraints
    CONSTRAINT valid_dates CHECK (end_date > start_date),
    CONSTRAINT valid_budget CHECK (estimated_budget >= 0 AND actual_budget >= 0),
    CONSTRAINT valid_participants CHECK (max_participants > 0 AND max_participants <= 100),
    CONSTRAINT valid_status CHECK (status IN ('draft', 'planned', 'active', 'completed', 'cancelled', 'archived'))
) PARTITION BY RANGE (created_at);

-- Create partitions for better performance
CREATE TABLE trips_2025_q1 PARTITION OF trips
    FOR VALUES FROM ('2025-01-01') TO ('2025-04-01');

CREATE TABLE trips_2025_q2 PARTITION OF trips
    FOR VALUES FROM ('2025-04-01') TO ('2025-07-01');

-- Add indexes after table creation
CREATE INDEX idx_trips_owner_status ON trips(owner_id, status) WHERE deleted_at IS NULL;
CREATE INDEX idx_trips_destination ON trips(destination) WHERE is_public = true;
CREATE INDEX idx_trips_dates ON trips(start_date, end_date) WHERE status = 'active';
CREATE INDEX idx_trips_invite ON trips(invite_code) WHERE invite_code IS NOT NULL;

-- Full-text search index
CREATE INDEX idx_trips_search ON trips USING gin(
    to_tsvector('english', title || ' ' || COALESCE(description, '') || ' ' || destination)
);
```

### 2. Optimized User Table

```sql
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email CITEXT UNIQUE NOT NULL,
    username CITEXT UNIQUE NOT NULL,
    display_name VARCHAR(255),
    bio TEXT,
    profile_image_url TEXT,
    cover_image_url TEXT,
    
    -- Authentication
    auth_provider VARCHAR(20) NOT NULL DEFAULT 'email',
    auth_provider_id VARCHAR(255),
    email_verified BOOLEAN DEFAULT false,
    phone VARCHAR(20),
    phone_verified BOOLEAN DEFAULT false,
    
    -- Preferences stored as JSONB for flexibility
    preferences JSONB DEFAULT '{}',
    notification_settings JSONB DEFAULT '{}',
    
    -- Statistics (denormalized for performance)
    trip_count INTEGER DEFAULT 0,
    completed_trip_count INTEGER DEFAULT 0,
    total_distance_km INTEGER DEFAULT 0,
    countries_visited TEXT[] DEFAULT '{}',
    
    -- Status
    is_active BOOLEAN DEFAULT true,
    is_premium BOOLEAN DEFAULT false,
    premium_until TIMESTAMPTZ,
    last_login_at TIMESTAMPTZ,
    last_activity_at TIMESTAMPTZ,
    
    -- Metadata
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMPTZ
);

-- Indexes
CREATE INDEX idx_users_email ON users(email) WHERE deleted_at IS NULL;
CREATE INDEX idx_users_username ON users(username) WHERE deleted_at IS NULL;
CREATE INDEX idx_users_active ON users(is_active, last_activity_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_users_premium ON users(is_premium, premium_until) WHERE is_premium = true;

-- GIN index for JSONB queries
CREATE INDEX idx_users_preferences ON users USING gin(preferences);
CREATE INDEX idx_users_notifications ON users USING gin(notification_settings);
```

### 3. High-Performance Junction Tables

```sql
-- Optimized trip participants with covering index
CREATE TABLE trip_participants (
    trip_id UUID NOT NULL,
    user_id UUID NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'participant',
    joined_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    confirmed_at TIMESTAMPTZ,
    declined_at TIMESTAMPTZ,
    left_at TIMESTAMPTZ,
    
    PRIMARY KEY (trip_id, user_id),
    FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    
    CONSTRAINT valid_role CHECK (role IN ('owner', 'co-organizer', 'participant', 'viewer'))
);

-- Covering indexes for common queries
CREATE INDEX idx_participants_user ON trip_participants(user_id, trip_id, role) 
    WHERE left_at IS NULL AND declined_at IS NULL;
CREATE INDEX idx_participants_trip ON trip_participants(trip_id, role, joined_at) 
    WHERE confirmed_at IS NOT NULL;
```

## Advanced Indexing Strategies

### 1. Composite and Covering Indexes

```sql
-- Composite indexes for common query patterns
CREATE INDEX idx_trips_user_dates ON trips(owner_id, start_date, end_date) 
    INCLUDE (title, destination, status)
    WHERE deleted_at IS NULL;

-- Partial indexes for specific queries
CREATE INDEX idx_active_trips ON trips(start_date, end_date) 
    WHERE status = 'active' AND deleted_at IS NULL;

CREATE INDEX idx_upcoming_trips ON trips(owner_id, start_date) 
    WHERE status = 'planned' AND start_date > CURRENT_DATE;

-- BRIN indexes for time-series data
CREATE INDEX idx_trips_created_brin ON trips USING brin(created_at);
CREATE INDEX idx_expenses_created_brin ON expenses USING brin(created_at);

-- Hash indexes for equality checks (PostgreSQL 10+)
CREATE INDEX idx_trips_invite_hash ON trips USING hash(invite_code);
```

### 2. Full-Text Search Optimization

```sql
-- Create text search configuration
CREATE TEXT SEARCH CONFIGURATION trip_search (COPY = english);

-- Add text search columns
ALTER TABLE trips ADD COLUMN search_vector tsvector;

-- Update search vector
UPDATE trips SET search_vector = 
    setweight(to_tsvector('english', title), 'A') ||
    setweight(to_tsvector('english', COALESCE(description, '')), 'B') ||
    setweight(to_tsvector('english', destination), 'A');

-- Create GIN index
CREATE INDEX idx_trips_fts ON trips USING gin(search_vector);

-- Trigger to maintain search vector
CREATE OR REPLACE FUNCTION trips_search_trigger() RETURNS trigger AS $$
BEGIN
    NEW.search_vector := 
        setweight(to_tsvector('english', NEW.title), 'A') ||
        setweight(to_tsvector('english', COALESCE(NEW.description, '')), 'B') ||
        setweight(to_tsvector('english', NEW.destination), 'A');
    RETURN NEW;
END
$$ LANGUAGE plpgsql;

CREATE TRIGGER trips_search_update 
    BEFORE INSERT OR UPDATE ON trips
    FOR EACH ROW EXECUTE FUNCTION trips_search_trigger();

-- Query example
SELECT * FROM trips 
WHERE search_vector @@ plainto_tsquery('english', 'paris summer')
ORDER BY ts_rank(search_vector, plainto_tsquery('english', 'paris summer')) DESC;
```

### 3. Geospatial Indexing

```sql
-- Enable PostGIS extension
CREATE EXTENSION IF NOT EXISTS postgis;

-- Add location columns
ALTER TABLE trips ADD COLUMN location GEOGRAPHY(POINT, 4326);
ALTER TABLE activities ADD COLUMN location GEOGRAPHY(POINT, 4326);

-- Create spatial indexes
CREATE INDEX idx_trips_location ON trips USING gist(location);
CREATE INDEX idx_activities_location ON activities USING gist(location);

-- Query nearby trips
SELECT * FROM trips
WHERE ST_DWithin(
    location,
    ST_MakePoint(-73.935242, 40.730610)::geography,
    10000 -- 10km radius
)
ORDER BY location <-> ST_MakePoint(-73.935242, 40.730610)::geography;
```

## Query Optimization

### 1. Optimized Common Queries

```sql
-- Get user's trips with participants (optimized)
WITH user_trips AS (
    SELECT t.*, 
           COUNT(tp.user_id) FILTER (WHERE tp.confirmed_at IS NOT NULL) as confirmed_participants
    FROM trips t
    LEFT JOIN trip_participants tp ON t.id = tp.trip_id
    WHERE t.owner_id = $1 
       OR tp.user_id = $1
    GROUP BY t.id
)
SELECT * FROM user_trips
ORDER BY start_date DESC
LIMIT 20;

-- Get trip statistics (using materialized view)
CREATE MATERIALIZED VIEW trip_stats AS
SELECT 
    DATE_TRUNC('month', created_at) as month,
    COUNT(*) as trip_count,
    COUNT(DISTINCT owner_id) as unique_creators,
    AVG(participant_count) as avg_participants,
    percentile_cont(0.5) WITHIN GROUP (ORDER BY estimated_budget) as median_budget
FROM trips
WHERE deleted_at IS NULL
GROUP BY DATE_TRUNC('month', created_at);

CREATE UNIQUE INDEX ON trip_stats(month);

-- Refresh periodically
REFRESH MATERIALIZED VIEW CONCURRENTLY trip_stats;
```

### 2. Query Plan Analysis

```sql
-- Enable query plan visualization
SET track_io_timing = on;

-- Analyze query performance
EXPLAIN (ANALYZE, BUFFERS, VERBOSE) 
SELECT t.*, u.username, u.profile_image_url
FROM trips t
JOIN users u ON t.owner_id = u.id
WHERE t.status = 'active'
  AND t.start_date BETWEEN '2025-01-01' AND '2025-12-31'
ORDER BY t.participant_count DESC
LIMIT 10;

-- Check index usage
SELECT 
    schemaname,
    tablename,
    indexname,
    idx_scan,
    idx_tup_read,
    idx_tup_fetch,
    pg_size_pretty(pg_relation_size(indexrelid)) as index_size
FROM pg_stat_user_indexes
WHERE schemaname = 'public'
ORDER BY idx_scan DESC;

-- Find missing indexes
SELECT 
    schemaname,
    tablename,
    attname,
    n_distinct,
    correlation
FROM pg_stats
WHERE schemaname = 'public'
  AND n_distinct > 100
  AND correlation < 0.1
ORDER BY n_distinct DESC;
```

## Performance Monitoring Queries

### 1. Slow Query Detection

```sql
-- Create slow query log table
CREATE TABLE slow_query_log (
    id SERIAL PRIMARY KEY,
    query TEXT,
    duration_ms NUMERIC,
    calls BIGINT,
    mean_time_ms NUMERIC,
    max_time_ms NUMERIC,
    logged_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Function to log slow queries
CREATE OR REPLACE FUNCTION log_slow_queries() RETURNS void AS $$
BEGIN
    INSERT INTO slow_query_log (query, duration_ms, calls, mean_time_ms, max_time_ms)
    SELECT 
        query,
        total_time as duration_ms,
        calls,
        mean_time as mean_time_ms,
        max_time as max_time_ms
    FROM pg_stat_statements
    WHERE mean_time > 100 -- queries averaging > 100ms
    ORDER BY mean_time DESC
    LIMIT 20;
END;
$$ LANGUAGE plpgsql;

-- Schedule with pg_cron
SELECT cron.schedule('log-slow-queries', '*/10 * * * *', 'SELECT log_slow_queries()');
```

### 2. Table Bloat Detection

```sql
-- Check table bloat
WITH constants AS (
    SELECT current_setting('block_size')::numeric AS bs, 23 AS hdr, 4 AS ma
),
bloat_info AS (
    SELECT 
        schemaname,
        tablename,
        cc.relpages,
        bs,
        CEIL((cc.reltuples*((datahdr+ma-
            (CASE WHEN datahdr%ma=0 THEN ma ELSE datahdr%ma END))+nullhdr2+4))/(bs-20::float)) AS otta
    FROM (
        SELECT 
            schemaname,
            tablename,
            (datawidth+(hdr+ma-(case when hdr%ma=0 then ma else hdr%ma end)))::numeric AS datahdr,
            (maxfracsum*(nullhdr+ma-(case when nullhdr%ma=0 then ma else nullhdr%ma end))) AS nullhdr2
        FROM (
            SELECT 
                schemaname,
                tablename,
                hdr,
                ma,
                bs,
                SUM((1-null_frac)*avg_width) AS datawidth,
                MAX(null_frac) AS maxfracsum,
                hdr+(
                    SELECT 1+count(*)/8
                    FROM pg_stats s2
                    WHERE null_frac<>0 AND s2.schemaname = s.schemaname AND s2.tablename = s.tablename
                ) AS nullhdr
            FROM pg_stats s, constants
            GROUP BY 1,2,3,4,5
        ) AS foo
    ) AS rs
    JOIN pg_class cc ON cc.relname = rs.tablename
    JOIN pg_namespace nn ON cc.relnamespace = nn.oid AND nn.nspname = rs.schemaname
)
SELECT 
    schemaname,
    tablename,
    ROUND(100 * (relpages-otta)::numeric/relpages, 2) AS bloat_pct,
    pg_size_pretty((bs*(relpages-otta))::bigint) AS waste_bytes
FROM bloat_info
WHERE relpages > otta
ORDER BY (relpages-otta) DESC;
```

## Database Maintenance

### 1. Automated Maintenance Script

```sql
-- Create maintenance function
CREATE OR REPLACE FUNCTION perform_maintenance() RETURNS void AS $$
DECLARE
    table_record RECORD;
BEGIN
    -- Vacuum and analyze all tables
    FOR table_record IN 
        SELECT schemaname, tablename 
        FROM pg_tables 
        WHERE schemaname = 'public'
    LOOP
        EXECUTE format('VACUUM ANALYZE %I.%I', 
                      table_record.schemaname, 
                      table_record.tablename);
    END LOOP;
    
    -- Reindex bloated indexes
    FOR table_record IN
        SELECT schemaname, indexname 
        FROM pg_indexes
        WHERE schemaname = 'public'
        AND pg_relation_size(indexrelid) > 10485760 -- 10MB
    LOOP
        EXECUTE format('REINDEX INDEX CONCURRENTLY %I.%I',
                      table_record.schemaname,
                      table_record.indexname);
    END LOOP;
    
    -- Update table statistics
    ANALYZE;
    
    -- Clean up old data
    DELETE FROM audit_logs WHERE created_at < CURRENT_DATE - INTERVAL '90 days';
    DELETE FROM notifications WHERE read_at < CURRENT_DATE - INTERVAL '30 days';
    
    -- Refresh materialized views
    REFRESH MATERIALIZED VIEW CONCURRENTLY trip_stats;
    REFRESH MATERIALIZED VIEW CONCURRENTLY user_stats;
END;
$$ LANGUAGE plpgsql;

-- Schedule maintenance
SELECT cron.schedule('nightly-maintenance', '0 2 * * *', 'SELECT perform_maintenance()');
```

### 2. Backup Strategy

```bash
#!/bin/bash
# backup.sh - PostgreSQL backup script for Coolify

# Configuration
DB_NAME="tripsync"
BACKUP_DIR="/backups"
RETENTION_DAYS=7
S3_BUCKET="tripsync-backups"

# Create backup
BACKUP_FILE="$BACKUP_DIR/backup_$(date +%Y%m%d_%H%M%S).sql.gz"
pg_dump -h localhost -U postgres -d $DB_NAME | gzip > $BACKUP_FILE

# Upload to S3 (using MinIO)
mc cp $BACKUP_FILE minio/$S3_BUCKET/

# Clean old backups
find $BACKUP_DIR -name "backup_*.sql.gz" -mtime +$RETENTION_DAYS -delete

# Verify backup
if [ -f $BACKUP_FILE ]; then
    echo "Backup successful: $BACKUP_FILE"
else
    echo "Backup failed!"
    exit 1
fi
```

## Connection Pool Optimization

```typescript
// packages/api/src/infrastructure/database/connection-pool.ts

import { Pool } from 'pg';
import { PrismaClient } from '@prisma/client';

// Optimized connection pool configuration
export const pgPool = new Pool({
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  
  // Pool configuration
  max: 20,                    // Maximum connections
  min: 5,                      // Minimum connections
  idleTimeoutMillis: 30000,   // Close idle connections after 30s
  connectionTimeoutMillis: 5000, // Timeout after 5s
  
  // Performance options
  statement_timeout: 30000,    // Kill queries running > 30s
  query_timeout: 30000,
  
  // Connection string options
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
});

// Prisma configuration
export const prisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DATABASE_URL
    }
  },
  log: [
    { level: 'query', emit: 'event' },
    { level: 'error', emit: 'stdout' },
    { level: 'warn', emit: 'stdout' }
  ]
});

// Log slow queries
prisma.$on('query', (e) => {
  if (e.duration > 100) {
    console.warn(`Slow query (${e.duration}ms):`, e.query);
  }
});
```

## Scaling Strategies

### 1. Read Replicas

```sql
-- Setup streaming replication
-- On primary server
ALTER SYSTEM SET wal_level = replica;
ALTER SYSTEM SET max_wal_senders = 3;
ALTER SYSTEM SET wal_keep_segments = 64;

-- Create replication user
CREATE ROLE replicator WITH REPLICATION LOGIN PASSWORD 'secure_password';

-- On replica server
-- Use pg_basebackup to create replica
pg_basebackup -h primary_host -D /var/lib/postgresql/data -U replicator -P -v -R -X stream
```

### 2. Partitioning Strategy

```sql
-- Partition large tables by date
CREATE TABLE expenses (
    id UUID DEFAULT gen_random_uuid(),
    trip_id UUID NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    -- other columns
    PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

-- Create monthly partitions
CREATE TABLE expenses_2025_01 PARTITION OF expenses
    FOR VALUES FROM ('2025-01-01') TO ('2025-02-01');

-- Automated partition creation
CREATE OR REPLACE FUNCTION create_monthly_partitions()
RETURNS void AS $$
DECLARE
    start_date date;
    end_date date;
    partition_name text;
BEGIN
    FOR i IN 0..11 LOOP
        start_date := DATE_TRUNC('month', CURRENT_DATE) + (i || ' month')::interval;
        end_date := start_date + '1 month'::interval;
        partition_name := 'expenses_' || TO_CHAR(start_date, 'YYYY_MM');
        
        EXECUTE format('CREATE TABLE IF NOT EXISTS %I PARTITION OF expenses FOR VALUES FROM (%L) TO (%L)',
                      partition_name, start_date, end_date);
    END LOOP;
END;
$$ LANGUAGE plpgsql;
```

## Best Practices

1. **Index Maintenance**: Regularly rebuild indexes to prevent bloat
2. **Statistics Updates**: Keep table statistics current with ANALYZE
3. **Connection Pooling**: Always use connection pooling in production
4. **Query Monitoring**: Track and optimize slow queries
5. **Partitioning**: Partition large tables for better performance
6. **Vacuuming**: Regular VACUUM to prevent table bloat
7. **Backup Testing**: Regularly test backup restoration

## Next Steps

1. Implement query monitoring dashboard
2. Set up automated maintenance tasks
3. Configure read replicas for scaling
4. Implement database sharding strategy
5. Add query caching layer