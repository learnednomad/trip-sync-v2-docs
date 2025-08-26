# Section 25: Payment & Billing Architecture

## 25.1 Overview

Trip Sync's payment and billing system provides secure payment processing, subscription management, expense settlements, and financial reconciliation. Built with PCI compliance, multiple payment gateway support, and comprehensive financial tracking capabilities.

## 25.2 Technology Stack

### Core Technologies
```typescript
export const paymentStack = {
  // Payment Gateways
  gateways: {
    primary: 'Stripe',
    secondary: 'PayPal',
    regional: {
      europe: 'Stripe',
      asia: 'Razorpay',
      latam: 'MercadoPago'
    }
  },
  
  // Subscription Management
  subscriptions: {
    provider: 'Stripe Billing',
    features: [
      'Recurring billing',
      'Usage-based pricing',
      'Trials & discounts',
      'Proration',
      'Invoice generation'
    ]
  },
  
  // Peer-to-Peer Payments
  p2p: {
    providers: ['Stripe Connect', 'PayPal', 'Wise'],
    settlement: 'Automated clearing',
    currencies: '135+ supported'
  },
  
  // Infrastructure
  infrastructure: {
    database: 'PostgreSQL with encryption',
    cache: 'Redis for rate limiting',
    queue: 'BullMQ for async processing',
    audit: 'Immutable audit logs'
  },
  
  // Compliance
  compliance: {
    pci: 'PCI DSS Level 1',
    encryption: 'AES-256',
    tokenization: 'Stripe/PayPal tokens',
    regulations: ['PSD2', 'SCA', 'GDPR']
  }
};
```

## 25.3 Payment Architecture

### Payment System Design
```typescript
// Core Payment System
export class PaymentSystem {
  private stripe: StripeClient;
  private paypal: PayPalClient;
  private providers: Map<string, PaymentProvider>;
  private vault: TokenVault;
  private reconciliation: ReconciliationEngine;
  
  constructor() {
    this.initializeProviders();
    this.setupWebhooks();
    this.startReconciliation();
  }
  
  // Payment Processing
  async processPayment(
    request: PaymentRequest
  ): Promise<PaymentResult> {
    try {
      // Validate request
      await this.validatePaymentRequest(request);
      
      // Check fraud
      const fraudCheck = await this.checkFraud(request);
      if (fraudCheck.blocked) {
        throw new FraudDetectedError(fraudCheck.reason);
      }
      
      // Select payment provider
      const provider = this.selectProvider(request);
      
      // Create payment intent
      const intent = await this.createPaymentIntent(provider, request);
      
      // Process payment
      const result = await provider.processPayment(intent);
      
      // Store transaction
      await this.storeTransaction({
        ...result,
        request,
        provider: provider.name
      });
      
      // Handle post-payment
      await this.handlePostPayment(result);
      
      return result;
    } catch (error) {
      await this.handlePaymentError(request, error);
      throw error;
    }
  }
  
  // Payment Intent Creation
  private async createPaymentIntent(
    provider: PaymentProvider,
    request: PaymentRequest
  ): Promise<PaymentIntent> {
    const intent = await provider.createIntent({
      amount: request.amount,
      currency: request.currency,
      customer: request.customerId,
      description: request.description,
      metadata: {
        userId: request.userId,
        tripId: request.tripId,
        type: request.type
      },
      capture_method: request.capture || 'automatic',
      confirmation_method: 'automatic',
      setup_future_usage: request.saveCard ? 'on_session' : null,
      application_fee_amount: this.calculatePlatformFee(request.amount)
    });
    
    return {
      id: intent.id,
      clientSecret: intent.client_secret,
      amount: intent.amount,
      currency: intent.currency,
      status: intent.status
    };
  }
}

// Payment Provider Interface
interface PaymentProvider {
  name: string;
  processPayment(intent: PaymentIntent): Promise<PaymentResult>;
  refund(paymentId: string, amount?: number): Promise<RefundResult>;
  createCustomer(data: CustomerData): Promise<Customer>;
  attachPaymentMethod(customerId: string, methodId: string): Promise<void>;
  createSubscription(data: SubscriptionData): Promise<Subscription>;
  webhook(event: WebhookEvent): Promise<void>;
}

// Stripe Provider Implementation
export class StripeProvider implements PaymentProvider {
  name = 'stripe';
  private stripe: Stripe;
  
  constructor() {
    this.stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
      apiVersion: '2023-10-16',
      typescript: true
    });
  }
  
  async processPayment(intent: PaymentIntent): Promise<PaymentResult> {
    try {
      const payment = await this.stripe.paymentIntents.confirm(intent.id);
      
      return {
        success: payment.status === 'succeeded',
        paymentId: payment.id,
        amount: payment.amount,
        currency: payment.currency,
        status: payment.status,
        receiptUrl: payment.charges.data[0]?.receipt_url,
        metadata: payment.metadata
      };
    } catch (error) {
      if (error.type === 'StripeCardError') {
        throw new PaymentDeclinedError(error.message, error.code);
      }
      throw error;
    }
  }
  
  async createSubscription(data: SubscriptionData): Promise<Subscription> {
    const subscription = await this.stripe.subscriptions.create({
      customer: data.customerId,
      items: data.items.map(item => ({
        price: item.priceId,
        quantity: item.quantity
      })),
      trial_period_days: data.trialDays,
      payment_behavior: 'default_incomplete',
      payment_settings: {
        save_default_payment_method: 'on_subscription'
      },
      metadata: data.metadata,
      expand: ['latest_invoice.payment_intent']
    });
    
    return {
      id: subscription.id,
      status: subscription.status,
      currentPeriodEnd: new Date(subscription.current_period_end * 1000),
      trialEnd: subscription.trial_end 
        ? new Date(subscription.trial_end * 1000) 
        : null,
      clientSecret: subscription.latest_invoice?.payment_intent?.client_secret
    };
  }
  
  // Strong Customer Authentication (SCA)
  async handleSCA(paymentMethodId: string): Promise<SCAResult> {
    const intent = await this.stripe.setupIntents.create({
      payment_method: paymentMethodId,
      confirm: true,
      usage: 'off_session',
      mandate_data: {
        customer_acceptance: {
          type: 'online',
          online: {
            ip_address: request.ip,
            user_agent: request.userAgent
          }
        }
      }
    });
    
    return {
      requiresAction: intent.status === 'requires_action',
      clientSecret: intent.client_secret,
      status: intent.status
    };
  }
}
```

## 25.4 Subscription Management

### Subscription System
```typescript
// Subscription Management
export class SubscriptionManager {
  private providers: Map<string, SubscriptionProvider>;
  private db: Database;
  
  // Subscription Plans
  private plans = {
    free: {
      id: 'free',
      name: 'Free',
      price: 0,
      interval: null,
      features: {
        trips: 3,
        participants: 5,
        storage: '1GB',
        support: 'community'
      }
    },
    basic: {
      id: 'basic',
      name: 'Basic',
      price: 999, // $9.99
      interval: 'month',
      stripePriceId: 'price_basic_monthly',
      features: {
        trips: 10,
        participants: 20,
        storage: '10GB',
        support: 'email'
      }
    },
    pro: {
      id: 'pro',
      name: 'Pro',
      price: 2499, // $24.99
      interval: 'month',
      stripePriceId: 'price_pro_monthly',
      features: {
        trips: 'unlimited',
        participants: 'unlimited',
        storage: '100GB',
        support: 'priority',
        analytics: true,
        apiAccess: true
      }
    },
    enterprise: {
      id: 'enterprise',
      name: 'Enterprise',
      price: 'custom',
      interval: 'custom',
      features: {
        trips: 'unlimited',
        participants: 'unlimited',
        storage: 'unlimited',
        support: 'dedicated',
        analytics: true,
        apiAccess: true,
        sso: true,
        customization: true
      }
    }
  };
  
  // Create subscription
  async createSubscription(
    userId: string,
    planId: string,
    paymentMethodId?: string
  ): Promise<SubscriptionResult> {
    const user = await this.getUser(userId);
    const plan = this.plans[planId];
    
    if (!plan) {
      throw new Error('Invalid plan');
    }
    
    // Free plan - no payment needed
    if (plan.price === 0) {
      return this.activateFreePlan(user);
    }
    
    // Ensure customer exists
    let customerId = user.stripeCustomerId;
    if (!customerId) {
      customerId = await this.createCustomer(user);
    }
    
    // Attach payment method
    if (paymentMethodId) {
      await this.attachPaymentMethod(customerId, paymentMethodId);
    }
    
    // Create Stripe subscription
    const subscription = await this.stripe.subscriptions.create({
      customer: customerId,
      items: [{ price: plan.stripePriceId }],
      trial_period_days: 14,
      metadata: {
        userId,
        planId
      }
    });
    
    // Store subscription
    await this.db.subscriptions.create({
      userId,
      planId,
      stripeSubscriptionId: subscription.id,
      status: subscription.status,
      currentPeriodStart: new Date(subscription.current_period_start * 1000),
      currentPeriodEnd: new Date(subscription.current_period_end * 1000),
      trialEnd: subscription.trial_end 
        ? new Date(subscription.trial_end * 1000)
        : null
    });
    
    // Update user
    await this.updateUserSubscription(userId, planId);
    
    return {
      subscriptionId: subscription.id,
      status: subscription.status,
      plan,
      trialEnd: subscription.trial_end
    };
  }
  
  // Update subscription
  async updateSubscription(
    userId: string,
    newPlanId: string
  ): Promise<SubscriptionResult> {
    const subscription = await this.getUserSubscription(userId);
    const newPlan = this.plans[newPlanId];
    
    if (!subscription || !newPlan) {
      throw new Error('Invalid subscription or plan');
    }
    
    // Handle downgrade/upgrade
    const isDowngrade = this.isDowngrade(subscription.planId, newPlanId);
    
    const updated = await this.stripe.subscriptions.update(
      subscription.stripeSubscriptionId,
      {
        items: [{
          id: subscription.items.data[0].id,
          price: newPlan.stripePriceId
        }],
        proration_behavior: isDowngrade ? 'none' : 'create_prorations',
        billing_cycle_anchor: isDowngrade ? 'unchanged' : 'now'
      }
    );
    
    // Update database
    await this.db.subscriptions.update({
      where: { userId },
      data: {
        planId: newPlanId,
        status: updated.status,
        updatedAt: new Date()
      }
    });
    
    // Handle feature changes
    if (isDowngrade) {
      await this.handleDowngrade(userId, subscription.planId, newPlanId);
    }
    
    return {
      subscriptionId: updated.id,
      status: updated.status,
      plan: newPlan
    };
  }
  
  // Cancel subscription
  async cancelSubscription(
    userId: string,
    immediately = false
  ): Promise<void> {
    const subscription = await this.getUserSubscription(userId);
    
    if (!subscription) {
      throw new Error('No active subscription');
    }
    
    if (immediately) {
      // Cancel immediately
      await this.stripe.subscriptions.del(subscription.stripeSubscriptionId);
      
      await this.db.subscriptions.update({
        where: { userId },
        data: {
          status: 'cancelled',
          cancelledAt: new Date()
        }
      });
      
      // Downgrade to free plan
      await this.activateFreePlan(userId);
    } else {
      // Cancel at period end
      await this.stripe.subscriptions.update(
        subscription.stripeSubscriptionId,
        { cancel_at_period_end: true }
      );
      
      await this.db.subscriptions.update({
        where: { userId },
        data: {
          status: 'cancelling',
          cancelAt: subscription.currentPeriodEnd
        }
      });
    }
  }
  
  // Usage-based billing
  async recordUsage(
    userId: string,
    metric: UsageMetric,
    quantity: number
  ): Promise<void> {
    const subscription = await this.getUserSubscription(userId);
    
    if (!subscription || !subscription.hasUsageBasedPricing) {
      return;
    }
    
    // Record usage in Stripe
    await this.stripe.subscriptionItems.createUsageRecord(
      subscription.usageItemId,
      {
        quantity,
        timestamp: Math.floor(Date.now() / 1000),
        action: 'increment'
      }
    );
    
    // Store locally for analytics
    await this.db.usage.create({
      userId,
      subscriptionId: subscription.id,
      metric,
      quantity,
      timestamp: new Date()
    });
  }
}
```

## 25.5 Expense Settlement System

### Peer-to-Peer Settlements
```typescript
// Expense Settlement Engine
export class SettlementEngine {
  private paymentProviders: Map<string, PaymentProvider>;
  private exchangeRates: ExchangeRateService;
  
  // Calculate settlements
  async calculateSettlements(tripId: string): Promise<Settlement[]> {
    const expenses = await this.getExpenses(tripId);
    const participants = await this.getParticipants(tripId);
    
    // Build balance matrix
    const balances = this.buildBalanceMatrix(expenses, participants);
    
    // Optimize settlements (minimize transactions)
    const settlements = this.optimizeSettlements(balances);
    
    // Add payment details
    return Promise.all(
      settlements.map(async s => ({
        ...s,
        paymentMethods: await this.getPaymentMethods(s.from, s.to),
        exchangeRate: await this.getExchangeRate(s.fromCurrency, s.toCurrency),
        fee: this.calculateFee(s)
      }))
    );
  }
  
  private buildBalanceMatrix(
    expenses: Expense[],
    participants: Participant[]
  ): BalanceMatrix {
    const matrix = new Map<string, Map<string, number>>();
    
    // Initialize matrix
    for (const p1 of participants) {
      matrix.set(p1.id, new Map());
      for (const p2 of participants) {
        matrix.get(p1.id)!.set(p2.id, 0);
      }
    }
    
    // Process expenses
    for (const expense of expenses) {
      const payer = expense.paidBy;
      const splits = expense.splits;
      
      for (const split of splits) {
        if (split.userId !== payer) {
          const current = matrix.get(split.userId)!.get(payer) || 0;
          matrix.get(split.userId)!.set(payer, current + split.amount);
        }
      }
    }
    
    return matrix;
  }
  
  private optimizeSettlements(matrix: BalanceMatrix): Settlement[] {
    const settlements: Settlement[] = [];
    const netBalances = new Map<string, number>();
    
    // Calculate net balances
    for (const [from, toMap] of matrix) {
      let net = 0;
      for (const [to, amount] of toMap) {
        net -= amount;
        const reverseAmount = matrix.get(to)?.get(from) || 0;
        net += reverseAmount;
      }
      netBalances.set(from, net);
    }
    
    // Greedy algorithm to minimize transactions
    while (true) {
      // Find max creditor and debtor
      let maxCreditor = { id: '', amount: 0 };
      let maxDebtor = { id: '', amount: 0 };
      
      for (const [id, balance] of netBalances) {
        if (balance > maxCreditor.amount) {
          maxCreditor = { id, amount: balance };
        }
        if (balance < maxDebtor.amount) {
          maxDebtor = { id, amount: balance };
        }
      }
      
      if (maxCreditor.amount === 0 && maxDebtor.amount === 0) {
        break;
      }
      
      // Create settlement
      const amount = Math.min(maxCreditor.amount, -maxDebtor.amount);
      settlements.push({
        from: maxDebtor.id,
        to: maxCreditor.id,
        amount,
        currency: 'USD' // TODO: Handle multi-currency
      });
      
      // Update balances
      netBalances.set(maxCreditor.id, maxCreditor.amount - amount);
      netBalances.set(maxDebtor.id, maxDebtor.amount + amount);
    }
    
    return settlements;
  }
  
  // Process settlement payment
  async processSettlement(
    settlementId: string,
    paymentMethodId: string
  ): Promise<SettlementResult> {
    const settlement = await this.getSettlement(settlementId);
    
    // Validate settlement
    if (settlement.status !== 'pending') {
      throw new Error('Settlement already processed');
    }
    
    try {
      // Process payment
      const payment = await this.processPayment({
        amount: settlement.amount,
        currency: settlement.currency,
        from: settlement.from,
        to: settlement.to,
        paymentMethodId,
        description: `Trip settlement: ${settlement.tripName}`,
        metadata: {
          settlementId,
          tripId: settlement.tripId
        }
      });
      
      // Update settlement
      await this.db.settlements.update({
        where: { id: settlementId },
        data: {
          status: 'completed',
          paymentId: payment.id,
          completedAt: new Date()
        }
      });
      
      // Notify participants
      await this.notifySettlementComplete(settlement);
      
      return {
        success: true,
        settlementId,
        paymentId: payment.id
      };
    } catch (error) {
      await this.handleSettlementError(settlement, error);
      throw error;
    }
  }
  
  // Multi-currency support
  async convertCurrency(
    amount: number,
    from: string,
    to: string
  ): Promise<ConversionResult> {
    const rate = await this.exchangeRates.getRate(from, to);
    
    return {
      originalAmount: amount,
      originalCurrency: from,
      convertedAmount: amount * rate.rate,
      convertedCurrency: to,
      exchangeRate: rate.rate,
      fee: amount * 0.02, // 2% conversion fee
      timestamp: new Date()
    };
  }
}

// Wise Integration for International Transfers
export class WiseProvider implements PaymentProvider {
  private wise: WiseClient;
  
  async createTransfer(data: TransferData): Promise<Transfer> {
    // Create recipient
    const recipient = await this.wise.recipients.create({
      accountHolderName: data.recipientName,
      currency: data.currency,
      type: data.type,
      details: data.accountDetails
    });
    
    // Get quote
    const quote = await this.wise.quotes.create({
      source: data.sourceCurrency,
      target: data.targetCurrency,
      sourceAmount: data.amount,
      targetAmount: null
    });
    
    // Create transfer
    const transfer = await this.wise.transfers.create({
      targetAccount: recipient.id,
      quote: quote.id,
      reference: data.reference,
      transferPurpose: 'verification.transfers.purpose.pay.bills'
    });
    
    // Fund transfer
    await this.wise.transfers.fund(transfer.id, {
      type: 'BALANCE'
    });
    
    return {
      id: transfer.id,
      status: transfer.status,
      sourceAmount: quote.sourceAmount,
      targetAmount: quote.targetAmount,
      exchangeRate: quote.rate,
      fee: quote.fee,
      deliveryEstimate: quote.deliveryEstimate
    };
  }
}
```

## 25.6 Invoice & Receipt System

### Invoice Generation
```typescript
// Invoice System
export class InvoiceSystem {
  private pdf: PDFGenerator;
  private storage: StorageService;
  
  async generateInvoice(data: InvoiceData): Promise<Invoice> {
    // Create invoice record
    const invoice = await this.db.invoices.create({
      number: this.generateInvoiceNumber(),
      userId: data.userId,
      amount: data.amount,
      currency: data.currency,
      status: 'draft',
      items: data.items,
      dueDate: data.dueDate,
      metadata: data.metadata
    });
    
    // Generate PDF
    const pdfBuffer = await this.generatePDF(invoice);
    
    // Store PDF
    const url = await this.storage.upload({
      buffer: pdfBuffer,
      key: `invoices/${invoice.id}.pdf`,
      contentType: 'application/pdf'
    });
    
    // Update invoice with URL
    await this.db.invoices.update({
      where: { id: invoice.id },
      data: { pdfUrl: url }
    });
    
    return {
      ...invoice,
      pdfUrl: url
    };
  }
  
  private async generatePDF(invoice: Invoice): Promise<Buffer> {
    const html = await this.renderInvoiceTemplate(invoice);
    
    return this.pdf.generate({
      html,
      format: 'A4',
      margin: { top: 20, right: 20, bottom: 20, left: 20 }
    });
  }
  
  private async renderInvoiceTemplate(invoice: Invoice): Promise<string> {
    return `
      <!DOCTYPE html>
      <html>
        <head>
          <style>
            body { font-family: 'Helvetica', sans-serif; }
            .header { display: flex; justify-content: space-between; }
            .invoice-details { margin: 20px 0; }
            .items-table { width: 100%; border-collapse: collapse; }
            .items-table th, .items-table td { 
              padding: 10px; 
              border-bottom: 1px solid #ddd; 
            }
            .total { text-align: right; margin-top: 20px; }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <h1>INVOICE</h1>
              <p>Invoice #: ${invoice.number}</p>
              <p>Date: ${invoice.createdAt.toLocaleDateString()}</p>
              <p>Due Date: ${invoice.dueDate.toLocaleDateString()}</p>
            </div>
            <div>
              <img src="https://tripsync.app/logo.png" width="150" />
              <p>Trip Sync Inc.</p>
              <p>123 Travel Street</p>
              <p>San Francisco, CA 94105</p>
            </div>
          </div>
          
          <div class="invoice-details">
            <h3>Bill To:</h3>
            <p>${invoice.customer.name}</p>
            <p>${invoice.customer.email}</p>
            <p>${invoice.customer.address}</p>
          </div>
          
          <table class="items-table">
            <thead>
              <tr>
                <th>Description</th>
                <th>Quantity</th>
                <th>Rate</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              ${invoice.items.map(item => `
                <tr>
                  <td>${item.description}</td>
                  <td>${item.quantity}</td>
                  <td>${this.formatCurrency(item.rate, invoice.currency)}</td>
                  <td>${this.formatCurrency(item.amount, invoice.currency)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
          
          <div class="total">
            <p>Subtotal: ${this.formatCurrency(invoice.subtotal, invoice.currency)}</p>
            <p>Tax: ${this.formatCurrency(invoice.tax, invoice.currency)}</p>
            <h3>Total: ${this.formatCurrency(invoice.total, invoice.currency)}</h3>
          </div>
        </body>
      </html>
    `;
  }
  
  // Receipt generation
  async generateReceipt(paymentId: string): Promise<Receipt> {
    const payment = await this.getPayment(paymentId);
    
    const receipt = await this.db.receipts.create({
      paymentId,
      amount: payment.amount,
      currency: payment.currency,
      description: payment.description,
      date: payment.createdAt
    });
    
    // Generate PDF
    const pdfBuffer = await this.generateReceiptPDF(receipt);
    
    // Store and return
    const url = await this.storage.upload({
      buffer: pdfBuffer,
      key: `receipts/${receipt.id}.pdf`
    });
    
    return {
      ...receipt,
      pdfUrl: url
    };
  }
}
```

## 25.7 Financial Reconciliation

### Reconciliation System
```typescript
// Financial Reconciliation
export class ReconciliationEngine {
  private providers: Map<string, PaymentProvider>;
  private db: Database;
  
  // Daily reconciliation
  async performDailyReconciliation(date: Date): Promise<ReconciliationReport> {
    const report: ReconciliationReport = {
      date,
      transactions: {
        internal: [],
        external: [],
        matched: [],
        unmatched: []
      },
      discrepancies: [],
      summary: {
        totalInternal: 0,
        totalExternal: 0,
        difference: 0
      }
    };
    
    // Get internal transactions
    const internalTxns = await this.getInternalTransactions(date);
    report.transactions.internal = internalTxns;
    
    // Get external transactions from providers
    for (const [name, provider] of this.providers) {
      const externalTxns = await provider.getTransactions(date);
      report.transactions.external.push(...externalTxns);
    }
    
    // Match transactions
    const matched = await this.matchTransactions(
      report.transactions.internal,
      report.transactions.external
    );
    
    report.transactions.matched = matched.matched;
    report.transactions.unmatched = [
      ...matched.unmatchedInternal,
      ...matched.unmatchedExternal
    ];
    
    // Identify discrepancies
    report.discrepancies = await this.identifyDiscrepancies(matched);
    
    // Calculate summary
    report.summary = this.calculateSummary(report);
    
    // Store report
    await this.storeReport(report);
    
    // Alert on discrepancies
    if (report.discrepancies.length > 0) {
      await this.alertDiscrepancies(report.discrepancies);
    }
    
    return report;
  }
  
  private async matchTransactions(
    internal: Transaction[],
    external: Transaction[]
  ): Promise<MatchResult> {
    const matched: MatchedTransaction[] = [];
    const unmatchedInternal: Transaction[] = [...internal];
    const unmatchedExternal: Transaction[] = [...external];
    
    for (let i = 0; i < internal.length; i++) {
      const internalTxn = internal[i];
      
      for (let j = 0; j < external.length; j++) {
        const externalTxn = external[j];
        
        if (this.isMatch(internalTxn, externalTxn)) {
          matched.push({
            internal: internalTxn,
            external: externalTxn,
            confidence: this.calculateMatchConfidence(internalTxn, externalTxn)
          });
          
          unmatchedInternal.splice(
            unmatchedInternal.indexOf(internalTxn), 1
          );
          unmatchedExternal.splice(
            unmatchedExternal.indexOf(externalTxn), 1
          );
          
          break;
        }
      }
    }
    
    return {
      matched,
      unmatchedInternal,
      unmatchedExternal
    };
  }
  
  private isMatch(
    internal: Transaction,
    external: Transaction
  ): boolean {
    // Check payment ID match
    if (internal.externalId === external.id) {
      return true;
    }
    
    // Fuzzy matching
    const amountMatch = Math.abs(internal.amount - external.amount) < 0.01;
    const timeMatch = Math.abs(
      internal.timestamp.getTime() - external.timestamp.getTime()
    ) < 60000; // Within 1 minute
    
    return amountMatch && timeMatch;
  }
  
  // Settlement reconciliation
  async reconcileSettlements(tripId: string): Promise<SettlementReconciliation> {
    const expenses = await this.getExpenses(tripId);
    const settlements = await this.getSettlements(tripId);
    const payments = await this.getPayments(tripId);
    
    // Calculate expected settlements
    const expected = await this.calculateExpectedSettlements(expenses);
    
    // Compare with actual
    const discrepancies: SettlementDiscrepancy[] = [];
    
    for (const expectedSettlement of expected) {
      const actual = settlements.find(s => 
        s.from === expectedSettlement.from &&
        s.to === expectedSettlement.to
      );
      
      if (!actual) {
        discrepancies.push({
          type: 'missing',
          expected: expectedSettlement,
          actual: null
        });
      } else if (Math.abs(actual.amount - expectedSettlement.amount) > 0.01) {
        discrepancies.push({
          type: 'amount_mismatch',
          expected: expectedSettlement,
          actual
        });
      }
    }
    
    return {
      tripId,
      totalExpenses: expenses.reduce((sum, e) => sum + e.amount, 0),
      totalSettlements: settlements.reduce((sum, s) => sum + s.amount, 0),
      totalPayments: payments.reduce((sum, p) => sum + p.amount, 0),
      balanced: discrepancies.length === 0,
      discrepancies
    };
  }
}
```

## 25.8 Fraud Detection

### Fraud Prevention System
```typescript
// Fraud Detection Engine
export class FraudDetectionEngine {
  private ml: MachineLearningService;
  private rules: FraudRule[];
  private blacklist: BlacklistService;
  
  async checkTransaction(
    transaction: TransactionData
  ): Promise<FraudCheckResult> {
    const checks: FraudCheck[] = [];
    
    // Rule-based checks
    for (const rule of this.rules) {
      const result = await rule.check(transaction);
      checks.push(result);
    }
    
    // ML-based scoring
    const mlScore = await this.ml.scoreTransaction(transaction);
    checks.push({
      type: 'ml_score',
      score: mlScore,
      passed: mlScore < 0.7
    });
    
    // Blacklist check
    const blacklisted = await this.checkBlacklists(transaction);
    if (blacklisted) {
      checks.push({
        type: 'blacklist',
        score: 1.0,
        passed: false,
        reason: blacklisted.reason
      });
    }
    
    // Velocity checks
    const velocity = await this.checkVelocity(transaction);
    checks.push(velocity);
    
    // Calculate overall risk
    const overallScore = this.calculateRiskScore(checks);
    
    return {
      score: overallScore,
      checks,
      action: this.determineAction(overallScore),
      requiresReview: overallScore > 0.5 && overallScore < 0.8
    };
  }
  
  private fraudRules: FraudRule[] = [
    {
      name: 'high_amount',
      check: (txn) => txn.amount > 10000,
      score: 0.3
    },
    {
      name: 'new_user',
      check: async (txn) => {
        const user = await this.getUser(txn.userId);
        return Date.now() - user.createdAt.getTime() < 86400000; // 24 hours
      },
      score: 0.2
    },
    {
      name: 'unusual_location',
      check: async (txn) => {
        const usual = await this.getUsualLocation(txn.userId);
        return this.distance(usual, txn.location) > 1000; // km
      },
      score: 0.4
    },
    {
      name: 'rapid_transactions',
      check: async (txn) => {
        const recent = await this.getRecentTransactions(txn.userId, 3600000); // 1 hour
        return recent.length > 5;
      },
      score: 0.3
    },
    {
      name: 'mismatched_device',
      check: async (txn) => {
        const knownDevices = await this.getKnownDevices(txn.userId);
        return !knownDevices.includes(txn.deviceId);
      },
      score: 0.2
    }
  ];
  
  private async checkVelocity(
    transaction: TransactionData
  ): Promise<FraudCheck> {
    const limits = {
      hourly: { count: 10, amount: 5000 },
      daily: { count: 50, amount: 20000 },
      weekly: { count: 200, amount: 50000 }
    };
    
    const velocity = await this.calculateVelocity(transaction.userId);
    
    let score = 0;
    let reasons = [];
    
    if (velocity.hourly.count > limits.hourly.count) {
      score += 0.3;
      reasons.push('Exceeded hourly transaction count');
    }
    
    if (velocity.daily.amount > limits.daily.amount) {
      score += 0.4;
      reasons.push('Exceeded daily amount limit');
    }
    
    return {
      type: 'velocity',
      score,
      passed: score < 0.5,
      reasons
    };
  }
  
  // 3D Secure integration
  async require3DSecure(
    transaction: TransactionData
  ): Promise<boolean> {
    // Always require for high-risk transactions
    if (transaction.riskScore > 0.7) {
      return true;
    }
    
    // Require for high amounts
    if (transaction.amount > 1000) {
      return true;
    }
    
    // Require for new cards
    if (await this.isNewCard(transaction.paymentMethodId)) {
      return true;
    }
    
    return false;
  }
}
```

## 25.9 Tax & Compliance

### Tax Calculation System
```typescript
// Tax Management
export class TaxManager {
  private taxJar: TaxJarClient;
  
  async calculateTax(transaction: TaxableTransaction): Promise<TaxCalculation> {
    // Determine tax jurisdiction
    const jurisdiction = await this.determineJurisdiction(transaction);
    
    // Calculate tax based on type
    let tax: TaxCalculation;
    
    switch (transaction.type) {
      case 'subscription':
        tax = await this.calculateSubscriptionTax(transaction, jurisdiction);
        break;
      case 'service_fee':
        tax = await this.calculateServiceTax(transaction, jurisdiction);
        break;
      case 'marketplace':
        tax = await this.calculateMarketplaceTax(transaction, jurisdiction);
        break;
      default:
        tax = { amount: 0, rate: 0, details: [] };
    }
    
    // Store tax record
    await this.storeTaxRecord(transaction, tax);
    
    return tax;
  }
  
  private async calculateSubscriptionTax(
    transaction: TaxableTransaction,
    jurisdiction: Jurisdiction
  ): Promise<TaxCalculation> {
    // Use TaxJar API
    const taxData = await this.taxJar.taxForOrder({
      to_country: jurisdiction.country,
      to_zip: jurisdiction.zipCode,
      to_state: jurisdiction.state,
      amount: transaction.amount,
      shipping: 0,
      line_items: [{
        id: transaction.id,
        quantity: 1,
        unit_price: transaction.amount,
        product_tax_code: '81162000' // SaaS tax code
      }]
    });
    
    return {
      amount: taxData.tax.amount_to_collect,
      rate: taxData.tax.rate,
      details: taxData.tax.breakdown
    };
  }
  
  // VAT handling for EU
  async handleVAT(transaction: EUTransaction): Promise<VATResult> {
    // Validate VAT number
    if (transaction.vatNumber) {
      const valid = await this.validateVATNumber(transaction.vatNumber);
      if (valid) {
        // Reverse charge mechanism
        return {
          rate: 0,
          amount: 0,
          reverseCharge: true
        };
      }
    }
    
    // Apply standard VAT rate
    const rate = this.getVATRate(transaction.country);
    
    return {
      rate,
      amount: transaction.amount * rate,
      reverseCharge: false
    };
  }
  
  // Tax reporting
  async generateTaxReport(
    startDate: Date,
    endDate: Date
  ): Promise<TaxReport> {
    const transactions = await this.getTaxableTransactions(startDate, endDate);
    
    const byJurisdiction = new Map<string, JurisdictionTax>();
    
    for (const txn of transactions) {
      const key = `${txn.jurisdiction.country}-${txn.jurisdiction.state}`;
      
      if (!byJurisdiction.has(key)) {
        byJurisdiction.set(key, {
          jurisdiction: txn.jurisdiction,
          transactions: [],
          totalSales: 0,
          totalTax: 0
        });
      }
      
      const jurisdictionTax = byJurisdiction.get(key)!;
      jurisdictionTax.transactions.push(txn);
      jurisdictionTax.totalSales += txn.amount;
      jurisdictionTax.totalTax += txn.tax;
    }
    
    return {
      period: { start: startDate, end: endDate },
      jurisdictions: Array.from(byJurisdiction.values()),
      totalSales: transactions.reduce((sum, t) => sum + t.amount, 0),
      totalTax: transactions.reduce((sum, t) => sum + t.tax, 0),
      filings: await this.getRequiredFilings(byJurisdiction)
    };
  }
}
```

## 25.10 Payment Security

### Security Implementation
```typescript
// Payment Security
export const paymentSecurity = {
  // PCI Compliance
  pciCompliance: {
    level: 'PCI DSS Level 1',
    scope: 'Card data never touches our servers',
    tokenization: 'All card data tokenized by Stripe/PayPal',
    audit: 'Annual third-party audit',
    scanning: 'Quarterly network scans'
  },
  
  // Encryption
  encryption: {
    atRest: {
      algorithm: 'AES-256-GCM',
      keyManagement: 'AWS KMS with rotation',
      fields: ['account_number', 'routing_number', 'ssn']
    },
    inTransit: {
      protocol: 'TLS 1.3',
      pinning: 'Certificate pinning for mobile apps'
    }
  },
  
  // Authentication
  authentication: {
    '3dSecure': {
      version: '2.2',
      required: 'Risk-based and high amounts',
      fallback: '3DS 1.0 for unsupported cards'
    },
    biometric: {
      mobile: 'Touch ID / Face ID',
      web: 'WebAuthn'
    }
  },
  
  // Monitoring
  monitoring: {
    realtime: 'All transactions monitored',
    alerts: {
      highRisk: 'Immediate',
      unusual: 'Within 5 minutes',
      patterns: 'Daily analysis'
    },
    reporting: 'Daily reconciliation and fraud reports'
  },
  
  // Compliance
  compliance: {
    regulations: ['PCI DSS', 'PSD2', 'SCA', 'GDPR', 'CCPA'],
    certifications: ['SOC 2 Type II', 'ISO 27001'],
    audits: 'Quarterly internal, Annual external'
  }
};

// Secure payment method storage
export class PaymentMethodVault {
  async storePaymentMethod(
    userId: string,
    paymentMethod: PaymentMethodData
  ): Promise<StoredPaymentMethod> {
    // Never store actual card data
    if (paymentMethod.type === 'card') {
      throw new Error('Direct card storage not allowed');
    }
    
    // Store tokenized reference only
    const stored = await this.db.paymentMethods.create({
      userId,
      type: paymentMethod.type,
      tokenId: paymentMethod.tokenId, // Stripe/PayPal token
      last4: paymentMethod.last4,
      brand: paymentMethod.brand,
      expiryMonth: paymentMethod.expiryMonth,
      expiryYear: paymentMethod.expiryYear,
      isDefault: paymentMethod.isDefault,
      metadata: this.encrypt(paymentMethod.metadata)
    });
    
    return stored;
  }
  
  private encrypt(data: any): string {
    const key = this.getEncryptionKey();
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    
    let encrypted = cipher.update(JSON.stringify(data), 'utf8', 'hex');
    encrypted += cipher.final('hex');
    
    const authTag = cipher.getAuthTag();
    
    return JSON.stringify({
      encrypted,
      iv: iv.toString('hex'),
      authTag: authTag.toString('hex')
    });
  }
}
```

## 25.11 Testing & Sandbox

### Payment Testing
```typescript
// Test Environment
export class PaymentTestEnvironment {
  private testCards = {
    success: '4242424242424242',
    decline: '4000000000000002',
    requires3DS: '4000002500003155',
    insufficientFunds: '4000000000009995',
    expired: '4000000000000069',
    processingError: '4000000000000119'
  };
  
  async runPaymentTests(): Promise<TestResults> {
    const results: TestResult[] = [];
    
    // Test successful payment
    results.push(await this.testSuccessfulPayment());
    
    // Test declined payment
    results.push(await this.testDeclinedPayment());
    
    // Test 3D Secure flow
    results.push(await this.test3DSecure());
    
    // Test refund
    results.push(await this.testRefund());
    
    // Test subscription creation
    results.push(await this.testSubscriptionCreation());
    
    // Test webhook handling
    results.push(await this.testWebhooks());
    
    return {
      passed: results.filter(r => r.passed).length,
      failed: results.filter(r => !r.passed).length,
      results
    };
  }
  
  private async testSuccessfulPayment(): Promise<TestResult> {
    try {
      const payment = await this.processTestPayment({
        amount: 1000,
        currency: 'USD',
        card: this.testCards.success
      });
      
      return {
        name: 'Successful Payment',
        passed: payment.status === 'succeeded',
        details: payment
      };
    } catch (error) {
      return {
        name: 'Successful Payment',
        passed: false,
        error: error.message
      };
    }
  }
  
  // Webhook testing
  async simulateWebhook(event: string, data: any): Promise<void> {
    const webhook = {
      id: `evt_test_${Date.now()}`,
      type: event,
      data,
      created: Math.floor(Date.now() / 1000)
    };
    
    // Sign webhook for validation
    const signature = this.signWebhook(webhook);
    
    // Send to webhook endpoint
    await fetch(`${process.env.API_URL}/webhooks/stripe`, {
      method: 'POST',
      headers: {
        'Stripe-Signature': signature,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(webhook)
    });
  }
}
```