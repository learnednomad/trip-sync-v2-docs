# Section 24: Notification System Architecture

## 24.1 Overview

Trip Sync's notification system delivers timely, relevant, and personalized notifications across multiple channels including push notifications, email, SMS, and in-app messages. Built with a focus on user preferences, delivery reliability, and real-time capabilities.

## 24.2 Technology Stack

### Core Technologies
```typescript
export const notificationStack = {
  // Push Notifications
  push: {
    ios: 'Apple Push Notification Service (APNs)',
    android: 'Firebase Cloud Messaging (FCM)',
    web: 'Web Push API with FCM',
    service: 'Expo Push Notification Service'
  },
  
  // Email
  email: {
    provider: 'SendGrid',
    fallback: 'AWS SES',
    templates: 'React Email + MJML',
    tracking: 'Open/Click tracking enabled'
  },
  
  // SMS
  sms: {
    provider: 'Twilio',
    fallback: 'AWS SNS',
    capabilities: ['SMS', 'WhatsApp', 'Voice']
  },
  
  // In-App
  inApp: {
    realtime: 'Socket.io',
    storage: 'PostgreSQL + Redis',
    ui: 'Custom React Native components'
  },
  
  // Infrastructure
  infrastructure: {
    queue: 'BullMQ',
    eventBus: 'Redis Pub/Sub',
    storage: 'PostgreSQL',
    cache: 'Redis'
  }
};
```

## 24.3 Notification Architecture

### System Design
```typescript
// Notification System Architecture
export class NotificationSystem {
  private channels: Map<ChannelType, NotificationChannel>;
  private preferences: PreferenceManager;
  private queue: NotificationQueue;
  private tracker: DeliveryTracker;
  
  constructor() {
    this.initializeChannels();
    this.setupEventListeners();
    this.startDeliveryMonitoring();
  }
  
  // Channel Initialization
  private initializeChannels() {
    this.channels = new Map([
      ['push', new PushNotificationChannel()],
      ['email', new EmailChannel()],
      ['sms', new SMSChannel()],
      ['inapp', new InAppChannel()],
      ['webhook', new WebhookChannel()]
    ]);
  }
  
  // Core notification engine
  async send(notification: NotificationRequest): Promise<NotificationResult> {
    try {
      // Validate notification
      await this.validate(notification);
      
      // Check user preferences
      const preferences = await this.getUserPreferences(notification.userId);
      const enabledChannels = this.filterEnabledChannels(
        notification.channels,
        preferences
      );
      
      if (enabledChannels.length === 0) {
        return {
          status: 'skipped',
          reason: 'No enabled channels for user'
        };
      }
      
      // Apply notification rules
      const shouldSend = await this.applyRules(notification, preferences);
      if (!shouldSend) {
        return {
          status: 'suppressed',
          reason: 'Notification rules prevented sending'
        };
      }
      
      // Personalize content
      const personalized = await this.personalize(notification);
      
      // Queue for delivery
      const jobs = await this.queueForDelivery(personalized, enabledChannels);
      
      // Track notification
      const trackingId = await this.tracker.track({
        notification: personalized,
        channels: enabledChannels,
        jobs
      });
      
      return {
        status: 'queued',
        trackingId,
        channels: enabledChannels
      };
    } catch (error) {
      await this.handleError(notification, error);
      throw error;
    }
  }
  
  // Multi-channel delivery
  private async queueForDelivery(
    notification: PersonalizedNotification,
    channels: ChannelType[]
  ): Promise<Job[]> {
    const jobs: Job[] = [];
    
    for (const channel of channels) {
      const job = await this.queue.add(
        `deliver-${channel}`,
        {
          notification,
          channel,
          attempt: 1
        },
        {
          priority: this.getPriority(notification),
          delay: this.getDelay(notification, channel),
          attempts: this.getRetryAttempts(channel),
          backoff: {
            type: 'exponential',
            delay: 2000
          }
        }
      );
      
      jobs.push(job);
    }
    
    return jobs;
  }
}

// Notification Types
export enum NotificationType {
  // Trip Notifications
  TRIP_INVITATION = 'trip.invitation',
  TRIP_UPDATE = 'trip.update',
  TRIP_REMINDER = 'trip.reminder',
  TRIP_CANCELLED = 'trip.cancelled',
  
  // Expense Notifications
  EXPENSE_ADDED = 'expense.added',
  EXPENSE_SPLIT = 'expense.split',
  EXPENSE_SETTLED = 'expense.settled',
  PAYMENT_REQUEST = 'payment.request',
  PAYMENT_RECEIVED = 'payment.received',
  
  // Chat Notifications
  NEW_MESSAGE = 'chat.message',
  MENTION = 'chat.mention',
  
  // System Notifications
  ACCOUNT_VERIFY = 'account.verify',
  PASSWORD_RESET = 'account.password_reset',
  SECURITY_ALERT = 'account.security',
  
  // Marketing
  FEATURE_ANNOUNCEMENT = 'marketing.feature',
  NEWSLETTER = 'marketing.newsletter',
  PROMOTION = 'marketing.promotion'
}

// Notification Templates
export const notificationTemplates = {
  [NotificationType.TRIP_INVITATION]: {
    push: {
      title: '📍 Trip Invitation',
      body: '{{inviter}} invited you to {{tripName}}',
      data: {
        type: 'trip_invitation',
        tripId: '{{tripId}}'
      }
    },
    email: {
      subject: 'You\'re invited to {{tripName}}!',
      template: 'trip-invitation',
      data: {
        inviterName: '{{inviter}}',
        tripName: '{{tripName}}',
        destination: '{{destination}}',
        dates: '{{dates}}',
        actionUrl: '{{actionUrl}}'
      }
    },
    sms: {
      body: '{{inviter}} invited you to {{tripName}} ({{dates}}). Open app to respond.'
    },
    inapp: {
      type: 'actionable',
      title: 'Trip Invitation',
      body: '{{inviter}} invited you to join {{tripName}}',
      actions: [
        { label: 'Accept', action: 'accept_invitation' },
        { label: 'Decline', action: 'decline_invitation' }
      ]
    }
  },
  
  [NotificationType.EXPENSE_SPLIT]: {
    push: {
      title: '💰 Expense Split',
      body: 'You owe {{amount}} to {{payer}} for {{description}}',
      data: {
        type: 'expense_split',
        expenseId: '{{expenseId}}',
        tripId: '{{tripId}}'
      }
    },
    email: {
      subject: 'Expense Split: {{description}}',
      template: 'expense-split',
      data: {
        amount: '{{amount}}',
        currency: '{{currency}}',
        payer: '{{payer}}',
        description: '{{description}}',
        breakdown: '{{breakdown}}',
        actionUrl: '{{actionUrl}}'
      }
    },
    inapp: {
      type: 'informational',
      title: 'New Expense Split',
      body: '{{payer}} paid {{totalAmount}} for {{description}}. Your share: {{amount}}',
      priority: 'high'
    }
  }
};
```

## 24.4 Push Notification System

### Push Notification Implementation
```typescript
// Push Notification Channel
export class PushNotificationChannel implements NotificationChannel {
  private apns: APNSProvider;
  private fcm: FCMProvider;
  private expo: ExpoProvider;
  
  constructor() {
    this.initializeProviders();
  }
  
  private initializeProviders() {
    // Apple Push Notification Service
    this.apns = new APNSProvider({
      key: process.env.APNS_KEY,
      keyId: process.env.APNS_KEY_ID,
      teamId: process.env.APNS_TEAM_ID,
      production: process.env.NODE_ENV === 'production'
    });
    
    // Firebase Cloud Messaging
    this.fcm = new FCMProvider({
      projectId: process.env.FCM_PROJECT_ID,
      privateKey: process.env.FCM_PRIVATE_KEY,
      clientEmail: process.env.FCM_CLIENT_EMAIL
    });
    
    // Expo Push Notifications
    this.expo = new ExpoProvider({
      accessToken: process.env.EXPO_ACCESS_TOKEN
    });
  }
  
  async send(
    notification: PushNotification,
    devices: DeviceToken[]
  ): Promise<DeliveryResult[]> {
    // Group devices by platform
    const grouped = this.groupDevicesByPlatform(devices);
    const results: DeliveryResult[] = [];
    
    // Send to iOS devices
    if (grouped.ios.length > 0) {
      const iosResults = await this.sendToAPNS(notification, grouped.ios);
      results.push(...iosResults);
    }
    
    // Send to Android devices
    if (grouped.android.length > 0) {
      const androidResults = await this.sendToFCM(notification, grouped.android);
      results.push(...androidResults);
    }
    
    // Send to Expo devices
    if (grouped.expo.length > 0) {
      const expoResults = await this.sendToExpo(notification, grouped.expo);
      results.push(...expoResults);
    }
    
    // Handle failures
    await this.handleFailures(results);
    
    return results;
  }
  
  private async sendToAPNS(
    notification: PushNotification,
    tokens: string[]
  ): Promise<DeliveryResult[]> {
    const payload = {
      aps: {
        alert: {
          title: notification.title,
          body: notification.body,
          subtitle: notification.subtitle
        },
        badge: notification.badge,
        sound: notification.sound || 'default',
        'content-available': notification.silent ? 1 : 0,
        'mutable-content': notification.mutable ? 1 : 0,
        category: notification.category,
        'thread-id': notification.threadId
      },
      data: notification.data
    };
    
    const results = await Promise.allSettled(
      tokens.map(token => 
        this.apns.send(payload, token)
      )
    );
    
    return this.processResults(results, tokens, 'ios');
  }
  
  private async sendToFCM(
    notification: PushNotification,
    tokens: string[]
  ): Promise<DeliveryResult[]> {
    const message = {
      notification: {
        title: notification.title,
        body: notification.body,
        image: notification.image
      },
      data: notification.data,
      android: {
        priority: notification.priority || 'high',
        ttl: '86400s',
        notification: {
          channel_id: notification.channelId || 'default',
          color: '#FF6B6B',
          icon: 'ic_notification',
          sound: notification.sound || 'default',
          tag: notification.tag,
          click_action: notification.clickAction
        }
      },
      tokens
    };
    
    const response = await this.fcm.sendMulticast(message);
    
    return this.processFCMResponse(response, tokens);
  }
  
  private async sendToExpo(
    notification: PushNotification,
    tokens: string[]
  ): Promise<DeliveryResult[]> {
    const messages = tokens.map(token => ({
      to: token,
      title: notification.title,
      body: notification.body,
      data: notification.data,
      sound: notification.sound || 'default',
      badge: notification.badge,
      priority: notification.priority || 'high',
      channelId: notification.channelId || 'default'
    }));
    
    const chunks = this.expo.chunkPushNotifications(messages);
    const results: DeliveryResult[] = [];
    
    for (const chunk of chunks) {
      const response = await this.expo.sendPushNotificationsAsync(chunk);
      results.push(...this.processExpoResponse(response, chunk));
    }
    
    return results;
  }
  
  // Handle token management
  async registerDevice(
    userId: string,
    deviceInfo: DeviceInfo
  ): Promise<void> {
    const device = {
      userId,
      token: deviceInfo.token,
      platform: deviceInfo.platform,
      deviceId: deviceInfo.deviceId,
      appVersion: deviceInfo.appVersion,
      osVersion: deviceInfo.osVersion,
      locale: deviceInfo.locale,
      timezone: deviceInfo.timezone,
      registeredAt: new Date(),
      lastActiveAt: new Date()
    };
    
    await this.saveDevice(device);
    
    // Subscribe to default topics
    await this.subscribeToTopics(device.token, [
      'all_users',
      `user_${userId}`,
      `locale_${device.locale}`,
      `timezone_${device.timezone}`
    ]);
  }
  
  async unregisterDevice(
    userId: string,
    deviceId: string
  ): Promise<void> {
    const device = await this.getDevice(userId, deviceId);
    if (!device) return;
    
    // Unsubscribe from topics
    await this.unsubscribeFromAllTopics(device.token);
    
    // Mark device as inactive
    await this.markDeviceInactive(device.id);
  }
}
```

## 24.5 Email Notification System

### Email Channel Implementation
```typescript
// Email Notification Channel
export class EmailChannel implements NotificationChannel {
  private sendgrid: SendGridClient;
  private ses: SESClient;
  private templates: TemplateEngine;
  
  constructor() {
    this.sendgrid = new SendGridClient(process.env.SENDGRID_API_KEY);
    this.ses = new SESClient({
      region: process.env.AWS_REGION,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
      }
    });
    this.templates = new TemplateEngine();
  }
  
  async send(
    notification: EmailNotification
  ): Promise<DeliveryResult> {
    try {
      // Render template
      const rendered = await this.renderTemplate(notification);
      
      // Build email
      const email = {
        to: notification.to,
        from: notification.from || process.env.DEFAULT_FROM_EMAIL,
        subject: notification.subject,
        html: rendered.html,
        text: rendered.text,
        attachments: notification.attachments,
        categories: [notification.type, notification.category],
        customArgs: {
          userId: notification.userId,
          notificationId: notification.id
        },
        trackingSettings: {
          clickTracking: { enable: true },
          openTracking: { enable: true },
          subscriptionTracking: {
            enable: true,
            text: 'Unsubscribe from these emails',
            html: '<a href="{{unsubscribe}}">Unsubscribe</a>'
          }
        }
      };
      
      // Send via primary provider
      const result = await this.sendViaSendGrid(email);
      
      if (!result.success) {
        // Fallback to SES
        return this.sendViaSES(email);
      }
      
      return result;
    } catch (error) {
      return {
        success: false,
        error: error.message,
        provider: 'email'
      };
    }
  }
  
  private async renderTemplate(
    notification: EmailNotification
  ): Promise<RenderedEmail> {
    // Load template
    const template = await this.templates.load(notification.template);
    
    // Apply personalization
    const personalized = await this.personalize(template, notification.data);
    
    // Render HTML with MJML
    const html = await this.renderMJML(personalized.mjml);
    
    // Generate plain text version
    const text = this.htmlToText(html);
    
    // Inline CSS
    const inlined = await this.inlineCSS(html);
    
    // Add tracking pixels
    const tracked = this.addTracking(inlined, notification);
    
    return {
      html: tracked,
      text
    };
  }
  
  // Email templates with React Email
  private emailTemplates = {
    'trip-invitation': TripInvitationEmail,
    'expense-split': ExpenseSplitEmail,
    'welcome': WelcomeEmail,
    'password-reset': PasswordResetEmail,
    'payment-reminder': PaymentReminderEmail,
    'trip-summary': TripSummaryEmail
  };
  
  // Batch email sending
  async sendBatch(
    notifications: EmailNotification[]
  ): Promise<BatchResult> {
    const batches = this.createBatches(notifications, 1000); // SendGrid limit
    const results: DeliveryResult[] = [];
    
    for (const batch of batches) {
      const batchResult = await this.sendgrid.send({
        personalizations: batch.map(n => ({
          to: [{ email: n.to }],
          subject: n.subject,
          dynamicTemplateData: n.data,
          customArgs: {
            notificationId: n.id,
            userId: n.userId
          }
        })),
        from: { email: process.env.DEFAULT_FROM_EMAIL },
        templateId: this.getTemplateId(batch[0].template),
        batchId: generateBatchId(),
        sendAt: this.calculateSendTime(batch[0])
      });
      
      results.push(...this.processBatchResult(batchResult, batch));
    }
    
    return {
      total: notifications.length,
      sent: results.filter(r => r.success).length,
      failed: results.filter(r => !r.success).length,
      results
    };
  }
}

// React Email Template Example
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Img,
  Link,
  Preview,
  Section,
  Text,
} from '@react-email/components';

export const TripInvitationEmail = ({
  inviterName,
  tripName,
  destination,
  dates,
  coverImage,
  acceptUrl,
  declineUrl
}: TripInvitationProps) => (
  <Html>
    <Head />
    <Preview>
      {inviterName} invited you to {tripName}
    </Preview>
    <Body style={main}>
      <Container style={container}>
        <Img
          src="https://tripsync.app/logo.png"
          width="150"
          height="50"
          alt="Trip Sync"
        />
        
        <Heading style={h1}>You're invited to {tripName}!</Heading>
        
        <Text style={text}>
          {inviterName} has invited you to join an exciting trip to {destination}.
        </Text>
        
        {coverImage && (
          <Img
            src={coverImage}
            width="600"
            height="300"
            alt={destination}
            style={heroImage}
          />
        )}
        
        <Section style={tripDetails}>
          <Text style={detailLabel}>Destination</Text>
          <Text style={detailValue}>{destination}</Text>
          
          <Text style={detailLabel}>Dates</Text>
          <Text style={detailValue}>{dates}</Text>
        </Section>
        
        <Section style={buttonContainer}>
          <Button style={primaryButton} href={acceptUrl}>
            Accept Invitation
          </Button>
          <Link style={secondaryLink} href={declineUrl}>
            Decline
          </Link>
        </Section>
        
        <Text style={footer}>
          © 2024 Trip Sync. All rights reserved.
        </Text>
      </Container>
    </Body>
  </Html>
);
```

## 24.6 SMS & WhatsApp Notifications

### SMS Channel Implementation
```typescript
// SMS/WhatsApp Channel
export class SMSChannel implements NotificationChannel {
  private twilio: TwilioClient;
  private sns: SNSClient;
  
  constructor() {
    this.twilio = new TwilioClient(
      process.env.TWILIO_ACCOUNT_SID,
      process.env.TWILIO_AUTH_TOKEN
    );
    
    this.sns = new SNSClient({
      region: process.env.AWS_REGION,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
      }
    });
  }
  
  async send(
    notification: SMSNotification
  ): Promise<DeliveryResult> {
    try {
      // Validate phone number
      const validated = await this.validatePhoneNumber(notification.to);
      if (!validated.valid) {
        return {
          success: false,
          error: 'Invalid phone number'
        };
      }
      
      // Check opt-out status
      const optedOut = await this.isOptedOut(validated.number);
      if (optedOut) {
        return {
          success: false,
          error: 'User opted out of SMS'
        };
      }
      
      // Choose channel (SMS or WhatsApp)
      if (notification.channel === 'whatsapp') {
        return this.sendWhatsApp(notification, validated.number);
      }
      
      // Send SMS
      return this.sendSMS(notification, validated.number);
    } catch (error) {
      // Fallback to AWS SNS
      return this.sendViaSNS(notification);
    }
  }
  
  private async sendSMS(
    notification: SMSNotification,
    phoneNumber: string
  ): Promise<DeliveryResult> {
    const message = await this.twilio.messages.create({
      body: notification.body,
      from: process.env.TWILIO_PHONE_NUMBER,
      to: phoneNumber,
      statusCallback: `${process.env.API_URL}/webhooks/twilio/status`,
      maxPrice: '0.50', // Max price per message
      validityPeriod: 3600, // 1 hour validity
      attemptLimit: 3
    });
    
    return {
      success: true,
      messageId: message.sid,
      provider: 'twilio',
      status: message.status,
      cost: message.price
    };
  }
  
  private async sendWhatsApp(
    notification: SMSNotification,
    phoneNumber: string
  ): Promise<DeliveryResult> {
    // Check if WhatsApp template is approved
    if (notification.template) {
      return this.sendWhatsAppTemplate(notification, phoneNumber);
    }
    
    // Send regular WhatsApp message (24-hour window)
    const message = await this.twilio.messages.create({
      body: notification.body,
      from: `whatsapp:${process.env.TWILIO_WHATSAPP_NUMBER}`,
      to: `whatsapp:${phoneNumber}`,
      mediaUrl: notification.mediaUrl,
      statusCallback: `${process.env.API_URL}/webhooks/twilio/whatsapp/status`
    });
    
    return {
      success: true,
      messageId: message.sid,
      provider: 'twilio-whatsapp',
      status: message.status
    };
  }
  
  private async sendWhatsAppTemplate(
    notification: SMSNotification,
    phoneNumber: string
  ): Promise<DeliveryResult> {
    const contentSid = this.getTemplateSid(notification.template);
    
    const message = await this.twilio.messages.create({
      from: `whatsapp:${process.env.TWILIO_WHATSAPP_NUMBER}`,
      to: `whatsapp:${phoneNumber}`,
      contentSid,
      contentVariables: JSON.stringify(notification.variables),
      messagingServiceSid: process.env.TWILIO_MESSAGING_SERVICE_SID
    });
    
    return {
      success: true,
      messageId: message.sid,
      provider: 'twilio-whatsapp-template',
      status: message.status
    };
  }
  
  // Opt-out management
  async handleOptOut(phoneNumber: string): Promise<void> {
    await this.db.optOuts.create({
      phoneNumber,
      channel: 'sms',
      optedOutAt: new Date()
    });
    
    // Remove from all SMS campaigns
    await this.removeFromCampaigns(phoneNumber);
  }
  
  async handleOptIn(phoneNumber: string): Promise<void> {
    await this.db.optOuts.delete({
      where: { phoneNumber }
    });
    
    // Send confirmation
    await this.sendSMS({
      to: phoneNumber,
      body: 'You have been re-subscribed to Trip Sync notifications. Reply STOP to unsubscribe.'
    });
  }
}
```

## 24.7 In-App Notifications

### In-App Notification System
```typescript
// In-App Notification Channel
export class InAppChannel implements NotificationChannel {
  private socket: SocketIOServer;
  private storage: NotificationStorage;
  
  async send(
    notification: InAppNotification
  ): Promise<DeliveryResult> {
    try {
      // Store notification
      const stored = await this.storage.save({
        ...notification,
        status: 'unread',
        createdAt: new Date()
      });
      
      // Send real-time if user is online
      const isOnline = await this.isUserOnline(notification.userId);
      
      if (isOnline) {
        await this.sendRealtime(notification);
      }
      
      // Update badge count
      await this.updateBadgeCount(notification.userId);
      
      return {
        success: true,
        notificationId: stored.id,
        delivered: isOnline
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }
  
  private async sendRealtime(
    notification: InAppNotification
  ): Promise<void> {
    // Send via Socket.io
    this.socket
      .to(`user:${notification.userId}`)
      .emit('notification', {
        id: notification.id,
        type: notification.type,
        title: notification.title,
        body: notification.body,
        data: notification.data,
        actions: notification.actions,
        timestamp: Date.now()
      });
  }
  
  // Notification Center API
  async getNotifications(
    userId: string,
    options: NotificationQuery
  ): Promise<NotificationList> {
    const notifications = await this.storage.query({
      userId,
      status: options.status,
      type: options.type,
      limit: options.limit || 20,
      offset: options.offset || 0,
      orderBy: 'createdAt',
      order: 'DESC'
    });
    
    return {
      notifications,
      total: await this.storage.count({ userId }),
      unread: await this.storage.count({ userId, status: 'unread' })
    };
  }
  
  async markAsRead(
    userId: string,
    notificationIds: string[]
  ): Promise<void> {
    await this.storage.updateMany(
      { id: { in: notificationIds }, userId },
      { status: 'read', readAt: new Date() }
    );
    
    // Update badge count
    await this.updateBadgeCount(userId);
    
    // Send real-time update
    this.socket
      .to(`user:${userId}`)
      .emit('notifications:read', notificationIds);
  }
  
  async markAllAsRead(userId: string): Promise<void> {
    await this.storage.updateMany(
      { userId, status: 'unread' },
      { status: 'read', readAt: new Date() }
    );
    
    // Reset badge count
    await this.setBadgeCount(userId, 0);
    
    // Send real-time update
    this.socket
      .to(`user:${userId}`)
      .emit('notifications:all_read');
  }
  
  // Notification Actions
  async handleAction(
    userId: string,
    notificationId: string,
    action: string
  ): Promise<void> {
    const notification = await this.storage.get(notificationId);
    
    if (!notification || notification.userId !== userId) {
      throw new Error('Notification not found');
    }
    
    // Process action
    switch (notification.type) {
      case 'trip_invitation':
        await this.handleTripInvitationAction(notification, action);
        break;
      case 'expense_split':
        await this.handleExpenseSplitAction(notification, action);
        break;
      default:
        await this.handleGenericAction(notification, action);
    }
    
    // Mark as actioned
    await this.storage.update(notificationId, {
      status: 'actioned',
      actionTaken: action,
      actionedAt: new Date()
    });
  }
}

// React Native Notification Component
export const NotificationCenter: React.FC = () => {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  
  useEffect(() => {
    // Load notifications
    loadNotifications();
    
    // Subscribe to real-time updates
    socket.on('notification', handleNewNotification);
    socket.on('notifications:read', handleNotificationsRead);
    
    return () => {
      socket.off('notification');
      socket.off('notifications:read');
    };
  }, []);
  
  const handleNewNotification = (notification: Notification) => {
    setNotifications(prev => [notification, ...prev]);
    setUnreadCount(prev => prev + 1);
    
    // Show local notification
    showLocalNotification(notification);
  };
  
  const markAsRead = async (ids: string[]) => {
    await api.notifications.markAsRead(ids);
    setNotifications(prev =>
      prev.map(n =>
        ids.includes(n.id) ? { ...n, status: 'read' } : n
      )
    );
    setUnreadCount(prev => Math.max(0, prev - ids.length));
  };
  
  return (
    <View style={styles.container}>
      <FlatList
        data={notifications}
        keyExtractor={item => item.id}
        renderItem={({ item }) => (
          <NotificationItem
            notification={item}
            onPress={() => handleNotificationPress(item)}
            onAction={(action) => handleAction(item, action)}
          />
        )}
        onRefresh={loadNotifications}
        refreshing={loading}
      />
    </View>
  );
};
```

## 24.8 User Preferences Management

### Preference System
```typescript
// User Preference Management
export class PreferenceManager {
  async getUserPreferences(userId: string): Promise<UserPreferences> {
    const preferences = await this.db.preferences.findUnique({
      where: { userId }
    });
    
    return preferences || this.getDefaultPreferences();
  }
  
  private getDefaultPreferences(): UserPreferences {
    return {
      channels: {
        push: {
          enabled: true,
          categories: {
            trips: true,
            expenses: true,
            chat: true,
            marketing: false
          },
          quietHours: {
            enabled: false,
            start: '22:00',
            end: '08:00',
            timezone: 'UTC'
          }
        },
        email: {
          enabled: true,
          categories: {
            trips: true,
            expenses: true,
            chat: false,
            marketing: true
          },
          frequency: 'immediate',
          digest: {
            enabled: false,
            schedule: 'daily',
            time: '09:00'
          }
        },
        sms: {
          enabled: false,
          categories: {
            trips: true,
            expenses: true,
            chat: false,
            marketing: false
          },
          emergency_only: true
        },
        inapp: {
          enabled: true,
          categories: {
            all: true
          }
        }
      },
      language: 'en',
      timezone: 'UTC'
    };
  }
  
  async updatePreferences(
    userId: string,
    updates: Partial<UserPreferences>
  ): Promise<UserPreferences> {
    const current = await this.getUserPreferences(userId);
    const merged = deepMerge(current, updates);
    
    const updated = await this.db.preferences.upsert({
      where: { userId },
      update: merged,
      create: {
        userId,
        ...merged
      }
    });
    
    // Clear cache
    await this.cache.delete(`preferences:${userId}`);
    
    return updated;
  }
  
  // Preference rules
  async shouldSendNotification(
    userId: string,
    notification: NotificationRequest
  ): Promise<boolean> {
    const preferences = await this.getUserPreferences(userId);
    
    // Check channel enabled
    if (!preferences.channels[notification.channel]?.enabled) {
      return false;
    }
    
    // Check category enabled
    const category = this.getCategory(notification.type);
    if (!preferences.channels[notification.channel].categories[category]) {
      return false;
    }
    
    // Check quiet hours
    if (this.isQuietHours(preferences)) {
      return notification.priority === 'urgent';
    }
    
    // Check frequency limits
    if (await this.exceedsFrequencyLimit(userId, notification)) {
      return false;
    }
    
    // Check user's do not disturb status
    if (await this.isDoNotDisturb(userId)) {
      return notification.priority === 'urgent';
    }
    
    return true;
  }
  
  private isQuietHours(preferences: UserPreferences): boolean {
    const quietHours = preferences.channels.push?.quietHours;
    if (!quietHours?.enabled) return false;
    
    const now = new Date();
    const timezone = quietHours.timezone || 'UTC';
    const currentTime = formatInTimeZone(now, timezone, 'HH:mm');
    
    const start = quietHours.start;
    const end = quietHours.end;
    
    if (start <= end) {
      return currentTime >= start && currentTime < end;
    } else {
      // Overnight quiet hours
      return currentTime >= start || currentTime < end;
    }
  }
}
```

## 24.9 Notification Analytics

### Analytics & Tracking
```typescript
// Notification Analytics
export class NotificationAnalytics {
  private metrics: MetricsCollector;
  
  async trackDelivery(
    notification: Notification,
    result: DeliveryResult
  ): Promise<void> {
    await this.db.deliveryLogs.create({
      notificationId: notification.id,
      userId: notification.userId,
      channel: notification.channel,
      status: result.success ? 'delivered' : 'failed',
      error: result.error,
      provider: result.provider,
      cost: result.cost,
      deliveredAt: result.success ? new Date() : null,
      metadata: result.metadata
    });
    
    // Update metrics
    this.metrics.increment('notifications.sent', {
      channel: notification.channel,
      type: notification.type,
      status: result.success ? 'success' : 'failure'
    });
  }
  
  async trackEngagement(
    notificationId: string,
    event: EngagementEvent
  ): Promise<void> {
    await this.db.engagementLogs.create({
      notificationId,
      event: event.type,
      timestamp: new Date(),
      metadata: event.metadata
    });
    
    // Update metrics
    this.metrics.increment('notifications.engagement', {
      event: event.type
    });
  }
  
  // Analytics Dashboard Data
  async getAnalytics(
    timeRange: TimeRange
  ): Promise<NotificationAnalytics> {
    const [
      deliveryStats,
      engagementStats,
      channelStats,
      userStats
    ] = await Promise.all([
      this.getDeliveryStats(timeRange),
      this.getEngagementStats(timeRange),
      this.getChannelStats(timeRange),
      this.getUserStats(timeRange)
    ]);
    
    return {
      summary: {
        totalSent: deliveryStats.total,
        delivered: deliveryStats.delivered,
        failed: deliveryStats.failed,
        deliveryRate: (deliveryStats.delivered / deliveryStats.total) * 100,
        
        opened: engagementStats.opened,
        clicked: engagementStats.clicked,
        openRate: (engagementStats.opened / deliveryStats.delivered) * 100,
        clickRate: (engagementStats.clicked / engagementStats.opened) * 100
      },
      
      byChannel: channelStats,
      byType: await this.getTypeStats(timeRange),
      byHour: await this.getHourlyStats(timeRange),
      
      topPerformers: {
        notifications: await this.getTopNotifications(timeRange),
        templates: await this.getTopTemplates(timeRange)
      },
      
      userEngagement: userStats,
      
      costs: await this.getCostAnalysis(timeRange)
    };
  }
  
  // A/B Testing
  async createABTest(test: ABTestConfig): Promise<ABTest> {
    const abTest = await this.db.abTests.create({
      name: test.name,
      type: test.type,
      variants: test.variants,
      audience: test.audience,
      startDate: test.startDate,
      endDate: test.endDate,
      status: 'active'
    });
    
    return abTest;
  }
  
  async selectVariant(
    testId: string,
    userId: string
  ): Promise<string> {
    // Check if user already assigned
    const assignment = await this.db.abAssignments.findUnique({
      where: { testId_userId: { testId, userId } }
    });
    
    if (assignment) {
      return assignment.variant;
    }
    
    // Assign variant
    const test = await this.db.abTests.findUnique({
      where: { id: testId }
    });
    
    const variant = this.selectRandomVariant(test.variants);
    
    await this.db.abAssignments.create({
      testId,
      userId,
      variant,
      assignedAt: new Date()
    });
    
    return variant;
  }
}
```

## 24.10 Delivery Optimization

### Delivery Strategy
```typescript
// Delivery Optimization
export class DeliveryOptimizer {
  // Batching for efficiency
  async batchNotifications(
    notifications: NotificationRequest[]
  ): Promise<NotificationBatch[]> {
    // Group by channel and priority
    const grouped = this.groupByChannelAndPriority(notifications);
    
    const batches: NotificationBatch[] = [];
    
    for (const [key, group] of grouped) {
      const [channel, priority] = key.split(':');
      
      // Create optimized batches
      const optimizedBatches = this.optimizeBatchSize(group, channel);
      
      for (const batch of optimizedBatches) {
        batches.push({
          id: generateBatchId(),
          channel,
          priority,
          notifications: batch,
          scheduledAt: this.calculateOptimalTime(batch)
        });
      }
    }
    
    return batches;
  }
  
  // Smart scheduling
  private calculateOptimalTime(
    notifications: NotificationRequest[]
  ): Date {
    // Analyze user engagement patterns
    const engagementData = await this.getEngagementPatterns(
      notifications.map(n => n.userId)
    );
    
    // Find optimal time slot
    const optimalHour = this.findOptimalHour(engagementData);
    
    // Consider timezone
    const userTimezone = notifications[0].timezone || 'UTC';
    const localOptimalTime = this.convertToUserTime(optimalHour, userTimezone);
    
    // Don't send in quiet hours
    return this.adjustForQuietHours(localOptimalTime);
  }
  
  // Channel selection
  async selectBestChannel(
    userId: string,
    notification: NotificationRequest
  ): Promise<ChannelType> {
    // Get user's channel performance
    const performance = await this.getChannelPerformance(userId);
    
    // Get user preferences
    const preferences = await this.getPreferences(userId);
    
    // Score each channel
    const scores = new Map<ChannelType, number>();
    
    for (const channel of notification.channels) {
      if (!preferences.channels[channel]?.enabled) {
        continue;
      }
      
      let score = 0;
      
      // Performance score (0-50)
      score += performance[channel].deliveryRate * 25;
      score += performance[channel].engagementRate * 25;
      
      // Preference score (0-30)
      score += preferences.channels[channel].preference * 30;
      
      // Cost score (0-20)
      score += this.getCostScore(channel) * 20;
      
      scores.set(channel, score);
    }
    
    // Return highest scoring channel
    return Array.from(scores.entries())
      .sort((a, b) => b[1] - a[1])[0][0];
  }
  
  // Retry strategy
  async handleFailedDelivery(
    notification: Notification,
    error: Error
  ): Promise<void> {
    const retryStrategy = this.determineRetryStrategy(error);
    
    switch (retryStrategy) {
      case 'immediate':
        await this.retryImmediately(notification);
        break;
        
      case 'exponential':
        await this.retryWithBackoff(notification);
        break;
        
      case 'fallback':
        await this.tryFallbackChannel(notification);
        break;
        
      case 'abandon':
        await this.markAsFailed(notification);
        break;
    }
  }
}
```

## 24.11 Security & Compliance

### Security Implementation
```typescript
// Notification Security
export const notificationSecurity = {
  // Data Protection
  dataProtection: {
    encryption: {
      atRest: 'AES-256-GCM',
      inTransit: 'TLS 1.3',
      keys: 'AWS KMS rotation'
    },
    
    pii: {
      masking: true,
      retention: '90 days',
      anonymization: 'After retention period'
    },
    
    tokenSecurity: {
      storage: 'Encrypted database',
      rotation: 'On app update',
      validation: 'On each send'
    }
  },
  
  // Compliance
  compliance: {
    gdpr: {
      consent: 'Explicit opt-in required',
      rightToErasure: 'Implemented',
      dataPortability: 'Export available'
    },
    
    ccpa: {
      optOut: 'User controllable',
      disclosure: 'Privacy policy',
      nonDiscrimination: 'Enforced'
    },
    
    canSpam: {
      unsubscribe: 'One-click unsubscribe',
      identification: 'Clear sender info',
      subjectLine: 'No deceptive subjects'
    }
  },
  
  // Rate Limiting
  rateLimiting: {
    perUser: {
      push: '100 per day',
      email: '50 per day',
      sms: '10 per day'
    },
    
    perChannel: {
      push: '10000 per minute',
      email: '1000 per minute',
      sms: '100 per minute'
    }
  },
  
  // Anti-spam
  antiSpam: {
    duplicateDetection: '5 minute window',
    frequencyCapping: 'User configurable',
    contentFiltering: 'Spam word detection'
  }
};
```