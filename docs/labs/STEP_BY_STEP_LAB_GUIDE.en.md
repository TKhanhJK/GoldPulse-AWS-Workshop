# Step-by-Step Deployment Lab Guide

> **Estimated Duration**: ~45–60 minutes · **Recommended Region**: `ap-southeast-1` (Singapore)  
> **Reproducibility**: 100% provisioned via **4 AWS CloudFormation Stacks** · Vietnamese version: [STEP_BY_STEP_LAB_GUIDE.vi.md](./STEP_BY_STEP_LAB_GUIDE.vi.md)

---

## Workshop Overview
This hands-on lab deploys **GoldPulse** (a real-time Vietnam Gold & Coffee tracking, AI forecasting, portfolio valuation, and smart alerting platform) end-to-end on **AWS** following the **AWS Well-Architected Framework**:
1. **Stack 01 (`01-network-security.yaml`)**: Custom VPC (`10.0.0.0/16`) across 2 AZs, 2 Public + 2 Private Subnets, Least-Privilege Security Groups (no SSH port 22), and EC2 IAM Instance Profile.
2. **Stack 02 (`02-database-ecr.yaml`)**: Private Amazon RDS for PostgreSQL 16.16 (`db.t4g.micro`) + Amazon ECR (`ScanOnPush`, max 5 images lifecycle).
3. **Stack 03 (`03-compute-ec2.yaml`)**: Amazon EC2 (`t3.micro` + 2 GB Swap + Elastic IP), SSE-tuned Nginx Reverse Proxy, enforced IMDSv2, and CloudWatch Log Group (`/goldpulse/prod/web`).
4. **Stack 04 (`04-scheduler-observability.yaml`)**: AWS Lambda (`cron-trigger`), 6 Amazon EventBridge Schedules, Amazon SQS Dead-Letter Queue, 3 CloudWatch Alarms, and Amazon SNS email alerting.

*(See architecture diagram, 10 numbered data flows, and Well-Architected analysis in [PROPOSAL_AND_ARCHITECTURE.en.md](../architecture/PROPOSAL_AND_ARCHITECTURE.en.md).)*

---

## 0. Prerequisites
- **AWS Account**: **MFA enabled**, IAM User/Role permitted to deploy CloudFormation, VPC, EC2, RDS, ECR, Lambda, EventBridge Scheduler, SQS, SNS, SSM, IAM, and CloudWatch in `ap-southeast-1`.
- **Local Tools**: `AWS CLI v2` (`aws configure` verified via `aws sts get-caller-identity`), `Docker Desktop` (`--platform linux/amd64` support), `Git`, `OpenSSL`, and `Node.js 20+`.
- **Clone Repository (default `main` branch, synced with `aws-workshop`)**:
  ```bash
  git clone https://github.com/TKhanhJK/GoldPulse-AWS-Workshop.git
  cd GoldPulse-AWS-Workshop
  ```

---

## Step 1: Provision Custom VPC, Least-Privilege Security Groups & IAM Role (Stack 01)
```bash
aws cloudformation deploy \
  --region ap-southeast-1 \
  --stack-name goldpulse-prod-01-network \
  --template-file infrastructure/cloudformation/01-network-security.yaml \
  --capabilities CAPABILITY_NAMED_IAM
```
**Verification**: Stack `goldpulse-prod-01-network` reaches `CREATE_COMPLETE`; `goldpulse-prod-ec2-sg` exposes only TCP `80/443` (no port `22`), and `goldpulse-prod-rds-sg` allows TCP `5432` strictly from `ec2-sg`.

![VPC Resource Map — goldpulse-prod-vpc (2 Public + 2 Private Subnets)](../../screenshots/01-vpc-resource-map.jpg)

![EC2 Security Group — HTTP 80 & HTTPS 443 only, no SSH port 22](../../screenshots/01-sg-ec2.png)

![RDS Security Group — PostgreSQL 5432 restricted to EC2 SG](../../screenshots/01-sg-rds.png)

---

## Step 2: Provision Private RDS PostgreSQL & Amazon ECR (Stack 02)
Replace `<STRONG_RDS_PASSWORD>` with a strong password (>= 12 chars, avoid URL-reserved characters like `@`/`/`, and **never commit to Git**):
```bash
aws cloudformation deploy \
  --region ap-southeast-1 \
  --stack-name goldpulse-prod-02-data \
  --template-file infrastructure/cloudformation/02-database-ecr.yaml \
  --parameter-overrides \
    DbPassword="<STRONG_RDS_PASSWORD>" \
    DbInstanceClass=db.t4g.micro

RDS_ENDPOINT=$(aws cloudformation describe-stacks --region ap-southeast-1 --stack-name goldpulse-prod-02-data --query "Stacks[0].Outputs[?OutputKey=='RdsEndpoint'].OutputValue" --output text)
echo "RDS Endpoint: $RDS_ENDPOINT"
```
**Verification**: RDS `goldpulse-prod-db` is `Available` with `Publicly accessible: No` and KMS encryption enabled; ECR repository `goldpulse-web` exists with `Scan on push`.

![Amazon RDS PostgreSQL — goldpulse-prod-db (Private Subnet, db.t4g.micro)](../../screenshots/02-rds-database.jpg)

![Amazon ECR Private Repository — goldpulse-web](../../screenshots/02-ecr-repository.png)

---

## Step 3: Build PostgreSQL Docker Image & Push to Amazon ECR
```bash
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
chmod +x infrastructure/scripts/deploy-ecr.sh
./infrastructure/scripts/deploy-ecr.sh ap-southeast-1 "$ACCOUNT_ID" latest
```
**Verification**: `goldpulse-web:latest` (~90.23 MB) appears in Amazon ECR as `Active`.

![Amazon ECR Images — goldpulse-web:latest (90.23 MB)](../../screenshots/03-ecr-images.jpg)

![Amazon ECR Image Details — latest Active](../../screenshots/03-ecr-image-details.jpg)

---

## Step 4: Provision EC2 Web Server, Elastic IP & Nginx SSE Proxy (Stack 03)
*(Uses `t3.micro` + 2 GB Swap for AWS Free Tier compatibility and parity with the `$37.27/month` estimate; optionally pass `InstanceType=t3.small` for higher headroom)*
```bash
aws cloudformation deploy \
  --region ap-southeast-1 \
  --stack-name goldpulse-prod-03-compute \
  --template-file infrastructure/cloudformation/03-compute-ec2.yaml \
  --parameter-overrides InstanceType=t3.micro

EIP=$(aws cloudformation describe-stacks --region ap-southeast-1 --stack-name goldpulse-prod-03-compute --query "Stacks[0].Outputs[?OutputKey=='ElasticIpAddress'].OutputValue" --output text)
echo "App URL: http://$EIP"
```

---

## Step 5: Store Secrets in AWS SSM Parameter Store (SecureString)
*(Never hardcode secrets in code or Git)*
```bash
DB_URL="postgresql://goldpulse_admin:<STRONG_RDS_PASSWORD>@${RDS_ENDPOINT}:5432/goldpulse?sslmode=require"
JWT_SEC=$(openssl rand -hex 32)
CRON_SEC=$(openssl rand -hex 32)

aws ssm put-parameter --region ap-southeast-1 --name "/goldpulse/prod/DATABASE_URL" --type SecureString --value "$DB_URL" --overwrite
aws ssm put-parameter --region ap-southeast-1 --name "/goldpulse/prod/DIRECT_URL" --type SecureString --value "$DB_URL" --overwrite
aws ssm put-parameter --region ap-southeast-1 --name "/goldpulse/prod/JWT_SECRET" --type SecureString --value "$JWT_SEC" --overwrite
aws ssm put-parameter --region ap-southeast-1 --name "/goldpulse/prod/CRON_SECRET" --type SecureString --value "$CRON_SEC" --overwrite
aws ssm put-parameter --region ap-southeast-1 --name "/goldpulse/prod/NEXT_PUBLIC_APP_URL" --type String --value "http://${EIP}" --overwrite
aws ssm put-parameter --region ap-southeast-1 --name "/goldpulse/prod/AUTO_REFRESH_PRICES_INTERVAL_MS" --type String --value "0" --overwrite
aws ssm put-parameter --region ap-southeast-1 --name "/goldpulse/prod/COOKIE_SECURE" --type String --value "false" --overwrite
aws ssm put-parameter --region ap-southeast-1 --name "/goldpulse/prod/ENABLE_HTTPS_HEADERS" --type String --value "false" --overwrite
# (Optional) Add GEMINI_API_KEY to enable Gemini AI Copilot
# aws ssm put-parameter --region ap-southeast-1 --name "/goldpulse/prod/GEMINI_API_KEY" --type SecureString --value "<YOUR_GEMINI_KEY>" --overwrite
```
*(Note: Once a custom HTTPS domain with TLS is attached, update `NEXT_PUBLIC_APP_URL` to `https://...` and set `COOKIE_SECURE=true`, `ENABLE_HTTPS_HEADERS=true`.)*

![AWS SSM Parameter Store — /goldpulse/prod/* (SecureString & String)](../../screenshots/05-ssm-parameters.jpg)

---

## Step 6: Start Container & Push Prisma Schema via SSM Session Manager
Connect to `goldpulse-prod-ec2` via **EC2 → Connect → Session Manager** (no SSH key or port 22), then run:
```bash
sudo /usr/local/bin/goldpulse-deploy.sh latest
docker exec goldpulse-web npx prisma db push --schema=packages/database/prisma/schema.postgresql.prisma
curl -s http://127.0.0.1:3000/api/health
```
**Verification**: `/api/health` returns HTTP `200` with `"status": "ok"` and `"database": "up"`.

![EC2 SSM Session Manager — /api/health returns status ok, database up](../../screenshots/06-session-manager-health.jpg)

---

## Step 7: Deploy Lambda Cron Trigger, EventBridge Scheduler (6 Jobs), SQS DLQ & CloudWatch Alarms (Stack 04)
```bash
aws cloudformation deploy \
  --region ap-southeast-1 \
  --stack-name goldpulse-prod-04-scheduler \
  --template-file infrastructure/cloudformation/04-scheduler-observability.yaml \
  --capabilities CAPABILITY_NAMED_IAM \
  --parameter-overrides \
    AppBaseUrl="http://${EIP}" \
    AlertEmail="<YOUR_EMAIL>"
```
Open `<YOUR_EMAIL>` and click **Confirm subscription** to activate **Amazon SNS** incident notifications.

![Amazon EventBridge Scheduler — 6 Enabled cron schedules targeting Lambda](../../screenshots/07-eventbridge-schedules.jpg)

![AWS Lambda — goldpulse-prod-cron-trigger (Node.js 20.x)](../../screenshots/07-lambda-function.jpg)

![Amazon CloudWatch — 3 Alarms in OK state with Actions enabled](../../screenshots/07-cloudwatch-alarms.jpg)

---

## Step 8: Testing, Validation & Observability
Execute end-to-end API/SSE checks, Lambda invocation, controlled security/error injection (`401`, SSRF `FORBIDDEN_PATH` → CloudWatch Alarm → SNS Email), and CloudWatch Logs Insights queries via:
- **[TESTING_AND_OBSERVABILITY.en.md](../testing/TESTING_AND_OBSERVABILITY.en.md)**

---

## Step 9: Resource Clean-up, Cost & Demo
- **Clean-up to guarantee \$0 ongoing spend**: Run `./infrastructure/scripts/cleanup-aws.sh ap-southeast-1 prod` or follow **[CLEANUP_GUIDE.en.md](../cleanup/CLEANUP_GUIDE.en.md)**.
- **Cost Estimation & Optimization**: See **[COST_ESTIMATION_AND_OPTIMIZATION.en.md](../cost/COST_ESTIMATION_AND_OPTIMIZATION.en.md)**.
- **Demo Walkthrough**: See **[demo/DEMO_SCRIPT.vi.md](../../demo/DEMO_SCRIPT.vi.md)**.

---

## Common Troubleshooting
| Symptom | Root Cause | Resolution |
|---|---|---|
| Broken CSS/JS on `http://<EIP>` | Build-time HSTS/CSP `upgrade-insecure-requests` forced HTTPS | Ensure SSM has `COOKIE_SECURE=false`, `ENABLE_HTTPS_HEADERS=false`, and Stack 03 Nginx uses `proxy_hide_header`. |
| Stack 02 RDS rollback on Free Tier | `BackupRetentionPeriod > 1` or unsupported engine version | Keep defaults `DbEngineVersion=16.16` and `BackupRetentionPeriod=1` on Free Tier accounts. |
| `goldpulse-deploy.sh` fails with Docker error | EC2 `UserData` is still installing Docker/Nginx | Wait 1–2 minutes and check `sudo tail -n 50 /var/log/cloud-init-output.log`. |
| Stack 02 delete fails (`RepositoryNotEmptyException`) | ECR repository still contains images | Delete all images in `goldpulse-web` (or run `cleanup-aws.sh`) before deleting Stack 02. |
