import { GraphQLSchema, buildSchema, printSchema } from 'graphql';
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

/**
 * GraphQL Code Generator
 * Generates TypeScript types and resolver interfaces from GraphQL schema
 */

interface CodegenConfig {
  schemaPath: string;
  outputPath: string;
  resolverOutputPath: string;
  contextType?: string;
  scalars?: Record<string, string>;
}

export class GraphQLCodeGenerator {
  private schema: GraphQLSchema;
  private config: CodegenConfig;

  constructor(config: CodegenConfig) {
    this.config = {
      ...config,
      contextType: config.contextType || 'GraphQLContext',
      scalars: {
        DateTime: 'Date',
        JSON: 'Record<string, any>',
        Upload: 'File',
        Coordinates: '[number, number]',
        ...config.scalars,
      },
    };

    const schemaString = readFileSync(this.config.schemaPath, 'utf-8');
    this.schema = buildSchema(schemaString);
  }

  /**
   * Generate TypeScript types from GraphQL schema
   */
  generateTypes(): string {
    const typeMap = this.schema.getTypeMap();
    let output = `// Auto-generated TypeScript types from GraphQL schema
// DO NOT EDIT MANUALLY

`;

    // Add scalar mappings
    output += `// Scalar Types
export type DateTime = Date;
export type JSON = Record<string, any>;
export type Upload = File;
export type Coordinates = [number, number];

`;

    // Generate enums
    output += `// Enums\n`;
    Object.values(typeMap).forEach(type => {
      if (type.astNode?.kind === 'EnumTypeDefinition') {
        output += this.generateEnum(type);
      }
    });

    // Generate types
    output += `\n// Types\n`;
    Object.values(typeMap).forEach(type => {
      if (type.astNode?.kind === 'ObjectTypeDefinition' && !type.name.startsWith('__')) {
        output += this.generateType(type);
      }
    });

    // Generate input types
    output += `\n// Input Types\n`;
    Object.values(typeMap).forEach(type => {
      if (type.astNode?.kind === 'InputObjectTypeDefinition') {
        output += this.generateInputType(type);
      }
    });

    return output;
  }

  /**
   * Generate resolver interfaces
   */
  generateResolvers(): string {
    let output = `// Auto-generated resolver interfaces from GraphQL schema
// DO NOT EDIT MANUALLY

import * as Types from './types';

export interface ${this.config.contextType} {
  user?: Types.User;
  dataSources: {
    users: UserDataSource;
    trips: TripDataSource;
    expenses: ExpenseDataSource;
    payments: PaymentDataSource;
    places: PlaceDataSource;
    notifications: NotificationDataSource;
    media: MediaDataSource;
  };
  services: {
    auth: AuthService;
    email: EmailService;
    storage: StorageService;
    cache: CacheService;
    realtime: RealtimeService;
    analytics: AnalyticsService;
  };
  req: Request;
  res: Response;
}

`;

    // Generate Query resolvers
    output += `export interface QueryResolvers {
  me: (parent: any, args: {}, context: ${this.config.contextType}) => Promise<Types.User>;
  user: (parent: any, args: { id: string }, context: ${this.config.contextType}) => Promise<Types.User | null>;
  users: (parent: any, args: { filter?: Types.UserFilter; pagination?: Types.PaginationInput }, context: ${this.config.contextType}) => Promise<Types.UserConnection>;
  searchUsers: (parent: any, args: { query: string }, context: ${this.config.contextType}) => Promise<Types.User[]>;
  
  trip: (parent: any, args: { id: string }, context: ${this.config.contextType}) => Promise<Types.Trip | null>;
  trips: (parent: any, args: { filter?: Types.TripFilter; pagination?: Types.PaginationInput }, context: ${this.config.contextType}) => Promise<Types.TripConnection>;
  myTrips: (parent: any, args: { status?: Types.TripStatus; pagination?: Types.PaginationInput }, context: ${this.config.contextType}) => Promise<Types.TripConnection>;
  publicTrips: (parent: any, args: { pagination?: Types.PaginationInput }, context: ${this.config.contextType}) => Promise<Types.TripConnection>;
  nearbyTrips: (parent: any, args: { coordinates: Types.Coordinates; radius: number }, context: ${this.config.contextType}) => Promise<Types.Trip[]>;
  
  expense: (parent: any, args: { id: string }, context: ${this.config.contextType}) => Promise<Types.Expense | null>;
  tripExpenses: (parent: any, args: { tripId: string; filter?: Types.ExpenseFilter }, context: ${this.config.contextType}) => Promise<Types.Expense[]>;
  myExpenses: (parent: any, args: { filter?: Types.ExpenseFilter; pagination?: Types.PaginationInput }, context: ${this.config.contextType}) => Promise<Types.ExpenseConnection>;
  expenseStats: (parent: any, args: { tripId: string }, context: ${this.config.contextType}) => Promise<Types.ExpenseStats>;
  
  payment: (parent: any, args: { id: string }, context: ${this.config.contextType}) => Promise<Types.Payment | null>;
  myPayments: (parent: any, args: { filter?: Types.PaymentFilter; pagination?: Types.PaginationInput }, context: ${this.config.contextType}) => Promise<Types.PaymentConnection>;
  pendingPayments: (parent: any, args: {}, context: ${this.config.contextType}) => Promise<Types.Payment[]>;
  
  place: (parent: any, args: { id: string }, context: ${this.config.contextType}) => Promise<Types.Place | null>;
  searchPlaces: (parent: any, args: { query: string; location?: Types.Coordinates }, context: ${this.config.contextType}) => Promise<Types.Place[]>;
  popularPlaces: (parent: any, args: { limit?: number }, context: ${this.config.contextType}) => Promise<Types.Place[]>;
  
  notifications: (parent: any, args: { filter?: Types.NotificationFilter; pagination?: Types.PaginationInput }, context: ${this.config.contextType}) => Promise<Types.NotificationConnection>;
  unreadNotificationCount: (parent: any, args: {}, context: ${this.config.contextType}) => Promise<number>;
  
  myFriends: (parent: any, args: { pagination?: Types.PaginationInput }, context: ${this.config.contextType}) => Promise<Types.UserConnection>;
  friendRequests: (parent: any, args: { status?: string }, context: ${this.config.contextType}) => Promise<Types.FriendRequest[]>;
  
  tripAnalytics: (parent: any, args: { tripId: string }, context: ${this.config.contextType}) => Promise<Types.TripAnalytics>;
  userAnalytics: (parent: any, args: { userId?: string }, context: ${this.config.contextType}) => Promise<Types.UserAnalytics>;
  expenseAnalytics: (parent: any, args: { tripId: string; groupBy: string }, context: ${this.config.contextType}) => Promise<Types.ExpenseAnalytic[]>;
}

`;

    // Generate Mutation resolvers
    output += `export interface MutationResolvers {
  signUp: (parent: any, args: { input: Types.SignUpInput }, context: ${this.config.contextType}) => Promise<Types.AuthPayload>;
  signIn: (parent: any, args: { input: Types.SignInInput }, context: ${this.config.contextType}) => Promise<Types.AuthPayload>;
  signOut: (parent: any, args: {}, context: ${this.config.contextType}) => Promise<boolean>;
  refreshToken: (parent: any, args: { refreshToken: string }, context: ${this.config.contextType}) => Promise<Types.AuthPayload>;
  
  updateProfile: (parent: any, args: { input: Types.UpdateProfileInput }, context: ${this.config.contextType}) => Promise<Types.User>;
  updatePreferences: (parent: any, args: { input: Types.UpdatePreferencesInput }, context: ${this.config.contextType}) => Promise<Types.UserPreferences>;
  
  createTrip: (parent: any, args: { input: Types.CreateTripInput }, context: ${this.config.contextType}) => Promise<Types.Trip>;
  updateTrip: (parent: any, args: { id: string; input: Types.UpdateTripInput }, context: ${this.config.contextType}) => Promise<Types.Trip>;
  deleteTrip: (parent: any, args: { id: string }, context: ${this.config.contextType}) => Promise<boolean>;
  
  createExpense: (parent: any, args: { input: Types.CreateExpenseInput }, context: ${this.config.contextType}) => Promise<Types.Expense>;
  updateExpense: (parent: any, args: { id: string; input: Types.UpdateExpenseInput }, context: ${this.config.contextType}) => Promise<Types.Expense>;
  deleteExpense: (parent: any, args: { id: string }, context: ${this.config.contextType}) => Promise<boolean>;
  
  createPayment: (parent: any, args: { input: Types.CreatePaymentInput }, context: ${this.config.contextType}) => Promise<Types.Payment>;
  updatePaymentStatus: (parent: any, args: { id: string; status: Types.PaymentStatus }, context: ${this.config.contextType}) => Promise<Types.Payment>;
  
  uploadMedia: (parent: any, args: { tripId: string; files: Types.Upload[] }, context: ${this.config.contextType}) => Promise<Types.Media[]>;
  
  // Add more mutation resolvers as needed
}

`;

    // Generate Subscription resolvers
    output += `export interface SubscriptionResolvers {
  tripUpdated: {
    subscribe: (parent: any, args: { tripId: string }, context: ${this.config.contextType}) => AsyncIterator<Types.Trip>;
  };
  
  expenseAdded: {
    subscribe: (parent: any, args: { tripId: string }, context: ${this.config.contextType}) => AsyncIterator<Types.Expense>;
  };
  
  notificationReceived: {
    subscribe: (parent: any, args: {}, context: ${this.config.contextType}) => AsyncIterator<Types.Notification>;
  };
  
  participantLocation: {
    subscribe: (parent: any, args: { tripId: string }, context: ${this.config.contextType}) => AsyncIterator<Types.ParticipantLocation>;
  };
  
  messageReceived: {
    subscribe: (parent: any, args: { tripId: string }, context: ${this.config.contextType}) => AsyncIterator<Types.Message>;
  };
}

`;

    // Generate main resolvers interface
    output += `export interface Resolvers {
  Query: QueryResolvers;
  Mutation: MutationResolvers;
  Subscription: SubscriptionResolvers;
  
  // Type resolvers
  User: UserResolvers;
  Trip: TripResolvers;
  Expense: ExpenseResolvers;
  Payment: PaymentResolvers;
  Place: PlaceResolvers;
  Notification: NotificationResolvers;
  Media: MediaResolvers;
  
  // Scalar resolvers
  DateTime: any;
  JSON: any;
  Upload: any;
  Coordinates: any;
}

`;

    // Generate field resolvers for types
    output += this.generateFieldResolvers();

    return output;
  }

  private generateEnum(type: any): string {
    const values = type.astNode.values.map((v: any) => v.name.value);
    return `export enum ${type.name} {
${values.map((v: string) => `  ${v} = '${v}',`).join('\n')}
}

`;
  }

  private generateType(type: any): string {
    const fields = type.astNode.fields;
    return `export interface ${type.name} {
${fields.map((f: any) => `  ${f.name.value}${this.isNullable(f.type) ? '?' : ''}: ${this.getFieldType(f.type)};`).join('\n')}
}

`;
  }

  private generateInputType(type: any): string {
    const fields = type.astNode.fields;
    return `export interface ${type.name} {
${fields.map((f: any) => `  ${f.name.value}${this.isNullable(f.type) ? '?' : ''}: ${this.getFieldType(f.type)};`).join('\n')}
}

`;
  }

  private generateFieldResolvers(): string {
    return `// Field Resolvers
export interface UserResolvers {
  trips?: (parent: Types.User, args: {}, context: ${this.config.contextType}) => Promise<Types.Trip[]>;
  expenses?: (parent: Types.User, args: {}, context: ${this.config.contextType}) => Promise<Types.Expense[]>;
  payments?: (parent: Types.User, args: {}, context: ${this.config.contextType}) => Promise<Types.Payment[]>;
  notifications?: (parent: Types.User, args: {}, context: ${this.config.contextType}) => Promise<Types.Notification[]>;
  friends?: (parent: Types.User, args: {}, context: ${this.config.contextType}) => Promise<Types.User[]>;
  stats?: (parent: Types.User, args: {}, context: ${this.config.contextType}) => Promise<Types.UserStats>;
}

export interface TripResolvers {
  creator?: (parent: Types.Trip, args: {}, context: ${this.config.contextType}) => Promise<Types.User>;
  participants?: (parent: Types.Trip, args: {}, context: ${this.config.contextType}) => Promise<Types.TripParticipant[]>;
  itinerary?: (parent: Types.Trip, args: {}, context: ${this.config.contextType}) => Promise<Types.ItineraryItem[]>;
  expenses?: (parent: Types.Trip, args: {}, context: ${this.config.contextType}) => Promise<Types.Expense[]>;
  media?: (parent: Types.Trip, args: {}, context: ${this.config.contextType}) => Promise<Types.Media[]>;
  places?: (parent: Types.Trip, args: {}, context: ${this.config.contextType}) => Promise<Types.Place[]>;
  stats?: (parent: Types.Trip, args: {}, context: ${this.config.contextType}) => Promise<Types.TripStats>;
}

export interface ExpenseResolvers {
  trip?: (parent: Types.Expense, args: {}, context: ${this.config.contextType}) => Promise<Types.Trip>;
  payer?: (parent: Types.Expense, args: {}, context: ${this.config.contextType}) => Promise<Types.User>;
  splitBetween?: (parent: Types.Expense, args: {}, context: ${this.config.contextType}) => Promise<Types.ExpenseSplit[]>;
  attachments?: (parent: Types.Expense, args: {}, context: ${this.config.contextType}) => Promise<Types.Media[]>;
}

export interface PaymentResolvers {
  trip?: (parent: Types.Payment, args: {}, context: ${this.config.contextType}) => Promise<Types.Trip>;
  from?: (parent: Types.Payment, args: {}, context: ${this.config.contextType}) => Promise<Types.User>;
  to?: (parent: Types.Payment, args: {}, context: ${this.config.contextType}) => Promise<Types.User>;
}

export interface PlaceResolvers {
  photos?: (parent: Types.Place, args: {}, context: ${this.config.contextType}) => Promise<Types.Media[]>;
  reviews?: (parent: Types.Place, args: {}, context: ${this.config.contextType}) => Promise<Types.Review[]>;
}

export interface NotificationResolvers {
  user?: (parent: Types.Notification, args: {}, context: ${this.config.contextType}) => Promise<Types.User>;
}

export interface MediaResolvers {
  uploadedBy?: (parent: Types.Media, args: {}, context: ${this.config.contextType}) => Promise<Types.User>;
  trip?: (parent: Types.Media, args: {}, context: ${this.config.contextType}) => Promise<Types.Trip | null>;
}

// Data Source Interfaces
export interface UserDataSource {
  findById(id: string): Promise<Types.User | null>;
  findByEmail(email: string): Promise<Types.User | null>;
  findMany(filter: Types.UserFilter, pagination: Types.PaginationInput): Promise<Types.UserConnection>;
  create(input: Types.SignUpInput): Promise<Types.User>;
  update(id: string, input: Types.UpdateProfileInput): Promise<Types.User>;
  delete(id: string): Promise<boolean>;
}

export interface TripDataSource {
  findById(id: string): Promise<Types.Trip | null>;
  findMany(filter: Types.TripFilter, pagination: Types.PaginationInput): Promise<Types.TripConnection>;
  findByUser(userId: string, status?: Types.TripStatus, pagination?: Types.PaginationInput): Promise<Types.TripConnection>;
  create(input: Types.CreateTripInput, creatorId: string): Promise<Types.Trip>;
  update(id: string, input: Types.UpdateTripInput): Promise<Types.Trip>;
  delete(id: string): Promise<boolean>;
}

export interface ExpenseDataSource {
  findById(id: string): Promise<Types.Expense | null>;
  findByTrip(tripId: string, filter?: Types.ExpenseFilter): Promise<Types.Expense[]>;
  findByUser(userId: string, filter?: Types.ExpenseFilter, pagination?: Types.PaginationInput): Promise<Types.ExpenseConnection>;
  create(input: Types.CreateExpenseInput): Promise<Types.Expense>;
  update(id: string, input: Types.UpdateExpenseInput): Promise<Types.Expense>;
  delete(id: string): Promise<boolean>;
  getStats(tripId: string): Promise<Types.ExpenseStats>;
}

export interface PaymentDataSource {
  findById(id: string): Promise<Types.Payment | null>;
  findByUser(userId: string, filter?: Types.PaymentFilter, pagination?: Types.PaginationInput): Promise<Types.PaymentConnection>;
  findPending(userId: string): Promise<Types.Payment[]>;
  create(input: Types.CreatePaymentInput): Promise<Types.Payment>;
  updateStatus(id: string, status: Types.PaymentStatus): Promise<Types.Payment>;
}

export interface PlaceDataSource {
  findById(id: string): Promise<Types.Place | null>;
  search(query: string, location?: Types.Coordinates): Promise<Types.Place[]>;
  findPopular(limit: number): Promise<Types.Place[]>;
  create(input: Types.CreatePlaceInput): Promise<Types.Place>;
  update(id: string, input: Types.UpdatePlaceInput): Promise<Types.Place>;
}

export interface NotificationDataSource {
  findByUser(userId: string, filter?: Types.NotificationFilter, pagination?: Types.PaginationInput): Promise<Types.NotificationConnection>;
  countUnread(userId: string): Promise<number>;
  markAsRead(id: string): Promise<Types.Notification>;
  markAllAsRead(userId: string): Promise<boolean>;
  create(userId: string, notification: Partial<Types.Notification>): Promise<Types.Notification>;
  delete(id: string): Promise<boolean>;
}

export interface MediaDataSource {
  findById(id: string): Promise<Types.Media | null>;
  upload(tripId: string, files: File[], userId: string): Promise<Types.Media[]>;
  update(id: string, input: Types.UpdateMediaInput): Promise<Types.Media>;
  delete(id: string): Promise<boolean>;
}

// Service Interfaces
export interface AuthService {
  signUp(input: Types.SignUpInput): Promise<Types.AuthPayload>;
  signIn(input: Types.SignInInput): Promise<Types.AuthPayload>;
  signOut(userId: string): Promise<boolean>;
  refreshToken(refreshToken: string): Promise<Types.AuthPayload>;
  verifyEmail(token: string): Promise<boolean>;
  resetPassword(email: string): Promise<boolean>;
  validateToken(token: string): Promise<Types.User | null>;
}

export interface EmailService {
  sendWelcome(user: Types.User): Promise<void>;
  sendPasswordReset(email: string, token: string): Promise<void>;
  sendTripInvitation(invitation: Types.TripInvitation): Promise<void>;
  sendPaymentReminder(payment: Types.Payment): Promise<void>;
  sendNotification(notification: Types.Notification): Promise<void>;
}

export interface StorageService {
  upload(file: File, path: string): Promise<string>;
  delete(url: string): Promise<boolean>;
  getSignedUrl(url: string, expiresIn?: number): Promise<string>;
}

export interface CacheService {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T, ttl?: number): Promise<void>;
  delete(key: string): Promise<void>;
  flush(): Promise<void>;
}

export interface RealtimeService {
  publishTripUpdate(tripId: string, trip: Types.Trip): void;
  publishExpenseUpdate(tripId: string, expense: Types.Expense): void;
  publishNotification(userId: string, notification: Types.Notification): void;
  publishLocation(tripId: string, location: Types.ParticipantLocation): void;
  publishMessage(tripId: string, message: Types.Message): void;
}

export interface AnalyticsService {
  trackEvent(event: string, properties?: Record<string, any>): void;
  getTripAnalytics(tripId: string): Promise<Types.TripAnalytics>;
  getUserAnalytics(userId: string): Promise<Types.UserAnalytics>;
  getExpenseAnalytics(tripId: string, groupBy: string): Promise<Types.ExpenseAnalytic[]>;
}
`;
  }

  private isNullable(type: any): boolean {
    return type.kind !== 'NonNullType';
  }

  private getFieldType(type: any): string {
    if (type.kind === 'NonNullType') {
      return this.getFieldType(type.type);
    }
    if (type.kind === 'ListType') {
      return `${this.getFieldType(type.type)}[]`;
    }
    if (type.kind === 'NamedType') {
      const typeName = type.name.value;
      return this.config.scalars?.[typeName] || typeName;
    }
    return 'any';
  }

  /**
   * Run code generation
   */
  async generate(): Promise<void> {
    console.log('🚀 Generating TypeScript types from GraphQL schema...');
    
    // Generate types
    const types = this.generateTypes();
    writeFileSync(this.config.outputPath, types);
    console.log(`✅ Generated types at ${this.config.outputPath}`);
    
    // Generate resolvers
    const resolvers = this.generateResolvers();
    writeFileSync(this.config.resolverOutputPath, resolvers);
    console.log(`✅ Generated resolvers at ${this.config.resolverOutputPath}`);
  }
}

// CLI execution
if (require.main === module) {
  const generator = new GraphQLCodeGenerator({
    schemaPath: join(__dirname, 'schema.graphql'),
    outputPath: join(__dirname, 'types.ts'),
    resolverOutputPath: join(__dirname, 'resolvers.ts'),
    contextType: 'GraphQLContext',
  });
  
  generator.generate().catch(console.error);
}

export default GraphQLCodeGenerator;