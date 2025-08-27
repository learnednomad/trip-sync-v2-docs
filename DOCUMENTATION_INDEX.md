# Trip Sync v2 - Documentation Index

## 🚀 Quick Start

**Infrastructure**: This project uses **Coolify** on a VPS with open-source solutions. See [Infrastructure Architecture](./docs/architecture/infrastructure.md) for the complete infrastructure approach.

**Current Status**: Epic 1 (Foundation & Core Trip Management) is in progress. Mobile app foundation is complete.

## 🎯 Project Overview

Trip Sync v2 is a comprehensive travel management platform featuring:
- **Mobile App**: React Native/Expo with TypeScript ([Architecture](./docs/architecture/11-mobile-architecture.md))
- **Web App**: Next.js public-facing site
- **Admin Dashboard**: Next.js multi-tenant system  
- **Backend API**: Hono + Prisma with PostgreSQL ([Architecture](./docs/architecture/backend-architecture.md))
- **Infrastructure**: Self-hosted on Coolify VPS ([Architecture](./docs/architecture/infrastructure.md))

**Monthly Cost**: $8-22/month (95% reduction using Coolify)

## 📋 Product Requirements

### Core Documents
- **[Master PRD Index](./docs/prd/index.md)** - Complete requirements overview
- [Goals & Background](./docs/prd/goals-and-background-context.md)
- [Functional Requirements](./docs/prd/requirements.md)
- [UI/UX Design Goals](./docs/prd/user-interface-design-goals.md)
- [Technical Assumptions](./docs/prd/technical-assumptions.md)

### Current Epics (GitHub Aligned)
1. [Authentication & User Management](./docs/prd/epic-1-authentication-user-management.md) - GitHub Epic #6
2. [Trip Planning & Collaboration](./docs/prd/epic-2-trip-planning-collaboration.md) - GitHub Epic #7  
3. [Travel Documentation & Visa](./docs/prd/epic-3-travel-documentation-visa.md) - GitHub Epic #11
4. [Financial Management](./docs/prd/epic-4-financial-management.md) - GitHub Epic #13
5. [Cultural & Local Intelligence](./docs/prd/epic-5-cultural-local-intelligence.md) - GitHub Epic #12
6. [Maps & Navigation](./docs/prd/epic-6-maps-navigation.md) - GitHub Epic #15
7. [Booking & Travel Services](./docs/prd/epic-7-booking-travel-services.md) - GitHub Epic #16
8. [Safety & Emergency Support](./docs/prd/epic-8-safety-emergency.md) - GitHub Epic #17
9. [Social Features & Communication](./docs/prd/epic-9-social-communication.md) - GitHub Epic #14
10. [Offline & Sync Infrastructure](./docs/prd/epic-10-offline-sync-infrastructure.md) - GitHub Epic #18
11. [Analytics & Admin Dashboard](./docs/prd/epic-11-analytics-admin-dashboard.md) - GitHub Epic #19

### Legacy Documentation (Archived)
- [Epic 1: Foundation & Core Trip Management](./docs/prd/epic-1-foundation-core-trip-management.md) - Legacy planning document

## 🏗️ Architecture Documentation

### Core System Architecture
- **[Backend Architecture](./docs/architecture/backend-architecture.md)** ⭐ **Consolidated Backend Services**
  - Monolithic API with domain separation  
  - Supabase + Hono stack with clean abstractions
  - Authentication, real-time, and background processing

- **[Infrastructure Architecture](./docs/architecture/infrastructure.md)** ⭐ **Deployment & Operations**
  - Coolify self-hosted platform configuration
  - Monitoring, scaling, and security setup
  - Cost optimization and maintenance procedures

- **[Mobile Architecture](./docs/architecture/11-mobile-architecture.md)** ⭐ **Mobile App**
  - React Native/Expo with TypeScript
  - State management and offline-first patterns
  - Authentication and API integration

### Specialized Architecture
- [Database Schemas](./docs/architecture/17-database-schemas.md)
- [API Specifications](./docs/architecture/16-api-specifications-detailed.md)
- [Tech Stack Decisions](./docs/architecture/TECH_STACK_DECISION.md)
- [Coding Standards v2](./docs/architecture/coding-standards-v2.md)

### Supporting Documentation
- [Architecture Principles](./docs/architecture/ARCHITECTURE_PRINCIPLES.md)
- [Architecture Diagrams](./docs/architecture/ARCHITECTURE_DIAGRAMS.md)
- [Source Tree Structure](./docs/architecture/source-tree.md)

## 📖 Development Stories

### Epic 1 - Foundation Stories
- [Story 1.1: Project Foundation](./docs/stories/epic-1-story-1.1-project-foundation.md)
- [Story 1.1: Supabase Infrastructure Setup](./docs/stories/epic-1-story-1.1-supabase-infrastructure-setup.md)
- [Story 1.2: Hono API Authentication](./docs/stories/epic-1-story-1.2-hono-api-authentication.md)
- [Story 1.3: Core Trip Management](./docs/stories/epic-1-story-1.3-core-trip-management.md)
- [Story 1.4: Mobile API Integration](./docs/stories/epic-1-story-1.4-mobile-api-integration.md)

## 🔧 Implementation Guides

### Setup & Configuration
- [Supabase Setup Guide](./docs/implementation/01-supabase-setup-guide.md)
- [Abstraction Layer Examples](./docs/implementation/02-abstraction-layer-examples.md)
- [Domain Module Structure](./docs/implementation/03-domain-module-structure.md)
- [Prisma Migration Guide](./docs/implementation/04-prisma-migration-guide.md)

### Development Patterns
- [Repository Pattern Guide](./docs/implementation/05-repository-pattern-guide.md)
- [Service Layer Architecture](./docs/implementation/06-service-layer-architecture-guide.md)
- [Event-Driven Architecture](./docs/implementation/07-event-driven-architecture-guide.md)
- [Caching Strategy Guide](./docs/implementation/08-caching-strategy-guide.md)

### Operations & Testing
- [Database Optimization](./docs/implementation/09-database-optimization-guide.md)
- [Monitoring & Observability](./docs/implementation/10-monitoring-observability-guide.md)
- [Security Implementation](./docs/implementation/11-security-implementation-guide.md)
- [Testing Strategy Guide](./docs/implementation/12-testing-strategy-guide.md)
- [Rollback Procedures](./docs/implementation/13-rollback-procedures.md)
- [Backend Testing & Validation](./docs/implementation/14-backend-testing-validation.md)

## 🔍 Quality Assurance

### Validation Reports
- [PO Master Checklist Report](./docs/qa/po-master-checklist-validation-report.md)
- [Flight Management Quality Assessment](./docs/qa/flight-management-quality-assessment.md)

### Quality Gates
- [Backend Infrastructure Setup Gate](./docs/qa/gates/backend-1.1-supabase-infrastructure-setup.yml)
- [Flight Management Review Gate](./docs/qa/gates/flight-management-review.yml)

## 👥 Team Documentation

### Development Process
- [Developer Onboarding](./docs/DEVELOPER_ONBOARDING.md)
- [Code Review Guidelines](./docs/CODE_REVIEW_GUIDELINES.md)
- [Dependency Update Policy](./docs/DEPENDENCY_UPDATE_POLICY.md)

### Tools & Setup  
- [JSDoc Setup Guide](./docs/JSDOC_SETUP.md)
- [Project CLAUDE.md](./CLAUDE.md) - AI Assistant Instructions

## 📊 Project Status

### Current Phase
- **Epic 1**: Foundation & Core Trip Management (In Progress)
- **Infrastructure**: Coolify deployment configured
- **Mobile**: React Native foundation complete
- **Backend**: API architecture defined, implementation in progress

### Next Steps
1. Complete Epic 1 story implementation
2. Deploy staging environment on Coolify
3. Begin Epic 2 (Trip Planning & Collaboration)
4. Implement comprehensive testing suite

## 🔄 Document Maintenance

**Last Updated**: January 27, 2025  
**Document Count**: ~85 files (consolidated from 206)  
**Maintenance**: Monthly review of architecture decisions and implementation guides

### Recently Consolidated
- ✅ Backend Architecture (12+ files → 1 comprehensive document)
- ✅ Infrastructure Documentation (4+ files → 1 comprehensive document)  
- ✅ Story Naming Standardization (epic-{n}-story-{x}-{name}.md format)
- ✅ Removed duplicate PRD structure (monolithic vs sharded)
- ✅ Eliminated 120+ obsolete documentation files

---

**🎯 For immediate development needs, start with:**
1. [Master PRD](./docs/prd/index.md) for requirements
2. [Backend Architecture](./docs/architecture/backend-architecture.md) for API development
3. [Mobile Architecture](./docs/architecture/11-mobile-architecture.md) for mobile development
4. [Infrastructure Architecture](./docs/architecture/infrastructure.md) for deployment