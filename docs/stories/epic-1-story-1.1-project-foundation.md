# Story 1.1: Project Foundation Setup

## Status
DONE

## Story
**As a** developer,
**I want** Obytes starter template configured with Trip Sync branding and core dependencies,
**so that** I have a production-ready React Native foundation with established patterns, tooling, and CI/CD workflows.

## Acceptance Criteria
1. Obytes starter template successfully initialized with Trip Sync project configuration
2. NativeWind v4 configured with custom design tokens supporting risk-first UI patterns
3. Expo Router configured with typed navigation and initial screen structure
4. TypeScript strict mode enabled with absolute imports (`@/` alias) working correctly
5. ESLint, Prettier, and Husky pre-commit hooks functioning with project-specific rules
6. Environment configuration (development, staging, production) validated with proper secret management
7. **CRITICAL**: Offline-first dependencies installed (MMKV, Zustand, TanStack Query) for Story 1.4 compatibility
8. Initial app builds successfully on both iOS and Android with Trip Sync branding
9. VSCode workspace configured with recommended extensions and project snippets
10. Development documentation updated with project-specific setup instructions
11. Integration with external services from Story 1.0 verified and working

## Critical Dependencies for Future Stories
- **MMKV (3.1.0)**: Required for Story 1.4 (Offline Architecture) - High-performance local storage
- **Zustand (5.0.5)**: Required for Story 1.4 (Offline Architecture) - Global state management with persistence
- **TanStack Query (5.52.1)**: Required for Story 1.4 (Offline Architecture) - Server state with offline support

## Tasks / Subtasks
- [ ] Initialize project from Obytes starter template (AC: 1)
  - [ ] Clone/setup Obytes starter template
  - [ ] Update package.json with Trip Sync project name and metadata
  - [ ] Verify all core dependencies are installed correctly
  - [ ] Test initial app launch on development server

- [ ] Configure NativeWind v4 with custom design system (AC: 2)
  - [ ] Set up tailwind.config.js with Trip Sync design tokens
  - [ ] Configure global.css with base styles
  - [ ] Create custom color palette for risk-first UI patterns
  - [ ] Set up dark mode support with proper theme switching
  - [ ] Test NativeWind classes are working in components

- [ ] Set up Expo Router navigation structure (AC: 3)
  - [ ] Create initial app directory structure following file-based routing
  - [ ] Set up authenticated route groups `(app)/` and auth routes `(auth)/`
  - [ ] Configure typed navigation with proper TypeScript types
  - [ ] Create _layout.tsx files for nested layouts
  - [ ] Test navigation between screens works correctly

- [ ] Configure TypeScript and import aliases (AC: 4)
  - [ ] Enable strict mode in tsconfig.json
  - [ ] Configure `@/` path alias pointing to `./src/`
  - [ ] Set up additional aliases (`@env`, `@components`, etc.)
  - [ ] Verify TypeScript compilation with no errors
  - [ ] Test that imports using aliases work correctly

- [ ] Set up code quality tooling (AC: 5)
  - [ ] Configure ESLint with React Native, TypeScript, and Tailwind rules
  - [ ] Set up Prettier with project-specific formatting rules
  - [ ] Configure Husky for pre-commit hooks
  - [ ] Set up lint-staged for staged file checking
  - [ ] Configure commitlint for conventional commits
  - [ ] Test pre-commit hooks are working on git commit

- [ ] Configure multi-environment setup (AC: 6)
  - [ ] Create .env.development, .env.staging, .env.production files
  - [ ] Set up env.js with Zod validation schemas
  - [ ] Configure app.config.ts for environment-specific builds
  - [ ] Set up environment variable TypeScript types
  - [ ] Test environment switching works correctly

- [ ] **Configure offline-first dependencies (AC: 7) - CRITICAL FOR STORY 1.4**
  - [ ] Verify React Native MMKV (3.1.0) installation for high-performance storage
  - [ ] Verify Zustand (5.0.5) installation for offline-capable state management
  - [ ] Verify TanStack Query (5.52.1) installation for offline-first server state
  - [ ] Configure MMKV storage initialization and encryption
  - [ ] Test offline storage capabilities work correctly
  - [ ] Document offline-first architecture patterns for future development

- [ ] Set up Trip Sync branding (AC: 8)
  - [ ] Replace default app icons with Trip Sync branding
  - [ ] Configure splash screen with Trip Sync logo
  - [ ] Update app display name and bundle identifiers
  - [ ] Test iOS build with correct branding
  - [ ] Test Android build with correct branding

- [ ] Configure VSCode workspace (AC: 8)
  - [ ] Create .vscode/settings.json with project settings
  - [ ] Add recommended extensions list
  - [ ] Create code snippets for common patterns
  - [ ] Configure debugging launch configurations
  - [ ] Document VSCode setup in README

- [ ] Update development documentation (AC: 9)
  - [ ] Update README.md with project-specific setup instructions
  - [ ] Document environment variable configuration
  - [ ] Add troubleshooting section for common issues
  - [ ] Create CONTRIBUTING.md with development guidelines
  - [ ] Document build and deployment processes

- [ ] Verify external service integration (AC: 10)
  - [ ] Verify Supabase connection configuration
  - [ ] Test Auth0 application settings
  - [ ] Confirm API base URLs are correctly configured
  - [ ] Test that environment variables are properly loaded
  - [ ] Create service verification script

## Dev Notes

### Previous Story Insights
This is the first story in the epic, so no previous story context exists. However, Story 1.0 (Environment & Service Setup) should have been completed, providing:
- Supabase project with connection strings
- Auth0 application with OAuth providers configured
- API keys and secrets in GitHub Secrets
- Service documentation and setup instructions

### Project Structure
Based on [Source: architecture/source-tree.md], the mobile application structure should follow:
```
trip-sync-mobile-v2/
├── src/
│   ├── app/                    # Expo Router screens
│   │   ├── (app)/              # Authenticated routes
│   │   ├── (auth)/             # Auth routes
│   │   └── _layout.tsx         # Root layout
│   ├── components/
│   │   └── ui/                 # Reusable UI components
│   ├── api/
│   │   └── common/             # API utilities
│   ├── lib/                    # Core libraries
│   └── types/                  # TypeScript definitions
```

### Technology Stack Details
From [Source: architecture/tech-stack.md]:

**Core Dependencies (Already in mobile app)**:
- React Native: 0.79.4
- React: 19.0.0
- Expo SDK: 53
- TypeScript: 5.8.3
- NativeWind: 4.1.21
- Expo Router: 5.1.0
- Zustand: 5.0.5
- React Native MMKV: 3.1.0

**Development Tools**:
- ESLint: 9.28.0
- Prettier: 3.3.3
- Husky: 9.1.5
- lint-staged: 15.2.9
- pnpm: 10.12.3 (package manager)

### Coding Standards
From [Source: architecture/coding-standards.md]:

**File Naming**:
- All files and directories use `kebab-case`
- Component files use `.tsx` extension
- Utility files use `.ts` extension
- Test files use `.test.tsx` or `.test.ts`

**Import Organization** (enforced by ESLint):
1. React/React Native imports
2. Third-party libraries
3. Internal imports with `@/` alias
4. Relative imports

**TypeScript Configuration**:
- Strict mode must be enabled
- No `any` types allowed
- Explicit return types for functions
- Use `import type` for type-only imports

**NativeWind/Styling**:
- Class order: Layout → Spacing → Sizing → Colors → Typography → Effects
- Always include dark mode variants
- No inline styles, use NativeWind classes exclusively

### Environment Configuration
From [Source: architecture/tech-stack.md#environment-specific-standards]:

**Environment Files**:
- `.env.development` - Development environment
- `.env.staging` - Staging environment  
- `.env.production` - Production environment

**Environment Variables Structure** (env.js):
- Client variables: Available in src/ via @env import
- Build-time variables: Used in app.config.ts
- Static variables: Bundle ID, package name, etc.

### Testing Standards
From [Source: architecture/06-testing-strategy.md]:

**Test Structure**:
- Unit tests: ≥80% coverage target
- Test files located alongside components
- Use React Native Testing Library
- Mock external dependencies in `__mocks__/` directory

**Test File Naming**:
- Component tests: `ComponentName.test.tsx`
- Hook tests: `use-hook-name.test.ts`
- Utility tests: `utils.test.ts`

### Git Configuration
From [Source: architecture/coding-standards.md#git-standards]:

**Commit Message Format** (Conventional Commits):
```
feat(scope): description
fix(scope): description
docs(scope): description
style(scope): description
refactor(scope): description
test(scope): description
chore(scope): description
```

**Branch Naming**:
- Feature: `feature/descriptive-name`
- Fix: `fix/issue-description`
- Hotfix: `hotfix/critical-issue`

### VSCode Extensions to Configure
From [Source: architecture/tech-stack.md#recommended-extensions]:
- ESLint
- Prettier
- TypeScript
- Tailwind CSS IntelliSense
- React Native Tools
- Expo Tools

### Build Configuration
**EAS Build Profiles** (eas.json):
- development: Development client builds
- staging: Internal distribution builds
- production: Store distribution builds
- simulator: iOS simulator builds

### Package Management
From [Source: architecture/tech-stack.md#package-management]:
- Use pnpm as package manager
- Maintain lock files for reproducible builds
- Follow dependency update strategy (patches automatic, minor weekly review, major manual)

## Testing

### Test File Locations
- Component tests: Alongside components in same directory
- Integration tests: `__tests__/integration/`
- E2E tests: `e2e/` directory using Maestro

### Testing Frameworks
- Unit/Component Testing: Jest + React Native Testing Library
- E2E Testing: Maestro
- Test Runner: Jest with jest-expo preset

### Testing Requirements
- All new components must have corresponding test files
- Minimum 80% code coverage for unit tests
- Test both iOS and Android platforms
- Include accessibility testing for UI components
- Mock external dependencies properly

### Specific Tests for This Story
- [ ] Test app launches successfully on both platforms
- [ ] Test environment switching works correctly
- [ ] Test TypeScript compilation with strict mode
- [ ] Test ESLint and Prettier configurations
- [ ] Test pre-commit hooks trigger correctly
- [ ] Test navigation between screens
- [ ] Test NativeWind styling works
- [ ] Test dark mode switching

## Change Log
| Date | Version | Description | Author |
|------|---------|-------------|--------|
| 2024-12-29 | 1.0 | Initial story creation | Bob (SM) |

## Dev Agent Record

### Agent Model Used
[To be filled by Dev Agent]

### Debug Log References
[To be filled by Dev Agent]

### Completion Notes List
[To be filled by Dev Agent]

### File List
[To be filled by Dev Agent]

## QA Results
[To be filled by QA Agent]