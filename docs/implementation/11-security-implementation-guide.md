# Security Implementation Guide

## Overview

This guide provides comprehensive security implementation for Trip Sync v2 on Coolify infrastructure, focusing on defense-in-depth with open-source tools.

## Security Architecture

### 1. Authentication & Authorization

#### JWT Implementation

```typescript
// packages/api/src/security/jwt.service.ts
import { SignJWT, jwtVerify } from 'jose';
import { inject, injectable } from 'tsyringe';
import { ConfigService } from '../config/config.service';
import { CacheService } from '../cache/cache.service';

export interface TokenPayload {
  sub: string;
  email: string;
  roles: string[];
  permissions: string[];
  tenantId?: string;
  sessionId: string;
  iat: number;
  exp: number;
}

@injectable()
export class JWTService {
  private readonly secret: Uint8Array;
  private readonly publicKey: string;
  
  constructor(
    @inject('ConfigService') private config: ConfigService,
    @inject('CacheService') private cache: CacheService
  ) {
    this.secret = new TextEncoder().encode(config.get('JWT_SECRET'));
    this.publicKey = config.get('JWT_PUBLIC_KEY');
  }

  async generateTokenPair(payload: Omit<TokenPayload, 'iat' | 'exp'>): Promise<{
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
  }> {
    const accessToken = await new SignJWT(payload)
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(this.secret);

    const refreshToken = await new SignJWT({ 
      sub: payload.sub, 
      sessionId: payload.sessionId 
    })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuedAt()
      .setExpirationTime('7d')
      .sign(this.secret);

    // Store refresh token in Redis
    await this.cache.set(
      `refresh_token:${payload.sessionId}`,
      { userId: payload.sub, refreshToken },
      604800 // 7 days
    );

    return {
      accessToken,
      refreshToken,
      expiresIn: 900 // 15 minutes
    };
  }

  async verifyToken(token: string): Promise<TokenPayload> {
    try {
      // Check if token is blacklisted
      const isBlacklisted = await this.cache.get(`blacklist:${token}`);
      if (isBlacklisted) {
        throw new Error('Token has been revoked');
      }

      const { payload } = await jwtVerify(token, this.secret);
      return payload as TokenPayload;
    } catch (error) {
      throw new Error('Invalid token');
    }
  }

  async revokeToken(token: string, payload: TokenPayload): Promise<void> {
    const ttl = payload.exp - Math.floor(Date.now() / 1000);
    if (ttl > 0) {
      await this.cache.set(`blacklist:${token}`, true, ttl);
    }
  }

  async refreshAccessToken(refreshToken: string): Promise<{
    accessToken: string;
    expiresIn: number;
  }> {
    const { payload } = await jwtVerify(refreshToken, this.secret);
    const sessionData = await this.cache.get(
      `refresh_token:${payload.sessionId}`
    );

    if (!sessionData || sessionData.refreshToken !== refreshToken) {
      throw new Error('Invalid refresh token');
    }

    // Get user data and generate new access token
    const userData = await this.getUserData(payload.sub as string);
    
    const accessToken = await new SignJWT({
      sub: userData.id,
      email: userData.email,
      roles: userData.roles,
      permissions: userData.permissions,
      tenantId: userData.tenantId,
      sessionId: payload.sessionId as string
    })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(this.secret);

    return { accessToken, expiresIn: 900 };
  }

  private async getUserData(userId: string): Promise<any> {
    // Implement user data fetching
    return {};
  }
}
```

#### RBAC Implementation

```typescript
// packages/api/src/security/rbac.service.ts
import { inject, injectable } from 'tsyringe';
import { DatabaseService } from '../database/database.service';
import { CacheService } from '../cache/cache.service';

export interface Permission {
  id: string;
  resource: string;
  action: string;
  conditions?: Record<string, any>;
}

export interface Role {
  id: string;
  name: string;
  permissions: Permission[];
  inherits?: string[];
}

@injectable()
export class RBACService {
  constructor(
    @inject('DatabaseService') private db: DatabaseService,
    @inject('CacheService') private cache: CacheService
  ) {}

  async getUserPermissions(userId: string, tenantId?: string): Promise<Permission[]> {
    const cacheKey = `permissions:${userId}:${tenantId || 'global'}`;
    
    // Check cache first
    const cached = await this.cache.get<Permission[]>(cacheKey);
    if (cached) return cached;

    // Get user roles
    const userRoles = await this.db.prisma.userRole.findMany({
      where: { 
        userId, 
        ...(tenantId && { tenantId })
      },
      include: {
        role: {
          include: {
            permissions: true
          }
        }
      }
    });

    // Collect all permissions
    const permissions = new Map<string, Permission>();
    
    for (const userRole of userRoles) {
      // Add direct permissions
      for (const perm of userRole.role.permissions) {
        const key = `${perm.resource}:${perm.action}`;
        permissions.set(key, perm);
      }
      
      // Process inherited roles
      if (userRole.role.inherits) {
        const inheritedPerms = await this.getInheritedPermissions(
          userRole.role.inherits
        );
        inheritedPerms.forEach(perm => {
          const key = `${perm.resource}:${perm.action}`;
          permissions.set(key, perm);
        });
      }
    }

    const result = Array.from(permissions.values());
    
    // Cache for 5 minutes
    await this.cache.set(cacheKey, result, 300);
    
    return result;
  }

  async checkPermission(
    userId: string,
    resource: string,
    action: string,
    context?: Record<string, any>
  ): Promise<boolean> {
    const permissions = await this.getUserPermissions(
      userId,
      context?.tenantId
    );

    const permission = permissions.find(
      p => p.resource === resource && p.action === action
    );

    if (!permission) return false;

    // Check conditions if present
    if (permission.conditions) {
      return this.evaluateConditions(permission.conditions, context);
    }

    return true;
  }

  private evaluateConditions(
    conditions: Record<string, any>,
    context?: Record<string, any>
  ): boolean {
    if (!context) return false;

    for (const [key, value] of Object.entries(conditions)) {
      if (typeof value === 'object' && value !== null) {
        // Handle complex conditions
        if (value.$eq !== undefined && context[key] !== value.$eq) return false;
        if (value.$ne !== undefined && context[key] === value.$ne) return false;
        if (value.$in !== undefined && !value.$in.includes(context[key])) return false;
        if (value.$nin !== undefined && value.$nin.includes(context[key])) return false;
      } else {
        // Simple equality check
        if (context[key] !== value) return false;
      }
    }

    return true;
  }

  private async getInheritedPermissions(roleIds: string[]): Promise<Permission[]> {
    // Implement role inheritance logic
    return [];
  }
}
```

### 2. API Security

#### Rate Limiting

```typescript
// packages/api/src/security/rate-limiter.ts
import { Context, Next } from 'hono';
import { Redis } from 'ioredis';
import { inject, injectable } from 'tsyringe';

export interface RateLimitConfig {
  windowMs: number;
  max: number;
  keyGenerator?: (c: Context) => string;
  skipSuccessfulRequests?: boolean;
  skipFailedRequests?: boolean;
}

@injectable()
export class RateLimiter {
  private readonly configs: Map<string, RateLimitConfig> = new Map();
  
  constructor(@inject('Redis') private redis: Redis) {
    // Define rate limit tiers
    this.configs.set('public', { windowMs: 60000, max: 60 });
    this.configs.set('authenticated', { windowMs: 60000, max: 600 });
    this.configs.set('premium', { windowMs: 60000, max: 6000 });
    this.configs.set('strict', { windowMs: 60000, max: 10 });
  }

  middleware(tier: string = 'public') {
    const config = this.configs.get(tier) || this.configs.get('public')!;
    
    return async (c: Context, next: Next) => {
      const key = this.generateKey(c, config);
      const now = Date.now();
      const windowStart = now - config.windowMs;
      
      // Use Redis sorted set for sliding window
      const pipe = this.redis.pipeline();
      pipe.zremrangebyscore(key, '-inf', windowStart);
      pipe.zadd(key, now, `${now}-${Math.random()}`);
      pipe.zcard(key);
      pipe.expire(key, Math.ceil(config.windowMs / 1000));
      
      const results = await pipe.exec();
      const count = results?.[2]?.[1] as number || 0;
      
      // Set rate limit headers
      c.header('X-RateLimit-Limit', config.max.toString());
      c.header('X-RateLimit-Remaining', Math.max(0, config.max - count).toString());
      c.header('X-RateLimit-Reset', new Date(now + config.windowMs).toISOString());
      
      if (count > config.max) {
        c.status(429);
        return c.json({
          error: 'Too Many Requests',
          message: 'Rate limit exceeded',
          retryAfter: config.windowMs / 1000
        });
      }
      
      await next();
    };
  }

  private generateKey(c: Context, config: RateLimitConfig): string {
    if (config.keyGenerator) {
      return config.keyGenerator(c);
    }
    
    const userId = c.get('userId');
    const ip = c.req.header('x-forwarded-for') || 
                c.req.header('x-real-ip') || 
                'unknown';
    
    return userId ? `rate_limit:user:${userId}` : `rate_limit:ip:${ip}`;
  }
}
```

#### Input Validation & Sanitization

```typescript
// packages/api/src/security/validation.middleware.ts
import { Context, Next } from 'hono';
import { z } from 'zod';
import DOMPurify from 'isomorphic-dompurify';
import { createHash } from 'crypto';

export class ValidationMiddleware {
  static body<T extends z.ZodType>(schema: T) {
    return async (c: Context, next: Next) => {
      try {
        const body = await c.req.json();
        const validated = schema.parse(body);
        
        // Sanitize string fields
        const sanitized = this.sanitizeObject(validated);
        
        c.set('validatedBody', sanitized);
        await next();
      } catch (error) {
        if (error instanceof z.ZodError) {
          return c.json({
            error: 'Validation Error',
            details: error.errors
          }, 400);
        }
        throw error;
      }
    };
  }

  static query<T extends z.ZodType>(schema: T) {
    return async (c: Context, next: Next) => {
      try {
        const query = c.req.query();
        const validated = schema.parse(query);
        const sanitized = this.sanitizeObject(validated);
        
        c.set('validatedQuery', sanitized);
        await next();
      } catch (error) {
        if (error instanceof z.ZodError) {
          return c.json({
            error: 'Validation Error',
            details: error.errors
          }, 400);
        }
        throw error;
      }
    };
  }

  private static sanitizeObject(obj: any): any {
    if (typeof obj === 'string') {
      // Remove HTML and script tags
      return DOMPurify.sanitize(obj, { 
        ALLOWED_TAGS: [],
        ALLOWED_ATTR: []
      });
    }
    
    if (Array.isArray(obj)) {
      return obj.map(item => this.sanitizeObject(item));
    }
    
    if (obj && typeof obj === 'object') {
      const sanitized: any = {};
      for (const [key, value] of Object.entries(obj)) {
        sanitized[key] = this.sanitizeObject(value);
      }
      return sanitized;
    }
    
    return obj;
  }

  static csrf() {
    return async (c: Context, next: Next) => {
      const method = c.req.method;
      
      // Skip CSRF for safe methods
      if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
        return next();
      }
      
      const token = c.req.header('X-CSRF-Token') || 
                   c.req.query('_csrf') ||
                   (await c.req.parseBody())['_csrf'];
      
      const sessionToken = c.get('csrfToken');
      
      if (!token || token !== sessionToken) {
        return c.json({ error: 'Invalid CSRF token' }, 403);
      }
      
      await next();
    };
  }
}
```

### 3. Data Security

#### Encryption Service

```typescript
// packages/api/src/security/encryption.service.ts
import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'crypto';
import { promisify } from 'util';
import { inject, injectable } from 'tsyringe';
import { ConfigService } from '../config/config.service';

const scryptAsync = promisify(scrypt);

@injectable()
export class EncryptionService {
  private readonly algorithm = 'aes-256-gcm';
  private key: Buffer;
  
  constructor(@inject('ConfigService') private config: ConfigService) {}

  async initialize(): Promise<void> {
    const password = this.config.get('ENCRYPTION_KEY');
    const salt = this.config.get('ENCRYPTION_SALT');
    this.key = (await scryptAsync(password, salt, 32)) as Buffer;
  }

  async encrypt(text: string): Promise<string> {
    const iv = randomBytes(16);
    const cipher = createCipheriv(this.algorithm, this.key, iv);
    
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    
    const authTag = cipher.getAuthTag();
    
    return iv.toString('hex') + ':' + authTag.toString('hex') + ':' + encrypted;
  }

  async decrypt(encryptedText: string): Promise<string> {
    const parts = encryptedText.split(':');
    const iv = Buffer.from(parts[0], 'hex');
    const authTag = Buffer.from(parts[1], 'hex');
    const encrypted = parts[2];
    
    const decipher = createDecipheriv(this.algorithm, this.key, iv);
    decipher.setAuthTag(authTag);
    
    let decrypted = decipher.update(encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    
    return decrypted;
  }

  async hashPassword(password: string): Promise<string> {
    const salt = randomBytes(16).toString('hex');
    const hash = (await scryptAsync(password, salt, 64)) as Buffer;
    return salt + ':' + hash.toString('hex');
  }

  async verifyPassword(password: string, hashedPassword: string): Promise<boolean> {
    const [salt, hash] = hashedPassword.split(':');
    const hashBuffer = Buffer.from(hash, 'hex');
    const derivedKey = (await scryptAsync(password, salt, 64)) as Buffer;
    return hashBuffer.compare(derivedKey) === 0;
  }
}
```

#### Database Security (Row-Level Security)

```sql
-- migrations/add_rls_policies.sql

-- Enable RLS on all tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE activities ENABLE ROW LEVEL SECURITY;

-- Users can only see their own data
CREATE POLICY users_isolation ON users
  FOR ALL
  USING (id = current_setting('app.current_user_id')::uuid);

-- Trips visibility based on membership
CREATE POLICY trips_access ON trips
  FOR SELECT
  USING (
    owner_id = current_setting('app.current_user_id')::uuid
    OR id IN (
      SELECT trip_id FROM trip_members
      WHERE user_id = current_setting('app.current_user_id')::uuid
    )
  );

-- Trip modifications only by owner
CREATE POLICY trips_modify ON trips
  FOR UPDATE
  USING (owner_id = current_setting('app.current_user_id')::uuid);

CREATE POLICY trips_delete ON trips
  FOR DELETE
  USING (owner_id = current_setting('app.current_user_id')::uuid);

-- Bookings based on trip access
CREATE POLICY bookings_access ON bookings
  FOR ALL
  USING (
    trip_id IN (
      SELECT id FROM trips
      WHERE owner_id = current_setting('app.current_user_id')::uuid
        OR id IN (
          SELECT trip_id FROM trip_members
          WHERE user_id = current_setting('app.current_user_id')::uuid
        )
    )
  );

-- Multi-tenant isolation
CREATE POLICY tenant_isolation ON ALL TABLES IN SCHEMA public
  FOR ALL
  USING (
    tenant_id = current_setting('app.current_tenant_id')::uuid
    OR tenant_id IS NULL
  );
```

### 4. Infrastructure Security

#### Docker Security Configuration

```yaml
# docker-compose.security.yml
version: '3.8'

services:
  api:
    security_opt:
      - no-new-privileges:true
    cap_drop:
      - ALL
    cap_add:
      - NET_BIND_SERVICE
    read_only: true
    tmpfs:
      - /tmp
      - /app/tmp
    user: "node:node"
    environment:
      NODE_ENV: production
    healthcheck:
      test: ["CMD", "wget", "--quiet", "--tries=1", "--spider", "http://localhost:3000/health"]
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 40s

  postgres:
    security_opt:
      - no-new-privileges:true
    cap_drop:
      - ALL
    cap_add:
      - CHOWN
      - SETUID
      - SETGID
    environment:
      POSTGRES_PASSWORD_FILE: /run/secrets/db_password
      POSTGRES_INITDB_ARGS: "--data-checksums"
    secrets:
      - db_password
    command:
      - postgres
      - -c
      - ssl=on
      - -c
      - ssl_cert_file=/var/lib/postgresql/server.crt
      - -c
      - ssl_key_file=/var/lib/postgresql/server.key

  redis:
    security_opt:
      - no-new-privileges:true
    cap_drop:
      - ALL
    cap_add:
      - SETUID
      - SETGID
    command: redis-server --requirepass ${REDIS_PASSWORD} --appendonly yes

secrets:
  db_password:
    external: true
```

#### Network Security

```typescript
// packages/api/src/security/network.security.ts
import { Context, Next } from 'hono';
import { createHash } from 'crypto';

export class NetworkSecurity {
  static helmet() {
    return async (c: Context, next: Next) => {
      // Security headers
      c.header('X-Content-Type-Options', 'nosniff');
      c.header('X-Frame-Options', 'DENY');
      c.header('X-XSS-Protection', '1; mode=block');
      c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
      c.header('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
      
      // Content Security Policy
      const nonce = randomBytes(16).toString('base64');
      c.set('nonce', nonce);
      
      c.header('Content-Security-Policy', [
        "default-src 'self'",
        `script-src 'self' 'nonce-${nonce}'`,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: https:",
        "font-src 'self' data:",
        "connect-src 'self' wss://",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "upgrade-insecure-requests"
      ].join('; '));
      
      // HSTS
      c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
      
      await next();
    };
  }

  static cors(options: {
    origin: string | string[] | ((origin: string) => boolean);
    credentials?: boolean;
    maxAge?: number;
  }) {
    return async (c: Context, next: Next) => {
      const origin = c.req.header('Origin');
      
      if (origin) {
        let allowed = false;
        
        if (typeof options.origin === 'string') {
          allowed = origin === options.origin;
        } else if (Array.isArray(options.origin)) {
          allowed = options.origin.includes(origin);
        } else if (typeof options.origin === 'function') {
          allowed = options.origin(origin);
        }
        
        if (allowed) {
          c.header('Access-Control-Allow-Origin', origin);
          c.header('Vary', 'Origin');
        }
      }
      
      if (options.credentials) {
        c.header('Access-Control-Allow-Credentials', 'true');
      }
      
      if (c.req.method === 'OPTIONS') {
        c.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
        c.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-CSRF-Token');
        c.header('Access-Control-Max-Age', (options.maxAge || 86400).toString());
        return c.text('', 204);
      }
      
      await next();
    };
  }
}
```

### 5. Security Monitoring

#### Audit Logging

```typescript
// packages/api/src/security/audit.service.ts
import { inject, injectable } from 'tsyringe';
import { DatabaseService } from '../database/database.service';
import { LoggerService } from '../logging/logger.service';

export interface AuditLog {
  id: string;
  timestamp: Date;
  userId?: string;
  action: string;
  resource: string;
  resourceId?: string;
  result: 'success' | 'failure' | 'error';
  ip: string;
  userAgent: string;
  metadata?: Record<string, any>;
  riskScore?: number;
}

@injectable()
export class AuditService {
  constructor(
    @inject('DatabaseService') private db: DatabaseService,
    @inject('LoggerService') private logger: LoggerService
  ) {}

  async log(entry: Omit<AuditLog, 'id' | 'timestamp'>): Promise<void> {
    const riskScore = this.calculateRiskScore(entry);
    
    const auditLog = await this.db.prisma.auditLog.create({
      data: {
        ...entry,
        riskScore,
        metadata: entry.metadata ? JSON.stringify(entry.metadata) : null
      }
    });

    // Alert on high-risk activities
    if (riskScore > 0.7) {
      await this.alertHighRiskActivity(auditLog);
    }

    // Stream to log aggregation
    this.logger.info('AUDIT', {
      ...auditLog,
      type: 'audit_log'
    });
  }

  private calculateRiskScore(entry: Omit<AuditLog, 'id' | 'timestamp'>): number {
    let score = 0;

    // Failed attempts increase risk
    if (entry.result === 'failure') score += 0.3;
    if (entry.result === 'error') score += 0.2;

    // Sensitive actions
    const sensitiveActions = ['delete', 'export', 'admin', 'permission'];
    if (sensitiveActions.some(action => entry.action.includes(action))) {
      score += 0.3;
    }

    // Sensitive resources
    const sensitiveResources = ['user', 'payment', 'booking', 'settings'];
    if (sensitiveResources.some(resource => entry.resource.includes(resource))) {
      score += 0.2;
    }

    // Anonymous actions
    if (!entry.userId) score += 0.2;

    // Time-based anomalies (e.g., unusual hours)
    const hour = new Date().getHours();
    if (hour < 6 || hour > 22) score += 0.1;

    return Math.min(score, 1);
  }

  private async alertHighRiskActivity(log: AuditLog): Promise<void> {
    // Send alerts to monitoring system
    await this.logger.error('HIGH_RISK_ACTIVITY', {
      auditLogId: log.id,
      userId: log.userId,
      action: log.action,
      resource: log.resource,
      riskScore: log.riskScore
    });

    // Could also send to external alerting service
  }

  async getAnomalies(userId: string, timeWindow: number = 3600000): Promise<any[]> {
    const cutoff = new Date(Date.now() - timeWindow);
    
    const logs = await this.db.prisma.auditLog.findMany({
      where: {
        userId,
        timestamp: { gte: cutoff }
      },
      orderBy: { timestamp: 'desc' }
    });

    // Detect anomalies
    const anomalies = [];
    
    // Rapid succession of failed attempts
    const failures = logs.filter(l => l.result === 'failure');
    if (failures.length > 5) {
      anomalies.push({
        type: 'excessive_failures',
        count: failures.length,
        severity: 'high'
      });
    }

    // Unusual access patterns
    const resources = new Set(logs.map(l => l.resource));
    if (resources.size > 10) {
      anomalies.push({
        type: 'unusual_access_pattern',
        resourceCount: resources.size,
        severity: 'medium'
      });
    }

    return anomalies;
  }
}
```

## Security Checklist

### Application Security
- [ ] JWT tokens with refresh mechanism
- [ ] RBAC with permission inheritance
- [ ] Input validation on all endpoints
- [ ] Output encoding for XSS prevention
- [ ] CSRF protection on state-changing operations
- [ ] Rate limiting by tier
- [ ] SQL injection prevention via parameterized queries
- [ ] Password hashing with scrypt
- [ ] Field-level encryption for PII

### Infrastructure Security
- [ ] TLS/SSL on all connections
- [ ] Docker security hardening
- [ ] Network segmentation
- [ ] Secrets management
- [ ] Regular security updates
- [ ] Firewall rules configured
- [ ] DDoS protection (Cloudflare)

### Data Security
- [ ] Encryption at rest
- [ ] Encryption in transit
- [ ] Row-level security policies
- [ ] Regular backups with encryption
- [ ] Data retention policies
- [ ] GDPR compliance measures

### Monitoring & Compliance
- [ ] Audit logging enabled
- [ ] Anomaly detection configured
- [ ] Security alerts set up
- [ ] Vulnerability scanning
- [ ] Penetration testing schedule
- [ ] Compliance documentation

## Security Response Plan

### Incident Response
1. **Detection**: Monitor audit logs and alerts
2. **Containment**: Isolate affected systems
3. **Investigation**: Analyze logs and traces
4. **Eradication**: Remove threat and patch vulnerabilities
5. **Recovery**: Restore from clean backups
6. **Lessons Learned**: Document and improve

### Emergency Contacts
- Security Team Lead: [Contact]
- Infrastructure Team: [Contact]
- Legal/Compliance: [Contact]
- External Security Firm: [Contact]

## Cost Considerations

### Open-Source Security Stack
- **Total Additional Cost**: $0/month
- All security features implemented with open-source tools
- No external security service dependencies
- Self-hosted vulnerability scanning with Trivy
- Free SSL certificates via Let's Encrypt

### Security Tools
- **Application Security**: OWASP ZAP (free scanning)
- **Container Security**: Trivy (free vulnerability scanning)
- **Secret Management**: Docker secrets + encrypted env files
- **SSL/TLS**: Let's Encrypt (free certificates)
- **WAF**: Modsecurity (self-hosted)