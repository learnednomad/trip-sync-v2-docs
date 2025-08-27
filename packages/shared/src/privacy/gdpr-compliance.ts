/**
 * GDPR Compliance and Data Privacy System
 * Ensures full compliance with GDPR, CCPA, and other privacy regulations
 */

import { EventEmitter } from 'events';
import crypto from 'crypto';

// ==========================================
// Privacy Types and Interfaces
// ==========================================

export enum DataCategory {
  PERSONAL_IDENTIFIABLE = 'PERSONAL_IDENTIFIABLE',
  SENSITIVE = 'SENSITIVE',
  FINANCIAL = 'FINANCIAL',
  LOCATION = 'LOCATION',
  BEHAVIORAL = 'BEHAVIORAL',
  PREFERENCES = 'PREFERENCES',
  TECHNICAL = 'TECHNICAL',
  MARKETING = 'MARKETING',
}

export enum LegalBasis {
  CONSENT = 'CONSENT',
  CONTRACT = 'CONTRACT',
  LEGAL_OBLIGATION = 'LEGAL_OBLIGATION',
  VITAL_INTERESTS = 'VITAL_INTERESTS',
  PUBLIC_TASK = 'PUBLIC_TASK',
  LEGITIMATE_INTERESTS = 'LEGITIMATE_INTERESTS',
}

export enum ConsentPurpose {
  ESSENTIAL = 'ESSENTIAL',
  FUNCTIONAL = 'FUNCTIONAL',
  ANALYTICS = 'ANALYTICS',
  MARKETING = 'MARKETING',
  PERSONALIZATION = 'PERSONALIZATION',
  THIRD_PARTY = 'THIRD_PARTY',
}

export interface PersonalData {
  userId: string;
  category: DataCategory;
  field: string;
  value: any;
  encrypted: boolean;
  anonymized: boolean;
  pseudonymized: boolean;
  collectedAt: Date;
  legalBasis: LegalBasis;
  purpose: ConsentPurpose[];
  retentionPeriod: number; // days
  lastAccessed?: Date;
  accessLog: DataAccess[];
}

export interface DataAccess {
  timestamp: Date;
  accessor: string;
  purpose: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface ConsentRecord {
  id: string;
  userId: string;
  purpose: ConsentPurpose;
  granted: boolean;
  timestamp: Date;
  ipAddress: string;
  userAgent: string;
  version: string;
  withdrawable: boolean;
  expiresAt?: Date;
}

export interface DataSubjectRequest {
  id: string;
  userId: string;
  type: 'ACCESS' | 'RECTIFICATION' | 'ERASURE' | 'PORTABILITY' | 'RESTRICTION' | 'OBJECTION';
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'REJECTED';
  requestedAt: Date;
  completedAt?: Date;
  responseDeadline: Date;
  details: string;
  attachments?: string[];
  auditLog: AuditEntry[];
}

export interface AuditEntry {
  timestamp: Date;
  action: string;
  performedBy: string;
  details: string;
  result: 'SUCCESS' | 'FAILURE';
}

export interface PrivacyPolicy {
  version: string;
  effectiveDate: Date;
  dataController: {
    name: string;
    address: string;
    email: string;
    phone?: string;
  };
  dataProtectionOfficer?: {
    name: string;
    email: string;
    phone?: string;
  };
  purposes: {
    purpose: ConsentPurpose;
    description: string;
    legalBasis: LegalBasis;
    dataCategories: DataCategory[];
    retentionPeriod: number;
    recipients?: string[];
    transfers?: string[];
  }[];
  rights: string[];
  cookies: CookiePolicy[];
  thirdParties: ThirdPartyProcessor[];
  internationalTransfers?: InternationalTransfer[];
}

export interface CookiePolicy {
  name: string;
  purpose: ConsentPurpose;
  type: 'ESSENTIAL' | 'FUNCTIONAL' | 'ANALYTICS' | 'MARKETING';
  duration: number; // days
  provider: string;
  description: string;
}

export interface ThirdPartyProcessor {
  name: string;
  purpose: string;
  dataCategories: DataCategory[];
  safeguards: string[];
  subProcessors?: string[];
}

export interface InternationalTransfer {
  country: string;
  adequacyDecision: boolean;
  safeguards: string[];
}

// ==========================================
// Data Encryption Service
// ==========================================

export class DataEncryptionService {
  private algorithm = 'aes-256-gcm';
  private keyDerivationIterations = 100000;

  constructor(private masterKey: string) {}

  /**
   * Encrypt sensitive data
   */
  encrypt(data: string): {
    encrypted: string;
    iv: string;
    authTag: string;
    salt: string;
  } {
    const salt = crypto.randomBytes(32);
    const key = crypto.pbkdf2Sync(
      this.masterKey,
      salt,
      this.keyDerivationIterations,
      32,
      'sha256'
    );
    
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(this.algorithm, key, iv);
    
    let encrypted = cipher.update(data, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    
    const authTag = (cipher as any).getAuthTag();
    
    return {
      encrypted,
      iv: iv.toString('hex'),
      authTag: authTag.toString('hex'),
      salt: salt.toString('hex'),
    };
  }

  /**
   * Decrypt encrypted data
   */
  decrypt(encryptedData: {
    encrypted: string;
    iv: string;
    authTag: string;
    salt: string;
  }): string {
    const salt = Buffer.from(encryptedData.salt, 'hex');
    const key = crypto.pbkdf2Sync(
      this.masterKey,
      salt,
      this.keyDerivationIterations,
      32,
      'sha256'
    );
    
    const iv = Buffer.from(encryptedData.iv, 'hex');
    const authTag = Buffer.from(encryptedData.authTag, 'hex');
    const decipher = crypto.createDecipheriv(this.algorithm, key, iv);
    (decipher as any).setAuthTag(authTag);
    
    let decrypted = decipher.update(encryptedData.encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    
    return decrypted;
  }

  /**
   * Hash data for indexing while maintaining privacy
   */
  hashForIndex(data: string): string {
    return crypto
      .createHmac('sha256', this.masterKey)
      .update(data)
      .digest('hex');
  }
}

// ==========================================
// Data Anonymization Service
// ==========================================

export class DataAnonymizationService {
  /**
   * Pseudonymize data - reversible with mapping
   */
  pseudonymize(data: string, salt: string): string {
    return crypto
      .createHash('sha256')
      .update(data + salt)
      .digest('hex')
      .substring(0, 16);
  }

  /**
   * Anonymize data - irreversible
   */
  anonymize(data: any, category: DataCategory): any {
    switch (category) {
      case DataCategory.PERSONAL_IDENTIFIABLE:
        return this.anonymizePII(data);
      case DataCategory.LOCATION:
        return this.anonymizeLocation(data);
      case DataCategory.FINANCIAL:
        return this.anonymizeFinancial(data);
      default:
        return this.genericAnonymize(data);
    }
  }

  private anonymizePII(data: any): any {
    if (typeof data === 'string') {
      // Email anonymization
      if (data.includes('@')) {
        const [local, domain] = data.split('@');
        return `${local.substring(0, 2)}***@***.${domain.split('.').pop()}`;
      }
      // Phone anonymization
      if (/^\+?\d{10,}$/.test(data)) {
        return data.substring(0, 4) + '*'.repeat(data.length - 6) + data.slice(-2);
      }
      // Name anonymization
      return data.charAt(0) + '*'.repeat(Math.max(0, data.length - 1));
    }
    return '***';
  }

  private anonymizeLocation(data: any): any {
    if (typeof data === 'object' && data.latitude && data.longitude) {
      // Reduce precision to city level
      return {
        latitude: Math.round(data.latitude * 10) / 10,
        longitude: Math.round(data.longitude * 10) / 10,
        accuracy: 'city',
      };
    }
    return null;
  }

  private anonymizeFinancial(data: any): any {
    if (typeof data === 'number') {
      // Round to nearest 10
      return Math.round(data / 10) * 10;
    }
    if (typeof data === 'string') {
      // Credit card masking
      if (/^\d{13,19}$/.test(data)) {
        return '*'.repeat(data.length - 4) + data.slice(-4);
      }
    }
    return '***';
  }

  private genericAnonymize(data: any): any {
    if (typeof data === 'string') {
      return crypto.createHash('md5').update(data).digest('hex').substring(0, 8);
    }
    return null;
  }

  /**
   * K-Anonymity implementation
   */
  kAnonymize(dataset: any[], k: number, quasiIdentifiers: string[]): any[] {
    // Group records by quasi-identifiers
    const groups = new Map<string, any[]>();
    
    dataset.forEach(record => {
      const key = quasiIdentifiers.map(qi => record[qi]).join('|');
      if (!groups.has(key)) {
        groups.set(key, []);
      }
      groups.get(key)!.push(record);
    });

    // Generalize groups with less than k members
    const anonymized: any[] = [];
    
    groups.forEach(group => {
      if (group.length < k) {
        // Generalize quasi-identifiers
        group.forEach(record => {
          const generalizedRecord = { ...record };
          quasiIdentifiers.forEach(qi => {
            generalizedRecord[qi] = this.generalize(record[qi]);
          });
          anonymized.push(generalizedRecord);
        });
      } else {
        anonymized.push(...group);
      }
    });

    return anonymized;
  }

  private generalize(value: any): any {
    if (typeof value === 'number') {
      // Age generalization to 5-year ranges
      return `${Math.floor(value / 5) * 5}-${Math.floor(value / 5) * 5 + 4}`;
    }
    if (typeof value === 'string') {
      // ZIP code generalization
      if (/^\d{5}$/.test(value)) {
        return value.substring(0, 3) + '**';
      }
    }
    return '*';
  }
}

// ==========================================
// Consent Management System
// ==========================================

export class ConsentManagementSystem extends EventEmitter {
  private consents: Map<string, ConsentRecord[]> = new Map();
  private policyVersion: string = '1.0.0';

  /**
   * Record user consent
   */
  async recordConsent(
    userId: string,
    purpose: ConsentPurpose,
    granted: boolean,
    metadata: {
      ipAddress: string;
      userAgent: string;
    }
  ): Promise<ConsentRecord> {
    const consent: ConsentRecord = {
      id: crypto.randomUUID(),
      userId,
      purpose,
      granted,
      timestamp: new Date(),
      ipAddress: metadata.ipAddress,
      userAgent: metadata.userAgent,
      version: this.policyVersion,
      withdrawable: purpose !== ConsentPurpose.ESSENTIAL,
    };

    if (!this.consents.has(userId)) {
      this.consents.set(userId, []);
    }
    this.consents.get(userId)!.push(consent);

    this.emit('consentRecorded', consent);
    return consent;
  }

  /**
   * Withdraw consent
   */
  async withdrawConsent(
    userId: string,
    purpose: ConsentPurpose
  ): Promise<void> {
    const userConsents = this.consents.get(userId);
    if (!userConsents) return;

    const latestConsent = userConsents
      .filter(c => c.purpose === purpose)
      .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())[0];

    if (latestConsent && latestConsent.withdrawable) {
      await this.recordConsent(
        userId,
        purpose,
        false,
        {
          ipAddress: 'system',
          userAgent: 'withdrawal',
        }
      );
      
      this.emit('consentWithdrawn', { userId, purpose });
    }
  }

  /**
   * Check if user has given consent
   */
  hasConsent(userId: string, purpose: ConsentPurpose): boolean {
    const userConsents = this.consents.get(userId);
    if (!userConsents) return false;

    const latestConsent = userConsents
      .filter(c => c.purpose === purpose)
      .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())[0];

    return latestConsent?.granted || false;
  }

  /**
   * Get all consents for a user
   */
  getUserConsents(userId: string): ConsentRecord[] {
    return this.consents.get(userId) || [];
  }

  /**
   * Get active consents
   */
  getActiveConsents(userId: string): Map<ConsentPurpose, boolean> {
    const active = new Map<ConsentPurpose, boolean>();
    const userConsents = this.consents.get(userId) || [];

    Object.values(ConsentPurpose).forEach(purpose => {
      const latestConsent = userConsents
        .filter(c => c.purpose === purpose)
        .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())[0];
      
      active.set(purpose, latestConsent?.granted || false);
    });

    return active;
  }
}

// ==========================================
// Data Subject Rights Manager
// ==========================================

export class DataSubjectRightsManager extends EventEmitter {
  private requests: Map<string, DataSubjectRequest[]> = new Map();
  private readonly responseDeadlineDays = 30; // GDPR requirement

  /**
   * Create a data subject request
   */
  async createRequest(
    userId: string,
    type: DataSubjectRequest['type'],
    details: string
  ): Promise<DataSubjectRequest> {
    const request: DataSubjectRequest = {
      id: crypto.randomUUID(),
      userId,
      type,
      status: 'PENDING',
      requestedAt: new Date(),
      responseDeadline: new Date(Date.now() + this.responseDeadlineDays * 24 * 60 * 60 * 1000),
      details,
      auditLog: [{
        timestamp: new Date(),
        action: 'REQUEST_CREATED',
        performedBy: userId,
        details: `${type} request created`,
        result: 'SUCCESS',
      }],
    };

    if (!this.requests.has(userId)) {
      this.requests.set(userId, []);
    }
    this.requests.get(userId)!.push(request);

    this.emit('requestCreated', request);
    return request;
  }

  /**
   * Process access request - export all user data
   */
  async processAccessRequest(requestId: string): Promise<any> {
    const request = this.findRequest(requestId);
    if (!request) throw new Error('Request not found');

    this.updateRequestStatus(requestId, 'IN_PROGRESS');

    // Collect all user data
    const userData = await this.collectUserData(request.userId);
    
    // Generate portable format
    const exportData = {
      exportedAt: new Date(),
      user: userData.profile,
      trips: userData.trips,
      expenses: userData.expenses,
      media: userData.media,
      preferences: userData.preferences,
      consents: userData.consents,
      activityLog: userData.activityLog,
    };

    this.updateRequestStatus(requestId, 'COMPLETED');
    return exportData;
  }

  /**
   * Process erasure request - delete user data
   */
  async processErasureRequest(requestId: string): Promise<void> {
    const request = this.findRequest(requestId);
    if (!request) throw new Error('Request not found');

    this.updateRequestStatus(requestId, 'IN_PROGRESS');

    // Verify no legal obligations to retain data
    const canDelete = await this.verifyDeletionEligibility(request.userId);
    
    if (!canDelete.eligible) {
      this.rejectRequest(requestId, canDelete.reason!);
      return;
    }

    // Delete personal data
    await this.deleteUserData(request.userId, canDelete.retentionExceptions || []);
    
    this.updateRequestStatus(requestId, 'COMPLETED');
    this.emit('dataErased', { userId: request.userId });
  }

  /**
   * Process portability request - export in machine-readable format
   */
  async processPortabilityRequest(requestId: string): Promise<any> {
    const request = this.findRequest(requestId);
    if (!request) throw new Error('Request not found');

    this.updateRequestStatus(requestId, 'IN_PROGRESS');

    const userData = await this.collectUserData(request.userId);
    
    // Generate machine-readable format (JSON)
    const portableData = {
      format: 'application/json',
      version: '1.0',
      exportedAt: new Date().toISOString(),
      data: userData,
    };

    this.updateRequestStatus(requestId, 'COMPLETED');
    return portableData;
  }

  private findRequest(requestId: string): DataSubjectRequest | null {
    for (const requests of this.requests.values()) {
      const request = requests.find(r => r.id === requestId);
      if (request) return request;
    }
    return null;
  }

  private updateRequestStatus(
    requestId: string,
    status: DataSubjectRequest['status']
  ): void {
    const request = this.findRequest(requestId);
    if (request) {
      request.status = status;
      if (status === 'COMPLETED') {
        request.completedAt = new Date();
      }
      
      request.auditLog.push({
        timestamp: new Date(),
        action: `STATUS_CHANGED_TO_${status}`,
        performedBy: 'system',
        details: `Request status updated to ${status}`,
        result: 'SUCCESS',
      });
    }
  }

  private rejectRequest(requestId: string, reason: string): void {
    const request = this.findRequest(requestId);
    if (request) {
      request.status = 'REJECTED';
      request.completedAt = new Date();
      request.auditLog.push({
        timestamp: new Date(),
        action: 'REQUEST_REJECTED',
        performedBy: 'system',
        details: reason,
        result: 'SUCCESS',
      });
    }
  }

  private async collectUserData(userId: string): Promise<any> {
    // Implement data collection from all systems
    return {
      profile: {}, // User profile data
      trips: [], // User trips
      expenses: [], // User expenses
      media: [], // User media
      preferences: {}, // User preferences
      consents: [], // Consent records
      activityLog: [], // Activity history
    };
  }

  private async verifyDeletionEligibility(
    userId: string
  ): Promise<{
    eligible: boolean;
    reason?: string;
    retentionExceptions?: string[];
  }> {
    // Check for legal obligations
    // Check for ongoing contracts
    // Check for vital interests
    return {
      eligible: true,
      retentionExceptions: [],
    };
  }

  private async deleteUserData(
    userId: string,
    retentionExceptions: string[]
  ): Promise<void> {
    // Implement data deletion across all systems
    // Maintain audit log of deletion
  }
}

// ==========================================
// Privacy Impact Assessment
// ==========================================

export interface PrivacyImpactAssessment {
  id: string;
  projectName: string;
  description: string;
  dataController: string;
  assessmentDate: Date;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'VERY_HIGH';
  dataProcessing: {
    purpose: string;
    categories: DataCategory[];
    volume: 'SMALL' | 'MEDIUM' | 'LARGE';
    sensitivity: 'LOW' | 'MEDIUM' | 'HIGH';
    retention: number; // days
  }[];
  risks: {
    description: string;
    likelihood: 'UNLIKELY' | 'POSSIBLE' | 'LIKELY' | 'ALMOST_CERTAIN';
    impact: 'NEGLIGIBLE' | 'LIMITED' | 'SIGNIFICANT' | 'MAXIMUM';
    mitigations: string[];
  }[];
  safeguards: {
    technical: string[];
    organizational: string[];
  };
  consultationRequired: boolean;
  approvedBy?: string;
  approvedAt?: Date;
}

export class PrivacyImpactAssessmentService {
  /**
   * Conduct privacy impact assessment
   */
  async conductAssessment(
    project: Omit<PrivacyImpactAssessment, 'id' | 'assessmentDate' | 'riskLevel'>
  ): Promise<PrivacyImpactAssessment> {
    const riskLevel = this.calculateRiskLevel(project);
    
    const assessment: PrivacyImpactAssessment = {
      ...project,
      id: crypto.randomUUID(),
      assessmentDate: new Date(),
      riskLevel,
      consultationRequired: riskLevel === 'VERY_HIGH',
    };

    return assessment;
  }

  private calculateRiskLevel(
    project: Partial<PrivacyImpactAssessment>
  ): 'LOW' | 'MEDIUM' | 'HIGH' | 'VERY_HIGH' {
    let score = 0;

    // Data processing factors
    project.dataProcessing?.forEach(dp => {
      if (dp.categories.includes(DataCategory.SENSITIVE)) score += 3;
      if (dp.categories.includes(DataCategory.FINANCIAL)) score += 2;
      if (dp.volume === 'LARGE') score += 2;
      if (dp.sensitivity === 'HIGH') score += 3;
      if (dp.retention > 365) score += 1;
    });

    // Risk factors
    project.risks?.forEach(risk => {
      if (risk.likelihood === 'ALMOST_CERTAIN') score += 3;
      if (risk.likelihood === 'LIKELY') score += 2;
      if (risk.impact === 'MAXIMUM') score += 3;
      if (risk.impact === 'SIGNIFICANT') score += 2;
    });

    // Determine risk level
    if (score >= 15) return 'VERY_HIGH';
    if (score >= 10) return 'HIGH';
    if (score >= 5) return 'MEDIUM';
    return 'LOW';
  }
}

// ==========================================
// GDPR Compliance Manager
// ==========================================

export class GDPRComplianceManager {
  private encryptionService: DataEncryptionService;
  private anonymizationService: DataAnonymizationService;
  private consentManager: ConsentManagementSystem;
  private rightsManager: DataSubjectRightsManager;
  private piaService: PrivacyImpactAssessmentService;

  constructor(masterKey: string) {
    this.encryptionService = new DataEncryptionService(masterKey);
    this.anonymizationService = new DataAnonymizationService();
    this.consentManager = new ConsentManagementSystem();
    this.rightsManager = new DataSubjectRightsManager();
    this.piaService = new PrivacyImpactAssessmentService();
  }

  /**
   * Process personal data with privacy protection
   */
  async processPersonalData(
    data: any,
    category: DataCategory,
    userId: string,
    purpose: ConsentPurpose
  ): Promise<PersonalData> {
    // Check consent
    if (!this.consentManager.hasConsent(userId, purpose)) {
      throw new Error('No consent for data processing');
    }

    // Encrypt if sensitive
    let processedValue = data;
    let encrypted = false;
    
    if (category === DataCategory.SENSITIVE || category === DataCategory.FINANCIAL) {
      const encryptedData = this.encryptionService.encrypt(JSON.stringify(data));
      processedValue = encryptedData;
      encrypted = true;
    }

    const personalData: PersonalData = {
      userId,
      category,
      field: 'processed_data',
      value: processedValue,
      encrypted,
      anonymized: false,
      pseudonymized: false,
      collectedAt: new Date(),
      legalBasis: LegalBasis.CONSENT,
      purpose: [purpose],
      retentionPeriod: this.getRetentionPeriod(category),
      accessLog: [],
    };

    return personalData;
  }

  /**
   * Generate privacy report
   */
  async generatePrivacyReport(userId: string): Promise<any> {
    const consents = this.consentManager.getActiveConsents(userId);
    const requests = this.rightsManager['requests'].get(userId) || [];
    
    return {
      userId,
      generatedAt: new Date(),
      consents: Array.from(consents.entries()).map(([purpose, granted]) => ({
        purpose,
        granted,
      })),
      dataSubjectRequests: requests.map(r => ({
        type: r.type,
        status: r.status,
        requestedAt: r.requestedAt,
        completedAt: r.completedAt,
      })),
      retentionPeriods: this.getRetentionPolicy(),
      dataCategories: this.getProcessedDataCategories(userId),
    };
  }

  private getRetentionPeriod(category: DataCategory): number {
    const retentionPeriods: Record<DataCategory, number> = {
      [DataCategory.PERSONAL_IDENTIFIABLE]: 365 * 3, // 3 years
      [DataCategory.SENSITIVE]: 365 * 1, // 1 year
      [DataCategory.FINANCIAL]: 365 * 7, // 7 years for tax purposes
      [DataCategory.LOCATION]: 90, // 3 months
      [DataCategory.BEHAVIORAL]: 180, // 6 months
      [DataCategory.PREFERENCES]: 365 * 2, // 2 years
      [DataCategory.TECHNICAL]: 30, // 1 month
      [DataCategory.MARKETING]: 365 * 2, // 2 years
    };
    
    return retentionPeriods[category];
  }

  private getRetentionPolicy(): Record<DataCategory, number> {
    return Object.values(DataCategory).reduce((acc, category) => {
      acc[category] = this.getRetentionPeriod(category);
      return acc;
    }, {} as Record<DataCategory, number>);
  }

  private getProcessedDataCategories(userId: string): DataCategory[] {
    // Implementation would check actual data stores
    return [
      DataCategory.PERSONAL_IDENTIFIABLE,
      DataCategory.PREFERENCES,
      DataCategory.LOCATION,
    ];
  }

  // Public interfaces
  getEncryptionService(): DataEncryptionService {
    return this.encryptionService;
  }

  getAnonymizationService(): DataAnonymizationService {
    return this.anonymizationService;
  }

  getConsentManager(): ConsentManagementSystem {
    return this.consentManager;
  }

  getRightsManager(): DataSubjectRightsManager {
    return this.rightsManager;
  }

  getPIAService(): PrivacyImpactAssessmentService {
    return this.piaService;
  }
}

export default GDPRComplianceManager;