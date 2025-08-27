/**
 * PostgreSQL Database Provider Implementation
 * Using pg library with connection pooling
 */

import { Pool, PoolClient, QueryResult as PgQueryResult } from 'pg'
import { 
  DatabaseProvider, 
  Transaction, 
  QueryResult, 
  Filter, 
  QueryOptions,
  TableSchema,
  Migration,
  DatabaseStats,
  IsolationLevel 
} from './types'

export class PostgreSQLProvider implements DatabaseProvider {
  private pool: Pool
  private config: any
  
  constructor(config: any) {
    this.config = config
    this.pool = new Pool(config)
  }
  
  async connect(): Promise<void> {
    const client = await this.pool.connect()
    await client.query('SELECT 1')
    client.release()
  }
  
  async disconnect(): Promise<void> {
    await this.pool.end()
  }
  
  isConnected(): boolean {
    return !this.pool.ended
  }
  
  getConnectionPool(): Pool {
    return this.pool
  }
  
  async beginTransaction(): Promise<Transaction> {
    const client = await this.pool.connect()
    await client.query('BEGIN')
    
    return {
      id: `tx_${Date.now()}_${Math.random().toString(36).substring(7)}`,
      client,
      async savepoint(name: string) {
        await client.query(`SAVEPOINT ${name}`)
      },
      async releaseSavepoint(name: string) {
        await client.query(`RELEASE SAVEPOINT ${name}`)
      },
      async rollbackToSavepoint(name: string) {
        await client.query(`ROLLBACK TO SAVEPOINT ${name}`)
      }
    }
  }
  
  async commitTransaction(tx: Transaction): Promise<void> {
    const client = (tx as any).client as PoolClient
    await client.query('COMMIT')
    client.release()
  }
  
  async rollbackTransaction(tx: Transaction): Promise<void> {
    const client = (tx as any).client as PoolClient
    await client.query('ROLLBACK')
    client.release()
  }
  
  async query<T = any>(sql: string, params?: any[]): Promise<QueryResult<T>> {
    const start = Date.now()
    const result = await this.pool.query(sql, params)
    
    return {
      rows: result.rows,
      rowCount: result.rowCount || 0,
      fields: result.fields,
      command: result.command,
      duration: Date.now() - start
    }
  }
  
  async queryOne<T = any>(sql: string, params?: any[]): Promise<T | null> {
    const result = await this.query<T>(sql, params)
    return result.rows[0] || null
  }
  
  async queryMany<T = any>(sql: string, params?: any[]): Promise<T[]> {
    const result = await this.query<T>(sql, params)
    return result.rows
  }
  
  async insert<T = any>(table: string, data: Partial<T>): Promise<T> {
    const keys = Object.keys(data)
    const values = Object.values(data)
    const placeholders = keys.map((_, i) => `$${i + 1}`)
    
    const sql = `
      INSERT INTO ${table} (${keys.join(', ')})
      VALUES (${placeholders.join(', ')})
      RETURNING *
    `
    
    return this.queryOne<T>(sql, values) as Promise<T>
  }
  
  async insertMany<T = any>(table: string, data: Partial<T>[]): Promise<T[]> {
    if (data.length === 0) return []
    
    const keys = Object.keys(data[0])
    const values: any[] = []
    const placeholders: string[] = []
    
    data.forEach((row, rowIndex) => {
      const rowPlaceholders = keys.map((key, colIndex) => {
        const paramIndex = rowIndex * keys.length + colIndex + 1
        values.push((row as any)[key])
        return `$${paramIndex}`
      })
      placeholders.push(`(${rowPlaceholders.join(', ')})`)
    })
    
    const sql = `
      INSERT INTO ${table} (${keys.join(', ')})
      VALUES ${placeholders.join(', ')}
      RETURNING *
    `
    
    return this.queryMany<T>(sql, values)
  }
  
  async update<T = any>(table: string, id: string | number, data: Partial<T>): Promise<T> {
    const keys = Object.keys(data)
    const values = Object.values(data)
    const setClause = keys.map((key, i) => `${key} = $${i + 2}`).join(', ')
    
    const sql = `
      UPDATE ${table}
      SET ${setClause}
      WHERE id = $1
      RETURNING *
    `
    
    return this.queryOne<T>(sql, [id, ...values]) as Promise<T>
  }
  
  async updateMany<T = any>(table: string, filter: Filter, data: Partial<T>): Promise<number> {
    const { whereClause, whereValues } = this.buildWhereClause(filter)
    const keys = Object.keys(data)
    const values = Object.values(data)
    const setClause = keys.map((key, i) => `${key} = $${i + whereValues.length + 1}`).join(', ')
    
    const sql = `
      UPDATE ${table}
      SET ${setClause}
      ${whereClause}
    `
    
    const result = await this.query(sql, [...whereValues, ...values])
    return result.rowCount
  }
  
  async delete(table: string, id: string | number): Promise<boolean> {
    const sql = `DELETE FROM ${table} WHERE id = $1`
    const result = await this.query(sql, [id])
    return result.rowCount > 0
  }
  
  async deleteMany(table: string, filter: Filter): Promise<number> {
    const { whereClause, whereValues } = this.buildWhereClause(filter)
    const sql = `DELETE FROM ${table} ${whereClause}`
    const result = await this.query(sql, whereValues)
    return result.rowCount
  }
  
  async findById<T = any>(table: string, id: string | number): Promise<T | null> {
    const sql = `SELECT * FROM ${table} WHERE id = $1`
    return this.queryOne<T>(sql, [id])
  }
  
  async findMany<T = any>(table: string, filter?: Filter, options?: QueryOptions): Promise<T[]> {
    let sql = `SELECT ${options?.select ? options.select.join(', ') : '*'} FROM ${table}`
    const values: any[] = []
    
    if (filter) {
      const { whereClause, whereValues } = this.buildWhereClause(filter)
      sql += ` ${whereClause}`
      values.push(...whereValues)
    }
    
    if (options?.groupBy) {
      sql += ` GROUP BY ${options.groupBy.join(', ')}`
    }
    
    if (options?.having) {
      const { whereClause, whereValues } = this.buildWhereClause(options.having, values.length)
      sql += ` HAVING ${whereClause.replace('WHERE', '')}`
      values.push(...whereValues)
    }
    
    if (options?.orderBy) {
      const orderClauses = Object.entries(options.orderBy)
        .map(([col, dir]) => `${col} ${dir.toUpperCase()}`)
      sql += ` ORDER BY ${orderClauses.join(', ')}`
    }
    
    if (options?.limit) {
      sql += ` LIMIT ${options.limit}`
    }
    
    if (options?.offset) {
      sql += ` OFFSET ${options.offset}`
    }
    
    return this.queryMany<T>(sql, values)
  }
  
  async upsert<T = any>(table: string, data: Partial<T>, uniqueKeys: string[]): Promise<T> {
    const keys = Object.keys(data)
    const values = Object.values(data)
    const placeholders = keys.map((_, i) => `$${i + 1}`)
    const updateSet = keys
      .filter(k => !uniqueKeys.includes(k))
      .map(k => `${k} = EXCLUDED.${k}`)
      .join(', ')
    
    const sql = `
      INSERT INTO ${table} (${keys.join(', ')})
      VALUES (${placeholders.join(', ')})
      ON CONFLICT (${uniqueKeys.join(', ')})
      DO UPDATE SET ${updateSet}
      RETURNING *
    `
    
    return this.queryOne<T>(sql, values) as Promise<T>
  }
  
  async count(table: string, filter?: Filter): Promise<number> {
    let sql = `SELECT COUNT(*) as count FROM ${table}`
    const values: any[] = []
    
    if (filter) {
      const { whereClause, whereValues } = this.buildWhereClause(filter)
      sql += ` ${whereClause}`
      values.push(...whereValues)
    }
    
    const result = await this.queryOne<{ count: string }>(sql, values)
    return parseInt(result?.count || '0')
  }
  
  async exists(table: string, filter: Filter): Promise<boolean> {
    const count = await this.count(table, filter)
    return count > 0
  }
  
  async createTable(name: string, schema: TableSchema): Promise<void> {
    // Implementation for creating tables
    const columnDefs = schema.columns.map(col => {
      let def = `${col.name} ${this.mapDataType(col.type)}`
      if (!col.nullable) def += ' NOT NULL'
      if (col.unique) def += ' UNIQUE'
      if (col.defaultValue !== undefined) def += ` DEFAULT ${col.defaultValue}`
      return def
    }).join(', ')
    
    let sql = `CREATE TABLE IF NOT EXISTS ${name} (${columnDefs}`
    
    if (schema.primaryKey) {
      const pk = Array.isArray(schema.primaryKey) 
        ? schema.primaryKey.join(', ') 
        : schema.primaryKey
      sql += `, PRIMARY KEY (${pk})`
    }
    
    sql += ')'
    
    await this.query(sql)
    
    // Create indexes
    if (schema.indexes) {
      for (const index of schema.indexes) {
        await this.createIndex(name, index.columns, index.options)
      }
    }
  }
  
  async dropTable(name: string): Promise<void> {
    await this.query(`DROP TABLE IF EXISTS ${name} CASCADE`)
  }
  
  async alterTable(name: string, changes: any): Promise<void> {
    // Implementation for altering tables
    for (const change of changes) {
      let sql = `ALTER TABLE ${name} `
      
      switch (change.type) {
        case 'ADD_COLUMN':
          sql += `ADD COLUMN ${change.column.name} ${this.mapDataType(change.column.type)}`
          break
        case 'DROP_COLUMN':
          sql += `DROP COLUMN ${change.columnName}`
          break
        case 'RENAME_COLUMN':
          sql += `RENAME COLUMN ${change.oldName} TO ${change.newName}`
          break
        case 'MODIFY_COLUMN':
          sql += `ALTER COLUMN ${change.column.name} TYPE ${this.mapDataType(change.column.type)}`
          break
      }
      
      await this.query(sql)
    }
  }
  
  async tableExists(name: string): Promise<boolean> {
    const result = await this.queryOne<{ exists: boolean }>(`
      SELECT EXISTS (
        SELECT FROM information_schema.tables 
        WHERE table_schema = 'public' 
        AND table_name = $1
      )
    `, [name])
    
    return result?.exists || false
  }
  
  async getTableSchema(name: string): Promise<TableSchema> {
    const columns = await this.queryMany(`
      SELECT 
        column_name,
        data_type,
        is_nullable,
        column_default,
        character_maximum_length
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1
      ORDER BY ordinal_position
    `, [name])
    
    return {
      columns: columns.map(col => ({
        name: col.column_name,
        type: this.reverseMapDataType(col.data_type),
        nullable: col.is_nullable === 'YES',
        defaultValue: col.column_default
      }))
    }
  }
  
  async runMigration(migration: Migration): Promise<void> {
    const tx = await this.beginTransaction()
    
    try {
      // Run migration
      if (typeof migration.up === 'string') {
        await this.query(migration.up)
      } else {
        await migration.up()
      }
      
      // Record migration
      await this.insert('_migrations', {
        id: migration.id,
        version: migration.version,
        applied_at: new Date()
      })
      
      await this.commitTransaction(tx)
    } catch (error) {
      await this.rollbackTransaction(tx)
      throw error
    }
  }
  
  async getMigrationHistory(): Promise<any[]> {
    const exists = await this.tableExists('_migrations')
    if (!exists) {
      await this.query(`
        CREATE TABLE _migrations (
          id VARCHAR(255) PRIMARY KEY,
          version INTEGER NOT NULL,
          applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `)
    }
    
    return this.queryMany('SELECT * FROM _migrations ORDER BY version')
  }
  
  async createIndex(table: string, columns: string[], options?: any): Promise<void> {
    const indexName = options?.name || `idx_${table}_${columns.join('_')}`
    const unique = options?.unique ? 'UNIQUE' : ''
    const concurrent = options?.concurrent ? 'CONCURRENTLY' : ''
    const method = options?.method || 'btree'
    
    const sql = `
      CREATE ${unique} INDEX ${concurrent} IF NOT EXISTS ${indexName}
      ON ${table} USING ${method} (${columns.join(', ')})
    `
    
    await this.query(sql)
  }
  
  async dropIndex(table: string, indexName: string): Promise<void> {
    await this.query(`DROP INDEX IF EXISTS ${indexName}`)
  }
  
  async analyze(table: string): Promise<any> {
    await this.query(`ANALYZE ${table}`)
    
    const stats = await this.queryMany(`
      SELECT 
        schemaname,
        tablename,
        attname,
        n_distinct,
        avg_width,
        correlation
      FROM pg_stats
      WHERE tablename = $1
    `, [table])
    
    return { table, stats }
  }
  
  async vacuum(table?: string): Promise<void> {
    const sql = table ? `VACUUM ${table}` : 'VACUUM'
    await this.query(sql)
  }
  
  async getStats(): Promise<DatabaseStats> {
    const [dbSize, tableCount, connections, cacheHit] = await Promise.all([
      this.queryOne<{ size: string }>(`
        SELECT pg_database_size(current_database()) as size
      `),
      this.queryOne<{ count: string }>(`
        SELECT COUNT(*) as count 
        FROM information_schema.tables 
        WHERE table_schema = 'public'
      `),
      this.queryOne<{ count: string }>(`
        SELECT COUNT(*) as count 
        FROM pg_stat_activity
      `),
      this.queryOne<{ ratio: number }>(`
        SELECT 
          sum(heap_blks_hit) / (sum(heap_blks_hit) + sum(heap_blks_read)) as ratio
        FROM pg_statio_user_tables
      `)
    ])
    
    return {
      size: parseInt(dbSize?.size || '0'),
      tableCount: parseInt(tableCount?.count || '0'),
      connectionCount: parseInt(connections?.count || '0'),
      queryRate: 0, // Would need time-series tracking
      cacheHitRate: cacheHit?.ratio || 0,
      diskUsage: parseInt(dbSize?.size || '0'),
      memoryUsage: 0 // Would need pg_stat_activity analysis
    }
  }
  
  async getSlowQueries(threshold: number = 1000): Promise<any[]> {
    return this.queryMany(`
      SELECT 
        query,
        mean_exec_time,
        calls,
        total_exec_time,
        min_exec_time,
        max_exec_time
      FROM pg_stat_statements
      WHERE mean_exec_time > $1
      ORDER BY mean_exec_time DESC
      LIMIT 100
    `, [threshold])
  }
  
  async getActiveConnections(): Promise<number> {
    const result = await this.queryOne<{ count: string }>(`
      SELECT COUNT(*) as count FROM pg_stat_activity
    `)
    return parseInt(result?.count || '0')
  }
  
  // Helper methods
  private buildWhereClause(filter: Filter, paramOffset: number = 0): { whereClause: string; whereValues: any[] } {
    const conditions: string[] = []
    const values: any[] = []
    let paramCount = paramOffset
    
    for (const [key, value] of Object.entries(filter)) {
      if (value === null || value === undefined) {
        conditions.push(`${key} IS NULL`)
      } else if (typeof value === 'object' && !Array.isArray(value)) {
        // Handle operators
        for (const [op, opValue] of Object.entries(value)) {
          paramCount++
          values.push(opValue)
          
          switch (op) {
            case '$eq':
              conditions.push(`${key} = $${paramCount}`)
              break
            case '$ne':
              conditions.push(`${key} != $${paramCount}`)
              break
            case '$gt':
              conditions.push(`${key} > $${paramCount}`)
              break
            case '$gte':
              conditions.push(`${key} >= $${paramCount}`)
              break
            case '$lt':
              conditions.push(`${key} < $${paramCount}`)
              break
            case '$lte':
              conditions.push(`${key} <= $${paramCount}`)
              break
            case '$in':
              conditions.push(`${key} = ANY($${paramCount})`)
              break
            case '$nin':
              conditions.push(`${key} != ALL($${paramCount})`)
              break
            case '$like':
              conditions.push(`${key} LIKE $${paramCount}`)
              break
            case '$regex':
              conditions.push(`${key} ~ $${paramCount}`)
              break
          }
        }
      } else {
        paramCount++
        values.push(value)
        conditions.push(`${key} = $${paramCount}`)
      }
    }
    
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
    return { whereClause, whereValues: values }
  }
  
  private mapDataType(type: any): string {
    // Map abstract types to PostgreSQL types
    const typeMap: Record<string, string> = {
      'INTEGER': 'INTEGER',
      'BIGINT': 'BIGINT',
      'DECIMAL': 'DECIMAL',
      'FLOAT': 'REAL',
      'DOUBLE': 'DOUBLE PRECISION',
      'VARCHAR': 'VARCHAR(255)',
      'TEXT': 'TEXT',
      'DATE': 'DATE',
      'TIMESTAMP': 'TIMESTAMP',
      'BOOLEAN': 'BOOLEAN',
      'JSON': 'JSON',
      'JSONB': 'JSONB',
      'UUID': 'UUID'
    }
    
    return typeMap[type] || 'TEXT'
  }
  
  private reverseMapDataType(pgType: string): any {
    const typeMap: Record<string, string> = {
      'integer': 'INTEGER',
      'bigint': 'BIGINT',
      'numeric': 'DECIMAL',
      'real': 'FLOAT',
      'double precision': 'DOUBLE',
      'character varying': 'VARCHAR',
      'text': 'TEXT',
      'date': 'DATE',
      'timestamp': 'TIMESTAMP',
      'boolean': 'BOOLEAN',
      'json': 'JSON',
      'jsonb': 'JSONB',
      'uuid': 'UUID'
    }
    
    return typeMap[pgType.toLowerCase()] || 'TEXT'
  }
}