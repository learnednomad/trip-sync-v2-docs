/**
 * Sample Data Generators for Testing
 * Provides realistic test data generation with configurable patterns
 */

import { faker } from '@faker-js/faker';
import { v4 as uuidv4 } from 'uuid';

// ==========================================
// Configuration Types
// ==========================================

export interface GeneratorConfig {
  seed?: number;
  locale?: string;
  deterministic?: boolean;
}

export interface DataDistribution {
  type: 'normal' | 'uniform' | 'exponential' | 'custom';
  parameters?: any;
}

export interface TemporalPattern {
  type: 'linear' | 'seasonal' | 'random' | 'burst';
  startDate: Date;
  endDate: Date;
  frequency?: number;
  seasonality?: number;
}

// ==========================================
// Base Generator Class
// ==========================================

export class DataGenerator {
  protected faker: typeof faker;

  constructor(config: GeneratorConfig = {}) {
    this.faker = faker;
    
    if (config.seed) {
      this.faker.seed(config.seed);
    }
    
    if (config.locale) {
      this.faker.setLocale(config.locale);
    }
  }

  /**
   * Generate weighted random selection
   */
  protected weightedRandom<T>(items: Array<{ value: T; weight: number }>): T {
    const totalWeight = items.reduce((sum, item) => sum + item.weight, 0);
    let random = Math.random() * totalWeight;
    
    for (const item of items) {
      random -= item.weight;
      if (random <= 0) {
        return item.value;
      }
    }
    
    return items[items.length - 1].value;
  }

  /**
   * Generate value from distribution
   */
  protected generateFromDistribution(
    distribution: DataDistribution,
    min: number,
    max: number
  ): number {
    switch (distribution.type) {
      case 'normal':
        return this.normalDistribution(
          distribution.parameters?.mean || (min + max) / 2,
          distribution.parameters?.stdDev || (max - min) / 6,
          min,
          max
        );
      
      case 'exponential':
        return this.exponentialDistribution(
          distribution.parameters?.lambda || 1,
          min,
          max
        );
      
      case 'uniform':
      default:
        return this.faker.number.float({ min, max });
    }
  }

  private normalDistribution(
    mean: number,
    stdDev: number,
    min: number,
    max: number
  ): number {
    // Box-Muller transform
    const u1 = Math.random();
    const u2 = Math.random();
    const z0 = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    let value = mean + z0 * stdDev;
    
    // Clamp to range
    return Math.max(min, Math.min(max, value));
  }

  private exponentialDistribution(
    lambda: number,
    min: number,
    max: number
  ): number {
    const value = -Math.log(1 - Math.random()) / lambda;
    return Math.max(min, Math.min(max, value));
  }

  /**
   * Generate temporal data points
   */
  protected generateTemporalData(pattern: TemporalPattern): Date[] {
    const dates: Date[] = [];
    const startTime = pattern.startDate.getTime();
    const endTime = pattern.endDate.getTime();
    const duration = endTime - startTime;

    switch (pattern.type) {
      case 'linear':
        const interval = duration / (pattern.frequency || 10);
        for (let time = startTime; time <= endTime; time += interval) {
          dates.push(new Date(time));
        }
        break;
      
      case 'seasonal':
        const seasonalInterval = duration / (pattern.frequency || 10);
        for (let time = startTime; time <= endTime; time += seasonalInterval) {
          // Add seasonal variation
          const seasonalOffset = Math.sin((time - startTime) / duration * 2 * Math.PI * (pattern.seasonality || 1));
          const adjustedTime = time + seasonalOffset * seasonalInterval * 0.3;
          dates.push(new Date(adjustedTime));
        }
        break;
      
      case 'burst':
        // Generate bursts of activity
        const burstCount = pattern.frequency || 3;
        for (let i = 0; i < burstCount; i++) {
          const burstCenter = startTime + Math.random() * duration;
          const burstSize = Math.floor(Math.random() * 10) + 5;
          
          for (let j = 0; j < burstSize; j++) {
            const offset = (Math.random() - 0.5) * duration * 0.1;
            dates.push(new Date(burstCenter + offset));
          }
        }
        break;
      
      case 'random':
      default:
        const count = pattern.frequency || 10;
        for (let i = 0; i < count; i++) {
          dates.push(new Date(startTime + Math.random() * duration));
        }
    }

    return dates.sort((a, b) => a.getTime() - b.getTime());
  }
}

// ==========================================
// User Generator
// ==========================================

export class UserGenerator extends DataGenerator {
  generateUser(overrides: Partial<any> = {}): any {
    const firstName = this.faker.person.firstName();
    const lastName = this.faker.person.lastName();
    const username = this.faker.internet.userName({ firstName, lastName });
    
    return {
      id: uuidv4(),
      email: this.faker.internet.email({ firstName, lastName }),
      username,
      fullName: `${firstName} ${lastName}`,
      avatar: this.faker.image.avatar(),
      bio: this.faker.lorem.paragraph(),
      phoneNumber: this.faker.phone.number(),
      role: this.weightedRandom([
        { value: 'USER', weight: 90 },
        { value: 'MODERATOR', weight: 8 },
        { value: 'ADMIN', weight: 2 },
      ]),
      emailVerified: this.faker.datatype.boolean({ probability: 0.8 }),
      twoFactorEnabled: this.faker.datatype.boolean({ probability: 0.3 }),
      preferences: this.generateUserPreferences(),
      createdAt: this.faker.date.past({ years: 2 }),
      updatedAt: this.faker.date.recent({ days: 30 }),
      ...overrides,
    };
  }

  generateUserPreferences(): any {
    return {
      language: this.faker.helpers.arrayElement(['en', 'es', 'fr', 'de', 'ja', 'zh']),
      currency: this.faker.helpers.arrayElement(['USD', 'EUR', 'GBP', 'JPY', 'CNY']),
      timezone: this.faker.location.timeZone(),
      notifications: {
        email: this.faker.datatype.boolean({ probability: 0.7 }),
        push: this.faker.datatype.boolean({ probability: 0.6 }),
        sms: this.faker.datatype.boolean({ probability: 0.3 }),
        tripUpdates: this.faker.datatype.boolean({ probability: 0.8 }),
        expenseAlerts: this.faker.datatype.boolean({ probability: 0.7 }),
        paymentReminders: this.faker.datatype.boolean({ probability: 0.9 }),
      },
      privacy: {
        profileVisibility: this.faker.helpers.arrayElement(['public', 'friends', 'private']),
        showEmail: this.faker.datatype.boolean({ probability: 0.3 }),
        showPhone: this.faker.datatype.boolean({ probability: 0.1 }),
        allowFriendRequests: this.faker.datatype.boolean({ probability: 0.8 }),
      },
      theme: this.faker.helpers.arrayElement(['light', 'dark', 'auto']),
    };
  }

  generateUsers(count: number): any[] {
    return Array.from({ length: count }, () => this.generateUser());
  }
}

// ==========================================
// Trip Generator
// ==========================================

export class TripGenerator extends DataGenerator {
  generateTrip(creatorId: string, participantIds: string[] = [], overrides: Partial<any> = {}): any {
    const startDate = this.faker.date.future({ years: 1 });
    const endDate = new Date(startDate.getTime() + this.faker.number.int({ min: 1, max: 30 }) * 24 * 60 * 60 * 1000);
    
    const destinations = this.generateDestinations();
    
    return {
      id: uuidv4(),
      title: this.generateTripTitle(destinations),
      description: this.faker.lorem.paragraph(),
      startDate,
      endDate,
      status: this.weightedRandom([
        { value: 'DRAFT', weight: 10 },
        { value: 'PLANNING', weight: 30 },
        { value: 'CONFIRMED', weight: 40 },
        { value: 'IN_PROGRESS', weight: 15 },
        { value: 'COMPLETED', weight: 5 },
      ]),
      visibility: this.weightedRandom([
        { value: 'PRIVATE', weight: 50 },
        { value: 'FRIENDS', weight: 35 },
        { value: 'PUBLIC', weight: 15 },
      ]),
      coverImage: this.faker.image.urlLoremFlickr({ category: 'travel' }),
      creatorId,
      participantIds: [creatorId, ...participantIds],
      destinations,
      tags: this.generateTripTags(),
      budget: this.faker.number.float({ min: 500, max: 10000, fractionDigits: 2 }),
      settings: {
        allowGuestExpenses: this.faker.datatype.boolean({ probability: 0.3 }),
        requireApproval: this.faker.datatype.boolean({ probability: 0.4 }),
        splitMethod: this.faker.helpers.arrayElement(['equal', 'percentage', 'custom']),
        defaultCurrency: this.faker.helpers.arrayElement(['USD', 'EUR', 'GBP']),
      },
      createdAt: this.faker.date.past({ years: 1 }),
      updatedAt: this.faker.date.recent({ days: 7 }),
      ...overrides,
    };
  }

  private generateTripTitle(destinations: any[]): string {
    const templates = [
      `${destinations[0].city} Adventure`,
      `${destinations[0].country} Exploration`,
      `Summer in ${destinations[0].city}`,
      `${destinations[0].city} to ${destinations[destinations.length - 1].city}`,
      `${destinations[0].country} Road Trip`,
      `Discovering ${destinations[0].city}`,
    ];
    
    return this.faker.helpers.arrayElement(templates);
  }

  private generateDestinations(): any[] {
    const count = this.faker.number.int({ min: 1, max: 5 });
    return Array.from({ length: count }, () => ({
      city: this.faker.location.city(),
      country: this.faker.location.country(),
      coordinates: {
        latitude: this.faker.location.latitude(),
        longitude: this.faker.location.longitude(),
      },
      arrivalDate: this.faker.date.future(),
      departureDate: this.faker.date.future(),
    }));
  }

  private generateTripTags(): string[] {
    const allTags = [
      'adventure', 'relaxation', 'culture', 'food', 'nature',
      'beach', 'mountains', 'city', 'road-trip', 'backpacking',
      'luxury', 'budget', 'family', 'solo', 'group',
      'photography', 'hiking', 'skiing', 'diving', 'surfing',
    ];
    
    const tagCount = this.faker.number.int({ min: 2, max: 6 });
    return this.faker.helpers.arrayElements(allTags, tagCount);
  }

  generateItinerary(tripId: string, startDate: Date, endDate: Date): any[] {
    const days = Math.ceil((endDate.getTime() - startDate.getTime()) / (24 * 60 * 60 * 1000));
    const itinerary: any[] = [];
    
    for (let day = 0; day < days; day++) {
      const dayDate = new Date(startDate.getTime() + day * 24 * 60 * 60 * 1000);
      const activitiesCount = this.faker.number.int({ min: 1, max: 4 });
      
      for (let i = 0; i < activitiesCount; i++) {
        itinerary.push({
          id: uuidv4(),
          tripId,
          date: dayDate,
          time: `${this.faker.number.int({ min: 6, max: 22 })}:00`,
          activity: this.generateActivity(),
          notes: this.faker.datatype.boolean({ probability: 0.3 }) 
            ? this.faker.lorem.sentence() 
            : null,
          status: this.faker.helpers.arrayElement(['planned', 'confirmed', 'completed', 'cancelled']),
          order: i,
        });
      }
    }
    
    return itinerary;
  }

  private generateActivity(): any {
    const activityType = this.faker.helpers.arrayElement([
      'FLIGHT', 'HOTEL', 'RESTAURANT', 'ATTRACTION', 'TRANSPORT', 'CUSTOM'
    ]);
    
    const baseActivity = {
      id: uuidv4(),
      type: activityType,
      title: this.generateActivityTitle(activityType),
      description: this.faker.lorem.sentence(),
      location: {
        address: this.faker.location.streetAddress(),
        city: this.faker.location.city(),
        country: this.faker.location.country(),
        coordinates: {
          latitude: this.faker.location.latitude(),
          longitude: this.faker.location.longitude(),
        },
      },
      duration: this.faker.number.int({ min: 30, max: 480 }), // minutes
      cost: this.faker.number.float({ min: 0, max: 500, fractionDigits: 2 }),
    };

    // Add type-specific fields
    switch (activityType) {
      case 'FLIGHT':
        return {
          ...baseActivity,
          bookingReference: this.faker.string.alphanumeric(6).toUpperCase(),
          provider: this.faker.helpers.arrayElement(['United', 'Delta', 'American', 'Southwest', 'JetBlue']),
          flightNumber: `${this.faker.string.alpha({ length: 2 }).toUpperCase()}${this.faker.number.int({ min: 100, max: 9999 })}`,
        };
      
      case 'HOTEL':
        return {
          ...baseActivity,
          bookingReference: this.faker.string.alphanumeric(8).toUpperCase(),
          provider: this.faker.company.name(),
          checkIn: '15:00',
          checkOut: '11:00',
          roomType: this.faker.helpers.arrayElement(['single', 'double', 'suite', 'deluxe']),
        };
      
      case 'RESTAURANT':
        return {
          ...baseActivity,
          cuisine: this.faker.helpers.arrayElement(['Italian', 'French', 'Japanese', 'Mexican', 'Thai', 'Indian']),
          reservationTime: `${this.faker.number.int({ min: 11, max: 22 })}:${this.faker.helpers.arrayElement(['00', '30'])}`,
          partySize: this.faker.number.int({ min: 2, max: 8 }),
        };
      
      default:
        return baseActivity;
    }
  }

  private generateActivityTitle(type: string): string {
    switch (type) {
      case 'FLIGHT':
        return `Flight to ${this.faker.location.city()}`;
      case 'HOTEL':
        return `${this.faker.company.name()} Hotel`;
      case 'RESTAURANT':
        return `Dinner at ${this.faker.company.name()}`;
      case 'ATTRACTION':
        return this.faker.helpers.arrayElement([
          'Museum Visit', 'City Tour', 'Beach Day', 'Hiking Trail', 'Theme Park'
        ]);
      case 'TRANSPORT':
        return this.faker.helpers.arrayElement([
          'Airport Transfer', 'Car Rental', 'Train Journey', 'Bus Tour'
        ]);
      default:
        return this.faker.lorem.words(3);
    }
  }
}

// ==========================================
// Expense Generator
// ==========================================

export class ExpenseGenerator extends DataGenerator {
  generateExpense(
    tripId: string,
    payerId: string,
    participantIds: string[],
    overrides: Partial<any> = {}
  ): any {
    const category = this.weightedRandom([
      { value: 'FOOD', weight: 35 },
      { value: 'TRANSPORT', weight: 25 },
      { value: 'ACCOMMODATION', weight: 20 },
      { value: 'ACTIVITIES', weight: 10 },
      { value: 'SHOPPING', weight: 7 },
      { value: 'OTHER', weight: 3 },
    ]);
    
    const amount = this.generateExpenseAmount(category);
    
    return {
      id: uuidv4(),
      tripId,
      payerId,
      amount,
      currency: this.faker.helpers.arrayElement(['USD', 'EUR', 'GBP']),
      category,
      description: this.generateExpenseDescription(category),
      date: this.faker.date.recent({ days: 30 }),
      splitBetween: this.generateExpenseSplit(amount, participantIds),
      location: this.faker.datatype.boolean({ probability: 0.6 }) ? {
        address: this.faker.location.streetAddress(),
        city: this.faker.location.city(),
        coordinates: {
          latitude: this.faker.location.latitude(),
          longitude: this.faker.location.longitude(),
        },
      } : null,
      tags: this.generateExpenseTags(category),
      isRecurring: this.faker.datatype.boolean({ probability: 0.1 }),
      settled: this.faker.datatype.boolean({ probability: 0.3 }),
      attachments: this.faker.datatype.boolean({ probability: 0.2 }) 
        ? [this.generateReceipt()] 
        : [],
      createdAt: this.faker.date.recent({ days: 7 }),
      updatedAt: this.faker.date.recent({ days: 1 }),
      ...overrides,
    };
  }

  private generateExpenseAmount(category: string): number {
    const ranges: Record<string, [number, number]> = {
      FOOD: [10, 150],
      TRANSPORT: [5, 200],
      ACCOMMODATION: [50, 500],
      ACTIVITIES: [20, 300],
      SHOPPING: [10, 400],
      OTHER: [5, 100],
    };
    
    const [min, max] = ranges[category] || [5, 100];
    return this.faker.number.float({ min, max, fractionDigits: 2 });
  }

  private generateExpenseDescription(category: string): string {
    const descriptions: Record<string, string[]> = {
      FOOD: ['Breakfast', 'Lunch', 'Dinner', 'Coffee', 'Snacks', 'Groceries'],
      TRANSPORT: ['Taxi', 'Uber', 'Bus tickets', 'Train tickets', 'Gas', 'Parking'],
      ACCOMMODATION: ['Hotel night', 'Airbnb', 'Hostel', 'Resort fee'],
      ACTIVITIES: ['Museum entrance', 'Tour', 'Show tickets', 'Equipment rental'],
      SHOPPING: ['Souvenirs', 'Clothes', 'Gifts', 'Local crafts'],
      OTHER: ['Tips', 'Laundry', 'Phone card', 'Insurance'],
    };
    
    const options = descriptions[category] || ['Miscellaneous expense'];
    return this.faker.helpers.arrayElement(options);
  }

  private generateExpenseSplit(amount: number, participantIds: string[]): any[] {
    const splitMethod = this.faker.helpers.arrayElement(['equal', 'percentage', 'custom']);
    
    switch (splitMethod) {
      case 'equal':
        const equalShare = amount / participantIds.length;
        return participantIds.map(userId => ({
          userId,
          amount: equalShare,
          percentage: 100 / participantIds.length,
          paid: this.faker.datatype.boolean({ probability: 0.3 }),
        }));
      
      case 'percentage':
        const percentages = this.generatePercentages(participantIds.length);
        return participantIds.map((userId, index) => ({
          userId,
          amount: amount * percentages[index] / 100,
          percentage: percentages[index],
          paid: this.faker.datatype.boolean({ probability: 0.3 }),
        }));
      
      default:
        return participantIds.map(userId => ({
          userId,
          amount: this.faker.number.float({ min: 0, max: amount, fractionDigits: 2 }),
          percentage: 0,
          paid: this.faker.datatype.boolean({ probability: 0.3 }),
        }));
    }
  }

  private generatePercentages(count: number): number[] {
    const percentages: number[] = [];
    let remaining = 100;
    
    for (let i = 0; i < count - 1; i++) {
      const percentage = Math.random() * remaining;
      percentages.push(percentage);
      remaining -= percentage;
    }
    
    percentages.push(remaining);
    return percentages;
  }

  private generateExpenseTags(category: string): string[] {
    const categoryTags: Record<string, string[]> = {
      FOOD: ['breakfast', 'lunch', 'dinner', 'vegetarian', 'local-cuisine'],
      TRANSPORT: ['public', 'private', 'shared', 'eco-friendly'],
      ACCOMMODATION: ['hotel', 'airbnb', 'hostel', 'resort'],
      ACTIVITIES: ['cultural', 'adventure', 'relaxation', 'educational'],
      SHOPPING: ['souvenirs', 'gifts', 'personal', 'duty-free'],
      OTHER: ['essential', 'optional', 'emergency'],
    };
    
    const tags = categoryTags[category] || [];
    return this.faker.helpers.arrayElements(tags, this.faker.number.int({ min: 0, max: 3 }));
  }

  private generateReceipt(): any {
    return {
      id: uuidv4(),
      type: 'IMAGE',
      url: this.faker.image.url(),
      thumbnailUrl: this.faker.image.url(),
      title: 'Receipt',
      size: this.faker.number.int({ min: 100000, max: 5000000 }),
      mimeType: 'image/jpeg',
    };
  }

  generateExpenses(
    tripId: string,
    participantIds: string[],
    count: number,
    dateRange?: { start: Date; end: Date }
  ): any[] {
    return Array.from({ length: count }, () => {
      const payerId = this.faker.helpers.arrayElement(participantIds);
      const expense = this.generateExpense(tripId, payerId, participantIds);
      
      if (dateRange) {
        expense.date = this.faker.date.between({
          from: dateRange.start,
          to: dateRange.end,
        });
      }
      
      return expense;
    });
  }
}

// ==========================================
// Media Generator
// ==========================================

export class MediaGenerator extends DataGenerator {
  generateMedia(tripId: string, uploaderId: string, overrides: Partial<any> = {}): any {
    const mediaType = this.weightedRandom([
      { value: 'IMAGE', weight: 70 },
      { value: 'VIDEO', weight: 20 },
      { value: 'DOCUMENT', weight: 8 },
      { value: 'AUDIO', weight: 2 },
    ]);
    
    return {
      id: uuidv4(),
      type: mediaType,
      url: this.generateMediaUrl(mediaType),
      thumbnailUrl: mediaType === 'IMAGE' || mediaType === 'VIDEO' 
        ? this.faker.image.url() 
        : null,
      title: this.generateMediaTitle(mediaType),
      description: this.faker.datatype.boolean({ probability: 0.4 }) 
        ? this.faker.lorem.sentence() 
        : null,
      size: this.generateMediaSize(mediaType),
      mimeType: this.generateMimeType(mediaType),
      metadata: this.generateMediaMetadata(mediaType),
      uploadedBy: uploaderId,
      tripId,
      createdAt: this.faker.date.recent({ days: 30 }),
      ...overrides,
    };
  }

  private generateMediaUrl(type: string): string {
    switch (type) {
      case 'IMAGE':
        return this.faker.image.urlLoremFlickr({ category: 'travel' });
      case 'VIDEO':
        return `https://example.com/videos/${uuidv4()}.mp4`;
      case 'DOCUMENT':
        return `https://example.com/documents/${uuidv4()}.pdf`;
      case 'AUDIO':
        return `https://example.com/audio/${uuidv4()}.mp3`;
      default:
        return this.faker.internet.url();
    }
  }

  private generateMediaTitle(type: string): string {
    const titles: Record<string, string[]> = {
      IMAGE: ['Sunset view', 'Group photo', 'Landscape', 'Food pic', 'Selfie'],
      VIDEO: ['Trip highlights', 'Day 1 vlog', 'Adventure clip', 'Tour video'],
      DOCUMENT: ['Itinerary', 'Booking confirmation', 'Travel insurance', 'Tickets'],
      AUDIO: ['Voice memo', 'Local music', 'Tour guide audio'],
    };
    
    return this.faker.helpers.arrayElement(titles[type] || ['Media file']);
  }

  private generateMediaSize(type: string): number {
    const sizes: Record<string, [number, number]> = {
      IMAGE: [500000, 10000000], // 500KB - 10MB
      VIDEO: [5000000, 500000000], // 5MB - 500MB
      DOCUMENT: [50000, 5000000], // 50KB - 5MB
      AUDIO: [1000000, 20000000], // 1MB - 20MB
    };
    
    const [min, max] = sizes[type] || [1000, 1000000];
    return this.faker.number.int({ min, max });
  }

  private generateMimeType(type: string): string {
    const mimeTypes: Record<string, string[]> = {
      IMAGE: ['image/jpeg', 'image/png', 'image/webp'],
      VIDEO: ['video/mp4', 'video/quicktime', 'video/webm'],
      DOCUMENT: ['application/pdf', 'application/msword', 'text/plain'],
      AUDIO: ['audio/mpeg', 'audio/wav', 'audio/ogg'],
    };
    
    return this.faker.helpers.arrayElement(mimeTypes[type] || ['application/octet-stream']);
  }

  private generateMediaMetadata(type: string): any {
    const baseMetadata = {
      uploadedAt: this.faker.date.recent(),
      device: this.faker.helpers.arrayElement(['iPhone 14', 'Samsung Galaxy S23', 'Canon EOS', 'GoPro Hero 11']),
    };
    
    switch (type) {
      case 'IMAGE':
        return {
          ...baseMetadata,
          width: this.faker.number.int({ min: 1000, max: 4000 }),
          height: this.faker.number.int({ min: 1000, max: 3000 }),
          location: this.faker.datatype.boolean({ probability: 0.7 }) ? {
            latitude: this.faker.location.latitude(),
            longitude: this.faker.location.longitude(),
          } : null,
          takenAt: this.faker.date.recent({ days: 30 }),
          exif: {
            aperture: `f/${this.faker.number.float({ min: 1.4, max: 5.6, fractionDigits: 1 })}`,
            iso: this.faker.helpers.arrayElement([100, 200, 400, 800, 1600]),
            shutterSpeed: `1/${this.faker.helpers.arrayElement([60, 125, 250, 500, 1000])}`,
          },
        };
      
      case 'VIDEO':
        return {
          ...baseMetadata,
          width: this.faker.helpers.arrayElement([1920, 1280, 3840]),
          height: this.faker.helpers.arrayElement([1080, 720, 2160]),
          duration: this.faker.number.int({ min: 10, max: 600 }), // seconds
          framerate: this.faker.helpers.arrayElement([24, 30, 60]),
          bitrate: this.faker.number.int({ min: 1000000, max: 10000000 }),
        };
      
      default:
        return baseMetadata;
    }
  }
}

// ==========================================
// Scenario Generator
// ==========================================

export class ScenarioGenerator {
  private userGenerator: UserGenerator;
  private tripGenerator: TripGenerator;
  private expenseGenerator: ExpenseGenerator;
  private mediaGenerator: MediaGenerator;

  constructor(config: GeneratorConfig = {}) {
    this.userGenerator = new UserGenerator(config);
    this.tripGenerator = new TripGenerator(config);
    this.expenseGenerator = new ExpenseGenerator(config);
    this.mediaGenerator = new MediaGenerator(config);
  }

  /**
   * Generate a complete test scenario
   */
  generateScenario(options: {
    userCount?: number;
    tripCount?: number;
    expensesPerTrip?: number;
    mediaPerTrip?: number;
  } = {}): any {
    const {
      userCount = 10,
      tripCount = 5,
      expensesPerTrip = 20,
      mediaPerTrip = 15,
    } = options;

    // Generate users
    const users = this.userGenerator.generateUsers(userCount);
    
    // Generate friendships
    const friendships = this.generateFriendships(users);
    
    // Generate trips
    const trips: any[] = [];
    const expenses: any[] = [];
    const media: any[] = [];
    
    for (let i = 0; i < tripCount; i++) {
      // Select random creator and participants
      const creator = faker.helpers.arrayElement(users);
      const participantCount = faker.number.int({ min: 1, max: Math.min(5, userCount - 1) });
      const participants = faker.helpers.arrayElements(
        users.filter(u => u.id !== creator.id),
        participantCount
      );
      
      // Generate trip
      const trip = this.tripGenerator.generateTrip(
        creator.id,
        participants.map(p => p.id)
      );
      trips.push(trip);
      
      // Generate itinerary
      trip.itinerary = this.tripGenerator.generateItinerary(
        trip.id,
        trip.startDate,
        trip.endDate
      );
      
      // Generate expenses
      const tripExpenses = this.expenseGenerator.generateExpenses(
        trip.id,
        [creator.id, ...participants.map(p => p.id)],
        expensesPerTrip,
        { start: trip.startDate, end: trip.endDate }
      );
      expenses.push(...tripExpenses);
      
      // Generate media
      for (let j = 0; j < mediaPerTrip; j++) {
        const uploader = faker.helpers.arrayElement([creator, ...participants]);
        media.push(this.mediaGenerator.generateMedia(trip.id, uploader.id));
      }
    }
    
    // Generate payments based on expenses
    const payments = this.generatePayments(expenses, users);
    
    // Generate notifications
    const notifications = this.generateNotifications(users, trips);
    
    return {
      users,
      friendships,
      trips,
      expenses,
      payments,
      media,
      notifications,
      stats: {
        userCount: users.length,
        tripCount: trips.length,
        expenseCount: expenses.length,
        paymentCount: payments.length,
        mediaCount: media.length,
        notificationCount: notifications.length,
        totalExpenseAmount: expenses.reduce((sum, e) => sum + e.amount, 0),
      },
    };
  }

  private generateFriendships(users: any[]): any[] {
    const friendships: any[] = [];
    
    users.forEach((user, index) => {
      // Each user has 2-8 friends
      const friendCount = faker.number.int({ min: 2, max: Math.min(8, users.length - 1) });
      const potentialFriends = users.filter((u, i) => i !== index);
      const friends = faker.helpers.arrayElements(potentialFriends, friendCount);
      
      friends.forEach(friend => {
        // Avoid duplicate friendships
        if (!friendships.some(f => 
          (f.userId === user.id && f.friendId === friend.id) ||
          (f.userId === friend.id && f.friendId === user.id)
        )) {
          friendships.push({
            id: uuidv4(),
            userId: user.id,
            friendId: friend.id,
            status: 'accepted',
            createdAt: faker.date.past({ years: 1 }),
          });
        }
      });
    });
    
    return friendships;
  }

  private generatePayments(expenses: any[], users: any[]): any[] {
    const payments: any[] = [];
    
    // Generate payments for settled expenses
    expenses.filter(e => e.settled).forEach(expense => {
      expense.splitBetween.forEach((split: any) => {
        if (split.userId !== expense.payerId && !split.paid) {
          payments.push({
            id: uuidv4(),
            tripId: expense.tripId,
            fromUserId: split.userId,
            toUserId: expense.payerId,
            amount: split.amount,
            currency: expense.currency,
            status: faker.helpers.arrayElement(['PENDING', 'PAID', 'FAILED']),
            method: faker.helpers.arrayElement(['card', 'bank', 'paypal', 'venmo']),
            expenseId: expense.id,
            createdAt: faker.date.between({
              from: expense.date,
              to: new Date(),
            }),
          });
        }
      });
    });
    
    return payments;
  }

  private generateNotifications(users: any[], trips: any[]): any[] {
    const notifications: any[] = [];
    
    users.forEach(user => {
      // Trip invitations
      const userTrips = trips.filter(t => 
        t.participantIds.includes(user.id) && t.creatorId !== user.id
      );
      
      userTrips.forEach(trip => {
        notifications.push({
          id: uuidv4(),
          type: 'TRIP_INVITATION',
          userId: user.id,
          title: 'Trip Invitation',
          message: `You've been invited to ${trip.title}`,
          data: { tripId: trip.id },
          read: faker.datatype.boolean({ probability: 0.7 }),
          createdAt: trip.createdAt,
        });
      });
      
      // Random notifications
      const notificationCount = faker.number.int({ min: 0, max: 5 });
      for (let i = 0; i < notificationCount; i++) {
        notifications.push({
          id: uuidv4(),
          type: faker.helpers.arrayElement([
            'EXPENSE_ADDED', 'PAYMENT_REQUEST', 'TRIP_UPDATE', 'MESSAGE', 'REMINDER'
          ]),
          userId: user.id,
          title: faker.lorem.words(3),
          message: faker.lorem.sentence(),
          data: {},
          read: faker.datatype.boolean({ probability: 0.5 }),
          createdAt: faker.date.recent({ days: 30 }),
        });
      }
    });
    
    return notifications;
  }

  /**
   * Generate time-series data for analytics
   */
  generateTimeSeriesData(
    metric: string,
    startDate: Date,
    endDate: Date,
    options: {
      frequency?: 'hourly' | 'daily' | 'weekly' | 'monthly';
      trend?: 'increasing' | 'decreasing' | 'stable' | 'seasonal';
      noise?: number;
    } = {}
  ): Array<{ timestamp: Date; value: number }> {
    const {
      frequency = 'daily',
      trend = 'stable',
      noise = 0.1,
    } = options;

    const data: Array<{ timestamp: Date; value: number }> = [];
    const baseValue = 100;
    
    // Calculate interval
    const intervals: Record<string, number> = {
      hourly: 60 * 60 * 1000,
      daily: 24 * 60 * 60 * 1000,
      weekly: 7 * 24 * 60 * 60 * 1000,
      monthly: 30 * 24 * 60 * 60 * 1000,
    };
    
    const interval = intervals[frequency];
    let currentTime = startDate.getTime();
    let index = 0;
    
    while (currentTime <= endDate.getTime()) {
      let value = baseValue;
      
      // Apply trend
      switch (trend) {
        case 'increasing':
          value += index * 2;
          break;
        case 'decreasing':
          value -= index * 2;
          break;
        case 'seasonal':
          value += Math.sin(index * 0.1) * 30;
          break;
      }
      
      // Add noise
      value += (Math.random() - 0.5) * baseValue * noise;
      
      data.push({
        timestamp: new Date(currentTime),
        value: Math.max(0, value),
      });
      
      currentTime += interval;
      index++;
    }
    
    return data;
  }
}

// ==========================================
// Export Factory Functions
// ==========================================

export function createTestData(config?: GeneratorConfig): ScenarioGenerator {
  return new ScenarioGenerator(config);
}

export function generateMockData(options?: {
  seed?: number;
  userCount?: number;
  tripCount?: number;
}): any {
  const generator = new ScenarioGenerator({ 
    seed: options?.seed,
    deterministic: true,
  });
  
  return generator.generateScenario({
    userCount: options?.userCount || 20,
    tripCount: options?.tripCount || 10,
  });
}

export default {
  UserGenerator,
  TripGenerator,
  ExpenseGenerator,
  MediaGenerator,
  ScenarioGenerator,
  createTestData,
  generateMockData,
};