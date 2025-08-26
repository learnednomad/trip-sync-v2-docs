# Trip Sync v2 - Coding Standards (Enhanced Version)

## 1. Overview

This document defines comprehensive coding standards and conventions for the Trip Sync v2 project, incorporating industry best practices from 2024 research and robust JSDoc documentation standards.

## 2. TypeScript Standards

### 2.1 General TypeScript Rules

- **Strict Mode**: Always enable TypeScript strict mode with all checks
- **No Any**: Avoid `any` type; use `unknown` when type is truly unknown
- **Explicit Return Types**: Always define return types for functions
- **Type Imports**: Use `import type` for type-only imports
- **Interface vs Type**: Use `interface` for object shapes, `type` for unions/intersections
- **Enums**: Use literal types or const assertions over enums when possible
- **Strict Null Checks**: Enable and handle null/undefined explicitly

```typescript
// ✅ Good - Following all TypeScript best practices
import type { User } from '@/types/user';

// Use interface for object shapes
interface UserProfile {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
}

// Use literal types instead of enums
type UserStatus = 'active' | 'inactive' | 'pending';

// Explicit return types with proper null handling
function getUserById(id: string): Promise<User | null> {
  return api.get(`/users/${id}`).catch(() => null);
}

// Use const assertions for constants
const API_ENDPOINTS = {
  users: '/api/users',
  trips: '/api/trips',
} as const;

// ❌ Bad - Missing best practices
import { User } from '@/types/user'; // Should use type import

enum UserStatus { // Prefer literal types
  Active,
  Inactive
}

function getUserById(id) { // Missing types
  return api.get(`/users/${id}`);
}
```

### 2.2 Advanced TypeScript Patterns

```typescript
// Utility types for better type safety
type DeepReadonly<T> = {
  readonly [P in keyof T]: T[P] extends object ? DeepReadonly<T[P]> : T[P];
};

// Branded types for domain modeling
type UserId = string & { __brand: 'UserId' };
type TripId = string & { __brand: 'TripId' };

// Template literal types for API routes
type ApiRoute = `/api/${string}`;

// Conditional types for flexible interfaces
type AsyncReturnType<T extends (...args: any[]) => Promise<any>> = 
  T extends (...args: any[]) => Promise<infer R> ? R : never;
```

## 3. JSDoc Documentation Standards

### 3.1 Comprehensive JSDoc Requirements

Every exported function, class, interface, and complex type MUST have JSDoc documentation.

```typescript
/**
 * @fileoverview Trip synchronization service for offline-first architecture
 * @module services/sync
 * @since 1.0.0
 */

/**
 * Represents a trip in the system
 * @typedef {Object} Trip
 * @property {string} id - Unique identifier for the trip
 * @property {string} title - Trip title (max 100 characters)
 * @property {string} description - Detailed trip description
 * @property {Date} startDate - Trip start date
 * @property {Date} endDate - Trip end date
 * @property {string[]} participantIds - Array of user IDs participating in the trip
 * @property {TripStatus} status - Current status of the trip
 * @property {Object} metadata - Additional trip metadata
 * @property {number} metadata.version - Version number for conflict resolution
 * @property {Date} metadata.lastSynced - Last synchronization timestamp
 */

/**
 * Synchronizes local trips with the remote server using an optimistic update strategy.
 * Implements conflict resolution based on last-write-wins with version vectors.
 * 
 * @async
 * @function syncTrips
 * @param {SyncOptions} options - Configuration options for synchronization
 * @param {boolean} [options.force=false] - Force sync even if recently synced (within 5 minutes)
 * @param {ConflictStrategy} [options.conflictResolution='last-write-wins'] - Strategy for handling conflicts
 * @param {number} [options.batchSize=50] - Number of trips to sync in each batch
 * @param {AbortSignal} [options.signal] - AbortSignal for cancellation
 * 
 * @returns {Promise<SyncResult>} Synchronization result with detailed statistics
 * @returns {number} returns.synced - Number of successfully synced trips
 * @returns {number} returns.failed - Number of failed sync attempts
 * @returns {number} returns.conflicts - Number of conflicts resolved
 * @returns {SyncError[]} returns.errors - Array of errors encountered during sync
 * 
 * @throws {NetworkError} When network is unavailable or request times out
 * @throws {AuthenticationError} When user token is invalid or expired
 * @throws {SyncError} When synchronization fails due to server errors
 * 
 * @fires SyncService#syncStarted - Fired when synchronization begins
 * @fires SyncService#syncCompleted - Fired when synchronization completes successfully
 * @fires SyncService#syncFailed - Fired when synchronization fails
 * 
 * @example <caption>Basic usage with default options</caption>
 * const result = await syncTrips({});
 * console.log(`Synced ${result.synced} trips`);
 * 
 * @example <caption>Force sync with custom conflict resolution</caption>
 * const result = await syncTrips({
 *   force: true,
 *   conflictResolution: 'server-wins',
 *   batchSize: 100
 * });
 * 
 * @example <caption>Sync with cancellation support</caption>
 * const controller = new AbortController();
 * const result = await syncTrips({
 *   signal: controller.signal
 * });
 * // Cancel if needed
 * controller.abort();
 * 
 * @see {@link https://docs.tripsync.app/api/sync} - API documentation
 * @see {@link ConflictStrategy} - Available conflict resolution strategies
 * @since 1.0.0
 * @author Trip Sync Team
 */
export async function syncTrips(options: SyncOptions): Promise<SyncResult> {
  // Implementation
}
```

### 3.2 Component Documentation

```typescript
/**
 * Trip card component displaying trip summary information.
 * Supports both compact and expanded views with gesture handling.
 * 
 * @component
 * @param {TripCardProps} props - Component properties
 * @param {Trip} props.trip - Trip data to display
 * @param {Function} [props.onPress] - Callback fired when card is pressed
 * @param {Function} [props.onLongPress] - Callback fired on long press
 * @param {'default'|'compact'|'expanded'} [props.variant='default'] - Display variant
 * @param {boolean} [props.showParticipants=true] - Whether to show participant avatars
 * @param {boolean} [props.enableSwipe=false] - Enable swipe gestures for actions
 * 
 * @returns {React.ReactElement} Rendered trip card component
 * 
 * @example <caption>Basic usage</caption>
 * <TripCard 
 *   trip={tripData} 
 *   onPress={(trip) => navigation.navigate('TripDetails', { trip })}
 * />
 * 
 * @example <caption>Compact variant with swipe actions</caption>
 * <TripCard 
 *   trip={tripData}
 *   variant="compact"
 *   enableSwipe={true}
 *   onSwipeLeft={() => deleteTrip(tripData.id)}
 * />
 * 
 * @since 1.0.0
 */
export function TripCard({ 
  trip, 
  onPress, 
  variant = 'default',
  showParticipants = true,
  enableSwipe = false 
}: TripCardProps): React.ReactElement {
  // Component implementation
}
```

### 3.3 Hook Documentation

```typescript
/**
 * Custom hook for managing trip synchronization state and operations.
 * Provides real-time sync status, conflict resolution, and offline queue management.
 * 
 * @hook
 * @param {UseSyncOptions} options - Hook configuration options
 * @param {boolean} [options.autoSync=true] - Enable automatic synchronization
 * @param {number} [options.syncInterval=300000] - Sync interval in milliseconds (default: 5 minutes)
 * @param {Function} [options.onSyncComplete] - Callback fired after successful sync
 * @param {Function} [options.onSyncError] - Callback fired on sync error
 * 
 * @returns {SyncState} Synchronization state and methods
 * @returns {boolean} returns.isSyncing - Whether sync is currently in progress
 * @returns {Date|null} returns.lastSyncTime - Timestamp of last successful sync
 * @returns {number} returns.pendingChanges - Number of unsynced local changes
 * @returns {Function} returns.syncNow - Trigger immediate synchronization
 * @returns {Function} returns.pauseSync - Pause automatic synchronization
 * @returns {Function} returns.resumeSync - Resume automatic synchronization
 * @returns {SyncError[]} returns.errors - Array of sync errors
 * 
 * @example
 * function TripList() {
 *   const { isSyncing, pendingChanges, syncNow } = useSync({
 *     autoSync: true,
 *     onSyncComplete: () => showToast('Sync completed!')
 *   });
 * 
 *   return (
 *     <View>
 *       {isSyncing && <ActivityIndicator />}
 *       {pendingChanges > 0 && (
 *         <Text>{pendingChanges} changes pending</Text>
 *       )}
 *       <Button onPress={syncNow} title="Sync Now" />
 *     </View>
 *   );
 * }
 * 
 * @since 1.0.0
 */
export function useSync(options?: UseSyncOptions): SyncState {
  // Hook implementation
}
```

### 3.4 Class Documentation

```typescript
/**
 * Service class for managing offline data synchronization.
 * Implements a queue-based approach with exponential backoff for retries.
 * 
 * @class SyncService
 * @implements {ISyncService}
 * @extends {EventEmitter}
 * 
 * @example
 * const syncService = new SyncService({
 *   maxRetries: 3,
 *   retryDelay: 1000
 * });
 * 
 * syncService.on('syncComplete', (result) => {
 *   console.log('Sync completed:', result);
 * });
 * 
 * @since 1.0.0
 */
export class SyncService extends EventEmitter implements ISyncService {
  /**
   * Maximum number of retry attempts for failed sync operations
   * @private
   * @type {number}
   * @default 3
   */
  private maxRetries: number = 3;

  /**
   * Queue of pending sync operations
   * @private
   * @type {SyncOperation[]}
   */
  private queue: SyncOperation[] = [];

  /**
   * Creates an instance of SyncService
   * @constructor
   * @param {SyncServiceConfig} config - Service configuration
   * @param {number} [config.maxRetries=3] - Maximum retry attempts
   * @param {number} [config.retryDelay=1000] - Initial retry delay in ms
   * @param {Storage} [config.storage] - Storage adapter for persistence
   */
  constructor(config: SyncServiceConfig) {
    super();
    // Constructor implementation
  }

  /**
   * Adds an operation to the sync queue
   * @public
   * @method
   * @param {SyncOperation} operation - Operation to queue
   * @returns {Promise<void>} Resolves when operation is queued
   * @fires SyncService#operationQueued
   */
  public async queueOperation(operation: SyncOperation): Promise<void> {
    // Method implementation
  }
}
```

## 4. React Native Best Practices (2024 Standards)

### 4.1 Modern Component Structure

```typescript
/**
 * @fileoverview User profile screen component
 */

import React, { useState, useCallback, useMemo, useEffect } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { useAuth } from '@/hooks/use-auth';
import { useUser } from '@/api/users/use-user';
import type { RootStackParamList } from '@/navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Profile'>;

/**
 * User profile screen displaying user information and settings
 * @component
 */
export function ProfileScreen({ route, navigation }: Props): React.ReactElement {
  // 1. Hooks (grouped by type)
  const { userId } = route.params;
  const { signOut } = useAuth();
  const { data: user, isLoading, error } = useUser(userId);
  
  // 2. Local state
  const [isEditing, setIsEditing] = useState(false);
  
  // 3. Computed values (memoized)
  const displayName = useMemo(() => 
    user ? `${user.firstName} ${user.lastName}` : 'Loading...',
    [user]
  );
  
  // 4. Callbacks (memoized)
  const handleEdit = useCallback(() => {
    setIsEditing(true);
  }, []);
  
  const handleSignOut = useCallback(async () => {
    await signOut();
    navigation.reset({
      index: 0,
      routes: [{ name: 'Login' }],
    });
  }, [signOut, navigation]);
  
  // 5. Effects
  useEffect(() => {
    navigation.setOptions({
      title: displayName,
    });
  }, [displayName, navigation]);
  
  // 6. Early returns for edge cases
  if (isLoading) return <LoadingView />;
  if (error) return <ErrorView error={error} onRetry={() => {}} />;
  if (!user) return <EmptyView />;
  
  // 7. Main render
  return (
    <View className="flex-1 bg-white dark:bg-gray-900">
      <ProfileHeader user={user} />
      <ProfileContent user={user} isEditing={isEditing} />
      <ProfileActions 
        onEdit={handleEdit}
        onSignOut={handleSignOut}
      />
    </View>
  );
}
```

### 4.2 Performance Optimization Patterns

```typescript
/**
 * Optimized list component with virtualization and memoization
 */
import { FlashList } from '@shopify/flash-list';
import { memo, useCallback } from 'react';

// Memoized list item component
const TripItem = memo<{ trip: Trip; onPress: (id: string) => void }>(
  ({ trip, onPress }) => (
    <Pressable onPress={() => onPress(trip.id)}>
      <View className="p-4">
        <Text>{trip.title}</Text>
      </View>
    </Pressable>
  ),
  (prevProps, nextProps) => 
    prevProps.trip.id === nextProps.trip.id &&
    prevProps.trip.version === nextProps.trip.version
);

/**
 * Performant trip list with virtualization
 */
export function TripList({ trips }: { trips: Trip[] }): React.ReactElement {
  const navigation = useNavigation();
  
  // Stable reference for renderItem
  const renderItem = useCallback(
    ({ item }: { item: Trip }) => (
      <TripItem 
        trip={item} 
        onPress={(id) => navigation.navigate('TripDetails', { tripId: id })}
      />
    ),
    [navigation]
  );
  
  // Stable keyExtractor
  const keyExtractor = useCallback((item: Trip) => item.id, []);
  
  return (
    <FlashList
      data={trips}
      renderItem={renderItem}
      keyExtractor={keyExtractor}
      estimatedItemSize={80}
      drawDistance={200}
      removeClippedSubviews
      maxToRenderPerBatch={10}
      windowSize={10}
    />
  );
}
```

## 5. State Management Best Practices

### 5.1 Zustand with TypeScript

```typescript
/**
 * Authentication store with proper TypeScript typing and actions separation
 */
import { create } from 'zustand';
import { devtools, persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';

/**
 * @typedef {Object} AuthState
 * @property {User|null} user - Current authenticated user
 * @property {string|null} token - Authentication token
 * @property {boolean} isLoading - Loading state
 */
interface AuthState {
  user: User | null;
  token: string | null;
  isLoading: boolean;
}

/**
 * @typedef {Object} AuthActions
 * @property {Function} signIn - Sign in user
 * @property {Function} signOut - Sign out user
 * @property {Function} updateUser - Update user data
 */
interface AuthActions {
  signIn: (credentials: Credentials) => Promise<void>;
  signOut: () => void;
  updateUser: (updates: Partial<User>) => void;
}

type AuthStore = AuthState & AuthActions;

/**
 * Authentication store for managing user session
 */
export const useAuthStore = create<AuthStore>()(
  devtools(
    persist(
      immer((set, get) => ({
        // State
        user: null,
        token: null,
        isLoading: false,
        
        // Actions
        signIn: async (credentials) => {
          set((state) => {
            state.isLoading = true;
          });
          
          try {
            const { user, token } = await api.signIn(credentials);
            set((state) => {
              state.user = user;
              state.token = token;
              state.isLoading = false;
            });
          } catch (error) {
            set((state) => {
              state.isLoading = false;
            });
            throw error;
          }
        },
        
        signOut: () => {
          set((state) => {
            state.user = null;
            state.token = null;
          });
        },
        
        updateUser: (updates) => {
          set((state) => {
            if (state.user) {
              Object.assign(state.user, updates);
            }
          });
        },
      })),
      {
        name: 'auth-storage',
        partialize: (state) => ({ 
          user: state.user, 
          token: state.token 
        }),
      }
    ),
    {
      name: 'AuthStore',
    }
  )
);

// Selectors for optimized re-renders
export const selectUser = (state: AuthStore) => state.user;
export const selectToken = (state: AuthStore) => state.token;
export const selectIsAuthenticated = (state: AuthStore) => !!state.token;
```

### 5.2 TanStack Query Patterns

```typescript
/**
 * Advanced query patterns with TanStack Query
 */
import { createQuery, createMutation } from 'react-query-kit';
import { useQueryClient } from '@tanstack/react-query';

/**
 * Query for fetching user data with automatic refetching
 */
export const useUser = createQuery({
  queryKey: (userId: string) => ['users', userId],
  fetcher: async (userId: string): Promise<User> => {
    const response = await api.get(`/users/${userId}`);
    return response.data;
  },
  staleTime: 5 * 60 * 1000, // 5 minutes
  cacheTime: 10 * 60 * 1000, // 10 minutes
  refetchOnWindowFocus: true,
  refetchOnReconnect: true,
});

/**
 * Optimistic update mutation for user updates
 */
export const useUpdateUser = createMutation({
  mutationFn: async (data: UpdateUserData): Promise<User> => {
    const response = await api.put(`/users/${data.id}`, data);
    return response.data;
  },
  onMutate: async (data) => {
    const queryClient = useQueryClient();
    
    // Cancel in-flight queries
    await queryClient.cancelQueries(['users', data.id]);
    
    // Snapshot previous value
    const previousUser = queryClient.getQueryData<User>(['users', data.id]);
    
    // Optimistically update
    queryClient.setQueryData(['users', data.id], (old?: User) => {
      if (!old) return old;
      return { ...old, ...data };
    });
    
    return { previousUser };
  },
  onError: (err, data, context) => {
    const queryClient = useQueryClient();
    // Rollback on error
    if (context?.previousUser) {
      queryClient.setQueryData(['users', data.id], context.previousUser);
    }
  },
  onSettled: (data, error, variables) => {
    const queryClient = useQueryClient();
    // Always refetch after error or success
    queryClient.invalidateQueries(['users', variables.id]);
  },
});

/**
 * Infinite query for paginated data
 */
export const useTrips = createInfiniteQuery({
  queryKey: () => ['trips'],
  fetcher: async ({ pageParam = 0 }): Promise<TripsPage> => {
    const response = await api.get('/trips', {
      params: { offset: pageParam, limit: 20 }
    });
    return response.data;
  },
  getNextPageParam: (lastPage) => lastPage.nextOffset,
  getPreviousPageParam: (firstPage) => firstPage.previousOffset,
});
```

## 6. Testing Standards (Enhanced)

### 6.1 Component Testing with React Native Testing Library

```typescript
/**
 * @fileoverview Comprehensive component tests
 */
import { render, fireEvent, waitFor, within } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { TripCard } from '@/components/trips/TripCard';
import { mockTrip } from '@/test/fixtures/trips';

// Test utilities setup
const createTestQueryClient = () => new QueryClient({
  defaultOptions: {
    queries: { retry: false },
    mutations: { retry: false },
  },
});

const renderWithProviders = (component: React.ReactElement) => {
  const queryClient = createTestQueryClient();
  
  return render(
    <QueryClientProvider client={queryClient}>
      <NavigationContainer>
        {component}
      </NavigationContainer>
    </QueryClientProvider>
  );
};

describe('TripCard', () => {
  // Setup and teardown
  beforeEach(() => {
    jest.clearAllMocks();
  });
  
  afterEach(() => {
    jest.restoreAllMocks();
  });
  
  describe('Rendering', () => {
    it('should render trip information correctly', () => {
      const { getByText, getByTestId } = renderWithProviders(
        <TripCard trip={mockTrip} />
      );
      
      expect(getByText(mockTrip.title)).toBeTruthy();
      expect(getByText(mockTrip.description)).toBeTruthy();
      expect(getByTestId('trip-dates')).toHaveTextContent(
        `${mockTrip.startDate} - ${mockTrip.endDate}`
      );
    });
    
    it('should render participant avatars when showParticipants is true', () => {
      const { getAllByTestId } = renderWithProviders(
        <TripCard trip={mockTrip} showParticipants />
      );
      
      const avatars = getAllByTestId(/participant-avatar-/);
      expect(avatars).toHaveLength(mockTrip.participants.length);
    });
  });
  
  describe('Interactions', () => {
    it('should call onPress when card is pressed', async () => {
      const onPress = jest.fn();
      const { getByTestId } = renderWithProviders(
        <TripCard trip={mockTrip} onPress={onPress} />
      );
      
      fireEvent.press(getByTestId('trip-card'));
      
      await waitFor(() => {
        expect(onPress).toHaveBeenCalledWith(mockTrip);
      });
    });
    
    it('should handle swipe gestures when enabled', async () => {
      const onSwipeLeft = jest.fn();
      const { getByTestId } = renderWithProviders(
        <TripCard 
          trip={mockTrip} 
          enableSwipe 
          onSwipeLeft={onSwipeLeft}
        />
      );
      
      const card = getByTestId('trip-card');
      
      // Simulate swipe gesture
      fireEvent(card, 'onSwipeableLeftOpen');
      
      await waitFor(() => {
        expect(onSwipeLeft).toHaveBeenCalledWith(mockTrip.id);
      });
    });
  });
  
  describe('Accessibility', () => {
    it('should have proper accessibility properties', () => {
      const { getByTestId } = renderWithProviders(
        <TripCard trip={mockTrip} />
      );
      
      const card = getByTestId('trip-card');
      
      expect(card).toHaveAccessibilityRole('button');
      expect(card).toHaveAccessibilityLabel(`Trip: ${mockTrip.title}`);
      expect(card).toHaveAccessibilityHint('Tap to view trip details');
    });
  });
});
```

### 6.2 Hook Testing

```typescript
/**
 * @fileoverview Custom hook tests
 */
import { renderHook, act } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { useSync } from '@/hooks/use-sync';

describe('useSync', () => {
  let queryClient: QueryClient;
  
  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
  });
  
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      {children}
    </QueryClientProvider>
  );
  
  it('should initialize with correct default state', () => {
    const { result } = renderHook(() => useSync(), { wrapper });
    
    expect(result.current.isSyncing).toBe(false);
    expect(result.current.pendingChanges).toBe(0);
    expect(result.current.lastSyncTime).toBeNull();
  });
  
  it('should trigger sync when syncNow is called', async () => {
    const { result } = renderHook(() => useSync(), { wrapper });
    
    await act(async () => {
      await result.current.syncNow();
    });
    
    expect(result.current.isSyncing).toBe(true);
  });
  
  it('should handle sync errors gracefully', async () => {
    const onError = jest.fn();
    const { result } = renderHook(
      () => useSync({ onSyncError: onError }),
      { wrapper }
    );
    
    // Mock API to throw error
    jest.spyOn(api, 'post').mockRejectedValueOnce(new Error('Network error'));
    
    await act(async () => {
      await result.current.syncNow();
    });
    
    expect(onError).toHaveBeenCalledWith(expect.any(Error));
    expect(result.current.errors).toHaveLength(1);
  });
});
```

## 7. Error Handling Patterns

### 7.1 Comprehensive Error Handling

```typescript
/**
 * Custom error classes for different error types
 */

/**
 * Base error class for application errors
 * @class
 * @extends Error
 */
export class AppError extends Error {
  /**
   * @param {string} message - Error message
   * @param {string} code - Error code for identification
   * @param {number} [statusCode] - HTTP status code if applicable
   */
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode?: number,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = this.constructor.name;
    Error.captureStackTrace(this, this.constructor);
  }
  
  /**
   * Converts error to JSON for logging
   * @returns {Object} JSON representation of error
   */
  toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      statusCode: this.statusCode,
      details: this.details,
      stack: this.stack,
    };
  }
}

/**
 * Network error for API communication failures
 */
export class NetworkError extends AppError {
  constructor(message = 'Network request failed', details?: unknown) {
    super(message, 'NETWORK_ERROR', 0, details);
  }
}

/**
 * Validation error for invalid input
 */
export class ValidationError extends AppError {
  constructor(
    message: string,
    public readonly field?: string,
    public readonly value?: unknown
  ) {
    super(message, 'VALIDATION_ERROR', 400, { field, value });
  }
}

/**
 * Global error boundary component
 * @component
 */
export class ErrorBoundary extends React.Component<
  { children: React.ReactNode; fallback?: React.ComponentType<{ error: Error }> },
  { hasError: boolean; error: Error | null }
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  
  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }
  
  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    // Log to error reporting service
    crashlytics().recordError(error, errorInfo.componentStack);
    
    // Log to console in development
    if (__DEV__) {
      console.error('Error boundary caught:', error, errorInfo);
    }
  }
  
  render(): React.ReactNode {
    if (this.state.hasError && this.state.error) {
      const FallbackComponent = this.props.fallback || DefaultErrorFallback;
      return <FallbackComponent error={this.state.error} />;
    }
    
    return this.props.children;
  }
}
```

## 8. Security Best Practices (Enhanced)

### 8.1 Input Validation and Sanitization

```typescript
/**
 * Input validation utilities with Zod
 */
import { z } from 'zod';
import DOMPurify from 'isomorphic-dompurify';

/**
 * Validates and sanitizes user input
 * @param {string} input - Raw user input
 * @param {ZodSchema} schema - Validation schema
 * @returns {T} Validated and sanitized data
 * @throws {ValidationError} When validation fails
 */
export function validateInput<T>(
  input: unknown,
  schema: z.ZodSchema<T>
): T {
  try {
    // Parse and validate with Zod
    const validated = schema.parse(input);
    
    // Additional sanitization for strings
    if (typeof validated === 'string') {
      return DOMPurify.sanitize(validated) as T;
    }
    
    if (typeof validated === 'object' && validated !== null) {
      return sanitizeObject(validated) as T;
    }
    
    return validated;
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new ValidationError(
        'Invalid input',
        error.errors[0].path.join('.'),
        error.errors[0].message
      );
    }
    throw error;
  }
}

/**
 * Trip input validation schema
 */
export const TripInputSchema = z.object({
  title: z.string()
    .min(1, 'Title is required')
    .max(100, 'Title must be less than 100 characters')
    .regex(/^[a-zA-Z0-9\s\-\_]+$/, 'Title contains invalid characters'),
  description: z.string()
    .max(1000, 'Description must be less than 1000 characters')
    .optional(),
  startDate: z.date()
    .min(new Date(), 'Start date must be in the future'),
  endDate: z.date(),
  participantEmails: z.array(z.string().email('Invalid email address'))
    .min(1, 'At least one participant is required')
    .max(50, 'Maximum 50 participants allowed'),
}).refine(
  (data) => data.endDate > data.startDate,
  {
    message: 'End date must be after start date',
    path: ['endDate'],
  }
);
```

### 8.2 Secure Storage Implementation

```typescript
/**
 * Secure storage service using react-native-mmkv with encryption
 */
import { MMKV } from 'react-native-mmkv';
import CryptoJS from 'crypto-js';

/**
 * Encrypted storage service for sensitive data
 * @class
 */
export class SecureStorage {
  private storage: MMKV;
  private encryptionKey: string;
  
  /**
   * @constructor
   * @param {string} storageId - Unique storage identifier
   * @param {string} [encryptionKey] - Encryption key (auto-generated if not provided)
   */
  constructor(storageId: string, encryptionKey?: string) {
    this.encryptionKey = encryptionKey || this.generateKey();
    this.storage = new MMKV({
      id: storageId,
      encryptionKey: this.encryptionKey,
    });
  }
  
  /**
   * Stores encrypted data
   * @param {string} key - Storage key
   * @param {T} value - Value to store
   * @returns {Promise<void>}
   */
  async setSecure<T>(key: string, value: T): Promise<void> {
    try {
      const jsonString = JSON.stringify(value);
      const encrypted = CryptoJS.AES.encrypt(
        jsonString, 
        this.encryptionKey
      ).toString();
      this.storage.set(key, encrypted);
    } catch (error) {
      throw new Error(`Failed to store secure data: ${error.message}`);
    }
  }
  
  /**
   * Retrieves and decrypts data
   * @param {string} key - Storage key
   * @returns {Promise<T|null>} Decrypted value or null
   */
  async getSecure<T>(key: string): Promise<T | null> {
    try {
      const encrypted = this.storage.getString(key);
      if (!encrypted) return null;
      
      const decrypted = CryptoJS.AES.decrypt(
        encrypted, 
        this.encryptionKey
      ).toString(CryptoJS.enc.Utf8);
      
      return JSON.parse(decrypted) as T;
    } catch (error) {
      console.error(`Failed to retrieve secure data: ${error.message}`);
      return null;
    }
  }
  
  /**
   * Generates a secure encryption key
   * @private
   * @returns {string} Generated key
   */
  private generateKey(): string {
    return CryptoJS.lib.WordArray.random(256 / 8).toString();
  }
}
```

## 9. Performance Optimization (Advanced)

### 9.1 Code Splitting and Lazy Loading

```typescript
/**
 * Lazy loading implementation for screens and heavy components
 */
import { lazy, Suspense } from 'react';
import { ActivityIndicator, View } from 'react-native';

// Lazy load heavy screens
const SettingsScreen = lazy(() => 
  import(
    /* webpackChunkName: "settings" */
    '@/screens/SettingsScreen'
  )
);

const StatisticsScreen = lazy(() => 
  import(
    /* webpackChunkName: "statistics" */
    '@/screens/StatisticsScreen'
  )
);

/**
 * Loading fallback component
 */
function LoadingFallback(): React.ReactElement {
  return (
    <View className="flex-1 items-center justify-center">
      <ActivityIndicator size="large" />
    </View>
  );
}

/**
 * Lazy boundary wrapper for code-split components
 */
export function LazyBoundary({ 
  children 
}: { 
  children: React.ReactNode 
}): React.ReactElement {
  return (
    <Suspense fallback={<LoadingFallback />}>
      <ErrorBoundary>
        {children}
      </ErrorBoundary>
    </Suspense>
  );
}
```

### 9.2 Image Optimization

```typescript
/**
 * Optimized image component with progressive loading
 */
import FastImage from 'react-native-fast-image';
import { useState } from 'react';

/**
 * Progressive image component with blur-up effect
 * @component
 */
export function ProgressiveImage({
  source,
  thumbnail,
  ...props
}: ProgressiveImageProps): React.ReactElement {
  const [imageLoaded, setImageLoaded] = useState(false);
  
  return (
    <View>
      {/* Low-res thumbnail with blur */}
      {thumbnail && !imageLoaded && (
        <FastImage
          {...props}
          source={thumbnail}
          style={[props.style, { position: 'absolute' }]}
          blurRadius={10}
        />
      )}
      
      {/* Full resolution image */}
      <FastImage
        {...props}
        source={source}
        onLoadEnd={() => setImageLoaded(true)}
        priority={FastImage.priority.normal}
        cache={FastImage.cacheControl.immutable}
      />
    </View>
  );
}
```

## 10. Accessibility Standards (Comprehensive)

### 10.1 Complete Accessibility Implementation

```typescript
/**
 * Accessible form component with full screen reader support
 * @component
 */
export function AccessibleForm(): React.ReactElement {
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  
  return (
    <View
      accessible
      accessibilityRole="form"
      accessibilityLabel="User registration form"
    >
      {/* Accessible input with error announcement */}
      <View>
        <Text
          nativeID="email-label"
          accessibilityRole="text"
        >
          Email Address
        </Text>
        
        <TextInput
          accessible
          accessibilityLabel="Email address input"
          accessibilityHint="Enter your email address to create an account"
          accessibilityLabelledBy="email-label"
          accessibilityDescribedBy={emailError ? "email-error" : undefined}
          accessibilityState={{
            required: true,
            invalid: !!emailError,
          }}
          accessibilityValue={{
            text: email,
          }}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoComplete="email"
          importantForAccessibility="yes"
        />
        
        {emailError && (
          <Text
            nativeID="email-error"
            accessibilityRole="alert"
            accessibilityLiveRegion="assertive"
            style={{ color: 'red' }}
          >
            {emailError}
          </Text>
        )}
      </View>
      
      {/* Accessible button with loading state */}
      <Pressable
        accessible
        accessibilityRole="button"
        accessibilityLabel="Submit registration"
        accessibilityHint="Double tap to submit the registration form"
        accessibilityState={{
          disabled: !email || !!emailError,
          busy: isSubmitting,
        }}
        onPress={handleSubmit}
        disabled={!email || !!emailError}
      >
        <Text>Submit</Text>
      </Pressable>
    </View>
  );
}
```

## 11. Internationalization (i18n)

### 11.1 Type-Safe Translations

```typescript
/**
 * Type-safe i18n implementation
 */
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

// Define translation resources type
type TranslationResources = {
  common: {
    welcome: string;
    goodbye: string;
    error: {
      network: string;
      unknown: string;
    };
  };
  trips: {
    title: string;
    create: string;
    delete: string;
    confirmDelete: string;
  };
};

// English translations
const en: TranslationResources = {
  common: {
    welcome: 'Welcome, {{name}}!',
    goodbye: 'Goodbye!',
    error: {
      network: 'Network error occurred',
      unknown: 'An unknown error occurred',
    },
  },
  trips: {
    title: 'My Trips',
    create: 'Create New Trip',
    delete: 'Delete Trip',
    confirmDelete: 'Are you sure you want to delete this trip?',
  },
};

// Type-safe translation hook
export function useTypedTranslation<
  Namespace extends keyof TranslationResources
>(namespace: Namespace) {
  const { t } = useTranslation(namespace);
  
  return {
    t: (
      key: DotNotation<TranslationResources[Namespace]>,
      options?: any
    ) => t(key, options),
  };
}

// Usage
function TripScreen() {
  const { t } = useTypedTranslation('trips');
  
  return (
    <View>
      <Text>{t('title')}</Text>
      <Button title={t('create')} />
    </View>
  );
}
```

## 12. CI/CD Integration

### 12.1 Pre-commit Quality Checks

```typescript
/**
 * @fileoverview Pre-commit validation script
 */

/**
 * Validates code quality before commit
 * @returns {Promise<boolean>} Whether validation passed
 */
async function validatePreCommit(): Promise<boolean> {
  const checks = [
    { name: 'TypeScript', command: 'tsc --noEmit' },
    { name: 'ESLint', command: 'eslint . --max-warnings=0' },
    { name: 'Tests', command: 'jest --bail --findRelatedTests' },
    { name: 'JSDoc Coverage', command: 'jsdoc --test' },
  ];
  
  for (const check of checks) {
    console.log(`Running ${check.name}...`);
    try {
      await exec(check.command);
      console.log(`✅ ${check.name} passed`);
    } catch (error) {
      console.error(`❌ ${check.name} failed`);
      return false;
    }
  }
  
  return true;
}
```

## 13. Code Review Standards (Enhanced)

### Before Submitting PR

- [ ] All functions have complete JSDoc documentation
- [ ] TypeScript strict mode passes with no errors
- [ ] Component props are fully typed with interfaces
- [ ] Error boundaries implemented for risky operations
- [ ] Performance optimizations applied (memoization, lazy loading)
- [ ] Accessibility attributes on all interactive elements
- [ ] Security validations on all user inputs
- [ ] Test coverage ≥80% with meaningful assertions
- [ ] No console statements or debug code
- [ ] Bundle size impact documented

### Reviewer Checklist

- [ ] JSDoc comments are accurate and helpful
- [ ] TypeScript types are appropriate and specific
- [ ] No `any` types without justification
- [ ] Error handling covers all edge cases
- [ ] Performance impact is acceptable
- [ ] Security best practices followed
- [ ] Accessibility standards met
- [ ] Tests are comprehensive and meaningful
- [ ] Code follows established patterns
- [ ] Documentation is clear and complete

---

*Last Updated: December 2024*
*Version: 2.0.0*
*Maintained by: Architecture Team*

*Based on industry best practices from React Native 0.73+, TypeScript 5.3+, and 2024 research*