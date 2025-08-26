# DevOps & CI/CD Pipeline Architecture

## Overview

The DevOps & CI/CD Pipeline Architecture provides comprehensive automation for building, testing, and deploying Trip Sync v2 across all platforms. This includes mobile app releases, web deployments, backend services, infrastructure as code, and monitoring systems.

## Technology Stack

### CI/CD Platform
- **Version Control**: GitHub with branch protection
- **CI/CD**: GitHub Actions for automation
- **Mobile CI/CD**: EAS Build & Submit for React Native
- **Container Registry**: GitHub Container Registry / Docker Hub
- **Artifact Storage**: GitHub Packages / S3
- **Secret Management**: GitHub Secrets / HashiCorp Vault

### Infrastructure
- **IaC**: Terraform for infrastructure
- **Container Orchestration**: Kubernetes (EKS/GKE)
- **Service Mesh**: Istio for microservices
- **Configuration**: Helm charts for K8s
- **Monitoring**: Prometheus + Grafana
- **Logging**: ELK Stack (Elasticsearch, Logstash, Kibana)

### Deployment Targets
- **Web**: Vercel for Next.js apps
- **Mobile**: App Store & Google Play
- **Backend**: Kubernetes clusters
- **Edge**: Cloudflare Workers
- **Database**: Supabase managed service

## Repository Structure

```
trip-sync-v2/
├── .github/
│   ├── workflows/
│   │   ├── mobile-ci.yml
│   │   ├── web-ci.yml
│   │   ├── backend-ci.yml
│   │   ├── release.yml
│   │   └── security-scan.yml
│   ├── dependabot.yml
│   └── CODEOWNERS
├── infrastructure/
│   ├── terraform/
│   │   ├── environments/
│   │   │   ├── dev/
│   │   │   ├── staging/
│   │   │   └── production/
│   │   └── modules/
│   ├── kubernetes/
│   │   ├── base/
│   │   ├── overlays/
│   │   └── helm/
│   └── scripts/
├── mobile/
├── web/
├── backend/
└── packages/
```

## CI/CD Pipelines

### Mobile App Pipeline

#### GitHub Actions Workflow
```yaml
# .github/workflows/mobile-ci.yml
name: Mobile CI/CD

on:
  push:
    branches: [main, develop]
    paths:
      - 'mobile/**'
      - '.github/workflows/mobile-ci.yml'
  pull_request:
    branches: [main, develop]
    paths:
      - 'mobile/**'

jobs:
  quality:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '18'
          cache: 'pnpm'
      
      - name: Install dependencies
        run: pnpm install --frozen-lockfile
      
      - name: Lint
        run: pnpm run lint
        working-directory: mobile
      
      - name: Type check
        run: pnpm run type-check
        working-directory: mobile
      
      - name: Test
        run: pnpm run test:ci
        working-directory: mobile
      
      - name: Upload coverage
        uses: codecov/codecov-action@v3
        with:
          files: ./mobile/coverage/lcov.info
  
  security:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Run Snyk Security Scan
        uses: snyk/actions/node@master
        env:
          SNYK_TOKEN: ${{ secrets.SNYK_TOKEN }}
        with:
          args: --severity-threshold=high
      
      - name: Run Semgrep
        uses: returntocorp/semgrep-action@v1
        with:
          config: >-
            p/security-audit
            p/react-native
  
  build-preview:
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    needs: [quality, security]
    steps:
      - uses: actions/checkout@v4
      
      - name: Setup EAS
        uses: expo/expo-github-action@v8
        with:
          eas-version: latest
          token: ${{ secrets.EXPO_TOKEN }}
      
      - name: Install dependencies
        run: pnpm install --frozen-lockfile
      
      - name: Build preview
        run: eas build --platform all --profile preview --non-interactive
        working-directory: mobile
      
      - name: Comment PR
        uses: actions/github-script@v7
        with:
          script: |
            github.rest.issues.createComment({
              issue_number: context.issue.number,
              owner: context.repo.owner,
              repo: context.repo.repo,
              body: '📱 Preview builds are ready!\n\nDownload: [iOS](link) | [Android](link)'
            })
  
  deploy-staging:
    if: github.ref == 'refs/heads/develop'
    runs-on: ubuntu-latest
    needs: [quality, security]
    steps:
      - uses: actions/checkout@v4
      
      - name: Setup EAS
        uses: expo/expo-github-action@v8
        with:
          eas-version: latest
          token: ${{ secrets.EXPO_TOKEN }}
      
      - name: Build staging
        run: |
          eas build --platform all \
            --profile staging \
            --non-interactive \
            --auto-submit
        working-directory: mobile
  
  deploy-production:
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    needs: [quality, security]
    environment: production
    steps:
      - uses: actions/checkout@v4
      
      - name: Setup EAS
        uses: expo/expo-github-action@v8
        with:
          eas-version: latest
          token: ${{ secrets.EXPO_TOKEN }}
      
      - name: Build production
        run: |
          eas build --platform all \
            --profile production \
            --non-interactive
        working-directory: mobile
      
      - name: Submit to stores
        run: |
          eas submit --platform all \
            --profile production \
            --non-interactive
        working-directory: mobile
```

### Web Application Pipeline

```yaml
# .github/workflows/web-ci.yml
name: Web CI/CD

on:
  push:
    branches: [main, develop]
    paths:
      - 'web/**'
      - 'packages/**'
  pull_request:
    branches: [main, develop]

jobs:
  test:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        node-version: [18, 20]
    steps:
      - uses: actions/checkout@v4
      
      - name: Use Node.js ${{ matrix.node-version }}
        uses: actions/setup-node@v4
        with:
          node-version: ${{ matrix.node-version }}
          cache: 'pnpm'
      
      - name: Install dependencies
        run: pnpm install --frozen-lockfile
      
      - name: Lint and format
        run: |
          pnpm run lint
          pnpm run format:check
        working-directory: web
      
      - name: Type check
        run: pnpm run type-check
        working-directory: web
      
      - name: Unit tests
        run: pnpm run test:unit
        working-directory: web
      
      - name: Build
        run: pnpm run build
        working-directory: web
        env:
          NEXT_PUBLIC_API_URL: ${{ secrets.API_URL }}
      
      - name: E2E tests
        run: pnpm run test:e2e
        working-directory: web
      
      - name: Lighthouse CI
        uses: treosh/lighthouse-ci-action@v10
        with:
          urls: |
            http://localhost:3000
            http://localhost:3000/trips
            http://localhost:3000/explore
          uploadArtifacts: true
          temporaryPublicStorage: true
  
  deploy-preview:
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    needs: test
    steps:
      - uses: actions/checkout@v4
      
      - name: Deploy to Vercel Preview
        uses: amondnet/vercel-action@v25
        with:
          vercel-token: ${{ secrets.VERCEL_TOKEN }}
          vercel-org-id: ${{ secrets.VERCEL_ORG_ID }}
          vercel-project-id: ${{ secrets.VERCEL_PROJECT_ID }}
          scope: ${{ secrets.VERCEL_SCOPE }}
  
  deploy-production:
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    needs: test
    environment: production
    steps:
      - uses: actions/checkout@v4
      
      - name: Deploy to Vercel Production
        uses: amondnet/vercel-action@v25
        with:
          vercel-token: ${{ secrets.VERCEL_TOKEN }}
          vercel-org-id: ${{ secrets.VERCEL_ORG_ID }}
          vercel-project-id: ${{ secrets.VERCEL_PROJECT_ID }}
          vercel-args: '--prod'
          scope: ${{ secrets.VERCEL_SCOPE }}
```

### Backend Services Pipeline

```yaml
# .github/workflows/backend-ci.yml
name: Backend CI/CD

on:
  push:
    branches: [main, develop]
    paths:
      - 'backend/**'
      - 'packages/**'
      - 'infrastructure/kubernetes/**'

jobs:
  test:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:14
        env:
          POSTGRES_PASSWORD: postgres
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
      redis:
        image: redis:7
        options: >-
          --health-cmd "redis-cli ping"
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
    
    steps:
      - uses: actions/checkout@v4
      
      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '18'
          cache: 'pnpm'
      
      - name: Install dependencies
        run: pnpm install --frozen-lockfile
      
      - name: Run migrations
        run: pnpm run db:migrate
        working-directory: backend
        env:
          DATABASE_URL: postgresql://postgres:postgres@localhost:5432/test
      
      - name: Run tests
        run: pnpm run test:ci
        working-directory: backend
        env:
          DATABASE_URL: postgresql://postgres:postgres@localhost:5432/test
          REDIS_URL: redis://localhost:6379
      
      - name: API tests
        run: pnpm run test:api
        working-directory: backend
  
  build:
    runs-on: ubuntu-latest
    needs: test
    steps:
      - uses: actions/checkout@v4
      
      - name: Set up Docker Buildx
        uses: docker/setup-buildx-action@v3
      
      - name: Log in to GitHub Container Registry
        uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      
      - name: Build and push Docker image
        uses: docker/build-push-action@v5
        with:
          context: ./backend
          platforms: linux/amd64,linux/arm64
          push: true
          tags: |
            ghcr.io/${{ github.repository }}/api:latest
            ghcr.io/${{ github.repository }}/api:${{ github.sha }}
          cache-from: type=gha
          cache-to: type=gha,mode=max
  
  deploy:
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    needs: build
    environment: production
    steps:
      - uses: actions/checkout@v4
      
      - name: Configure AWS credentials
        uses: aws-actions/configure-aws-credentials@v4
        with:
          aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}
          aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
          aws-region: us-east-1
      
      - name: Update kubeconfig
        run: |
          aws eks update-kubeconfig \
            --name trip-sync-cluster \
            --region us-east-1
      
      - name: Deploy to Kubernetes
        run: |
          kubectl set image deployment/api \
            api=ghcr.io/${{ github.repository }}/api:${{ github.sha }} \
            -n production
          
          kubectl rollout status deployment/api -n production
```

## Infrastructure as Code

### Terraform Configuration

```hcl
# infrastructure/terraform/modules/eks/main.tf
module "eks" {
  source  = "terraform-aws-modules/eks/aws"
  version = "~> 19.0"

  cluster_name    = "trip-sync-${var.environment}"
  cluster_version = "1.28"

  vpc_id     = var.vpc_id
  subnet_ids = var.private_subnet_ids

  # Cluster access
  cluster_endpoint_public_access  = true
  cluster_endpoint_private_access = true

  # Add-ons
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

  # Node groups
  eks_managed_node_groups = {
    general = {
      desired_size = 3
      min_size     = 2
      max_size     = 10

      instance_types = ["t3.medium"]
      capacity_type  = "SPOT"

      labels = {
        Environment = var.environment
        Type        = "general"
      }

      taints = []
    }

    compute = {
      desired_size = 2
      min_size     = 1
      max_size     = 5

      instance_types = ["c5.xlarge"]
      capacity_type  = "ON_DEMAND"

      labels = {
        Environment = var.environment
        Type        = "compute"
      }

      taints = [
        {
          key    = "compute"
          value  = "true"
          effect = "NO_SCHEDULE"
        }
      ]
    }
  }

  # IRSA
  enable_irsa = true

  # Security groups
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

  tags = {
    Environment = var.environment
    Terraform   = "true"
    Project     = "trip-sync"
  }
}

# Cluster autoscaler
module "cluster_autoscaler_irsa" {
  source  = "terraform-aws-modules/iam/aws//modules/iam-role-for-service-accounts-eks"
  version = "~> 5.0"

  role_name = "cluster-autoscaler-${var.environment}"

  attach_cluster_autoscaler_policy = true
  cluster_autoscaler_cluster_ids   = [module.eks.cluster_name]

  oidc_providers = {
    main = {
      provider_arn               = module.eks.oidc_provider_arn
      namespace_service_accounts = ["kube-system:cluster-autoscaler"]
    }
  }
}
```

### Kubernetes Manifests

```yaml
# infrastructure/kubernetes/base/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api
  labels:
    app: api
    version: v1
spec:
  replicas: 3
  selector:
    matchLabels:
      app: api
  template:
    metadata:
      labels:
        app: api
        version: v1
      annotations:
        prometheus.io/scrape: "true"
        prometheus.io/port: "3000"
        prometheus.io/path: "/metrics"
    spec:
      serviceAccountName: api
      containers:
      - name: api
        image: ghcr.io/trip-sync/api:latest
        ports:
        - containerPort: 3000
          name: http
        env:
        - name: NODE_ENV
          value: production
        - name: DATABASE_URL
          valueFrom:
            secretKeyRef:
              name: api-secrets
              key: database-url
        - name: REDIS_URL
          valueFrom:
            secretKeyRef:
              name: api-secrets
              key: redis-url
        resources:
          requests:
            memory: "256Mi"
            cpu: "100m"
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
        lifecycle:
          preStop:
            exec:
              command: ["/bin/sh", "-c", "sleep 15"]
---
apiVersion: v1
kind: Service
metadata:
  name: api
  labels:
    app: api
spec:
  type: ClusterIP
  ports:
  - port: 80
    targetPort: 3000
    protocol: TCP
    name: http
  selector:
    app: api
---
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: api
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: api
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
  behavior:
    scaleUp:
      stabilizationWindowSeconds: 0
      policies:
      - type: Percent
        value: 100
        periodSeconds: 30
    scaleDown:
      stabilizationWindowSeconds: 300
      policies:
      - type: Percent
        value: 50
        periodSeconds: 60
```

### Helm Charts

```yaml
# infrastructure/kubernetes/helm/api/values.yaml
replicaCount: 3

image:
  repository: ghcr.io/trip-sync/api
  pullPolicy: IfNotPresent
  tag: ""

serviceAccount:
  create: true
  annotations: {}
  name: ""

service:
  type: ClusterIP
  port: 80

ingress:
  enabled: true
  className: nginx
  annotations:
    cert-manager.io/cluster-issuer: "letsencrypt-prod"
    nginx.ingress.kubernetes.io/rate-limit: "100"
  hosts:
    - host: api.tripsync.com
      paths:
        - path: /
          pathType: Prefix
  tls:
    - secretName: api-tls
      hosts:
        - api.tripsync.com

resources:
  limits:
    cpu: 500m
    memory: 512Mi
  requests:
    cpu: 100m
    memory: 256Mi

autoscaling:
  enabled: true
  minReplicas: 3
  maxReplicas: 20
  targetCPUUtilizationPercentage: 70
  targetMemoryUtilizationPercentage: 80

env:
  - name: NODE_ENV
    value: production
  - name: LOG_LEVEL
    value: info

secrets:
  - name: DATABASE_URL
    key: database-url
    secret: api-secrets
  - name: REDIS_URL
    key: redis-url
    secret: api-secrets

healthCheck:
  liveness:
    path: /health
    initialDelaySeconds: 30
    periodSeconds: 10
  readiness:
    path: /ready
    initialDelaySeconds: 5
    periodSeconds: 5

metrics:
  enabled: true
  path: /metrics
  port: 3000
```

## Monitoring & Observability

### Prometheus Configuration

```yaml
# infrastructure/monitoring/prometheus-values.yaml
prometheus:
  prometheusSpec:
    storageSpec:
      volumeClaimTemplate:
        spec:
          storageClassName: gp3
          accessModes: ["ReadWriteOnce"]
          resources:
            requests:
              storage: 50Gi
    
    retention: 30d
    retentionSize: "45GB"
    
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

alertmanager:
  config:
    global:
      resolve_timeout: 5m
      slack_api_url: $SLACK_WEBHOOK_URL
    
    route:
      group_by: ['alertname', 'cluster', 'service']
      group_wait: 10s
      group_interval: 10s
      repeat_interval: 12h
      receiver: 'default'
      routes:
      - match:
          severity: critical
        receiver: pagerduty
      - match:
          severity: warning
        receiver: slack
    
    receivers:
    - name: 'default'
      slack_configs:
      - channel: '#alerts'
        title: 'Alert: {{ .GroupLabels.alertname }}'
        text: '{{ range .Alerts }}{{ .Annotations.summary }}\n{{ end }}'
    
    - name: 'pagerduty'
      pagerduty_configs:
      - service_key: $PAGERDUTY_KEY
        description: '{{ .GroupLabels.alertname }}'
```

### Grafana Dashboards

```json
// infrastructure/monitoring/dashboards/api-dashboard.json
{
  "dashboard": {
    "title": "API Performance Dashboard",
    "panels": [
      {
        "title": "Request Rate",
        "targets": [
          {
            "expr": "sum(rate(http_requests_total[5m])) by (method, route)"
          }
        ],
        "type": "graph"
      },
      {
        "title": "Response Time",
        "targets": [
          {
            "expr": "histogram_quantile(0.95, sum(rate(http_request_duration_seconds_bucket[5m])) by (le, route))"
          }
        ],
        "type": "graph"
      },
      {
        "title": "Error Rate",
        "targets": [
          {
            "expr": "sum(rate(http_requests_total{status=~\"5..\"}[5m])) by (route)"
          }
        ],
        "type": "graph"
      },
      {
        "title": "Database Connections",
        "targets": [
          {
            "expr": "pg_stat_database_numbackends{datname=\"tripsync\"}"
          }
        ],
        "type": "graph"
      }
    ]
  }
}
```

## Security Scanning

### Security Pipeline

```yaml
# .github/workflows/security-scan.yml
name: Security Scan

on:
  schedule:
    - cron: '0 0 * * *'  # Daily at midnight
  push:
    branches: [main]

jobs:
  trivy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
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
  
  container-scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Run Trivy on containers
        uses: aquasecurity/trivy-action@master
        with:
          image-ref: 'ghcr.io/${{ github.repository }}/api:latest'
          format: 'sarif'
          output: 'container-results.sarif'
      
      - name: Upload results
        uses: github/codeql-action/upload-sarif@v2
        with:
          sarif_file: 'container-results.sarif'
  
  dependency-check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Run OWASP Dependency Check
        uses: dependency-check/Dependency-Check_Action@main
        with:
          project: 'trip-sync'
          path: '.'
          format: 'HTML'
      
      - name: Upload results
        uses: actions/upload-artifact@v3
        with:
          name: dependency-check-report
          path: reports/
```

## Deployment Strategies

### Blue-Green Deployment

```yaml
# infrastructure/kubernetes/blue-green/deployment.yaml
apiVersion: v1
kind: Service
metadata:
  name: api
spec:
  selector:
    app: api
    version: green  # Switch between blue/green
  ports:
  - port: 80
    targetPort: 3000
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api-blue
spec:
  replicas: 3
  selector:
    matchLabels:
      app: api
      version: blue
  template:
    metadata:
      labels:
        app: api
        version: blue
    spec:
      containers:
      - name: api
        image: ghcr.io/trip-sync/api:stable
        ports:
        - containerPort: 3000
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api-green
spec:
  replicas: 3
  selector:
    matchLabels:
      app: api
      version: green
  template:
    metadata:
      labels:
        app: api
        version: green
    spec:
      containers:
      - name: api
        image: ghcr.io/trip-sync/api:latest
        ports:
        - containerPort: 3000
```

### Canary Deployment

```yaml
# infrastructure/kubernetes/canary/virtual-service.yaml
apiVersion: networking.istio.io/v1beta1
kind: VirtualService
metadata:
  name: api
spec:
  hosts:
  - api.tripsync.com
  http:
  - match:
    - headers:
        canary:
          exact: "true"
    route:
    - destination:
        host: api
        subset: canary
      weight: 100
  - route:
    - destination:
        host: api
        subset: stable
      weight: 90
    - destination:
        host: api
        subset: canary
      weight: 10
---
apiVersion: networking.istio.io/v1beta1
kind: DestinationRule
metadata:
  name: api
spec:
  host: api
  subsets:
  - name: stable
    labels:
      version: stable
  - name: canary
    labels:
      version: canary
```

## Rollback Procedures

### Automated Rollback

```bash
#!/bin/bash
# infrastructure/scripts/rollback.sh

set -e

ENVIRONMENT=$1
SERVICE=$2
VERSION=$3

if [ -z "$ENVIRONMENT" ] || [ -z "$SERVICE" ] || [ -z "$VERSION" ]; then
  echo "Usage: ./rollback.sh <environment> <service> <version>"
  exit 1
fi

echo "Rolling back $SERVICE to version $VERSION in $ENVIRONMENT"

# Set kubectl context
kubectl config use-context "trip-sync-$ENVIRONMENT"

# Get current deployment
CURRENT_IMAGE=$(kubectl get deployment $SERVICE -n $ENVIRONMENT -o jsonpath='{.spec.template.spec.containers[0].image}')
echo "Current image: $CURRENT_IMAGE"

# Rollback to specific version
kubectl set image deployment/$SERVICE \
  $SERVICE=ghcr.io/trip-sync/$SERVICE:$VERSION \
  -n $ENVIRONMENT

# Wait for rollout to complete
kubectl rollout status deployment/$SERVICE -n $ENVIRONMENT

# Verify health
for i in {1..30}; do
  if kubectl exec -n $ENVIRONMENT \
    $(kubectl get pod -n $ENVIRONMENT -l app=$SERVICE -o jsonpath='{.items[0].metadata.name}') \
    -- curl -f http://localhost:3000/health; then
    echo "Health check passed"
    break
  fi
  echo "Waiting for health check... ($i/30)"
  sleep 10
done

echo "Rollback completed successfully"
```

## Performance Testing

### Load Testing Pipeline

```yaml
# .github/workflows/load-test.yml
name: Load Testing

on:
  schedule:
    - cron: '0 2 * * *'  # Daily at 2 AM
  workflow_dispatch:

jobs:
  load-test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Run k6 load test
        uses: grafana/k6-action@v0.3.0
        with:
          filename: tests/load/api-test.js
          flags: --out cloud
        env:
          K6_CLOUD_TOKEN: ${{ secrets.K6_CLOUD_TOKEN }}
      
      - name: Analyze results
        run: |
          # Check if performance thresholds were met
          if [ "${{ steps.k6.outputs.failed }}" == "true" ]; then
            echo "Performance test failed!"
            exit 1
          fi
```

### K6 Load Test Script

```javascript
// tests/load/api-test.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate } from 'k6/metrics';

const errorRate = new Rate('errors');

export const options = {
  stages: [
    { duration: '2m', target: 100 },  // Ramp up
    { duration: '5m', target: 100 },  // Stay at 100 users
    { duration: '2m', target: 200 },  // Ramp up to 200
    { duration: '5m', target: 200 },  // Stay at 200
    { duration: '2m', target: 0 },    // Ramp down
  ],
  thresholds: {
    http_req_duration: ['p(95)<500'],  // 95% of requests under 500ms
    errors: ['rate<0.01'],              // Error rate under 1%
  },
};

export default function () {
  const BASE_URL = 'https://api.tripsync.com';
  
  // Test endpoints
  const responses = http.batch([
    ['GET', `${BASE_URL}/health`],
    ['GET', `${BASE_URL}/api/trips`],
    ['GET', `${BASE_URL}/api/users/profile`],
  ]);
  
  responses.forEach(response => {
    const success = check(response, {
      'status is 200': (r) => r.status === 200,
      'response time < 500ms': (r) => r.timings.duration < 500,
    });
    
    errorRate.add(!success);
  });
  
  sleep(1);
}
```

## Disaster Recovery

### Backup Strategy

```yaml
# infrastructure/kubernetes/backup/velero.yaml
apiVersion: velero.io/v1
kind: Schedule
metadata:
  name: daily-backup
  namespace: velero
spec:
  schedule: "0 2 * * *"  # Daily at 2 AM
  template:
    includedNamespaces:
    - production
    - staging
    excludedResources:
    - events
    - events.events.k8s.io
    ttl: 720h  # 30 days
    storageLocation: default
    volumeSnapshotLocations:
    - default
---
apiVersion: velero.io/v1
kind: BackupStorageLocation
metadata:
  name: default
  namespace: velero
spec:
  provider: aws
  objectStorage:
    bucket: trip-sync-backups
    prefix: velero
  config:
    region: us-east-1
```

### Database Backup

```bash
#!/bin/bash
# infrastructure/scripts/backup-database.sh

set -e

# Configuration
DB_HOST="db.tripsync.com"
DB_NAME="tripsync"
BACKUP_BUCKET="s3://trip-sync-backups/database"
DATE=$(date +%Y%m%d_%H%M%S)

# Create backup
echo "Starting database backup..."
pg_dump \
  -h $DB_HOST \
  -d $DB_NAME \
  -U postgres \
  --format=custom \
  --no-owner \
  --no-acl \
  > backup_$DATE.dump

# Compress backup
gzip backup_$DATE.dump

# Upload to S3
aws s3 cp backup_$DATE.dump.gz $BACKUP_BUCKET/

# Clean up local file
rm backup_$DATE.dump.gz

# Delete old backups (keep last 30 days)
aws s3 ls $BACKUP_BUCKET/ | \
  awk '{print $4}' | \
  sort -r | \
  tail -n +31 | \
  xargs -I {} aws s3 rm $BACKUP_BUCKET/{}

echo "Backup completed: backup_$DATE.dump.gz"
```

## Cost Optimization

### Spot Instance Configuration

```yaml
# infrastructure/terraform/modules/eks/spot-config.tf
resource "aws_ec2_fleet" "spot_fleet" {
  launch_template_config {
    launch_template_specification {
      launch_template_id = aws_launch_template.spot_nodes.id
      version            = "$Latest"
    }

    override {
      instance_type = "t3.medium"
      max_price     = "0.05"
    }

    override {
      instance_type = "t3a.medium"
      max_price     = "0.045"
    }
  }

  target_capacity_specification {
    total_target_capacity = 10
    on_demand_target_capacity = 2
    spot_target_capacity = 8
    default_target_capacity_type = "spot"
  }

  spot_options {
    allocation_strategy = "lowest-price"
    instance_pools_to_use_count = 2
  }

  tags = {
    Name = "trip-sync-spot-fleet"
    Environment = var.environment
  }
}
```

## Documentation

### Runbook Template

```markdown
# Service: API
## Incident Response

### High Error Rate
1. Check Grafana dashboard: https://grafana.tripsync.com/d/api
2. Check recent deployments: `kubectl get deployments -n production`
3. Check logs: `kubectl logs -n production -l app=api --tail=100`
4. If caused by recent deployment, rollback: `./scripts/rollback.sh production api stable`

### Database Connection Issues
1. Check database status: `kubectl exec -n production postgres-0 -- pg_isready`
2. Check connection pool: Check metrics at `/metrics`
3. Restart if needed: `kubectl rollout restart deployment/api -n production`

### Memory Leak
1. Check memory usage: `kubectl top pods -n production -l app=api`
2. Get heap dump: `kubectl exec -n production <pod> -- kill -USR1 1`
3. Analyze with profiler
4. Scale up temporarily: `kubectl scale deployment/api --replicas=5 -n production`
```

## Next Steps

### Phase 1: Foundation (Month 1)
- Set up GitHub Actions workflows
- Configure EAS Build for mobile
- Deploy Kubernetes cluster
- Implement basic monitoring

### Phase 2: Enhancement (Month 2)
- Add security scanning
- Implement blue-green deployments
- Set up load testing
- Configure backup strategies

### Phase 3: Optimization (Month 3)
- Implement cost optimization
- Add advanced monitoring
- Set up disaster recovery
- Create runbooks

### Phase 4: Maturity (Ongoing)
- Continuous improvement
- Performance optimization
- Security hardening
- Documentation updates