# Hướng dẫn Triển khai Thực hành Từng bước (Step-by-Step Lab Guide)

> **Thời gian thực hiện dự kiến**: ~45–60 phút · **Region khuyến nghị**: `ap-southeast-1` (Singapore)  
> **Tính tái lập (Reproducible)**: 100% hạ tầng dựng bằng **4 AWS CloudFormation Stacks** · Phiên bản tiếng Anh: [STEP_BY_STEP_LAB_GUIDE.en.md](./STEP_BY_STEP_LAB_GUIDE.en.md)

---

## Tổng quan Workshop (Overview)
Bài thực hành hướng dẫn triển khai hoàn chỉnh **GoldPulse** (nền tảng theo dõi giá Vàng & Cà phê Việt Nam thời gian thực SSE, Dự báo AI, Danh mục tài sản và Cảnh báo thông minh) lên **AWS** theo kiến trúc chuẩn **AWS Well-Architected Framework**:
1. **Stack 01 (`01-network-security.yaml`)**: Custom VPC (`10.0.0.0/16`) trên 2 AZs, 2 Public + 2 Private Subnets, Security Groups Least Privilege (không mở port 22 SSH) và IAM Instance Profile.
2. **Stack 02 (`02-database-ecr.yaml`)**: Amazon RDS for PostgreSQL 16.16 (`db.t4g.micro`) cô lập trong Private Subnets + Amazon ECR (`ScanOnPush` + Lifecycle 5 images).
3. **Stack 03 (`03-compute-ec2.yaml`)**: Amazon EC2 (`t3.micro` + 2 GB Swap + Elastic IP), Nginx SSE Reverse Proxy, IMDSv2 bắt buộc và CloudWatch Log Group (`/goldpulse/prod/web`).
4. **Stack 04 (`04-scheduler-observability.yaml`)**: AWS Lambda (`cron-trigger`), 6 lịch Amazon EventBridge Scheduler, Amazon SQS Dead-Letter Queue, 3 CloudWatch Alarms và Amazon SNS Email Alert.

*(Xem chi tiết sơ đồ kiến trúc, 10 luồng dữ liệu và bảng Well-Architected tại [PROPOSAL_AND_ARCHITECTURE.vi.md](../architecture/PROPOSAL_AND_ARCHITECTURE.vi.md).)*

---

## 0. Điều kiện Tiên quyết (Prerequisites)
- **Tài khoản AWS**: Đã bật **MFA**, có IAM User/Role với quyền triển khai CloudFormation, VPC, EC2, RDS, ECR, Lambda, EventBridge Scheduler, SQS, SNS, SSM, IAM và CloudWatch tại Region `ap-southeast-1`.
- **Công cụ trên máy cục bộ**:
  - `AWS CLI v2` đã cấu hình (`aws configure` và kiểm tra bằng `aws sts get-caller-identity`).
  - `Docker Desktop` (hỗ trợ build `--platform linux/amd64`).
  - `Git`, `OpenSSL` (hoặc Git Bash/WSL trên Windows) và `Node.js 20+`.
- **Clone mã nguồn (nhánh mặc định `main`, đồng bộ với `aws-workshop`)**:
  ```bash
  git clone https://github.com/TKhanhJK/GoldPulse-AWS-Workshop.git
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
**Kiểm tra kết quả**: Stack `goldpulse-prod-01-network` ở trạng thái `CREATE_COMPLETE`; `goldpulse-prod-ec2-sg` chỉ mở TCP `80/443` (không mở port `22`), `goldpulse-prod-rds-sg` chỉ mở TCP `5432` từ `ec2-sg`.

![VPC Resource Map — goldpulse-prod-vpc (2 Public + 2 Private Subnets)](../../screenshots/01-vpc-resource-map.jpg)

![EC2 Security Group — chỉ mở HTTP 80 & HTTPS 443, không mở SSH 22](../../screenshots/01-sg-ec2.png)

![RDS Security Group — chỉ mở PostgreSQL 5432 từ EC2 Security Group](../../screenshots/01-sg-rds.png)

---

## Bước 2: Triển khai Amazon RDS PostgreSQL (Private Subnet) & Amazon ECR (Stack 02)
Thay `<STRONG_RDS_PASSWORD>` bằng mật khẩu mạnh (>= 12 ký tự, không chứa ký tự đặc biệt gây lỗi URL như `@` / `/` và **không commit vào Git**):
```bash
aws cloudformation deploy \
  --region ap-southeast-1 \
  --stack-name goldpulse-prod-02-data \
  --template-file infrastructure/cloudformation/02-database-ecr.yaml \
  --parameter-overrides \
    DbPassword="<STRONG_RDS_PASSWORD>" \
    DbInstanceClass=db.t4g.micro
```
Lấy `RDS_ENDPOINT` sau khi stack hoàn tất (~5–8 phút):
```bash
RDS_ENDPOINT=$(aws cloudformation describe-stacks --region ap-southeast-1 --stack-name goldpulse-prod-02-data --query "Stacks[0].Outputs[?OutputKey=='RdsEndpoint'].OutputValue" --output text)
echo "RDS Endpoint: $RDS_ENDPOINT"
```
**Kiểm tra kết quả**: RDS `goldpulse-prod-db` ở trạng thái `Available`, `Publicly accessible: No`, mã hóa KMS bật; ECR repository `goldpulse-web` đã tạo với `Scan on push`.

![Amazon RDS PostgreSQL — goldpulse-prod-db (Private Subnet, db.t4g.micro)](../../screenshots/02-rds-database.jpg)

![Amazon ECR Private Repository — goldpulse-web](../../screenshots/02-ecr-repository.png)

---

## Bước 3: Build Docker Image (PostgreSQL) & Push lên Amazon ECR
```bash
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
chmod +x infrastructure/scripts/deploy-ecr.sh
./infrastructure/scripts/deploy-ecr.sh ap-southeast-1 "$ACCOUNT_ID" latest
```
**Kiểm tra kết quả**: Image `goldpulse-web:latest` xuất hiện trong Amazon ECR (~90.23 MB, trạng thái `Active`).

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
*(Tuyệt đối không lưu mật khẩu trong code hay Git)*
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
1. Mở **AWS Console → EC2 → chọn `goldpulse-prod-ec2` → Connect → Session Manager** (không cần SSH key hay mở port 22).
2. Trong cửa sổ terminal Session Manager, chạy lệnh deploy container:
   ```bash
   sudo /usr/local/bin/goldpulse-deploy.sh latest
   ```
3. Đẩy cấu trúc bảng PostgreSQL lên Private RDS từ bên trong mạng VPC:
   ```bash
   docker exec goldpulse-web npx prisma db push --schema=packages/database/prisma/schema.postgresql.prisma
   ```
4. Kiểm tra `curl -s http://127.0.0.1:3000/api/health` trả `"status": "ok"`, `"database": "up"`.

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
Mở hộp thư `<YOUR_EMAIL>` và bấm **Confirm subscription** để kích hoạt nhận cảnh báo từ **Amazon SNS**.

![Amazon EventBridge Scheduler — 6 lịch cron Enabled trỏ tới Lambda](../../screenshots/07-eventbridge-schedules.jpg)

![AWS Lambda — goldpulse-prod-cron-trigger (Node.js 20.x)](../../screenshots/07-lambda-function.jpg)

![Amazon CloudWatch — 3 Alarms trạng thái OK với Actions enabled](../../screenshots/07-cloudwatch-alarms.jpg)

---

## Bước 8: Kiểm thử, Đo lường & Giám sát (Testing & Observability)
Thực hiện đầy đủ bài kiểm thử API, luồng SSE, kích hoạt Lambda thủ công, kiểm thử kịch bản lỗi (`401 Unauthorized`, chống SSRF `FORBIDDEN_PATH` kích hoạt CloudWatch Alarm → Email SNS) và truy vấn CloudWatch Logs Insights theo hướng dẫn chi tiết tại:
- **[TESTING_AND_OBSERVABILITY.vi.md](../testing/TESTING_AND_OBSERVABILITY.vi.md)**

---

## Bước 9: Dọn dẹp Tài nguyên (Clean-up) & Minh chứng Demo
- **Dọn dẹp tránh phát sinh phí**: Chạy `./infrastructure/scripts/cleanup-aws.sh ap-southeast-1 prod` hoặc làm theo từng bước tại **[CLEANUP_GUIDE.vi.md](../cleanup/CLEANUP_GUIDE.vi.md)**.
- **Dự toán & Tối ưu chi phí**: Xem **[COST_ESTIMATION_AND_OPTIMIZATION.vi.md](../cost/COST_ESTIMATION_AND_OPTIMIZATION.vi.md)**.
- **Kịch bản Demo sản phẩm**: Xem **[demo/DEMO_SCRIPT.vi.md](../../demo/DEMO_SCRIPT.vi.md)**.

---

## Xử lý Sự cố Thường gặp (Troubleshooting)
| Hiện tượng lỗi | Nguyên nhân | Cách khắc phục |
|---|---|---|
| Trang Web trên `http://<EIP>` bị vỡ CSS/JS | Trình duyệt bị ép nâng lên HTTPS bởi header HSTS/CSP build-time | Đảm bảo SSM đặt `COOKIE_SECURE=false`, `ENABLE_HTTPS_HEADERS=false` và dùng cấu hình Nginx mới nhất trong Stack 03 (`proxy_hide_header`). |
| Stack 02 lỗi khi tạo RDS trên Free Tier | `BackupRetentionPeriod > 1` hoặc phiên bản PostgreSQL không khả dụng tại Region | Giữ mặc định `DbEngineVersion=16.16` và `BackupRetentionPeriod=1` khi dùng Free Tier. |
| `goldpulse-deploy.sh` báo lỗi `Cannot connect to Docker` | `UserData` chưa cài xong Docker sau khi EC2 vừa khởi tạo | Chờ thêm 1–2 phút và kiểm tra tiến độ bằng `sudo tail -n 50 /var/log/cloud-init-output.log`. |
| Xóa Stack 02 bị lỗi `RepositoryNotEmptyException` | Amazon ECR vẫn còn Docker images bên trong | Xóa sạch images trong `goldpulse-web` (hoặc chạy `cleanup-aws.sh`) rồi xóa lại Stack 02. |
