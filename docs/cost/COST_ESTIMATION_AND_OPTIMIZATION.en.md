# Cost Estimation & Optimization

> **Target Region**: `ap-southeast-1` (Asia Pacific - Singapore)  
> **Reference Tool**: [AWS Pricing Calculator](https://calculator.aws/)  
> *(Recreate these exact specifications in AWS Pricing Calculator and attach the screenshot at `screenshots/aws-pricing-calculator.png`)*

## 1. Monthly Cost Breakdown (730 Hours/Month)

| # | AWS Service | Deployed Configuration | On-Demand (USD/month) | AWS Free Tier (First 12 Months) |
|---:|---|---|---:|---:|
| 1 | **Amazon EC2** | 1 × `t3.micro` (2 vCPU, 1 GiB + 2 GB Swap — deployed; optional `t3.small`), 20 GB EBS `gp3` | \$9.60 (`t3.micro`) / \$19.00 (`t3.small`) + \$1.92 EBS | **\$0.00** (`t3.micro` 750h + 30 GB EBS Free Tier) |
| 2 | **Elastic IP** | 1 × Public IPv4 attached to EC2 (`$0.005/hr`) | \$3.65 | **\$0.00 – \$3.65** *(750h Public IPv4 covered under Free Tier when attached)* |
| 3 | **Amazon RDS (PostgreSQL 16.16)** | 1 × `db.t4g.micro` (Single-AZ), 20 GB `gp3`, 1-day backup (Free Tier; optional 7-day) | \$14.60 + \$2.64 storage | **\$0.00** (750h `db.t4g.micro` + 20 GB SSD Free Tier) |
| 4 | **Amazon ECR** | 1 repo `goldpulse-web`, ~90 MB/image (~450 MB across max 5 images lifecycle) | \$0.05 | **\$0.00** (500 MB/month Free Tier) |
| 5 | **AWS Lambda** | `cron-trigger` (128 MB, ~2s/run, ~1,860 runs/month across 6 jobs) | < \$0.01 | **\$0.00** (1M requests + 400k GB-s Always Free) |
| 6 | **EventBridge Scheduler** | 6 schedules (~1,860 invocations/month) | \$0.00 | **\$0.00** (14M invocations/month Always Free) |
| 7 | **Amazon SQS (DLQ)** | 1 Standard Queue (< 1,000 messages/month) | \$0.00 | **\$0.00** (1M requests/month Always Free) |
| 8 | **SSM Parameter Store** | 9 Standard Parameters (5 `SecureString` + 4 `String`) + Session Manager | \$0.00 | **\$0.00** (Standard tier Always Free) |
| 9 | **Amazon CloudWatch** | 2 Log Groups (14-day retention, < 1 GB/month) + 3 Alarms | \$0.50 | **\$0.00** (5 GB logs + 10 Alarms Always Free) |
| 10 | **Amazon SNS** | 1 Topic + Email alerts (< 100 emails/month) | \$0.00 | **\$0.00** (1,000 emails/month Always Free) |
| 11 | **Data Transfer Out** | ~10 GB/month (Web + SSE) | \$1.20 | **\$0.00** (100 GB/month Always Free) |
| | **ESTIMATED TOTAL** | **Full 24/7 Production Workload** | **~\$34.16/mo** (`t3.micro`) / **~\$43.56/mo** (`t3.small`) | **~\$0.00 – \$3.65/mo** (Free Tier) |

## 2. Cost Optimization Strategies
1. **No NAT Gateway (saves ~\$32.85/month)**: Lambda runs outside VPC and securely triggers EC2 `/api/cron/*` using `CRON_SECRET` from SSM Parameter Store.
2. **Nginx on EC2 instead of ALB for MVP/Workshop (saves ~\$18–\$22/month)**: Full SSE and HTTPS reverse-proxy support at zero extra AWS load-balancer cost.
3. **Serverless Event-Driven Cron**: EventBridge Scheduler + 128 MB Lambda keeps all 6 scheduled jobs virtually free.
4. **Graviton & Right-Sizing**: `db.t4g.micro` ARM64 RDS + disabling redundant EC2 background refresh (`AUTO_REFRESH_PRICES_INTERVAL_MS=0`).
5. **Automated Lifecycle & Retention**: ECR max 5 images, CloudWatch Logs 14-day retention, and daily OHLC rollup (`/api/cron/retention`) keeping RDS storage compact.
6. **Strict Clean-up**: Automated teardown via [cleanup-aws.sh](file:///c:/Users/JIKAYWK/OneDrive/Documents/HK6/AWS/GoldPulse/infrastructure/scripts/cleanup-aws.sh) immediately after lab/demo verification.
