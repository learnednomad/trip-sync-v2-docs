# Section 6: Testing Strategy

## 6.1 Testing Philosophy

### Testing Pyramid
```yaml
unit_tests: 60%
  - Fast execution (<100ms per test)
  - Isolated components
  - No external dependencies
  - High code coverage (>80%)

integration_tests: 30%
  - API endpoint testing
  - Database integration
  - Service communication
  - Medium execution time (100ms-1s)

e2e_tests: 10%
  - Critical user journeys
  - Full system validation
  - Cross-browser testing
  - Slow execution (>1s per test)
```

### Testing Principles
```typescript
const testingPrinciples = {
  // FIRST Principles
  fast: "Tests execute quickly for rapid feedback",
  independent: "Tests don't depend on each other",
  repeatable: "Same results every time",
  selfValidating: "Clear pass/fail without manual inspection",
  thorough: "Cover all critical paths and edge cases",
  
  // Additional Principles
  maintainable: "Easy to understand and modify",
  deterministic: "No flaky tests or random failures",
  isolated: "Mock external dependencies",
  documented: "Clear test names and descriptions"
};
```

## 6.2 Frontend Testing

### Unit Testing with Jest & React Testing Library
```typescript
// Component Testing Example
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { ExpenseForm } from '@/components/ExpenseForm';

describe('ExpenseForm', () => {
  const mockOnSubmit = jest.fn();
  
  beforeEach(() => {
    jest.clearAllMocks();
  });
  
  it('should render all required fields', () => {
    render(<ExpenseForm onSubmit={mockOnSubmit} />);
    
    expect(screen.getByLabelText('Title')).toBeTruthy();
    expect(screen.getByLabelText('Amount')).toBeTruthy();
    expect(screen.getByLabelText('Category')).toBeTruthy();
    expect(screen.getByLabelText('Date')).toBeTruthy();
  });
  
  it('should validate required fields', async () => {
    render(<ExpenseForm onSubmit={mockOnSubmit} />);
    
    const submitButton = screen.getByText('Add Expense');
    fireEvent.press(submitButton);
    
    await waitFor(() => {
      expect(screen.getByText('Title is required')).toBeTruthy();
      expect(screen.getByText('Amount is required')).toBeTruthy();
    });
    
    expect(mockOnSubmit).not.toHaveBeenCalled();
  });
  
  it('should submit valid form data', async () => {
    render(<ExpenseForm onSubmit={mockOnSubmit} />);
    
    fireEvent.changeText(screen.getByLabelText('Title'), 'Hotel');
    fireEvent.changeText(screen.getByLabelText('Amount'), '150.00');
    fireEvent.press(screen.getByText('Accommodation'));
    
    const submitButton = screen.getByText('Add Expense');
    fireEvent.press(submitButton);
    
    await waitFor(() => {
      expect(mockOnSubmit).toHaveBeenCalledWith({
        title: 'Hotel',
        amount: 150.00,
        category: 'accommodation',
        date: expect.any(Date)
      });
    });
  });
});
```

### Hook Testing
```typescript
import { renderHook, act } from '@testing-library/react-hooks';
import { useExpenseCalculator } from '@/hooks/useExpenseCalculator';

describe('useExpenseCalculator', () => {
  it('should calculate equal splits correctly', () => {
    const { result } = renderHook(() => 
      useExpenseCalculator({
        amount: 150,
        participants: ['user1', 'user2', 'user3'],
        splitType: 'equal'
      })
    );
    
    expect(result.current.splits).toEqual([
      { userId: 'user1', amount: 50 },
      { userId: 'user2', amount: 50 },
      { userId: 'user3', amount: 50 }
    ]);
  });
  
  it('should calculate percentage splits correctly', () => {
    const { result } = renderHook(() => 
      useExpenseCalculator({
        amount: 200,
        participants: ['user1', 'user2'],
        splitType: 'percentage',
        percentages: { user1: 70, user2: 30 }
      })
    );
    
    expect(result.current.splits).toEqual([
      { userId: 'user1', amount: 140 },
      { userId: 'user2', amount: 60 }
    ]);
  });
});
```

### Navigation Testing
```typescript
import { NavigationContainer } from '@react-navigation/native';
import { render, fireEvent } from '@testing-library/react-native';
import { AppNavigator } from '@/navigation/AppNavigator';

describe('AppNavigator', () => {
  it('should navigate to trip details', async () => {
    const component = render(
      <NavigationContainer>
        <AppNavigator />
      </NavigationContainer>
    );
    
    // Navigate to trips list
    const tripsTab = component.getByTestId('tab-trips');
    fireEvent.press(tripsTab);
    
    // Click on a trip
    const tripCard = await component.findByTestId('trip-card-1');
    fireEvent.press(tripCard);
    
    // Verify navigation
    expect(component.getByTestId('trip-details-screen')).toBeTruthy();
  });
});
```

## 6.3 Backend Testing

### Unit Testing with Jest
```typescript
// Service Testing
import { ExpenseService } from '@/services/ExpenseService';
import { PrismaClient } from '@prisma/client';

jest.mock('@prisma/client');

describe('ExpenseService', () => {
  let service: ExpenseService;
  let mockPrisma: jest.Mocked<PrismaClient>;
  
  beforeEach(() => {
    mockPrisma = new PrismaClient() as jest.Mocked<PrismaClient>;
    service = new ExpenseService(mockPrisma);
  });
  
  describe('createExpense', () => {
    it('should create expense with equal splits', async () => {
      const expenseData = {
        title: 'Dinner',
        amount: 90,
        tripId: 'trip_123',
        paidBy: 'user_1',
        participants: ['user_1', 'user_2', 'user_3'],
        splitType: 'equal' as const
      };
      
      mockPrisma.expense.create.mockResolvedValue({
        id: 'exp_123',
        ...expenseData,
        splits: [
          { userId: 'user_1', amount: 30 },
          { userId: 'user_2', amount: 30 },
          { userId: 'user_3', amount: 30 }
        ]
      });
      
      const result = await service.createExpense(expenseData);
      
      expect(result).toMatchObject({
        id: 'exp_123',
        title: 'Dinner',
        amount: 90
      });
      
      expect(mockPrisma.expense.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          title: 'Dinner',
          amount: 90
        })
      });
    });
  });
});
```

### API Integration Testing
```typescript
import request from 'supertest';
import { app } from '@/app';
import { setupTestDatabase, teardownTestDatabase } from '@/test/utils';

describe('Expense API', () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });
  
  afterAll(async () => {
    await teardownTestDatabase();
  });
  
  describe('POST /api/v1/trips/:tripId/expenses', () => {
    it('should create expense with authentication', async () => {
      const token = await getAuthToken();
      
      const response = await request(app)
        .post('/api/v1/trips/trip_123/expenses')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Hotel',
          amount: 200,
          category: 'accommodation',
          date: '2024-07-05',
          splitType: 'equal',
          participants: ['user_1', 'user_2']
        });
      
      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({
        id: expect.any(String),
        title: 'Hotel',
        amount: 200,
        splits: expect.arrayContaining([
          expect.objectContaining({ amount: 100 })
        ])
      });
    });
    
    it('should reject unauthenticated requests', async () => {
      const response = await request(app)
        .post('/api/v1/trips/trip_123/expenses')
        .send({ title: 'Hotel' });
      
      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('UNAUTHORIZED');
    });
  });
});
```

### Database Testing
```typescript
import { PrismaClient } from '@prisma/client';
import { TripRepository } from '@/repositories/TripRepository';

describe('TripRepository', () => {
  let prisma: PrismaClient;
  let repository: TripRepository;
  
  beforeAll(async () => {
    prisma = new PrismaClient({
      datasources: { db: { url: process.env.TEST_DATABASE_URL } }
    });
    await prisma.$connect();
    repository = new TripRepository(prisma);
  });
  
  afterAll(async () => {
    await prisma.$disconnect();
  });
  
  beforeEach(async () => {
    await prisma.$executeRaw`TRUNCATE TABLE trips CASCADE`;
  });
  
  it('should create trip with participants', async () => {
    const trip = await repository.create({
      title: 'Europe Trip',
      startDate: new Date('2024-07-01'),
      endDate: new Date('2024-07-15'),
      currency: 'EUR',
      createdBy: 'user_123'
    });
    
    expect(trip).toMatchObject({
      id: expect.any(String),
      title: 'Europe Trip',
      currency: 'EUR'
    });
    
    // Verify in database
    const dbTrip = await prisma.trip.findUnique({
      where: { id: trip.id }
    });
    
    expect(dbTrip).toBeTruthy();
  });
});
```

## 6.4 End-to-End Testing

### Maestro Test Flows
```yaml
# login_flow.yaml
appId: com.tripsync.app
---
- launchApp
- assertVisible: "Welcome to Trip Sync"
- tapOn: "Sign In"
- inputText: "test@example.com"
- tapOn: "Password"
- inputText: "TestPassword123!"
- tapOn:
    text: "Sign In"
    index: 1
- assertVisible: "Your Trips"
```

### Critical User Journeys
```yaml
# create_trip_flow.yaml
appId: com.tripsync.app
---
- launchApp
- runFlow: login_flow.yaml
- tapOn: "Create Trip"
- inputText: "Summer Vacation 2024"
- tapOn: "Start Date"
- selectDate: "2024-07-01"
- tapOn: "End Date"
- selectDate: "2024-07-15"
- tapOn: "Currency"
- selectOption: "USD"
- tapOn: "Create"
- assertVisible: "Summer Vacation 2024"
- assertVisible: "No expenses yet"
```

### Cross-Platform Testing
```typescript
// Detox Configuration for React Native
describe('Trip Management E2E', () => {
  beforeAll(async () => {
    await device.launchApp();
  });
  
  beforeEach(async () => {
    await device.reloadReactNative();
  });
  
  it('should complete expense flow', async () => {
    // Login
    await element(by.id('email-input')).typeText('test@example.com');
    await element(by.id('password-input')).typeText('password');
    await element(by.id('login-button')).tap();
    
    // Navigate to trip
    await waitFor(element(by.id('trips-list')))
      .toBeVisible()
      .withTimeout(5000);
    await element(by.id('trip-card-0')).tap();
    
    // Add expense
    await element(by.id('add-expense-button')).tap();
    await element(by.id('expense-title')).typeText('Lunch');
    await element(by.id('expense-amount')).typeText('45.50');
    await element(by.id('expense-category-food')).tap();
    await element(by.id('save-expense-button')).tap();
    
    // Verify expense appears
    await expect(element(by.text('Lunch'))).toBeVisible();
    await expect(element(by.text('$45.50'))).toBeVisible();
  });
});
```

## 6.5 Performance Testing

### Load Testing with k6
```javascript
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate } from 'k6/metrics';

const errorRate = new Rate('errors');

export const options = {
  stages: [
    { duration: '2m', target: 100 }, // Ramp up
    { duration: '5m', target: 100 }, // Stay at 100 users
    { duration: '2m', target: 200 }, // Ramp up to 200
    { duration: '5m', target: 200 }, // Stay at 200 users
    { duration: '2m', target: 0 },   // Ramp down
  ],
  thresholds: {
    http_req_duration: ['p(95)<500'], // 95% of requests under 500ms
    errors: ['rate<0.01'], // Error rate under 1%
  },
};

export default function() {
  const BASE_URL = 'https://api.tripsync.com';
  
  // Login
  const loginRes = http.post(`${BASE_URL}/auth/login`, JSON.stringify({
    email: 'test@example.com',
    password: 'password'
  }), {
    headers: { 'Content-Type': 'application/json' }
  });
  
  check(loginRes, {
    'login successful': (r) => r.status === 200,
    'token received': (r) => r.json('tokens.accessToken') !== '',
  });
  
  errorRate.add(loginRes.status !== 200);
  
  const token = loginRes.json('tokens.accessToken');
  const headers = {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json'
  };
  
  // Get trips
  const tripsRes = http.get(`${BASE_URL}/trips`, { headers });
  check(tripsRes, {
    'trips retrieved': (r) => r.status === 200,
    'response time OK': (r) => r.timings.duration < 500,
  });
  
  sleep(1);
}
```

### Stress Testing
```javascript
export const options = {
  stages: [
    { duration: '2m', target: 500 },  // Ramp to 500 users
    { duration: '3m', target: 500 },  // Stay at 500
    { duration: '2m', target: 1000 }, // Spike to 1000
    { duration: '3m', target: 1000 }, // Stay at 1000
    { duration: '2m', target: 1500 }, // Push to breaking point
    { duration: '2m', target: 0 },    // Ramp down
  ],
  thresholds: {
    http_req_duration: ['p(99)<2000'], // 99% under 2s even under stress
    http_req_failed: ['rate<0.05'],    // Less than 5% failure rate
  },
};
```

## 6.6 Security Testing

### OWASP Security Testing
```typescript
// SQL Injection Testing
describe('SQL Injection Prevention', () => {
  it('should prevent SQL injection in search', async () => {
    const maliciousInput = "'; DROP TABLE users; --";
    
    const response = await request(app)
      .get('/api/v1/users/search')
      .query({ q: maliciousInput })
      .set('Authorization', `Bearer ${token}`);
    
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ users: [] });
    
    // Verify database integrity
    const users = await prisma.user.count();
    expect(users).toBeGreaterThan(0);
  });
});

// XSS Prevention Testing
describe('XSS Prevention', () => {
  it('should sanitize user input', async () => {
    const xssPayload = '<script>alert("XSS")</script>';
    
    const response = await request(app)
      .post('/api/v1/trips')
      .send({
        title: xssPayload,
        description: xssPayload
      })
      .set('Authorization', `Bearer ${token}`);
    
    expect(response.status).toBe(201);
    expect(response.body.title).not.toContain('<script>');
    expect(response.body.title).toBe('&lt;script&gt;alert("XSS")&lt;/script&gt;');
  });
});

// Authentication Testing
describe('Authentication Security', () => {
  it('should enforce JWT expiration', async () => {
    const expiredToken = generateExpiredToken();
    
    const response = await request(app)
      .get('/api/v1/trips')
      .set('Authorization', `Bearer ${expiredToken}`);
    
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_EXPIRED');
  });
  
  it('should prevent token replay attacks', async () => {
    const token = await getAuthToken();
    
    // Logout
    await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${token}`);
    
    // Try to use token after logout
    const response = await request(app)
      .get('/api/v1/trips')
      .set('Authorization', `Bearer ${token}`);
    
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_INVALID');
  });
});
```

### Penetration Testing
```yaml
# OWASP ZAP Configuration
zap_scan:
  target: https://api.tripsync.com
  scan_type: full
  authentication:
    type: json_based
    login_url: /auth/login
    username: test@example.com
    password: ${TEST_PASSWORD}
  
  active_scan:
    enabled: true
    policy: OWASP_Top_10_2021
    
  alerts:
    fail_on:
      - HIGH
      - CRITICAL
    ignore:
      - "Cookie Without SameSite Attribute" # Handled by browser
```

## 6.7 Accessibility Testing

### React Native Accessibility
```typescript
import { render } from '@testing-library/react-native';
import { axe, toHaveNoViolations } from 'jest-axe';

expect.extend(toHaveNoViolations);

describe('Accessibility Testing', () => {
  it('should have proper accessibility labels', () => {
    const { getByLabelText } = render(<ExpenseForm />);
    
    expect(getByLabelText('Expense title')).toBeTruthy();
    expect(getByLabelText('Amount in USD')).toBeTruthy();
    expect(getByLabelText('Select category')).toBeTruthy();
  });
  
  it('should support screen readers', async () => {
    const { container } = render(<TripCard trip={mockTrip} />);
    const results = await axe(container);
    
    expect(results).toHaveNoViolations();
  });
  
  it('should have proper focus management', () => {
    const { getByTestId } = render(<Modal visible={true} />);
    
    const closeButton = getByTestId('modal-close');
    expect(closeButton.props.accessibilityRole).toBe('button');
    expect(closeButton.props.accessibilityLabel).toBe('Close modal');
  });
});
```

## 6.8 Test Data Management

### Test Fixtures
```typescript
// fixtures/users.ts
export const testUsers = {
  organizer: {
    id: 'user_organizer',
    email: 'organizer@test.com',
    name: 'Test Organizer',
    role: 'organizer'
  },
  participant: {
    id: 'user_participant',
    email: 'participant@test.com',
    name: 'Test Participant',
    role: 'participant'
  },
  viewer: {
    id: 'user_viewer',
    email: 'viewer@test.com',
    name: 'Test Viewer',
    role: 'viewer'
  }
};

// fixtures/trips.ts
export const testTrips = {
  active: {
    id: 'trip_active',
    title: 'Active Trip',
    status: 'active',
    startDate: new Date('2024-07-01'),
    endDate: new Date('2024-07-15')
  },
  completed: {
    id: 'trip_completed',
    title: 'Completed Trip',
    status: 'completed',
    startDate: new Date('2024-01-01'),
    endDate: new Date('2024-01-15')
  }
};
```

### Database Seeding
```typescript
// seed/test-seed.ts
import { PrismaClient } from '@prisma/client';
import { testUsers, testTrips } from '../fixtures';

export async function seedTestDatabase(prisma: PrismaClient) {
  // Clear existing data
  await prisma.$transaction([
    prisma.expense.deleteMany(),
    prisma.trip.deleteMany(),
    prisma.user.deleteMany()
  ]);
  
  // Create test users
  await Promise.all(
    Object.values(testUsers).map(user =>
      prisma.user.create({ data: user })
    )
  );
  
  // Create test trips with participants
  await Promise.all(
    Object.values(testTrips).map(trip =>
      prisma.trip.create({
        data: {
          ...trip,
          participants: {
            create: [
              { userId: testUsers.organizer.id, role: 'organizer' },
              { userId: testUsers.participant.id, role: 'participant' }
            ]
          }
        }
      })
    )
  );
}
```

## 6.9 Continuous Testing

### CI/CD Pipeline Testing
```yaml
# .github/workflows/test.yml
name: Test Suite

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]

jobs:
  unit-tests:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: '18'
          cache: 'pnpm'
      
      - run: pnpm install
      - run: pnpm test:unit
      - run: pnpm test:coverage
      
      - uses: codecov/codecov-action@v3
        with:
          files: ./coverage/lcov.info
          fail_ci_if_error: true

  integration-tests:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:15
        env:
          POSTGRES_PASSWORD: test
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
          
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
      
      - run: pnpm install
      - run: pnpm prisma migrate deploy
      - run: pnpm test:integration
      
  e2e-tests:
    runs-on: macos-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
      
      - run: pnpm install
      - run: pnpm build:ios
      - run: pnpm e2e:ios
```

### Test Reporting
```typescript
// jest.config.js
module.exports = {
  coverageThreshold: {
    global: {
      branches: 80,
      functions: 80,
      lines: 80,
      statements: 80
    }
  },
  coverageReporters: ['text', 'lcov', 'html'],
  reporters: [
    'default',
    ['jest-junit', {
      outputDirectory: 'test-results',
      outputName: 'junit.xml'
    }],
    ['jest-html-reporter', {
      pageTitle: 'Trip Sync Test Report',
      outputPath: 'test-results/test-report.html'
    }]
  ]
};
```

## 6.10 Test Automation & Monitoring

### Automated Test Execution
```yaml
# Scheduled test runs
automated_testing:
  smoke_tests:
    schedule: "*/15 * * * *" # Every 15 minutes
    environments: [production, staging]
    
  regression_tests:
    schedule: "0 2 * * *" # Daily at 2 AM
    environments: [staging]
    
  performance_tests:
    schedule: "0 4 * * 0" # Weekly on Sunday
    environments: [staging]
    
  security_scan:
    schedule: "0 3 * * 1" # Weekly on Monday
    environments: [staging, production]
```

### Test Metrics Dashboard
```typescript
interface TestMetrics {
  coverage: {
    lines: number;
    branches: number;
    functions: number;
    statements: number;
  };
  execution: {
    total: number;
    passed: number;
    failed: number;
    skipped: number;
    duration: number;
  };
  trends: {
    coverageTrend: number[]; // Last 30 days
    failureRate: number[];   // Last 30 days
    executionTime: number[];  // Last 30 days
  };
  flaky: {
    tests: string[];
    failureRate: Record<string, number>;
  };
}
```

## 6.11 Travel Logistics Testing

### Flight Management Testing
```typescript
// Flight Form Component Testing
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { FlightForm } from '@/components/travel/FlightForm';

describe('FlightForm', () => {
  const mockOnSubmit = jest.fn();
  
  beforeEach(() => {
    jest.clearAllMocks();
  });
  
  it('should render all flight form fields', () => {
    render(<FlightForm onSubmit={mockOnSubmit} />);
    
    expect(screen.getByLabelText('Airline')).toBeTruthy();
    expect(screen.getByLabelText('Flight Number')).toBeTruthy();
    expect(screen.getByLabelText('Departure Airport')).toBeTruthy();
    expect(screen.getByLabelText('Arrival Airport')).toBeTruthy();
    expect(screen.getByLabelText('Departure Time')).toBeTruthy();
    expect(screen.getByLabelText('Arrival Time')).toBeTruthy();
  });
  
  it('should validate IATA airport codes', async () => {
    render(<FlightForm onSubmit={mockOnSubmit} />);
    
    fireEvent.changeText(screen.getByLabelText('Departure Airport'), 'INVALID');
    fireEvent.press(screen.getByText('Add Flight'));
    
    await waitFor(() => {
      expect(screen.getByText('Invalid IATA airport code')).toBeTruthy();
    });
    
    expect(mockOnSubmit).not.toHaveBeenCalled();
  });
  
  it('should validate flight number format', async () => {
    render(<FlightForm onSubmit={mockOnSubmit} />);
    
    fireEvent.changeText(screen.getByLabelText('Flight Number'), '123');
    fireEvent.press(screen.getByText('Add Flight'));
    
    await waitFor(() => {
      expect(screen.getByText('Invalid flight number format')).toBeTruthy();
    });
  });
  
  it('should validate departure time before arrival time', async () => {
    render(<FlightForm onSubmit={mockOnSubmit} />);
    
    fireEvent.changeText(screen.getByLabelText('Departure Time'), '2024-07-15T18:00:00Z');
    fireEvent.changeText(screen.getByLabelText('Arrival Time'), '2024-07-15T16:00:00Z');
    fireEvent.press(screen.getByText('Add Flight'));
    
    await waitFor(() => {
      expect(screen.getByText('Arrival must be after departure')).toBeTruthy();
    });
  });
  
  it('should submit valid flight data', async () => {
    render(<FlightForm onSubmit={mockOnSubmit} />);
    
    fireEvent.changeText(screen.getByLabelText('Airline'), 'American Airlines');
    fireEvent.changeText(screen.getByLabelText('Flight Number'), 'AA123');
    fireEvent.changeText(screen.getByLabelText('Departure Airport'), 'JFK');
    fireEvent.changeText(screen.getByLabelText('Arrival Airport'), 'LAX');
    fireEvent.changeText(screen.getByLabelText('Departure Time'), '2024-07-15T08:00:00Z');
    fireEvent.changeText(screen.getByLabelText('Arrival Time'), '2024-07-15T17:30:00Z');
    
    fireEvent.press(screen.getByText('Add Flight'));
    
    await waitFor(() => {
      expect(mockOnSubmit).toHaveBeenCalledWith({
        airline: 'American Airlines',
        flightNumber: 'AA123',
        departureAirport: 'JFK',
        arrivalAirport: 'LAX',
        departureTime: '2024-07-15T08:00:00Z',
        arrivalTime: '2024-07-15T17:30:00Z'
      });
    });
  });
});

// Flight API Hook Testing  
import { renderHook, act } from '@testing-library/react-hooks';
import { useFlights, useCreateFlight } from '@/api/travel/use-flights';
import { ApiProvider } from '@/api/common/api-provider';

const wrapper = ({ children }) => <ApiProvider>{children}</ApiProvider>;

describe('useFlights', () => {
  it('should fetch flights for a trip', async () => {
    const { result, waitForNextUpdate } = renderHook(
      () => useFlights({ tripId: 'trip_123' }),
      { wrapper }
    );
    
    expect(result.current.isLoading).toBe(true);
    
    await waitForNextUpdate();
    
    expect(result.current.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: expect.any(String),
          flightNumber: expect.any(String),
          departureAirport: expect.any(String),
          arrivalAirport: expect.any(String)
        })
      ])
    );
  });
});

describe('useCreateFlight', () => {
  it('should create flight and invalidate cache', async () => {
    const { result } = renderHook(() => useCreateFlight(), { wrapper });
    
    const flightData = {
      tripId: 'trip_123',
      airline: 'Delta',
      flightNumber: 'DL456',
      departureAirport: 'JFK',
      arrivalAirport: 'LAX',
      departureTime: '2024-07-15T08:00:00Z',
      arrivalTime: '2024-07-15T17:30:00Z'
    };
    
    await act(async () => {
      await result.current.mutateAsync(flightData);
    });
    
    expect(result.current.isSuccess).toBe(true);
    // Verify cache invalidation triggered
  });
});
```

### Transportation Testing
```typescript
// Transportation Service Testing
import { TransportationService } from '@/services/TransportationService';
import { PrismaClient } from '@prisma/client';

jest.mock('@prisma/client');

describe('TransportationService', () => {
  let service: TransportationService;
  let mockPrisma: jest.Mocked<PrismaClient>;
  
  beforeEach(() => {
    mockPrisma = new PrismaClient() as jest.Mocked<PrismaClient>;
    service = new TransportationService(mockPrisma);
  });
  
  describe('createTransportation', () => {
    it('should create train booking with duration calculation', async () => {
      const transportData = {
        tripId: 'trip_123',
        type: 'TRAIN' as const,
        provider: 'Amtrak',
        departureLocation: 'New York Penn Station',
        arrivalLocation: 'Boston South Station',
        departureTime: '2024-07-15T14:30:00Z',
        arrivalTime: '2024-07-15T18:45:00Z',
        cost: 89.00,
        currency: 'USD'
      };
      
      mockPrisma.transportation.create.mockResolvedValue({
        id: 'trans_123',
        ...transportData,
        duration: 255, // minutes calculated automatically
        status: 'BOOKED'
      });
      
      const result = await service.createTransportation(transportData);
      
      expect(result.duration).toBe(255);
      expect(result.status).toBe('BOOKED');
      
      expect(mockPrisma.transportation.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          type: 'TRAIN',
          provider: 'Amtrak',
          duration: 255
        })
      });
    });
  });
  
  it('should validate transport type enum', async () => {
    const invalidData = {
      type: 'INVALID_TYPE',
      tripId: 'trip_123'
    };
    
    await expect(service.createTransportation(invalidData))
      .rejects.toThrow('Invalid transportation type');
  });
});
```

### Accommodation Testing
```typescript
// Accommodation API Integration Testing
import request from 'supertest';
import { app } from '@/app';
import { setupTestDatabase, teardownTestDatabase } from '@/test/utils';

describe('Accommodation API', () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });
  
  afterAll(async () => {
    await teardownTestDatabase();
  });
  
  describe('POST /api/v2/accommodations', () => {
    it('should create accommodation with valid data', async () => {
      const token = await getAuthToken();
      
      const accommodationData = {
        tripId: 'trip_123',
        name: 'The Plaza Hotel',
        type: 'HOTEL',
        address: '768 5th Ave, New York, NY 10019',
        checkInDate: '2024-07-15T15:00:00Z',
        checkOutDate: '2024-07-17T11:00:00Z',
        costPerNight: 450.00,
        totalCost: 900.00,
        currency: 'USD',
        guestCount: 2
      };
      
      const response = await request(app)
        .post('/api/v2/accommodations')
        .set('Authorization', `Bearer ${token}`)
        .send(accommodationData);
      
      expect(response.status).toBe(201);
      expect(response.body.data.accommodation).toMatchObject({
        id: expect.any(String),
        name: 'The Plaza Hotel',
        type: 'HOTEL',
        totalCost: 900.00,
        currency: 'USD'
      });
    });
    
    it('should validate check-in date before check-out date', async () => {
      const token = await getAuthToken();
      
      const invalidData = {
        tripId: 'trip_123',
        name: 'Hotel',
        checkInDate: '2024-07-17T15:00:00Z',
        checkOutDate: '2024-07-15T11:00:00Z' // Before check-in
      };
      
      const response = await request(app)
        .post('/api/v2/accommodations')
        .set('Authorization', `Bearer ${token}`)
        .send(invalidData);
      
      expect(response.status).toBe(400);
      expect(response.body.error.details).toContainEqual({
        field: 'checkOutDate',
        message: 'Check-out must be after check-in date'
      });
    });
    
    it('should validate location coordinates', async () => {
      const token = await getAuthToken();
      
      const invalidData = {
        tripId: 'trip_123',
        name: 'Hotel',
        locationLat: 200, // Invalid latitude
        locationLng: -300 // Invalid longitude
      };
      
      const response = await request(app)
        .post('/api/v2/accommodations')
        .set('Authorization', `Bearer ${token}`)
        .send(invalidData);
      
      expect(response.status).toBe(400);
      expect(response.body.error.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            field: 'locationLat',
            message: 'Latitude must be between -90 and 90'
          }),
          expect.objectContaining({
            field: 'locationLng', 
            message: 'Longitude must be between -180 and 180'
          })
        ])
      );
    });
  });
});
```

### Real-time Updates Testing
```typescript
// Real-time WebSocket Testing
import { WebSocket } from 'ws';
import { RealtimeService } from '@/services/RealtimeService';

describe('Travel Real-time Updates', () => {
  let realtimeService: RealtimeService;
  let mockWebSocket: jest.Mocked<WebSocket>;
  
  beforeEach(() => {
    mockWebSocket = new WebSocket('ws://test') as jest.Mocked<WebSocket>;
    realtimeService = new RealtimeService();
  });
  
  it('should handle flight status updates', async () => {
    const statusUpdateHandler = jest.fn();
    
    const unsubscribe = realtimeService.subscribeTripUpdates('trip_123', {
      onFlightStatusChanged: statusUpdateHandler
    });
    
    // Simulate incoming WebSocket message
    const statusUpdate = {
      type: 'flight.status_changed',
      payload: {
        flightId: 'flight_123',
        status: 'DELAYED',
        newDepartureTime: '2024-07-15T10:00:00Z',
        delay: 120 // minutes
      }
    };
    
    mockWebSocket.emit('message', JSON.stringify(statusUpdate));
    
    expect(statusUpdateHandler).toHaveBeenCalledWith({
      flightId: 'flight_123',
      status: 'DELAYED',
      newDepartureTime: '2024-07-15T10:00:00Z',
      delay: 120
    });
    
    unsubscribe();
  });
  
  it('should handle connection failures gracefully', async () => {
    const errorHandler = jest.fn();
    
    realtimeService.subscribeTripUpdates('trip_123', {
      onError: errorHandler
    });
    
    // Simulate connection error
    mockWebSocket.emit('error', new Error('Connection failed'));
    
    expect(errorHandler).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Connection failed'
      })
    );
    
    // Should attempt reconnection
    expect(realtimeService.isReconnecting).toBe(true);
  });
});

// TanStack Query Integration with Real-time
import { renderHook } from '@testing-library/react-hooks';
import { useTripRealtime } from '@/hooks/useTripRealtime';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

describe('useTripRealtime', () => {
  let queryClient: QueryClient;
  let wrapper: React.FC;
  
  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false }
      }
    });
    
    wrapper = ({ children }) => (
      <QueryClientProvider client={queryClient}>
        {children}
      </QueryClientProvider>
    );
  });
  
  it('should update flight cache on status changes', async () => {
    const { result } = renderHook(
      () => useTripRealtime('trip_123'),
      { wrapper }
    );
    
    // Pre-populate cache with flight data
    queryClient.setQueryData(['flights', { tripId: 'trip_123' }], [
      {
        id: 'flight_123',
        status: 'SCHEDULED',
        departureTime: '2024-07-15T08:00:00Z'
      }
    ]);
    
    // Simulate real-time status update
    act(() => {
      result.current.handleFlightStatusUpdate({
        flightId: 'flight_123',
        status: 'DELAYED',
        newDepartureTime: '2024-07-15T10:00:00Z'
      });
    });
    
    const updatedFlights = queryClient.getQueryData(['flights', { tripId: 'trip_123' }]);
    
    expect(updatedFlights[0]).toMatchObject({
      id: 'flight_123',
      status: 'DELAYED',
      departureTime: '2024-07-15T10:00:00Z'
    });
  });
});
```

### Timeline Component Testing  
```typescript
// Travel Timeline Component Testing
import { render, screen } from '@testing-library/react-native';
import { TravelTimeline } from '@/components/travel/TravelTimeline';

describe('TravelTimeline', () => {
  const mockTravelData = {
    flights: [
      {
        id: 'flight_1',
        departureTime: '2024-07-15T08:00:00Z',
        arrivalTime: '2024-07-15T12:00:00Z',
        departureAirport: 'JFK',
        arrivalAirport: 'LHR',
        flightNumber: 'BA117'
      }
    ],
    accommodations: [
      {
        id: 'hotel_1',
        checkInDate: '2024-07-15T15:00:00Z',
        checkOutDate: '2024-07-17T11:00:00Z',
        name: 'London Hotel'
      }
    ],
    transportation: [
      {
        id: 'trans_1',
        departureTime: '2024-07-17T13:00:00Z',
        arrivalTime: '2024-07-17T14:30:00Z',
        type: 'TRAIN',
        departureLocation: 'London',
        arrivalLocation: 'Paris'
      }
    ]
  };
  
  it('should render timeline in chronological order', () => {
    render(<TravelTimeline travelData={mockTravelData} />);
    
    const timelineItems = screen.getAllByTestId(/timeline-item/);
    
    expect(timelineItems).toHaveLength(4); // Flight departure, arrival, hotel check-in, train
    
    // Verify chronological order
    expect(screen.getByText('Departure JFK')).toBeTruthy();
    expect(screen.getByText('Arrival LHR')).toBeTruthy();
    expect(screen.getByText('Check-in London Hotel')).toBeTruthy();
    expect(screen.getByText('Train to Paris')).toBeTruthy();
  });
  
  it('should show timezone conversions', () => {
    render(
      <TravelTimeline 
        travelData={mockTravelData} 
        userTimezone="America/New_York"
      />
    );
    
    // Should show times in user's timezone with UTC reference
    expect(screen.getByText('4:00 AM EST (08:00 UTC)')).toBeTruthy();
  });
  
  it('should highlight current/upcoming events', () => {
    const currentDate = new Date('2024-07-15T09:00:00Z');
    jest.useFakeTimers().setSystemTime(currentDate);
    
    render(<TravelTimeline travelData={mockTravelData} />);
    
    const currentItem = screen.getByTestId('timeline-item-current');
    expect(currentItem).toBeTruthy();
    expect(currentItem).toHaveTextContent('In Progress');
    
    jest.useRealTimers();
  });
});
```

### Data Validation Testing
```typescript
// Zod Schema Validation Testing
import { flightSchema, transportationSchema, accommodationSchema } from '@/schemas/travel';

describe('Travel Data Validation', () => {
  describe('flightSchema', () => {
    it('should validate complete flight data', () => {
      const validFlight = {
        airline: 'American Airlines',
        flightNumber: 'AA123',
        departureAirport: 'JFK',
        arrivalAirport: 'LAX',
        departureTime: '2024-07-15T08:00:00Z',
        arrivalTime: '2024-07-15T17:30:00Z',
        cost: 456.78,
        currency: 'USD'
      };
      
      const result = flightSchema.safeParse(validFlight);
      
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toEqual(validFlight);
      }
    });
    
    it('should reject invalid IATA codes', () => {
      const invalidFlight = {
        airline: 'American Airlines',
        flightNumber: 'AA123',
        departureAirport: 'INVALID',
        arrivalAirport: 'LAX',
        departureTime: '2024-07-15T08:00:00Z',
        arrivalTime: '2024-07-15T17:30:00Z'
      };
      
      const result = flightSchema.safeParse(invalidFlight);
      
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              path: ['departureAirport'],
              message: 'Invalid IATA code'
            })
          ])
        );
      }
    });
    
    it('should validate arrival after departure', () => {
      const invalidFlight = {
        airline: 'American Airlines',
        flightNumber: 'AA123',
        departureAirport: 'JFK',
        arrivalAirport: 'LAX',
        departureTime: '2024-07-15T18:00:00Z',
        arrivalTime: '2024-07-15T17:30:00Z' // Before departure
      };
      
      const result = flightSchema.safeParse(invalidFlight);
      
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              message: 'Arrival must be after departure'
            })
          ])
        );
      }
    });
  });
});
```

### Offline Data Sync Testing
```typescript
// Offline Storage Testing
import { TravelOfflineStorage } from '@/lib/offline/TravelOfflineStorage';
import { MMKV } from 'react-native-mmkv';

jest.mock('react-native-mmkv');

describe('TravelOfflineStorage', () => {
  let storage: TravelOfflineStorage;
  let mockMMKV: jest.Mocked<MMKV>;
  
  beforeEach(() => {
    mockMMKV = new MMKV() as jest.Mocked<MMKV>;
    storage = new TravelOfflineStorage(mockMMKV);
  });
  
  it('should store flight data offline', async () => {
    const flightData = {
      id: 'flight_123',
      flightNumber: 'AA123',
      status: 'SCHEDULED',
      synced: false
    };
    
    await storage.storeFlight(flightData);
    
    expect(mockMMKV.set).toHaveBeenCalledWith(
      `flight_${flightData.id}`,
      JSON.stringify(flightData)
    );
  });
  
  it('should retrieve unsynced flight data', async () => {
    mockMMKV.getString.mockReturnValue(JSON.stringify({
      id: 'flight_123',
      synced: false,
      lastModified: new Date().toISOString()
    }));
    
    mockMMKV.getAllKeys.mockReturnValue(['flight_123']);
    
    const unsyncedFlights = await storage.getUnsyncedFlights();
    
    expect(unsyncedFlights).toHaveLength(1);
    expect(unsyncedFlights[0].synced).toBe(false);
  });
  
  it('should sync offline changes when online', async () => {
    const mockSyncToServer = jest.fn().mockResolvedValue({ success: true });
    
    // Store offline changes
    await storage.storeFlight({
      id: 'flight_123',
      flightNumber: 'AA123',
      synced: false,
      pendingAction: 'CREATE'
    });
    
    // Simulate coming online
    await storage.syncPendingChanges(mockSyncToServer);
    
    expect(mockSyncToServer).toHaveBeenCalledWith({
      type: 'CREATE',
      resource: 'flight',
      data: expect.objectContaining({
        flightNumber: 'AA123'
      })
    });
  });
});
```

### Performance Testing for Travel Features
```typescript
// Travel API Performance Testing with k6
export const travelLoadTest = `
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '1m', target: 50 },
    { duration: '3m', target: 50 },
    { duration: '1m', target: 100 },
    { duration: '3m', target: 100 },
    { duration: '1m', target: 0 },
  ],
  thresholds: {
    'http_req_duration{endpoint:flights}': ['p(95)<300'],
    'http_req_duration{endpoint:accommodations}': ['p(95)<400'],
    'http_req_duration{endpoint:transportation}': ['p(95)<250'],
  },
};

export default function() {
  const BASE_URL = 'https://api.tripsync.com/v2';
  const headers = {
    'Authorization': \`Bearer \${__ENV.API_TOKEN}\`,
    'Content-Type': 'application/json'
  };
  
  // Test flight endpoints
  const flightsRes = http.get(\`\${BASE_URL}/flights?tripId=test_trip\`, 
    { headers, tags: { endpoint: 'flights' } });
  check(flightsRes, {
    'flights API < 300ms': (r) => r.timings.duration < 300,
    'flights status 200': (r) => r.status === 200,
  });
  
  // Test accommodation search
  const hotelsRes = http.get(\`\${BASE_URL}/accommodations?tripId=test_trip\`, 
    { headers, tags: { endpoint: 'accommodations' } });
  check(hotelsRes, {
    'accommodations API < 400ms': (r) => r.timings.duration < 400,
    'accommodations status 200': (r) => r.status === 200,
  });
  
  // Test transportation booking
  const transportRes = http.get(\`\${BASE_URL}/transportation?tripId=test_trip\`, 
    { headers, tags: { endpoint: 'transportation' } });
  check(transportRes, {
    'transportation API < 250ms': (r) => r.timings.duration < 250,
    'transportation status 200': (r) => r.status === 200,
  });
  
  sleep(1);
}
\`;

// Real-time Performance Testing
describe('Real-time Performance', () => {
  it('should handle 100 concurrent WebSocket connections', async () => {
    const connections = Array.from({ length: 100 }, (_, i) => 
      new WebSocket(\`ws://localhost:3001?tripId=trip_\${i}\`)
    );
    
    const startTime = Date.now();
    
    await Promise.all(
      connections.map(ws => 
        new Promise(resolve => {
          ws.onopen = resolve;
        })
      )
    );
    
    const connectionTime = Date.now() - startTime;
    expect(connectionTime).toBeLessThan(2000); // Under 2 seconds
    
    // Test message throughput
    const messagePromises = connections.map((ws, i) => 
      new Promise(resolve => {
        ws.onmessage = resolve;
        ws.send(JSON.stringify({
          type: 'flight.status_changed',
          flightId: \`flight_\${i}\`,
          status: 'DELAYED'
        }));
      })
    );
    
    const messageStart = Date.now();
    await Promise.all(messagePromises);
    const messageTime = Date.now() - messageStart;
    
    expect(messageTime).toBeLessThan(1000); // Under 1 second for 100 messages
    
    // Cleanup
    connections.forEach(ws => ws.close());
  });
});
```