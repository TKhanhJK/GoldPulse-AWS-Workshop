# Resource Clean-up Guide

> Vietnamese version: [CLEANUP_GUIDE.vi.md](./CLEANUP_GUIDE.vi.md) · Cost Estimation: [COST_ESTIMATION_AND_OPTIMIZATION.en.md](../cost/COST_ESTIMATION_AND_OPTIMIZATION.en.md)

To prevent ongoing AWS charges after completing the workshop and recording the demo, delete all resources in **strict reverse dependency order** (`Stack 04 → 03 → 02 → 01 → SSM Parameters`).

---

## Option 1: Automated Clean-up Script (Recommended)
```bash
chmod +x infrastructure/scripts/cleanup-aws.sh
./infrastructure/scripts/cleanup-aws.sh ap-southeast-1 prod
```

---

## Option 2: Step-by-Step AWS CLI Teardown

### Step 1: Delete Stack 04 (Lambda, EventBridge Scheduler, SQS DLQ, SNS, CloudWatch Alarms)
```bash
aws cloudformation delete-stack --region ap-southeast-1 --stack-name goldpulse-prod-04-scheduler
aws cloudformation wait stack-delete-complete --region ap-southeast-1 --stack-name goldpulse-prod-04-scheduler
```

### Step 2: Delete Stack 03 (EC2, Elastic IP, CloudWatch Web Log Group)
```bash
aws cloudformation delete-stack --region ap-southeast-1 --stack-name goldpulse-prod-03-compute
aws cloudformation wait stack-delete-complete --region ap-southeast-1 --stack-name goldpulse-prod-03-compute
```

### Step 3: Empty Amazon ECR & Delete Stack 02 (RDS PostgreSQL + ECR)
*(CloudFormation returns `DELETE_FAILED` if the ECR repository still contains any image or multi-arch BuildKit manifest/attestation — run `batch-delete-image` until `list-images` returns `[]`)*
```bash
IMAGE_IDS=$(aws ecr list-images --region ap-southeast-1 --repository-name goldpulse-web --query 'imageIds[*]' --output json)
aws ecr batch-delete-image --region ap-southeast-1 --repository-name goldpulse-web --image-ids "$IMAGE_IDS"

aws cloudformation delete-stack --region ap-southeast-1 --stack-name goldpulse-prod-02-data
aws cloudformation wait stack-delete-complete --region ap-southeast-1 --stack-name goldpulse-prod-02-data
```

### Step 4: Delete Stack 01 (VPC, Subnets, Security Groups, IAM Roles)
```bash
aws cloudformation delete-stack --region ap-southeast-1 --stack-name goldpulse-prod-01-network
aws cloudformation wait stack-delete-complete --region ap-southeast-1 --stack-name goldpulse-prod-01-network
```

### Step 5: Delete All Secrets from SSM Parameter Store
```bash
for name in $(aws ssm get-parameters-by-path --region ap-southeast-1 --path "/goldpulse/prod/" --query 'Parameters[*].Name' --output text); do
  aws ssm delete-parameter --region ap-southeast-1 --name "$name"
done
```

---

## Zero-Billing Verification (AWS CLI & Console)

### Quick AWS CLI Audit
```bash
aws cloudformation list-stacks --region ap-southeast-1 --stack-status-filter CREATE_COMPLETE UPDATE_COMPLETE --query "StackSummaries[?starts_with(StackName, 'goldpulse')].StackName"
aws ec2 describe-addresses --region ap-southeast-1 --query "Addresses[*].PublicIp"
aws rds describe-db-instances --region ap-southeast-1 --query "DBInstances[?DBInstanceIdentifier=='goldpulse-prod-db'].DBInstanceIdentifier"
aws ssm get-parameters-by-path --region ap-southeast-1 --path "/goldpulse/prod/" --query "Parameters[*].Name"
```
**Expected**: Every command returns an empty list `[]`.

### AWS Console Zero-Billing Checklist *(Executed & verified on Dec 22, 2026 in `ap-southeast-1`)*
- [x] **EC2 → Instances**: No running `goldpulse-prod-ec2` instance (`0` non-terminated instances).
- [x] **EC2 → Elastic IPs**: **0 unassociated Elastic IPs** (avoids `\$0.005/hr` idle EIP charges).
- [x] **RDS → Databases & Snapshots**: No `goldpulse-prod-db` instance or leftover manual snapshots (`0`).
- [x] **ECR → Repositories**: `goldpulse-web` repository emptied and completely removed (`0`).
- [x] **CloudWatch → Log Groups & Alarms**: `/goldpulse/prod/web`, `/aws/lambda/goldpulse-prod-cron-trigger`, and all 3 alarms deleted (`0`).
- [x] **EventBridge / SQS / SNS**: All 6 schedules, `goldpulse-prod-cron-dlq`, and `goldpulse-prod-ops-alerts` deleted (`0`).
- [x] **SSM → Parameter Store**: Zero parameters left under `/goldpulse/prod/*` (`9/9` parameters deleted).
