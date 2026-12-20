# Step-by-Step Deployment Lab Guide

## 0. Prerequisites
- **AWS Account**: MFA enabled, IAM User permitted to deploy CloudFormation, VPC, EC2, RDS, ECR, Lambda, EventBridge Scheduler, SQS, SNS, SSM, and CloudWatch (recommended region: `ap-southeast-1`).
- **Local Tools**: `AWS CLI v2` (`aws configure` verified via `aws sts get-caller-identity`), `Docker Desktop` (`linux/amd64` support), `Git`, `Node.js 20+`.
- **Clone Repository (`aws-workshop` branch)**:
  ```bash
  git clone -b aws-workshop https://github.com/TKhanhJK/GoldPulse-AWS-Workshop.git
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
![VPC Resource Map — goldpulse-prod-vpc (2 Public + 2 Private Subnets)](../../screenshots/01-vpc-resource-map.jpg)

![EC2 Security Group — HTTP 80 & HTTPS 443 only, no SSH port 22](../../screenshots/01-sg-ec2.png)

![RDS Security Group — PostgreSQL 5432 restricted to EC2 SG](../../screenshots/01-sg-rds.png)

---

## Step 2: Provision Private RDS PostgreSQL & Amazon ECR (Stack 02)
```bash
aws cloudformation deploy \
  --region ap-southeast-1 \
  --stack-name goldpulse-prod-02-data \
  --template-file infrastructure/cloudformation/02-database-ecr.yaml \
  --parameter-overrides \
    DbPassword="<STRONG_RDS_PASSWORD>" \
    DbInstanceClass=db.t4g.micro

RDS_ENDPOINT=$(aws cloudformation describe-stacks --region ap-southeast-1 --stack-name goldpulse-prod-02-data --query "Stacks[0].Outputs[?OutputKey=='RdsEndpoint'].OutputValue" --output text)
```
![Amazon RDS PostgreSQL — goldpulse-prod-db (Private Subnet, db.t4g.micro)](../../screenshots/02-rds-database.jpg)

![Amazon ECR Private Repository — goldpulse-web](../../screenshots/02-ecr-repository.png)

---

## Step 3: Build PostgreSQL Docker Image & Push to Amazon ECR
```bash
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
chmod +x infrastructure/scripts/deploy-ecr.sh
./infrastructure/scripts/deploy-ecr.sh ap-southeast-1 "$ACCOUNT_ID" latest
```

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
```

---

## Step 5: Store Secrets in AWS SSM Parameter Store (SecureString)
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
```
![AWS SSM Parameter Store — /goldpulse/prod/* (SecureString & String)](../../screenshots/05-ssm-parameters.jpg)

---

## Step 6: Start Container & Push Prisma Schema via SSM Session Manager
Connect to `goldpulse-prod-ec2` using **EC2 → Connect → Session Manager**, then run:
```bash
sudo /usr/local/bin/goldpulse-deploy.sh latest
docker exec goldpulse-web npx prisma db push --schema=packages/database/prisma/schema.postgresql.prisma
```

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
Confirm the **Amazon SNS** subscription email sent to `<YOUR_EMAIL>`.
![Amazon EventBridge Scheduler — 6 Enabled cron schedules targeting Lambda](../../screenshots/07-eventbridge-schedules.jpg)

![AWS Lambda — goldpulse-prod-cron-trigger (Node.js 20.x)](../../screenshots/07-lambda-function.jpg)

![Amazon CloudWatch — 3 Alarms in OK state with Actions enabled](../../screenshots/07-cloudwatch-alarms.jpg)
