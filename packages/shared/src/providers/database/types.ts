/**
 * Database Provider Abstraction Layer
 * Supports: PostgreSQL, MySQL, MongoDB, DynamoDB, CockroachDB
 */

export interface DatabaseProvider {
  // Connection Management
  connect(): Promise<void>
  disconnect(): Promise<void>
  isConnected(): boolean
  getConnectionPool(): any
  
  // Transaction Management
  beginTransaction(): Promise<Transaction>
  commitTransaction(tx: Transaction): Promise<void>
  rollbackTransaction(tx: Transaction): Promise<void>
  
  // Query Operations
  query<T = any>(sql: string, params?: any[]): Promise<QueryResult<T>>
  queryOne<T = any>(sql: string, params?: any[]): Promise<T | null>
  queryMany<T = any>(sql: string, params?: any[]): Promise<T[]>
  
  // CRUD Operations
  insert<T = any>(table: string, data: Partial<T>): Promise<T>
  insertMany<T = any>(table: string, data: Partial<T>[]): Promise<T[]>
  update<T = any>(table: string, id: string | number, data: Partial<T>): Promise<T>
  updateMany<T = any>(table: string, filter: Filter, data: Partial<T>): Promise<number>
  delete(table: string, id: string | number): Promise<boolean>
  deleteMany(table: string, filter: Filter): Promise<number>
  findById<T = any>(table: string, id: string | number): Promise<T | null>
  findMany<T = any>(table: string, filter?: Filter, options?: QueryOptions): Promise<T[]>
  
  // Advanced Operations
  upsert<T = any>(table: string, data: Partial<T>, uniqueKeys: string[]): Promise<T>
  count(table: string, filter?: Filter): Promise<number>
  exists(table: string, filter: Filter): Promise<boolean>
  
  // Schema Management
  createTable(name: string, schema: TableSchema): Promise<void>
  dropTable(name: string): Promise<void>
  alterTable(name: string, changes: TableAlterations): Promise<void>
  tableExists(name: string): Promise<boolean>
  getTableSchema(name: string): Promise<TableSchema>
  
  // Migration Support
  runMigration(migration: Migration): Promise<void>
  getMigrationHistory(): Promise<MigrationRecord[]>
  
  // Performance
  createIndex(table: string, columns: string[], options?: IndexOptions): Promise<void>
  dropIndex(table: string, indexName: string): Promise<void>
  analyze(table: string): Promise<AnalysisResult>
  vacuum(table?: string): Promise<void>
  
  // Monitoring
  getStats(): Promise<DatabaseStats>
  getSlowQueries(threshold?: number): Promise<SlowQuery[]>
  getActiveConnections(): Promise<number>
}

export interface NoSQLDatabaseProvider extends DatabaseProvider {
  // Document Operations
  insertDocument(collection: string, document: any): Promise<string>
  updateDocument(collection: string, id: string, updates: any): Promise<void>
  deleteDocument(collection: string, id: string): Promise<boolean>
  findDocument(collection: string, id: string): Promise<any>
  findDocuments(collection: string, filter: any, options?: any): Promise<any[]>
  
  // Aggregation
  aggregate(collection: string, pipeline: any[]): Promise<any[]>
  
  // Indexes
  createCompoundIndex(collection: string, fields: Record<string, 1 | -1>): Promise<void>
  createTextIndex(collection: string, fields: string[]): Promise<void>
}

export interface VectorDatabaseProvider {
  // Vector Operations
  insertVector(collection: string, id: string, vector: number[], metadata?: any): Promise<void>
  searchSimilar(collection: string, vector: number[], k: number, filter?: any): Promise<VectorMatch[]>
  updateVector(collection: string, id: string, vector: number[], metadata?: any): Promise<void>
  deleteVector(collection: string, id: string): Promise<boolean>
}

export interface TimeSeriesProvider {
  // Time Series Operations
  insertDataPoint(series: string, timestamp: Date, value: number, tags?: Record<string, string>): Promise<void>
  queryRange(series: string, start: Date, end: Date, aggregation?: AggregationType): Promise<DataPoint[]>
  downsample(series: string, interval: string, aggregation: AggregationType): Promise<void>
}

// Supporting Types
export interface Transaction {
  id: string
  isolationLevel?: IsolationLevel
  savepoint(name: string): Promise<void>
  releaseSavepoint(name: string): Promise<void>
  rollbackToSavepoint(name: string): Promise<void>
}

export interface QueryResult<T> {
  rows: T[]
  rowCount: number
  fields?: FieldInfo[]
  command?: string
  duration?: number
}

export interface Filter {
  [key: string]: any | {
    $eq?: any
    $ne?: any
    $gt?: any
    $gte?: any
    $lt?: any
    $lte?: any
    $in?: any[]
    $nin?: any[]
    $like?: string
    $regex?: string
    $exists?: boolean
    $and?: Filter[]
    $or?: Filter[]
  }
}

export interface QueryOptions {
  limit?: number
  offset?: number
  orderBy?: { [key: string]: 'asc' | 'desc' }
  select?: string[]
  include?: string[] // for relations
  groupBy?: string[]
  having?: Filter
}

export interface TableSchema {
  columns: ColumnDefinition[]
  primaryKey?: string | string[]
  foreignKeys?: ForeignKeyDefinition[]
  indexes?: IndexDefinition[]
  constraints?: ConstraintDefinition[]
}

export interface ColumnDefinition {
  name: string
  type: DataType
  nullable?: boolean
  defaultValue?: any
  unique?: boolean
  autoIncrement?: boolean
  comment?: string
}

export interface Migration {
  id: string
  version: number
  up: string | (() => Promise<void>)
  down: string | (() => Promise<void>)
  timestamp: Date
}

export interface DatabaseStats {
  size: number
  tableCount: number
  connectionCount: number
  queryRate: number
  cacheHitRate: number
  replicationLag?: number
  diskUsage: number
  memoryUsage: number
}

export interface VectorMatch {
  id: string
  score: number
  vector?: number[]
  metadata?: any
}

export enum IsolationLevel {
  ReadUncommitted = 'READ_UNCOMMITTED',
  ReadCommitted = 'READ_COMMITTED',
  RepeatableRead = 'REPEATABLE_READ',
  Serializable = 'SERIALIZABLE'
}

export enum DataType {
  // Numeric
  INTEGER = 'INTEGER',
  BIGINT = 'BIGINT',
  DECIMAL = 'DECIMAL',
  FLOAT = 'FLOAT',
  DOUBLE = 'DOUBLE',
  
  // String
  VARCHAR = 'VARCHAR',
  TEXT = 'TEXT',
  CHAR = 'CHAR',
  
  // Date/Time
  DATE = 'DATE',
  TIME = 'TIME',
  TIMESTAMP = 'TIMESTAMP',
  
  // Binary
  BLOB = 'BLOB',
  BINARY = 'BINARY',
  
  // JSON
  JSON = 'JSON',
  JSONB = 'JSONB',
  
  // Other
  BOOLEAN = 'BOOLEAN',
  UUID = 'UUID',
  ARRAY = 'ARRAY',
  ENUM = 'ENUM'
}