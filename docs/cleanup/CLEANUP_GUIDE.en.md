# Resource Clean-up Guide

To prevent ongoing AWS charges after completing the workshop and recording the demo, delete all resources in **strict reverse dependency order** (`Stack 04 → 03 → 02 → 01 → SSM Parameters`).

## Option 1: Automated Clean-up Script (Recommended)
```bash
chmod +x infrastructure/scripts/cleanup-aws.sh
./infrastructure/scripts/cleanup-aws.sh ap-southeast-1 prod
```

## Option 2: Step-by-Step AWS CLI Teardown
```bash
# 1. Delete Scheduler, Lambda, SQS DLQ, SNS, Alarms
aws cloudformation delete-stack --region ap-southeast-1 --stack-name goldpulse-prod-04-scheduler
aws cloudformation wait stack-delete-complete --region ap-southeast-1 --stack-name goldpulse-prod-04-scheduler

# 2. Delete EC2, Elastic IP, Web Log Group
aws cloudformation delete-stack --region ap-southeast-1 --stack-name goldpulse-prod-03-compute
aws cloudformation wait stack-delete-complete --region ap-southeast-1 --stack-name goldpulse-prod-03-compute

# 3. Empty ECR images, then delete RDS & ECR
IMAGE_IDS=$(aws ecr list-images --region ap-southeast-1 --repository-name goldpulse-web --query 'imageIds[*]' --output json)
aws ecr batch-delete-image --region ap-southeast-1 --repository-name goldpulse-web --image-ids "$IMAGE_IDS"
aws cloudformation delete-stack --region ap-southeast-1 --stack-name goldpulse-prod-02-data
aws cloudformation wait stack-delete-complete --region ap-southeast-1 --stack-name goldpulse-prod-02-data

# 4. Delete VPC, Subnets, Security Groups, IAM Roles
aws cloudformation delete-stack --region ap-southeast-1 --stack-name goldpulse-prod-01-network
aws cloudformation wait stack-delete-complete --region ap-southeast-1 --stack-name goldpulse-prod-01-network

# 5. Delete SSM Parameters
for name in $(aws ssm get-parameters-by-path --region ap-southeast-1 --path "/goldpulse/prod/" --query 'Parameters[*].Name' --output text); do
  aws ssm delete-parameter --region ap-southeast-1 --name "$name"
done
```

## Zero-Billing Verification Checklist (AWS Console)
- [ ] **EC2**: No running `goldpulse-prod-ec2` instance and **0 unassociated Elastic IPs**.
- [ ] **RDS**: No `goldpulse-prod-db` instance or leftover manual snapshots.
- [ ] **ECR**: `goldpulse-web` repository deleted.
- [ ] **CloudWatch / EventBridge / SQS / SNS**: All log groups, 3 alarms, 6 schedules, DLQ, and SNS topic removed.
