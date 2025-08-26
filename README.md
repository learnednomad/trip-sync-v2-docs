# Trip Sync v2 🌍

> **Modern travel management platform** - Self-hosted on Coolify for 95% cost savings

## 🚀 Overview

Trip Sync v2 is a comprehensive travel management platform that helps groups plan, organize, and experience trips together. Built with modern technologies and deployed on a cost-optimized Coolify VPS infrastructure.

### Key Features
- 📱 **Cross-platform mobile app** (iOS/Android)
- 🌐 **Web application** for desktop users
- 👨‍💼 **Admin dashboard** for trip operators
- 💰 **95% infrastructure cost reduction** using Coolify
- 🔒 **Self-hosted** for complete data control
- ⚡ **Real-time collaboration** for group trips

## 💸 Infrastructure Philosophy

This project is optimized for **self-hosted deployment on Coolify VPS** with open-source alternatives:

- **Monthly Cost**: $8-22/month (vs $145-345/month for cloud)
- **Stack**: PostgreSQL, Redis, MinIO on single VPS
- **Services**: Free-tier or self-hosted alternatives only

👉 **See [Coolify Infrastructure Overview](./docs/architecture/00-coolify-infrastructure-overview.md) for deployment details**

## 📚 Documentation

All documentation is organized in the [DOCUMENTATION_INDEX.md](./DOCUMENTATION_INDEX.md). Key sections:

- **[Product Requirements](./docs/prd/index.md)** - What we're building
- **[Architecture Docs](./docs/architecture/)** - How we're building it
- **[Developer Guide](./docs/DEVELOPER_ONBOARDING.md)** - Get started coding

## 🛠️ Tech Stack

### Mobile App
- React Native 0.79.4 + Expo SDK 53
- TypeScript, Zustand, TanStack Query
- NativeWind (Tailwind for React Native)

### Backend (Coolify-Hosted)
- Hono API framework on Bun/Node.js
- PostgreSQL 15 with extensions
- Redis for caching and queues
- MinIO for S3-compatible storage

### Web Apps
- Next.js 14+ for web and admin
- Tailwind CSS + Radix UI
- Server-side rendering

## 🏃‍♂️ Quick Start

### Prerequisites
- Node.js 20+ or Bun 1.x
- pnpm package manager
- Expo CLI for mobile development
- Docker for local backend testing

### Mobile Development

```bash
# Navigate to mobile app
cd trip-sync-mobile-v2

# Install dependencies
pnpm install

# Start development server
pnpm start

# Run on iOS simulator
pnpm ios

# Run on Android emulator
pnpm android
```

### Backend Development (Coming Soon)

```bash
# Navigate to backend
cd trip-sync-saas-v2

# Install dependencies
pnpm install

# Start local services with Docker
docker-compose up -d

# Run development server
pnpm dev
```

## 🚢 Deployment

### Coolify Setup (Production)

1. **Get a VPS** (Hetzner/DigitalOcean, 2 vCPU, 4GB RAM)
2. **Install Coolify**:
   ```bash
   curl -fsSL https://get.coolify.io | bash
   ```
3. **Connect GitHub** repository
4. **Deploy** with one-click using our docker-compose.yml

### Local Development

Use Docker Compose for local development:

```bash
# Start all services locally
docker-compose -f docker-compose.local.yml up

# Access services
# API: http://localhost:3000
# Web: http://localhost:3001
# Admin: http://localhost:3002
# MinIO: http://localhost:9000
```

## 📁 Project Structure

```
tripV2/
├── trip-sync-mobile-v2/    # React Native mobile app
│   ├── src/               # Source code
│   ├── app.json          # Expo configuration
│   └── README.md         # Mobile-specific docs
│
├── trip-sync-saas-v2/     # Backend & web (planned)
│   ├── packages/
│   │   ├── api/          # Hono API server
│   │   ├── web/          # Next.js public site
│   │   ├── admin/        # Admin dashboard
│   │   └── shared/       # Shared utilities
│   └── docker-compose.yml
│
└── docs/                  # Master documentation
    ├── architecture/      # Technical docs
    ├── prd/              # Product requirements
    └── implementation/   # Guides
```

## 🤝 Contributing

We welcome contributions! Please read our [Contributing Guide](./CONTRIBUTING.md) and [Code Review Guidelines](./docs/CODE_REVIEW_GUIDELINES.md).

### Development Workflow

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Run tests and linting
5. Submit a pull request

### Code Quality

```bash
# Run all checks before committing
pnpm check-all

# This runs:
# - ESLint
# - TypeScript type checking
# - Tests
# - Prettier formatting
```

## 📊 Project Status

- ✅ **Phase 1**: Mobile app foundation (Complete)
- 🔄 **Phase 2**: Authentication system (In Progress)
- 📅 **Phase 3**: Core trip features (Upcoming)
- 📅 **Phase 4**: Backend API (Planned)
- 📅 **Phase 5**: Web applications (Planned)

## 💰 Cost Breakdown

### Current Infrastructure (Coolify)
- **VPS**: $7-21/month
- **Domain**: $1/month
- **Total**: **$8-22/month**

### Services (All Free Tier)
- **Email**: Resend (3K/month free)
- **Push**: OneSignal (unlimited)
- **Analytics**: Self-hosted Umami
- **Monitoring**: Self-hosted Uptime Kuma

## 🔗 Resources

- [Documentation Index](./DOCUMENTATION_INDEX.md)
- [Coolify Infrastructure](./docs/architecture/00-coolify-infrastructure-overview.md)
- [Mobile Architecture](./docs/architecture/11-mobile-architecture.md)
- [Database Schema](./docs/architecture/17-database-schemas.md)
- [API Specification](./docs/architecture/16-api-specifications-detailed.md)

## 📄 License

This project is proprietary software. All rights reserved.

## 🙏 Acknowledgments

Built with cost-efficiency in mind using:
- [Coolify](https://coolify.io) - Self-hosted PaaS
- [React Native](https://reactnative.dev) - Mobile framework
- [Expo](https://expo.dev) - React Native tooling
- [Next.js](https://nextjs.org) - Web framework
- [Hono](https://hono.dev) - Web framework for the edge

---

**Questions?** Check the [Documentation](./DOCUMENTATION_INDEX.md) or open an issue.

**Ready to deploy?** Follow the [Coolify Infrastructure Guide](./docs/architecture/00-coolify-infrastructure-overview.md).