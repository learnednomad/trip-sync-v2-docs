# Version Alignment Document

## Purpose
This document ensures version consistency across all Trip Sync v2 components and resolves any discrepancies.

## Last Updated: December 2024

## Core Dependencies - Aligned Versions

### Runtime Environments

#### Mobile Application (React Native)
```json
{
  "react": "19.0.0",
  "react-native": "0.79.4",
  "expo": "~53.0.12",
  "typescript": "^5.8.3"
}
```

#### Web Application (Next.js)
```json
{
  "next": "15.1.0",
  "react": "19.0.0",
  "react-dom": "19.0.0",
  "typescript": "^5.8.3"
}
```

#### Backend API (Hono)
```json
{
  "hono": "^4.6.13",
  "prisma": "^6.1.0",
  "typescript": "^5.8.3",
  "zod": "^3.23.8"
}
```

### Shared Dependencies

#### State Management
```json
{
  "zustand": "^5.0.5",
  "@tanstack/react-query": "^5.52.1"
}
```

#### Form Management
```json
{
  "react-hook-form": "^7.53.0",
  "zod": "^3.23.8",
  "@hookform/resolvers": "^3.9.0"
}
```

#### Authentication
```json
{
  "react-native-auth0": "4.6.0",        // Mobile
  "@auth/nextjs": "^5.0.0",              // Web (NextAuth.js v5)
  "@supabase/supabase-js": "^2.47.10"   // Backend abstraction
}
```

#### API Communication
```json
{
  "axios": "^1.7.5",
  "socket.io": "^4.8.1",
  "socket.io-client": "^4.8.1"
}
```

### Infrastructure Services

#### Database & ORM
```json
{
  "@prisma/client": "^6.1.0",
  "prisma": "^6.1.0",
  "postgresql": "15.1"  // Supabase version
}
```

#### Caching & Queues
```json
{
  "bullmq": "^5.30.2",
  "redis": "^7.4.0",     // Via Upstash
  "@upstash/redis": "^1.35.0"
}
```

#### Storage
```json
{
  "@supabase/storage-js": "^2.7.1",
  "react-native-mmkv": "~3.1.0"  // Mobile local storage
}
```

### Development Tools

#### Testing
```json
{
  "jest": "^29.7.0",
  "@testing-library/react-native": "^12.7.2",
  "@testing-library/react": "^16.1.0",
  "playwright": "^1.49.0",
  "maestro": "latest"  // Mobile E2E testing CLI tool
}
```

#### Build Tools
```json
{
  "turbo": "^2.3.3",
  "vite": "^6.0.5",
  "webpack": "5.97.1",  // Via Next.js
  "metro": "0.82.0"     // Via React Native
}
```

#### Linting & Formatting
```json
{
  "eslint": "^9.28.0",
  "prettier": "^3.3.3",
  "@typescript-eslint/parser": "^8.34.0",
  "@typescript-eslint/eslint-plugin": "^8.34.0"
}
```

### Styling

#### Mobile
```json
{
  "nativewind": "^4.1.21",
  "tailwindcss": "3.4.4"
}
```

#### Web
```json
{
  "tailwindcss": "^3.4.16",
  "@radix-ui/react-*": "^1.1.0",
  "framer-motion": "^11.15.0"
}
```

## Version Compatibility Matrix

| Component | Node.js | TypeScript | React | Notes |
|-----------|---------|------------|-------|-------|
| Mobile App | 20.x LTS | 5.8.3 | 19.0.0 | Expo SDK 53 locked |
| Web App | 20.x LTS | 5.8.3 | 19.0.0 | Next.js 15 requires React 19 |
| Backend API | 20.x LTS | 5.8.3 | N/A | Hono edge-compatible |
| Admin Dashboard | 20.x LTS | 5.8.3 | 19.0.0 | Shares web stack |

## Critical Version Constraints

### Must Maintain
1. **React 19.0.0** - Required for Next.js 15 Server Components
2. **React Native 0.79.4** - Locked by Expo SDK 53
3. **TypeScript 5.8.3** - Latest stable, all components compatible
4. **Prisma 6.1.0** - Requires Node.js 18.12.0+
5. **PostgreSQL 15.1** - Supabase default version

### Version Locks
- **DO NOT** upgrade React Native independently of Expo SDK
- **DO NOT** downgrade React below 19.0.0 (breaks Next.js 15)
- **DO NOT** mix Prisma client/CLI versions
- **ENSURE** Socket.io client/server versions match

## Migration Notes

### From Documentation to Implementation
1. Documentation shows "React 19.0.x" → Standardize to "19.0.0" (exact)
2. Documentation shows "TypeScript 5.7" → Update to "5.8.3" (current)
3. Documentation shows "Next.js 15.4" → Use "15.1.0" (stable)
4. Documentation shows "Tailwind CSS v4" → Use "3.4.x" (v4 not released)

## Version Update Strategy

### Patch Updates (x.x.X)
- Apply weekly for security patches
- No testing required for patch bumps

### Minor Updates (x.X.x)
- Review changelog for breaking changes
- Test in staging environment
- Update monthly in batches

### Major Updates (X.x.x)
- Requires architecture review
- Full regression testing
- Coordinate across all components

## Monitoring for Updates

### Critical Dependencies to Watch
1. **Expo SDK** - Quarterly releases, plan migrations
2. **Next.js** - Monthly releases, security patches
3. **Prisma** - Bi-weekly releases, check for schema changes
4. **React/React Native** - Follow official roadmap
5. **Supabase** - Monitor for PostgreSQL version updates

## Validation Commands

```bash
# Check for version mismatches
pnpm ls --depth=0 | grep -E "react|typescript|prisma"

# Validate peer dependencies
pnpm ls --peer

# Check for security vulnerabilities
pnpm audit

# Update dependencies safely
pnpm update --interactive --latest
```

## Resolution Actions

### Immediate Actions Taken
1. ✅ Aligned React version to 19.0.0 across all components
2. ✅ Standardized TypeScript to 5.8.3
3. ✅ Documented Expo SDK 53 lock with React Native 0.79.4
4. ✅ Clarified Tailwind CSS v3 (not v4 as mentioned in docs)

### Follow-up Actions Required
1. Update all architecture docs to reference this version alignment
2. Create automated version checking in CI/CD
3. Set up Dependabot/Renovate for automated updates
4. Establish version review in PR checklist

---

*This document is the authoritative source for version alignment. All package.json files should reference these versions.*