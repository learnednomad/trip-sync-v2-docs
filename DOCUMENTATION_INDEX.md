# Trip Sync v2 - Documentation Index

## 🚀 Quick Start

**Infrastructure**: This project uses **Coolify** on a VPS with open-source solutions. See [Coolify Infrastructure Overview](./docs/architecture/00-coolify-infrastructure-overview.md) for the official approach.

**Current Status**: Epic 1 (Foundation & Core Trip Management) is in progress. Mobile app foundation is complete.

## 🎯 Project Overview

Trip Sync v2 is a comprehensive travel management platform featuring:
- **Mobile App**: React Native/Expo with TypeScript
- **Web App**: Next.js public-facing site
- **Admin Dashboard**: Next.js multi-tenant system
- **Backend API**: Hono + Prisma with PostgreSQL
- **Infrastructure**: Self-hosted on Coolify VPS

**Monthly Cost**: $8-22/month (95% reduction using Coolify)

## 📋 Product Requirements

### Core Documents
- [Master PRD Index](./docs/prd/index.md) - Complete requirements
- [Goals & Background](./docs/prd/goals-and-background-context.md)
- [Functional Requirements](./docs/prd/requirements.md)
- [UI/UX Design Goals](./docs/prd/user-interface-design-goals.md)
- [Technical Assumptions](./docs/prd/technical-assumptions.md)

### Current Epics
1. [Authentication & User Management](./docs/prd/epic-1-authentication-user-management.md)
2. [Trip Planning & Collaboration](./docs/prd/epic-2-trip-planning-collaboration.md)
3. [Travel Documentation & Visa](./docs/prd/epic-3-travel-documentation-visa.md)
4. [Financial Management](./docs/prd/epic-4-financial-management.md)
5. [Cultural & Local Intelligence](./docs/prd/epic-5-cultural-local-intelligence.md)
6. [Maps & Navigation](./docs/prd/epic-6-maps-navigation.md)
7. [Booking & Travel Services](./docs/prd/epic-7-booking-travel-services.md)
8. [Safety & Emergency Support](./docs/prd/epic-8-safety-emergency.md)
9. [Social Features & Communication](./docs/prd/epic-9-social-communication.md)
10. [Offline & Sync Infrastructure](./docs/prd/epic-10-offline-sync-infrastructure.md)
11. [Analytics & Admin Dashboard](./docs/prd/epic-11-analytics-admin-dashboard.md)

## 🏗️ Architecture Documentation

### 🔴 Critical - Start Here
- **[00 - Coolify Infrastructure Overview](./docs/architecture/00-coolify-infrastructure-overview.md)** ⭐ **READ FIRST**
  - Official infrastructure approach using Coolify VPS
  - Replaces all cloud-native references in other docs
  - Cost: $8-22/month vs $145-345/month

### Core Architecture
- [05 - API Specification](./docs/architecture/05-api-specification.md)
- [06 - Testing Strategy](./docs/architecture/06-testing-strategy.md)
- [07 - Security Architecture](./docs/architecture/07-security-architecture.md)
- [08 - Infrastructure & Deployment](./docs/architecture/08-infrastructure-deployment.md)
- [09 - Performance Optimization](./docs/architecture/09-performance-optimization.md)
- [10 - Monitoring & Observability](./docs/architecture/10-monitoring-observability.md)

### Service Architecture
- [11 - Mobile App Architecture](./docs/architecture/11-mobile-architecture.md)
- [12 - Backend Services](./docs/architecture/12-backend-services-architecture.md)
- [13 - Authentication Service](./docs/architecture/13-auth-service-architecture.md)
- [14 - Trip Service](./docs/architecture/14-trip-service-architecture.md)
- [15 - Sync Service](./docs/architecture/15-sync-service-architecture.md)

### Data & API
- [16 - API Specifications Detailed](./docs/architecture/16-api-specifications-detailed.md)
- [17 - Database Schemas](./docs/architecture/17-database-schemas.md)
- [18 - Infrastructure as Code](./docs/architecture/18-infrastructure-as-code.md)

### Application Architecture
- [19 - Web Application](./docs/architecture/19-web-application-architecture.md)
- [20 - Admin Dashboard](./docs/architecture/20-admin-dashboard-architecture.md)
- [21 - Real-time WebSocket](./docs/architecture/21-realtime-websocket-architecture.md)

### Infrastructure Services
- [22 - File Storage & CDN](./docs/architecture/22-file-storage-cdn-architecture.md)
- [23 - Background Jobs](./docs/architecture/23-background-jobs-architecture.md)
- [24 - Notification System](./docs/architecture/24-notification-system-architecture.md)
- [25 - Payment & Billing](./docs/architecture/25-payment-billing-architecture.md)

### Advanced Features
- [26 - AI/ML Integration](./docs/architecture/26-ai-ml-integration-architecture.md)
- [27 - Third-Party Integrations](./docs/architecture/27-third-party-integrations-architecture.md)
- [28 - DevOps & CI/CD](./docs/architecture/28-devops-cicd-architecture.md)

### Standards & Principles
- [Architecture Principles](./docs/architecture/ARCHITECTURE_PRINCIPLES.md)
- [Coding Standards](./docs/architecture/coding-standards-v2.md)
- [Tech Stack Decision](./docs/architecture/TECH_STACK_DECISION.md)

## 🛠️ Development

### Getting Started
- [Developer Onboarding](./docs/DEVELOPER_ONBOARDING.md)
- [Code Review Guidelines](./docs/CODE_REVIEW_GUIDELINES.md)
- [Dependency Update Policy](./docs/DEPENDENCY_UPDATE_POLICY.md)
- [JSDoc Setup](./docs/JSDOC_SETUP.md)

### Implementation Guides
- [Supabase Setup Guide](./docs/implementation/01-supabase-setup-guide.md)
- [Abstraction Layer Examples](./docs/implementation/02-abstraction-layer-examples.md)
- [Domain Module Structure](./docs/implementation/03-domain-module-structure.md)
- [Prisma Migration Guide](./docs/implementation/04-prisma-migration-guide.md)

### Project Management
- [GitHub Kanban Documentation](./docs/GITHUB_KANBAN_DOCUMENTATION.md)
- [Epic Realignment Mapping](./docs/prd/EPIC_REALIGNMENT_MAPPING.md)

## 📁 Project Structure

```
/tripV2/
├── trip-sync-mobile-v2/     # Mobile app (React Native/Expo)
│   ├── src/                 # Source code
│   ├── README.md           # Mobile-specific docs
│   └── ARCHITECTURE.md     # Mobile architecture
│
├── trip-sync-saas-v2/       # Backend & web (planned)
│   ├── packages/
│   │   ├── api/            # Hono API server
│   │   ├── web/            # Next.js public site
│   │   ├── admin/          # Next.js admin dashboard
│   │   └── shared/         # Shared utilities
│   └── docker-compose.yml  # Coolify deployment
│
└── docs/                    # Master documentation
    ├── architecture/        # Technical architecture
    ├── prd/                # Product requirements
    └── implementation/     # Implementation guides
```

## 🚀 Technology Stack

### Mobile Application
- **Framework**: React Native 0.79.4 + Expo SDK 53
- **State**: Zustand + TanStack Query
- **UI**: NativeWind (Tailwind for RN)
- **Navigation**: Expo Router

### Backend (Coolify-Hosted)
- **Runtime**: Bun 1.x / Node.js 20
- **API**: Hono + Prisma
- **Database**: PostgreSQL 15 (self-hosted)
- **Cache**: Redis 7 (self-hosted)
- **Storage**: MinIO (self-hosted S3)

### Web Applications
- **Framework**: Next.js 14+
- **UI**: Tailwind CSS + Radix UI
- **State**: TanStack Query + Zustand

### Infrastructure (Coolify)
- **Platform**: Coolify PaaS on VPS
- **Proxy**: Traefik (built-in)
- **SSL**: Let's Encrypt (automatic)
- **Containers**: Docker Compose
- **Monitoring**: Self-hosted stack

### External Services (Free Tier)
- **Email**: Resend (3K emails/month free)
- **Push**: OneSignal (unlimited free)
- **Analytics**: Umami/Plausible (self-hosted)
- **Error Tracking**: GlitchTip (self-hosted)

## 💰 Cost Comparison

### Coolify Approach (Current)
- VPS: $7-21/month
- Domain: $1/month
- **Total: $8-22/month**

### Cloud-Native Approach (Avoided)
- Supabase: $25/month
- Vercel: $20/month
- AWS/GCP: $50-100/month
- Monitoring: $50-100/month
- **Total: $145-345/month**

**Savings: 95% reduction in infrastructure costs**

## 📊 Development Status

### ✅ Completed
- Mobile app foundation
- Documentation structure
- Coolify infrastructure design
- Database schema design

### 🔄 In Progress
- Epic 1: Authentication system
- Mobile app core features

### 📅 Upcoming
- Backend API implementation
- Admin dashboard
- Web application

## 🔗 Quick Links

### Mobile Development
1. Read [Mobile Architecture](./docs/architecture/11-mobile-architecture.md)
2. Check [Mobile README](./trip-sync-mobile-v2/README.md)
3. Review [Epic 1 Stories](./docs/prd/epic-1-foundation-core-trip-management.md)

### Backend Development
1. Read [Coolify Infrastructure](./docs/architecture/00-coolify-infrastructure-overview.md)
2. Review [Backend Architecture](./docs/architecture/12-backend-services-architecture.md)
3. Check [Database Schemas](./docs/architecture/17-database-schemas.md)

### Frontend Development
1. Review [Web Architecture](./docs/architecture/19-web-application-architecture.md)
2. Check [Admin Dashboard](./docs/architecture/20-admin-dashboard-architecture.md)
3. Read [UI/UX Goals](./docs/prd/user-interface-design-goals.md)

## 📌 Important Notes

1. **Infrastructure**: Always refer to [Coolify Infrastructure Overview](./docs/architecture/00-coolify-infrastructure-overview.md) for deployment
2. **Costs**: Budget is $8-22/month using Coolify VPS
3. **Services**: Use self-hosted alternatives listed in infrastructure doc
4. **Cloud References**: Ignore cloud service references in older docs - use Coolify stack

---

*Last Updated: January 2025 | Version: 2.0 (Coolify-optimized)*