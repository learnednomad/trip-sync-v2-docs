# Trip Sync v2 - Source Tree Documentation

## Overview
Trip Sync v2 is a comprehensive travel management platform consisting of a React Native mobile application with planned backend services and web applications. The architecture follows a modern monorepo structure with separate mobile and SaaS components.

## Repository Structure

```
trip-sync-v2/
├── .bmad-core/                      # BMAD Core Configuration
│   ├── agents/                      # AI Agent Definitions
│   ├── checklists/                  # Development Checklists
│   ├── data/                        # Technical Preferences
│   ├── tasks/                       # Task Workflows
│   └── templates/                   # Document Templates
│
├── docs/                            # Project Documentation
│   ├── architecture/                # System Architecture Documents
│   │   ├── 00-coolify-infrastructure-overview.md
│   │   ├── 05-api-specification.md
│   │   ├── 06-testing-strategy.md
│   │   ├── 07-security-architecture.md
│   │   ├── 08-infrastructure-deployment.md
│   │   ├── 09-performance-optimization.md
│   │   ├── 10-monitoring-observability.md
│   │   ├── 11-mobile-architecture.md
│   │   ├── 12-backend-services-architecture.md
│   │   ├── 13-auth-service-architecture.md
│   │   ├── 14-trip-service-architecture.md
│   │   ├── 15-sync-service-architecture.md
│   │   ├── 16-api-specifications-detailed.md
│   │   ├── 17-database-schemas.md
│   │   ├── 18-infrastructure-as-code.md
│   │   ├── 19-web-application-architecture.md
│   │   ├── 20-admin-dashboard-architecture.md
│   │   ├── 21-realtime-websocket-architecture.md
│   │   ├── 22-file-storage-cdn-architecture.md
│   │   ├── 23-background-jobs-architecture.md
│   │   ├── 24-notification-system-architecture.md
│   │   ├── 25-payment-billing-architecture.md
│   │   ├── 26-ai-ml-integration-architecture.md
│   │   ├── 27-third-party-integrations-architecture.md
│   │   ├── 28-devops-cicd-architecture.md
│   │   ├── ARCHITECTURE_PRINCIPLES.md
│   │   ├── TECH_STACK_DECISION.md
│   │   ├── coding-standards.md
│   │   ├── coding-standards-v2.md
│   │   └── adr/                     # Architecture Decision Records
│   │       ├── 001-coding-standards.md
│   │       └── template.md
│   │
│   ├── implementation/              # Implementation Guides
│   │   ├── 01-supabase-setup-guide.md
│   │   ├── 02-abstraction-layer-examples.md
│   │   ├── 03-domain-module-structure.md
│   │   ├── 04-prisma-migration-guide.md
│   │   ├── 05-repository-pattern-guide.md
│   │   ├── 06-service-layer-architecture-guide.md
│   │   ├── 07-event-driven-architecture-guide.md
│   │   ├── 08-caching-strategy-guide.md
│   │   ├── 09-database-optimization-guide.md
│   │   ├── 10-monitoring-observability-guide.md
│   │   ├── 11-security-implementation-guide.md
│   │   ├── 12-testing-strategy-guide.md
│   │   ├── 13-rollback-procedures.md
│   │   └── 14-backend-testing-validation.md
│   │
│   ├── prd/                         # Product Requirements Documents
│   │   ├── index.md                 # Master PRD Index
│   │   ├── epic-1-foundation-core-trip-management.md
│   │   ├── epic-2-trip-planning-collaboration.md
│   │   ├── epic-3-travel-documentation-visa.md
│   │   ├── epic-4-financial-management.md
│   │   ├── epic-5-cultural-local-intelligence.md
│   │   ├── epic-6-maps-navigation.md
│   │   ├── epic-7-booking-travel-services.md
│   │   ├── epic-8-safety-emergency.md
│   │   ├── epic-9-social-communication.md
│   │   ├── epic-10-offline-sync-infrastructure.md
│   │   ├── epic-11-analytics-admin-dashboard.md
│   │   └── [additional PRD files]
│   │
│   ├── CODE_REVIEW_GUIDELINES.md
│   ├── DEPENDENCY_UPDATE_POLICY.md
│   ├── DEVELOPER_ONBOARDING.md
│   ├── GITHUB_KANBAN_DOCUMENTATION.md
│   └── JSDOC_SETUP.md
│
├── trip-sync-mobile-v2/             # React Native Mobile Application
│   ├── src/                         # Source Code
│   │   ├── app/                     # Expo Router Navigation
│   │   │   ├── (app)/               # Authenticated Screens Group
│   │   │   │   ├── _layout.tsx      # App Layout
│   │   │   │   ├── index.tsx        # Home Screen
│   │   │   │   └── settings.tsx     # Settings Screen
│   │   │   ├── feed/                # Feed Feature
│   │   │   │   ├── [id].tsx         # Dynamic Feed Detail
│   │   │   │   └── add-post.tsx     # Add Post Screen
│   │   │   ├── _layout.tsx          # Root Layout
│   │   │   ├── login.tsx            # Login Screen
│   │   │   └── onboarding.tsx       # Onboarding Flow
│   │   │
│   │   ├── api/                     # API Layer
│   │   │   ├── common/              # Common API Utilities
│   │   │   │   ├── api-provider.tsx # React Query Provider
│   │   │   │   ├── client.tsx       # Axios Client Setup
│   │   │   │   └── utils.tsx        # API Utilities
│   │   │   └── posts/               # Posts Feature API
│   │   │       ├── types.ts         # TypeScript Definitions
│   │   │       ├── use-add-post.ts  # Add Post Mutation
│   │   │       ├── use-post.ts      # Single Post Query
│   │   │       └── use-posts.ts     # Posts List Query
│   │   │
│   │   ├── components/              # UI Components
│   │   │   ├── ui/                  # Base UI Components
│   │   │   │   ├── button.tsx       # Button Component
│   │   │   │   ├── input.tsx        # Input Component
│   │   │   │   ├── select.tsx       # Select Component
│   │   │   │   ├── checkbox.tsx     # Checkbox Component
│   │   │   │   ├── modal.tsx        # Modal Component
│   │   │   │   ├── text.tsx         # Text Component
│   │   │   │   ├── image.tsx        # Image Component
│   │   │   │   └── icons/           # SVG Icons
│   │   │   ├── settings/            # Settings Components
│   │   │   │   ├── item.tsx
│   │   │   │   ├── language-item.tsx
│   │   │   │   └── theme-item.tsx
│   │   │   └── [feature components]
│   │   │
│   │   ├── lib/                     # Core Libraries & Utilities
│   │   │   ├── auth/                # Authentication
│   │   │   │   ├── index.tsx        # Auth Store (Zustand)
│   │   │   │   └── utils.tsx        # Auth Utilities
│   │   │   ├── i18n/                # Internationalization
│   │   │   │   ├── index.tsx        # i18n Setup
│   │   │   │   ├── resources.ts     # Language Resources
│   │   │   │   └── types.ts         # Translation Types
│   │   │   ├── hooks/               # Custom Hooks
│   │   │   ├── env.js               # Environment Config
│   │   │   ├── storage.tsx          # MMKV Storage
│   │   │   └── test-utils.tsx       # Testing Utilities
│   │   │
│   │   ├── translations/            # Language Files
│   │   │   ├── en.json              # English
│   │   │   └── ar.json              # Arabic
│   │   │
│   │   └── types/                   # Global TypeScript Types
│   │       └── index.ts
│   │
│   ├── ios/                         # iOS Native Code
│   │   ├── tripsyncmobilev2.xcodeproj/
│   │   ├── tripsyncmobilev2.xcworkspace/
│   │   ├── tripsyncmobilev2/
│   │   ├── Podfile
│   │   └── Pods/
│   │
│   ├── android/                     # Android Native Code
│   │   ├── app/
│   │   │   ├── src/
│   │   │   └── build.gradle
│   │   ├── gradle/
│   │   └── settings.gradle
│   │
│   ├── assets/                      # Static Assets
│   │   ├── fonts/                   # Custom Fonts
│   │   ├── icon.png                 # App Icon
│   │   └── splash-icon.png          # Splash Screen
│   │
│   ├── __mocks__/                   # Test Mocks
│   ├── prompts/                     # AI Development Prompts
│   ├── scripts/                     # Build & Dev Scripts
│   │
│   ├── app.config.ts                # Expo Configuration
│   ├── babel.config.js              # Babel Configuration
│   ├── env.js                       # Environment Setup
│   ├── eas.json                     # EAS Build Config
│   ├── global.css                   # Global Styles (NativeWind)
│   ├── jest.config.js               # Jest Configuration
│   ├── metro.config.js              # Metro Bundler Config
│   ├── package.json                 # Dependencies
│   ├── pnpm-lock.yaml               # Lock File
│   ├── tailwind.config.js           # Tailwind Configuration
│   └── tsconfig.json                # TypeScript Config
│
├── trip-sync-saas-v2/               # Backend & Web Applications (Planned)
│   └── README.md                    # Placeholder for future services
│
├── packages/                        # Shared Packages (Future)
├── scripts/                         # Repository-Level Scripts
│   └── generate-docs.js
│
├── CLAUDE.md                        # Claude AI Instructions
├── CONTRIBUTING.md                  # Contribution Guidelines
├── DOCUMENTATION_INDEX.md           # Documentation Master Index
├── README.md                        # Project README
├── commitlint.config.js             # Commit Message Rules
├── jsdoc.config.json                # JSDoc Configuration
└── package-updates.json             # Dependency Updates Tracking
```

## Component Architecture

### Mobile Application Structure

#### Navigation Layer (`src/app/`)
- **File-based routing** using Expo Router
- **Route groups** for authenticated/unauthenticated flows
- **Dynamic routes** with parameters (`[id].tsx`)
- **Nested layouts** for shared UI elements

#### API Layer (`src/api/`)
- **Feature-based organization** (posts, trips, etc.)
- **React Query Kit** for type-safe queries
- **Centralized client** configuration
- **Common utilities** shared across features

#### Component Layer (`src/components/`)
- **UI Library** (`ui/`) - Atomic design components
- **Feature Components** - Business logic components
- **Compound Components** - Complex UI patterns
- **Settings Components** - Configuration UI

#### Core Libraries (`src/lib/`)
- **Authentication** - Zustand store with Auth0
- **Internationalization** - i18next setup
- **Storage** - MMKV for persistent data
- **Hooks** - Shared custom hooks
- **Environment** - Configuration management

### Planned Backend Structure (trip-sync-saas-v2)

```
trip-sync-saas-v2/
├── apps/
│   ├── api/                    # Hono API Server
│   ├── web/                    # Next.js Public Web
│   ├── admin/                  # Admin Dashboard
│   └── workers/                # Background Jobs
├── packages/
│   ├── database/               # Prisma Schema & Client
│   ├── shared/                 # Shared Utilities
│   ├── ui/                     # Shared UI Components
│   └── config/                 # Shared Configuration
└── infrastructure/             # IaC Templates
```

## File Naming Conventions

### Mobile Application
- **Components**: `kebab-case.tsx` (e.g., `login-form.tsx`)
- **Hooks**: `use-{name}.ts` (e.g., `use-auth.ts`)
- **API Hooks**: `use-{action}.ts` (e.g., `use-add-post.ts`)
- **Types**: `types.ts` in feature directories
- **Tests**: `{component}.test.tsx`
- **Utilities**: `utils.ts` or `{feature}-utils.ts`

### Configuration Files
- **Environment**: `.env.{environment}`
- **TypeScript**: `tsconfig.json`
- **Package Management**: `package.json`, `pnpm-lock.yaml`
- **Build Configs**: `{tool}.config.js`

## Key Architectural Patterns

### State Management
1. **Global State**: Zustand stores in `lib/`
2. **Server State**: React Query with caching
3. **Form State**: React Hook Form
4. **Local State**: React useState/useReducer

### Data Flow
1. **API Calls**: Axios client → React Query hooks
2. **Type Safety**: Zod schemas → TypeScript types
3. **Error Handling**: Global error boundaries
4. **Caching**: React Query cache + MMKV persistence

### Code Organization
1. **Feature-First**: Group by feature, not file type
2. **Barrel Exports**: Index files for clean imports
3. **Path Aliases**: `@/` for src directory
4. **Shared Code**: Common utilities in `lib/`

## Build & Deployment Structure

### Mobile Builds
- **Development**: Local builds with Expo
- **Staging**: EAS Build for testing
- **Production**: EAS Build for app stores

### Environment Management
- **Development**: `.env.development`
- **Staging**: `.env.staging`
- **Production**: `.env.production`

### CI/CD Pipeline
- **Pre-commit**: Husky hooks
- **Linting**: ESLint + Prettier
- **Testing**: Jest + React Native Testing Library
- **E2E Testing**: Maestro
- **Build**: EAS Build service

## Documentation Structure

### Architecture Documentation
- Numbered files for logical flow (00-28)
- Comprehensive coverage of all system aspects
- Implementation guides for practical application
- Architecture Decision Records (ADRs)

### Product Documentation
- Epic-based PRD structure
- User stories and requirements
- Technical assumptions
- UI/UX design goals

### Development Documentation
- Onboarding guides
- Coding standards
- Review guidelines
- Dependency policies

## Future Expansion Areas

### Backend Services (Planned)
- Microservices architecture
- Event-driven communication
- GraphQL federation
- Real-time subscriptions

### Web Applications (Planned)
- Next.js App Router
- Server Components
- Edge Functions
- Static Generation

### Infrastructure (Planned)
- Kubernetes orchestration
- Service mesh
- Observability stack
- GitOps deployment

## Maintenance & Evolution

### Version Control
- Git with conventional commits
- Feature branch workflow
- Protected main branch
- Automated versioning

### Documentation
- Living documentation
- Auto-generated API docs
- Architecture diagrams
- Decision records

### Quality Assurance
- Automated testing
- Code review process
- Performance monitoring
- Security scanning