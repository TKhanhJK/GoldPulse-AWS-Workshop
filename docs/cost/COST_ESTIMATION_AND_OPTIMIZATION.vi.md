# Dự toán & Tối ưu Chi phí (Cost Estimation & Optimization)

> **Region tính toán**: `ap-southeast-1` (Asia Pacific - Singapore)  
> **Công cụ đối chiếu**: [AWS Pricing Calculator](https://calculator.aws/)  
> *(Bạn hãy nhập chính xác thông số bảng dưới vào AWS Pricing Calculator, xuất link/chụp ảnh và chèn vào `screenshots/aws-pricing-calculator.png`)*

## 1. Bảng Dự toán Chi phí Hàng tháng (Ước tính 730 giờ/tháng)

| STT | Dịch vụ AWS | Cấu hình triển khai thực tế | Chi phí On-Demand (USD/tháng) | Chi phí trong AWS Free Tier (12 tháng đầu) |
|---:|---|---|---:|---:|
| 1 | **Amazon EC2** | 1 × `t3.micro` (2 vCPU, 1 GiB RAM + 2 GB Swap — triển khai thực tế; tùy chọn `t3.small`), 20 GB EBS `gp3` | \$9.60 (`t3.micro`) / \$19.00 (`t3.small`) + \$1.92 EBS | **\$0.00** (`t3.micro` 750h + 30GB EBS Free Tier) |
| 2 | **Elastic IP** | 1 × Public IPv4 gắn vào EC2 (`$0.005/giờ`) | \$3.65 | **\$0.00 – \$3.65** *(Free Tier bao gồm 750h Public IPv4 gắn EC2)* |
| 3 | **Amazon RDS (PostgreSQL 16.16)** | 1 × `db.t4g.micro` (Single-AZ), 20 GB `gp3`, backup tự động 1 ngày (Free Tier; tùy chọn 7 ngày) | \$14.60 + \$2.64 storage | **\$0.00** (750h `db.t4g.micro` + 20GB SSD Free Tier) |
| 4 | **Amazon ECR** | 1 repository `goldpulse-web`, ~90 MB/image (~450 MB tối đa 5 images theo Lifecycle) | \$0.05 | **\$0.00** (500 MB/tháng Free Tier) |
| 5 | **AWS Lambda** | `cron-trigger` (128 MB RAM, ~2s/lần, ~1.860 lượt/tháng từ 6 lịch cron) | < \$0.01 | **\$0.00** (1M requests + 400k GB-s Always Free) |
| 6 | **Amazon EventBridge Scheduler** | 6 lịch cron (~1.860 invocations/tháng) | \$0.00 | **\$0.00** (14M invocations/tháng Always Free) |
| 7 | **Amazon SQS (DLQ)** | 1 Standard Queue (< 1.000 messages/tháng) | \$0.00 | **\$0.00** (1M requests/tháng Always Free) |
| 8 | **AWS SSM Parameter Store** | 9 Standard Parameters (5 `SecureString` + 4 `String`) + Session Manager | \$0.00 | **\$0.00** (Standard tier Always Free) |
| 9 | **Amazon CloudWatch** | 2 Log Groups (retention 14 ngày, < 1 GB/tháng) + 3 Alarms | \$0.50 | **\$0.00** (5 GB logs + 10 Alarms Always Free) |
| 10 | **Amazon SNS** | 1 Topic + Email alerts (< 100 emails/tháng) | \$0.00 | **\$0.00** (1.000 emails/tháng Always Free) |
| 11 | **Data Transfer Out** | ~10 GB/tháng (Web + SSE) | \$1.20 | **\$0.00** (100 GB/tháng Always Free) |
| | **TỔNG CỘNG ƯỚC TÍNH** | **Toàn bộ hệ thống 24/7** | **~\$34.16/tháng** (`t3.micro`) / **~\$43.56/tháng** (`t3.small`) | **~\$0.00 – \$3.65/tháng** (Free Tier) |

> **Lưu ý chi phí khi làm Lab/Workshop (chạy 3–5 ngày rồi Clean-up)**: Tổng chi phí thực tế chỉ khoảng **\$0.50 – \$2.50** (hoặc **\$0.00** nếu nằm trong Free Tier).

## 2. Chiến lược Tối ưu Chi phí (Cost Optimization Best Practices)
1. **Loại bỏ NAT Gateway (tiết kiệm ~\$32.85/tháng + data processing)**: Thay vì đặt Lambda trong Private Subnet rồi tốn phí NAT Gateway để gọi API giá vàng/tin tức ra Internet, Lambda chạy ngoài VPC và gọi `POST /api/cron/*` lên EC2 có bảo vệ bằng `CRON_SECRET` từ SSM Parameter Store.
2. **Loại bỏ ALB ở giai đoạn MVP/Workshop (tiết kiệm ~\$18–\$22/tháng)**: Dùng Nginx reverse proxy trực tiếp trên EC2 kèm Elastic IP, vẫn hỗ trợ đầy đủ SSE và HTTPS (Let's Encrypt/Caddy).
3. **Serverless cho tải định kỳ (Pay-per-use)**: 6 cron jobs chạy qua EventBridge Scheduler + Lambda (128 MB RAM) chỉ tốn vài giây mỗi giờ → gần như **\$0/tháng**.
4. **Right-sizing & Graviton**: RDS dùng `db.t4g.micro` (AWS Graviton ARM64) rẻ hơn ~20% so với `db.t3.micro`; tắt auto-refresh ngầm trên EC2 (`AUTO_REFRESH_PRICES_INTERVAL_MS=0`) giúp giảm CPU/RAM.
5. **Lifecycle & Retention Policies**:
   - **Amazon ECR Lifecycle Policy**: tự động xóa image cũ, chỉ giữ tối đa **5 images** gần nhất.
   - **CloudWatch Log Retention**: giới hạn **14 ngày** thay vì lưu vô thời hạn (`Never expire`).
   - **Data Rollup Cron (`/api/cron/retention`)**: tự động gộp dữ liệu giá thô cũ thành `DailyPriceRollup` để giữ dung lượng RDS luôn gọn nhẹ dưới 20 GB.
6. **Clean-up triệt để**: Cung cấp script tự động [cleanup-aws.sh](file:///c:/Users/JIKAYWK/OneDrive/Documents/HK6/AWS/GoldPulse/infrastructure/scripts/cleanup-aws.sh) xóa toàn bộ 4 stack và SSM parameters ngay sau khi hoàn tất kiểm thử.
