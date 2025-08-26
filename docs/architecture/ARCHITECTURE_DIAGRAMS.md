# Architecture Diagrams

## System Overview

```mermaid
graph TB
    subgraph "Client Applications"
        MA[Mobile App<br/>React Native/Expo]
        WA[Web App<br/>Next.js 15]
        AD[Admin Dashboard<br/>Next.js 15]
    end
    
    subgraph "API Gateway"
        AG[Hono API<br/>Edge Runtime]
    end
    
    subgraph "Supabase Platform"
        AUTH[Supabase Auth]
        DB[(PostgreSQL 15.1<br/>with RLS)]
        RT[Realtime<br/>Subscriptions]
        ST[Storage<br/>S3-compatible]
        EF[Edge Functions]
    end
    
    subgraph "Cache & Queue"
        REDIS[Redis/Upstash<br/>Cache]
        BULL[BullMQ<br/>Job Queue]
    end
    
    subgraph "External Services"
        S3[CDN<br/>Cloudflare]
        MON[Monitoring<br/>Sentry/PostHog]
        PAY[Payment<br/>Stripe]
    end
    
    MA -->|HTTPS| AG
    WA -->|HTTPS| AG
    AD -->|HTTPS| AG
    
    AG -->|Prisma ORM| DB
    AG -->|Auth| AUTH
    AG -->|WebSocket| RT
    AG -->|Files| ST
    AG -->|Cache| REDIS
    AG -->|Jobs| BULL
    
    ST --> S3
    AG --> MON
    AG --> PAY
    
    BULL --> REDIS
    RT --> DB
    AUTH --> DB
```

## Data Flow Architecture

```mermaid
sequenceDiagram
    participant U as User
    participant M as Mobile App
    participant A as API (Hono)
    participant P as Prisma
    participant S as Supabase
    participant R as Redis
    participant Q as Queue
    
    U->>M: User Action
    M->>M: Optimistic Update
    M->>A: API Request
    
    A->>R: Check Cache
    alt Cache Hit
        R-->>A: Cached Data
    else Cache Miss
        A->>P: Query Database
        P->>S: SQL Query
        S-->>P: Result
        P-->>A: Typed Result
        A->>R: Update Cache
    end
    
    A-->>M: Response
    M->>M: Update Local State
    
    opt Background Job
        A->>Q: Queue Job
        Q->>Q: Process Job
        Q->>S: Update Database
    end
    
    opt Real-time Update
        S->>S: CDC Event
        S->>M: WebSocket Push
        M->>M: Update UI
    end
```

## Mobile App Architecture

```mermaid
graph TB
    subgraph "Presentation Layer"
        UI[React Native Components]
        NAV[Expo Router]
        STYLE[NativeWind/Tailwind]
    end
    
    subgraph "State Management"
        ZUSTAND[Zustand<br/>Local State]
        QUERY[TanStack Query<br/>Server State]
        FORM[React Hook Form<br/>Form State]
    end
    
    subgraph "Data Layer"
        API[API Client<br/>Axios]
        SYNC[Sync Engine]
        MMKV[MMKV Storage<br/>Offline Data]
    end
    
    subgraph "Platform Services"
        AUTH0[Auth0 SDK]
        PUSH[Push Notifications]
        BIO[Biometric Auth]
    end
    
    UI --> NAV
    UI --> STYLE
    UI --> ZUSTAND
    UI --> QUERY
    UI --> FORM
    
    QUERY --> API
    ZUSTAND --> MMKV
    SYNC --> API
    SYNC --> MMKV
    
    API --> AUTH0
    UI --> PUSH
    UI --> BIO
```

## Database Schema Overview

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : has
    USERS ||--o{ TRIPS : owns
    USERS ||--o{ TRIP_PARTICIPANTS : participates
    USERS ||--o{ EXPENSES : creates
    USERS ||--o{ EXPENSE_SPLITS : owes
    
    TRIPS ||--o{ TRIP_PARTICIPANTS : has
    TRIPS ||--o{ ITINERARY_ITEMS : contains
    TRIPS ||--o{ EXPENSES : includes
    TRIPS ||--o{ MESSAGES : has
    TRIPS ||--o{ DOCUMENTS : stores
    
    EXPENSES ||--o{ EXPENSE_SPLITS : splits
    ITINERARY_ITEMS ||--o{ DOCUMENTS : attaches
    
    USERS ||--o{ NOTIFICATIONS : receives
    USERS ||--o{ SYNC_RECORDS : syncs
    
    USERS {
        uuid id PK
        string email UK
        string username UK
        string firstName
        string lastName
        json preferences
        enum status
        timestamp createdAt
    }
    
    TRIPS {
        uuid id PK
        string name
        string destination
        date startDate
        date endDate
        uuid ownerId FK
        decimal budget
        enum status
        json settings
    }
    
    EXPENSES {
        uuid id PK
        uuid tripId FK
        string title
        decimal amount
        string currency
        enum category
        uuid paidById FK
        date date
    }
```

## Offline Sync Architecture

```mermaid
stateDiagram-v2
    [*] --> Online
    
    Online --> Offline: Connection Lost
    Offline --> Online: Connection Restored
    
    state Online {
        [*] --> Synced
        Synced --> LocalChange: User Edit
        LocalChange --> Syncing: Auto Sync
        Syncing --> Synced: Success
        Syncing --> Conflict: Conflict Detected
        Conflict --> Resolved: User Resolution
        Resolved --> Synced: Sync Complete
    }
    
    state Offline {
        [*] --> LocalOnly
        LocalOnly --> QueuedChanges: User Edit
        QueuedChanges --> QueuedChanges: More Edits
    }
    
    QueuedChanges --> Syncing: Connection Restored
```

## Security Architecture

```mermaid
graph TB
    subgraph "Perimeter Security"
        CF[Cloudflare WAF]
        RL[Rate Limiting]
    end
    
    subgraph "Application Security"
        AUTH[Authentication<br/>JWT + MFA]
        AUTHZ[Authorization<br/>RBAC]
        VAL[Input Validation<br/>Zod]
    end
    
    subgraph "Data Security"
        RLS[Row Level Security<br/>PostgreSQL]
        ENC[Encryption<br/>TLS + AES]
        MASK[Data Masking]
    end
    
    subgraph "Infrastructure Security"
        VPC[Network Isolation]
        SEC[Secrets Management]
        AUDIT[Audit Logging]
    end
    
    CF --> RL
    RL --> AUTH
    AUTH --> AUTHZ
    AUTHZ --> VAL
    VAL --> RLS
    RLS --> ENC
    ENC --> MASK
    
    VPC --> SEC
    SEC --> AUDIT
```

## Deployment Architecture

```mermaid
graph LR
    subgraph "Development"
        DEV[Local Dev<br/>Docker Compose]
    end
    
    subgraph "CI/CD Pipeline"
        GH[GitHub Actions]
        TEST[Automated Tests]
        BUILD[Build & Package]
    end
    
    subgraph "Staging"
        STAGE_API[API Staging<br/>Coolify]
        STAGE_WEB[Web Staging<br/>Vercel]
        STAGE_DB[DB Staging<br/>Supabase]
    end
    
    subgraph "Production"
        PROD_API[API Production<br/>Coolify]
        PROD_WEB[Web Production<br/>Vercel]
        PROD_MOB[Mobile Apps<br/>App Stores]
        PROD_DB[DB Production<br/>Supabase]
    end
    
    DEV -->|Push| GH
    GH --> TEST
    TEST --> BUILD
    
    BUILD -->|Deploy| STAGE_API
    BUILD -->|Deploy| STAGE_WEB
    BUILD -->|Migrate| STAGE_DB
    
    STAGE_API -->|Promote| PROD_API
    STAGE_WEB -->|Promote| PROD_WEB
    BUILD -->|Submit| PROD_MOB
    STAGE_DB -->|Promote| PROD_DB
```

## API Request Flow

```mermaid
flowchart TB
    REQ[API Request] --> MW1[CORS Middleware]
    MW1 --> MW2[Rate Limit Check]
    MW2 --> MW3[Auth Middleware]
    MW3 --> MW4[Request Validation]
    
    MW4 --> ROUTE{Route Handler}
    
    ROUTE --> SERVICE[Service Layer]
    SERVICE --> REPO[Repository Layer]
    
    REPO --> CACHE{Cache Check}
    CACHE -->|Hit| RESP
    CACHE -->|Miss| DB[(Database)]
    DB --> CACHE_UPDATE[Update Cache]
    CACHE_UPDATE --> RESP
    
    SERVICE --> EVENT[Event Bus]
    EVENT --> QUEUE[Job Queue]
    EVENT --> REALTIME[Real-time Updates]
    
    RESP[Response] --> LOG[Audit Log]
    LOG --> CLIENT[Client]
```

## Component Hierarchy (Mobile)

```mermaid
graph TB
    subgraph "App Root"
        ROOT[_layout.tsx]
    end
    
    subgraph "Auth Flow"
        AUTH_LAYOUT[(auth)/_layout]
        LOGIN[login/page]
        REGISTER[register/page]
        FORGOT[forgot-password/page]
    end
    
    subgraph "Main App"
        APP_LAYOUT[(app)/_layout]
        subgraph "Tab Navigation"
            TRIPS[trips/index]
            EXPENSES[expenses/index]
            ANALYTICS[analytics/index]
            PROFILE[profile/index]
        end
        subgraph "Trip Details"
            TRIP_DETAIL[trips/[id]]
            ITINERARY[trips/[id]/itinerary]
            PARTICIPANTS[trips/[id]/participants]
        end
    end
    
    ROOT --> AUTH_LAYOUT
    ROOT --> APP_LAYOUT
    
    AUTH_LAYOUT --> LOGIN
    AUTH_LAYOUT --> REGISTER
    AUTH_LAYOUT --> FORGOT
    
    APP_LAYOUT --> TRIPS
    APP_LAYOUT --> EXPENSES
    APP_LAYOUT --> ANALYTICS
    APP_LAYOUT --> PROFILE
    
    TRIPS --> TRIP_DETAIL
    TRIP_DETAIL --> ITINERARY
    TRIP_DETAIL --> PARTICIPANTS
```

## Performance Monitoring Flow

```mermaid
sequenceDiagram
    participant App
    participant Perf as Performance Monitor
    participant Analytics
    participant Sentry
    participant Backend
    
    App->>Perf: Start Screen Load
    Perf->>Perf: Mark Start Time
    
    App->>Backend: Fetch Data
    Backend-->>App: Response
    
    App->>Perf: Mark Interactive
    App->>Perf: Mark Fully Loaded
    
    Perf->>Analytics: Send Metrics
    Analytics->>Analytics: Calculate Web Vitals
    
    opt On Error
        App->>Sentry: Log Error
        Sentry->>Sentry: Capture Stack Trace
        Sentry->>Backend: Send Alert
    end
    
    Analytics->>Backend: Aggregate Metrics
    Backend->>Backend: Generate Reports
```

## Abstraction Layer Architecture

```mermaid
graph TB
    subgraph "Application Layer"
        ROUTES[Route Handlers]
        SERVICES[Business Services]
    end
    
    subgraph "Abstraction Layer"
        IAUTH[IAuthService]
        IDATA[IRepository]
        ICACHE[ICacheManager]
        IQUEUE[IQueueService]
        ISTORAGE[IStorageService]
        IEVENT[IEventBus]
    end
    
    subgraph "Implementation Layer"
        subgraph "Primary"
            SUPA_AUTH[SupabaseAuth]
            PRISMA[PrismaRepository]
            REDIS[RedisCache]
            BULL[BullQueue]
            SUPA_STORE[SupabaseStorage]
            SUPA_RT[SupabaseRealtime]
        end
        subgraph "Alternative"
            AUTH0[Auth0Service]
            DIRECT_SQL[DirectSQL]
            MEM_CACHE[MemoryCache]
            SQS[AWSQueue]
            S3[S3Storage]
            SOCKET[SocketIO]
        end
    end
    
    ROUTES --> SERVICES
    SERVICES --> IAUTH
    SERVICES --> IDATA
    SERVICES --> ICACHE
    SERVICES --> IQUEUE
    SERVICES --> ISTORAGE
    SERVICES --> IEVENT
    
    IAUTH -.-> SUPA_AUTH
    IAUTH -.-> AUTH0
    
    IDATA -.-> PRISMA
    IDATA -.-> DIRECT_SQL
    
    ICACHE -.-> REDIS
    ICACHE -.-> MEM_CACHE
    
    IQUEUE -.-> BULL
    IQUEUE -.-> SQS
    
    ISTORAGE -.-> SUPA_STORE
    ISTORAGE -.-> S3
    
    IEVENT -.-> SUPA_RT
    IEVENT -.-> SOCKET
```

---

*These diagrams provide visual representation of the Trip Sync v2 architecture. They should be kept updated as the system evolves.*