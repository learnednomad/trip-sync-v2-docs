# Section 23: Background Jobs & Queue Architecture

## 23.1 Overview

Trip Sync's background job system handles asynchronous processing, scheduled tasks, and long-running operations using BullMQ with Redis as the message broker. This architecture ensures reliable task execution, automatic retries, and horizontal scalability for processing intensive operations.

## 23.2 Technology Stack

### Core Technologies
```typescript
export const jobQueueStack = {
  // Queue System
  queue: {
    framework: 'BullMQ',
    version: '5.30.x',
    broker: 'Redis (Upstash)',
    features: [
      'Priority queues',
      'Delayed jobs',
      'Rate limiting',
      'Retries with backoff',
      'Job dependencies',
      'Progress tracking',
      'Graceful shutdown'
    ]
  },
  
  // Worker Configuration
  workers: {
    concurrency: 'Auto-scaled 1-10 per worker',
    deployment: 'Containerized workers',
    scaling: 'Horizontal with Kubernetes',
    monitoring: 'Prometheus + Grafana'
  },
  
  // Scheduling
  scheduler: {
    library: 'BullMQ Repeatable Jobs',
    patterns: 'Cron expressions',
    timezone: 'UTC with user timezone conversion',
    persistence: 'Redis-backed'
  },
  
  // Dead Letter Queue
  dlq: {
    enabled: true,
    maxRetries: 3,
    retention: '30 days',
    alerting: 'Automatic on failure'
  }
};
```

## 23.3 Queue Architecture

### Queue System Design
```typescript
// Queue Configuration
import { Queue, Worker, QueueScheduler } from 'bullmq';
import Redis from 'ioredis';

export class QueueSystem {
  private connection: Redis;
  private queues: Map<string, Queue> = new Map();
  private workers: Map<string, Worker> = new Map();
  private schedulers: Map<string, QueueScheduler> = new Map();
  
  constructor() {
    this.connection = new Redis({
      host: process.env.REDIS_HOST,
      port: parseInt(process.env.REDIS_PORT),
      password: process.env.REDIS_PASSWORD,
      maxRetriesPerRequest: null,
      enableReadyCheck: false
    });
    
    this.initializeQueues();
    this.initializeWorkers();
    this.setupMonitoring();
  }
  
  private initializeQueues() {
    // Define queue configurations
    const queueConfigs = [
      {
        name: 'email',
        defaultJobOptions: {
          removeOnComplete: 100,
          removeOnFail: 1000,
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 2000
          }
        }
      },
      {
        name: 'notifications',
        defaultJobOptions: {
          removeOnComplete: true,
          attempts: 5,
          backoff: {
            type: 'fixed',
            delay: 1000
          }
        }
      },
      {
        name: 'image-processing',
        defaultJobOptions: {
          removeOnComplete: 50,
          attempts: 2,
          timeout: 30000 // 30 seconds
        }
      },
      {
        name: 'data-export',
        defaultJobOptions: {
          removeOnComplete: 10,
          attempts: 1,
          timeout: 300000 // 5 minutes
        }
      },
      {
        name: 'sync',
        defaultJobOptions: {
          removeOnComplete: true,
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 5000
          }
        }
      },
      {
        name: 'analytics',
        defaultJobOptions: {
          removeOnComplete: true,
          attempts: 1
        }
      },
      {
        name: 'cleanup',
        defaultJobOptions: {
          removeOnComplete: true,
          attempts: 1
        }
      }
    ];
    
    for (const config of queueConfigs) {
      const queue = new Queue(config.name, {
        connection: this.connection.duplicate(),
        defaultJobOptions: config.defaultJobOptions
      });
      
      this.queues.set(config.name, queue);
      
      // Create scheduler for each queue
      const scheduler = new QueueScheduler(config.name, {
        connection: this.connection.duplicate()
      });
      
      this.schedulers.set(config.name, scheduler);
    }
  }
}

// Job Definitions
export interface JobDefinition {
  name: string;
  queue: string;
  handler: JobHandler;
  options?: JobOptions;
  rateLimit?: RateLimitOptions;
  priority?: number;
}

export const jobDefinitions: JobDefinition[] = [
  // Email Jobs
  {
    name: 'send-welcome-email',
    queue: 'email',
    handler: SendWelcomeEmailHandler,
    priority: 1
  },
  {
    name: 'send-trip-invitation',
    queue: 'email',
    handler: SendTripInvitationHandler,
    priority: 2
  },
  {
    name: 'send-expense-reminder',
    queue: 'email',
    handler: SendExpenseReminderHandler,
    priority: 3
  },
  
  // Notification Jobs
  {
    name: 'push-notification',
    queue: 'notifications',
    handler: PushNotificationHandler,
    rateLimit: {
      max: 100,
      duration: 60000 // per minute
    }
  },
  {
    name: 'in-app-notification',
    queue: 'notifications',
    handler: InAppNotificationHandler
  },
  
  // Image Processing Jobs
  {
    name: 'process-trip-photos',
    queue: 'image-processing',
    handler: ProcessTripPhotosHandler,
    options: {
      timeout: 60000 // 1 minute
    }
  },
  {
    name: 'generate-thumbnails',
    queue: 'image-processing',
    handler: GenerateThumbnailsHandler
  },
  {
    name: 'optimize-images',
    queue: 'image-processing',
    handler: OptimizeImagesHandler
  },
  
  // Data Export Jobs
  {
    name: 'export-trip-data',
    queue: 'data-export',
    handler: ExportTripDataHandler,
    options: {
      timeout: 600000 // 10 minutes
    }
  },
  {
    name: 'generate-expense-report',
    queue: 'data-export',
    handler: GenerateExpenseReportHandler
  },
  
  // Sync Jobs
  {
    name: 'sync-calendar',
    queue: 'sync',
    handler: SyncCalendarHandler
  },
  {
    name: 'sync-contacts',
    queue: 'sync',
    handler: SyncContactsHandler
  },
  
  // Analytics Jobs
  {
    name: 'calculate-trip-analytics',
    queue: 'analytics',
    handler: CalculateTripAnalyticsHandler
  },
  {
    name: 'aggregate-user-metrics',
    queue: 'analytics',
    handler: AggregateUserMetricsHandler
  },
  
  // Cleanup Jobs
  {
    name: 'cleanup-expired-files',
    queue: 'cleanup',
    handler: CleanupExpiredFilesHandler
  },
  {
    name: 'cleanup-old-notifications',
    queue: 'cleanup',
    handler: CleanupOldNotificationsHandler
  }
];
```

## 23.4 Worker Implementation

### Worker Architecture
```typescript
// Worker Base Class
export abstract class JobWorker<T = any> {
  protected worker: Worker;
  protected queue: Queue;
  protected logger: Logger;
  
  constructor(
    protected queueName: string,
    protected concurrency = 1
  ) {
    this.queue = new Queue(queueName);
    this.logger = new Logger(`Worker:${queueName}`);
    this.initializeWorker();
  }
  
  private initializeWorker() {
    this.worker = new Worker(
      this.queueName,
      async (job) => {
        try {
          // Pre-processing hooks
          await this.beforeProcess(job);
          
          // Process job with telemetry
          const startTime = Date.now();
          const result = await this.process(job);
          const duration = Date.now() - startTime;
          
          // Record metrics
          await this.recordMetrics(job, duration, 'success');
          
          // Post-processing hooks
          await this.afterProcess(job, result);
          
          return result;
        } catch (error) {
          // Error handling
          await this.handleError(job, error);
          
          // Record failure metrics
          await this.recordMetrics(job, 0, 'failure');
          
          throw error;
        }
      },
      {
        connection: this.getConnection(),
        concurrency: this.concurrency,
        limiter: this.getRateLimiter(),
        lockDuration: 30000,
        lockRenewTime: 15000
      }
    );
    
    this.setupEventHandlers();
  }
  
  // Abstract method to be implemented by specific workers
  protected abstract process(job: Job<T>): Promise<any>;
  
  // Lifecycle hooks
  protected async beforeProcess(job: Job<T>): Promise<void> {
    this.logger.info(`Processing job ${job.id}`, {
      name: job.name,
      data: job.data,
      attemptsMade: job.attemptsMade
    });
  }
  
  protected async afterProcess(job: Job<T>, result: any): Promise<void> {
    this.logger.info(`Job ${job.id} completed`, {
      name: job.name,
      result
    });
  }
  
  protected async handleError(job: Job<T>, error: Error): Promise<void> {
    this.logger.error(`Job ${job.id} failed`, {
      name: job.name,
      error: error.message,
      stack: error.stack,
      attemptsMade: job.attemptsMade,
      maxAttempts: job.opts.attempts
    });
    
    // Send to DLQ if max attempts reached
    if (job.attemptsMade >= (job.opts.attempts || 3)) {
      await this.sendToDeadLetterQueue(job, error);
    }
  }
  
  // Dead Letter Queue handling
  private async sendToDeadLetterQueue(job: Job<T>, error: Error) {
    const dlqName = `${this.queueName}:dlq`;
    const dlq = new Queue(dlqName);
    
    await dlq.add('failed-job', {
      originalJob: {
        id: job.id,
        name: job.name,
        data: job.data,
        opts: job.opts
      },
      error: {
        message: error.message,
        stack: error.stack
      },
      failedAt: new Date(),
      attempts: job.attemptsMade
    });
    
    // Alert on DLQ entry
    await this.alertOnDLQEntry(job, error);
  }
  
  // Rate limiting
  protected getRateLimiter() {
    return {
      max: 100,
      duration: 60000, // per minute
      bounceBack: false
    };
  }
  
  // Graceful shutdown
  async shutdown() {
    this.logger.info('Shutting down worker...');
    
    await this.worker.close();
    await this.queue.close();
    
    this.logger.info('Worker shut down complete');
  }
}

// Specific Worker Implementations
export class EmailWorker extends JobWorker<EmailJobData> {
  constructor() {
    super('email', 5); // 5 concurrent email jobs
  }
  
  protected async process(job: Job<EmailJobData>): Promise<void> {
    const { to, subject, template, data } = job.data;
    
    // Render email template
    const html = await this.renderTemplate(template, data);
    
    // Send email
    await this.sendEmail({
      to,
      subject,
      html,
      from: process.env.EMAIL_FROM
    });
    
    // Update job progress
    await job.updateProgress(100);
  }
  
  private async renderTemplate(template: string, data: any): Promise<string> {
    // Template rendering logic
    return renderEmailTemplate(template, data);
  }
  
  private async sendEmail(options: EmailOptions): Promise<void> {
    // Email sending logic (SendGrid, SES, etc.)
    await emailService.send(options);
  }
}

export class ImageProcessingWorker extends JobWorker<ImageJobData> {
  constructor() {
    super('image-processing', 3); // 3 concurrent image jobs
  }
  
  protected async process(job: Job<ImageJobData>): Promise<void> {
    const { imageUrl, operations } = job.data;
    
    // Download image
    await job.updateProgress(10);
    const image = await this.downloadImage(imageUrl);
    
    // Process each operation
    let processed = image;
    const totalOps = operations.length;
    
    for (let i = 0; i < totalOps; i++) {
      const op = operations[i];
      processed = await this.applyOperation(processed, op);
      
      // Update progress
      const progress = 10 + (80 * (i + 1) / totalOps);
      await job.updateProgress(progress);
    }
    
    // Upload processed image
    const uploadedUrl = await this.uploadImage(processed);
    await job.updateProgress(100);
    
    return { url: uploadedUrl };
  }
}
```

## 23.5 Scheduled Jobs

### Cron Job Management
```typescript
// Scheduled Jobs System
export class ScheduledJobManager {
  private scheduledJobs: Map<string, ScheduledJob> = new Map();
  
  constructor(private queueSystem: QueueSystem) {
    this.registerScheduledJobs();
  }
  
  private registerScheduledJobs() {
    const jobs: ScheduledJobConfig[] = [
      // Daily Jobs
      {
        name: 'daily-expense-summary',
        cron: '0 9 * * *', // 9 AM daily
        timezone: 'UTC',
        job: {
          name: 'generate-daily-summary',
          queue: 'email',
          data: { type: 'expense-summary' }
        }
      },
      {
        name: 'daily-backup',
        cron: '0 3 * * *', // 3 AM daily
        timezone: 'UTC',
        job: {
          name: 'perform-backup',
          queue: 'maintenance',
          data: { type: 'incremental' }
        }
      },
      
      // Weekly Jobs
      {
        name: 'weekly-trip-digest',
        cron: '0 10 * * 1', // Monday 10 AM
        timezone: 'UTC',
        job: {
          name: 'send-trip-digest',
          queue: 'email',
          data: { type: 'weekly-digest' }
        }
      },
      {
        name: 'weekly-analytics',
        cron: '0 2 * * 0', // Sunday 2 AM
        timezone: 'UTC',
        job: {
          name: 'calculate-weekly-analytics',
          queue: 'analytics',
          data: { period: 'week' }
        }
      },
      
      // Monthly Jobs
      {
        name: 'monthly-billing',
        cron: '0 0 1 * *', // First day of month
        timezone: 'UTC',
        job: {
          name: 'process-monthly-billing',
          queue: 'billing',
          data: { type: 'subscription' }
        }
      },
      {
        name: 'monthly-report',
        cron: '0 6 1 * *', // First day of month, 6 AM
        timezone: 'UTC',
        job: {
          name: 'generate-monthly-report',
          queue: 'reports',
          data: { type: 'monthly' }
        }
      },
      
      // Hourly Jobs
      {
        name: 'hourly-sync',
        cron: '0 * * * *', // Every hour
        timezone: 'UTC',
        job: {
          name: 'sync-external-data',
          queue: 'sync',
          data: { sources: ['calendar', 'weather'] }
        }
      },
      
      // Every 5 minutes
      {
        name: 'health-check',
        cron: '*/5 * * * *', // Every 5 minutes
        timezone: 'UTC',
        job: {
          name: 'perform-health-check',
          queue: 'monitoring',
          data: { services: 'all' }
        }
      },
      
      // Custom Schedules
      {
        name: 'cleanup-temp-files',
        cron: '0 */6 * * *', // Every 6 hours
        timezone: 'UTC',
        job: {
          name: 'cleanup-temp-storage',
          queue: 'cleanup',
          data: { maxAge: 86400000 } // 24 hours
        }
      },
      {
        name: 'refresh-cache',
        cron: '*/30 * * * *', // Every 30 minutes
        timezone: 'UTC',
        job: {
          name: 'refresh-cache-entries',
          queue: 'cache',
          data: { strategy: 'incremental' }
        }
      }
    ];
    
    for (const config of jobs) {
      this.addScheduledJob(config);
    }
  }
  
  async addScheduledJob(config: ScheduledJobConfig) {
    const queue = this.queueSystem.getQueue(config.job.queue);
    
    await queue.add(
      config.job.name,
      config.job.data,
      {
        repeat: {
          pattern: config.cron,
          tz: config.timezone
        },
        jobId: `scheduled:${config.name}`
      }
    );
    
    this.scheduledJobs.set(config.name, {
      config,
      status: 'active',
      lastRun: null,
      nextRun: this.getNextRunTime(config.cron)
    });
    
    this.logger.info(`Scheduled job registered: ${config.name}`, {
      cron: config.cron,
      nextRun: this.getNextRunTime(config.cron)
    });
  }
  
  async removeScheduledJob(name: string) {
    const job = this.scheduledJobs.get(name);
    if (!job) return;
    
    const queue = this.queueSystem.getQueue(job.config.job.queue);
    const repeatableJobs = await queue.getRepeatableJobs();
    
    const jobToRemove = repeatableJobs.find(
      j => j.id === `scheduled:${name}`
    );
    
    if (jobToRemove) {
      await queue.removeRepeatableByKey(jobToRemove.key);
    }
    
    this.scheduledJobs.delete(name);
  }
  
  // Dynamic schedule updates
  async updateSchedule(name: string, newCron: string) {
    const job = this.scheduledJobs.get(name);
    if (!job) throw new Error(`Scheduled job ${name} not found`);
    
    // Remove old schedule
    await this.removeScheduledJob(name);
    
    // Add with new schedule
    await this.addScheduledJob({
      ...job.config,
      cron: newCron
    });
  }
}
```

## 23.6 Job Dependencies & Workflows

### Complex Job Workflows
```typescript
// Job Flow Manager
export class JobFlowManager {
  constructor(
    private flowQueue: Queue,
    private jobQueues: Map<string, Queue>
  ) {}
  
  // Define workflow templates
  private workflows = {
    'trip-creation': {
      steps: [
        {
          name: 'validate-trip-data',
          queue: 'validation',
          parallel: false
        },
        {
          name: 'create-trip-record',
          queue: 'database',
          parallel: false,
          dependsOn: ['validate-trip-data']
        },
        {
          name: 'send-invitations',
          queue: 'email',
          parallel: true,
          dependsOn: ['create-trip-record']
        },
        {
          name: 'generate-itinerary',
          queue: 'processing',
          parallel: true,
          dependsOn: ['create-trip-record']
        },
        {
          name: 'setup-chat-room',
          queue: 'chat',
          parallel: true,
          dependsOn: ['create-trip-record']
        },
        {
          name: 'calculate-initial-budget',
          queue: 'analytics',
          parallel: true,
          dependsOn: ['create-trip-record']
        }
      ]
    },
    
    'expense-settlement': {
      steps: [
        {
          name: 'calculate-splits',
          queue: 'calculation',
          parallel: false
        },
        {
          name: 'validate-amounts',
          queue: 'validation',
          parallel: false,
          dependsOn: ['calculate-splits']
        },
        {
          name: 'process-payments',
          queue: 'payment',
          parallel: true,
          dependsOn: ['validate-amounts'],
          retry: {
            attempts: 5,
            backoff: 'exponential'
          }
        },
        {
          name: 'update-balances',
          queue: 'database',
          parallel: false,
          dependsOn: ['process-payments']
        },
        {
          name: 'send-receipts',
          queue: 'email',
          parallel: true,
          dependsOn: ['update-balances']
        },
        {
          name: 'update-analytics',
          queue: 'analytics',
          parallel: true,
          dependsOn: ['update-balances']
        }
      ]
    },
    
    'data-export': {
      steps: [
        {
          name: 'gather-data',
          queue: 'data-export',
          parallel: false
        },
        {
          name: 'transform-data',
          queue: 'processing',
          parallel: false,
          dependsOn: ['gather-data']
        },
        {
          name: 'generate-files',
          queue: 'file-generation',
          parallel: true,
          dependsOn: ['transform-data']
        },
        {
          name: 'compress-files',
          queue: 'compression',
          parallel: false,
          dependsOn: ['generate-files']
        },
        {
          name: 'upload-to-storage',
          queue: 'storage',
          parallel: false,
          dependsOn: ['compress-files']
        },
        {
          name: 'send-download-link',
          queue: 'email',
          parallel: false,
          dependsOn: ['upload-to-storage']
        }
      ]
    }
  };
  
  // Execute workflow
  async executeWorkflow(
    workflowName: string,
    initialData: any,
    options?: WorkflowOptions
  ): Promise<WorkflowResult> {
    const workflow = this.workflows[workflowName];
    if (!workflow) {
      throw new Error(`Workflow ${workflowName} not found`);
    }
    
    const workflowId = generateWorkflowId();
    const context = new WorkflowContext(workflowId, initialData);
    
    try {
      // Create parent job
      const parentJob = await this.flowQueue.add(
        `workflow:${workflowName}`,
        {
          workflowId,
          workflowName,
          initialData,
          startedAt: new Date()
        },
        {
          ...options,
          jobId: workflowId
        }
      );
      
      // Execute steps
      for (const step of workflow.steps) {
        await this.executeStep(step, context, parentJob);
      }
      
      // Mark workflow complete
      await parentJob.updateProgress(100);
      
      return {
        workflowId,
        status: 'completed',
        results: context.getResults()
      };
    } catch (error) {
      // Handle workflow failure
      await this.handleWorkflowFailure(workflowId, error);
      throw error;
    }
  }
  
  private async executeStep(
    step: WorkflowStep,
    context: WorkflowContext,
    parentJob: Job
  ) {
    // Check dependencies
    if (step.dependsOn) {
      await this.waitForDependencies(step.dependsOn, context);
    }
    
    const queue = this.jobQueues.get(step.queue);
    if (!queue) {
      throw new Error(`Queue ${step.queue} not found`);
    }
    
    // Add child job
    const childJob = await queue.add(
      step.name,
      {
        ...context.getData(),
        workflowId: context.workflowId,
        stepName: step.name
      },
      {
        parent: {
          id: parentJob.id,
          queue: parentJob.queueName
        },
        attempts: step.retry?.attempts || 3,
        backoff: step.retry?.backoff
          ? { type: step.retry.backoff, delay: 2000 }
          : undefined
      }
    );
    
    // Wait for completion if not parallel
    if (!step.parallel) {
      const result = await childJob.waitUntilFinished(
        this.queueEvents,
        30000 // 30 second timeout
      );
      context.setStepResult(step.name, result);
    } else {
      // Track parallel job
      context.trackParallelJob(step.name, childJob.id);
    }
  }
}
```

## 23.7 Priority & Rate Limiting

### Priority Queue Management
```typescript
// Priority System
export class PriorityQueueManager {
  private readonly PRIORITY_LEVELS = {
    CRITICAL: 0,
    HIGH: 1,
    NORMAL: 5,
    LOW: 10
  };
  
  async addPriorityJob(
    queue: Queue,
    name: string,
    data: any,
    priority: keyof typeof this.PRIORITY_LEVELS
  ) {
    return queue.add(name, data, {
      priority: this.PRIORITY_LEVELS[priority],
      delay: this.calculateDelay(priority)
    });
  }
  
  private calculateDelay(priority: string): number {
    // Critical jobs: no delay
    // High priority: minimal delay
    // Normal: standard delay
    // Low: defer to off-peak
    switch (priority) {
      case 'CRITICAL':
        return 0;
      case 'HIGH':
        return 100; // 100ms
      case 'NORMAL':
        return 1000; // 1 second
      case 'LOW':
        return this.getOffPeakDelay();
      default:
        return 1000;
    }
  }
  
  private getOffPeakDelay(): number {
    const now = new Date();
    const hour = now.getHours();
    
    // If peak hours (9 AM - 6 PM), delay until off-peak
    if (hour >= 9 && hour < 18) {
      const offPeakStart = new Date();
      offPeakStart.setHours(18, 0, 0, 0);
      return offPeakStart.getTime() - now.getTime();
    }
    
    return 0; // Already off-peak
  }
}

// Rate Limiting
export class RateLimiter {
  private limits: Map<string, RateLimit> = new Map();
  
  constructor() {
    this.configureLimits();
  }
  
  private configureLimits() {
    // API call limits
    this.limits.set('external-api', {
      max: 100,
      duration: 60000, // per minute
      groupBy: 'api'
    });
    
    // Email sending limits
    this.limits.set('email', {
      max: 50,
      duration: 60000, // per minute
      groupBy: 'recipient'
    });
    
    // SMS limits
    this.limits.set('sms', {
      max: 10,
      duration: 60000, // per minute
      groupBy: 'phone'
    });
    
    // Processing limits
    this.limits.set('heavy-processing', {
      max: 5,
      duration: 60000, // per minute
      groupBy: 'userId'
    });
  }
  
  async checkLimit(
    type: string,
    identifier: string
  ): Promise<boolean> {
    const limit = this.limits.get(type);
    if (!limit) return true;
    
    const key = `ratelimit:${type}:${identifier}`;
    const current = await redis.incr(key);
    
    if (current === 1) {
      await redis.expire(key, Math.ceil(limit.duration / 1000));
    }
    
    return current <= limit.max;
  }
  
  async waitForLimit(
    type: string,
    identifier: string
  ): Promise<void> {
    while (!(await this.checkLimit(type, identifier))) {
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
}
```

## 23.8 Error Handling & Recovery

### Error Management System
```typescript
// Error Handler
export class JobErrorHandler {
  private errorPatterns = new Map<string, ErrorPattern>();
  
  constructor() {
    this.registerErrorPatterns();
  }
  
  private registerErrorPatterns() {
    // Network errors - retry with backoff
    this.errorPatterns.set('NETWORK_ERROR', {
      match: /ECONNREFUSED|ETIMEDOUT|ENOTFOUND/,
      strategy: 'exponential-backoff',
      maxRetries: 5,
      alertAfter: 3
    });
    
    // Rate limit errors - delay and retry
    this.errorPatterns.set('RATE_LIMIT', {
      match: /429|rate.?limit/i,
      strategy: 'delay',
      delay: 60000, // 1 minute
      maxRetries: 3
    });
    
    // Data errors - don't retry
    this.errorPatterns.set('DATA_ERROR', {
      match: /validation|invalid.?data|missing.?required/i,
      strategy: 'fail-fast',
      sendToDLQ: true,
      alert: true
    });
    
    // System errors - circuit breaker
    this.errorPatterns.set('SYSTEM_ERROR', {
      match: /out.?of.?memory|disk.?full/i,
      strategy: 'circuit-breaker',
      cooldown: 300000, // 5 minutes
      alert: true,
      severity: 'critical'
    });
  }
  
  async handleJobError(
    job: Job,
    error: Error
  ): Promise<ErrorHandlingResult> {
    // Identify error pattern
    const pattern = this.identifyPattern(error);
    
    if (!pattern) {
      // Unknown error - use default strategy
      return this.handleUnknownError(job, error);
    }
    
    // Apply error handling strategy
    switch (pattern.strategy) {
      case 'exponential-backoff':
        return this.handleWithBackoff(job, error, pattern);
        
      case 'delay':
        return this.handleWithDelay(job, error, pattern);
        
      case 'fail-fast':
        return this.handleFailFast(job, error, pattern);
        
      case 'circuit-breaker':
        return this.handleWithCircuitBreaker(job, error, pattern);
        
      default:
        return this.handleUnknownError(job, error);
    }
  }
  
  private async handleWithBackoff(
    job: Job,
    error: Error,
    pattern: ErrorPattern
  ): Promise<ErrorHandlingResult> {
    const attemptsMade = job.attemptsMade || 0;
    
    if (attemptsMade >= pattern.maxRetries) {
      await this.sendToDeadLetterQueue(job, error);
      return { action: 'failed', reason: 'Max retries exceeded' };
    }
    
    const delay = Math.pow(2, attemptsMade) * 1000;
    
    await job.moveToDelayed(Date.now() + delay);
    
    if (attemptsMade >= pattern.alertAfter) {
      await this.sendAlert({
        severity: 'warning',
        job,
        error,
        message: `Job failing repeatedly: ${attemptsMade} attempts`
      });
    }
    
    return { action: 'retry', delay };
  }
  
  // Dead Letter Queue Processing
  async processDeadLetterQueue(queueName: string) {
    const dlq = new Queue(`${queueName}:dlq`);
    const jobs = await dlq.getJobs(['failed']);
    
    for (const job of jobs) {
      const analysis = await this.analyzeFailedJob(job);
      
      if (analysis.canRetry) {
        // Move back to main queue
        await this.retryFromDLQ(job, queueName);
      } else if (analysis.requiresManualIntervention) {
        // Create support ticket
        await this.createSupportTicket(job, analysis);
      } else {
        // Archive permanently failed job
        await this.archiveFailedJob(job);
      }
    }
  }
}

// Circuit Breaker for External Services
export class CircuitBreaker {
  private states = new Map<string, CircuitState>();
  private readonly FAILURE_THRESHOLD = 5;
  private readonly RECOVERY_TIMEOUT = 60000; // 1 minute
  
  async execute<T>(
    serviceName: string,
    operation: () => Promise<T>
  ): Promise<T> {
    const state = this.getState(serviceName);
    
    if (state.status === 'OPEN') {
      if (Date.now() - state.lastFailure < this.RECOVERY_TIMEOUT) {
        throw new Error(`Circuit breaker OPEN for ${serviceName}`);
      }
      // Try half-open
      state.status = 'HALF_OPEN';
    }
    
    try {
      const result = await operation();
      
      if (state.status === 'HALF_OPEN') {
        // Success in half-open, close circuit
        state.status = 'CLOSED';
        state.failures = 0;
      }
      
      return result;
    } catch (error) {
      state.failures++;
      state.lastFailure = Date.now();
      
      if (state.failures >= this.FAILURE_THRESHOLD) {
        state.status = 'OPEN';
        await this.alertCircuitOpen(serviceName);
      }
      
      throw error;
    }
  }
  
  private getState(serviceName: string): CircuitState {
    if (!this.states.has(serviceName)) {
      this.states.set(serviceName, {
        status: 'CLOSED',
        failures: 0,
        lastFailure: 0
      });
    }
    return this.states.get(serviceName)!;
  }
}
```

## 23.9 Monitoring & Observability

### Job Monitoring System
```typescript
// Monitoring Implementation
export class JobMonitoring {
  private metrics: MetricsCollector;
  private alerts: AlertManager;
  
  constructor() {
    this.metrics = new MetricsCollector();
    this.alerts = new AlertManager();
    this.setupMetrics();
    this.setupHealthChecks();
  }
  
  private setupMetrics() {
    // Job metrics
    this.metrics.registerCounter('jobs_processed_total', {
      help: 'Total number of jobs processed',
      labelNames: ['queue', 'status', 'job_name']
    });
    
    this.metrics.registerHistogram('job_duration_seconds', {
      help: 'Job processing duration',
      labelNames: ['queue', 'job_name'],
      buckets: [0.1, 0.5, 1, 5, 10, 30, 60, 120]
    });
    
    this.metrics.registerGauge('queue_depth', {
      help: 'Number of jobs waiting in queue',
      labelNames: ['queue', 'priority']
    });
    
    this.metrics.registerGauge('active_workers', {
      help: 'Number of active workers',
      labelNames: ['queue']
    });
    
    // Error metrics
    this.metrics.registerCounter('job_errors_total', {
      help: 'Total number of job errors',
      labelNames: ['queue', 'error_type', 'job_name']
    });
    
    this.metrics.registerGauge('dlq_size', {
      help: 'Number of jobs in dead letter queue',
      labelNames: ['queue']
    });
  }
  
  // Dashboard data
  async getDashboardMetrics(): Promise<DashboardMetrics> {
    const queues = await this.getAllQueues();
    const metrics: DashboardMetrics = {
      overview: {
        totalProcessed: 0,
        totalFailed: 0,
        totalPending: 0,
        avgProcessingTime: 0
      },
      queues: [],
      workers: [],
      alerts: []
    };
    
    for (const queue of queues) {
      const queueMetrics = await this.getQueueMetrics(queue);
      metrics.queues.push(queueMetrics);
      
      metrics.overview.totalProcessed += queueMetrics.processed;
      metrics.overview.totalFailed += queueMetrics.failed;
      metrics.overview.totalPending += queueMetrics.waiting;
    }
    
    metrics.workers = await this.getWorkerMetrics();
    metrics.alerts = await this.getActiveAlerts();
    
    return metrics;
  }
  
  private async getQueueMetrics(queue: Queue): Promise<QueueMetrics> {
    const [waiting, active, completed, failed] = await Promise.all([
      queue.getWaitingCount(),
      queue.getActiveCount(),
      queue.getCompletedCount(),
      queue.getFailedCount()
    ]);
    
    const jobs = await queue.getJobs(['completed'], 0, 100);
    const avgTime = this.calculateAverageTime(jobs);
    
    return {
      name: queue.name,
      waiting,
      active,
      processed: completed,
      failed,
      avgProcessingTime: avgTime,
      throughput: this.calculateThroughput(queue)
    };
  }
  
  // Health checks
  async performHealthCheck(): Promise<HealthCheckResult> {
    const checks = [
      this.checkRedisConnection(),
      this.checkQueueHealth(),
      this.checkWorkerHealth(),
      this.checkDLQSize()
    ];
    
    const results = await Promise.allSettled(checks);
    
    const healthy = results.every(r => 
      r.status === 'fulfilled' && r.value.healthy
    );
    
    return {
      healthy,
      checks: results.map(r => 
        r.status === 'fulfilled' ? r.value : {
          name: 'Unknown',
          healthy: false,
          error: r.reason
        }
      ),
      timestamp: new Date()
    };
  }
  
  // Alert conditions
  private setupAlertRules() {
    // High failure rate
    this.alerts.addRule({
      name: 'high-failure-rate',
      condition: async () => {
        const rate = await this.getFailureRate();
        return rate > 0.1; // 10%
      },
      severity: 'warning',
      message: 'Job failure rate exceeds 10%'
    });
    
    // Queue backup
    this.alerts.addRule({
      name: 'queue-backup',
      condition: async () => {
        const depth = await this.getMaxQueueDepth();
        return depth > 1000;
      },
      severity: 'warning',
      message: 'Queue depth exceeds 1000 jobs'
    });
    
    // DLQ growth
    this.alerts.addRule({
      name: 'dlq-growth',
      condition: async () => {
        const size = await this.getTotalDLQSize();
        return size > 100;
      },
      severity: 'critical',
      message: 'Dead letter queue contains >100 jobs'
    });
    
    // Worker shortage
    this.alerts.addRule({
      name: 'worker-shortage',
      condition: async () => {
        const ratio = await this.getJobToWorkerRatio();
        return ratio > 100;
      },
      severity: 'warning',
      message: 'Job to worker ratio exceeds 100:1'
    });
  }
}
```

## 23.10 Testing Strategy

### Job Testing Framework
```typescript
// Testing Utilities
export class JobTestHelper {
  private testQueue: Queue;
  private testWorker: Worker;
  
  async setupTestEnvironment() {
    // Use separate Redis database for tests
    const testConnection = new Redis({
      ...redisConfig,
      db: 15 // Test database
    });
    
    this.testQueue = new Queue('test-queue', {
      connection: testConnection
    });
    
    this.testWorker = new Worker('test-queue', 
      async (job) => this.testProcessor(job),
      { connection: testConnection }
    );
  }
  
  async cleanupTestEnvironment() {
    await this.testQueue.obliterate({ force: true });
    await this.testWorker.close();
    await this.testQueue.close();
  }
  
  // Test job execution
  async testJob(
    jobName: string,
    data: any,
    expectedResult: any
  ) {
    const job = await this.testQueue.add(jobName, data);
    const result = await job.waitUntilFinished(
      this.testQueue.events,
      5000
    );
    
    expect(result).toEqual(expectedResult);
  }
  
  // Test job failure
  async testJobFailure(
    jobName: string,
    data: any,
    expectedError: string
  ) {
    const job = await this.testQueue.add(jobName, data);
    
    await expect(
      job.waitUntilFinished(this.testQueue.events, 5000)
    ).rejects.toThrow(expectedError);
  }
  
  // Test retry behavior
  async testRetryBehavior(
    jobName: string,
    data: any,
    failTimes: number
  ) {
    let attempts = 0;
    
    this.testWorker = new Worker('test-queue',
      async (job) => {
        attempts++;
        if (attempts <= failTimes) {
          throw new Error('Simulated failure');
        }
        return { success: true };
      },
      { connection: this.testConnection }
    );
    
    const job = await this.testQueue.add(jobName, data, {
      attempts: failTimes + 1,
      backoff: { type: 'fixed', delay: 100 }
    });
    
    const result = await job.waitUntilFinished(
      this.testQueue.events,
      10000
    );
    
    expect(result).toEqual({ success: true });
    expect(attempts).toBe(failTimes + 1);
  }
}

// Example test
describe('EmailWorker', () => {
  let testHelper: JobTestHelper;
  
  beforeEach(async () => {
    testHelper = new JobTestHelper();
    await testHelper.setupTestEnvironment();
  });
  
  afterEach(async () => {
    await testHelper.cleanupTestEnvironment();
  });
  
  it('should send welcome email', async () => {
    await testHelper.testJob(
      'send-welcome-email',
      {
        to: 'test@example.com',
        userId: 'user123'
      },
      {
        sent: true,
        messageId: expect.any(String)
      }
    );
  });
  
  it('should retry on network error', async () => {
    await testHelper.testRetryBehavior(
      'send-email',
      { to: 'test@example.com' },
      2 // Fail twice, succeed on third
    );
  });
});
```

## 23.11 Performance Optimization

### Optimization Strategies
```typescript
// Performance Optimizer
export class JobPerformanceOptimizer {
  // Batch processing
  async batchProcess<T>(
    items: T[],
    processor: (batch: T[]) => Promise<void>,
    batchSize = 100
  ) {
    const batches = [];
    
    for (let i = 0; i < items.length; i += batchSize) {
      batches.push(items.slice(i, i + batchSize));
    }
    
    // Process batches in parallel with concurrency limit
    const concurrency = 5;
    const results = [];
    
    for (let i = 0; i < batches.length; i += concurrency) {
      const batchGroup = batches.slice(i, i + concurrency);
      const batchResults = await Promise.all(
        batchGroup.map(batch => processor(batch))
      );
      results.push(...batchResults);
    }
    
    return results;
  }
  
  // Job deduplication
  async deduplicateJob(
    queue: Queue,
    jobName: string,
    data: any,
    dedupeKey: string
  ): Promise<Job | null> {
    // Check if similar job exists
    const existingJob = await queue.getJob(dedupeKey);
    
    if (existingJob && 
        ['waiting', 'active', 'delayed'].includes(await existingJob.getState())) {
      // Job already exists and is pending/processing
      return existingJob;
    }
    
    // Add new job with deduplication key
    return queue.add(jobName, data, {
      jobId: dedupeKey,
      removeOnComplete: true,
      removeOnFail: false
    });
  }
  
  // Connection pooling
  private connectionPool = new ConnectionPool({
    min: 2,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000
  });
  
  async getConnection(): Promise<Redis> {
    return this.connectionPool.acquire();
  }
  
  async releaseConnection(connection: Redis) {
    return this.connectionPool.release(connection);
  }
}
```