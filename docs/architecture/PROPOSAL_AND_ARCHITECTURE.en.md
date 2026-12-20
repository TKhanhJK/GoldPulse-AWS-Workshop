# Proposal & Solution Architecture: GoldPulse on AWS (EC2 + Lambda + RDS)

## 1. Problem Statement
- **Context**: Retail investors in Vietnam tracking domestic gold (SJC, DOJI, PNJ, BTMC, XAU/USD) and coffee prices (Central Highlands, London Robusta, New York Arabica) often rely on fragmented websites lacking normalized historical analytics, real-time alerts, and portfolio valuation.
- **Cloud Engineering Challenges**:
  1. Maintain 24/7 web availability with persistent **Server-Sent Events (SSE)** streaming (`/api/prices/stream`).
  2. Replace **6 scheduled cron jobs** (gold crawl, coffee crawl, news & AI sentiment crawl, morning/evening market digests, and daily OHLC retention rollup) previously tied to `vercel.json`.
  3. Isolate PostgreSQL inside **Private Subnets**, eliminate hardcoded credentials, enforce centralized observability (Logs/Metrics/Alarms), and optimize student/SME cloud costs.

## 2. Objectives & Scope
- Deploy **GoldPulse** end-to-end in AWS Region `ap-southeast-1` (Singapore) using reproducible **AWS CloudFormation** templates.
- Integrate **10 core AWS services**: Amazon VPC, Amazon EC2 (Elastic IP), Amazon ECR, Amazon RDS for PostgreSQL, AWS Lambda, Amazon EventBridge Scheduler, Amazon SQS (DLQ), AWS Systems Manager (Parameter Store & Session Manager), Amazon CloudWatch, and Amazon SNS.
- Guarantee **100% parity between Production and Architecture Diagram**, aligned with all 5 graded pillars of the **AWS Well-Architected Framework**.

## 3. Detailed Architecture & Data Flow

> **[INSERT SELF-DRAWN ARCHITECTURE DIAGRAM HERE]**
> *FCAJ Requirement*: Draw the diagram yourself in **draw.io** using official **AWS Architecture Icons** and save it at `screenshots/architecture-diagram.png`.

### Core Components & Data Flows
- **Network & Compute**: Custom VPC (`10.0.0.0/16`) across 2 AZs in `ap-southeast-1` with **2 Public Subnets** hosting **Amazon EC2 (`t3.micro` + 2 GB Swap + Elastic IP, Nginx SSE Reverse Proxy, Next.js Standalone Container)** and **2 Private Subnets** isolating **Amazon RDS for PostgreSQL 16.16 (`db.t4g.micro`, `PubliclyAccessible: false`)**.
- **Web & SSE Flow**: `User Browser` → `HTTP/HTTPS (80/443)` → `EC2 Nginx (proxy_buffering off for /api/prices/stream)` → `Next.js Standalone Container (:3000)` → `RDS PostgreSQL (:5432 in Private Subnets)`.
- **Event-Driven Scheduled Jobs**: `EventBridge Scheduler (6 rules)` → `AWS Lambda (cron-trigger, Node.js 20)` → `SSM Parameter Store (CRON_SECRET)` → `EC2 /api/cron/* (Bearer CRON_SECRET)` → `Crawl External APIs/RSS` → `Persist to RDS` → `Broadcast SSE & Trigger Alerts`.
- **Registry, Secrets & Observability**: `Amazon ECR` (~90 MB/image, Scan on Push, Lifecycle max 5 images); `SSM Parameter Store` (9 parameters: 5 `SecureString` including `GEMINI_API_KEY` + 4 runtime `String`); `SSM Session Manager` (zero SSH port 22); `CloudWatch Logs (14-day retention)` + `3 Alarms` → `Amazon SNS` → `Operator Email`.

## 4. Service Selection Rationale

| Chosen AWS Service | Alternatives Considered | Rationale (Cost / Availability / Serverless vs. Managed) |
|---|---|---|
| **Amazon EC2 (`t3.micro` + Nginx + Docker)** | ECS Fargate + ALB, App Runner, Vercel | Persistent **SSE streaming** (`/api/prices/stream`) benefits from a stateful Node.js process; Nginx on EC2 avoids ~\$22/mo ALB cost and fits AWS Free Tier (`750h/mo`). |
| **Amazon RDS for PostgreSQL 16.16 (`db.t4g.micro`)** | Self-managed Postgres on EC2, DynamoDB | Managed DB provides automated backups, patching, KMS encryption, and **Private Subnet isolation**; relational financial/portfolio/RBAC queries fit PostgreSQL; Graviton `t4g` saves ~20% vs. `t3`. |
| **EventBridge Scheduler + AWS Lambda** | Crontab on EC2, VPC Lambda + NAT Gateway | **Serverless event-driven** execution (~1,860 runs/mo = \$0.00) decouples cron workloads from EC2; authenticated public Lambda calls eliminate the need for a **NAT Gateway (saving ~\$32.85/mo)**. |
| **Amazon SQS (Dead-Letter Queue)** | Fire-and-forget logging | Preserves failed cron payloads after 2 retries (14-day retention, SSE encrypted) for reliable recovery and CloudWatch alarm triggers. |
| **AWS SSM (Parameter Store & Session Manager)** | AWS Secrets Manager, SSH Bastion | Standard `SecureString` KMS-encrypted parameters cost **\$0/mo**; Session Manager enables full **zero-SSH (no port 22)** operations. |
| **Amazon ECR** | External Docker registries | Native IAM authentication from EC2, **Scan on Push**, and **Lifecycle Policy (max 5 images)** keeping registry storage at ~\$0.05/mo. |
| **Amazon CloudWatch + Amazon SNS** | Self-hosted Prometheus/ELK | Managed centralized logs (`awslogs` + Lambda), 3 alarms, and SNS email notifications at ~\$0–\$1/mo with zero EC2 RAM overhead. |

## 5. AWS Well-Architected Framework Alignment

| Pillar | Implementation in GoldPulse AWS |
|---|---|
| **Operational Excellence** | 4 modular **CloudFormation** stacks; scripted ECR build & EC2 container rollout; structured JSON logs in **CloudWatch Logs**; automated GitHub Actions CI. |
| **Security** | Separate **Least-Privilege IAM Roles** for EC2, Lambda, and EventBridge; **Private RDS** (`PubliclyAccessible: false`, port `5432` restricted to EC2 SG); **no SSH port 22** (managed via SSM Session Manager); enforced **IMDSv2**; encrypted EBS/RDS/SQS; secrets in **SSM Parameter Store (SecureString)**. |
| **Reliability** | **RDS Automated Backups** (parameterized `BackupRetentionPeriod`: default 1 day for AWS Free Tier, configurable up to 7 days on paid accounts); Docker `--restart unless-stopped` + `HEALTHCHECK /api/health`; **EventBridge + Lambda Retry (2 attempts) + SQS DLQ**; **3 CloudWatch Alarms + SNS Email**. |
| **Performance Efficiency** | Offloaded scheduled triggers to **Serverless Lambda** (`AUTO_REFRESH_PRICES_INTERVAL_MS=0` on EC2); lightweight **Next.js Standalone** image + SSE-tuned Nginx; indexed PostgreSQL tables + `DailyPriceRollup`. |
| **Cost Optimization** | Eliminated NAT Gateway (~\$32/month saved) via authenticated Lambda-to-EC2 cron invocation; Free-Tier-friendly `db.t4g.micro`, Lambda, EventBridge, SQS, SNS; ECR Lifecycle Policy (max 5 images); 14-day log retention; automated Clean-up script. |
| **Sustainability** | *(Checklist note)* Graviton ARM64 `db.t4g.micro`, serverless on-demand cron execution, and strict log/image/data retention policies. |

## 6. Implementation Timeline & Risk Mitigation
- **Phase 1 (Week 1)**: Adapt Dockerfile (`public/`, `HEALTHCHECK`), HTTP/HTTPS env toggles, and build Lambda Cron Trigger + unit tests.
- **Phase 2 (Week 2)**: Provision 4 CloudFormation stacks (Network/IAM → RDS/ECR → EC2/Nginx → Scheduler/Observability) and verify end-to-end.
- **Phase 3 (Week 3)**: Capture AWS Console evidence screenshots, run CloudWatch/DLQ validation tests, complete AWS Pricing Calculator estimate, and record live demo.
- **Phase 4 (Week 4)**: Finalize bilingual (`vi`/`en`) documentation and execute full resource Clean-up verification.
- **Key Risks & Mitigations**: Unexpected billing (AWS Budgets alarm + `cleanup-aws.sh`), credential leaks (SSM SecureString + zero `.env` commits), SSE buffering issues (explicit Nginx `proxy_buffering off`).
