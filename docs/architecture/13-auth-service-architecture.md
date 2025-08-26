# Section 13: Authentication Service Architecture

## 13.1 Auth Service Overview

### Supabase Auth Integration Strategy
Trip Sync v2 leverages **Supabase Auth** as the primary authentication provider while maintaining clean abstractions for flexibility and testability.

### Service Responsibilities
The authentication service acts as an abstraction layer over Supabase Auth, handling:
- User authentication via Supabase (JWT, OAuth, MFA)
- Authorization with Supabase RLS and custom RBAC
- Session management through Supabase Sessions
- Token lifecycle managed by Supabase
- Security event logging and monitoring
- Password management via Supabase Auth
- Device fingerprinting and trust (custom layer)

### Architecture Principles
```typescript
// Core Design Principles with Supabase
export const AuthServicePrinciples = {
  abstraction: 'Clean interfaces over Supabase Auth',
  security: 'Supabase RLS + custom authorization layer',
  scalability: 'Leverages Supabase edge infrastructure',
  reliability: 'Supabase 99.9% uptime + fallback strategies',
  performance: '<50ms with Supabase edge functions',
  compliance: 'GDPR, CCPA, SOC2 via Supabase'
```

## 13.2 Service Architecture

### Component Structure
```typescript
// Auth Service Module Structure
auth-service/
├── src/
│   ├── api/
│   │   ├── controllers/
│   │   │   ├── auth.controller.ts
│   │   │   ├── oauth.controller.ts
│   │   │   ├── mfa.controller.ts
│   │   │   └── session.controller.ts
│   │   ├── middleware/
│   │   │   ├── rate-limit.middleware.ts
│   │   │   ├── security.middleware.ts
│   │   │   └── validation.middleware.ts
│   │   └── validators/
│   │       ├── auth.validator.ts
│   │       └── user.validator.ts
│   ├── domain/
│   │   ├── entities/
│   │   │   ├── user.entity.ts
│   │   │   ├── session.entity.ts
│   │   │   └── device.entity.ts
│   │   ├── value-objects/
│   │   │   ├── email.vo.ts
│   │   │   ├── password.vo.ts
│   │   │   └── token.vo.ts
│   │   └── services/
│   │       ├── auth.service.ts
│   │       ├── token.service.ts
│   │       ├── mfa.service.ts
│   │       └── password.service.ts
│   ├── infrastructure/
│   │   ├── database/
│   │   │   ├── repositories/
│   │   │   ├── migrations/
│   │   │   └── seeds/
│   │   ├── cache/
│   │   │   └── redis.client.ts
│   │   ├── providers/
│   │   │   ├── oauth/
│   │   │   ├── email/
│   │   │   └── sms/
│   │   └── security/
│   │       ├── encryption.service.ts
│   │       └── hashing.service.ts
│   └── config/
│       ├── auth.config.ts
│       ├── oauth.config.ts
│       └── security.config.ts
```

### Core Authentication Flow
```typescript
// Main Authentication Service with Supabase Abstraction
@Injectable()
export class AuthenticationService {
  constructor(
    private readonly supabase: SupabaseClient,
    private readonly authAdapter: IAuthAdapter, // Abstraction layer
    private readonly userRepository: UserRepository,
    private readonly sessionService: SessionService,
    private readonly eventBus: EventBus,
    private readonly logger: Logger,
    private readonly metrics: MetricsService
  ) {}
  
  // Supabase Auth Adapter Interface
  interface IAuthAdapter {
    signIn(credentials: LoginCredentials): Promise<AuthResult>;
    signOut(sessionId: string): Promise<void>;
    refreshToken(refreshToken: string): Promise<TokenPair>;
    verifyOtp(phone: string, token: string): Promise<AuthResult>;
  }

  async authenticate(
    credentials: LoginCredentials,
    context: AuthContext
  ): Promise<AuthenticationResult> {
    const startTime = Date.now();
    
    try {
      // 1. Validate credentials
      const user = await this.validateCredentials(credentials);
      
      // 2. Check account status
      await this.checkAccountStatus(user);
      
      // 3. Verify device trust
      const deviceTrust = await this.verifyDevice(context.device, user);
      
      // 4. Handle MFA if required
      if (this.requiresMFA(user, deviceTrust)) {
        return this.initiateMFA(user, context);
      }
      
      // 5. Create session
      const session = await this.sessionService.createSession({
        userId: user.id,
        deviceId: context.device.id,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent
      });
      
      // 6. Generate tokens
      const tokens = await this.tokenService.generateTokenPair({
        userId: user.id,
        sessionId: session.id,
        roles: user.roles,
        permissions: user.permissions
      });
      
      // 7. Log security event
      await this.logSecurityEvent('LOGIN_SUCCESS', user, context);
      
      // 8. Emit authentication event
      await this.eventBus.publish(new UserAuthenticatedEvent({
        userId: user.id,
        sessionId: session.id,
        timestamp: new Date()
      }));
      
      // 9. Record metrics
      this.metrics.recordAuthentication({
        success: true,
        duration: Date.now() - startTime,
        method: credentials.type
      });
      
      return {
        success: true,
        tokens,
        session,
        user: this.sanitizeUser(user),
        requiresMFA: false
      };
      
    } catch (error) {
      await this.handleAuthenticationError(error, credentials, context);
      throw error;
    }
  }

  private async validateCredentials(
    credentials: LoginCredentials
  ): Promise<User> {
    const user = await this.userRepository.findByEmail(credentials.email);
    
    if (!user) {
      // Prevent timing attacks
      await this.hashingService.hash('dummy_password');
      throw new InvalidCredentialsError();
    }
    
    const isValid = await this.hashingService.verify(
      credentials.password,
      user.passwordHash
    );
    
    if (!isValid) {
      await this.recordFailedAttempt(user);
      throw new InvalidCredentialsError();
    }
    
    return user;
  }

  private async checkAccountStatus(user: User): Promise<void> {
    if (user.status === UserStatus.SUSPENDED) {
      throw new AccountSuspendedError();
    }
    
    if (user.status === UserStatus.LOCKED) {
      throw new AccountLockedError();
    }
    
    if (!user.emailVerified) {
      throw new EmailNotVerifiedError();
    }
    
    if (user.passwordExpired) {
      throw new PasswordExpiredError();
    }
  }
}
```

## 13.3 Token Management

### JWT Token Service
```typescript
// Advanced Token Management
export class TokenService {
  private readonly accessTokenSecret: string;
  private readonly refreshTokenSecret: string;
  private readonly issuer = 'tripsync-auth';
  private readonly audience = 'tripsync-api';
  
  constructor(
    private readonly redis: RedisClient,
    private readonly crypto: CryptoService,
    private readonly config: AuthConfig
  ) {
    this.accessTokenSecret = config.jwt.accessSecret;
    this.refreshTokenSecret = config.jwt.refreshSecret;
  }

  async generateTokenPair(payload: TokenPayload): Promise<TokenPair> {
    // Generate unique JTI for tracking
    const accessJti = this.crypto.generateId();
    const refreshJti = this.crypto.generateId();
    
    // Create access token (short-lived)
    const accessToken = jwt.sign(
      {
        ...payload,
        type: 'access',
        jti: accessJti
      },
      this.accessTokenSecret,
      {
        algorithm: 'RS256',
        expiresIn: '15m',
        issuer: this.issuer,
        audience: this.audience,
        subject: payload.userId
      }
    );
    
    // Create refresh token (long-lived)
    const refreshToken = jwt.sign(
      {
        userId: payload.userId,
        sessionId: payload.sessionId,
        type: 'refresh',
        jti: refreshJti
      },
      this.refreshTokenSecret,
      {
        algorithm: 'RS256',
        expiresIn: '30d',
        issuer: this.issuer,
        audience: this.audience,
        subject: payload.userId
      }
    );
    
    // Store token metadata in Redis for tracking/revocation
    await this.storeTokenMetadata(accessJti, refreshJti, payload);
    
    return {
      accessToken,
      refreshToken,
      accessTokenExpiry: Date.now() + (15 * 60 * 1000),
      refreshTokenExpiry: Date.now() + (30 * 24 * 60 * 60 * 1000)
    };
  }

  async verifyAccessToken(token: string): Promise<TokenPayload> {
    try {
      // Verify JWT signature and claims
      const decoded = jwt.verify(token, this.accessTokenSecret, {
        algorithms: ['RS256'],
        issuer: this.issuer,
        audience: this.audience
      }) as any;
      
      // Check if token is revoked
      const isRevoked = await this.isTokenRevoked(decoded.jti);
      if (isRevoked) {
        throw new TokenRevokedError();
      }
      
      // Check session validity
      const session = await this.redis.get(`session:${decoded.sessionId}`);
      if (!session) {
        throw new SessionExpiredError();
      }
      
      return {
        userId: decoded.userId,
        sessionId: decoded.sessionId,
        roles: decoded.roles,
        permissions: decoded.permissions
      };
      
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        throw new AccessTokenExpiredError();
      }
      if (error instanceof jwt.JsonWebTokenError) {
        throw new InvalidTokenError();
      }
      throw error;
    }
  }

  async refreshTokens(refreshToken: string): Promise<TokenPair> {
    try {
      // Verify refresh token
      const decoded = jwt.verify(refreshToken, this.refreshTokenSecret, {
        algorithms: ['RS256'],
        issuer: this.issuer,
        audience: this.audience
      }) as any;
      
      // Check if refresh token is revoked
      const isRevoked = await this.isTokenRevoked(decoded.jti);
      if (isRevoked) {
        throw new TokenRevokedError();
      }
      
      // Validate refresh token usage
      const usage = await this.checkRefreshTokenUsage(decoded.jti);
      if (usage.count > this.config.jwt.maxRefreshCount) {
        // Possible token reuse attack
        await this.revokeAllUserTokens(decoded.userId);
        throw new TokenReuseDetectedError();
      }
      
      // Get user's current data
      const user = await this.userRepository.findById(decoded.userId);
      if (!user || user.status !== UserStatus.ACTIVE) {
        throw new UserNotActiveError();
      }
      
      // Generate new token pair
      const newTokens = await this.generateTokenPair({
        userId: user.id,
        sessionId: decoded.sessionId,
        roles: user.roles,
        permissions: user.permissions
      });
      
      // Rotate refresh token (one-time use)
      await this.revokeToken(decoded.jti);
      
      return newTokens;
      
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        throw new RefreshTokenExpiredError();
      }
      throw error;
    }
  }

  private async storeTokenMetadata(
    accessJti: string,
    refreshJti: string,
    payload: TokenPayload
  ): Promise<void> {
    const pipeline = this.redis.pipeline();
    
    // Store access token metadata
    pipeline.setex(
      `token:access:${accessJti}`,
      900, // 15 minutes
      JSON.stringify({
        userId: payload.userId,
        sessionId: payload.sessionId,
        createdAt: Date.now()
      })
    );
    
    // Store refresh token metadata
    pipeline.setex(
      `token:refresh:${refreshJti}`,
      2592000, // 30 days
      JSON.stringify({
        userId: payload.userId,
        sessionId: payload.sessionId,
        createdAt: Date.now(),
        useCount: 0
      })
    );
    
    // Add to user's token set
    pipeline.sadd(`user:${payload.userId}:tokens`, accessJti, refreshJti);
    
    await pipeline.exec();
  }
}
```

## 13.4 Multi-Factor Authentication

### MFA Implementation
```typescript
// Comprehensive MFA Service
export class MFAService {
  private readonly providers: Map<MFAMethod, MFAProvider>;
  
  constructor(
    private readonly userRepository: UserRepository,
    private readonly otpService: OTPService,
    private readonly smsService: SMSService,
    private readonly emailService: EmailService,
    private readonly pushService: PushNotificationService,
    private readonly crypto: CryptoService
  ) {
    this.providers = new Map([
      [MFAMethod.TOTP, new TOTPProvider(otpService)],
      [MFAMethod.SMS, new SMSProvider(smsService)],
      [MFAMethod.EMAIL, new EmailProvider(emailService)],
      [MFAMethod.PUSH, new PushProvider(pushService)],
      [MFAMethod.BIOMETRIC, new BiometricProvider()]
    ]);
  }

  async setupMFA(
    userId: string,
    method: MFAMethod,
    options?: MFASetupOptions
  ): Promise<MFASetupResult> {
    const user = await this.userRepository.findById(userId);
    const provider = this.providers.get(method);
    
    if (!provider) {
      throw new UnsupportedMFAMethodError(method);
    }
    
    // Generate secret for the method
    const secret = await provider.generateSecret(user);
    
    // Store encrypted secret
    await this.storeMFASecret(userId, method, secret);
    
    // Method-specific setup
    switch (method) {
      case MFAMethod.TOTP:
        const qrCode = await provider.generateQRCode(user, secret);
        const backupCodes = await this.generateBackupCodes(userId);
        
        return {
          method,
          qrCode,
          secret: secret.base32,
          backupCodes,
          setupComplete: false
        };
        
      case MFAMethod.SMS:
      case MFAMethod.EMAIL:
        await provider.sendSetupCode(user, secret);
        
        return {
          method,
          setupComplete: false,
          verificationRequired: true
        };
        
      case MFAMethod.PUSH:
        const pushToken = await provider.registerDevice(user, options?.deviceToken);
        
        return {
          method,
          pushToken,
          setupComplete: true
        };
        
      case MFAMethod.BIOMETRIC:
        const publicKey = await provider.registerBiometric(user, options?.publicKey);
        
        return {
          method,
          publicKey,
          setupComplete: true
        };
    }
  }

  async verifyMFA(
    userId: string,
    code: string,
    method?: MFAMethod
  ): Promise<MFAVerificationResult> {
    const user = await this.userRepository.findById(userId);
    const userMFA = await this.getUserMFASettings(userId);
    
    // Check if it's a backup code
    if (await this.isBackupCode(userId, code)) {
      return this.verifyBackupCode(userId, code);
    }
    
    // Determine method if not specified
    const mfaMethod = method || userMFA.primaryMethod;
    const provider = this.providers.get(mfaMethod);
    
    if (!provider) {
      throw new InvalidMFAMethodError();
    }
    
    // Get stored secret
    const secret = await this.getMFASecret(userId, mfaMethod);
    
    // Verify with provider
    const isValid = await provider.verify(secret, code, user);
    
    if (isValid) {
      // Record successful verification
      await this.recordMFASuccess(userId, mfaMethod);
      
      return {
        success: true,
        method: mfaMethod,
        timestamp: new Date()
      };
    } else {
      // Record failed attempt
      await this.recordMFAFailure(userId, mfaMethod);
      
      // Check for too many failures
      const failures = await this.getMFAFailures(userId);
      if (failures > this.config.mfa.maxAttempts) {
        await this.lockAccount(userId);
        throw new AccountLockedError('Too many MFA failures');
      }
      
      throw new InvalidMFACodeError();
    }
  }

  private async generateBackupCodes(userId: string): Promise<string[]> {
    const codes: string[] = [];
    const hashedCodes: string[] = [];
    
    // Generate 10 backup codes
    for (let i = 0; i < 10; i++) {
      const code = this.crypto.generateBackupCode();
      codes.push(code);
      
      const hashedCode = await this.crypto.hash(code);
      hashedCodes.push(hashedCode);
    }
    
    // Store hashed codes
    await this.redis.set(
      `user:${userId}:backup-codes`,
      JSON.stringify(hashedCodes),
      'EX',
      86400 * 365 // 1 year expiry
    );
    
    return codes;
  }

  private async verifyBackupCode(
    userId: string,
    code: string
  ): Promise<MFAVerificationResult> {
    const storedCodes = await this.redis.get(`user:${userId}:backup-codes`);
    
    if (!storedCodes) {
      throw new NoBackupCodesError();
    }
    
    const hashedCodes = JSON.parse(storedCodes);
    let validIndex = -1;
    
    // Check each stored code
    for (let i = 0; i < hashedCodes.length; i++) {
      if (await this.crypto.verify(code, hashedCodes[i])) {
        validIndex = i;
        break;
      }
    }
    
    if (validIndex === -1) {
      throw new InvalidBackupCodeError();
    }
    
    // Remove used code
    hashedCodes.splice(validIndex, 1);
    
    if (hashedCodes.length === 0) {
      // No more backup codes
      await this.redis.del(`user:${userId}:backup-codes`);
      await this.notifyNoBackupCodes(userId);
    } else {
      // Update remaining codes
      await this.redis.set(
        `user:${userId}:backup-codes`,
        JSON.stringify(hashedCodes)
      );
    }
    
    return {
      success: true,
      method: MFAMethod.BACKUP_CODE,
      remainingCodes: hashedCodes.length,
      timestamp: new Date()
    };
  }
}

// TOTP Provider Implementation
export class TOTPProvider implements MFAProvider {
  async generateSecret(user: User): Promise<TOTPSecret> {
    const secret = speakeasy.generateSecret({
      name: `TripSync (${user.email})`,
      issuer: 'TripSync',
      length: 32
    });
    
    return {
      base32: secret.base32,
      otpauth_url: secret.otpauth_url,
      qr_code: await this.generateQRCode(secret.otpauth_url)
    };
  }
  
  async generateQRCode(otpauthUrl: string): Promise<string> {
    return QRCode.toDataURL(otpauthUrl, {
      errorCorrectionLevel: 'M',
      margin: 1,
      color: {
        dark: '#000000',
        light: '#FFFFFF'
      }
    });
  }
  
  async verify(secret: TOTPSecret, token: string): Promise<boolean> {
    return speakeasy.totp.verify({
      secret: secret.base32,
      encoding: 'base32',
      token,
      window: 2 // Allow 2 time steps before/after
    });
  }
}
```

## 13.5 OAuth Integration

### OAuth Provider Management
```typescript
// OAuth Service with Multiple Providers
export class OAuthService {
  private readonly providers: Map<OAuthProvider, IOAuthStrategy>;
  
  constructor(
    private readonly userRepository: UserRepository,
    private readonly accountLinkingService: AccountLinkingService,
    private readonly tokenService: TokenService,
    private readonly eventBus: EventBus
  ) {
    this.providers = new Map([
      [OAuthProvider.GOOGLE, new GoogleOAuthStrategy()],
      [OAuthProvider.APPLE, new AppleOAuthStrategy()],
      [OAuthProvider.FACEBOOK, new FacebookOAuthStrategy()],
      [OAuthProvider.GITHUB, new GithubOAuthStrategy()]
    ]);
  }

  async initiateOAuth(
    provider: OAuthProvider,
    redirectUri: string,
    state?: string
  ): Promise<OAuthRedirect> {
    const strategy = this.providers.get(provider);
    
    if (!strategy) {
      throw new UnsupportedOAuthProviderError(provider);
    }
    
    // Generate state for CSRF protection
    const oauthState = state || this.generateState();
    
    // Store state temporarily
    await this.redis.setex(
      `oauth:state:${oauthState}`,
      600, // 10 minutes
      JSON.stringify({
        provider,
        redirectUri,
        timestamp: Date.now()
      })
    );
    
    // Get authorization URL
    const authUrl = strategy.getAuthorizationUrl({
      redirectUri,
      state: oauthState,
      scope: this.getRequiredScopes(provider)
    });
    
    return {
      provider,
      authUrl,
      state: oauthState
    };
  }

  async handleOAuthCallback(
    provider: OAuthProvider,
    code: string,
    state: string
  ): Promise<AuthenticationResult> {
    // Verify state
    const storedState = await this.redis.get(`oauth:state:${state}`);
    if (!storedState) {
      throw new InvalidOAuthStateError();
    }
    
    const stateData = JSON.parse(storedState);
    if (stateData.provider !== provider) {
      throw new OAuthProviderMismatchError();
    }
    
    // Clean up state
    await this.redis.del(`oauth:state:${state}`);
    
    // Get strategy
    const strategy = this.providers.get(provider);
    if (!strategy) {
      throw new UnsupportedOAuthProviderError(provider);
    }
    
    try {
      // Exchange code for tokens
      const oauthTokens = await strategy.exchangeCodeForTokens(
        code,
        stateData.redirectUri
      );
      
      // Get user profile from provider
      const profile = await strategy.getUserProfile(oauthTokens.accessToken);
      
      // Find or create user
      const user = await this.findOrCreateUser(provider, profile);
      
      // Link accounts if needed
      if (user.isNewAccount) {
        await this.accountLinkingService.suggestLinking(user, profile.email);
      }
      
      // Create session and tokens
      const session = await this.sessionService.createSession({
        userId: user.id,
        authMethod: `oauth:${provider}`
      });
      
      const tokens = await this.tokenService.generateTokenPair({
        userId: user.id,
        sessionId: session.id,
        roles: user.roles,
        permissions: user.permissions
      });
      
      // Store OAuth tokens for future API calls
      await this.storeOAuthTokens(user.id, provider, oauthTokens);
      
      // Emit event
      await this.eventBus.publish(new OAuthLoginEvent({
        userId: user.id,
        provider,
        isNewAccount: user.isNewAccount
      }));
      
      return {
        success: true,
        tokens,
        session,
        user: this.sanitizeUser(user),
        isNewAccount: user.isNewAccount
      };
      
    } catch (error) {
      await this.logOAuthError(provider, error);
      throw new OAuthAuthenticationError(provider, error.message);
    }
  }

  private async findOrCreateUser(
    provider: OAuthProvider,
    profile: OAuthProfile
  ): Promise<User & { isNewAccount: boolean }> {
    // Try to find existing user by OAuth ID
    let user = await this.userRepository.findByOAuthId(provider, profile.id);
    
    if (user) {
      // Update profile information
      await this.updateUserProfile(user, profile);
      return { ...user, isNewAccount: false };
    }
    
    // Try to find by email
    if (profile.email) {
      user = await this.userRepository.findByEmail(profile.email);
      
      if (user) {
        // Link OAuth account to existing user
        await this.linkOAuthAccount(user, provider, profile);
        return { ...user, isNewAccount: false };
      }
    }
    
    // Create new user
    const newUser = await this.createUserFromOAuth(provider, profile);
    return { ...newUser, isNewAccount: true };
  }

  private async createUserFromOAuth(
    provider: OAuthProvider,
    profile: OAuthProfile
  ): Promise<User> {
    const user = await this.userRepository.create({
      email: profile.email || `${profile.id}@${provider}.oauth`,
      name: profile.name,
      avatar: profile.picture,
      emailVerified: profile.emailVerified || false,
      status: UserStatus.ACTIVE,
      oauthAccounts: [{
        provider,
        providerId: profile.id,
        email: profile.email,
        name: profile.name,
        picture: profile.picture,
        raw: profile.raw
      }]
    });
    
    return user;
  }
}

// Google OAuth Strategy
export class GoogleOAuthStrategy implements IOAuthStrategy {
  private readonly client: OAuth2Client;
  
  constructor() {
    this.client = new OAuth2Client({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET
    });
  }
  
  getAuthorizationUrl(options: OAuthOptions): string {
    return this.client.generateAuthUrl({
      access_type: 'offline',
      scope: options.scope,
      redirect_uri: options.redirectUri,
      state: options.state,
      prompt: 'consent'
    });
  }
  
  async exchangeCodeForTokens(
    code: string,
    redirectUri: string
  ): Promise<OAuthTokens> {
    const { tokens } = await this.client.getToken({
      code,
      redirect_uri: redirectUri
    });
    
    return {
      accessToken: tokens.access_token!,
      refreshToken: tokens.refresh_token,
      expiresIn: tokens.expiry_date,
      idToken: tokens.id_token
    };
  }
  
  async getUserProfile(accessToken: string): Promise<OAuthProfile> {
    const response = await fetch(
      'https://www.googleapis.com/oauth2/v2/userinfo',
      {
        headers: {
          Authorization: `Bearer ${accessToken}`
        }
      }
    );
    
    const data = await response.json();
    
    return {
      id: data.id,
      email: data.email,
      emailVerified: data.verified_email,
      name: data.name,
      picture: data.picture,
      raw: data
    };
  }
}
```

## 13.6 Session Management

### Distributed Session Store
```typescript
// Advanced Session Management
export class SessionService {
  private readonly sessionTTL = 3600 * 24; // 24 hours
  private readonly maxConcurrentSessions = 5;
  
  constructor(
    private readonly redis: RedisClient,
    private readonly deviceService: DeviceService,
    private readonly geoService: GeoLocationService,
    private readonly eventBus: EventBus
  ) {}

  async createSession(params: CreateSessionParams): Promise<Session> {
    // Check concurrent session limit
    await this.enforceSessionLimit(params.userId);
    
    // Device fingerprinting
    const device = await this.deviceService.fingerprint({
      userAgent: params.userAgent,
      ipAddress: params.ipAddress,
      screenResolution: params.screenResolution,
      timezone: params.timezone
    });
    
    // Geo-location
    const location = await this.geoService.lookup(params.ipAddress);
    
    // Check for suspicious activity
    await this.checkSuspiciousActivity(params.userId, device, location);
    
    // Create session
    const session: Session = {
      id: this.generateSessionId(),
      userId: params.userId,
      deviceId: device.id,
      deviceInfo: {
        type: device.type,
        os: device.os,
        browser: device.browser,
        isTrusted: device.isTrusted
      },
      location: {
        country: location.country,
        city: location.city,
        coordinates: location.coordinates
      },
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      createdAt: new Date(),
      lastActivity: new Date(),
      expiresAt: new Date(Date.now() + this.sessionTTL * 1000),
      isActive: true
    };
    
    // Store session
    await this.storeSession(session);
    
    // Emit session created event
    await this.eventBus.publish(new SessionCreatedEvent(session));
    
    return session;
  }

  async validateSession(sessionId: string): Promise<SessionValidation> {
    const session = await this.getSession(sessionId);
    
    if (!session) {
      return {
        valid: false,
        reason: 'SESSION_NOT_FOUND'
      };
    }
    
    if (!session.isActive) {
      return {
        valid: false,
        reason: 'SESSION_INACTIVE'
      };
    }
    
    if (session.expiresAt < new Date()) {
      await this.terminateSession(sessionId);
      return {
        valid: false,
        reason: 'SESSION_EXPIRED'
      };
    }
    
    // Update last activity
    await this.updateSessionActivity(sessionId);
    
    return {
      valid: true,
      session
    };
  }

  async terminateSession(
    sessionId: string,
    reason?: TerminationReason
  ): Promise<void> {
    const session = await this.getSession(sessionId);
    
    if (!session) {
      return;
    }
    
    // Mark as inactive
    session.isActive = false;
    session.terminatedAt = new Date();
    session.terminationReason = reason;
    
    // Update session
    await this.updateSession(session);
    
    // Revoke associated tokens
    await this.tokenService.revokeSessionTokens(sessionId);
    
    // Emit event
    await this.eventBus.publish(new SessionTerminatedEvent({
      sessionId,
      userId: session.userId,
      reason
    }));
  }

  async terminateAllUserSessions(
    userId: string,
    exceptSessionId?: string
  ): Promise<number> {
    const sessions = await this.getUserSessions(userId);
    let terminated = 0;
    
    for (const session of sessions) {
      if (session.id !== exceptSessionId) {
        await this.terminateSession(session.id, 'USER_INITIATED');
        terminated++;
      }
    }
    
    return terminated;
  }

  private async enforceSessionLimit(userId: string): Promise<void> {
    const sessions = await this.getUserSessions(userId);
    
    if (sessions.length >= this.maxConcurrentSessions) {
      // Remove oldest session
      const oldestSession = sessions.sort((a, b) => 
        a.lastActivity.getTime() - b.lastActivity.getTime()
      )[0];
      
      await this.terminateSession(
        oldestSession.id,
        'MAX_SESSIONS_EXCEEDED'
      );
    }
  }

  private async checkSuspiciousActivity(
    userId: string,
    device: Device,
    location: GeoLocation
  ): Promise<void> {
    // Check for impossible travel
    const recentSessions = await this.getRecentSessions(userId, 3600); // 1 hour
    
    for (const session of recentSessions) {
      const distance = this.geoService.calculateDistance(
        session.location.coordinates,
        location.coordinates
      );
      
      const timeDiff = Date.now() - session.lastActivity.getTime();
      const maxPossibleDistance = (timeDiff / 3600000) * 900; // 900 km/h max
      
      if (distance > maxPossibleDistance) {
        await this.handleSuspiciousLogin({
          userId,
          reason: 'IMPOSSIBLE_TRAVEL',
          details: {
            distance,
            timeDiff,
            previousLocation: session.location,
            currentLocation: location
          }
        });
      }
    }
    
    // Check for new device
    if (!device.isTrusted) {
      await this.sendNewDeviceAlert(userId, device, location);
    }
  }

  private async storeSession(session: Session): Promise<void> {
    const pipeline = this.redis.pipeline();
    
    // Store session data
    pipeline.setex(
      `session:${session.id}`,
      this.sessionTTL,
      JSON.stringify(session)
    );
    
    // Add to user's session set
    pipeline.sadd(`user:${session.userId}:sessions`, session.id);
    
    // Add to active sessions sorted set
    pipeline.zadd(
      'sessions:active',
      Date.now(),
      session.id
    );
    
    await pipeline.exec();
  }
}
```

## 13.7 Security Features

### Advanced Security Controls
```typescript
// Security Service
export class SecurityService {
  constructor(
    private readonly redis: RedisClient,
    private readonly encryptionService: EncryptionService,
    private readonly auditService: AuditService,
    private readonly alertService: AlertService
  ) {}

  // Brute Force Protection
  async checkBruteForce(
    identifier: string,
    identifierType: 'email' | 'ip'
  ): Promise<BruteForceCheck> {
    const key = `brute-force:${identifierType}:${identifier}`;
    const attempts = await this.redis.incr(key);
    
    if (attempts === 1) {
      await this.redis.expire(key, 900); // 15 minutes window
    }
    
    const limits = {
      email: { attempts: 5, lockoutTime: 900 },
      ip: { attempts: 20, lockoutTime: 3600 }
    };
    
    const limit = limits[identifierType];
    
    if (attempts > limit.attempts) {
      const lockoutKey = `lockout:${identifierType}:${identifier}`;
      await this.redis.setex(lockoutKey, limit.lockoutTime, 'locked');
      
      // Alert on excessive attempts
      if (attempts > limit.attempts * 2) {
        await this.alertService.sendSecurityAlert({
          type: 'BRUTE_FORCE_ATTACK',
          severity: 'HIGH',
          details: { identifier, identifierType, attempts }
        });
      }
      
      return {
        blocked: true,
        remainingLockoutTime: limit.lockoutTime,
        attempts
      };
    }
    
    return {
      blocked: false,
      remainingAttempts: limit.attempts - attempts,
      attempts
    };
  }

  // Password Policy Enforcement
  async validatePassword(password: string): Promise<PasswordValidation> {
    const policy = {
      minLength: 12,
      requireUppercase: true,
      requireLowercase: true,
      requireNumbers: true,
      requireSpecialChars: true,
      preventCommonPasswords: true,
      preventReuse: 5
    };
    
    const errors: string[] = [];
    
    if (password.length < policy.minLength) {
      errors.push(`Password must be at least ${policy.minLength} characters`);
    }
    
    if (policy.requireUppercase && !/[A-Z]/.test(password)) {
      errors.push('Password must contain uppercase letters');
    }
    
    if (policy.requireLowercase && !/[a-z]/.test(password)) {
      errors.push('Password must contain lowercase letters');
    }
    
    if (policy.requireNumbers && !/\d/.test(password)) {
      errors.push('Password must contain numbers');
    }
    
    if (policy.requireSpecialChars && !/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
      errors.push('Password must contain special characters');
    }
    
    if (policy.preventCommonPasswords) {
      const isCommon = await this.checkCommonPassword(password);
      if (isCommon) {
        errors.push('Password is too common');
      }
    }
    
    // Calculate password strength
    const strength = this.calculatePasswordStrength(password);
    
    return {
      valid: errors.length === 0,
      errors,
      strength,
      score: strength.score
    };
  }

  // Audit Logging
  async logSecurityEvent(event: SecurityEvent): Promise<void> {
    const auditEntry: AuditEntry = {
      id: this.generateAuditId(),
      timestamp: new Date(),
      eventType: event.type,
      userId: event.userId,
      ipAddress: event.ipAddress,
      userAgent: event.userAgent,
      details: event.details,
      risk: this.calculateRiskScore(event),
      outcome: event.outcome
    };
    
    // Store in audit log
    await this.auditService.log(auditEntry);
    
    // Real-time monitoring
    if (auditEntry.risk > 0.7) {
      await this.alertService.sendHighRiskAlert(auditEntry);
    }
  }

  // Encryption Service
  async encryptSensitiveData(data: any): Promise<EncryptedData> {
    const key = await this.getEncryptionKey();
    const iv = crypto.randomBytes(16);
    
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    
    let encrypted = cipher.update(JSON.stringify(data), 'utf8', 'hex');
    encrypted += cipher.final('hex');
    
    const authTag = cipher.getAuthTag();
    
    return {
      data: encrypted,
      iv: iv.toString('hex'),
      authTag: authTag.toString('hex'),
      algorithm: 'aes-256-gcm',
      keyVersion: await this.getCurrentKeyVersion()
    };
  }

  async decryptSensitiveData(encrypted: EncryptedData): Promise<any> {
    const key = await this.getEncryptionKey(encrypted.keyVersion);
    const iv = Buffer.from(encrypted.iv, 'hex');
    const authTag = Buffer.from(encrypted.authTag, 'hex');
    
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    
    let decrypted = decipher.update(encrypted.data, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    
    return JSON.parse(decrypted);
  }
}
```

## 13.8 Testing & Monitoring

### Auth Service Tests
```typescript
// Comprehensive Auth Service Testing
describe('AuthenticationService', () => {
  let authService: AuthenticationService;
  let mockUserRepo: jest.Mocked<UserRepository>;
  let mockTokenService: jest.Mocked<TokenService>;
  
  beforeEach(() => {
    mockUserRepo = createMockRepository();
    mockTokenService = createMockTokenService();
    authService = new AuthenticationService(
      mockUserRepo,
      mockTokenService,
      // ... other mocks
    );
  });
  
  describe('authenticate', () => {
    it('should authenticate valid credentials', async () => {
      const credentials = {
        email: 'test@example.com',
        password: 'ValidPassword123!'
      };
      
      const mockUser = createMockUser({
        email: credentials.email,
        passwordHash: await hash(credentials.password)
      });
      
      mockUserRepo.findByEmail.mockResolvedValue(mockUser);
      mockTokenService.generateTokenPair.mockResolvedValue(mockTokens);
      
      const result = await authService.authenticate(credentials, mockContext);
      
      expect(result.success).toBe(true);
      expect(result.tokens).toBeDefined();
      expect(result.user.id).toBe(mockUser.id);
    });
    
    it('should handle MFA requirement', async () => {
      const mockUser = createMockUser({ mfaEnabled: true });
      mockUserRepo.findByEmail.mockResolvedValue(mockUser);
      
      const result = await authService.authenticate(credentials, mockContext);
      
      expect(result.requiresMFA).toBe(true);
      expect(result.mfaToken).toBeDefined();
      expect(result.tokens).toBeUndefined();
    });
    
    it('should detect brute force attempts', async () => {
      const credentials = {
        email: 'attacker@example.com',
        password: 'WrongPassword'
      };
      
      // Simulate multiple failed attempts
      for (let i = 0; i < 6; i++) {
        await authService.authenticate(credentials, mockContext);
      }
      
      await expect(
        authService.authenticate(credentials, mockContext)
      ).rejects.toThrow(AccountLockedError);
    });
  });
});
```

### Monitoring & Metrics
```typescript
// Auth Service Monitoring
export class AuthMetrics {
  private readonly prometheus = new PrometheusClient();
  
  constructor() {
    // Define metrics
    this.authAttempts = new Counter({
      name: 'auth_attempts_total',
      help: 'Total authentication attempts',
      labelNames: ['method', 'status']
    });
    
    this.authDuration = new Histogram({
      name: 'auth_duration_seconds',
      help: 'Authentication duration in seconds',
      labelNames: ['method'],
      buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5]
    });
    
    this.activeSessions = new Gauge({
      name: 'active_sessions',
      help: 'Number of active sessions',
      labelNames: ['device_type']
    });
    
    this.mfaUsage = new Counter({
      name: 'mfa_usage_total',
      help: 'MFA usage statistics',
      labelNames: ['method', 'status']
    });
    
    this.tokenOperations = new Counter({
      name: 'token_operations_total',
      help: 'Token operations',
      labelNames: ['operation', 'status']
    });
  }
  
  recordAuthentication(
    method: string,
    success: boolean,
    duration: number
  ): void {
    this.authAttempts.labels(method, success ? 'success' : 'failure').inc();
    this.authDuration.labels(method).observe(duration / 1000);
  }
  
  updateActiveSessions(deviceType: string, count: number): void {
    this.activeSessions.labels(deviceType).set(count);
  }
  
  recordMFAUsage(method: string, success: boolean): void {
    this.mfaUsage.labels(method, success ? 'success' : 'failure').inc();
  }
  
  recordTokenOperation(operation: string, success: boolean): void {
    this.tokenOperations.labels(operation, success ? 'success' : 'failure').inc();
  }
}
```

This completes the comprehensive Auth Service Architecture with advanced security features, MFA, OAuth, session management, and monitoring capabilities.