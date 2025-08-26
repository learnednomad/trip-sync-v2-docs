# Epic Realignment Mapping Document

## Current State Analysis

### Original PRD Structure (5 Epics)
1. **Epic 1**: Foundation & Core Trip Management
2. **Epic 2**: Collaborative Timeline & Participant Management
3. **Epic 3**: Financial Transparency & Expense Management
4. **Epic 4**: Communication & Real-Time Coordination
5. **Epic 5**: Travel Intelligence & Safety Features

### Standalone PRDs (Incorrectly mapped to Epic 6-8)
- **Epic 6**: Web Platform & Marketing Experience (from WEB_APP_PRD.md)
- **Epic 7**: Admin Dashboard & Operations Platform (from ADMIN_DASHBOARD_PRD.md)
- **Epic 8**: Infrastructure & Cross-Platform Services (created new)

### GitHub Kanban Structure (11 Epics)
1. **Epic 1**: User Authentication & Profile Management (#6)
2. **Epic 2**: Trip Planning & Itinerary Management (#7)
3. **Epic 3**: Visa & Documentation Management (#11)
4. **Epic 4**: Financial Management & Expense Tracking (#13)
5. **Epic 5**: Cultural Information & Local Insights (#12)
6. **Epic 6**: Maps & Navigation (#15)
7. **Epic 7**: Booking Integration (#16)
8. **Epic 8**: Safety & Support (#17)
9. **Epic 9**: Social Features & Communication (#14)
10. **Epic 10**: Offline Functionality & Data Sync (#18)
11. **Epic 11**: Analytics & Insights Dashboard (#19)

## Realignment Strategy

### Phase 1: Core Epic Restructuring

#### New Epic 1: Authentication & User Management
**Combines**:
- Original Epic 1 (Authentication portion)
- GitHub Epic 1 issues
- Admin Dashboard user management stories

**GitHub Issues Included**:
- #21: Email/password signup ✅
- #22-#26: Auth features
- #27-#28: Profile management
- #37-#41: Account settings
- #60-#62, #85-#87: Biometric & accessible auth

#### New Epic 2: Trip Planning & Collaboration
**Combines**:
- Original Epic 1 (Trip management portion)
- Original Epic 2 (Collaboration)
- GitHub Epic 2 issues

**GitHub Issues Included**:
- #29-#33: Trip CRUD and management
- #42-#46: Collaboration features
- #10: Travel Log Entry System
- #43, #68: Collaborative Trip Planning System

#### New Epic 3: Travel Documentation & Visa
**Combines**:
- Parts of Original Epic 5
- GitHub Epic 3 issues

**GitHub Issues Included**:
- #34: Dynamic visa requirements
- #47-#52: Document management
- Documentation from original Epic 5.3

#### New Epic 4: Financial Management
**Maintains**:
- Original Epic 3 content
- GitHub Epic 4 issues

**GitHub Issues Included**:
- #35: Multi-currency tracking
- #53-#57: Financial features
- #49, #74: Multi-Currency Management

#### New Epic 5: Cultural & Local Intelligence
**Combines**:
- Parts of Original Epic 5
- GitHub Epic 5 issues

**GitHub Issues Included**:
- #58-#59: Cultural guides
- Content from original Epic 5.4

#### New Epic 6: Maps & Navigation
**Combines**:
- Parts of Original Epic 5
- GitHub Epic 6 issues

**GitHub Issues Included**:
- #60-#61: Map features
- #46, #71: Offline Maps
- Content from original Epic 5.5

#### New Epic 7: Booking & Travel Services
**New Content**:
- GitHub Epic 7 issues
- Web Platform booking features

**GitHub Issues Included**:
- #36: Flight search and booking
- #45, #70: Real-time tracking
- #59, #84: Travel Services Marketplace

#### New Epic 8: Safety & Emergency
**Combines**:
- Parts of Original Epic 5
- GitHub Epic 8 issues

**GitHub Issues Included**:
- #62: Real-time safety alerts
- #50, #75: Emergency Assistance
- Content from original Epic 5.2

#### New Epic 9: Social & Communication
**Combines**:
- Original Epic 4 content
- GitHub Epic 9 placeholder

**GitHub Issues Included**:
- #48, #73: Social Travel Network
- All content from original Epic 4

#### New Epic 10: Offline & Sync Infrastructure
**Combines**:
- Original Epic 1.4 (Offline architecture)
- GitHub Epic 10 placeholder
- Infrastructure offline components

**GitHub Issues Included**:
- #33: Offline mode with sync
- #41, #66: Offline Infrastructure
- #63, #88: Store and Access Data

#### New Epic 11: Analytics & Admin Dashboard
**Combines**:
- Admin Dashboard PRD content
- GitHub Epic 11 placeholder
- Analytics from all epics

**Content Includes**:
- All Admin Dashboard stories
- Analytics from original Epic 3.6
- Performance monitoring

### Phase 2: Cross-Platform Infrastructure

#### Infrastructure Services (Supporting All Epics)
**Not a separate epic, but supporting services**:
- API Gateway
- Database Architecture
- Real-time Services
- Background Jobs
- File Storage & CDN
- Monitoring & Observability
- CI/CD Pipeline
- Deployment Infrastructure

These will be documented as:
- Technical Architecture documents
- Implementation guides per epic
- Cross-cutting concerns documentation

### Phase 3: Web Platform Distribution

#### Web Platform Features Distribution:
- **Marketing Pages** → Epic 11 (Analytics & Admin)
- **Signup Flow** → Epic 1 (Authentication)
- **Trip Collaboration** → Epic 2 (Trip Planning)
- **Payment Checkout** → Epic 4 (Financial)
- **Invite System** → Epic 9 (Social)

## Implementation Plan

### Step 1: Update Existing Epic Files
1. Rename epic-6/7/8 to epic-6/7/8-old
2. Update Epic 1-5 with new structure and GitHub issues
3. Create new Epic 6-11 files

### Step 2: Content Migration
1. Move authentication stories to Epic 1
2. Move collaboration stories to Epic 2
3. Move documentation stories to Epic 3
4. Maintain financial in Epic 4
5. Split Epic 5 into new Epics 5, 6, 8
6. Create new Epic 7 for bookings
7. Move communication to Epic 9
8. Create Epic 10 for offline/sync
9. Move admin dashboard to Epic 11

### Step 3: GitHub Issue Mapping
1. Add issue numbers to each story
2. Include FR-XXX references
3. Mark completed items
4. Add priority and size from GitHub

### Step 4: Documentation Updates
1. Update main PRD index
2. Update DOCUMENTATION_INDEX.md
3. Update epic-list.md
4. Archive old structure

## Validation Checklist

- [ ] All 58 issues from Board 1 mapped
- [ ] All unique issues from Board 2 included
- [ ] All original PRD content preserved
- [ ] Web Platform PRD distributed
- [ ] Admin Dashboard PRD placed in Epic 11
- [ ] Infrastructure documented as cross-cutting
- [ ] No duplicate content
- [ ] Clear traceability to GitHub issues
- [ ] Priority and sizing included