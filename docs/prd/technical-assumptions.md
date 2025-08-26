# Technical Assumptions

**Rationale**: These technical decisions establish the foundation for the Architect to implement Trip Sync v2's risk-first mobile experience. I've pre-populated these assumptions based on the project brief's technical considerations, the existing database schema structure showing sophisticated self-hosted architecture, and the confirmed Obytes starter template already in use.

**Scope Clarification**: This PRD focuses specifically on the **React Native/Expo mobile app**. The broader Trip Sync v2 ecosystem includes:
- **Mobile App** (this PRD): Core user experience built with Obytes starter
- **Web App**: Next.js marketing and trip-joining interface (separate PRD)
- **Admin Dashboard**: Next.js internal operations and B2B partner portal (separate PRD)
- **Shared Backend**: Hono API server supporting all three frontend applications

**Key Assumptions Made**:
- **Obytes Starter Foundation**: Mobile app uses proven production-ready Expo/React Native starter with established patterns
- **Shared Backend Architecture**: Hono API server serves mobile app, web app, and admin dashboard with role-based endpoints
- **Database**: PostgreSQL with multi-tenant RLS policies supporting all three applications
- **Authentication**: Supabase Auth/GoTrue integration across mobile, web, and admin interfaces
- **Deployment**: Self-hosted approach with containerized services and CI/CD

## Repository Structure: Monorepo
**Decision**: Single repository containing mobile app (`/trip-sync-mobile-v2/`), API server, and shared utilities
**Rationale**: 8-week timeline benefits from shared TypeScript types, simplified dependency management, and coordinated releases. Obytes starter provides proven structure for mobile app, while API server can share data models and validation schemas.

## Service Architecture: Monolith
**Decision**: Single Hono API server with modular internal organization
**Rationale**: MVP scope (8 weeks) doesn't justify microservices complexity. Monolithic approach enables faster development, easier debugging, and simpler deployment. Internal modularization by feature (trips, itineraries, expenses, messaging) provides organization without distributed system overhead.

## Testing Requirements: Unit + Integration
**Decision**: Comprehensive testing pyramid with unit tests (≥80% coverage) and integration tests (≥70% coverage)
**Rationale**: Travel apps require high reliability due to real-world consequences of failures. Testing strategy includes:
- **Mobile**: Jest + React Native Testing Library (pre-configured in Obytes), Maestro for E2E
- **API**: Vitest for business logic, supertest for endpoint integration
- **Database**: Transaction-based test isolation for RLS policy validation

## Additional Technical Assumptions and Requests

**Frontend Technology Stack (Obytes Starter)**:
- **Expo SDK (Latest)** with Custom Dev Client for cross-platform mobile development
- **NativeWind v4** for Tailwind CSS styling system supporting risk-first design patterns
- **Expo Router** for file-based navigation with typed route parameters
- **Zustand + TanStack Query (React Query v4)** for state management (global + server state)
- **TypeScript Strict Mode** with absolute imports (`@/` alias) for type safety
- **React Hook Form + Zod** for form handling and validation
- **i18next** for internationalization with ESLint validation
- **React Native MMKV** for secure, high-performance storage
- **Flash List** for optimized large list rendering
- **Moti + Reanimated** for smooth animations supporting travel app interactions

**Shared Backend Technology Stack**:
- **Hono Framework** on Node.js serving mobile app, web app, and admin dashboard APIs
- **PostgreSQL 15+** with Row-Level Security policies for multi-tenant data isolation across all applications
- **Supabase Auth (GoTrue)** for authentication with role-based access (mobile users, web users, admin staff)
- **Drizzle ORM** for type-safe database operations and migration management
- **Redis** for session storage, real-time polling coordination, and admin dashboard caching

**Web App Integration Points**:
- **Shared Authentication**: Seamless login flow between mobile app and web app
- **Trip Joining**: Web app handles invitation acceptance and basic trip interaction before mobile app handoff
- **Document Upload**: Web app optimized for drag-and-drop document management workflows

**Admin Dashboard Integration Points**:
- **User Management**: Admin dashboard manages mobile and web app users through shared user tables
- **Trip Oversight**: Admin can view and moderate all trips created through mobile/web apps
- **Financial Reconciliation**: Admin dashboard aggregates expense data from mobile app transactions

**Data Architecture**:
- **Multi-tenant RLS policies** implementing tenant isolation at database level
- **Timeline spine architecture** using polymorphic itinerary_items for flexible scheduling
- **Financial precision** with numeric(12,2) and ISO-4217 currency codes
- **Audit trail strategy** with soft deletes and comprehensive change tracking
- **Outbox pattern** for reliable message delivery in offline-first scenarios

**Development Tooling (Obytes Pre-Configured)**:
- **Husky + lint-staged** for Git hooks and pre-commit validation
- **ESLint + Prettier** with TypeScript and Tailwind rules
- **Jest + React Native Testing Library** for unit testing
- **GitHub Actions** workflows for CI/CD (10+ pre-built workflows)
- **VSCode extensions** and snippets for enhanced developer experience

**Deployment & Infrastructure**:
- **Docker containerization** for API server with multi-stage builds
- **Self-hosted PostgreSQL** with automated backups and point-in-time recovery
- **GitHub Actions CI/CD** for automated testing, building, and deployment
- **EAS Build** for mobile app distribution to TestFlight and Google Play Console
- **Environment strategy**: development, staging, production with configuration validation

**Security & Compliance**:
- **JWT tokens** with secure MMKV storage on mobile
- **API rate limiting** and request validation using Zod schemas
- **HTTPS everywhere** with certificate automation
- **Data encryption** at rest (database) and in transit (API)
- **GDPR compliance** considerations for user data and deletion rights

**Performance & Scalability**:
- **30-second polling** for real-time features (downgraded from WebSockets for MVP)
- **Optimistic updates** on mobile with conflict resolution strategies
- **Database indexing** strategy for trip queries and user-tenant relationships
- **Image optimization** with CDN considerations for trip photos and attachments
- **Offline-first architecture** with sync capabilities for travel scenarios
- **API performance isolation** ensuring admin dashboard queries don't impact mobile app response times
- **Connection pooling** strategy for PostgreSQL handling concurrent mobile, web, and admin connections

**Cross-Application Architecture Refinements**:

**Data Synchronization Strategy**:
- **Event-Driven Updates**: Admin actions trigger events that mobile app receives via polling mechanism
- **Shared Cache Layer**: Redis stores frequently accessed data (user profiles, trip basics) for all applications
- **Conflict Resolution**: Last-writer-wins with admin override capabilities for critical changes
- **Data Consistency**: Admin changes propagate to mobile within 30-second polling cycle

**Development Workflow Coordination**:
- **Shared Type Definitions**: Common TypeScript interfaces in `/shared` directory for API contracts
- **API Versioning**: Semantic versioning with backward compatibility for mobile app store update delays
- **Component Library**: Design system tokens shared between NativeWind (mobile) and Tailwind (web/admin)
- **Testing Strategy**: Separate E2E testing for each application plus integration tests for cross-app workflows

**Security Architecture**:
- **Role-Based API Endpoints**: Separate endpoint groups for mobile users, web users, and admin staff
- **Permission Isolation**: Admin capabilities completely isolated from mobile/web user permissions
- **Rate Limiting Tiers**: Different rate limits for mobile (travel context), web (browsing), admin (heavy queries)
- **Audit Trail Integration**: All admin actions logged with mobile app user impact tracking

**Deployment Strategy**:
- **Independent Deployments**: Mobile (EAS), web (Vercel/self-hosted), admin (self-hosted) deploy separately
- **API Backward Compatibility**: Minimum 2-version support for mobile app store update cycles
- **Environment Parity**: Consistent staging environments for all three applications with shared database
- **Feature Flags**: Gradual rollout of features across mobile/web/admin with coordinated activation

**Risk Mitigation Measures**:
- **Backend Performance**: Database query analysis and optimization specifically for multi-application load
- **Authentication Resilience**: Fallback authentication flows if Supabase Auth experiences issues
- **Monitoring Granularity**: Application-specific performance monitoring with cross-app correlation
- **Development Dependencies**: Automated testing for shared schema/type changes across all applications

---

**Validation Notes**: These assumptions align with the 8-week MVP timeline while establishing foundations for V1 scalability. The technology choices prioritize developer velocity, type safety, and deployment simplicity over premature optimization. The Obytes starter provides proven patterns for production-ready React Native development. Cross-application architecture considerations ensure the mobile app remains performant and reliable within the broader Trip Sync v2 ecosystem.
