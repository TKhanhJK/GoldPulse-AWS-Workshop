#!/usr/bin/env bash
set -euo pipefail

# Don dep triet de toan bo tai nguyen AWS Workshop theo thu tu nguoc (04 -> 03 -> 02 -> 01)
# Cach dung: ./infrastructure/scripts/cleanup-aws.sh [AWS_REGION] [ENVIRONMENT]

REGION="${1:-ap-southeast-1}"
ENV_NAME="${2:-prod}"
PROJECT="goldpulse"

echo "=== [1/5] Xoa Stack 04 (Lambda, EventBridge Scheduler, SQS DLQ, SNS, CloudWatch Alarms) ==="
aws cloudformation delete-stack --region "${REGION}" --stack-name "${PROJECT}-${ENV_NAME}-04-scheduler"
aws cloudformation wait stack-delete-complete --region "${REGION}" --stack-name "${PROJECT}-${ENV_NAME}-04-scheduler"

echo "=== [2/5] Xoa Stack 03 (EC2, Elastic IP, CloudWatch Web LogGroup) ==="
aws cloudformation delete-stack --region "${REGION}" --stack-name "${PROJECT}-${ENV_NAME}-03-compute"
aws cloudformation wait stack-delete-complete --region "${REGION}" --stack-name "${PROJECT}-${ENV_NAME}-03-compute"

echo "=== [3/5] Don rong Amazon ECR images truoc khi xoa Stack 02 (RDS + ECR) ==="
IMAGE_IDS=$(aws ecr list-images --region "${REGION}" --repository-name "${PROJECT}-web" --query 'imageIds[*]' --output json 2>/dev/null || echo "[]")
if [ "${IMAGE_IDS}" != "[]" ]; then
  aws ecr batch-delete-image --region "${REGION}" --repository-name "${PROJECT}-web" --image-ids "${IMAGE_IDS}" >/dev/null
fi
aws cloudformation delete-stack --region "${REGION}" --stack-name "${PROJECT}-${ENV_NAME}-02-data"
aws cloudformation wait stack-delete-complete --region "${REGION}" --stack-name "${PROJECT}-${ENV_NAME}-02-data"

echo "=== [4/5] Xoa Stack 01 (VPC, Subnets, Security Groups, IAM Roles) ==="
aws cloudformation delete-stack --region "${REGION}" --stack-name "${PROJECT}-${ENV_NAME}-01-network"
aws cloudformation wait stack-delete-complete --region "${REGION}" --stack-name "${PROJECT}-${ENV_NAME}-01-network"

echo "=== [5/5] Xoa cac tham so SSM Parameter Store duoi /${PROJECT}/${ENV_NAME}/ ==="
PARAM_NAMES=$(aws ssm get-parameters-by-path --region "${REGION}" --path "/${PROJECT}/${ENV_NAME}/" --query 'Parameters[*].Name' --output text || true)
if [ -n "${PARAM_NAMES}" ]; then
  for name in ${PARAM_NAMES}; do
    aws ssm delete-parameter --region "${REGION}" --name "${name}"
  done
fi

echo "Hoan tat don dep toan bo tai nguyen GoldPulse AWS Workshop!"
