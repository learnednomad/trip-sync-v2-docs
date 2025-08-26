# Section 8: Infrastructure & Deployment

## 8.1 Infrastructure Architecture

### Hybrid Infrastructure Strategy
```yaml
primary_infrastructure: Coolify (Self-Hosted)
  deployment: VPS (Hetzner/DigitalOcean)
  services:
    - API servers
    - Background workers
    - Redis cache
    - MinIO storage
  cost: $7-21/month

managed_services: Supabase
  plan: Pro ($25/month)
  services:
    - PostgreSQL database
    - Auth service
    - Realtime subscriptions
    - Vector embeddings
    - Edge Functions
    
edge_network: Cloudflare
  purpose: CDN and DDoS protection
  plan: Free tier
```

### Coolify + Supabase Infrastructure
```typescript
// Infrastructure Configuration
import { CoolifyConfig } from '@coolify/types';
import { SupabaseClient } from '@supabase/supabase-js';

// Coolify VPS Configuration
export const coolifyConfig: CoolifyConfig = {
  server: {
    provider: 'hetzner', // or 'digitalocean'
    size: 'cpx21', // 3 vCPU, 4GB RAM
    region: 'fsn1',
    cost: '$7.05/month'
  },
  
  services: {
    traefik: {
      enabled: true,
      ssl: 'letsencrypt',
      dashboard: true
    },
    
    monitoring: {
      prometheus: true,
      grafana: true,
      loki: true
    }
  }
};

// Supabase Configuration
export const supabaseConfig = {
  project: {
    name: 'trip-sync-v2',
    region: 'us-east-1',
    plan: 'pro' // $25/month
  },
  
  features: {
    database: {
      version: 'PostgreSQL 15.1',
      extensions: ['pgvector', 'uuid-ossp', 'pg_trgm']
    },
    auth: {
      providers: ['email', 'google', 'apple'],
      mfa: true
    },
    storage: {
      buckets: ['avatars', 'documents', 'trip-media']
    },
    realtime: {
      enabled: true,
      channels: ['trips', 'expenses', 'sync']
    }
  }
};

// Coolify Docker Compose Configuration
export const coolifyStack = `
version: '3.8'

services:
  # API Server
  api:
    image: \${DOCKER_REGISTRY}/trip-sync-api:latest
    restart: unless-stopped
    environment:
      NODE_ENV: production
      DATABASE_URL: \${SUPABASE_DATABASE_URL}
      SUPABASE_URL: \${SUPABASE_URL}
      SUPABASE_ANON_KEY: \${SUPABASE_ANON_KEY}
      SUPABASE_SERVICE_KEY: \${SUPABASE_SERVICE_KEY}
      REDIS_URL: redis://redis:6379
      MINIO_ENDPOINT: minio:9000
    depends_on:
      - redis
      - minio
    labels:
      - coolify.managed=true
      - traefik.enable=true
      - traefik.http.routers.api.rule=Host(\`api.\${DOMAIN}\`)
      - traefik.http.services.api.loadbalancer.server.port=3000
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3000/health"]
      interval: 30s
      timeout: 10s
      retries: 3

  # Redis Cache
  redis:
    image: redis:7-alpine
    restart: unless-stopped
    command: redis-server --appendonly yes --maxmemory 256mb --maxmemory-policy allkeys-lru
    volumes:
      - redis_data:/data
    labels:
      - coolify.managed=true

  # MinIO Object Storage
  minio:
    image: minio/minio:latest
    restart: unless-stopped
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER: \${MINIO_USER}
      MINIO_ROOT_PASSWORD: \${MINIO_PASSWORD}
    volumes:
      - minio_data:/data
    labels:
      - coolify.managed=true
      - traefik.enable=true
      - traefik.http.routers.minio.rule=Host(\`storage.\${DOMAIN}\`)

  # Background Worker
  worker:
    image: \${DOCKER_REGISTRY}/trip-sync-worker:latest
    restart: unless-stopped
    environment:
      NODE_ENV: production
      DATABASE_URL: \${SUPABASE_DATABASE_URL}
      REDIS_URL: redis://redis:6379
    depends_on:
      - redis
    labels:
      - coolify.managed=true

volumes:
  redis_data:
  minio_data:
`;

export class TripSyncInfrastructureStack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);
    
    // VPC Configuration
    const vpc = new ec2.Vpc(this, 'TripSyncVPC', {
      maxAzs: 3,
      natGateways: 2,
      subnetConfiguration: [
        {
          name: 'Public',
          subnetType: ec2.SubnetType.PUBLIC,
          cidrMask: 24
        },
        {
          name: 'Application',
          subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS,
          cidrMask: 24
        },
        {
          name: 'Database',
          subnetType: ec2.SubnetType.PRIVATE_ISOLATED,
          cidrMask: 24
        }
      ]
    });
    
    // ECS Cluster
    const cluster = new ecs.Cluster(this, 'TripSyncCluster', {
      vpc,
      containerInsights: true
    });
    
    // RDS Aurora Serverless v2
    const database = new rds.ServerlessCluster(this, 'TripSyncDB', {
      engine: rds.DatabaseClusterEngine.auroraPostgres({
        version: rds.AuroraPostgresEngineVersion.VER_15_2
      }),
      vpc,
      scaling: {
        autoPause: cdk.Duration.minutes(10),
        minCapacity: rds.AuroraCapacityUnit.ACU_2,
        maxCapacity: rds.AuroraCapacityUnit.ACU_16
      },
      backupRetention: cdk.Duration.days(30),
      deletionProtection: true
    });
    
    // Redis Cluster
    const cacheCluster = new elasticache.CfnCacheCluster(this, 'TripSyncCache', {
      cacheNodeType: 'cache.r6g.xlarge',
      engine: 'redis',
      numCacheNodes: 3,
      vpcSecurityGroupIds: [cacheSecurityGroup.securityGroupId]
    });
  }
}
```

### Kubernetes Configuration
```yaml
# k8s/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: tripsync-api
  namespace: production
spec:
  replicas: 3
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 0
  selector:
    matchLabels:
      app: tripsync-api
  template:
    metadata:
      labels:
        app: tripsync-api
    spec:
      containers:
      - name: api
        image: tripsync/api:latest
        ports:
        - containerPort: 3000
        env:
        - name: NODE_ENV
          value: production
        - name: DATABASE_URL
          valueFrom:
            secretKeyRef:
              name: tripsync-secrets
              key: database-url
        resources:
          requests:
            memory: "256Mi"
            cpu: "250m"
          limits:
            memory: "512Mi"
            cpu: "500m"
        livenessProbe:
          httpGet:
            path: /health
            port: 3000
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /ready
            port: 3000
          initialDelaySeconds: 5
          periodSeconds: 5
---
apiVersion: v1
kind: Service
metadata:
  name: tripsync-api-service
spec:
  selector:
    app: tripsync-api
  ports:
    - protocol: TCP
      port: 80
      targetPort: 3000
  type: LoadBalancer
---
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: tripsync-api-hpa
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: tripsync-api
  minReplicas: 3
  maxReplicas: 20
  metrics:
  - type: Resource
    resource:
      name: cpu
      target:
        type: Utilization
        averageUtilization: 70
  - type: Resource
    resource:
      name: memory
      target:
        type: Utilization
        averageUtilization: 80
```

## 8.2 Containerization

### Docker Multi-Stage Build
```dockerfile
# Base stage
FROM node:18-alpine AS base
RUN apk add --no-cache libc6-compat
WORKDIR /app

# Dependencies stage
FROM base AS deps
COPY package.json pnpm-lock.yaml ./
RUN corepack enable && \
    corepack prepare pnpm@latest --activate && \
    pnpm install --frozen-lockfile

# Builder stage
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm build && \
    pnpm prune --prod

# Runner stage
FROM base AS runner
ENV NODE_ENV production

# Security: Non-root user
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nodejs

# Copy built application
COPY --from=builder --chown=nodejs:nodejs /app/dist ./dist
COPY --from=builder --chown=nodejs:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=nodejs:nodejs /app/package.json ./

USER nodejs
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node dist/health.js || exit 1

CMD ["node", "dist/index.js"]
```

### Docker Compose Development
```yaml
# docker-compose.yml
version: '3.9'

services:
  postgres:
    image: postgres:15-alpine
    environment:
      POSTGRES_USER: tripsync
      POSTGRES_PASSWORD: ${DB_PASSWORD}
      POSTGRES_DB: tripsync_dev
    volumes:
      - postgres_data:/var/lib/postgresql/data
    ports:
      - "5432:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U tripsync"]
      interval: 10s
      timeout: 5s
      retries: 5

  redis:
    image: redis:7-alpine
    command: redis-server --appendonly yes
    volumes:
      - redis_data:/data
    ports:
      - "6379:6379"
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5

  api:
    build:
      context: .
      dockerfile: Dockerfile
      target: runner
    environment:
      NODE_ENV: development
      DATABASE_URL: postgresql://tripsync:${DB_PASSWORD}@postgres:5432/tripsync_dev
      REDIS_URL: redis://redis:6379
    volumes:
      - ./src:/app/src
      - ./dist:/app/dist
    ports:
      - "3000:3000"
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
    command: npm run dev

  nginx:
    image: nginx:alpine
    volumes:
      - ./nginx.conf:/etc/nginx/nginx.conf
    ports:
      - "80:80"
      - "443:443"
    depends_on:
      - api

volumes:
  postgres_data:
  redis_data:
```

## 8.3 CI/CD Pipeline

### GitHub Actions Workflow
```yaml
# .github/workflows/deploy.yml
name: Deploy to Production

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

env:
  AWS_REGION: us-east-1
  ECR_REPOSITORY: tripsync-api
  ECS_SERVICE: tripsync-api-service
  ECS_CLUSTER: tripsync-cluster

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      
      - name: Setup Node.js
        uses: actions/setup-node@v3
        with:
          node-version: '18'
          cache: 'pnpm'
      
      - name: Install dependencies
        run: pnpm install --frozen-lockfile
      
      - name: Run tests
        run: |
          pnpm test:unit
          pnpm test:integration
          pnpm test:e2e
      
      - name: SonarCloud Scan
        uses: SonarSource/sonarcloud-github-action@master
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          SONAR_TOKEN: ${{ secrets.SONAR_TOKEN }}

  security:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      
      - name: Run Trivy vulnerability scanner
        uses: aquasecurity/trivy-action@master
        with:
          scan-type: 'fs'
          scan-ref: '.'
          format: 'sarif'
          output: 'trivy-results.sarif'
      
      - name: Upload Trivy results to GitHub Security
        uses: github/codeql-action/upload-sarif@v2
        with:
          sarif_file: 'trivy-results.sarif'
      
      - name: Run Snyk security scan
        uses: snyk/actions/node@master
        env:
          SNYK_TOKEN: ${{ secrets.SNYK_TOKEN }}

  build:
    needs: [test, security]
    runs-on: ubuntu-latest
    if: github.ref == 'refs/heads/main'
    
    steps:
      - uses: actions/checkout@v3
      
      - name: Configure AWS credentials
        uses: aws-actions/configure-aws-credentials@v2
        with:
          aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}
          aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
          aws-region: ${{ env.AWS_REGION }}
      
      - name: Login to Amazon ECR
        id: login-ecr
        uses: aws-actions/amazon-ecr-login@v1
      
      - name: Build and push Docker image
        env:
          ECR_REGISTRY: ${{ steps.login-ecr.outputs.registry }}
          IMAGE_TAG: ${{ github.sha }}
        run: |
          docker build -t $ECR_REGISTRY/$ECR_REPOSITORY:$IMAGE_TAG .
          docker push $ECR_REGISTRY/$ECR_REPOSITORY:$IMAGE_TAG
          docker tag $ECR_REGISTRY/$ECR_REPOSITORY:$IMAGE_TAG $ECR_REGISTRY/$ECR_REPOSITORY:latest
          docker push $ECR_REGISTRY/$ECR_REPOSITORY:latest

  deploy:
    needs: build
    runs-on: ubuntu-latest
    if: github.ref == 'refs/heads/main'
    
    steps:
      - name: Configure AWS credentials
        uses: aws-actions/configure-aws-credentials@v2
        with:
          aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}
          aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
          aws-region: ${{ env.AWS_REGION }}
      
      - name: Deploy to ECS
        run: |
          aws ecs update-service \
            --cluster $ECS_CLUSTER \
            --service $ECS_SERVICE \
            --force-new-deployment
      
      - name: Wait for deployment
        run: |
          aws ecs wait services-stable \
            --cluster $ECS_CLUSTER \
            --services $ECS_SERVICE
      
      - name: Notify deployment
        uses: 8398a7/action-slack@v3
        with:
          status: ${{ job.status }}
          text: 'Deployment to production completed!'
          webhook_url: ${{ secrets.SLACK_WEBHOOK }}
```

### GitLab CI/CD Pipeline
```yaml
# .gitlab-ci.yml
stages:
  - build
  - test
  - security
  - deploy

variables:
  DOCKER_DRIVER: overlay2
  DOCKER_TLS_CERTDIR: ""

build:
  stage: build
  image: docker:latest
  services:
    - docker:dind
  script:
    - docker build -t $CI_REGISTRY_IMAGE:$CI_COMMIT_SHA .
    - docker login -u $CI_REGISTRY_USER -p $CI_REGISTRY_PASSWORD $CI_REGISTRY
    - docker push $CI_REGISTRY_IMAGE:$CI_COMMIT_SHA
    - docker tag $CI_REGISTRY_IMAGE:$CI_COMMIT_SHA $CI_REGISTRY_IMAGE:latest
    - docker push $CI_REGISTRY_IMAGE:latest

test:
  stage: test
  image: node:18-alpine
  script:
    - npm ci
    - npm run test:ci
  coverage: '/Lines\s*:\s*(\d+\.\d+)%/'
  artifacts:
    reports:
      coverage_report:
        coverage_format: cobertura
        path: coverage/cobertura-coverage.xml

security-scan:
  stage: security
  image: 
    name: aquasec/trivy:latest
    entrypoint: [""]
  script:
    - trivy image --exit-code 1 --severity HIGH,CRITICAL $CI_REGISTRY_IMAGE:$CI_COMMIT_SHA

deploy-production:
  stage: deploy
  image: bitnami/kubectl:latest
  script:
    - kubectl config use-context production
    - kubectl set image deployment/tripsync-api api=$CI_REGISTRY_IMAGE:$CI_COMMIT_SHA
    - kubectl rollout status deployment/tripsync-api
  only:
    - main
  environment:
    name: production
    url: https://api.tripsync.com
```

## 8.4 Infrastructure as Code

### Terraform Configuration
```hcl
# terraform/main.tf
terraform {
  required_version = ">= 1.0"
  
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
  
  backend "s3" {
    bucket = "tripsync-terraform-state"
    key    = "production/terraform.tfstate"
    region = "us-east-1"
    encrypt = true
    dynamodb_table = "terraform-state-lock"
  }
}

# VPC Module
module "vpc" {
  source = "./modules/vpc"
  
  cidr_block = "10.0.0.0/16"
  availability_zones = ["us-east-1a", "us-east-1b", "us-east-1c"]
  
  public_subnet_cidrs = ["10.0.1.0/24", "10.0.2.0/24", "10.0.3.0/24"]
  private_subnet_cidrs = ["10.0.10.0/24", "10.0.11.0/24", "10.0.12.0/24"]
  database_subnet_cidrs = ["10.0.20.0/24", "10.0.21.0/24", "10.0.22.0/24"]
  
  enable_nat_gateway = true
  enable_vpn_gateway = true
  
  tags = local.common_tags
}

# ECS Cluster
module "ecs" {
  source = "./modules/ecs"
  
  cluster_name = "tripsync-production"
  vpc_id = module.vpc.vpc_id
  private_subnet_ids = module.vpc.private_subnet_ids
  
  services = {
    api = {
      cpu = 512
      memory = 1024
      desired_count = 3
      max_count = 20
      min_count = 2
    }
    worker = {
      cpu = 256
      memory = 512
      desired_count = 2
      max_count = 10
      min_count = 1
    }
  }
  
  tags = local.common_tags
}

# RDS Aurora
module "database" {
  source = "./modules/rds"
  
  cluster_identifier = "tripsync-aurora"
  engine = "aurora-postgresql"
  engine_version = "15.2"
  
  database_name = "tripsync"
  master_username = "admin"
  
  vpc_id = module.vpc.vpc_id
  subnet_ids = module.vpc.database_subnet_ids
  
  instance_class = "db.r6g.xlarge"
  instances = 2
  
  backup_retention_period = 30
  preferred_backup_window = "03:00-04:00"
  preferred_maintenance_window = "sun:04:00-sun:05:00"
  
  enabled_cloudwatch_logs_exports = ["postgresql"]
  
  tags = local.common_tags
}

# ElastiCache Redis
module "redis" {
  source = "./modules/elasticache"
  
  cluster_id = "tripsync-redis"
  engine_version = "7.0"
  
  node_type = "cache.r6g.large"
  num_cache_nodes = 3
  
  vpc_id = module.vpc.vpc_id
  subnet_ids = module.vpc.private_subnet_ids
  
  automatic_failover_enabled = true
  multi_az_enabled = true
  
  snapshot_retention_limit = 7
  snapshot_window = "03:00-05:00"
  
  tags = local.common_tags
}
```

### Pulumi Configuration
```typescript
// pulumi/index.ts
import * as pulumi from "@pulumi/pulumi";
import * as aws from "@pulumi/aws";
import * as k8s from "@pulumi/kubernetes";

// Create VPC
const vpc = new aws.ec2.Vpc("tripsync-vpc", {
    cidrBlock: "10.0.0.0/16",
    enableDnsHostnames: true,
    enableDnsSupport: true,
    tags: {
        Name: "tripsync-vpc",
    },
});

// Create EKS Cluster
const eksCluster = new aws.eks.Cluster("tripsync-eks", {
    vpcConfig: {
        subnetIds: privateSubnetIds,
        securityGroupIds: [eksSecurityGroup.id],
    },
    roleArn: eksRole.arn,
    version: "1.27",
    tags: {
        Name: "tripsync-eks",
    },
});

// Deploy application to Kubernetes
const appDeployment = new k8s.apps.v1.Deployment("tripsync-api", {
    metadata: {
        namespace: "production",
    },
    spec: {
        replicas: 3,
        selector: {
            matchLabels: {
                app: "tripsync-api",
            },
        },
        template: {
            metadata: {
                labels: {
                    app: "tripsync-api",
                },
            },
            spec: {
                containers: [{
                    name: "api",
                    image: pulumi.interpolate`${ecrRepo.repositoryUrl}:latest`,
                    ports: [{
                        containerPort: 3000,
                    }],
                    env: [
                        {
                            name: "NODE_ENV",
                            value: "production",
                        },
                        {
                            name: "DATABASE_URL",
                            valueFrom: {
                                secretKeyRef: {
                                    name: "tripsync-secrets",
                                    key: "database-url",
                                },
                            },
                        },
                    ],
                }],
            },
        },
    },
});

export const kubeconfig = eksCluster.kubeconfig;
export const apiEndpoint = appService.status.loadBalancer.ingress[0].hostname;
```

## 8.5 Deployment Strategies

### Blue-Green Deployment
```typescript
// Blue-Green Deployment Script
export class BlueGreenDeployment {
  async deploy(version: string): Promise<void> {
    // Deploy to green environment
    await this.deployToEnvironment('green', version);
    
    // Run smoke tests
    const smokeTestsPassed = await this.runSmokeTests('green');
    
    if (!smokeTestsPassed) {
      await this.rollback('green');
      throw new Error('Smoke tests failed');
    }
    
    // Switch traffic to green
    await this.switchTraffic('green');
    
    // Monitor for errors
    const monitoring = await this.monitorDeployment('green', 300000); // 5 minutes
    
    if (monitoring.errorRate > 0.01) {
      // Rollback if error rate exceeds 1%
      await this.switchTraffic('blue');
      throw new Error('High error rate detected');
    }
    
    // Mark green as new blue
    await this.promoteEnvironment('green', 'blue');
  }
  
  private async switchTraffic(target: 'blue' | 'green'): Promise<void> {
    const albClient = new AWS.ELBv2();
    
    await albClient.modifyTargetGroupAttributes({
      TargetGroupArn: process.env.TARGET_GROUP_ARN,
      Attributes: [{
        Key: 'stickiness.enabled',
        Value: 'true'
      }]
    }).promise();
    
    await albClient.modifyRule({
      RuleArn: process.env.ROUTING_RULE_ARN,
      Actions: [{
        Type: 'forward',
        TargetGroupArn: process.env[`${target.toUpperCase()}_TARGET_GROUP_ARN`]
      }]
    }).promise();
  }
}
```

### Canary Deployment
```yaml
# Flagger Canary Configuration
apiVersion: flagger.app/v1beta1
kind: Canary
metadata:
  name: tripsync-api
  namespace: production
spec:
  targetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: tripsync-api
  service:
    port: 80
    targetPort: 3000
  analysis:
    interval: 1m
    threshold: 10
    maxWeight: 50
    stepWeight: 10
    metrics:
    - name: request-success-rate
      thresholdRange:
        min: 99
      interval: 1m
    - name: request-duration
      thresholdRange:
        max: 500
      interval: 1m
    - name: error-rate
      thresholdRange:
        max: 1
      interval: 1m
    webhooks:
    - name: smoke-test
      url: http://flagger-loadtester.test/
      timeout: 60s
      metadata:
        type: smoke
        cmd: "curl -s http://tripsync-api-canary.production/health"
    - name: load-test
      url: http://flagger-loadtester.test/
      timeout: 60s
      metadata:
        type: load
        cmd: "hey -z 1m -q 10 -c 2 http://tripsync-api-canary.production/"
```

### Rolling Deployment
```typescript
// Kubernetes Rolling Update Configuration
const rollingUpdateDeployment = {
  apiVersion: 'apps/v1',
  kind: 'Deployment',
  metadata: {
    name: 'tripsync-api',
    namespace: 'production'
  },
  spec: {
    replicas: 10,
    strategy: {
      type: 'RollingUpdate',
      rollingUpdate: {
        maxSurge: '25%',        // Max 25% more pods during update
        maxUnavailable: '25%'   // Max 25% pods unavailable during update
      }
    },
    minReadySeconds: 30,        // Wait 30 seconds before considering pod ready
    progressDeadlineSeconds: 600, // Fail if deployment takes > 10 minutes
    template: {
      spec: {
        containers: [{
          name: 'api',
          image: 'tripsync/api:v2.0.0',
          readinessProbe: {
            httpGet: {
              path: '/ready',
              port: 3000
            },
            initialDelaySeconds: 10,
            periodSeconds: 5,
            successThreshold: 2,
            failureThreshold: 3
          },
          livenessProbe: {
            httpGet: {
              path: '/health',
              port: 3000
            },
            initialDelaySeconds: 30,
            periodSeconds: 10,
            timeoutSeconds: 5,
            failureThreshold: 3
          }
        }]
      }
    }
  }
};
```

## 8.6 Service Mesh

### Istio Configuration
```yaml
# istio/virtual-service.yaml
apiVersion: networking.istio.io/v1beta1
kind: VirtualService
metadata:
  name: tripsync-api
  namespace: production
spec:
  hosts:
  - api.tripsync.com
  gateways:
  - tripsync-gateway
  http:
  - match:
    - headers:
        canary:
          exact: "true"
    route:
    - destination:
        host: tripsync-api
        subset: canary
      weight: 100
  - route:
    - destination:
        host: tripsync-api
        subset: stable
      weight: 90
    - destination:
        host: tripsync-api
        subset: canary
      weight: 10
    timeout: 30s
    retries:
      attempts: 3
      perTryTimeout: 10s
      retryOn: 5xx,reset,connect-failure,refused-stream
---
apiVersion: networking.istio.io/v1beta1
kind: DestinationRule
metadata:
  name: tripsync-api
  namespace: production
spec:
  host: tripsync-api
  trafficPolicy:
    connectionPool:
      tcp:
        maxConnections: 100
      http:
        http1MaxPendingRequests: 100
        http2MaxRequests: 100
        maxRequestsPerConnection: 2
    loadBalancer:
      simple: LEAST_REQUEST
    outlierDetection:
      consecutive5xxErrors: 5
      interval: 30s
      baseEjectionTime: 30s
      maxEjectionPercent: 50
      minHealthPercent: 50
  subsets:
  - name: stable
    labels:
      version: stable
  - name: canary
    labels:
      version: canary
```

## 8.7 Edge Computing

### CloudFlare Workers
```typescript
// cloudflare-worker.ts
export interface Env {
  KV: KVNamespace;
  DURABLE_OBJECTS: DurableObjectNamespace;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    
    // Cache static assets
    if (url.pathname.startsWith('/static/')) {
      const cache = caches.default;
      let response = await cache.match(request);
      
      if (!response) {
        response = await fetch(request);
        const headers = new Headers(response.headers);
        headers.set('Cache-Control', 'public, max-age=31536000');
        
        response = new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers
        });
        
        await cache.put(request, response.clone());
      }
      
      return response;
    }
    
    // Rate limiting at edge
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const rateLimitKey = `rate-limit:${ip}`;
    const currentCount = await env.KV.get(rateLimitKey);
    
    if (currentCount && parseInt(currentCount) > 100) {
      return new Response('Rate limit exceeded', { status: 429 });
    }
    
    await env.KV.put(rateLimitKey, String((parseInt(currentCount || '0') + 1)), {
      expirationTtl: 60
    });
    
    // Route to origin
    return fetch(request);
  }
};
```

### AWS Lambda@Edge
```typescript
// lambda-edge.ts
import { CloudFrontRequestHandler } from 'aws-lambda';

export const handler: CloudFrontRequestHandler = async (event) => {
  const request = event.Records[0].cf.request;
  const headers = request.headers;
  
  // Add security headers
  headers['strict-transport-security'] = [{
    key: 'Strict-Transport-Security',
    value: 'max-age=31536000; includeSubDomains; preload'
  }];
  
  headers['x-frame-options'] = [{
    key: 'X-Frame-Options',
    value: 'DENY'
  }];
  
  headers['x-content-type-options'] = [{
    key: 'X-Content-Type-Options',
    value: 'nosniff'
  }];
  
  headers['content-security-policy'] = [{
    key: 'Content-Security-Policy',
    value: "default-src 'self'; script-src 'self' 'unsafe-inline'"
  }];
  
  // Geo-blocking
  const country = headers['cloudfront-viewer-country']?.[0]?.value;
  const blockedCountries = ['CN', 'RU', 'KP'];
  
  if (blockedCountries.includes(country)) {
    return {
      status: '403',
      statusDescription: 'Forbidden',
      body: 'Access denied from your location'
    };
  }
  
  return request;
};
```

## 8.8 Disaster Recovery

### Backup Strategy
```yaml
backup_strategy:
  databases:
    frequency: hourly
    retention:
      hourly: 24
      daily: 30
      weekly: 12
      monthly: 12
      yearly: 7
    replication:
      - region: us-west-2
      - region: eu-west-1
    
  object_storage:
    versioning: enabled
    replication:
      - bucket: tripsync-backup-us-west-2
      - bucket: tripsync-backup-eu-west-1
    lifecycle:
      - transition_to_ia: 30 days
      - transition_to_glacier: 90 days
      - expiration: 7 years
  
  application_state:
    snapshots: every 6 hours
    retention: 7 days
```

### Disaster Recovery Plan
```typescript
// Disaster Recovery Automation
export class DisasterRecovery {
  async initiateFailover(region: string): Promise<void> {
    // 1. Verify primary region failure
    const isPrimaryDown = await this.verifyRegionFailure('us-east-1');
    
    if (!isPrimaryDown) {
      throw new Error('Primary region is still operational');
    }
    
    // 2. Promote read replica to primary
    await this.promoteDatabase(region);
    
    // 3. Update DNS to point to DR region
    await this.updateDNS(region);
    
    // 4. Scale up DR infrastructure
    await this.scaleInfrastructure(region, 'disaster-recovery');
    
    // 5. Verify services are operational
    await this.verifyServices(region);
    
    // 6. Notify stakeholders
    await this.notifyStakeholders('Failover completed', region);
  }
  
  async testDisasterRecovery(): Promise<TestResults> {
    const results: TestResults = {
      rto: 0,  // Recovery Time Objective
      rpo: 0,  // Recovery Point Objective
      dataLoss: 0,
      servicesRestored: []
    };
    
    const startTime = Date.now();
    
    // Simulate primary region failure
    await this.simulateFailure('us-east-1');
    
    // Execute failover
    await this.initiateFailover('us-west-2');
    
    results.rto = (Date.now() - startTime) / 1000 / 60; // minutes
    
    // Verify data integrity
    results.dataLoss = await this.verifyDataIntegrity();
    results.rpo = await this.calculateRPO();
    
    // Restore primary region
    await this.restorePrimary('us-east-1');
    
    return results;
  }
}
```

## 8.9 Scaling Strategy

### Auto-Scaling Configuration
```typescript
// Auto-scaling policies
export const autoScalingPolicies = {
  api: {
    targetCPU: 70,
    targetMemory: 80,
    targetRequestCount: 1000,
    scaleUpCooldown: 60,
    scaleDownCooldown: 300,
    minInstances: 3,
    maxInstances: 50
  },
  
  database: {
    targetCPU: 70,
    targetConnections: 80,
    minACU: 2,
    maxACU: 32,
    autoPause: false,
    secondsUntilAutoPause: 300
  },
  
  cache: {
    targetMemory: 75,
    targetEvictions: 100,
    minNodes: 3,
    maxNodes: 10
  }
};

// Predictive Scaling
export class PredictiveScaling {
  async predictLoad(timeRange: TimeRange): Promise<ScalingPrediction> {
    // Analyze historical patterns
    const historicalData = await this.getHistoricalMetrics(timeRange);
    
    // Apply ML model for prediction
    const prediction = await this.mlModel.predict({
      dayOfWeek: timeRange.dayOfWeek,
      hourOfDay: timeRange.hourOfDay,
      seasonality: this.calculateSeasonality(timeRange),
      trend: this.calculateTrend(historicalData),
      events: await this.getUpcomingEvents(timeRange)
    });
    
    return {
      expectedLoad: prediction.load,
      recommendedInstances: Math.ceil(prediction.load / 1000),
      confidence: prediction.confidence,
      preScaleTime: new Date(timeRange.start.getTime() - 300000) // 5 min before
    };
  }
}
```

## 8.10 Cost Optimization

### Resource Optimization
```typescript
// Cost Optimization Engine
export class CostOptimizer {
  async analyzeAndOptimize(): Promise<OptimizationReport> {
    const report: OptimizationReport = {
      currentCost: 0,
      projectedSavings: 0,
      recommendations: []
    };
    
    // Analyze compute resources
    const computeAnalysis = await this.analyzeCompute();
    report.recommendations.push(...computeAnalysis.recommendations);
    
    // Identify unused resources
    const unusedResources = await this.findUnusedResources();
    report.recommendations.push({
      type: 'REMOVE_UNUSED',
      resources: unusedResources,
      savings: this.calculateSavings(unusedResources)
    });
    
    // Reserved instance recommendations
    const riRecommendations = await this.analyzeReservedInstances();
    report.recommendations.push(...riRecommendations);
    
    // Spot instance opportunities
    const spotOpportunities = await this.identifySpotOpportunities();
    report.recommendations.push(...spotOpportunities);
    
    // Storage optimization
    const storageOptimization = await this.optimizeStorage();
    report.recommendations.push(...storageOptimization);
    
    report.projectedSavings = report.recommendations.reduce(
      (sum, rec) => sum + rec.savings,
      0
    );
    
    return report;
  }
  
  async implementOptimizations(approved: string[]): Promise<void> {
    for (const optimizationId of approved) {
      await this.applyOptimization(optimizationId);
    }
  }
}
```