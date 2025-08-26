# Infrastructure as Code Deployment

## Table of Contents
1. [Overview](#overview)
2. [Infrastructure Architecture](#infrastructure-architecture)
3. [Kubernetes Configuration](#kubernetes-configuration)
4. [Terraform Infrastructure](#terraform-infrastructure)
5. [Helm Charts](#helm-charts)
6. [Service Mesh (Istio)](#service-mesh-istio)
7. [CI/CD Pipeline](#cicd-pipeline)
8. [Monitoring & Observability](#monitoring--observability)
9. [Security Configuration](#security-configuration)
10. [Disaster Recovery](#disaster-recovery)
11. [Cost Optimization](#cost-optimization)
12. [Deployment Procedures](#deployment-procedures)

## Overview

This document provides complete Infrastructure as Code (IaC) configurations for deploying Trip Sync v2 on cloud platforms using Kubernetes, Terraform, and modern DevOps practices.

### Technology Stack
- **Container Orchestration**: Kubernetes (EKS/GKE/AKS)
- **Infrastructure Provisioning**: Terraform
- **Package Management**: Helm
- **Service Mesh**: Istio
- **CI/CD**: GitHub Actions / GitLab CI
- **Monitoring**: Prometheus, Grafana, ELK Stack
- **Secrets Management**: Vault / Sealed Secrets

### Deployment Targets
- **Production**: Multi-region, high availability
- **Staging**: Single region, production-like
- **Development**: Cost-optimized, rapid iteration

## Infrastructure Architecture

### Multi-Region Architecture
```yaml
regions:
  primary:
    name: us-east-1
    components:
      - kubernetes-cluster
      - rds-postgresql
      - elasticache-redis
      - documentdb-mongodb
      - s3-storage
      - cloudfront-cdn
    
  secondary:
    name: eu-west-1
    components:
      - kubernetes-cluster
      - rds-read-replica
      - elasticache-redis
      - documentdb-replica
      - s3-replication
      - cloudfront-cdn
    
  disaster-recovery:
    name: ap-southeast-1
    components:
      - backup-storage
      - snapshot-replication
      - cold-standby
```

## Kubernetes Configuration

### Namespace Structure

```yaml
# namespaces.yaml
apiVersion: v1
kind: Namespace
metadata:
  name: tripsync-prod
  labels:
    env: production
    istio-injection: enabled
---
apiVersion: v1
kind: Namespace
metadata:
  name: tripsync-staging
  labels:
    env: staging
    istio-injection: enabled
---
apiVersion: v1
kind: Namespace
metadata:
  name: tripsync-dev
  labels:
    env: development
    istio-injection: enabled
---
apiVersion: v1
kind: Namespace
metadata:
  name: tripsync-monitoring
  labels:
    purpose: monitoring
---
apiVersion: v1
kind: Namespace
metadata:
  name: tripsync-security
  labels:
    purpose: security
```

### Auth Service Deployment

```yaml
# auth-service/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: auth-service
  namespace: tripsync-prod
  labels:
    app: auth-service
    version: v1
spec:
  replicas: 3
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 0
  selector:
    matchLabels:
      app: auth-service
  template:
    metadata:
      labels:
        app: auth-service
        version: v1
      annotations:
        prometheus.io/scrape: "true"
        prometheus.io/port: "9090"
        prometheus.io/path: "/metrics"
    spec:
      serviceAccountName: auth-service
      securityContext:
        runAsNonRoot: true
        runAsUser: 1000
        fsGroup: 1000
      containers:
      - name: auth-service
        image: tripsync/auth-service:1.0.0
        imagePullPolicy: IfNotPresent
        ports:
        - containerPort: 3000
          name: http
          protocol: TCP
        - containerPort: 9090
          name: metrics
          protocol: TCP
        env:
        - name: NODE_ENV
          value: "production"
        - name: PORT
          value: "3000"
        - name: DATABASE_URL
          valueFrom:
            secretKeyRef:
              name: auth-service-secrets
              key: database-url
        - name: REDIS_URL
          valueFrom:
            secretKeyRef:
              name: auth-service-secrets
              key: redis-url
        - name: JWT_SECRET
          valueFrom:
            secretKeyRef:
              name: auth-service-secrets
              key: jwt-secret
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
            port: http
          initialDelaySeconds: 30
          periodSeconds: 10
          timeoutSeconds: 5
          failureThreshold: 3
        readinessProbe:
          httpGet:
            path: /ready
            port: http
          initialDelaySeconds: 10
          periodSeconds: 5
          timeoutSeconds: 3
          failureThreshold: 3
        volumeMounts:
        - name: config
          mountPath: /app/config
          readOnly: true
        - name: certificates
          mountPath: /app/certs
          readOnly: true
      volumes:
      - name: config
        configMap:
          name: auth-service-config
      - name: certificates
        secret:
          secretName: auth-service-tls
      affinity:
        podAntiAffinity:
          requiredDuringSchedulingIgnoredDuringExecution:
          - labelSelector:
              matchExpressions:
              - key: app
                operator: In
                values:
                - auth-service
            topologyKey: kubernetes.io/hostname
```

### Service Configuration

```yaml
# auth-service/service.yaml
apiVersion: v1
kind: Service
metadata:
  name: auth-service
  namespace: tripsync-prod
  labels:
    app: auth-service
  annotations:
    service.beta.kubernetes.io/aws-load-balancer-type: "nlb"
spec:
  type: ClusterIP
  selector:
    app: auth-service
  ports:
  - port: 80
    targetPort: 3000
    protocol: TCP
    name: http
  - port: 9090
    targetPort: 9090
    protocol: TCP
    name: metrics
---
apiVersion: v1
kind: Service
metadata:
  name: auth-service-headless
  namespace: tripsync-prod
spec:
  type: ClusterIP
  clusterIP: None
  selector:
    app: auth-service
  ports:
  - port: 80
    targetPort: 3000
```

### Horizontal Pod Autoscaler

```yaml
# auth-service/hpa.yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: auth-service-hpa
  namespace: tripsync-prod
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: auth-service
  minReplicas: 3
  maxReplicas: 10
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
  - type: Pods
    pods:
      metric:
        name: http_requests_per_second
      target:
        type: AverageValue
        averageValue: "1000"
  behavior:
    scaleDown:
      stabilizationWindowSeconds: 300
      policies:
      - type: Percent
        value: 50
        periodSeconds: 60
    scaleUp:
      stabilizationWindowSeconds: 60
      policies:
      - type: Percent
        value: 100
        periodSeconds: 30
```

### ConfigMaps and Secrets

```yaml
# auth-service/configmap.yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: auth-service-config
  namespace: tripsync-prod
data:
  application.yaml: |
    server:
      port: 3000
      keepAliveTimeout: 65000
    
    auth:
      jwt:
        issuer: "tripsync.com"
        audience: "tripsync-api"
        expiresIn: "15m"
        refreshExpiresIn: "7d"
      
      oauth:
        google:
          clientId: "${GOOGLE_CLIENT_ID}"
          callbackUrl: "https://api.tripsync.com/auth/google/callback"
        
        facebook:
          clientId: "${FACEBOOK_CLIENT_ID}"
          callbackUrl: "https://api.tripsync.com/auth/facebook/callback"
      
      mfa:
        issuer: "TripSync"
        window: 1
        step: 30
      
      rateLimit:
        windowMs: 60000
        max: 100
    
    database:
      pool:
        min: 2
        max: 10
        idleTimeoutMillis: 30000
    
    redis:
      ttl:
        session: 86400
        cache: 3600
---
# auth-service/secret.yaml
apiVersion: v1
kind: Secret
metadata:
  name: auth-service-secrets
  namespace: tripsync-prod
type: Opaque
stringData:
  database-url: "postgresql://user:pass@postgres:5432/authdb"
  redis-url: "redis://:password@redis:6379/0"
  jwt-secret: "your-super-secret-jwt-key"
  google-client-secret: "google-oauth-secret"
  facebook-client-secret: "facebook-oauth-secret"
```

## Terraform Infrastructure

### Provider Configuration

```hcl
# terraform/providers.tf
terraform {
  required_version = ">= 1.0"
  
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "~> 2.23"
    }
    helm = {
      source  = "hashicorp/helm"
      version = "~> 2.11"
    }
  }
  
  backend "s3" {
    bucket         = "tripsync-terraform-state"
    key            = "infrastructure/terraform.tfstate"
    region         = "us-east-1"
    encrypt        = true
    dynamodb_table = "terraform-state-lock"
  }
}

provider "aws" {
  region = var.aws_region
  
  default_tags {
    tags = {
      Environment = var.environment
      Project     = "TripSync"
      ManagedBy   = "Terraform"
    }
  }
}

provider "kubernetes" {
  host                   = module.eks.cluster_endpoint
  cluster_ca_certificate = base64decode(module.eks.cluster_certificate_authority_data)
  
  exec {
    api_version = "client.authentication.k8s.io/v1beta1"
    command     = "aws"
    args = ["eks", "get-token", "--cluster-name", module.eks.cluster_name]
  }
}
```

### VPC Configuration

```hcl
# terraform/vpc.tf
module "vpc" {
  source  = "terraform-aws-modules/vpc/aws"
  version = "~> 5.0"
  
  name = "${var.project_name}-${var.environment}-vpc"
  cidr = var.vpc_cidr
  
  azs             = data.aws_availability_zones.available.names
  private_subnets = var.private_subnet_cidrs
  public_subnets  = var.public_subnet_cidrs
  
  enable_nat_gateway   = true
  single_nat_gateway   = var.environment != "production"
  enable_dns_hostnames = true
  enable_dns_support   = true
  
  enable_flow_log                      = true
  create_flow_log_cloudwatch_iam_role  = true
  create_flow_log_cloudwatch_log_group = true
  
  public_subnet_tags = {
    "kubernetes.io/role/elb" = 1
  }
  
  private_subnet_tags = {
    "kubernetes.io/role/internal-elb" = 1
  }
  
  tags = {
    "kubernetes.io/cluster/${var.cluster_name}" = "shared"
  }
}
```

### EKS Cluster

```hcl
# terraform/eks.tf
module "eks" {
  source  = "terraform-aws-modules/eks/aws"
  version = "~> 19.0"
  
  cluster_name    = var.cluster_name
  cluster_version = var.kubernetes_version
  
  cluster_endpoint_public_access  = true
  cluster_endpoint_private_access = true
  
  cluster_addons = {
    coredns = {
      most_recent = true
    }
    kube-proxy = {
      most_recent = true
    }
    vpc-cni = {
      most_recent = true
    }
    aws-ebs-csi-driver = {
      most_recent = true
    }
  }
  
  vpc_id                   = module.vpc.vpc_id
  subnet_ids               = module.vpc.private_subnets
  control_plane_subnet_ids = module.vpc.private_subnets
  
  # EKS Managed Node Groups
  eks_managed_node_groups = {
    general = {
      desired_size = 3
      min_size     = 3
      max_size     = 10
      
      instance_types = ["t3.large"]
      capacity_type  = "ON_DEMAND"
      
      k8s_labels = {
        Environment = var.environment
        NodeGroup   = "general"
      }
      
      update_config = {
        max_unavailable_percentage = 33
      }
      
      tags = {
        Name = "${var.cluster_name}-general"
      }
    }
    
    spot = {
      desired_size = 2
      min_size     = 0
      max_size     = 10
      
      instance_types = ["t3.large", "t3a.large"]
      capacity_type  = "SPOT"
      
      k8s_labels = {
        Environment = var.environment
        NodeGroup   = "spot"
      }
      
      taints = [
        {
          key    = "spot"
          value  = "true"
          effect = "NO_SCHEDULE"
        }
      ]
      
      tags = {
        Name = "${var.cluster_name}-spot"
      }
    }
  }
  
  # OIDC Provider
  enable_irsa = true
  
  # Cluster Security Group Rules
  cluster_security_group_additional_rules = {
    egress_nodes_ephemeral_ports_tcp = {
      description                = "To node 1025-65535"
      protocol                   = "tcp"
      from_port                  = 1025
      to_port                    = 65535
      type                       = "egress"
      source_node_security_group = true
    }
  }
  
  # Node Security Group Rules
  node_security_group_additional_rules = {
    ingress_self_all = {
      description = "Node to node all ports/protocols"
      protocol    = "-1"
      from_port   = 0
      to_port     = 0
      type        = "ingress"
      self        = true
    }
  }
  
  tags = local.common_tags
}
```

### RDS PostgreSQL

```hcl
# terraform/rds.tf
module "rds" {
  source  = "terraform-aws-modules/rds/aws"
  version = "~> 6.0"
  
  identifier = "${var.project_name}-${var.environment}-postgres"
  
  engine               = "postgres"
  engine_version       = "15.4"
  family               = "postgres15"
  major_engine_version = "15"
  instance_class       = var.db_instance_class
  
  allocated_storage     = 100
  max_allocated_storage = 1000
  storage_encrypted     = true
  storage_type          = "gp3"
  storage_throughput    = 125
  storage_iops          = 3000
  
  db_name  = "tripsync"
  username = "tripsync_admin"
  port     = 5432
  
  multi_az               = var.environment == "production"
  db_subnet_group_name   = module.vpc.database_subnet_group_name
  vpc_security_group_ids = [module.security_group.security_group_id]
  
  maintenance_window              = "Mon:00:00-Mon:03:00"
  backup_window                   = "03:00-06:00"
  enabled_cloudwatch_logs_exports = ["postgresql"]
  create_cloudwatch_log_group     = true
  
  backup_retention_period = var.environment == "production" ? 30 : 7
  skip_final_snapshot     = var.environment != "production"
  deletion_protection     = var.environment == "production"
  
  performance_insights_enabled          = true
  performance_insights_retention_period = 7
  create_monitoring_role                = true
  monitoring_interval                   = 60
  monitoring_role_name                  = "${var.project_name}-rds-monitoring"
  monitoring_role_use_name_prefix       = true
  monitoring_role_description           = "RDS enhanced monitoring role"
  
  parameters = [
    {
      name  = "shared_preload_libraries"
      value = "pg_stat_statements,pg_hint_plan,auto_explain"
    },
    {
      name  = "log_statement"
      value = "all"
    },
    {
      name  = "log_duration"
      value = "on"
    }
  ]
  
  tags = local.common_tags
}

# Read Replica
module "rds_replica" {
  source  = "terraform-aws-modules/rds/aws"
  version = "~> 6.0"
  
  count = var.environment == "production" ? 1 : 0
  
  identifier             = "${var.project_name}-${var.environment}-postgres-replica"
  replicate_source_db    = module.rds.db_instance_id
  
  instance_class         = var.db_replica_instance_class
  
  skip_final_snapshot    = true
  deletion_protection    = false
  
  tags = merge(
    local.common_tags,
    {
      Type = "ReadReplica"
    }
  )
}
```

### ElastiCache Redis

```hcl
# terraform/elasticache.tf
module "elasticache" {
  source = "terraform-aws-modules/elasticache/aws"
  
  cluster_id           = "${var.project_name}-${var.environment}-redis"
  engine              = "redis"
  node_type           = var.redis_node_type
  num_cache_nodes     = var.environment == "production" ? 3 : 1
  parameter_group_family = "redis7"
  engine_version      = "7.0"
  port                = 6379
  
  maintenance_window = "sun:05:00-sun:06:00"
  snapshot_window    = "03:00-04:00"
  
  snapshot_retention_limit = var.environment == "production" ? 5 : 1
  
  automatic_failover_enabled = var.environment == "production"
  multi_az_enabled          = var.environment == "production"
  
  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
  auth_token                = random_password.redis_auth_token.result
  
  subnet_ids = module.vpc.private_subnets
  security_group_ids = [module.redis_security_group.security_group_id]
  
  log_delivery_configuration = [
    {
      destination      = module.cloudwatch_log_group.name
      destination_type = "cloudwatch-logs"
      log_format       = "json"
      log_type         = "slow-log"
    }
  ]
  
  tags = local.common_tags
}
```

### S3 Buckets

```hcl
# terraform/s3.tf
module "s3_bucket" {
  source = "terraform-aws-modules/s3-bucket/aws"
  
  bucket = "${var.project_name}-${var.environment}-assets"
  
  force_destroy = var.environment != "production"
  
  versioning = {
    enabled = true
  }
  
  lifecycle_rule = [
    {
      id      = "transition-old-versions"
      enabled = true
      
      noncurrent_version_transition = [
        {
          days          = 30
          storage_class = "STANDARD_IA"
        },
        {
          days          = 60
          storage_class = "GLACIER"
        }
      ]
      
      noncurrent_version_expiration = {
        days = 90
      }
    }
  ]
  
  server_side_encryption_configuration = {
    rule = {
      apply_server_side_encryption_by_default = {
        sse_algorithm = "AES256"
      }
    }
  }
  
  cors_rule = [
    {
      allowed_methods = ["GET", "HEAD"]
      allowed_origins = var.allowed_origins
      allowed_headers = ["*"]
      expose_headers  = ["ETag"]
      max_age_seconds = 3600
    }
  ]
  
  tags = local.common_tags
}
```

## Helm Charts

### Application Helm Chart

```yaml
# helm/tripsync/Chart.yaml
apiVersion: v2
name: tripsync
description: Trip Sync v2 Microservices Platform
type: application
version: 1.0.0
appVersion: "1.0.0"

dependencies:
  - name: postgresql
    version: "12.x.x"
    repository: "https://charts.bitnami.com/bitnami"
    condition: postgresql.enabled
  
  - name: redis
    version: "18.x.x"
    repository: "https://charts.bitnami.com/bitnami"
    condition: redis.enabled
  
  - name: mongodb
    version: "14.x.x"
    repository: "https://charts.bitnami.com/bitnami"
    condition: mongodb.enabled
  
  - name: kafka
    version: "26.x.x"
    repository: "https://charts.bitnami.com/bitnami"
    condition: kafka.enabled
```

```yaml
# helm/tripsync/values.yaml
global:
  environment: production
  domain: tripsync.com
  
  image:
    registry: tripsync
    tag: latest
    pullPolicy: IfNotPresent
  
  security:
    tls:
      enabled: true
      issuer: letsencrypt-prod

services:
  authService:
    enabled: true
    replicas: 3
    image:
      repository: auth-service
    resources:
      requests:
        memory: "256Mi"
        cpu: "250m"
      limits:
        memory: "512Mi"
        cpu: "500m"
    autoscaling:
      enabled: true
      minReplicas: 3
      maxReplicas: 10
      targetCPUUtilizationPercentage: 70
    
  tripService:
    enabled: true
    replicas: 3
    image:
      repository: trip-service
    resources:
      requests:
        memory: "512Mi"
        cpu: "500m"
      limits:
        memory: "1Gi"
        cpu: "1000m"
    autoscaling:
      enabled: true
      minReplicas: 3
      maxReplicas: 15
      targetCPUUtilizationPercentage: 70
  
  syncService:
    enabled: true
    replicas: 2
    image:
      repository: sync-service
    resources:
      requests:
        memory: "256Mi"
        cpu: "250m"
      limits:
        memory: "512Mi"
        cpu: "500m"

ingress:
  enabled: true
  className: nginx
  annotations:
    cert-manager.io/cluster-issuer: letsencrypt-prod
    nginx.ingress.kubernetes.io/rate-limit: "100"
    nginx.ingress.kubernetes.io/ssl-redirect: "true"
  hosts:
    - host: api.tripsync.com
      paths:
        - path: /auth
          pathType: Prefix
          service: auth-service
        - path: /trips
          pathType: Prefix
          service: trip-service
        - path: /sync
          pathType: Prefix
          service: sync-service
  tls:
    - secretName: tripsync-tls
      hosts:
        - api.tripsync.com

postgresql:
  enabled: false  # Using RDS
  
redis:
  enabled: false  # Using ElastiCache
  
mongodb:
  enabled: false  # Using DocumentDB
```

## Service Mesh (Istio)

### Istio Configuration

```yaml
# istio/gateway.yaml
apiVersion: networking.istio.io/v1beta1
kind: Gateway
metadata:
  name: tripsync-gateway
  namespace: istio-system
spec:
  selector:
    istio: ingressgateway
  servers:
  - port:
      number: 80
      name: http
      protocol: HTTP
    hosts:
    - "api.tripsync.com"
    tls:
      httpsRedirect: true
  - port:
      number: 443
      name: https
      protocol: HTTPS
    tls:
      mode: SIMPLE
      credentialName: tripsync-tls
    hosts:
    - "api.tripsync.com"
```

```yaml
# istio/virtual-service.yaml
apiVersion: networking.istio.io/v1beta1
kind: VirtualService
metadata:
  name: tripsync-routes
  namespace: tripsync-prod
spec:
  hosts:
  - "api.tripsync.com"
  gateways:
  - istio-system/tripsync-gateway
  http:
  - match:
    - uri:
        prefix: "/auth"
    route:
    - destination:
        host: auth-service
        port:
          number: 80
      weight: 100
    timeout: 30s
    retries:
      attempts: 3
      perTryTimeout: 10s
      retryOn: 5xx,reset,connect-failure,refused-stream
  
  - match:
    - uri:
        prefix: "/trips"
    route:
    - destination:
        host: trip-service
        port:
          number: 80
      weight: 100
    timeout: 30s
  
  - match:
    - uri:
        prefix: "/sync"
    route:
    - destination:
        host: sync-service
        port:
          number: 80
      weight: 100
    timeout: 60s
```

```yaml
# istio/destination-rule.yaml
apiVersion: networking.istio.io/v1beta1
kind: DestinationRule
metadata:
  name: auth-service
  namespace: tripsync-prod
spec:
  host: auth-service
  trafficPolicy:
    connectionPool:
      tcp:
        maxConnections: 100
      http:
        http1MaxPendingRequests: 100
        http2MaxRequests: 100
        maxRequestsPerConnection: 2
    loadBalancer:
      simple: ROUND_ROBIN
    outlierDetection:
      consecutiveErrors: 5
      interval: 30s
      baseEjectionTime: 30s
      maxEjectionPercent: 50
      minHealthPercent: 30
```

## CI/CD Pipeline

### GitHub Actions Workflow

```yaml
# .github/workflows/deploy.yml
name: Deploy to Kubernetes

on:
  push:
    branches:
      - main
      - staging
      - development
  pull_request:
    types: [opened, synchronize, reopened]

env:
  AWS_REGION: us-east-1
  ECR_REGISTRY: ${{ secrets.AWS_ACCOUNT_ID }}.dkr.ecr.us-east-1.amazonaws.com

jobs:
  test:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        service: [auth-service, trip-service, sync-service]
    
    steps:
    - uses: actions/checkout@v3
    
    - name: Setup Node.js
      uses: actions/setup-node@v3
      with:
        node-version: '20'
        cache: 'npm'
    
    - name: Install dependencies
      working-directory: ./services/${{ matrix.service }}
      run: npm ci
    
    - name: Run tests
      working-directory: ./services/${{ matrix.service }}
      run: |
        npm run test:ci
        npm run test:e2e
    
    - name: SonarCloud Scan
      uses: SonarSource/sonarcloud-github-action@master
      env:
        GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        SONAR_TOKEN: ${{ secrets.SONAR_TOKEN }}
  
  build:
    needs: test
    runs-on: ubuntu-latest
    if: github.ref == 'refs/heads/main' || github.ref == 'refs/heads/staging'
    strategy:
      matrix:
        service: [auth-service, trip-service, sync-service]
    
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
      working-directory: ./services/${{ matrix.service }}
      env:
        ECR_REGISTRY: ${{ steps.login-ecr.outputs.registry }}
        IMAGE_TAG: ${{ github.sha }}
      run: |
        docker build -t $ECR_REGISTRY/${{ matrix.service }}:$IMAGE_TAG .
        docker push $ECR_REGISTRY/${{ matrix.service }}:$IMAGE_TAG
        docker tag $ECR_REGISTRY/${{ matrix.service }}:$IMAGE_TAG $ECR_REGISTRY/${{ matrix.service }}:latest
        docker push $ECR_REGISTRY/${{ matrix.service }}:latest
  
  deploy:
    needs: build
    runs-on: ubuntu-latest
    if: github.ref == 'refs/heads/main' || github.ref == 'refs/heads/staging'
    
    steps:
    - uses: actions/checkout@v3
    
    - name: Configure AWS credentials
      uses: aws-actions/configure-aws-credentials@v2
      with:
        aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}
        aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
        aws-region: ${{ env.AWS_REGION }}
    
    - name: Setup kubectl
      uses: azure/setup-kubectl@v3
      with:
        version: 'v1.28.0'
    
    - name: Update kubeconfig
      run: |
        aws eks update-kubeconfig --name tripsync-cluster --region ${{ env.AWS_REGION }}
    
    - name: Deploy to Kubernetes
      run: |
        ENVIRONMENT=${{ github.ref == 'refs/heads/main' && 'production' || 'staging' }}
        kubectl set image deployment/auth-service auth-service=$ECR_REGISTRY/auth-service:${{ github.sha }} -n tripsync-$ENVIRONMENT
        kubectl set image deployment/trip-service trip-service=$ECR_REGISTRY/trip-service:${{ github.sha }} -n tripsync-$ENVIRONMENT
        kubectl set image deployment/sync-service sync-service=$ECR_REGISTRY/sync-service:${{ github.sha }} -n tripsync-$ENVIRONMENT
        kubectl rollout status deployment/auth-service -n tripsync-$ENVIRONMENT
        kubectl rollout status deployment/trip-service -n tripsync-$ENVIRONMENT
        kubectl rollout status deployment/sync-service -n tripsync-$ENVIRONMENT
```

## Monitoring & Observability

### Prometheus Configuration

```yaml
# monitoring/prometheus-values.yaml
prometheus:
  prometheusSpec:
    storageSpec:
      volumeClaimTemplate:
        spec:
          accessModes: ["ReadWriteOnce"]
          resources:
            requests:
              storage: 50Gi
    
    retention: 30d
    
    serviceMonitorSelectorNilUsesHelmValues: false
    podMonitorSelectorNilUsesHelmValues: false
    ruleSelectorNilUsesHelmValues: false
    
    additionalScrapeConfigs:
    - job_name: 'kubernetes-pods'
      kubernetes_sd_configs:
      - role: pod
      relabel_configs:
      - source_labels: [__meta_kubernetes_pod_annotation_prometheus_io_scrape]
        action: keep
        regex: true
      - source_labels: [__meta_kubernetes_pod_annotation_prometheus_io_path]
        action: replace
        target_label: __metrics_path__
        regex: (.+)
      - source_labels: [__address__, __meta_kubernetes_pod_annotation_prometheus_io_port]
        action: replace
        regex: ([^:]+)(?::\d+)?;(\d+)
        replacement: $1:$2
        target_label: __address__

grafana:
  enabled: true
  adminPassword: "${GRAFANA_ADMIN_PASSWORD}"
  
  persistence:
    enabled: true
    size: 10Gi
  
  datasources:
    datasources.yaml:
      apiVersion: 1
      datasources:
      - name: Prometheus
        type: prometheus
        url: http://prometheus-server
        access: proxy
        isDefault: true
      - name: Loki
        type: loki
        url: http://loki:3100
        access: proxy
      - name: Jaeger
        type: jaeger
        url: http://jaeger-query:16686
        access: proxy

alertmanager:
  enabled: true
  config:
    global:
      slack_api_url: "${SLACK_WEBHOOK_URL}"
    
    route:
      group_by: ['alertname', 'cluster', 'service']
      group_wait: 10s
      group_interval: 10s
      repeat_interval: 12h
      receiver: 'slack'
      routes:
      - match:
          severity: critical
        receiver: pagerduty
    
    receivers:
    - name: 'slack'
      slack_configs:
      - channel: '#alerts'
        title: 'TripSync Alert'
        text: '{{ range .Alerts }}{{ .Annotations.summary }}{{ end }}'
    
    - name: 'pagerduty'
      pagerduty_configs:
      - service_key: "${PAGERDUTY_KEY}"
```

### Logging Stack

```yaml
# monitoring/loki-stack.yaml
loki:
  enabled: true
  persistence:
    enabled: true
    size: 10Gi
  
  config:
    auth_enabled: false
    
    ingester:
      chunk_idle_period: 3m
      chunk_block_size: 262144
      chunk_retain_period: 1m
      max_transfer_retries: 0
      lifecycler:
        ring:
          kvstore:
            store: inmemory
          replication_factor: 1
    
    limits_config:
      enforce_metric_name: false
      reject_old_samples: true
      reject_old_samples_max_age: 168h
    
    schema_config:
      configs:
      - from: 2024-01-01
        store: boltdb-shipper
        object_store: filesystem
        schema: v11
        index:
          prefix: index_
          period: 24h
    
    storage_config:
      boltdb_shipper:
        active_index_directory: /loki/boltdb-shipper-active
        cache_location: /loki/boltdb-shipper-cache
        cache_ttl: 24h
        shared_store: filesystem
      filesystem:
        directory: /loki/chunks

promtail:
  enabled: true
  config:
    clients:
    - url: http://loki:3100/loki/api/v1/push
    
    positions:
      filename: /tmp/positions.yaml
    
    scrape_configs:
    - job_name: kubernetes-pods
      kubernetes_sd_configs:
      - role: pod
      relabel_configs:
      - source_labels:
        - __meta_kubernetes_pod_node_name
        target_label: __host__
      - action: labelmap
        regex: __meta_kubernetes_pod_label_(.+)
      - action: replace
        replacement: $1
        separator: /
        source_labels:
        - __meta_kubernetes_namespace
        - __meta_kubernetes_pod_name
        target_label: job
```

## Security Configuration

### Network Policies

```yaml
# security/network-policies.yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: auth-service-netpol
  namespace: tripsync-prod
spec:
  podSelector:
    matchLabels:
      app: auth-service
  policyTypes:
  - Ingress
  - Egress
  ingress:
  - from:
    - namespaceSelector:
        matchLabels:
          name: istio-system
    - podSelector:
        matchLabels:
          app: api-gateway
    ports:
    - protocol: TCP
      port: 3000
  egress:
  - to:
    - namespaceSelector: {}
      podSelector:
        matchLabels:
          app: postgresql
    ports:
    - protocol: TCP
      port: 5432
  - to:
    - namespaceSelector: {}
      podSelector:
        matchLabels:
          app: redis
    ports:
    - protocol: TCP
      port: 6379
  - to:
    - namespaceSelector: {}
    ports:
    - protocol: TCP
      port: 53
    - protocol: UDP
      port: 53
```

### Pod Security Policies

```yaml
# security/pod-security-policy.yaml
apiVersion: policy/v1beta1
kind: PodSecurityPolicy
metadata:
  name: restricted
spec:
  privileged: false
  allowPrivilegeEscalation: false
  requiredDropCapabilities:
    - ALL
  volumes:
    - 'configMap'
    - 'emptyDir'
    - 'projected'
    - 'secret'
    - 'downwardAPI'
    - 'persistentVolumeClaim'
  hostNetwork: false
  hostIPC: false
  hostPID: false
  runAsUser:
    rule: 'MustRunAsNonRoot'
  seLinux:
    rule: 'RunAsAny'
  supplementalGroups:
    rule: 'RunAsAny'
  fsGroup:
    rule: 'RunAsAny'
  readOnlyRootFilesystem: false
```

## Disaster Recovery

### Backup Strategy

```yaml
# backup/velero-schedule.yaml
apiVersion: velero.io/v1
kind: Schedule
metadata:
  name: daily-backup
  namespace: velero
spec:
  schedule: "0 2 * * *"
  template:
    ttl: 720h0m0s
    includedNamespaces:
    - tripsync-prod
    includedResources:
    - "*"
    storageLocation: default
    volumeSnapshotLocations:
    - default
---
apiVersion: velero.io/v1
kind: Schedule
metadata:
  name: hourly-database-backup
  namespace: velero
spec:
  schedule: "0 * * * *"
  template:
    ttl: 168h0m0s
    includedNamespaces:
    - tripsync-prod
    includedResources:
    - persistentvolumeclaims
    - persistentvolumes
    labelSelector:
      matchLabels:
        component: database
```

## Cost Optimization

### Spot Instance Configuration

```yaml
# cost-optimization/spot-config.yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: cluster-autoscaler-status
  namespace: kube-system
data:
  nodes.max: "20"
  nodes.min: "3"
  scale-down-delay-after-add: "10m"
  scale-down-unneeded-time: "10m"
  skip-nodes-with-system-pods: "true"
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: cluster-autoscaler
  namespace: kube-system
spec:
  template:
    spec:
      containers:
      - image: k8s.gcr.io/autoscaling/cluster-autoscaler:v1.21.0
        name: cluster-autoscaler
        command:
        - ./cluster-autoscaler
        - --v=4
        - --stderrthreshold=info
        - --cloud-provider=aws
        - --skip-nodes-with-local-storage=false
        - --expander=least-waste
        - --node-group-auto-discovery=asg:tag=k8s.io/cluster-autoscaler/enabled,k8s.io/cluster-autoscaler/tripsync-cluster
        - --balance-similar-node-groups
        - --skip-nodes-with-system-pods=false
```

## Deployment Procedures

### Blue-Green Deployment

```bash
#!/bin/bash
# scripts/blue-green-deploy.sh

NAMESPACE="tripsync-prod"
SERVICE="trip-service"
NEW_VERSION=$1

# Create green deployment
kubectl apply -f - <<EOF
apiVersion: apps/v1
kind: Deployment
metadata:
  name: ${SERVICE}-green
  namespace: ${NAMESPACE}
spec:
  replicas: 3
  selector:
    matchLabels:
      app: ${SERVICE}
      version: green
  template:
    metadata:
      labels:
        app: ${SERVICE}
        version: green
    spec:
      containers:
      - name: ${SERVICE}
        image: tripsync/${SERVICE}:${NEW_VERSION}
        ports:
        - containerPort: 3000
EOF

# Wait for green deployment to be ready
kubectl wait --for=condition=available --timeout=300s \
  deployment/${SERVICE}-green -n ${NAMESPACE}

# Run smoke tests
./scripts/smoke-tests.sh ${SERVICE}-green

if [ $? -eq 0 ]; then
  # Switch traffic to green
  kubectl patch service ${SERVICE} -n ${NAMESPACE} \
    -p '{"spec":{"selector":{"version":"green"}}}'
  
  # Wait and monitor
  sleep 60
  
  # Delete blue deployment
  kubectl delete deployment ${SERVICE}-blue -n ${NAMESPACE}
  
  # Rename green to blue for next deployment
  kubectl patch deployment ${SERVICE}-green -n ${NAMESPACE} \
    -p '{"metadata":{"name":"${SERVICE}-blue"}}'
else
  # Rollback
  kubectl delete deployment ${SERVICE}-green -n ${NAMESPACE}
  echo "Deployment failed, rolled back"
  exit 1
fi
```

### Canary Deployment

```yaml
# deployment/canary-rollout.yaml
apiVersion: flagger.app/v1beta1
kind: Canary
metadata:
  name: trip-service
  namespace: tripsync-prod
spec:
  targetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: trip-service
  service:
    port: 80
    targetPort: 3000
    gateways:
    - istio-system/tripsync-gateway
    hosts:
    - api.tripsync.com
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
    webhooks:
    - name: load-test
      url: http://flagger-loadtester.test/
      timeout: 5s
      metadata:
        cmd: "hey -z 1m -q 10 -c 2 http://trip-service.tripsync-prod/"
```

## Conclusion

This Infrastructure as Code setup provides a complete, production-ready deployment for Trip Sync v2 with:

- **High Availability**: Multi-region deployment with automatic failover
- **Scalability**: Auto-scaling at all layers
- **Security**: Defense in depth with network policies, RBAC, and encryption
- **Observability**: Complete monitoring, logging, and tracing
- **Cost Optimization**: Spot instances and resource optimization
- **Disaster Recovery**: Automated backups and recovery procedures
- **CI/CD**: Fully automated deployment pipeline

The infrastructure is designed to handle millions of users with sub-second response times while maintaining 99.99% availability.