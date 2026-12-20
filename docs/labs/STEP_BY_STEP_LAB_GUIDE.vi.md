# Hướng dẫn Triển khai Thực hành Từng bước (Step-by-Step Lab Guide)

## 0. Điều kiện Tiên quyết (Prerequisites)
- **Tài khoản AWS**: Đã bật MFA, có IAM User với quyền triển khai CloudFormation, VPC, EC2, RDS, ECR, Lambda, EventBridge Scheduler, SQS, SNS, SSM, CloudWatch (khuyên dùng Region `ap-southeast-1`).
- **Công cụ trên máy cục bộ**:
  - `AWS CLI v2` đã cấu hình (`aws configure` và kiểm tra `aws sts get-caller-identity`).
  - `Docker Desktop` (hỗ trợ build `linux/amd64`).
  - `Git` và `Node.js 20+`.
- **Clone mã nguồn (nhánh `aws-workshop`)**:
  ```bash
  git clone -b aws-workshop https://github.com/TKhanhJK/GoldPulse-AWS-Workshop.git
  cd GoldPulse-AWS-Workshop
  ```

---

## Bước 1: Triển khai Mạng VPC, Security Groups & IAM Role (Stack 01)
```bash
aws cloudformation deploy \
  --region ap-southeast-1 \
  --stack-name goldpulse-prod-01-network \
  --template-file infrastructure/cloudformation/01-network-security.yaml \
  --capabilities CAPABILITY_NAMED_IAM
```
![VPC Resource Map — goldpulse-prod-vpc (2 Public + 2 Private Subnets)](../../screenshots/01-vpc-resource-map.jpg)

![EC2 Security Group — chỉ mở HTTP 80 & HTTPS 443, không mở SSH 22](../../screenshots/01-sg-ec2.png)

![RDS Security Group — chỉ mở PostgreSQL 5432 từ EC2 Security Group](../../screenshots/01-sg-rds.png)

---

## Bước 2: Triển khai Amazon RDS PostgreSQL (Private Subnet) & Amazon ECR (Stack 02)
Thay `<STRONG_RDS_PASSWORD>` bằng mật khẩu mạnh (>= 12 ký tự, không commit vào Git):
```bash
aws cloudformation deploy \
  --region ap-southeast-1 \
  --stack-name goldpulse-prod-02-data \
  --template-file infrastructure/cloudformation/02-database-ecr.yaml \
  --parameter-overrides \
    DbPassword="<STRONG_RDS_PASSWORD>" \
    DbInstanceClass=db.t4g.micro
```
Lấy `RDS_ENDPOINT` và `ECR_URI` sau khi stack hoàn tất:
```bash
RDS_ENDPOINT=$(aws cloudformation describe-stacks --region ap-southeast-1 --stack-name goldpulse-prod-02-data --query "Stacks[0].Outputs[?OutputKey=='RdsEndpoint'].OutputValue" --output text)
echo "RDS Endpoint: $RDS_ENDPOINT"
```
![Amazon RDS PostgreSQL — goldpulse-prod-db (Private Subnet, db.t4g.micro)](../../screenshots/02-rds-database.jpg)

![Amazon ECR Private Repository — goldpulse-web](../../screenshots/02-ecr-repository.png)

---

## Bước 3: Build Docker Image (PostgreSQL) & Push lên Amazon ECR
```bash
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
chmod +x infrastructure/scripts/deploy-ecr.sh
./infrastructure/scripts/deploy-ecr.sh ap-southeast-1 "$ACCOUNT_ID" latest
```
![Amazon ECR Images — goldpulse-web:latest (90.23 MB)](../../screenshots/03-ecr-images.jpg)

![Amazon ECR Image Details — latest Active](../../screenshots/03-ecr-image-details.jpg)

---

## Bước 4: Triển khai EC2 Web Server, Elastic IP & Nginx SSE (Stack 03)
*(Dùng `t3.micro` kèm 2 GB Swap để tương thích AWS Free Tier và khớp bảng chi phí `$37.27/tháng`; có thể đổi sang `t3.small` nếu cần thêm RAM)*
```bash
aws cloudformation deploy \
  --region ap-southeast-1 \
  --stack-name goldpulse-prod-03-compute \
  --template-file infrastructure/cloudformation/03-compute-ec2.yaml \
  --parameter-overrides InstanceType=t3.micro
```
Lấy địa chỉ Elastic IP của EC2:
```bash
EIP=$(aws cloudformation describe-stacks --region ap-southeast-1 --stack-name goldpulse-prod-03-compute --query "Stacks[0].Outputs[?OutputKey=='ElasticIpAddress'].OutputValue" --output text)
echo "App URL: http://$EIP"
```

---

## Bước 5: Nạp Biến Môi trường Bí mật vào AWS SSM Parameter Store (SecureString)
*(Không bao giờ lưu mật khẩu trong code hay Git)*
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
# (Tùy chọn) Thêm GEMINI_API_KEY nếu bật Trợ lý AI Gemini
# aws ssm put-parameter --region ap-southeast-1 --name "/goldpulse/prod/GEMINI_API_KEY" --type SecureString --value "<YOUR_GEMINI_KEY>" --overwrite
```
*(Ghi chú: Khi đã gắn tên miền HTTPS bằng Certbot/Caddy, đổi `NEXT_PUBLIC_APP_URL` sang `https://...` và đặt `COOKIE_SECURE=true`, `ENABLE_HTTPS_HEADERS=true`.)*

![AWS SSM Parameter Store — /goldpulse/prod/* (SecureString & String)](../../screenshots/05-ssm-parameters.jpg)

---

## Bước 6: Khởi chạy Container & Đồng bộ Schema Prisma qua SSM Session Manager
1. Mở **AWS Console → EC2 → chọn `goldpulse-prod-ec2` → Connect → Session Manager** (không cần SSH key hay port 22).
2. Trong cửa sổ terminal Session Manager, chạy lệnh deploy container:
   ```bash
   sudo /usr/local/bin/goldpulse-deploy.sh latest
   ```
3. Đẩy cấu trúc bảng PostgreSQL lên RDS từ bên trong mạng Private VPC:
   ```bash
   docker exec goldpulse-web npx prisma db push --schema=packages/database/prisma/schema.postgresql.prisma
   ```
![EC2 SSM Session Manager — /api/health trả status ok, database up](../../screenshots/06-session-manager-health.jpg)

---

## Bước 7: Triển khai AWS Lambda, EventBridge Scheduler (6 Jobs), SQS DLQ & CloudWatch Alarms (Stack 04)
Thay `<YOUR_EMAIL>` bằng email nhận cảnh báo SNS:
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
Mở hộp thư `<YOUR_EMAIL>` và bấm **Confirm subscription** để kích hoạt nhận cảnh báo từ Amazon SNS.

![Amazon EventBridge Scheduler — 6 lịch cron Enabled trỏ tới Lambda](../../screenshots/07-eventbridge-schedules.jpg)

![AWS Lambda — goldpulse-prod-cron-trigger (Node.js 20.x)](../../screenshots/07-lambda-function.jpg)

![Amazon CloudWatch — 3 Alarms trạng thái OK với Actions enabled](../../screenshots/07-cloudwatch-alarms.jpg)
