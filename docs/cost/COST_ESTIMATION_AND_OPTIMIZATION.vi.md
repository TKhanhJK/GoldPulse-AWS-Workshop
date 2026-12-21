# Dự toán & Tối ưu Chi phí (Cost Estimation & Optimization)

> **Region tính toán**: `ap-southeast-1` (Asia Pacific - Singapore)  
> **Link công khai AWS Pricing Calculator**: [GoldPulse AWS Workshop (ap-southeast-1)](https://calculator.aws/#/estimate?id=7c9bd995ef0e4be2df32c9eb55df70c18787b7d4) *(Ngày ước tính: 20/12/2026 — tổng On-Demand **\$37.27/tháng**, **\$447.24/năm**, trả trước **\$0.00**)*  
> Phiên bản tiếng Anh: [COST_ESTIMATION_AND_OPTIMIZATION.en.md](./COST_ESTIMATION_AND_OPTIMIZATION.en.md) · Proposal & Kiến trúc: [PROPOSAL_AND_ARCHITECTURE.vi.md](../architecture/PROPOSAL_AND_ARCHITECTURE.vi.md)

![AWS Pricing Calculator — Tổng chi phí GoldPulse tại Asia Pacific (Singapore): \$37.27/tháng](../../screenshots/aws-pricing-calculator.jpg)

---

## 1. Kịch bản Tải Thực tế Giả định (Workload Assumptions)
Dự toán được xây dựng theo nhu cầu vận hành thực tế của nền tảng theo dõi giá vàng & cà phê quy mô cá nhân / SME tại Việt Nam:
- **Lưu lượng người dùng & Web/SSE**: ~200–500 người dùng hoạt động/ngày (~50–100 kết nối **Server-Sent Events** đồng thời vào khung giờ cao điểm sáng/chiều), vận hành liên tục **24/7 (730 giờ/tháng)**.
- **Băng thông mạng (Data Transfer Out)**: ~**10 GB/tháng** (HTML/JS/CSS Next.js Standalone + luồng SSE JSON gọn nhẹ).
- **Tác vụ định kỳ (Event-Driven Cron)**: **6 lịch EventBridge Scheduler** kích hoạt AWS Lambda ~**1.860 lượt/tháng** (trung bình ~2 giây/lượt, 128 MB RAM).
- **Dung lượng lưu trữ (Storage)**:
  - **EBS `gp3` (EC2)**: **20 GB** (Amazon Linux 2023 + Docker + 2 GB Swap).
  - **RDS PostgreSQL 16.16 (`gp3`)**: **20 GB** (lưu giá vàng, giá cà phê, tin tức, tài khoản, danh mục đầu tư, nhật ký cảnh báo; tự động nén lịch sử bằng `DailyPriceRollup`).
  - **Amazon ECR**: **~0.5 GB** (mỗi Docker image ~90.23 MB, Lifecycle Policy giữ tối đa 5 images gần nhất).
  - **CloudWatch Logs**: **< 1 GB/tháng** (2 Log Groups, retention 14 ngày) và **3 CloudWatch Alarms**.

---

## 2. Bảng Dự toán Chi phí Hàng tháng (Khớp 100% AWS Pricing Calculator)

| STT | Dịch vụ AWS | Cấu hình triển khai thực tế (`ap-southeast-1`) | Chi phí On-Demand (USD/tháng) | Chi phí trong AWS Free Tier (12 tháng đầu) |
|---:|---|---|---:|---:|
| 1 | **Amazon EC2** *(+ EBS + Data Transfer)* | 1 × `t3.micro` (2 vCPU, 1 GiB RAM + 2 GB Swap, Linux 730h), 20 GB EBS `gp3`, 10 GB Data Transfer Out | **\$11.56** | **\$0.00** (`t3.micro` 750h + 30 GB EBS + 100 GB Transfer Free Tier) |
| 2 | **Amazon VPC (Elastic IP)** | 1 × Public IPv4 gắn vào EC2 (`$0.005/giờ` × 730h) | **\$3.65** | **\$0.00 – \$3.65** *(Free Tier có 750h Public IPv4 gắn EC2)* |
| 3 | **Amazon RDS (PostgreSQL 16.16)** | 1 × `db.t4g.micro` (Single-AZ, 730h = \$18.25) + 20 GB `gp3` (\$2.76), backup 1 ngày Free Tier | **\$21.01** | **\$0.00** (750h `db.t4g.micro` + 20 GB SSD Free Tier) |
| 4 | **Amazon ECR** | 1 repository `goldpulse-web`, 0.5 GB storage (Lifecycle giữ tối đa 5 images) | **\$0.05** | **\$0.00** (500 MB/tháng Free Tier) |
| 5 | **AWS Lambda** | `goldpulse-prod-cron-trigger` (x86, 128 MB RAM, 2.000 ms, 1.860 lượt/tháng) | **\$0.00** | **\$0.00** (1M requests + 400k GB-s Always Free) |
| 6 | **Amazon EventBridge Scheduler** | 6 lịch cron (1.860 invocations/tháng, payload 1 KB) | **\$0.00** | **\$0.00** (14M invocations/tháng Always Free) |
| 7 | **Amazon SQS (DLQ)** | 1 Standard Queue (`goldpulse-prod-cron-dlq`, ~1.000 requests/tháng) | **\$0.00** | **\$0.00** (1M requests/tháng Always Free) |
| 8 | **AWS SSM Parameter Store & Session Manager** | 9 Standard Parameters (5 `SecureString` + 4 `String`) + Session Manager | **\$0.00** | **\$0.00** (Standard tier Always Free) |
| 9 | **Amazon CloudWatch** | 2 Log Groups (retention 14 ngày, 1 GB/tháng) + 3 Standard Alarms | **\$1.00** | **\$0.00** (5 GB logs + 10 Alarms Always Free) |
| 10 | **Amazon SNS** | 1 Topic `goldpulse-prod-ops-alerts` + Email alerts (~100 emails/tháng) | **\$0.00** | **\$0.00** (1.000 emails/tháng Always Free) |
| 11 | **AWS IAM** | 3 Least-Privilege Roles (`ec2-role`, `lambda-cron-role`, `scheduler-role`) | **\$0.00** | **\$0.00** (Always Free) |
| | **TỔNG CỘNG ƯỚC TÍNH** | **Toàn bộ hệ thống Production 24/7** | **\$37.27/tháng** *(**\$447.24/năm**)* | **~\$0.00 – \$3.65/tháng** *(Free Tier)* |

> **Giải thích đối chiếu ảnh chụp AWS Pricing Calculator**: Ảnh Calculator hiển thị **9 dòng dịch vụ có đơn giá/định mức tính phí** (EC2, VPC, RDS, ECR, Lambda, EventBridge, SQS, CloudWatch, SNS) với tổng chính xác **\$37.27/tháng**. Hai dịch vụ còn lại trên sơ đồ kiến trúc là **AWS Systems Manager (Parameter Store Standard & Session Manager)** và **AWS IAM** thuộc nhóm **Always Free (\$0.00)** nên không làm thay đổi tổng dự toán.

---

## 3. So sánh Hiệu quả Tối ưu Chi phí (Trước vs Sau Tối ưu)

| Hạng mục | Kiến trúc phổ thông chưa tối ưu | Kiến trúc GoldPulse đã tối ưu | Tiết kiệm/tháng |
|---|---:|---:|---:|
| Load Balancer (ALB vs Nginx trên EC2) | ~\$22.00 (ALB) | \$0.00 (Nginx trên EC2) | **-\$22.00** |
| Kết nối Internet cho Private Lambda (NAT Gateway vs Authenticated API) | ~\$32.85 (NAT Gateway) | \$0.00 (Lambda ngoài VPC + `CRON_SECRET`) | **-\$32.85** |
| Compute EC2 (`t3.small` vs `t3.micro` + 2 GB Swap) | ~\$21.00 | \$11.56 | **-\$9.44** |
| Database RDS (`db.t3.small` + RDS Proxy/Insights vs `db.t4g.micro` Graviton) | ~\$45.00+ | \$21.01 | **-\$23.99+** |
| Các dịch vụ Serverless & Observability + EIP | ~\$5.00 | \$4.70 | **-\$0.30** |
| **TỔNG CHI PHÍ ON-DEMAND / THÁNG** | **~\$125.85/tháng** | **\$37.27/tháng** | **Giảm ~70.4%** |

---

## 4. So sánh Chi phí theo Kịch bản Vận hành (Scenario Analysis)

| Kịch bản | Mô tả triển khai | Chi phí ước tính | Phù hợp cho |
|---|---|---:|---|
| **A. Lab / Workshop (3–5 ngày)** | Dựng đủ 4 stacks để thực hành, quay Demo rồi chạy `cleanup-aws.sh` | **\$0.00 – \$2.50** *(tổng đợt lab)* | Sinh viên FCAJ làm bài & bảo vệ Workshop |
| **B. AWS Free Tier (12 tháng đầu)** | `t3.micro` + `db.t4g.micro` + 20 GB `gp3` + Serverless Always Free | **~\$0.00 – \$3.65/tháng** | MVP / Khởi chạy sản phẩm giai đoạn đầu |
| **C. Production On-Demand 24/7** | Đúng cấu hình AWS Pricing Calculator hiện tại (không cam kết năm) | **\$37.27/tháng** (\$447.24/năm) | Vận hành linh hoạt, quy mô 200–500 DAU |
| **D. Production Ổn định (1-Year Commitment)** | 1-Year Compute Savings Plan (EC2) + 1-Year Reserved Instance (`db.t4g.micro`) | **~\$23.50 – \$25.50/tháng** *(giảm thêm ~32–37%)* | Production chạy dài hạn 24/7 |
| **E. High Availability Quy mô lớn** | ALB + 2× EC2 `t3.small` (2 AZs) + Multi-AZ RDS `db.t4g.small` | **~\$115 – \$130/tháng** | Mở rộng > 1.000 người dùng đồng thời |

---

## 5. Chiến lược Tối ưu Chi phí (Cost Optimization Best Practices)
1. **Loại bỏ NAT Gateway (tiết kiệm ~\$32.85/tháng + data processing)**: Thay vì đặt Lambda trong Private Subnet rồi tốn phí NAT Gateway để gọi API giá vàng/tin tức ra Internet, Lambda chạy ngoài VPC và gọi `POST /api/cron/*` lên EC2 có bảo vệ bằng `CRON_SECRET` từ SSM Parameter Store.
2. **Loại bỏ ALB ở giai đoạn MVP/Workshop (tiết kiệm ~\$22/tháng)**: Dùng Nginx reverse proxy trực tiếp trên EC2 kèm Elastic IP, vẫn hỗ trợ đầy đủ SSE (`proxy_buffering off`) và HTTPS (Let's Encrypt/Caddy).
3. **Serverless trả tiền theo lượt (Pay-per-use)**: Toàn bộ 6 cron jobs chạy qua EventBridge Scheduler + Lambda (128 MB RAM) chỉ tốn vài giây mỗi giờ → **\$0.00/tháng**.
4. **Right-sizing & AWS Graviton**: Dùng EC2 `t3.micro` kèm 2 GB Swap và RDS `db.t4g.micro` (AWS Graviton ARM64 tiết kiệm ~20% chi phí & điện năng so với x86); tắt auto-refresh ngầm trên EC2 (`AUTO_REFRESH_PRICES_INTERVAL_MS=0`).
5. **Chính sách Vòng đời & Lưu trữ (Lifecycle & Retention Policies)**:
   - **Amazon ECR Lifecycle Policy**: tự động xóa image cũ, chỉ giữ tối đa **5 images** gần nhất (~450 MB).
   - **CloudWatch Log Retention**: giới hạn **14 ngày** thay vì lưu vô thời hạn (`Never expire`).
   - **Data Rollup Cron (`/api/cron/retention`)**: tự động gộp dữ liệu giá thô cũ thành `DailyPriceRollup` để giữ dung lượng RDS luôn gọn nhẹ dưới 20 GB.
6. **Lộ trình tối ưu dài hạn (Production 1–3 năm)**: Áp dụng **1-Year Compute Savings Plans** (EC2) và **1-Year Reserved Instance** (RDS `db.t4g.micro`) giúp giảm thêm **~32–37%**, đưa tổng chi phí xuống chỉ còn **~\$23.50 – \$25.50/tháng**.

---

## 6. Quản trị Ngân sách, Cost Allocation Tags & Quy trình Clean-up
- **Cost Allocation Tags trong IaC**: Toàn bộ 4 CloudFormation Stacks gắn nhất quán thẻ `Project=goldpulse` và `Environment=prod`, cho phép lọc chi phí chính xác trên **AWS Cost Explorer**.
- **Cảnh báo Ngân sách (AWS Budgets)**: Khuyến nghị tạo **Zero-Spend Budget (\$0.01)** (nếu dùng Free Tier) hoặc **Monthly Cost Budget (\$5 – \$10)** trên **AWS Billing and Cost Management → Budgets** gửi email cảnh báo tại các mốc **80% thực chi** và **100% dự báo**.
- **Quy trình Clean-up triệt để**: Thực hiện theo [CLEANUP_GUIDE.vi.md](../cleanup/CLEANUP_GUIDE.vi.md) hoặc chạy 1 lệnh script tự động [cleanup-aws.sh](../../infrastructure/scripts/cleanup-aws.sh) để xóa sạch 4 CloudFormation stacks theo thứ tự ngược (`04 → 03 → 02 → 01`), dọn rỗng ECR, tắt/xóa CloudWatch Alarms, giải phóng Elastic IP và xóa toàn bộ SSM parameters.
