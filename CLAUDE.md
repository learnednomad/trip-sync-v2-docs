# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Trip Sync v2 is a comprehensive travel management platform consisting of multiple components:

### Components
1. **Mobile Application** (`/trip-sync-mobile-v2/`): React Native/Expo app with TypeScript and NativeWind
2. **Backend & Web Monorepo** (`/trip-sync-saas-v2/`): Contains:
   - Web Application (Next.js public-facing)
   - Admin Dashboard (Next.js multi-tenant)
   - Backend API (Hono + Prisma with PostgreSQL/Supabase)
   - Workers (BullMQ for background jobs)

## 📚 CRITICAL: Complete Documentation Structure

**ALWAYS refer to the comprehensive documentation before making changes:**

### Primary Documentation
- **[DOCUMENTATION_INDEX.md](./DOCUMENTATION_INDEX.md)** - Master documentation index with all links
- **[Master PRD](./docs/prd/index.md)** - Complete product requirements
- **[Epic 1 - Current Work](./docs/prd/epic-1-foundation-core-trip-management.md)** - Active development

### Architecture Documentation
- **[Mobile Architecture](./docs/architecture/11-mobile-architecture.md)** - Detailed mobile app architecture
- **[Backend Services](./docs/architecture/12-backend-services-architecture.md)** - Microservices architecture
- **[Database Schemas](./docs/architecture/17-database-schemas.md)** - Complete data model
- **[API Specifications](./docs/architecture/16-api-specifications-detailed.md)** - API documentation
- **[Admin Dashboard PRD](./docs/ADMIN_DASHBOARD_PRD.md)** - Admin system requirements
- **[Web App PRD](./docs/WEB_APP_PRD.md)** - Public web app requirements

### Development Guidelines
- **[Developer Onboarding](./docs/DEVELOPER_ONBOARDING.md)** - Getting started
- **[Coding Standards](./docs/architecture/coding-standards-v2.md)** - Code style guide
- **[Code Review Guidelines](./docs/CODE_REVIEW_GUIDELINES.md)** - Review process

## Technology Stack

### Mobile Application (`/trip-sync-mobile-v2/`)
**Framework & Runtime:**
- React Native 0.79.4
- React 19.0.0
- Expo SDK 53
- TypeScript 5.8.3

**State Management:**
- Zustand 5.0.5 (Global state)
- TanStack Query 5.52.1 (Server state)
- React Hook Form 7.53.0 (Form state)

**UI & Styling:**
- NativeWind 4.1.21 (Tailwind for React Native)
- React Native Reanimated 3.17.5
- Moti 0.29.0 (Animations)
- @gorhom/bottom-sheet 5.0.5

**Navigation:**
- Expo Router 5.1.0 (File-based routing)
- React Native Screens 4.11.1

**Authentication:**
- React Native Auth0 4.6.0
- Expo Crypto 14.1.5

**Storage & Data:**
- React Native MMKV 3.1.0 (High-performance storage)
- Axios 1.7.5 (HTTP client)

**Testing:**
- Jest with jest-expo
- React Native Testing Library 12.7.2
- Maestro (E2E testing)

### Backend & API (`/trip-sync-saas-v2/` - Planned)
**API Framework:**
- Hono (Lightweight web framework)
- Prisma (ORM)
- Zod (Validation)

**Database:**
- PostgreSQL 14+ with Supabase extensions
- Redis (Caching & queues)
- pgvector (AI embeddings)

**Authentication & Security:**
- Supabase Auth / GoTrue
- Row-Level Security (RLS)
- JWT tokens

**Real-time & Background:**
- Socket.io (Real-time communication)
- BullMQ (Job queues)
- Redis (Pub/Sub)

**Storage:**
- Supabase Storage / S3-compatible
- CloudFront/Cloudflare CDN

### Web Application (Planned)
**Framework:**
- Next.js 14+ (App Router)
- React 18+
- TypeScript 5+

**Styling:**
- Tailwind CSS
- Radix UI (Components)
- Framer Motion (Animations)

**State Management:**
- TanStack Query
- Zustand

### Admin Dashboard (Planned)
**Framework:**
- Next.js 14+ with Server Actions
- React Server Components
- TypeScript 5+

**UI Components:**
- shadcn/ui
- Tailwind CSS
- Recharts (Analytics)

**Features:**
- Multi-tenant architecture
- Role-based access control (RBAC)
- Real-time support chat

### Infrastructure & DevOps
**Deployment:**
- Vercel (Web & Dashboard)
- EAS Build (Mobile)
- Docker (Backend services)
- Kubernetes/ECS (Container orchestration)

**CI/CD:**
- GitHub Actions
- EAS Build & Submit
- Turborepo (Monorepo management)

**Monitoring:**
- Sentry (Error tracking)
- PostHog/Mixpanel (Analytics)
- New Relic/DataDog (APM)
- Prometheus + Grafana (Metrics)

**Testing:**
- Jest (Unit tests)
- Playwright (E2E web)
- Maestro (E2E mobile)
- k6 (Load testing)

## Development Commands

**Working Directory**: Always work within `/trip-sync-mobile-v2/` for mobile development.

### Core Development
```bash
# Start development server
pnpm start

# Run on specific platforms
pnpm ios
pnpm android
pnpm web

# Run with different environments
pnpm start:staging
pnpm start:production
```

### Building & Testing
```bash
# Lint code
pnpm lint

# Type checking
pnpm type-check

# Run all quality checks
pnpm check-all

# Run tests
pnpm test
pnpm test:watch
pnpm test:ci

# Lint translations
pnpm lint:translations
```

### Build Commands
```bash
# Prebuild for different environments
pnpm prebuild:development
pnpm prebuild:staging
pnpm prebuild:production

# EAS builds
pnpm build:development:ios
pnpm build:staging:android
pnpm build:production:ios
```

### Development Tools
```bash
# Open Xcode project
pnpm xcode

# Run Expo Doctor
pnpm doctor

# E2E testing with Maestro
pnpm e2e-test
```

## Architecture Overview

### File-Based Routing (Expo Router)
- **App Router**: `src/app/` - Main application screens
- **Nested Layouts**: `_layout.tsx` files define screen groups
- **Route Groups**: `(app)/` contains authenticated screens
- **Dynamic Routes**: `[id].tsx` for parameterized routes

### State Management Architecture

**Global State (Zustand)**:
- `src/lib/auth/index.tsx` - Authentication state with token management
- Uses `createSelectors` utility for optimized selectors
- Persistent storage via MMKV

**Server State (TanStack Query)**:
- `src/api/common/api-provider.tsx` - Query client setup
- `react-query-kit` for type-safe query creation
- Pattern: `use-{resource}.ts` files for API hooks

### Data Layer Pattern
```
src/api/
├── common/           # Shared API utilities
│   ├── api-provider.tsx
│   ├── client.tsx    # Axios client setup
│   └── utils.tsx
└── {feature}/        # Feature-specific API
    ├── types.ts      # TypeScript definitions
    ├── use-{action}.ts # Query/mutation hooks
    └── index.ts      # Exports
```

### UI Architecture

**Design System**:
- **NativeWind**: Tailwind CSS for React Native
- **Component Library**: `src/components/ui/` - Reusable components
- **Theming**: Dark/light mode with React Navigation integration
- **Icons**: Custom SVG icons in `src/components/ui/icons/`

**Layout Structure**:
- **Provider Hierarchy**: GestureHandler → Keyboard → Theme → API → BottomSheet
- **Global Styles**: `global.css` imported in root layout
- **Modal System**: Bottom sheet modals with gesture handling

### Internationalization (i18n)
- **Library**: i18next with react-i18next
- **Locale Files**: `src/translations/{lang}.json`
- **RTL Support**: Automatic detection and layout adjustment
- **Validation**: ESLint rules for translation consistency

### Environment Configuration
- **Multi-Environment**: development, staging, production
- **Config File**: `env.js` with Zod validation
- **Environment Variables**: Separate `.env.{ENV}` files
- **Build-time vs Runtime**: Separate schemas for client/build variables

### Testing Setup
- **Framework**: Jest with React Native Testing Library
- **Setup**: `jest-setup.ts` for test environment
- **Mocks**: `__mocks__/` directory for external dependencies
- **E2E**: Maestro for end-to-end testing

## Key Patterns & Conventions

### Import Organization
The project uses `eslint-plugin-simple-import-sort` with this order:
1. React/React Native imports
2. Third-party libraries
3. Internal imports using `@/` alias
4. Relative imports

### Path Aliases
- `@/*` → `./src/*`
- `@env` → `./src/lib/env.js`

### Component Patterns
- **Compound Components**: For complex UI elements
- **Render Props**: For flexible component composition
- **Custom Hooks**: For shared logic extraction
- **TypeScript**: Strict typing with consistent type imports

### API Patterns
- **react-query-kit**: Type-safe query creation
- **Axios Client**: Centralized HTTP client configuration
- **Error Handling**: Global error boundary and flash messages
- **Type Generation**: Manual TypeScript types in `{feature}/types.ts`

### Storage Patterns
- **MMKV**: High-performance storage for React Native
- **Zustand**: For global state management
- **Token Management**: Secure authentication token storage

## Quality & Tooling

### Code Quality
- **ESLint**: Comprehensive rules including Expo, TypeScript, Tailwind
- **Prettier**: Code formatting with lint-staged integration
- **Husky**: Git hooks for pre-commit validation
- **TypeScript**: Strict mode enabled with path mapping

### File Naming
- **kebab-case**: All files and directories
- **Component Files**: `.tsx` extension
- **Utility Files**: `.ts` extension
- **Test Files**: `.test.tsx` or `.test.ts`

### Development Workflow
1. Create feature branch
2. Implement with tests
3. Run `pnpm check-all` before commit
4. Use conventional commits (commitlint enforced)
5. Pre-commit hooks run linting and formatting

## Environment-Specific Development

### Development Environment
- Uses `development` environment by default
- Hot reloading enabled
- React Query DevTools available
- Debug mode enabled

### Environment Switching
Use `APP_ENV` environment variable:
```bash
APP_ENV=staging pnpm start
APP_ENV=production pnpm build:ios
```

### Build Profiles (EAS)
- **development**: Development client builds
- **staging**: Internal distribution builds  
- **production**: Store distribution builds
- **simulator**: iOS simulator builds

## Working with Environment Variables

### Environment Files Structure
The project uses a sophisticated environment system with three environments:
- `.env.development` - Default development environment
- `.env.staging` - Internal testing environment
- `.env.production` - Production environment

### Environment Variables Configuration
Key environment variables are defined in `env.js` with Zod validation:
- **Client Variables**: Available in the `src/` folder via `@env` import
- **Build-time Variables**: Used only during build process in `app.config.ts`
- **Static Variables**: Defined directly in `env.js` (bundle ID, package name, etc.)

### Adding New Environment Variables
1. Add variable to appropriate Zod schema (`client` or `buildTime`)
2. Add variable to corresponding object (`_clientEnv` or `_buildTimeEnv`)
3. Create/update the variable in relevant `.env.{ENV}` files

## Authentication System

### Auth0 Integration
- Uses `react-native-auth0` for authentication
- Configured for web, iOS, and Android platforms
- Token management handled by Zustand store in `src/lib/auth/`

### Authentication Flow
- `useAuth` hook provides authentication state
- `hydrateAuth()` called on app startup to restore session
- Secure token storage via MMKV
- Global sign-in/sign-out functions available

## Testing Strategy

### Test Structure
- **Unit Tests**: Components and utilities using Jest + React Native Testing Library
- **E2E Tests**: Maestro for end-to-end testing across platforms
- **Mocks**: Located in `__mocks__/` for external dependencies

### Running Specific Tests
```bash
# Run specific test file
pnpm test LoginForm.test.tsx

# Run tests in watch mode
pnpm test:watch

# Run tests with coverage
pnpm test:ci
```

### Test Patterns
- Component tests use `@testing-library/react-native`
- Mock external dependencies in `__mocks__/` directory
- Use `src/lib/test-utils.tsx` for test utilities and providers

## Common Development Tasks

When working on features:
1. Create API types in `src/api/{feature}/types.ts`
2. Implement API hooks using react-query-kit pattern
3. Create UI components in appropriate directories
4. Add screen components in `src/app/` following router structure
5. Implement tests alongside components
6. Update translations if needed
7. Run quality checks before committing
- all agents should have access to exa,context 7, reftools and firecrawl for documentation, research and best practices especially bmad agents
- keep a changelog with proper versioning and force updates after every change