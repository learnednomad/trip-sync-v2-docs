# Section 11: Mobile App Architecture

## 11.1 React Native Architecture

### App Structure
```typescript
// Mobile App Architecture
mobile/
├── src/
│   ├── app/                    # Expo Router navigation
│   │   ├── (auth)/             # Authentication screens
│   │   ├── (app)/              # Main app screens
│   │   │   ├── (tabs)/         # Tab navigation
│   │   │   ├── trips/          # Trip management
│   │   │   ├── expenses/       # Expense tracking
│   │   │   ├── travel/         # Travel logistics
│   │   │   │   ├── flights/    # Flight management
│   │   │   │   ├── transport/  # Transportation
│   │   │   │   └── hotels/     # Accommodations
│   │   │   └── settings/       # User settings
│   │   └── _layout.tsx         # Root layout
│   ├── components/             # Reusable components
│   │   ├── ui/                 # UI primitives
│   │   ├── forms/              # Form components
│   │   ├── lists/              # List components
│   │   ├── modals/             # Modal components
│   │   └── travel/             # Travel-specific components
│   │       ├── flight-card.tsx # Flight booking display
│   │       ├── transport-card.tsx # Transportation display
│   │       ├── hotel-card.tsx  # Accommodation display
│   │       └── booking-form.tsx # Generic booking form
│   ├── features/               # Feature modules
│   │   ├── auth/               # Authentication
│   │   ├── trips/              # Trip management
│   │   ├── expenses/           # Expense tracking
│   │   ├── payments/           # Payment processing
│   │   └── travel-logistics/   # Travel logistics
│   │       ├── flights/        # Flight management
│   │       ├── transportation/ # Transportation
│   │       └── accommodations/ # Accommodation
│   ├── lib/                    # Core libraries
│   │   ├── api/                # API client
│   │   ├── storage/            # Local storage
│   │   ├── navigation/         # Navigation helpers
│   │   ├── realtime/           # Real-time integration
│   │   └── utils/              # Utilities
│   └── hooks/                  # Custom hooks
│       ├── travel/             # Travel-specific hooks
│       │   ├── use-flights.ts  # Flight data hooks
│       │   ├── use-transport.ts # Transportation hooks
│       │   └── use-hotels.ts   # Accommodation hooks
│       └── realtime/           # Real-time hooks
```

### Platform-Specific Implementation
```typescript
// Platform-specific code organization
import { Platform } from 'react-native';

// Platform-specific components
export const PlatformComponent = Platform.select({
  ios: () => require('./Component.ios').default,
  android: () => require('./Component.android').default,
  web: () => require('./Component.web').default,
})();

// Platform-specific styles
export const platformStyles = StyleSheet.create({
  container: {
    ...Platform.select({
      ios: {
        paddingTop: 20,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 3.84,
      },
      android: {
        paddingTop: 25,
        elevation: 5,
      },
      web: {
        paddingTop: 0,
        boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
      },
    }),
  },
});

// Platform-specific functionality
export class PlatformService {
  static async requestPermissions() {
    if (Platform.OS === 'ios') {
      const { status } = await requestTrackingPermissionsAsync();
      return status === 'granted';
    } else if (Platform.OS === 'android') {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
      );
      return granted === PermissionsAndroid.RESULTS.GRANTED;
    }
    return true; // Web doesn't need permissions
  }
}
```

## 11.2 State Management

### Zustand Store Architecture
```typescript
// Global State Store
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { MMKV } from 'react-native-mmkv';

const storage = new MMKV();

const zustandStorage = {
  getItem: (name: string) => {
    const value = storage.getString(name);
    return value ?? null;
  },
  setItem: (name: string, value: string) => {
    storage.set(name, value);
  },
  removeItem: (name: string) => {
    storage.delete(name);
  },
};

// Auth Store
interface AuthState {
  user: User | null;
  tokens: Tokens | null;
  isAuthenticated: boolean;
  login: (credentials: LoginCredentials) => Promise<void>;
  logout: () => Promise<void>;
  refreshToken: () => Promise<void>;
  updateUser: (user: Partial<User>) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      tokens: null,
      isAuthenticated: false,
      
      login: async (credentials) => {
        try {
          const response = await api.auth.login(credentials);
          
          set({
            user: response.user,
            tokens: response.tokens,
            isAuthenticated: true,
          });
          
          // Set up token refresh
          TokenManager.scheduleRefresh(response.tokens);
        } catch (error) {
          throw new AuthError('Login failed', error);
        }
      },
      
      logout: async () => {
        try {
          await api.auth.logout();
        } finally {
          set({
            user: null,
            tokens: null,
            isAuthenticated: false,
          });
          
          TokenManager.clearRefresh();
        }
      },
      
      refreshToken: async () => {
        const { tokens } = get();
        if (!tokens?.refreshToken) throw new Error('No refresh token');
        
        const response = await api.auth.refresh(tokens.refreshToken);
        set({ tokens: response.tokens });
        
        TokenManager.scheduleRefresh(response.tokens);
      },
      
      updateUser: (updates) => {
        set((state) => ({
          user: state.user ? { ...state.user, ...updates } : null,
        }));
      },
    }),
    {
      name: 'auth-storage',
      storage: createJSONStorage(() => zustandStorage),
      partialize: (state) => ({
        user: state.user,
        tokens: state.tokens,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);

// Trip Store with Optimistic Updates
interface TripState {
  trips: Trip[];
  currentTrip: Trip | null;
  loading: boolean;
  error: Error | null;
  
  // Actions
  fetchTrips: () => Promise<void>;
  createTrip: (data: CreateTripData) => Promise<void>;
  updateTrip: (id: string, data: Partial<Trip>) => Promise<void>;
  deleteTrip: (id: string) => Promise<void>;
  selectTrip: (id: string) => void;
  
  // Optimistic updates
  optimisticUpdate: <T>(
    action: () => Promise<T>,
    optimisticState: Partial<TripState>,
    rollbackState?: Partial<TripState>
  ) => Promise<T>;
}

export const useTripStore = create<TripState>((set, get) => ({
  trips: [],
  currentTrip: null,
  loading: false,
  error: null,
  
  fetchTrips: async () => {
    set({ loading: true, error: null });
    
    try {
      const trips = await api.trips.getAll();
      set({ trips, loading: false });
    } catch (error) {
      set({ error: error as Error, loading: false });
    }
  },
  
  createTrip: async (data) => {
    const tempId = `temp_${Date.now()}`;
    const tempTrip: Trip = {
      id: tempId,
      ...data,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    
    // Optimistic update
    set((state) => ({
      trips: [...state.trips, tempTrip],
    }));
    
    try {
      const createdTrip = await api.trips.create(data);
      
      // Replace temp trip with real one
      set((state) => ({
        trips: state.trips.map((t) =>
          t.id === tempId ? createdTrip : t
        ),
      }));
    } catch (error) {
      // Rollback on error
      set((state) => ({
        trips: state.trips.filter((t) => t.id !== tempId),
        error: error as Error,
      }));
      throw error;
    }
  },
  
  updateTrip: async (id, data) => {
    const { trips } = get();
    const originalTrip = trips.find((t) => t.id === id);
    
    if (!originalTrip) throw new Error('Trip not found');
    
    // Optimistic update
    set((state) => ({
      trips: state.trips.map((t) =>
        t.id === id ? { ...t, ...data, updatedAt: new Date() } : t
      ),
    }));
    
    try {
      const updatedTrip = await api.trips.update(id, data);
      
      set((state) => ({
        trips: state.trips.map((t) => (t.id === id ? updatedTrip : t)),
      }));
    } catch (error) {
      // Rollback
      set((state) => ({
        trips: state.trips.map((t) => (t.id === id ? originalTrip : t)),
        error: error as Error,
      }));
      throw error;
    }
  },
  
  deleteTrip: async (id) => {
    const { trips } = get();
    const originalTrips = [...trips];
    
    // Optimistic update
    set((state) => ({
      trips: state.trips.filter((t) => t.id !== id),
    }));
    
    try {
      await api.trips.delete(id);
    } catch (error) {
      // Rollback
      set({ trips: originalTrips, error: error as Error });
      throw error;
    }
  },
  
  selectTrip: (id) => {
    const { trips } = get();
    const trip = trips.find((t) => t.id === id);
    set({ currentTrip: trip || null });
  },
  
  optimisticUpdate: async (action, optimisticState, rollbackState) => {
    const originalState = { ...get() };
    
    // Apply optimistic update
    set(optimisticState);
    
    try {
      const result = await action();
      return result;
    } catch (error) {
      // Rollback to original or specified state
      set(rollbackState || originalState);
      throw error;
    }
  },
}));
```

## 11.3 Offline Support

### Offline-First Architecture
```typescript
// Offline Manager
import NetInfo from '@react-native-community/netinfo';
import { Queue } from 'react-native-job-queue';

export class OfflineManager {
  private queue: Queue;
  private isOnline: boolean = true;
  private syncInProgress: boolean = false;
  
  constructor() {
    this.queue = new Queue();
    this.setupNetworkListener();
    this.setupPeriodicSync();
  }
  
  private setupNetworkListener() {
    NetInfo.addEventListener((state) => {
      const wasOffline = !this.isOnline;
      this.isOnline = state.isConnected && state.isInternetReachable;
      
      if (wasOffline && this.isOnline) {
        // Back online - trigger sync
        this.syncOfflineData();
      }
    });
  }
  
  private setupPeriodicSync() {
    // Sync every 5 minutes when online
    setInterval(() => {
      if (this.isOnline && !this.syncInProgress) {
        this.syncOfflineData();
      }
    }, 300000);
  }
  
  async executeAction<T>(
    action: () => Promise<T>,
    offlineAction?: () => T
  ): Promise<T> {
    if (this.isOnline) {
      try {
        return await action();
      } catch (error) {
        if (this.isNetworkError(error) && offlineAction) {
          return offlineAction();
        }
        throw error;
      }
    } else if (offlineAction) {
      return offlineAction();
    } else {
      throw new OfflineError('No offline support for this action');
    }
  }
  
  async queueAction(action: OfflineAction) {
    const job = {
      id: generateId(),
      type: action.type,
      payload: action.payload,
      timestamp: Date.now(),
      retries: 0,
      maxRetries: 3,
    };
    
    await this.queue.addJob(job);
    
    if (this.isOnline) {
      this.processQueue();
    }
  }
  
  private async syncOfflineData() {
    if (this.syncInProgress) return;
    
    this.syncInProgress = true;
    
    try {
      // Sync in order of priority
      await this.syncExpenses();
      await this.syncPayments();
      await this.syncTrips();
      await this.syncMedia();
      
      // Process queued actions
      await this.processQueue();
      
      // Update last sync timestamp
      await storage.set('lastSyncTimestamp', Date.now());
    } catch (error) {
      console.error('Sync failed:', error);
    } finally {
      this.syncInProgress = false;
    }
  }
  
  private async processQueue() {
    const jobs = await this.queue.getJobs();
    
    for (const job of jobs) {
      try {
        await this.processJob(job);
        await this.queue.removeJob(job.id);
      } catch (error) {
        job.retries++;
        
        if (job.retries >= job.maxRetries) {
          await this.queue.removeJob(job.id);
          await this.handleFailedJob(job, error);
        } else {
          await this.queue.updateJob(job);
        }
      }
    }
  }
}

// Offline Storage
export class OfflineStorage {
  private db: SQLite.Database;
  
  async initialize() {
    this.db = await SQLite.openDatabase('tripsync_offline.db');
    await this.createTables();
  }
  
  private async createTables() {
    await this.db.transaction((tx) => {
      // Trips table
      tx.executeSql(`
        CREATE TABLE IF NOT EXISTS trips (
          id TEXT PRIMARY KEY,
          data TEXT NOT NULL,
          synced INTEGER DEFAULT 0,
          modified_at INTEGER NOT NULL
        )
      `);
      
      // Expenses table
      tx.executeSql(`
        CREATE TABLE IF NOT EXISTS expenses (
          id TEXT PRIMARY KEY,
          trip_id TEXT NOT NULL,
          data TEXT NOT NULL,
          synced INTEGER DEFAULT 0,
          modified_at INTEGER NOT NULL,
          FOREIGN KEY (trip_id) REFERENCES trips (id)
        )
      `);
      
      // Sync queue table
      tx.executeSql(`
        CREATE TABLE IF NOT EXISTS sync_queue (
          id TEXT PRIMARY KEY,
          entity_type TEXT NOT NULL,
          entity_id TEXT NOT NULL,
          action TEXT NOT NULL,
          payload TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          attempts INTEGER DEFAULT 0
        )
      `);
    });
  }
  
  async saveTrip(trip: Trip, synced: boolean = false) {
    await this.db.transaction((tx) => {
      tx.executeSql(
        `INSERT OR REPLACE INTO trips (id, data, synced, modified_at) 
         VALUES (?, ?, ?, ?)`,
        [trip.id, JSON.stringify(trip), synced ? 1 : 0, Date.now()]
      );
    });
  }
  
  async getUnsyncedData(): Promise<UnsyncedData> {
    const trips = await this.getUnsyncedTrips();
    const expenses = await this.getUnsyncedExpenses();
    const queue = await this.getSyncQueue();
    
    return { trips, expenses, queue };
  }
}
```

## 11.4 Navigation Architecture

### Expo Router Configuration
```typescript
// app/_layout.tsx
import { Stack } from 'expo-router';
import { useAuthStore } from '@/stores/auth';

export default function RootLayout() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  
  return (
    <Providers>
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
        }}
      >
        {!isAuthenticated ? (
          <Stack.Screen
            name="(auth)"
            options={{ animation: 'fade' }}
          />
        ) : (
          <Stack.Screen
            name="(app)"
            options={{ animation: 'slide_from_bottom' }}
          />
        )}
      </Stack>
    </Providers>
  );
}

// app/(app)/_layout.tsx
import { Tabs } from 'expo-router';
import { useNotifications } from '@/hooks/useNotifications';

export default function AppLayout() {
  useNotifications(); // Set up push notifications
  
  return (
    <Tabs
      screenOptions={{
        tabBarStyle: {
          backgroundColor: '#ffffff',
          borderTopColor: '#e0e0e0',
          height: 60,
        },
        tabBarActiveTintColor: '#007AFF',
        tabBarInactiveTintColor: '#8E8E93',
      }}
    >
      <Tabs.Screen
        name="trips"
        options={{
          title: 'Trips',
          tabBarIcon: ({ color }) => <TripIcon color={color} />,
          tabBarBadge: useUnreadCount('trips'),
        }}
      />
      <Tabs.Screen
        name="expenses"
        options={{
          title: 'Expenses',
          tabBarIcon: ({ color }) => <ExpenseIcon color={color} />,
        }}
      />
      <Tabs.Screen
        name="analytics"
        options={{
          title: 'Analytics',
          tabBarIcon: ({ color }) => <AnalyticsIcon color={color} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color }) => <ProfileIcon color={color} />,
        }}
      />
    </Tabs>
  );
}

// Deep Linking Configuration
export const linking = {
  prefixes: ['tripsync://', 'https://app.tripsync.com'],
  config: {
    screens: {
      '(app)': {
        screens: {
          trips: {
            screens: {
              '[id]': 'trips/:id',
              invite: 'trips/invite/:code',
            },
          },
          expenses: {
            screens: {
              '[id]': 'expenses/:id',
              new: 'expenses/new',
            },
          },
        },
      },
      '(auth)': {
        screens: {
          login: 'login',
          register: 'register',
          'forgot-password': 'forgot-password',
          'verify-email': 'verify-email/:token',
        },
      },
    },
  },
};
```

## 11.5 Performance Optimization

### React Native Performance
```typescript
// Performance Monitoring
import { PerformanceObserver, PerformanceEntry } from 'perf_hooks';
import analytics from '@react-native-firebase/analytics';

export class MobilePerformanceMonitor {
  private observer: PerformanceObserver;
  private renderTimes: Map<string, number[]> = new Map();
  
  startMonitoring() {
    // Monitor component render times
    this.observer = new PerformanceObserver((list) => {
      const entries = list.getEntries();
      entries.forEach((entry) => {
        this.recordRenderTime(entry);
      });
    });
    
    this.observer.observe({ entryTypes: ['measure'] });
    
    // Monitor JS thread
    this.monitorJSThread();
    
    // Monitor memory usage
    this.monitorMemory();
    
    // Monitor app state changes
    this.monitorAppState();
  }
  
  private monitorJSThread() {
    let lastTime = Date.now();
    
    setInterval(() => {
      const now = Date.now();
      const delta = now - lastTime;
      
      if (delta > 100) {
        // JS thread blocked for >100ms
        analytics.logEvent('js_thread_blocked', {
          duration: delta,
          timestamp: now,
        });
      }
      
      lastTime = now;
    }, 16); // Check every frame
  }
  
  private monitorMemory() {
    setInterval(() => {
      const memoryInfo = getMemoryInfo();
      
      if (memoryInfo.usedJSHeapSize > 50 * 1024 * 1024) {
        analytics.logEvent('high_memory_usage', {
          used: memoryInfo.usedJSHeapSize,
          total: memoryInfo.totalJSHeapSize,
        });
      }
    }, 30000); // Check every 30 seconds
  }
  
  measureScreenLoad(screenName: string) {
    const startTime = Date.now();
    
    return {
      markInteractive: () => {
        const interactiveTime = Date.now() - startTime;
        analytics.logEvent('screen_interactive', {
          screen: screenName,
          duration: interactiveTime,
        });
      },
      
      markFullyLoaded: () => {
        const loadTime = Date.now() - startTime;
        analytics.logEvent('screen_fully_loaded', {
          screen: screenName,
          duration: loadTime,
        });
      },
    };
  }
}

// Optimized List Component
import { FlashList } from '@shopify/flash-list';
import { memo, useCallback } from 'react';

export const OptimizedList = memo(({ data, onEndReached, ...props }) => {
  const renderItem = useCallback(({ item }) => {
    return <MemoizedListItem item={item} />;
  }, []);
  
  const keyExtractor = useCallback((item) => item.id, []);
  
  const getItemType = useCallback((item) => {
    // Return different types for better recycling
    return item.type || 'default';
  }, []);
  
  return (
    <FlashList
      data={data}
      renderItem={renderItem}
      keyExtractor={keyExtractor}
      getItemType={getItemType}
      estimatedItemSize={100}
      drawDistance={500}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.5}
      removeClippedSubviews={true}
      maxToRenderPerBatch={10}
      windowSize={10}
      maintainVisibleContentPosition={{
        minIndexForVisible: 0,
      }}
      {...props}
    />
  );
});

const MemoizedListItem = memo(
  ({ item }) => {
    return (
      <View style={styles.item}>
        <Text>{item.title}</Text>
        <Text>{item.description}</Text>
      </View>
    );
  },
  (prevProps, nextProps) => {
    // Custom comparison for better memo performance
    return (
      prevProps.item.id === nextProps.item.id &&
      prevProps.item.updatedAt === nextProps.item.updatedAt
    );
  }
);
```

## 11.6 Native Modules

### Custom Native Modules
```typescript
// iOS Native Module (Swift)
// ios/TripSyncNativeModule.swift
import Foundation

@objc(TripSyncNativeModule)
class TripSyncNativeModule: NSObject {
  
  @objc
  static func requiresMainQueueSetup() -> Bool {
    return false
  }
  
  @objc
  func encryptData(_ data: String,
                   resolver: @escaping RCTPromiseResolveBlock,
                   rejecter: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      do {
        let encrypted = try self.encrypt(data)
        resolver(encrypted)
      } catch {
        rejecter("ENCRYPTION_ERROR", error.localizedDescription, error)
      }
    }
  }
  
  @objc
  func generateSecureKey(_ resolver: @escaping RCTPromiseResolveBlock,
                        rejecter: @escaping RCTPromiseRejectBlock) {
    do {
      let key = try self.generateKey()
      resolver(key)
    } catch {
      rejecter("KEY_GENERATION_ERROR", error.localizedDescription, error)
    }
  }
  
  private func encrypt(_ data: String) throws -> String {
    // Implementation using CryptoKit
    guard let dataToEncrypt = data.data(using: .utf8) else {
      throw EncryptionError.invalidData
    }
    
    let key = SymmetricKey(size: .bits256)
    let sealed = try AES.GCM.seal(dataToEncrypt, using: key)
    
    return sealed.combined?.base64EncodedString() ?? ""
  }
}

// Android Native Module (Kotlin)
// android/src/main/java/com/tripsync/TripSyncNativeModule.kt
package com.tripsync

import com.facebook.react.bridge.*
import kotlinx.coroutines.*
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import android.util.Base64

class TripSyncNativeModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {
    
    override fun getName(): String = "TripSyncNativeModule"
    
    @ReactMethod
    fun encryptData(data: String, promise: Promise) {
        GlobalScope.launch(Dispatchers.IO) {
            try {
                val encrypted = encrypt(data)
                promise.resolve(encrypted)
            } catch (e: Exception) {
                promise.reject("ENCRYPTION_ERROR", e.message, e)
            }
        }
    }
    
    @ReactMethod
    fun generateSecureKey(promise: Promise) {
        try {
            val key = generateKey()
            promise.resolve(key)
        } catch (e: Exception) {
            promise.reject("KEY_GENERATION_ERROR", e.message, e)
        }
    }
    
    private fun encrypt(data: String): String {
        val keyGenerator = KeyGenerator.getInstance("AES")
        keyGenerator.init(256)
        val secretKey = keyGenerator.generateKey()
        
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, secretKey)
        
        val encryptedData = cipher.doFinal(data.toByteArray())
        return Base64.encodeToString(encryptedData, Base64.DEFAULT)
    }
}

// TypeScript interface
declare module 'react-native' {
  interface NativeModulesStatic {
    TripSyncNativeModule: {
      encryptData(data: string): Promise<string>;
      generateSecureKey(): Promise<string>;
    };
  }
}
```

## 11.7 Push Notifications

### Push Notification Implementation
```typescript
// Push Notification Service
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';

export class PushNotificationService {
  private notificationListener: any;
  private responseListener: any;
  
  async initialize() {
    // Configure notification handler
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
      }),
    });
    
    // Register for push notifications
    await this.registerForPushNotifications();
    
    // Set up listeners
    this.setupListeners();
  }
  
  private async registerForPushNotifications() {
    if (!Device.isDevice) {
      console.log('Push notifications only work on physical devices');
      return;
    }
    
    // Get existing permissions
    const { status: existingStatus } = 
      await Notifications.getPermissionsAsync();
    
    let finalStatus = existingStatus;
    
    // Request permissions if not granted
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    
    if (finalStatus !== 'granted') {
      console.log('Failed to get push token for push notification!');
      return;
    }
    
    // Get Expo push token
    const token = await this.getExpoPushToken();
    
    // Send token to backend
    await api.notifications.registerDevice({
      token,
      platform: Device.osName,
      deviceId: Device.deviceId,
    });
    
    // Configure channel for Android
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#FF231F7C',
      });
    }
  }
  
  private async getExpoPushToken() {
    const token = (
      await Notifications.getExpoPushTokenAsync({
        projectId: Constants.expoConfig?.extra?.eas?.projectId,
      })
    ).data;
    
    return token;
  }
  
  private setupListeners() {
    // Handle notifications when app is in foreground
    this.notificationListener = 
      Notifications.addNotificationReceivedListener((notification) => {
        this.handleNotification(notification);
      });
    
    // Handle notification responses (user taps on notification)
    this.responseListener = 
      Notifications.addNotificationResponseReceivedListener((response) => {
        this.handleNotificationResponse(response);
      });
  }
  
  private handleNotification(notification: Notifications.Notification) {
    const { title, body, data } = notification.request.content;
    
    // Update app state based on notification type
    switch (data?.type) {
      case 'expense_added':
        useTripStore.getState().fetchTrips();
        break;
        
      case 'payment_received':
        usePaymentStore.getState().fetchPayments();
        break;
        
      case 'trip_invitation':
        useInvitationStore.getState().addInvitation(data.invitation);
        break;
        
      default:
        console.log('Unknown notification type:', data?.type);
    }
  }
  
  private handleNotificationResponse(
    response: Notifications.NotificationResponse
  ) {
    const { data } = response.notification.request.content;
    
    // Navigate based on notification type
    switch (data?.type) {
      case 'expense_added':
        router.push(`/expenses/${data.expenseId}`);
        break;
        
      case 'trip_invitation':
        router.push(`/invitations/${data.invitationId}`);
        break;
        
      case 'payment_received':
        router.push(`/payments/${data.paymentId}`);
        break;
        
      default:
        router.push('/notifications');
    }
  }
  
  async scheduleLocalNotification(
    title: string,
    body: string,
    trigger: Date | number
  ) {
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        data: { local: true },
      },
      trigger: trigger instanceof Date 
        ? { date: trigger }
        : { seconds: trigger },
    });
  }
  
  cleanup() {
    if (this.notificationListener) {
      Notifications.removeNotificationSubscription(this.notificationListener);
    }
    if (this.responseListener) {
      Notifications.removeNotificationSubscription(this.responseListener);
    }
  }
}
```

## 11.8 Biometric Authentication

### Biometric Implementation
```typescript
// Biometric Authentication Service
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';

export class BiometricAuthService {
  private isEnrolled: boolean = false;
  private biometricType: LocalAuthentication.AuthenticationType | null = null;
  
  async initialize() {
    // Check hardware support
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    if (!hasHardware) {
      console.log('Device does not support biometric authentication');
      return;
    }
    
    // Check enrollment
    this.isEnrolled = await LocalAuthentication.isEnrolledAsync();
    if (!this.isEnrolled) {
      console.log('No biometric data enrolled');
      return;
    }
    
    // Get supported authentication types
    const supportedTypes = 
      await LocalAuthentication.supportedAuthenticationTypesAsync();
    
    if (supportedTypes.includes(
      LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION
    )) {
      this.biometricType = 
        LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION;
    } else if (supportedTypes.includes(
      LocalAuthentication.AuthenticationType.FINGERPRINT
    )) {
      this.biometricType = 
        LocalAuthentication.AuthenticationType.FINGERPRINT;
    }
  }
  
  async authenticate(reason?: string): Promise<boolean> {
    if (!this.isEnrolled) {
      throw new Error('Biometric authentication not available');
    }
    
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: reason || 'Authenticate to continue',
        cancelLabel: 'Cancel',
        fallbackLabel: 'Use Passcode',
        disableDeviceFallback: false,
      });
      
      if (result.success) {
        await this.onAuthenticationSuccess();
        return true;
      } else {
        await this.onAuthenticationFailure(result.error);
        return false;
      }
    } catch (error) {
      console.error('Biometric authentication error:', error);
      return false;
    }
  }
  
  private async onAuthenticationSuccess() {
    // Log successful authentication
    analytics.logEvent('biometric_auth_success', {
      type: this.biometricType,
      timestamp: Date.now(),
    });
    
    // Refresh tokens if needed
    const lastAuth = await SecureStore.getItemAsync('lastAuthTime');
    if (lastAuth) {
      const timeSinceAuth = Date.now() - parseInt(lastAuth);
      if (timeSinceAuth > 3600000) { // 1 hour
        await useAuthStore.getState().refreshToken();
      }
    }
    
    await SecureStore.setItemAsync('lastAuthTime', Date.now().toString());
  }
  
  private async onAuthenticationFailure(error: string) {
    analytics.logEvent('biometric_auth_failure', {
      type: this.biometricType,
      error,
      timestamp: Date.now(),
    });
    
    // Increment failure count
    const failureCount = await this.getFailureCount();
    await this.setFailureCount(failureCount + 1);
    
    // Lock out after 3 failures
    if (failureCount >= 3) {
      await this.lockAccount();
    }
  }
  
  async enableBiometric(userId: string) {
    if (!this.isEnrolled) {
      throw new Error('No biometric data enrolled on device');
    }
    
    // Authenticate first
    const authenticated = await this.authenticate(
      'Enable biometric authentication'
    );
    
    if (authenticated) {
      await SecureStore.setItemAsync('biometricEnabled', 'true');
      await SecureStore.setItemAsync('biometricUserId', userId);
      
      analytics.logEvent('biometric_enabled', {
        type: this.biometricType,
        userId,
      });
    }
  }
  
  async disableBiometric() {
    await SecureStore.deleteItemAsync('biometricEnabled');
    await SecureStore.deleteItemAsync('biometricUserId');
    
    analytics.logEvent('biometric_disabled');
  }
}
```

## 11.9 Travel Logistics Integration

### TanStack Query Travel API Integration
```typescript
// Travel Logistics API Client
import { createQueryClient } from '@tanstack/react-query';
import { createQuery, createMutation } from 'react-query-kit';

// Flight Management Hooks
export const useFlights = createQuery({
  queryKey: ['flights'],
  fetcher: ({ queryKey }) => {
    const [, { tripId, status, departureAirport, arrivalAirport }] = queryKey;
    const params = new URLSearchParams();
    
    if (tripId) params.append('tripId', tripId);
    if (status) params.append('status', status);
    if (departureAirport) params.append('departureAirport', departureAirport);
    if (arrivalAirport) params.append('arrivalAirport', arrivalAirport);
    
    return client.get<FlightListResponse>(`/flights?${params.toString()}`)
      .then(res => res.data);
  },
});

export const useCreateFlight = createMutation({
  mutationFn: async (data: CreateFlightRequest) => {
    const response = await client.post<Flight>('/flights', data);
    return response.data;
  },
  onSuccess: (newFlight, variables) => {
    // Optimistic update to flights list
    queryClient.setQueryData(
      ['flights', { tripId: variables.tripId }],
      (old: FlightListResponse | undefined) => ({
        ...old,
        data: {
          flights: [...(old?.data.flights || []), newFlight],
          pagination: {
            ...old?.data.pagination,
            total: (old?.data.pagination.total || 0) + 1,
          },
        },
      })
    );
    
    showToast({ 
      type: 'success', 
      title: 'Flight Added',
      description: `${newFlight.airline} ${newFlight.flightNumber} added to trip`,
    });
  },
  onError: (error) => {
    showToast({
      type: 'error',
      title: 'Failed to Add Flight',
      description: error.message,
    });
  },
});

export const useUpdateFlight = createMutation({
  mutationFn: async ({ id, data }: { id: string; data: UpdateFlightRequest }) => {
    const response = await client.put<Flight>(`/flights/${id}`, data);
    return response.data;
  },
  onSuccess: (updatedFlight, { id }) => {
    // Update flight in lists
    queryClient.setQueryData(
      ['flights', { tripId: updatedFlight.tripId }],
      (old: FlightListResponse | undefined) => ({
        ...old,
        data: {
          ...old?.data,
          flights: old?.data.flights.map(flight =>
            flight.id === id ? updatedFlight : flight
          ) || [],
        },
      })
    );
    
    // Update individual flight cache
    queryClient.setQueryData(['flight', id], updatedFlight);
  },
});

// Transportation Hooks
export const useTransportation = createQuery({
  queryKey: ['transportation'],
  fetcher: ({ queryKey }) => {
    const [, { tripId, type, status }] = queryKey;
    const params = new URLSearchParams();
    
    if (tripId) params.append('tripId', tripId);
    if (type) params.append('type', type);
    if (status) params.append('status', status);
    
    return client.get<TransportationListResponse>(`/transportation?${params.toString()}`)
      .then(res => res.data);
  },
});

export const useCreateTransportation = createMutation({
  mutationFn: async (data: CreateTransportationRequest) => {
    const response = await client.post<Transportation>('/transportation', data);
    return response.data;
  },
  onSuccess: (newTransportation, variables) => {
    queryClient.invalidateQueries(['transportation', { tripId: variables.tripId }]);
    
    showToast({
      type: 'success',
      title: 'Transportation Added',
      description: `${newTransportation.type} booking added`,
    });
  },
});

// Accommodation Hooks  
export const useAccommodations = createQuery({
  queryKey: ['accommodations'],
  fetcher: ({ queryKey }) => {
    const [, { tripId, type, city, status }] = queryKey;
    const params = new URLSearchParams();
    
    if (tripId) params.append('tripId', tripId);
    if (type) params.append('type', type);
    if (city) params.append('city', city);
    if (status) params.append('status', status);
    
    return client.get<AccommodationListResponse>(`/accommodations?${params.toString()}`)
      .then(res => res.data);
  },
});

export const useCreateAccommodation = createMutation({
  mutationFn: async (data: CreateAccommodationRequest) => {
    const response = await client.post<Accommodation>('/accommodations', data);
    return response.data;
  },
  onSuccess: (newAccommodation, variables) => {
    queryClient.invalidateQueries(['accommodations', { tripId: variables.tripId }]);
    
    showToast({
      type: 'success',
      title: 'Accommodation Added',
      description: `${newAccommodation.name} booking confirmed`,
    });
  },
});
```

### Real-time Travel Updates
```typescript
// Real-time Travel Service
import { supabase } from '@/lib/supabase';
import { useQueryClient } from '@tanstack/react-query';

export function useTravelRealtime(tripId: string) {
  const queryClient = useQueryClient();
  
  useEffect(() => {
    if (!tripId) return;
    
    // Subscribe to flight updates
    const flightSubscription = supabase
      .channel(`trip-flights-${tripId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'flights',
        filter: `trip_id=eq.${tripId}`,
      }, (payload) => {
        handleFlightUpdate(payload, queryClient);
      })
      .subscribe();
    
    // Subscribe to transportation updates
    const transportSubscription = supabase
      .channel(`trip-transport-${tripId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'transportation',
        filter: `trip_id=eq.${tripId}`,
      }, (payload) => {
        handleTransportationUpdate(payload, queryClient);
      })
      .subscribe();
    
    // Subscribe to accommodation updates
    const accommodationSubscription = supabase
      .channel(`trip-accommodations-${tripId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'accommodations',
        filter: `trip_id=eq.${tripId}`,
      }, (payload) => {
        handleAccommodationUpdate(payload, queryClient);
      })
      .subscribe();
    
    return () => {
      flightSubscription.unsubscribe();
      transportSubscription.unsubscribe();
      accommodationSubscription.unsubscribe();
    };
  }, [tripId, queryClient]);
}

function handleFlightUpdate(payload: any, queryClient: QueryClient) {
  const { eventType, new: newFlight, old: oldFlight } = payload;
  
  switch (eventType) {
    case 'INSERT':
      // Add new flight to cache
      queryClient.setQueryData(
        ['flights', { tripId: newFlight.trip_id }],
        (old: FlightListResponse | undefined) => ({
          ...old,
          data: {
            flights: [...(old?.data.flights || []), newFlight],
            pagination: {
              ...old?.data.pagination,
              total: (old?.data.pagination.total || 0) + 1,
            },
          },
        })
      );
      
      showToast({
        type: 'info',
        title: 'Flight Added',
        description: `New flight ${newFlight.airline} ${newFlight.flight_number}`,
      });
      break;
      
    case 'UPDATE':
      // Update flight in cache
      queryClient.setQueryData(
        ['flights', { tripId: newFlight.trip_id }],
        (old: FlightListResponse | undefined) => ({
          ...old,
          data: {
            ...old?.data,
            flights: old?.data.flights.map(flight =>
              flight.id === newFlight.id ? newFlight : flight
            ) || [],
          },
        })
      );
      
      // Check for status changes
      if (oldFlight.status !== newFlight.status) {
        const statusMessage = getFlightStatusMessage(newFlight.status);
        showToast({
          type: getStatusToastType(newFlight.status),
          title: 'Flight Status Updated',
          description: `${newFlight.airline} ${newFlight.flight_number}: ${statusMessage}`,
        });
      }
      break;
      
    case 'DELETE':
      // Remove flight from cache
      queryClient.setQueryData(
        ['flights', { tripId: oldFlight.trip_id }],
        (old: FlightListResponse | undefined) => ({
          ...old,
          data: {
            ...old?.data,
            flights: old?.data.flights.filter(flight =>
              flight.id !== oldFlight.id
            ) || [],
          },
        })
      );
      break;
  }
}

function getFlightStatusMessage(status: string): string {
  switch (status) {
    case 'SCHEDULED': return 'On time';
    case 'DELAYED': return 'Delayed';
    case 'CANCELLED': return 'Cancelled';
    case 'BOARDING': return 'Now boarding';
    case 'DEPARTED': return 'Departed';
    case 'ARRIVED': return 'Arrived';
    case 'DIVERTED': return 'Diverted';
    default: return status;
  }
}
```

### Travel Form Components
```typescript
// Travel Booking Forms
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

const FlightSchema = z.object({
  airline: z.string().min(1, 'Airline is required'),
  flightNumber: z.string()
    .regex(/^[A-Z0-9]{2,8}$/, 'Invalid flight number format'),
  departureAirport: z.string()
    .regex(/^[A-Z]{3,4}$/, 'Invalid airport code'),
  arrivalAirport: z.string()
    .regex(/^[A-Z]{3,4}$/, 'Invalid airport code'),
  departureTime: z.string()
    .refine((val) => !isNaN(Date.parse(val)), 'Invalid departure time'),
  arrivalTime: z.string()
    .refine((val) => !isNaN(Date.parse(val)), 'Invalid arrival time'),
  cost: z.number().min(0, 'Cost must be positive').optional(),
  currency: z.string().length(3, 'Invalid currency code').optional(),
}).refine(
  (data) => new Date(data.arrivalTime) > new Date(data.departureTime),
  {
    message: 'Arrival time must be after departure time',
    path: ['arrivalTime'],
  }
);

export function FlightForm({ 
  tripId, 
  flight, 
  onSuccess, 
  onCancel 
}: FlightFormProps) {
  const { mutate: createFlight, isLoading: creating } = useCreateFlight();
  const { mutate: updateFlight, isLoading: updating } = useUpdateFlight();
  
  const form = useForm<z.infer<typeof FlightSchema>>({
    resolver: zodResolver(FlightSchema),
    defaultValues: flight || {
      airline: '',
      flightNumber: '',
      departureAirport: '',
      arrivalAirport: '',
      departureTime: '',
      arrivalTime: '',
    },
  });
  
  const isLoading = creating || updating;
  const isEditing = !!flight;
  
  const onSubmit = (data: z.infer<typeof FlightSchema>) => {
    const flightData = {
      ...data,
      tripId,
      departureTime: new Date(data.departureTime).toISOString(),
      arrivalTime: new Date(data.arrivalTime).toISOString(),
    };
    
    if (isEditing) {
      updateFlight(
        { id: flight.id, data: flightData },
        { onSuccess }
      );
    } else {
      createFlight(flightData, { onSuccess });
    }
  };
  
  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <FormField
            control={form.control}
            name="airline"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Airline</FormLabel>
                <FormControl>
                  <Input placeholder="e.g. American Airlines" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          
          <FormField
            control={form.control}
            name="flightNumber"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Flight Number</FormLabel>
                <FormControl>
                  <Input 
                    placeholder="e.g. AA123" 
                    {...field}
                    onChange={(e) => field.onChange(e.target.value.toUpperCase())}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        
        <div className="grid grid-cols-2 gap-4">
          <FormField
            control={form.control}
            name="departureAirport"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Departure Airport</FormLabel>
                <FormControl>
                  <AirportInput {...field} placeholder="e.g. JFK" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          
          <FormField
            control={form.control}
            name="arrivalAirport"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Arrival Airport</FormLabel>
                <FormControl>
                  <AirportInput {...field} placeholder="e.g. LAX" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        
        <div className="grid grid-cols-2 gap-4">
          <FormField
            control={form.control}
            name="departureTime"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Departure Time</FormLabel>
                <FormControl>
                  <DateTimePicker {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          
          <FormField
            control={form.control}
            name="arrivalTime"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Arrival Time</FormLabel>
                <FormControl>
                  <DateTimePicker {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        
        <div className="flex gap-4">
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={isLoading}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={isLoading}>
            {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {isEditing ? 'Update Flight' : 'Add Flight'}
          </Button>
        </div>
      </form>
    </Form>
  );
}
```

### Travel Component Library
```typescript
// Flight Card Component
export function FlightCard({ flight, onEdit, onDelete }: FlightCardProps) {
  const { mutate: deleteFlight, isLoading: deleting } = useDeleteFlight();
  
  const handleDelete = () => {
    Alert.alert(
      'Delete Flight',
      `Remove ${flight.airline} ${flight.flightNumber}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => deleteFlight(flight.id),
        },
      ]
    );
  };
  
  const statusColor = {
    SCHEDULED: 'bg-blue-100 text-blue-800',
    DELAYED: 'bg-yellow-100 text-yellow-800',
    CANCELLED: 'bg-red-100 text-red-800',
    BOARDING: 'bg-green-100 text-green-800',
    DEPARTED: 'bg-gray-100 text-gray-800',
    ARRIVED: 'bg-green-100 text-green-800',
    DIVERTED: 'bg-orange-100 text-orange-800',
  }[flight.status] || 'bg-gray-100 text-gray-800';
  
  return (
    <Card className="mb-4">
      <CardContent className="p-4">
        <div className="flex justify-between items-start mb-3">
          <div className="flex items-center gap-2">
            <Plane className="h-5 w-5 text-blue-600" />
            <Text className="font-semibold text-lg">
              {flight.airline} {flight.flightNumber}
            </Text>
          </div>
          <Badge className={statusColor}>
            {flight.status}
          </Badge>
        </div>
        
        <div className="flex justify-between items-center mb-3">
          <div className="flex-1">
            <Text className="font-medium text-lg">{flight.departureAirport}</Text>
            <Text className="text-sm text-gray-600">
              {format(new Date(flight.departureTime), 'MMM d, h:mm a')}
            </Text>
            {flight.departureTerminal && (
              <Text className="text-xs text-gray-500">
                Terminal {flight.departureTerminal}
                {flight.departureGate && `, Gate ${flight.departureGate}`}
              </Text>
            )}
          </div>
          
          <div className="mx-4">
            <ArrowRight className="h-4 w-4 text-gray-400" />
          </div>
          
          <div className="flex-1 text-right">
            <Text className="font-medium text-lg">{flight.arrivalAirport}</Text>
            <Text className="text-sm text-gray-600">
              {format(new Date(flight.arrivalTime), 'MMM d, h:mm a')}
            </Text>
            {flight.arrivalTerminal && (
              <Text className="text-xs text-gray-500">
                Terminal {flight.arrivalTerminal}
                {flight.arrivalGate && `, Gate ${flight.arrivalGate}`}
              </Text>
            )}
          </div>
        </div>
        
        {flight.seatNumber && (
          <div className="mb-3">
            <Text className="text-sm text-gray-600">
              Seat: <Text className="font-medium">{flight.seatNumber}</Text>
            </Text>
          </div>
        )}
        
        {flight.cost && flight.currency && (
          <div className="mb-3">
            <Text className="text-sm text-gray-600">
              Cost: <Text className="font-medium">
                {flight.currency} {flight.cost.toLocaleString()}
              </Text>
            </Text>
          </div>
        )}
        
        <div className="flex gap-2 pt-2 border-t">
          <Button
            variant="outline"
            size="sm"
            onPress={onEdit}
            disabled={deleting}
          >
            <Edit2 className="h-4 w-4 mr-1" />
            Edit
          </Button>
          
          <Button
            variant="outline"
            size="sm"
            onPress={handleDelete}
            disabled={deleting}
          >
            {deleting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}
          </Button>
          
          {flight.boardingPassUrl && (
            <Button
              variant="outline"
              size="sm"
              onPress={() => Linking.openURL(flight.boardingPassUrl)}
            >
              <Download className="h-4 w-4 mr-1" />
              Boarding Pass
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

// Travel Timeline Component
export function TravelTimeline({ tripId }: { tripId: string }) {
  const { data: flights } = useFlights({ tripId });
  const { data: transportation } = useTransportation({ tripId });
  const { data: accommodations } = useAccommodations({ tripId });
  
  // Combine and sort all travel items by date
  const timelineItems = useMemo(() => {
    const items: TravelTimelineItem[] = [];
    
    flights?.data.flights.forEach(flight => {
      items.push({
        id: flight.id,
        type: 'flight',
        title: `${flight.airline} ${flight.flightNumber}`,
        subtitle: `${flight.departureAirport} → ${flight.arrivalAirport}`,
        datetime: flight.departureTime,
        status: flight.status,
        data: flight,
      });
    });
    
    transportation?.data.transportation.forEach(transport => {
      items.push({
        id: transport.id,
        type: 'transportation',
        title: transport.serviceName || transport.type,
        subtitle: `${transport.departureLocation} → ${transport.arrivalLocation}`,
        datetime: transport.departureTime,
        status: transport.status,
        data: transport,
      });
    });
    
    accommodations?.data.accommodations.forEach(accommodation => {
      items.push({
        id: accommodation.id,
        type: 'accommodation',
        title: accommodation.name,
        subtitle: accommodation.city,
        datetime: accommodation.checkInDate,
        status: accommodation.status,
        data: accommodation,
      });
    });
    
    return items.sort((a, b) => 
      new Date(a.datetime).getTime() - new Date(b.datetime).getTime()
    );
  }, [flights, transportation, accommodations]);
  
  return (
    <ScrollView className="flex-1">
      {timelineItems.map((item, index) => (
        <TimelineItem
          key={item.id}
          item={item}
          isLast={index === timelineItems.length - 1}
        />
      ))}
    </ScrollView>
  );
}
```

### Offline Travel Data Support
```typescript
// Extended Offline Storage for Travel Logistics
export class TravelOfflineStorage extends OfflineStorage {
  async createTravelTables() {
    await this.db.transaction((tx) => {
      // Flights table
      tx.executeSql(`
        CREATE TABLE IF NOT EXISTS flights (
          id TEXT PRIMARY KEY,
          trip_id TEXT NOT NULL,
          airline TEXT NOT NULL,
          flight_number TEXT NOT NULL,
          departure_airport TEXT NOT NULL,
          arrival_airport TEXT NOT NULL,
          departure_time TEXT NOT NULL,
          arrival_time TEXT NOT NULL,
          status TEXT DEFAULT 'SCHEDULED',
          cost REAL,
          currency TEXT,
          data TEXT NOT NULL,
          synced INTEGER DEFAULT 0,
          modified_at INTEGER NOT NULL,
          FOREIGN KEY (trip_id) REFERENCES trips (id)
        )
      `);
      
      // Transportation table
      tx.executeSql(`
        CREATE TABLE IF NOT EXISTS transportation (
          id TEXT PRIMARY KEY,
          trip_id TEXT NOT NULL,
          type TEXT NOT NULL,
          provider TEXT,
          departure_location TEXT NOT NULL,
          arrival_location TEXT NOT NULL,
          departure_time TEXT NOT NULL,
          arrival_time TEXT NOT NULL,
          status TEXT DEFAULT 'BOOKED',
          cost REAL,
          currency TEXT,
          data TEXT NOT NULL,
          synced INTEGER DEFAULT 0,
          modified_at INTEGER NOT NULL,
          FOREIGN KEY (trip_id) REFERENCES trips (id)
        )
      `);
      
      // Accommodations table
      tx.executeSql(`
        CREATE TABLE IF NOT EXISTS accommodations (
          id TEXT PRIMARY KEY,
          trip_id TEXT NOT NULL,
          name TEXT NOT NULL,
          type TEXT NOT NULL,
          city TEXT NOT NULL,
          check_in_date TEXT NOT NULL,
          check_out_date TEXT NOT NULL,
          status TEXT DEFAULT 'BOOKED',
          cost_per_night REAL,
          total_cost REAL,
          currency TEXT,
          data TEXT NOT NULL,
          synced INTEGER DEFAULT 0,
          modified_at INTEGER NOT NULL,
          FOREIGN KEY (trip_id) REFERENCES trips (id)
        )
      `);
    });
  }
  
  async saveFlightOffline(flight: Flight, synced: boolean = false) {
    await this.db.transaction((tx) => {
      tx.executeSql(
        `INSERT OR REPLACE INTO flights 
         (id, trip_id, airline, flight_number, departure_airport, arrival_airport,
          departure_time, arrival_time, status, cost, currency, data, synced, modified_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          flight.id,
          flight.tripId,
          flight.airline,
          flight.flightNumber,
          flight.departureAirport,
          flight.arrivalAirport,
          flight.departureTime,
          flight.arrivalTime,
          flight.status,
          flight.cost,
          flight.currency,
          JSON.stringify(flight),
          synced ? 1 : 0,
          Date.now()
        ]
      );
    });
  }
  
  async getOfflineFlights(tripId: string): Promise<Flight[]> {
    return new Promise((resolve, reject) => {
      this.db.transaction((tx) => {
        tx.executeSql(
          'SELECT data FROM flights WHERE trip_id = ? ORDER BY departure_time ASC',
          [tripId],
          (_, result) => {
            const flights = [];
            for (let i = 0; i < result.rows.length; i++) {
              flights.push(JSON.parse(result.rows.item(i).data));
            }
            resolve(flights);
          },
          (_, error) => {
            reject(error);
            return false;
          }
        );
      });
    });
  }
}
```

## 11.10 App Updates

### Over-the-Air Updates
```typescript
// OTA Update Service
import * as Updates from 'expo-updates';

export class UpdateService {
  private updateCheckInterval: NodeJS.Timeout | null = null;
  
  async initialize() {
    // Check for updates on app start
    await this.checkForUpdates();
    
    // Set up periodic checks
    this.updateCheckInterval = setInterval(
      () => this.checkForUpdates(),
      3600000 // Check every hour
    );
    
    // Listen for update events
    Updates.addListener(this.handleUpdateEvent);
  }
  
  async checkForUpdates(showUI: boolean = false) {
    if (__DEV__) {
      console.log('Updates are disabled in development');
      return;
    }
    
    try {
      const update = await Updates.checkForUpdateAsync();
      
      if (update.isAvailable) {
        if (showUI) {
          await this.promptUserForUpdate(update);
        } else {
          await this.downloadUpdate();
        }
      }
    } catch (error) {
      console.error('Error checking for updates:', error);
    }
  }
  
  private async downloadUpdate() {
    try {
      await Updates.fetchUpdateAsync();
      
      // Schedule reload for next app restart
      await Updates.scheduleReloadAsync();
      
      analytics.logEvent('update_downloaded', {
        version: Updates.updateId,
      });
    } catch (error) {
      console.error('Error downloading update:', error);
    }
  }
  
  private async promptUserForUpdate(update: Updates.UpdateCheckResult) {
    Alert.alert(
      'Update Available',
      'A new version of the app is available. Would you like to update now?',
      [
        {
          text: 'Later',
          style: 'cancel',
          onPress: () => {
            analytics.logEvent('update_postponed');
          },
        },
        {
          text: 'Update',
          onPress: async () => {
            await this.downloadUpdate();
            await Updates.reloadAsync();
          },
        },
      ]
    );
  }
  
  private handleUpdateEvent = (event: Updates.UpdateEvent) => {
    if (event.type === Updates.UpdateEventType.ERROR) {
      console.error('Update error:', event.message);
      
      analytics.logEvent('update_error', {
        message: event.message,
      });
    } else if (event.type === Updates.UpdateEventType.NO_UPDATE_AVAILABLE) {
      console.log('No update available');
    } else if (event.type === Updates.UpdateEventType.UPDATE_AVAILABLE) {
      console.log('Update available');
    }
  };
  
  cleanup() {
    if (this.updateCheckInterval) {
      clearInterval(this.updateCheckInterval);
    }
    
    Updates.removeAllListeners();
  }
}
```

## 11.10 Analytics & Crash Reporting

### Mobile Analytics
```typescript
// Analytics Service
import analytics from '@react-native-firebase/analytics';
import crashlytics from '@react-native-firebase/crashlytics';
import { useEffect } from 'react';

export class MobileAnalytics {
  async initialize() {
    // Enable analytics collection
    await analytics().setAnalyticsCollectionEnabled(true);
    
    // Set user properties
    const user = useAuthStore.getState().user;
    if (user) {
      await this.setUser(user);
    }
    
    // Enable crash reporting
    await crashlytics().setCrashlyticsCollectionEnabled(true);
  }
  
  async setUser(user: User) {
    await analytics().setUserId(user.id);
    await analytics().setUserProperties({
      account_type: user.accountType,
      created_at: user.createdAt.toISOString(),
    });
    
    await crashlytics().setUserId(user.id);
    await crashlytics().setAttributes({
      email: user.email,
      accountType: user.accountType,
    });
  }
  
  async trackScreen(screenName: string, screenClass?: string) {
    await analytics().logScreenView({
      screen_name: screenName,
      screen_class: screenClass || screenName,
    });
  }
  
  async trackEvent(eventName: string, parameters?: Record<string, any>) {
    await analytics().logEvent(eventName, parameters);
  }
  
  async trackError(error: Error, context?: Record<string, any>) {
    await crashlytics().recordError(error, error.message);
    
    if (context) {
      await crashlytics().log(JSON.stringify(context));
    }
    
    await analytics().logEvent('app_error', {
      error_message: error.message,
      error_stack: error.stack,
      ...context,
    });
  }
  
  async trackRevenue(amount: number, currency: string, itemId?: string) {
    await analytics().logPurchase({
      value: amount,
      currency,
      items: itemId ? [{ item_id: itemId }] : undefined,
    });
  }
}

// Analytics Hook
export function useAnalytics() {
  const analytics = new MobileAnalytics();
  
  useEffect(() => {
    analytics.initialize();
  }, []);
  
  return {
    trackScreen: analytics.trackScreen.bind(analytics),
    trackEvent: analytics.trackEvent.bind(analytics),
    trackError: analytics.trackError.bind(analytics),
    trackRevenue: analytics.trackRevenue.bind(analytics),
  };
}

// Screen Tracking Hook
export function useScreenTracking(screenName: string) {
  const { trackScreen } = useAnalytics();
  
  useFocusEffect(
    useCallback(() => {
      trackScreen(screenName);
    }, [screenName, trackScreen])
  );
}
```