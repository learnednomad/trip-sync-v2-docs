# Trip Sync v2 - Developer Onboarding Guide

Welcome to the Trip Sync v2 development team! This guide will help you get started quickly and understand our development practices.

## 📋 Table of Contents

1. [Quick Start](#quick-start)
2. [Development Environment Setup](#development-environment-setup)
3. [Project Structure](#project-structure)
4. [Development Workflow](#development-workflow)
5. [Coding Standards](#coding-standards)
6. [Testing](#testing)
7. [Common Tasks](#common-tasks)
8. [Troubleshooting](#troubleshooting)
9. [Resources](#resources)

## 🚀 Quick Start

### Prerequisites

- **Node.js**: v18+ (use `nvm` for version management)
- **pnpm**: v8+ (`npm install -g pnpm`)
- **Git**: v2.30+
- **IDE**: VS Code or WebStorm (with recommended extensions)
- **Xcode**: Latest version (for iOS development)
- **Android Studio**: Latest version (for Android development)

### Initial Setup

```bash
# 1. Clone the repository
git clone [repository-url]
cd tripV2/trip-sync-mobile-v2

# 2. Install dependencies
pnpm install

# 3. Set up environment variables
cp .env.example .env.development
# Edit .env.development with your local configuration

# 4. Install git hooks
pnpm prepare

# 5. Install iOS dependencies (macOS only)
cd ios && pod install && cd ..

# 6. Start the development server
pnpm start

# 7. Run on your preferred platform
pnpm ios     # iOS Simulator
pnpm android # Android Emulator
pnpm web     # Web Browser
```

## 🛠 Development Environment Setup

### VS Code Extensions (Recommended)

Install these extensions for the best development experience:

```json
{
  "recommendations": [
    "dbaeumer.vscode-eslint",
    "esbenp.prettier-vscode",
    "bradlc.vscode-tailwindcss",
    "ms-vsliveshare.vsliveshare",
    "orta.vscode-jest",
    "christian-kohler.path-intellisense",
    "mikestead.dotenv",
    "usernamehw.errorlens",
    "eamodio.gitlens"
  ]
}
```

### VS Code Settings

Add to `.vscode/settings.json`:

```json
{
  "editor.formatOnSave": true,
  "editor.codeActionsOnSave": {
    "source.fixAll.eslint": true,
    "source.organizeImports": false
  },
  "eslint.validate": [
    "javascript",
    "javascriptreact",
    "typescript",
    "typescriptreact"
  ],
  "typescript.tsdk": "node_modules/typescript/lib",
  "tailwindCSS.experimental.classRegex": [
    ["className=\"([^\"]*)", "([^\"]*)]
  ]
}
```

### Environment Variables

We use three environments:

1. **Development** (`.env.development`) - Local development
2. **Staging** (`.env.staging`) - Testing environment
3. **Production** (`.env.production`) - Live environment

Key variables to configure:

```bash
# API Configuration
API_URL=http://localhost:3000
WS_URL=ws://localhost:3000

# Auth0 Configuration
AUTH0_DOMAIN=your-dev-domain.auth0.com
AUTH0_CLIENT_ID=your-client-id
AUTH0_AUDIENCE=your-audience

# Feature Flags
ENABLE_OFFLINE_MODE=true
ENABLE_PUSH_NOTIFICATIONS=false
```

## 📁 Project Structure

```
trip-sync-mobile-v2/
├── src/
│   ├── app/                # Expo Router screens
│   │   ├── (app)/          # Authenticated screens
│   │   ├── (auth)/         # Auth screens
│   │   └── _layout.tsx     # Root layout
│   ├── components/
│   │   ├── ui/             # Reusable UI components
│   │   ├── forms/          # Form components
│   │   └── features/       # Feature-specific components
│   ├── api/
│   │   ├── common/         # API client & utilities
│   │   └── [feature]/      # Feature API hooks
│   ├── lib/
│   │   ├── auth/           # Authentication logic
│   │   ├── sync/           # Offline sync logic
│   │   └── storage/        # MMKV storage utilities
│   ├── hooks/              # Custom React hooks
│   ├── types/              # TypeScript definitions
│   └── translations/       # i18n files
├── assets/                 # Images, fonts, etc.
├── __tests__/             # Test files
└── docs/                  # Documentation
```

### Key Directories Explained

- **`src/app/`**: Screen components using Expo Router file-based routing
- **`src/components/ui/`**: Design system components (Button, Input, Card, etc.)
- **`src/api/`**: All API integration using TanStack Query
- **`src/lib/`**: Core business logic and utilities
- **`src/hooks/`**: Reusable React hooks

## 🔄 Development Workflow

### 1. Creating a New Feature

```bash
# 1. Create feature branch
git checkout -b feature/your-feature-name

# 2. Create feature structure
mkdir -p src/api/your-feature
mkdir -p src/components/features/your-feature

# 3. Implement feature following patterns:
# - API hooks in src/api/your-feature/
# - Components in src/components/features/your-feature/
# - Screens in src/app/(app)/your-feature/

# 4. Write tests alongside implementation
# - Component tests: __tests__/components/
# - API tests: __tests__/api/
# - E2E tests: e2e/

# 5. Run quality checks
pnpm check-all

# 6. Commit with conventional commits
git commit -m "feat(trips): add offline trip creation"
```

### 2. Component Development Pattern

```typescript
// 1. Create type definitions (types.ts)
export interface TripCardProps {
  trip: Trip;
  onPress?: (id: string) => void;
  variant?: 'default' | 'compact';
}

// 2. Create component (TripCard.tsx)
import React from 'react';
import { View, Text, Pressable } from 'react-native';
import type { TripCardProps } from './types';

export function TripCard({ trip, onPress, variant = 'default' }: TripCardProps) {
  // Component implementation
  return (
    <Pressable onPress={() => onPress?.(trip.id)}>
      <View className="p-4 bg-white dark:bg-gray-800 rounded-lg">
        <Text className="text-lg font-semibold">{trip.title}</Text>
      </View>
    </Pressable>
  );
}

// 3. Create test (TripCard.test.tsx)
import { render, fireEvent } from '@testing-library/react-native';
import { TripCard } from '../TripCard';

describe('TripCard', () => {
  it('should render trip title', () => {
    const trip = { id: '1', title: 'Test Trip' };
    const { getByText } = render(<TripCard trip={trip} />);
    expect(getByText('Test Trip')).toBeTruthy();
  });
});

// 4. Export from index (index.ts)
export { TripCard } from './TripCard';
export type { TripCardProps } from './types';
```

### 3. API Integration Pattern

```typescript
// 1. Define types (src/api/trips/types.ts)
export interface Trip {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
}

export interface CreateTripData {
  title: string;
  startDate: string;
  endDate: string;
}

// 2. Create API hooks (src/api/trips/use-trips.ts)
import { createQuery, createMutation } from 'react-query-kit';
import { client } from '@/api/common/client';
import type { Trip, CreateTripData } from './types';

export const useTrips = createQuery({
  queryKey: ['trips'],
  fetcher: () => client.get<Trip[]>('/trips').then(res => res.data),
});

export const useCreateTrip = createMutation({
  mutationFn: (data: CreateTripData) => 
    client.post<Trip>('/trips', data).then(res => res.data),
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: ['trips'] });
  },
});

// 3. Use in component
function TripList() {
  const { data: trips, isLoading } = useTrips();
  const createTrip = useCreateTrip();
  
  if (isLoading) return <Loading />;
  
  return (
    // Component JSX
  );
}
```

### 4. Travel Logistics API Integration

Trip Sync v2 includes comprehensive travel logistics APIs. Here's how to integrate them:

```typescript
// 1. Travel Logistics Types (src/api/travel-logistics/types.ts)
export interface Flight {
  id: string;
  tripId: string;
  airline: string;
  flightNumber: string;
  confirmationNumber?: string;
  departureAirport: string;
  arrivalAirport: string;
  departureTime: string;
  arrivalTime: string;
  status: FlightStatus;
  cost?: number;
  currency?: string;
  boardingPassUrl?: string;
  ticketUrl?: string;
}

export enum FlightStatus {
  SCHEDULED = 'SCHEDULED',
  DELAYED = 'DELAYED', 
  CANCELLED = 'CANCELLED',
  BOARDING = 'BOARDING',
  DEPARTED = 'DEPARTED',
  ARRIVED = 'ARRIVED'
}

// 2. Travel Logistics API Hooks (src/api/travel-logistics/use-flights.ts)
import { createQuery, createMutation } from 'react-query-kit';
import { client } from '@/api/common/client';
import type { Flight, CreateFlightRequest } from './types';

export const useFlights = createQuery({
  queryKey: ['flights'],
  fetcher: ({ queryKey }) => {
    const [, { tripId }] = queryKey;
    return client.get<Flight[]>(`/flights?tripId=${tripId}`).then(res => res.data);
  },
});

export const useCreateFlight = createMutation({
  mutationFn: (data: CreateFlightRequest) => 
    client.post<Flight>('/flights', data).then(res => res.data),
  onSuccess: (data) => {
    queryClient.invalidateQueries({ queryKey: ['flights'] });
    queryClient.invalidateQueries({ queryKey: ['trips', data.tripId] });
  },
});

export const useUpdateFlightStatus = createMutation({
  mutationFn: ({ id, status }: { id: string; status: FlightStatus }) =>
    client.put<Flight>(`/flights/${id}`, { status }).then(res => res.data),
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: ['flights'] });
  },
});

// 3. Real-time Integration (src/hooks/use-trip-realtime.ts)
export function useTripRealtime(tripId: string) {
  const queryClient = useQueryClient();
  
  useEffect(() => {
    if (!tripId) return;

    const unsubscribe = realtimeService.subscribeTripUpdates(tripId, {
      onFlightCreated: (flight) => {
        queryClient.setQueryData(
          ['flights', { tripId }],
          (old: Flight[] = []) => [...old, flight]
        );
        
        showToast({
          type: 'success',
          title: 'Flight Added',
          message: `${flight.airline} ${flight.flightNumber} added`
        });
      },
      
      onFlightStatusChanged: ({ flightId, status }) => {
        queryClient.setQueryData(
          ['flights', { tripId }],
          (old: Flight[] = []) =>
            old.map(f => f.id === flightId ? { ...f, status } : f)
        );
        
        if (status === 'DELAYED') {
          showToast({
            type: 'warning',
            title: 'Flight Delayed',
            message: 'Check flight details for updates'
          });
        }
      }
    });

    return unsubscribe;
  }, [tripId, queryClient]);
}

// 4. Use in Travel Logistics Screen
function FlightsScreen() {
  const { id: tripId } = useLocalSearchParams<{ id: string }>();
  const { data: flights, isLoading } = useFlights({ tripId });
  const createFlight = useCreateFlight();
  
  // Enable real-time updates
  useTripRealtime(tripId);
  
  if (isLoading) return <FlightsSkeleton />;
  
  return (
    <View className="flex-1 p-4">
      <Text className="text-2xl font-semibold mb-4">Flights</Text>
      {flights?.map(flight => (
        <FlightCard key={flight.id} flight={flight} />
      ))}
    </View>
  );
}
```

## 📏 Coding Standards

### Quick Reference

1. **TypeScript**: Strict mode, no `any`, explicit return types
2. **Components**: Functional only, use hooks, proper memoization
3. **Styling**: NativeWind classes, dark mode support
4. **Imports**: Organized by category (React → Libraries → Internal → Relative)
5. **Testing**: ≥80% coverage, descriptive test names
6. **Git**: Conventional commits, small PRs (<400 lines)

### File Naming

- **Files/Folders**: `kebab-case` (e.g., `trip-card.tsx`, `use-auth.ts`)
- **Components**: `PascalCase` exports (e.g., `export function TripCard`)
- **Hooks**: `use-` prefix (e.g., `useAuth`, `useTrips`)

### Common Patterns

```typescript
// ✅ Good: Organized, typed, clean
import React, { useState, useCallback } from 'react';
import { View, Text } from 'react-native';

import { useAuth } from '@/hooks/use-auth';
import type { User } from '@/types/user';

interface Props {
  user: User;
  onUpdate: (user: User) => Promise<void>;
}

export function UserProfile({ user, onUpdate }: Props) {
  const [isEditing, setIsEditing] = useState(false);
  
  const handleSave = useCallback(async (data: User) => {
    await onUpdate(data);
    setIsEditing(false);
  }, [onUpdate]);
  
  return (
    <View className="flex-1 p-4">
      {/* Component content */}
    </View>
  );
}

// ❌ Bad: Unorganized, untyped, complex
import { useAuth } from '@/hooks/use-auth';
import React from 'react';
import { View } from 'react-native';

export function UserProfile({ user, onUpdate }) {
  const [isEditing, setIsEditing] = React.useState(false);
  
  return (
    <View style={{ flex: 1, padding: 16 }}>
      {/* Component content */}
    </View>
  );
}
```

## 🧪 Testing

### Running Tests

```bash
# Run all tests
pnpm test

# Run tests in watch mode
pnpm test:watch

# Run tests with coverage
pnpm test:ci

# Run specific test file
pnpm test TripCard.test.tsx

# Run E2E tests
pnpm e2e-test
```

### Writing Tests

Follow the AAA pattern (Arrange, Act, Assert):

```typescript
describe('TripSync', () => {
  // Arrange: Setup
  const mockTrip = { id: '1', title: 'Test Trip' };
  
  beforeEach(() => {
    jest.clearAllMocks();
  });
  
  it('should sync trip to server', async () => {
    // Arrange
    const onSync = jest.fn();
    
    // Act
    const { getByTestId } = render(
      <TripSync trip={mockTrip} onSync={onSync} />
    );
    fireEvent.press(getByTestId('sync-button'));
    
    // Assert
    await waitFor(() => {
      expect(onSync).toHaveBeenCalledWith(mockTrip.id);
    });
  });
});
```

### Testing Travel Logistics

Examples for testing travel logistics features:

```typescript
// API Hook Tests
describe('useFlights', () => {
  beforeEach(() => {
    queryClient.clear();
  });

  it('should fetch flights for a trip', async () => {
    const mockFlights = [
      {
        id: '1',
        tripId: 'trip-123',
        airline: 'American Airlines',
        flightNumber: 'AA123',
        departureAirport: 'JFK',
        arrivalAirport: 'LAX',
        status: 'SCHEDULED'
      }
    ];

    mockApiClient.get.mockResolvedValue({ data: mockFlights });

    const { result } = renderHook(
      () => useFlights({ tripId: 'trip-123' }),
      { wrapper: createQueryWrapper() }
    );

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data).toEqual(mockFlights);
    expect(mockApiClient.get).toHaveBeenCalledWith('/flights?tripId=trip-123');
  });
});

// Component Tests  
describe('FlightCard', () => {
  const mockFlight = {
    id: '1',
    tripId: 'trip-123',
    airline: 'American Airlines',
    flightNumber: 'AA123',
    departureAirport: 'JFK',
    arrivalAirport: 'LAX',
    departureTime: '2025-02-15T08:00:00Z',
    arrivalTime: '2025-02-15T17:30:00Z',
    status: 'SCHEDULED' as FlightStatus
  };

  it('should display flight information', () => {
    const { getByText } = render(<FlightCard flight={mockFlight} />);
    
    expect(getByText('American Airlines')).toBeTruthy();
    expect(getByText('AA123')).toBeTruthy();
    expect(getByText('JFK')).toBeTruthy();
    expect(getByText('LAX')).toBeTruthy();
    expect(getByText('SCHEDULED')).toBeTruthy();
  });

  it('should handle flight status changes', () => {
    const { getByText, rerender } = render(<FlightCard flight={mockFlight} />);
    
    expect(getByText('SCHEDULED')).toBeTruthy();
    
    // Update flight status
    const updatedFlight = { ...mockFlight, status: 'DELAYED' as FlightStatus };
    rerender(<FlightCard flight={updatedFlight} />);
    
    expect(getByText('DELAYED')).toBeTruthy();
  });
});

// Real-time Tests
describe('useTripRealtime', () => {
  const mockTripId = 'trip-123';
  
  it('should update flights when real-time event received', async () => {
    const mockRealtimeService = {
      subscribeTripUpdates: jest.fn((tripId, handlers) => {
        // Simulate flight created event
        setTimeout(() => {
          handlers.onFlightCreated({
            id: '2',
            airline: 'Delta',
            flightNumber: 'DL456'
          });
        }, 100);
        
        return jest.fn(); // unsubscribe function
      })
    };

    jest.spyOn(require('@/lib/realtime'), 'realtimeService', 'get')
      .mockReturnValue(mockRealtimeService);

    renderHook(() => useTripRealtime(mockTripId), {
      wrapper: createQueryWrapper()
    });

    expect(mockRealtimeService.subscribeTripUpdates).toHaveBeenCalledWith(
      mockTripId,
      expect.objectContaining({
        onFlightCreated: expect.any(Function),
        onFlightStatusChanged: expect.any(Function)
      })
    );
  });
});

// E2E Test Examples
describe('Travel Logistics E2E', () => {
  it('should create and display a flight', async () => {
    // Navigate to trip
    await element(by.text('Sample Trip')).tap();
    
    // Go to flights screen
    await element(by.text('Flights')).tap();
    
    // Add new flight
    await element(by.text('Add Flight')).tap();
    
    // Fill flight form
    await element(by.id('airline-input')).typeText('American Airlines');
    await element(by.id('flight-number-input')).typeText('AA123');
    await element(by.id('departure-airport-input')).typeText('JFK');
    await element(by.id('arrival-airport-input')).typeText('LAX');
    
    // Submit form
    await element(by.text('Add Flight')).tap();
    
    // Verify flight appears in list
    await expect(element(by.text('AA123'))).toBeVisible();
    await expect(element(by.text('American Airlines'))).toBeVisible();
  });
});
```

## 📝 Common Tasks

### Adding a New Screen

```bash
# 1. Create screen file
touch src/app/(app)/trips/create.tsx

# 2. Implement screen component
# Follow the pattern in existing screens

# 3. Update navigation types if needed
# src/types/navigation.ts
```

### Adding a New API Endpoint

```bash
# 1. Create API directory
mkdir src/api/new-feature

# 2. Create type definitions
touch src/api/new-feature/types.ts

# 3. Create API hooks
touch src/api/new-feature/use-new-feature.ts

# 4. Export from index
touch src/api/new-feature/index.ts
```

### Working with Travel Logistics APIs

Trip Sync v2 includes 15 travel logistics endpoints for flights, transportation, and accommodations:

```bash
# Available API endpoints:
# Flights
GET    /api/v2/flights?tripId={uuid}&status={status}
POST   /api/v2/flights
GET    /api/v2/flights/{id}
PUT    /api/v2/flights/{id}
DELETE /api/v2/flights/{id}

# Transportation
GET    /api/v2/transportation?tripId={uuid}&type={type}
POST   /api/v2/transportation
GET    /api/v2/transportation/{id}
PUT    /api/v2/transportation/{id}
DELETE /api/v2/transportation/{id}

# Accommodations
GET    /api/v2/accommodations?tripId={uuid}&type={type}
POST   /api/v2/accommodations
GET    /api/v2/accommodations/{id}
PUT    /api/v2/accommodations/{id}
DELETE /api/v2/accommodations/{id}
```

#### Testing Travel Logistics APIs

```bash
# Test flight creation
curl -X POST http://localhost:3000/api/v2/flights \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -d '{
    "tripId": "uuid",
    "airline": "American Airlines", 
    "flightNumber": "AA123",
    "departureAirport": "JFK",
    "arrivalAirport": "LAX",
    "departureTime": "2025-02-15T08:00:00Z",
    "arrivalTime": "2025-02-15T17:30:00Z",
    "cost": 456.78,
    "currency": "USD"
  }'

# Test real-time flight status updates
# WebSocket connection to ws://localhost:3000
# Subscribe to trip:{tripId} channel
# Listen for flight:status_changed events
```

### Updating Dependencies

```bash
# Update all dependencies
pnpm update

# Update specific dependency
pnpm update package-name

# Check for outdated packages
pnpm outdated

# Update Expo SDK
pnpm expo-doctor
```

### Building for Different Environments

```bash
# Development build
pnpm build:development:ios
pnpm build:development:android

# Staging build
pnpm build:staging:ios
pnpm build:staging:android

# Production build
pnpm build:production:ios
pnpm build:production:android
```

## 🐛 Troubleshooting

### Common Issues

#### Metro Bundler Issues
```bash
# Clear Metro cache
pnpm start --clear

# Reset everything
watchman watch-del-all
rm -rf node_modules
rm -rf .expo
pnpm install
```

#### iOS Build Issues
```bash
# Clean build folder
cd ios && xcodebuild clean && cd ..

# Reset pods
cd ios && pod deintegrate && pod install && cd ..
```

#### Android Build Issues
```bash
# Clean build
cd android && ./gradlew clean && cd ..

# Reset Android build
cd android && ./gradlew --stop && cd ..
```

#### TypeScript Issues
```bash
# Check for type errors
pnpm type-check

# Generate fresh tsconfig
pnpm tsc --init
```

### Debug Tools

1. **React DevTools**: Install Flipper for debugging
2. **Network Inspector**: Use React Native Debugger
3. **Performance**: Use React DevTools Profiler
4. **Logs**: `pnpm log:ios` or `pnpm log:android`

## 📚 Resources

### Internal Documentation

- [Architecture Overview](./architecture.md)
- [API Specifications](./architecture/16-api-specifications-detailed.md)
- [Database Schemas](./architecture/17-database-schemas.md)
- [Backend Services Architecture](./architecture/12-backend-services-architecture.md)
- [Travel Logistics API Documentation](./API_DOCUMENTATION_UPDATE_TRAVEL_LOGISTICS.md)
- [Phase 2 Frontend Integration Strategy](./PHASE_2_FRONTEND_INTEGRATION_STRATEGY.md)
- [Coding Standards](./architecture/coding-standards.md)
- [Testing Strategy](./architecture/06-testing-strategy.md)

### External Resources

- [Expo Documentation](https://docs.expo.dev)
- [React Native Docs](https://reactnative.dev)
- [NativeWind Docs](https://www.nativewind.dev)
- [TanStack Query](https://tanstack.com/query)
- [Zustand Documentation](https://docs.pmnd.rs/zustand)

### Team Resources

- **Slack Channel**: #trip-sync-dev
- **Project Board**: [Link to project board]
- **Design System**: [Link to Figma]
- **API Playground**: [Link to GraphQL/REST playground]

## 🎯 Development Checklist

Before submitting a PR, ensure:

- [ ] Code follows TypeScript standards
- [ ] Components use NativeWind classes
- [ ] Tests written and passing (≥80% coverage)
- [ ] No console.logs in code
- [ ] Documentation updated if needed
- [ ] Accessibility requirements met
- [ ] Commit messages follow convention
- [ ] PR description is complete
- [ ] Requested reviews from team

### Travel Logistics Specific Checklist

When working on travel logistics features:

- [ ] API integration uses TanStack Query patterns
- [ ] Real-time updates properly implemented with useTripRealtime
- [ ] Form validation includes travel-specific rules (IATA codes, date validation)
- [ ] Status change notifications implemented
- [ ] Error handling for travel API failures
- [ ] Offline storage for critical travel data
- [ ] Permission checks for trip access
- [ ] Toast notifications for travel updates
- [ ] E2E tests cover critical travel workflows

## 💡 Tips for Success

1. **Ask Questions**: Don't hesitate to ask in Slack
2. **Review PRs**: Learn from others' code
3. **Write Tests First**: TDD helps clarify requirements
4. **Small PRs**: Easier to review and merge
5. **Document Why**: Code comments should explain why, not what
6. **Performance Matters**: Always consider mobile constraints
7. **Security First**: Never commit secrets or keys
8. **User Experience**: Think about the end user

## 🤝 Getting Help

- **Technical Issues**: Post in #trip-sync-dev
- **Architecture Questions**: Contact the architecture team
- **Urgent Issues**: Tag @oncall in Slack
- **Code Reviews**: Request from team members familiar with the area

---

## ✈️ Travel Logistics Quick Start

For developers working specifically on travel logistics features:

1. **Review API Documentation**: Start with [API Specifications](./architecture/16-api-specifications-detailed.md) for all 15 travel endpoints
2. **Study Integration Examples**: Check [Phase 2 Integration Strategy](./PHASE_2_FRONTEND_INTEGRATION_STRATEGY.md) for complete implementation patterns
3. **Test Real-time Features**: Use WebSocket client to test flight status updates and notifications
4. **Follow TanStack Query Patterns**: All travel APIs use consistent query hooks and caching strategies
5. **Implement Error Handling**: Travel APIs require robust error handling for booking failures and status changes

**Priority Development Areas:**
- ✅ Phase 1: APIs Complete (15 endpoints live)
- 🔄 Phase 2: Frontend Integration (in progress)
- 🔜 Phase 3: Advanced Features (external integrations, AI recommendations)

---

Welcome to the team! We're excited to have you contribute to Trip Sync v2. 🎉

*Last Updated: January 2025*