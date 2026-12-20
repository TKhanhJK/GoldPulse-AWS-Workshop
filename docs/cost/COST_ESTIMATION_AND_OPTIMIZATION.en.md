# Cost Estimation & Optimization

> **Target Region**: `ap-southeast-1` (Asia Pacific - Singapore)  
> **Public AWS Pricing Calculator Estimate**: [GoldPulse AWS Workshop (ap-southeast-1)](https://calculator.aws/#/estimate?id=7c9bd995ef0e4be2df32c9eb55df70c18787b7d4) *(Estimate date: December 20, 2026 — On-Demand total **\$37.27/month**, **\$447.24/year**, **\$0.00 upfront**)*

![AWS Pricing Calculator — GoldPulse Monthly Estimate in Asia Pacific (Singapore): \$37.27/month](../../screenshots/aws-pricing-calculator.jpg)

---

## 1. Realistic Workload Assumptions
This cost estimate models a realistic retail/SME financial tracking workload in Vietnam:
- **User & Realtime SSE Traffic**: ~200–500 daily active users (~50–100 concurrent **Server-Sent Events** connections during peak market hours), running **24/7 (730 hours/month)**.
- **Network Bandwidth (Data Transfer Out)**: ~**10 GB/month** (Next.js Standalone assets + compact SSE JSON ticks).
- **Scheduled Workloads (Event-Driven Cron)**: **6 EventBridge Schedules** triggering AWS Lambda ~**1,860 invocations/month** (~2 seconds avg duration, 128 MB RAM).
- **Storage Footprint**:
  - **EC2 EBS `gp3`**: **20 GB** (Amazon Linux 2023 + Docker + 2 GB Swap).
  - **RDS PostgreSQL 16.16 (`gp3`)**: **20 GB** (prices, news, users, portfolios, alerts; kept compact via automated `DailyPriceRollup`).
  - **Amazon ECR**: **~0.5 GB** (~90 MB per standalone image, Lifecycle Policy retaining max 5 images).
  - **CloudWatch Logs**: **< 1 GB/month** across 2 Log Groups (14-day retention) + **3 CloudWatch Alarms**.

---

## 2. Monthly Cost Breakdown (100% Matched to AWS Pricing Calculator)

| # | AWS Service | Deployed Configuration (`ap-southeast-1`) | On-Demand (USD/month) | AWS Free Tier (First 12 Months) |
|---:|---|---|---:|---:|
| 1 | **Amazon EC2** *(+ EBS + Data Transfer)* | 1 × `t3.micro` (2 vCPU, 1 GiB + 2 GB Swap, Linux 730h), 20 GB EBS `gp3`, 10 GB Data Transfer Out | **\$11.56** | **\$0.00** (`t3.micro` 750h + 30 GB EBS + 100 GB Transfer Free Tier) |
| 2 | **Amazon VPC (Elastic IP)** | 1 × Public IPv4 attached to EC2 (`$0.005/hr` × 730h) | **\$3.65** | **\$0.00 – \$3.65** *(750h Public IPv4 covered under Free Tier when attached)* |
| 3 | **Amazon RDS (PostgreSQL 16.16)** | 1 × `db.t4g.micro` (Single-AZ, 730h = \$18.25) + 20 GB `gp3` (\$2.76), 1-day Free Tier backup | **\$21.01** | **\$0.00** (750h `db.t4g.micro` + 20 GB SSD Free Tier) |
| 4 | **Amazon ECR** | 1 repo `goldpulse-web`, 0.5 GB stored (max 5 images lifecycle) | **\$0.05** | **\$0.00** (500 MB/month Free Tier) |
| 5 | **AWS Lambda** | `goldpulse-prod-cron-trigger` (x86, 128 MB, 2,000 ms, 1,860 runs/month) | **\$0.00** | **\$0.00** (1M requests + 400k GB-s Always Free) |
| 6 | **EventBridge Scheduler** | 6 schedules (1,860 invocations/month, 1 KB payload) | **\$0.00** | **\$0.00** (14M invocations/month Always Free) |
| 7 | **Amazon SQS (DLQ)** | 1 Standard Queue (`goldpulse-prod-cron-dlq`, ~1,000 requests/month) | **\$0.00** | **\$0.00** (1M requests/month Always Free) |
| 8 | **SSM Parameter Store & Session Manager** | 9 Standard Parameters (5 `SecureString` + 4 `String`) + Session Manager | **\$0.00** | **\$0.00** (Standard tier Always Free) |
| 9 | **Amazon CloudWatch** | 2 Log Groups (14-day retention, 1 GB/month) + 3 Standard Alarms | **\$1.00** | **\$0.00** (5 GB logs + 10 Alarms Always Free) |
| 10 | **Amazon SNS** | 1 Topic `goldpulse-prod-ops-alerts` + Email alerts (~100 emails/month) | **\$0.00** | **\$0.00** (1,000 emails/month Always Free) |
| | **ESTIMATED TOTAL** | **Full 24/7 Production Workload** | **\$37.27/month** *(**\$447.24/year**)* | **~\$0.00 – \$3.65/month** *(Free Tier)* |

---

## 3. Before vs. After Optimization Comparison (~70% Savings)

| Component | Unoptimized Baseline | Optimized GoldPulse AWS | Monthly Savings |
|---|---:|---:|---:|
| Load Balancer (ALB vs. Nginx on EC2) | ~\$22.00 (ALB) | \$0.00 (Nginx on EC2) | **-\$22.00** |
| Private Lambda Egress (NAT Gateway vs. Authenticated API) | ~\$32.85 (NAT Gateway) | \$0.00 (Public Lambda + `CRON_SECRET`) | **-\$32.85** |
| Compute EC2 (`t3.small` vs. `t3.micro` + 2 GB Swap) | ~\$21.00 | \$11.56 | **-\$9.44** |
| Database RDS (`db.t3.small` + Proxy/Insights vs. `db.t4g.micro` Graviton) | ~\$45.00+ | \$21.01 | **-\$23.99+** |
| Serverless, Observability & EIP | ~\$5.00 | \$4.70 | **-\$0.30** |
| **TOTAL MONTHLY ON-DEMAND** | **~\$125.85/month** | **\$37.27/month** | **~70.4% reduction** |

---

## 4. Cost Optimization Strategies
1. **No NAT Gateway (saves ~\$32.85/month)**: Lambda runs outside VPC and securely triggers EC2 `/api/cron/*` using `CRON_SECRET` from SSM Parameter Store.
2. **Nginx on EC2 instead of ALB for MVP/Workshop (saves ~\$22/month)**: Full SSE (`proxy_buffering off`) and HTTPS reverse-proxy support at zero extra AWS load-balancer cost.
3. **Serverless Pay-per-Use Cron**: EventBridge Scheduler + 128 MB Lambda keeps all 6 scheduled jobs at **\$0.00/month**.
4. **Right-Sizing & AWS Graviton**: `t3.micro` + 2 GB Swap and Graviton ARM64 `db.t4g.micro` (~20% lower cost & energy vs. x86), plus disabling redundant EC2 background refresh (`AUTO_REFRESH_PRICES_INTERVAL_MS=0`).
5. **Automated Lifecycle & Retention Policies**: ECR max 5 images (~450 MB), CloudWatch Logs 14-day retention, and daily OHLC rollup (`/api/cron/retention`) keeping RDS storage compact under 20 GB.
6. **Long-Term Optimization (1–3 Year Production)**: Applying **1-Year Compute Savings Plans** (EC2) + **1-Year Reserved Instance** (RDS `db.t4g.micro`) further reduces steady-state costs by **~30–40%** (down to **~\$23 – \$25/month**).
7. **Strict Clean-up**: Full teardown guide in [CLEANUP_GUIDE.en.md](../cleanup/CLEANUP_GUIDE.en.md) and automated script [cleanup-aws.sh](../../infrastructure/scripts/cleanup-aws.sh) deleting all 4 stacks, emptying ECR, removing alarms, releasing the Elastic IP, and wiping SSM parameters immediately after verification.
