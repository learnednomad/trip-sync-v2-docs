# Story 1.0a: Repository & Version Control Setup

## Status
Ready for Implementation

## Story
**As a** development team,
**I want** version control and repository structure properly initialized for both mobile and backend platforms,
**So that** we have a solid foundation for collaborative development with proper branching, CI/CD, and code quality standards from day one.

## Acceptance Criteria
1. Git repositories initialized for both mobile app and backend monorepo
2. Appropriate .gitignore files configured for each platform
3. Branch protection rules implemented on main and develop branches
4. Commit message conventions established and documented
5. Pull request templates created for consistent review process
6. GitHub repository settings configured (issues, projects, wiki)
7. Initial README.md files with setup instructions
8. Code owners file configured for automatic review assignments
9. Semantic versioning strategy documented and implemented
10. Repository secrets configured for CI/CD workflows

## Platform-Specific Tasks

### Mobile Repository (trip-sync-mobile-v2)

- [ ] Initialize Git Repository
  - [ ] Run `git init` in trip-sync-mobile-v2 directory
  - [ ] Create initial commit with Expo/React Native scaffold
  - [ ] Configure remote origin to GitHub repository

- [ ] Configure .gitignore
  - [ ] Include React Native specific ignores (node_modules, .expo, build artifacts)
  - [ ] Add iOS specific ignores (Pods, xcuserdata)
  - [ ] Add Android specific ignores (.gradle, local.properties)
  - [ ] Include environment files (.env.local, .env.*.local)

- [ ] Setup Branch Protection
  - [ ] Protect main branch (no direct pushes)
  - [ ] Require PR reviews (minimum 1 reviewer)
  - [ ] Require status checks to pass (CI/CD)
  - [ ] Enforce linear history

- [ ] Create Development Templates
  - [ ] Pull request template (.github/pull_request_template.md)
  - [ ] Issue templates (bug, feature, task)
  - [ ] Contributing guidelines (CONTRIBUTING.md)

### Backend Repository (trip-sync-saas-v2)

- [ ] Initialize Monorepo Structure
  - [ ] Setup Turborepo configuration
  - [ ] Initialize workspace packages (api, database, shared)
  - [ ] Configure shared TypeScript configuration

- [ ] Configure .gitignore
  - [ ] Include Node.js ignores (node_modules, dist, build)
  - [ ] Add database ignores (*.db, *.sqlite)
  - [ ] Include Docker ignores (.dockerignore)
  - [ ] Add environment files (.env, .env.local)

- [ ] Setup Monorepo Tooling
  - [ ] Configure pnpm workspaces
  - [ ] Setup shared ESLint configuration
  - [ ] Configure Prettier for code formatting
  - [ ] Setup husky for pre-commit hooks

- [ ] Create CI/CD Foundation
  - [ ] GitHub Actions workflow directory structure
  - [ ] Shared workflow templates
  - [ ] Environment-specific deployment configs

## Commit Convention

Both repositories will follow Conventional Commits specification:

```
<type>(<scope>): <subject>

<body>

<footer>
```

**Types:**
- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation changes
- `style`: Code style changes (formatting, etc.)
- `refactor`: Code refactoring
- `perf`: Performance improvements
- `test`: Test additions or corrections
- `chore`: Maintenance tasks
- `ci`: CI/CD changes

**Scopes (Mobile):**
- `auth`: Authentication related
- `trips`: Trip management
- `offline`: Offline functionality
- `ui`: UI components
- `navigation`: Navigation changes

**Scopes (Backend):**
- `api`: API endpoints
- `db`: Database changes
- `auth`: Authentication
- `infra`: Infrastructure
- `shared`: Shared packages

## Git Flow Strategy

### Branch Structure
```
main (production)
├── develop (staging)
│   ├── feature/story-1.0a-repo-setup
│   ├── feature/story-1.1-foundation
│   └── feature/story-1.2-database
└── hotfix/critical-bug-fix
```

### Merge Strategy
- Feature branches merge to develop via PR
- Develop merges to main for releases
- Hotfixes branch from main, merge back to main and develop
- Use squash merging for feature branches
- Preserve commit history for develop → main merges

## Repository Configuration

### GitHub Settings
```yaml
General:
  - Default branch: main
  - Features: Issues ✓, Projects ✓, Wiki ✓
  - Merge button: Squash merging ✓
  - Auto-delete head branches ✓

Collaborators:
  - Team access with appropriate permissions
  - Code owners for automatic review assignment

Webhooks:
  - CI/CD triggers
  - Slack/Discord notifications
  - Deployment hooks

Secrets:
  - SUPABASE_URL
  - SUPABASE_ANON_KEY
  - EXPO_TOKEN (mobile)
  - DATABASE_URL (backend)
  - REDIS_URL (backend)
```

## Code Owners

**Mobile (.github/CODEOWNERS):**
```
# Global owners
* @mobile-team-lead

# Platform specific
/ios/ @ios-developer
/android/ @android-developer

# Core features
/src/features/auth/ @auth-team
/src/features/offline/ @offline-specialist
```

**Backend (.github/CODEOWNERS):**
```
# Global owners
* @backend-team-lead

# Package specific
/packages/database/ @database-team
/packages/api/ @api-team
/apps/web/ @frontend-team

# Infrastructure
/.github/workflows/ @devops-team
/docker/ @devops-team
```

## Success Metrics
- Zero failed commits due to missing Git configuration
- 100% of PRs follow established templates
- All team members able to clone and contribute within 30 minutes
- CI/CD triggers on every PR
- No direct pushes to protected branches

## Dependencies
- GitHub account with repository creation permissions
- Team member GitHub accounts added to organization
- CI/CD tokens and secrets ready for configuration

## Dev Notes

### Why This Story is Critical
This story addresses the missing foundation identified in the PO validation. Without proper version control setup, the team cannot:
- Collaborate effectively
- Maintain code quality standards
- Trigger CI/CD pipelines
- Track changes and rollback if needed
- Enforce review processes

### Integration Points
- **Story 1.1**: Will build upon this repository structure
- **Story 1.1a (CI/CD)**: Requires this foundation for workflow triggers
- **All subsequent stories**: Depend on version control being in place

### Risk Mitigation
- Early setup prevents configuration drift
- Templates ensure consistency from day one
- Branch protection prevents accidental damage
- Proper ignores prevent secret exposure