#!/usr/bin/env bash
set -euo pipefail

# Build Docker image voi schema PostgreSQL va day len Amazon ECR
# Cach dung: ./infrastructure/scripts/deploy-ecr.sh <AWS_REGION> <AWS_ACCOUNT_ID> [IMAGE_TAG]

REGION="${1:-ap-southeast-1}"
ACCOUNT_ID="${2:?Thieu AWS_ACCOUNT_ID. Vi du: ./infrastructure/scripts/deploy-ecr.sh ap-southeast-1 123456789012 latest}"
IMAGE_TAG="${3:-latest}"
REPO_NAME="goldpulse-web"
ECR_REGISTRY="${ACCOUNT_ID}.dkr.ecr.${REGION}.amazonaws.com"
IMAGE_URI="${ECR_REGISTRY}/${REPO_NAME}:${IMAGE_TAG}"

echo "[1/3] Dang nhap Amazon ECR (${ECR_REGISTRY})..."
aws ecr get-login-password --region "${REGION}" | \
  docker login --username AWS --password-stdin "${ECR_REGISTRY}"

echo "[2/3] Build Docker image voi PRISMA_SCHEMA=schema.postgresql.prisma..."
docker build \
  --platform linux/amd64 \
  --build-arg PRISMA_SCHEMA=schema.postgresql.prisma \
  -t "${IMAGE_URI}" \
  .

echo "[3/3] Push image len ECR: ${IMAGE_URI}..."
docker push "${IMAGE_URI}"

echo "Hoan tat! Chay 'sudo /usr/local/bin/goldpulse-deploy.sh ${IMAGE_TAG}' trong EC2 SSM Session Manager."
