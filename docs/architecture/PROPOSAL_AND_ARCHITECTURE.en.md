# Proposal & Solution Architecture: GoldPulse on AWS (EC2 + Lambda + RDS)

> **Bilingual FCAJ Workshop Proposal & Architecture Document (`en` / `vi`) — Deployment Region: `ap-southeast-1` (Asia Pacific - Singapore).**  
> Vietnamese version: [PROPOSAL_AND_ARCHITECTURE.vi.md](./PROPOSAL_AND_ARCHITECTURE.vi.md) · FCAJ Submission Summary: [FCAJ_WORKSHOP_SUMMARY.md](../summary/FCAJ_WORKSHOP_SUMMARY.md)

---

## 1. Problem Statement & Target Users

### 1.1. Real-World Context & Target Audience
- **Context**: In Vietnam, domestic **Gold** prices (SJC, DOJI, PNJ, Bao Tin Minh Chau, global XAU/USD) and **Coffee** prices (Central Highlands: Dak Lak, Dak Nong, Gia Lai, Lam Dong; London ICE Robusta & New York ICE Arabica) fluctuate continuously throughout the day. Market data is fragmented across disparate websites, APIs, and RSS feeds without normalized history, real-time alerts, portfolio P&L valuation, or AI sentiment attribution.
- **Target Users**:
  1. **Retail Gold & Commodity Investors**: Track live domestic vs. global spreads, convert units (tael/chi/kg/ton), evaluate portfolio P&L, and receive smart price alerts.
  2. **Central Highlands Coffee Farmers & Traders**: Monitor provincial green-bean prices against ICE futures and inspect 7/14/30-day quantitative AI forecasts.
  3. **System Administrators (Admin/Ops)**: Monitor multi-source crawler health, receive automated failure alarms, and manage RBAC user access.

### 1.2. Cloud Engineering Challenges
1. **24/7 Stateful Realtime Streaming (SSE)**: The platform broadcasts live market ticks via **Server-Sent Events** (`/api/prices/stream`), requiring persistent compute with an unbuffered reverse proxy rather than short-lived serverless timeouts.
2. **Decoupling 6 Scheduled Jobs (Event-Driven Architecture)**: Six recurring cron workloads (gold crawl, coffee crawl, news & AI sentiment crawl, morning/evening market digests, and daily OHLC retention rollup) were previously tied to `vercel.json` and needed managed event-driven scheduling with retries and Dead-Letter Queue protection.
3. **Security & Secrets Governance**: Isolate PostgreSQL strictly inside **Private Subnets** with zero Internet exposure, eliminate SSH port 22, and remove all hardcoded credentials from source code and Git.
4. **Centralized Observability & Cost Efficiency**: Aggregate application and cron logs into a single platform with automated incident alerting while keeping total operating costs accessible for students/SMEs (Free Tier friendly, avoiding expensive NAT Gateway and ALB overhead).

---

## 2. Objectives, Scope & Success Criteria (KPIs)

### 2.1. Objectives & Scope
- Deploy **GoldPulse** end-to-end in AWS Region **`ap-southeast-1` (Singapore)** using **4 modular AWS CloudFormation Stacks** (100% reproducible and teardown-safe).
- Integrate **10 core AWS workload services** (+ **AWS IAM** for least-privilege roles, 11 service blocks on the diagram): **Amazon VPC, Amazon EC2 (Elastic IP), Amazon ECR, Amazon RDS for PostgreSQL 16.16, AWS Lambda, Amazon EventBridge Scheduler, Amazon SQS (DLQ), AWS Systems Manager (Parameter Store & Session Manager), Amazon CloudWatch, Amazon SNS**, and **AWS IAM**.
- Maintain **100% parity between Production and the Architecture Diagram**, aligned with all 5 graded pillars of the **AWS Well-Architected Framework**.

### 2.2. Success Criteria (KPIs)

| Category | Measurable Target | Verification Method |
|---|---|---|
| **Availability & Health** | `GET /api/health` returns HTTP `200`, `database: "up"`, latency `< 200ms` | `curl` via SSM Session Manager & Public Elastic IP |
| **Realtime SSE Delivery** | `/api/prices/stream` emits immediate `event: snapshot` with zero Nginx buffering | `curl -N -H "Accept: text/event-stream"` & live web dashboard |
| **Event-Driven Cron** | All **6/6 EventBridge Schedules** `ENABLED`, invoking Lambda cleanly (`statusCode: 200`) | AWS EventBridge Console + CloudWatch Logs Insights |
| **Security Posture** | `0` SSH port 22 open; RDS `PubliclyAccessible: false`; `0` hardcoded secrets; `100%` unauthenticated `/api/cron/*` rejected (`401`) | AWS Console Security Groups / RDS / SSM + Negative Security Tests (`401`, `FORBIDDEN_PATH`) |
| **Observability & Alerting** | **3/3 CloudWatch Alarms** active; fault injection delivers **Amazon SNS** email in `< 5 minutes` | Controlled `FORBIDDEN_PATH` test + Alarm History & SNS Email evidence |
| **Cost Efficiency** | On-Demand `≤ $40/month` (actual **\$37.27/month**), `> 70%` savings vs. ALB + NAT Gateway baseline; `~$0.00–$3.65/month` Free Tier | Public **AWS Pricing Calculator** link + zero leftover resources after Clean-up |
| **Reproducibility (IaC)** | Full deploy & clean teardown across 4 CloudFormation stacks without manual drift | 4 YAML templates + Vitest IaC consistency tests (`aws-infrastructure.test.ts`) |

---

## 3. Detailed Architecture & Data Flow

![GoldPulse AWS Production Architecture (ap-southeast-1 — EC2 + Lambda + Private RDS)](../../screenshots/architecture-diagram.jpg)

> *Note*: This architecture diagram was self-drawn in **draw.io** using official **AWS Architecture Icons**, explicitly numbering data flows `(1) → (10)` with 100% parity to the 4 deployed CloudFormation stacks.

### 3.1. Infrastructure Building Blocks
1. **AWS Cloud (`ap-southeast-1`) → Custom VPC (`10.0.0.0/16`) spanning 2 Availability Zones (`ap-southeast-1a`, `ap-southeast-1b`)**:
   - **Internet Gateway (`goldpulse-prod-igw`)**: Provides public ingress/egress exclusively for Public Subnets.
   - **Public Subnets (`10.0.1.0/24` AZ1, `10.0.2.0/24` AZ2 — Multi-AZ Ready)**: Hosts **Amazon EC2** (`t3.micro`: 2 vCPU, 1 GiB RAM + 2 GB Swap + Elastic IP) running **Nginx Reverse Proxy** (ports `80/443`, no port `22`) and **Docker Next.js Standalone Container (:3000)** with an attached **IAM Instance Profile (`goldpulse-prod-ec2-profile`)**.
   - **Private Subnets (`10.0.11.0/24` AZ1, `10.0.12.0/24` AZ2 — DB Subnet Group Multi-AZ Ready)**: Isolates **Amazon RDS for PostgreSQL 16.16** (`db.t4g.micro`, 20 GB encrypted `gp3`, `PubliclyAccessible: false`, 1-day Free Tier automated backup configurable up to 7–35 days). Private Route Table has zero Internet route; `rds-sg` allows TCP `5432` exclusively from `ec2-sg`.
2. **AWS Managed & Serverless Services (Outside VPC)**:
   - **Amazon ECR (`goldpulse-web`)**: Private container registry (~90.23 MB/image), **Scan on Push**, `AES256` encryption, and **Lifecycle Policy** retaining at most **5 images**.
   - **AWS Systems Manager**: **Parameter Store** stores 9 parameters under `/goldpulse/prod/*` (5 KMS-encrypted `SecureString` secrets: `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `CRON_SECRET`, `GEMINI_API_KEY` + 4 runtime `String` configs); **Session Manager** enables zero-SSH administration.
   - **AWS IAM**: Enforces **3 dedicated Least-Privilege IAM Roles** (`goldpulse-prod-ec2-role`, `goldpulse-prod-lambda-cron-role`, `goldpulse-prod-scheduler-role`).
   - **Amazon EventBridge Scheduler**: 6 managed schedules (`crawl-gold`, `crawl-coffee`, `crawl-news`, `digest-morning`, `digest-evening`, `retention-rollup`) with `MaximumRetryAttempts: 2`.
   - **AWS Lambda (`goldpulse-prod-cron-trigger`, Node.js 20.x, 128 MB)**: Fetches & caches `CRON_SECRET` (5-minute TTL) from SSM, enforces SSRF path allowlisting (`ALLOWED = ['/api/cron/', '/api/alerts/check']`), and sends authenticated `POST /api/cron/*` requests to EC2.
   - **Amazon SQS (`goldpulse-prod-cron-dlq`)**: Dead-Letter Queue capturing failed cron invocations (14-day retention, SQS-managed SSE) after 2 retries.
   - **Amazon CloudWatch & Amazon SNS (`goldpulse-prod-ops-alerts`)**: Centralizes 2 Log Groups (`/goldpulse/prod/web`, `/aws/lambda/goldpulse-prod-cron-trigger`, 14-day retention) and **3 CloudWatch Alarms** routing incident alerts to operator email.

### 3.2. End-to-End Numbered Data Flows `(1) → (10)`
- **`(1)` Web & Realtime SSE**: `User Browser` → `Internet Gateway` → `EC2 Nginx (80/443, proxy_buffering off for /api/prices/stream)` → `Next.js Container (:3000)`.
- **`(2)` Isolated Database Access**: `EC2 Next.js Container` → `RDS PostgreSQL 16.16 (Private Subnet A, TCP 5432 SSL, SG-to-SG only)`.
- **`(3)` Event-Driven Scheduling**: `EventBridge Scheduler (6 Schedules)` → invokes `AWS Lambda (goldpulse-prod-cron-trigger)`.
- **`(4)` Secure Secret Retrieval**: `AWS Lambda` → `SSM Parameter Store (GetParameter /goldpulse/prod/CRON_SECRET with decryption)`.
- **`(5)` Authenticated Crawl Trigger**: `AWS Lambda` → `IGW` → `EC2 Nginx` → `POST /api/cron/* (Bearer CRON_SECRET)` → `EC2` crawls external market/RSS/Gemini APIs → writes to RDS & broadcasts SSE.
- **`(6)` Fault Capture (DLQ)**: Failed EventBridge/Lambda invocations after 2 retries are routed to `Amazon SQS (goldpulse-prod-cron-dlq)` and emit `DLQ Depth Metric` to CloudWatch.
- **`(7)` Container Image Pull**: `EC2` authenticates via IAM Role → pulls `goldpulse-web:latest` from `Amazon ECR`.
- **`(8)` Runtime Config & Zero-SSH Ops**: `EC2` fetches 9 parameters from `SSM Parameter Store` during `goldpulse-deploy.sh`; operators access EC2 through `SSM Session Manager`.
- **`(9)` Centralized Logging & Metrics**: `EC2 Docker (--log-driver=awslogs)` and `AWS Lambda` ship structured JSON logs and metrics to `Amazon CloudWatch` (14-day retention).
- **`(10)` Automated Incident Alerting**: `3 CloudWatch Alarms` (`EC2 StatusCheckFailed`, `Lambda Errors`, `SQS DLQ Visible Messages`) publish to `Amazon SNS (goldpulse-prod-ops-alerts)` → operator email.

---

## 4. Service Selection Rationale

| Chosen AWS Service | Alternatives Considered | Rationale (Cost / Availability / Security / Serverless vs. Managed) |
|---|---|---|
| **Amazon VPC** *(Custom 2 AZs, Public/Private Subnets)* | Default VPC (all public subnets) | Strictly isolates RDS in **Private Subnets** with no Internet route while preparing 2 AZs (`ap-southeast-1a/1b`) for DB Subnet Group requirements and future Multi-AZ scaling. |
| **Amazon EC2** *(`t3.micro` + 2 GB Swap + Nginx + Docker + EIP)* | ECS Fargate + ALB, AWS App Runner, Vercel | Persistent **SSE streaming** (`/api/prices/stream`) and in-memory Event Bus thrive on a stateful Node.js process; Nginx on EC2 avoids **~\$22/month** ALB cost and fits the **750h/month AWS Free Tier**. |
| **Amazon RDS for PostgreSQL 16.16** *(`db.t4g.micro`, Private Subnet)* | Self-managed Postgres on EC2, Amazon DynamoDB | **Managed Database** delivers automated backups, minor patching, KMS encryption, and Private Subnet isolation; relational financial/portfolio/RBAC queries fit PostgreSQL; **AWS Graviton (`t4g`)** saves ~20% cost & energy vs. `t3`. |
| **EventBridge Scheduler + AWS Lambda** *(Node.js 20, 128 MB)* | Crontab on EC2, VPC Lambda + NAT Gateway | **Serverless Event-Driven** pay-per-use (~1,860 runs/month = **\$0.00** Always Free), decouples cron workloads from EC2, provides native retry policies; running Lambda outside VPC with `CRON_SECRET` **eliminates NAT Gateway (saving ~\$32.85/month)**. |
| **Amazon SQS** *(Standard Dead-Letter Queue)* | Fire-and-forget error logs | Guarantees **Reliability**: retains failed cron events for 14 days (SSE-encrypted) after 2 retries for inspection/replay and CloudWatch alarm triggers (**\$0.00** under 1M req/month Free Tier). |
| **AWS Systems Manager** *(Parameter Store & Session Manager)* | AWS Secrets Manager (\$0.40/secret/month), SSH Bastion | Standard `SecureString` KMS-encrypted parameters cost **\$0.00/month**; Session Manager replaces SSH entirely so **port 22 remains 100% closed**. |
| **AWS IAM** *(3 Least-Privilege Roles)* | Shared wildcard role or static IAM Access Keys | Zero static AWS keys on servers; separates blast radius across `EC2`, `Lambda`, and `Scheduler` with resource-scoped ARNs. |
| **Amazon ECR** *(Private Repository)* | Docker Hub Public/Private | Native IAM auth from EC2 without Docker passwords, built-in **Scan on Push**, and **Lifecycle Policy (max 5 images)** keeping registry cost at **~\$0.05/month**. |
| **Amazon CloudWatch + Amazon SNS** | Self-hosted ELK/Prometheus on EC2 | **Managed Observability** integrating Docker `awslogs` and Lambda logs natively with Logs Insights and 3 SNS email alarms (**~\$0–\$1/month**) with zero EC2 RAM overhead. |

---

## 5. AWS Well-Architected Framework Alignment

### 5.1. Summary Across All 6 Pillars

| Pillar | Core Implementation in GoldPulse AWS | Concrete Production Evidence |
|---|---|---|
| **Operational Excellence** | **4 modular CloudFormation stacks**; scripted ECR build & EC2 rollout (`deploy-ecr.sh`, `goldpulse-deploy.sh`) & clean-up (`cleanup-aws.sh`); structured JSON logs in CloudWatch; GitHub Actions CI + Vitest infra/Lambda tests. | `infrastructure/cloudformation/01..04*.yaml`, `infrastructure/scripts/*`, `screenshots/08-cloudwatch-logs-insights.jpg` |
| **Security** | **3 Least-Privilege IAM Roles**; **Private RDS** (`PubliclyAccessible: false`, SG-to-SG port `5432`); **zero SSH port 22** (SSM Session Manager); enforced **IMDSv2**; encrypted EBS/RDS/SQS/ECR; 5 SSM `SecureString` secrets; SSRF/CSRF/Rate Limit guards. | `01-network-security.yaml`, `screenshots/01-sg-ec2.png`, `01-sg-rds.png`, `02-rds-database.jpg`, `05-ssm-parameters.jpg` |
| **Reliability** | **RDS Automated Backups** (1-day Free Tier default, parameterized up to 7–35 days); 2-AZ VPC foundation; Docker `--restart unless-stopped` + `HEALTHCHECK /api/health`; **EventBridge Retry (2 attempts) + SQS DLQ (14 days)**; **3 CloudWatch Alarms + SNS Email**; `Promise.allSettled` crawlers. | `02-database-ecr.yaml`, `04-scheduler-observability.yaml`, `screenshots/07-cloudwatch-alarms.jpg`, `08-cloudwatch-alarm-history.jpg`, `08-sns-alarm-email.jpg` |
| **Performance Efficiency** | Offloaded 6 cron jobs to **Serverless Lambda** (`AUTO_REFRESH_PRICES_INTERVAL_MS=0` on EC2); lightweight Next.js Standalone (~90 MB) + Nginx `proxy_buffering off` for SSE; 5-minute Lambda SSM secret cache; Graviton RDS + `DailyPriceRollup`. | `Dockerfile`, `infrastructure/nginx/goldpulse.conf`, `04-scheduler-observability.yaml`, `screenshots/03-ecr-images.jpg` |
| **Cost Optimization** | **\$37.27/month** On-Demand (**~\$0.00–\$3.65/month** Free Tier), **~70.4% savings** by eliminating NAT Gateway (-\$32.85) & ALB (-\$22); ECR max 5 images; 14-day CloudWatch log retention; `DailyPriceRollup`; AWS Budgets & `cleanup-aws.sh`. | [COST_ESTIMATION_AND_OPTIMIZATION.en.md](../cost/COST_ESTIMATION_AND_OPTIMIZATION.en.md), `screenshots/aws-pricing-calculator.jpg` |
| **Sustainability** *(Checklist)* | **AWS Graviton ARM64** (`db.t4g.micro`), serverless on-demand cron execution (zero idle compute), right-sized `t3.micro`, and strict log/image/data retention policies. | `02-database-ecr.yaml`, `03-compute-ec2.yaml`, `04-scheduler-observability.yaml` |

### 5.2. Detailed Technical Controls per Pillar

#### A. Operational Excellence
- **Layered IaC & Blast-Radius Isolation**: Four decoupled stacks (`01-network` → `02-data` → `03-compute` → `04-scheduler`) share outputs via `Export / Fn::ImportValue`, enabling compute or scheduler updates without touching VPC routing or RDS storage.
- **Automated Deployment & Verification**: `deploy-ecr.sh` builds `linux/amd64` with `schema.postgresql.prisma`; `goldpulse-deploy.sh` pulls runtime secrets dynamically from SSM (mode `600`, never in Git), deploys the container, and validates `/api/health`; `aws-infrastructure.test.ts` and `aws-lambda-cron.test.ts` assert IaC/doc/cron parity on every CI run.

#### B. Security (Primary Focus Pillar)
- **Strict Least-Privilege IAM**:
  - `goldpulse-prod-ec2-role`: Scoped to `AmazonSSMManagedInstanceCore`, ECR pull on `repository/goldpulse-*`, SSM read on `parameter/goldpulse/prod/*`, and CloudWatch log writes on `log-group:/goldpulse/prod/*`.
  - `goldpulse-prod-lambda-cron-role`: Scoped to **only one SSM secret** (`/goldpulse/prod/CRON_SECRET`), its own Lambda Log Group, and `sqs:SendMessage` on `CronDeadLetterQueue.Arn`.
  - `goldpulse-prod-scheduler-role`: Scoped solely to `lambda:InvokeFunction` on `CronTriggerFunction` and `sqs:SendMessage` on the DLQ.
- **Network & Host Hardening**:
  - **Private RDS**: `PubliclyAccessible: false`, zero Internet route in Private Route Table, `rds-sg` permits TCP `5432` strictly from `Ec2SecurityGroup`.
  - **Zero-SSH & IMDSv2**: `ec2-sg` exposes only `80/443` (port `22` closed); operators use **SSM Session Manager**; **IMDSv2** (`HttpTokens: required`) prevents SSRF credential theft.
- **Data & Application Security**: Encrypted EBS (`gp3`), KMS-encrypted RDS (`sslmode=require`), SQS SSE, ECR `AES256` + `ScanOnPush`, SSM `SecureString` secrets, Lambda SSRF path allowlist (`/api/cron/`, `/api/alerts/check`), `bcrypt`, `JWT HttpOnly`, Same-Origin CSRF, and Rate Limiting.

#### C. Reliability
- **Backup & Recovery**: RDS Automated Backups (`BackupRetentionPeriod` defaults to 1 day for Free Tier, configurable to 7–35 days via stack parameter) plus `UpdateReplacePolicy: Snapshot`.
- **Self-Healing & Fault Isolation**: Docker `--restart unless-stopped` + `/api/health` container healthcheck; `Promise.allSettled` across gold/coffee/news adapters prevents a single upstream outage from halting other feeds.
- **Zero Lost Scheduled Events**: EventBridge (`MaximumRetryAttempts: 2`) and Lambda both forward failures to **SQS DLQ** (14-day retention) monitored by **3 CloudWatch Alarms** firing **Amazon SNS** emails.

#### D. Performance Efficiency
- **Workload Separation**: Moving 6 scheduled jobs to **Serverless Lambda** and disabling EC2 background refresh (`AUTO_REFRESH_PRICES_INTERVAL_MS=0`) dedicates EC2 `t3.micro` capacity to web requests and SSE streams.
- **Low-Latency Delivery & Compact Data**: Next.js Standalone image (~90.23 MB), unbuffered Nginx SSE location (`proxy_buffering off`, `proxy_read_timeout 3600s`), 5-minute in-memory `CRON_SECRET` caching in Lambda, and daily `/api/cron/retention` OHLC rollup keep queries fast.

#### E. Cost Optimization
- Serverless + Free-Tier + Right-Sizing achieves **~70.4% savings** vs. a typical ALB + NAT Gateway stack (**\$37.27/month** On-Demand; **~\$0.00–\$3.65/month** Free Tier) — detailed in Section 6 and [COST_ESTIMATION_AND_OPTIMIZATION.en.md](../cost/COST_ESTIMATION_AND_OPTIMIZATION.en.md).

---

## 6. Cost Estimation Summary

> **Public AWS Pricing Calculator Estimate (`ap-southeast-1`)**: [GoldPulse AWS Workshop — \$37.27/month On-Demand (\$447.24/year, \$0.00 upfront)](https://calculator.aws/#/estimate?id=b924b1bc6c5d9fd45d6cd434011f56df9a455ddb)  
> See full per-service breakdown, workload scenarios, ~70.4% Before/After comparison, and AWS Budgets governance in **[COST_ESTIMATION_AND_OPTIMIZATION.en.md](../cost/COST_ESTIMATION_AND_OPTIMIZATION.en.md)**.

| Service Group | Deployed AWS Configuration (`ap-southeast-1`) | On-Demand (USD/mo) | Free Tier (First 12 Mo) |
|---|---|---:|---:|
| **Compute & Storage** | Amazon EC2 `t3.micro` (730h) + 20 GB EBS `gp3` + 10 GB Transfer | \$11.56 | \$0.00 |
| **Network (Public IPv4)** | Amazon VPC + 1 Elastic IP attached to EC2 (`$0.005/hr`) | \$3.65 | \$0.00 – \$3.65 |
| **Managed Database** | Amazon RDS PostgreSQL 16.16 `db.t4g.micro` (730h) + 20 GB `gp3` | \$21.01 | \$0.00 |
| **Container Registry** | Amazon ECR (`goldpulse-web`, ~0.5 GB, max 5 images) | \$0.05 | \$0.00 |
| **Serverless & Security** | Lambda (1,860 runs), EventBridge (6 rules), SQS DLQ, SSM (9 params), IAM, SNS | \$0.00 | \$0.00 |
| **Observability** | Amazon CloudWatch (2 Log Groups 14d + 3 Alarms) | \$1.00 | \$0.00 |
| **TOTAL (24/7)** | **Full Production Workload** | **\$37.27/month** | **~\$0.00 – \$3.65/month** |

---

## 7. Implementation Timeline, Risk Mitigation & Lessons Learned

### 7.1. Four-Week Delivery Timeline

| Phase | Key Activities | Deliverables |
|---|---|---|
| **Week 1** | Audit codebase; adapt `Dockerfile` (`public/`, `HEALTHCHECK`, PostgreSQL schema); add HTTP/HTTPS runtime toggles; implement Lambda Cron Trigger & unit tests. | `Dockerfile`, `infrastructure/lambda/cron-trigger/`, `aws-lambda-cron.test.ts` |
| **Week 2** | Author & deploy 4 CloudFormation Stacks (`01-network` → `04-scheduler`) in `ap-southeast-1`; configure 9 SSM Parameters; push Prisma schema to Private RDS; run E2E validation. | `infrastructure/cloudformation/01..04*.yaml`, `goldpulse.conf`, Live AWS URL |
| **Week 3** | Capture AWS Console evidence screenshots (Steps 1–7); execute failure-injection tests for CloudWatch Logs Insights, Alarm History & SNS Email; complete Pricing Calculator & self-drawn diagram; record Demo video. | `screenshots/*`, `aws-pricing-calculator.jpg`, `architecture-diagram.jpg`, `demo/README.md`, `demo/DEMO_SCRIPT.vi.md` |
| **Week 4** | Finalize bilingual (`vi`/`en`) Workshop documentation and FCAJ Submission Summary; pass all CI/Vitest checks; verify full Clean-up script (`$0` lingering cost). | `docs/**/*.md`, `docs/summary/FCAJ_WORKSHOP_SUMMARY.md`, `cleanup-aws.sh` |

### 7.2. Risk Mitigation Matrix

| Risk | Severity | Implemented Mitigation |
|---|---|---|
| **Unexpected Cloud Billing** (NAT Gateway, orphaned EIP, forgotten RDS) | High | Eliminated NAT Gateway & ALB; configured **AWS Budgets** (\$5–\$10 threshold); tagged resources (`Project=goldpulse`); automated `cleanup-aws.sh` teardown. |
| **Credential / Secret Exposure** (DB password, JWT/Cron secret, Gemini key) | High | Zero `.env` commits; all 5 secrets encrypted as SSM `SecureString`; EC2 pulls dynamically into `chmod 600` env file during deploy. |
| **SSE Disconnections / Proxy Buffering** | Medium | Explicit `proxy_buffering off`, `proxy_cache off`, and `proxy_read_timeout 3600s` on `/api/prices/stream` verified by automated Vitest checks. |
| **Upstream Crawler Failures (SJC/DOJI/RSS timeouts)** | Medium | Adapter-level fault isolation (`Promise.allSettled`), 2× EventBridge retries, `SQS DLQ` retention, and SNS operator alerts. |
| **Single-AZ Compute/DB Outage under High Traffic** | Low *(Workshop scope)* | VPC pre-provisioned across 2 AZs (`Public/Private Subnet A & B`) so upgrading to ALB + ASG + Multi-AZ RDS requires zero network redesign. |

### 7.3. Real-World Troubleshooting & Lessons Learned
During live deployment and teardown in `ap-southeast-1`, five production issues were diagnosed and resolved:
1. **Build-time HSTS & CSP `upgrade-insecure-requests` Breaking HTTP Static Assets**: Running the production container behind an HTTP-only Elastic IP initially caused browsers to upgrade CSS/JS URLs to `https://` and fail. **Resolution**: Parameterized `ENABLE_HTTPS_HEADERS=false` / `COOKIE_SECURE=false` in SSM and added `proxy_hide_header` plus HTTP-compatible CSP headers in `infrastructure/nginx/goldpulse.conf` and Stack 03.
2. **RDS Free Tier Rejection on Backup Retention & Engine Version**: Defaulting `BackupRetentionPeriod` to 7 days or pinning an unsupported minor version triggered CloudFormation rollbacks on Free Tier accounts. **Resolution**: Parameterized `DbEngineVersion` (default `'16.16'`) and `BackupRetentionPeriod` (default `1` day for Free Tier, easily raised to `7` on paid tiers).
3. **Memory Pressure on 1 GiB `t3.micro` Running Docker + Crawlers**: Concurrent Next.js SSR, Nginx, and crawlers risked OOM on 1 GiB RAM. **Resolution**: Provisioned **2 GB Swap** automatically in Stack 03 `UserData`, disabled redundant EC2 background refresh (`AUTO_REFRESH_PRICES_INTERVAL_MS=0`), and offloaded all 6 cron jobs to Lambda.
4. **Default Nginx Buffering Stalling `/api/prices/stream` SSE**: Default proxy buffering delayed initial SSE snapshots. **Resolution**: Added a dedicated `/api/prices/stream` Nginx block with `proxy_buffering off`, `proxy_cache off`, and `proxy_read_timeout 3600s`.
5. **CloudFormation `DELETE_FAILED` on `EcrRepository` During Clean-up**: Docker BuildKit multi-arch manifests/attestations caused single-digest deletions to leave child digests behind. **Resolution**: Passed the complete `aws ecr list-images --query "imageIds"` JSON array to `aws ecr batch-delete-image` until empty before deleting Stack 02, achieving verified 100% zero-resource teardown.

### 7.4. Future Roadmap
- **Custom Domain & TLS**: Attach **Amazon Route 53** + **AWS ACM / Let's Encrypt** TLS certificates, re-enable `COOKIE_SECURE=true` and `ENABLE_HTTPS_HEADERS=true`, and add **AWS WAF** for bot/DDoS protection.
- **High Availability Scaling**: Evolve the existing 2-AZ VPC to **ALB + EC2 Auto Scaling Group**, **Multi-AZ RDS**, and **Amazon ElastiCache (Redis)** for cross-instance SSE fan-out and distributed rate limiting.
- **Zero-Key CI/CD**: Connect GitHub Actions via **IAM OIDC Federation** to automatically build/push ECR images and trigger `SSM Run Command` zero-downtime deployments.
