# Trip Sync v2 - Coding Standards

## 1. Overview

This document defines the comprehensive coding standards and conventions for the Trip Sync v2 project, covering both the React Native mobile application and backend services.

**Related Documents:**
- **Backend Standards**: See `docs/architecture/backend-coding-standards.md` for Hono, Prisma, Supabase, and BullMQ patterns
- **Infrastructure Standards**: See `docs/architecture/infrastructure-coding-standards.md` for Docker, CI/CD, and deployment patterns
- **Version Alignment**: All versions reference `docs/architecture/VERSION_ALIGNMENT.md` as the single source of truth

## 2. TypeScript Standards

### 2.1 General TypeScript Rules

- **Strict Mode**: Always enable TypeScript strict mode
- **No Any**: Avoid `any` type; use `unknown` when type is truly unknown
- **Explicit Return Types**: Always define return types for functions
- **Type Imports**: Use `import type` for type-only imports
- **Interface vs Type**: Use `interface` for object shapes, `type` for unions/intersections

```typescript
// ✅ Good
import type { User } from '@/types/user';

interface UserProfile {
  id: string;
  name: string;
  email: string;
}

function getUserById(id: string): Promise<User> {
  return api.get(`/users/${id}`);
}

// ❌ Bad
import { User } from '@/types/user';

type UserProfile = {
  id: string;
  name: string;
  email: string;
}

function getUserById(id) {
  return api.get(`/users/${id}`);
}
```

### 2.2 Naming Conventions

- **Files/Directories**: `kebab-case` (e.g., `user-profile.tsx`, `api-utils.ts`)
- **Components**: `PascalCase` (e.g., `UserProfile`, `TripCard`)
- **Functions/Variables**: `camelCase` (e.g., `getUserData`, `isLoading`)
- **Constants**: `UPPER_SNAKE_CASE` (e.g., `MAX_RETRY_COUNT`, `API_BASE_URL`)
- **Types/Interfaces**: `PascalCase` with descriptive suffixes
  - Props: `ComponentNameProps`
  - State: `ComponentNameState`
  - API Types: `UserResponse`, `TripRequest`

## 3. React Native/Expo Standards

### 3.1 Component Structure

```typescript
// Standard component structure
import React from 'react';
import { View } from 'react-native';
import type { ComponentNameProps } from './types';

// Component definition
export function ComponentName({ prop1, prop2 }: ComponentNameProps) {
  // Hooks first
  const [state, setState] = useState();
  const navigation = useNavigation();
  
  // Derived state
  const derivedValue = useMemo(() => {}, []);
  
  // Effects
  useEffect(() => {}, []);
  
  // Handlers
  const handleAction = useCallback(() => {}, []);
  
  // Early returns
  if (loading) return <Loading />;
  
  // Main render
  return (
    <View>
      {/* Content */}
    </View>
  );
}
```

### 3.2 Component Best Practices

- **Functional Components Only**: No class components
- **Custom Hooks**: Extract complex logic into custom hooks
- **Memoization**: Use `React.memo`, `useMemo`, `useCallback` appropriately
- **Props Destructuring**: Always destructure props in function signature
- **Default Props**: Use default parameters, not `defaultProps`

### 3.3 File Organization

```
src/
├── app/                    # Expo Router screens
│   ├── (app)/             # Authenticated routes
│   └── (auth)/            # Auth routes
├── components/
│   ├── ui/                # Reusable UI components
│   ├── forms/             # Form components
│   └── features/          # Feature-specific components
├── api/
│   ├── common/            # Shared API utilities
│   └── [feature]/         # Feature-specific API
├── lib/                   # Utilities and helpers
├── hooks/                 # Custom React hooks
└── types/                 # TypeScript type definitions
```

## 4. NativeWind/Styling Standards

### 4.1 NativeWind Classes

- **Order**: Layout → Spacing → Sizing → Colors → Typography → Effects
- **Responsive**: Use responsive modifiers consistently (`sm:`, `md:`, `lg:`)
- **Dark Mode**: Always include dark mode variants where applicable

```tsx
// ✅ Good - Organized class order
<View className="flex-1 p-4 bg-white dark:bg-gray-900">
  <Text className="text-lg font-semibold text-gray-900 dark:text-white">
    Title
  </Text>
</View>

// ❌ Bad - Unorganized classes
<View className="dark:bg-gray-900 p-4 bg-white flex-1">
  <Text className="font-semibold dark:text-white text-gray-900 text-lg">
    Title
  </Text>
</View>
```

### 4.2 Component Styling

- **No Inline Styles**: Use NativeWind classes exclusively
- **Semantic Classes**: Create semantic component wrappers for repeated patterns
- **Theme Consistency**: Use design system tokens via Tailwind config

## 5. State Management Standards

### 5.1 Zustand Store Patterns

```typescript
// Store definition with selectors
interface AuthStore {
  token: string | null;
  user: User | null;
  actions: {
    signIn: (credentials: Credentials) => Promise<void>;
    signOut: () => void;
  };
}

export const useAuthStore = create<AuthStore>()(
  persist(
    (set, get) => ({
      token: null,
      user: null,
      actions: {
        signIn: async (credentials) => {
          // Implementation
        },
        signOut: () => {
          set({ token: null, user: null });
        },
      },
    }),
    {
      name: 'auth-storage',
      storage: createMMKVStorage(),
    }
  )
);

// Usage with selectors
const token = useAuthStore((state) => state.token);
const signIn = useAuthStore((state) => state.actions.signIn);
```

### 5.2 TanStack Query Patterns

```typescript
// Query hook using react-query-kit
export const useUser = createQuery({
  queryKey: ['user'],
  fetcher: (userId: string) => api.get(`/users/${userId}`),
});

// Mutation hook
export const useUpdateUser = createMutation({
  mutationFn: (data: UpdateUserData) => api.put('/users', data),
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: ['user'] });
  },
});
```

## 6. API Integration Standards

### 6.1 API Client Configuration

```typescript
// Centralized Axios client
const apiClient = axios.create({
  baseURL: Config.API_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor for auth
apiClient.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});
```

### 6.2 Error Handling

```typescript
// Standardized error handling
class ApiError extends Error {
  constructor(
    message: string,
    public code: string,
    public status?: number,
    public details?: unknown
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// Global error boundary
export function handleApiError(error: unknown): ApiError {
  if (axios.isAxiosError(error)) {
    return new ApiError(
      error.response?.data?.message || 'Network error',
      error.response?.data?.code || 'NETWORK_ERROR',
      error.response?.status,
      error.response?.data
    );
  }
  return new ApiError('Unknown error', 'UNKNOWN_ERROR');
}
```

## 7. Testing Standards

### 7.1 Test Structure

```typescript
// Component test example
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { UserProfile } from '../UserProfile';

describe('UserProfile', () => {
  // Setup
  const mockUser = { id: '1', name: 'Test User' };
  
  beforeEach(() => {
    jest.clearAllMocks();
  });
  
  // Group related tests
  describe('rendering', () => {
    it('should render user name', () => {
      const { getByText } = render(<UserProfile user={mockUser} />);
      expect(getByText('Test User')).toBeTruthy();
    });
  });
  
  describe('interactions', () => {
    it('should handle edit button press', async () => {
      const onEdit = jest.fn();
      const { getByTestId } = render(
        <UserProfile user={mockUser} onEdit={onEdit} />
      );
      
      fireEvent.press(getByTestId('edit-button'));
      await waitFor(() => {
        expect(onEdit).toHaveBeenCalledWith(mockUser.id);
      });
    });
  });
});
```

### 7.2 Testing Requirements

- **Coverage Targets**: 
  - Unit tests: ≥80% coverage
  - Integration tests: Critical paths covered
  - E2E tests: User journeys covered
- **Test Naming**: Descriptive "should" statements
- **Mock Strategy**: Mock external dependencies, not internal modules
- **Test Data**: Use factories for test data generation

## 8. Import Organization

### 8.1 Import Order (enforced by ESLint)

```typescript
// 1. React/React Native imports
import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';

// 2. Third-party libraries
import { useNavigation } from '@react-navigation/native';
import { z } from 'zod';
import axios from 'axios';

// 3. Internal imports with @ alias
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import type { User } from '@/types/user';

// 4. Relative imports
import { LocalComponent } from './local-component';
import { utils } from '../utils';
```

## 9. Git Standards

### 9.1 Branch Naming

- Feature: `feature/trip-sync-improvements`
- Bugfix: `fix/offline-sync-issue`
- Hotfix: `hotfix/critical-auth-bug`
- Release: `release/v1.2.0`

### 9.2 Commit Messages (Conventional Commits)

```bash
# Format: <type>(<scope>): <subject>

feat(trips): add offline trip creation
fix(sync): resolve conflict resolution issue
docs(api): update authentication documentation
style(ui): improve dark mode colors
refactor(auth): simplify token refresh logic
test(trips): add integration tests for sync
chore(deps): update expo to v50
```

### 9.3 Pull Request Standards

- **Title**: Clear, descriptive summary
- **Description**: Include context, changes, testing done
- **Size**: Keep PRs small and focused (< 400 lines changed)
- **Reviews**: Require at least 1 review before merge
- **CI**: All checks must pass

## 10. Performance Standards

### 10.1 React Native Performance

- **List Optimization**: Use `FlashList` for large lists
- **Image Optimization**: Use appropriate image formats and sizes
- **Lazy Loading**: Implement code splitting with React.lazy where applicable
- **Memoization**: Prevent unnecessary re-renders

```typescript
// Optimized list component
import { FlashList } from '@shopify/flash-list';

function TripList({ trips }: { trips: Trip[] }) {
  const renderItem = useCallback(
    ({ item }: { item: Trip }) => <TripCard trip={item} />,
    []
  );
  
  return (
    <FlashList
      data={trips}
      renderItem={renderItem}
      estimatedItemSize={120}
      keyExtractor={(item) => item.id}
    />
  );
}
```

### 10.2 Bundle Size Optimization

- **Tree Shaking**: Ensure proper imports for tree shaking
- **Dynamic Imports**: Load heavy components on demand
- **Asset Optimization**: Compress images, use vector graphics

## 11. Security Standards

### 11.1 Data Security

- **No Hardcoded Secrets**: Use environment variables
- **Secure Storage**: Use MMKV for sensitive data
- **API Keys**: Never commit API keys to repository
- **Input Validation**: Validate all user inputs

```typescript
// Secure token storage
import { MMKV } from 'react-native-mmkv';

const secureStorage = new MMKV({
  id: 'secure-storage',
  encryptionKey: 'encryption-key-from-env',
});

// Input validation with Zod
const TripSchema = z.object({
  title: z.string().min(1).max(100),
  startDate: z.date(),
  endDate: z.date(),
  participants: z.array(z.string().email()),
});
```

### 11.2 Authentication Security

- **Token Refresh**: Implement automatic token refresh
- **Secure Headers**: Include security headers in API requests
- **Session Management**: Proper session timeout handling
- **Biometric Auth**: Implement where available

## 12. Accessibility Standards

### 12.1 React Native Accessibility

```tsx
// Accessible component
<TouchableOpacity
  accessible={true}
  accessibilityLabel="Edit trip"
  accessibilityHint="Opens trip editing screen"
  accessibilityRole="button"
  onPress={handleEdit}
>
  <Text>Edit</Text>
</TouchableOpacity>
```

### 12.2 Requirements

- **Labels**: All interactive elements must have labels
- **Hints**: Provide hints for complex interactions
- **Roles**: Define appropriate accessibility roles
- **Screen Reader**: Test with screen readers
- **Color Contrast**: Maintain WCAG AA compliance

## 13. Documentation Standards

### 13.1 Code Documentation

```typescript
/**
 * Syncs local trips with the remote server
 * @param options - Sync configuration options
 * @param options.force - Force sync even if recently synced
 * @param options.conflictResolution - Strategy for handling conflicts
 * @returns Promise resolving to sync result with statistics
 * @throws {SyncError} When network is unavailable or sync fails
 * @example
 * const result = await syncTrips({ force: true });
 * console.log(`Synced ${result.synced} trips`);
 */
export async function syncTrips(options: SyncOptions): Promise<SyncResult> {
  // Implementation
}
```

### 13.2 README Standards

- **Component README**: Include usage examples
- **API Documentation**: Document all endpoints
- **Setup Guides**: Step-by-step instructions
- **Troubleshooting**: Common issues and solutions

## 14. Code Review Checklist

### Before Submitting PR

- [ ] Code follows TypeScript standards
- [ ] Components follow React Native patterns
- [ ] Styling uses NativeWind classes correctly
- [ ] Tests written and passing (≥80% coverage)
- [ ] No console.logs or debug code
- [ ] Documentation updated if needed
- [ ] Accessibility requirements met
- [ ] Performance considerations addressed
- [ ] Security standards followed
- [ ] Commit messages follow convention

### Reviewer Checklist

- [ ] Logic is correct and efficient
- [ ] Code is readable and maintainable
- [ ] Edge cases handled
- [ ] Error handling appropriate
- [ ] No security vulnerabilities
- [ ] Performance impact acceptable
- [ ] Tests adequate and meaningful
- [ ] Documentation clear and complete

## 15. Environment-Specific Standards

### 15.1 Development

- Enable all development tools (DevTools, Flipper)
- Use verbose logging
- Mock external services when needed
- Use development API endpoints

### 15.2 Staging

- Test with production-like data
- Verify performance metrics
- Conduct security testing
- Use staging API endpoints

### 15.3 Production

- Disable all debug tools
- Minimize logging (errors only)
- Enable crash reporting
- Use production API endpoints
- Implement proper error boundaries

## 16. Continuous Improvement

### 16.1 Regular Reviews

- Quarterly standards review
- Update based on team feedback
- Incorporate new best practices
- Remove outdated patterns

### 16.2 Automation

- ESLint for code style enforcement
- Prettier for formatting
- Husky for git hooks
- GitHub Actions for CI/CD
- Danger JS for PR automation

---

*Last Updated: December 2024*
*Version: 1.0.0*
*Maintained by: Architecture Team*