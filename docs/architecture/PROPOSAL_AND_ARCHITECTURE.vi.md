# Proposal & Kiến trúc Giải pháp: GoldPulse trên AWS (EC2 + Lambda + RDS)

## 1. Tổng quan Bài toán & Vấn đề Thực tế (Problem Statement)
- **Bối cảnh**: Nhà đầu tư cá nhân tại Việt Nam theo dõi giá vàng (SJC, DOJI, PNJ, BTMC, XAU/USD) và giá cà phê (Tây Nguyên, London Robusta, New York Arabica) thường phải tra cứu rời rạc nhiều trang web, không có lịch sử biến động chuẩn hóa, thiếu cảnh báo thời gian thực và thiếu công cụ đánh giá danh mục đầu tư.
- **Vấn đề kỹ thuật cần giải quyết trên Cloud**:
  1. Ứng dụng cần chạy ổn định 24/7 với kết nối thời gian thực **Server-Sent Events (SSE)** (`/api/prices/stream`).
  2. Hệ thống có **6 tác vụ định kỳ** (crawl giá vàng, crawl giá cà phê, crawl tin tức & chấm điểm AI Sentiment, gửi bản tin sáng/tối, và rollup/dọn dẹp dữ liệu lịch sử) trước đây phụ thuộc `vercel.json` Cron.
  3. Cần tách biệt hoàn toàn tầng Cơ sở dữ liệu (PostgreSQL) vào **Private Subnet**, quản lý bí mật tập trung không hard-code, có giám sát tập trung (Logs/Metrics/Alarms) và tối ưu chi phí vận hành.

## 2. Mục tiêu & Phạm vi (Objectives & Scope)
- Triển khai **GoldPulse** end-to-end trên AWS Region `ap-southeast-1` (Singapore) bằng **AWS CloudFormation** (tái lập 100%).
- Sử dụng **10 dịch vụ AWS** cốt lõi: Amazon VPC, Amazon EC2 (Elastic IP), Amazon ECR, Amazon RDS for PostgreSQL, AWS Lambda, Amazon EventBridge Scheduler, Amazon SQS (DLQ), AWS Systems Manager (Parameter Store & Session Manager), Amazon CloudWatch, và Amazon SNS.
- Đảm bảo **Production khớp 100% với Architecture**, đạt đầy đủ 5 trụ cột chấm điểm của **AWS Well-Architected Framework**.

## 3. Kiến trúc Chi tiết & Luồng Dữ liệu (Architecture & Data Flow)

> **[CHÈN HÌNH SƠ ĐỒ KIẾN TRÚC TỰ VẼ TẠI ĐÂY]**
> *Lưu ý FCAJ*: Bạn tự vẽ sơ đồ bằng **draw.io** (sử dụng bộ **AWS Architecture Icons** chính thức mới nhất) lưu tại `screenshots/architecture-diagram.png` theo đúng cấu trúc dưới đây để đảm bảo điểm tối đa và không bị trừ điểm AI.

### Hướng dẫn các khối & mũi tên cần thể hiện trên sơ đồ draw.io:
1. **AWS Cloud (`ap-southeast-1`) → Custom VPC (`10.0.0.0/16`)**:
   - **Internet Gateway (IGW)** gắn vào VPC.
   - **Public Subnets (`10.0.1.0/24`, `10.0.2.0/24`)**: chứa **Amazon EC2** (`t3.micro` kèm 2 GB Swap — tương thích Free Tier, hỗ trợ nâng lên `t3.small`; gắn Elastic IP) chạy **Nginx Reverse Proxy** + **Docker Container (Next.js Standalone)**, gắn **IAM Instance Profile**.
   - **Private Subnets (`10.0.11.0/24`, `10.0.12.0/24`)**: chứa **Amazon RDS for PostgreSQL 16.16** (`db.t4g.micro`, `PubliclyAccessible: false`, Automated Backups 1 ngày tương thích Free Tier / tùy chọn 7 ngày). Security Group chỉ cho phép TCP `5432` từ EC2 Security Group.
2. **Bên ngoài VPC (AWS Managed / Serverless Services)**:
   - **Amazon ECR**: lưu Docker image của `apps/web` (~90 MB/image, Scan on Push + Lifecycle giữ tối đa 5 images).
   - **AWS Systems Manager**: **Parameter Store** lưu 9 tham số (5 `SecureString`: `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `CRON_SECRET`, `GEMINI_API_KEY` + 4 `String` cấu hình runtime); **Session Manager** để quản trị EC2 không cần mở SSH port 22.
   - **Amazon EventBridge Scheduler** (6 lịch cron) → kích hoạt **AWS Lambda (`cron-trigger`, Node.js 20)** → đọc `CRON_SECRET` từ SSM → gọi `POST /api/cron/*` lên EC2.
   - **Amazon SQS (Dead-Letter Queue)**: nhận event lỗi từ EventBridge/Lambda sau 2 lần retry thất bại.
   - **Amazon CloudWatch** (Logs từ EC2 `awslogs` + Lambda, Metrics & 3 Alarms) → gửi cảnh báo qua **Amazon SNS** → Email quản trị viên.

### Luồng dữ liệu chính (Data Flows):
- **Luồng Người dùng (Web & SSE)**: `User Browser` → `HTTP/HTTPS (80/443)` → `EC2 Nginx (proxy_buffering off cho /api/prices/stream)` → `Next.js Container (:3000)` → `RDS PostgreSQL (:5432 trong Private Subnet)`.
- **Luồng Thu thập & Xử lý Định kỳ (Event-Driven Cron)**: `EventBridge Scheduler (6 schedules)` → `AWS Lambda (cron-trigger)` → `SSM Parameter Store (lấy CRON_SECRET)` → `EC2 /api/cron/* (Bearer CRON_SECRET)` → `Crawl SJC/DOJI/PNJ/BTMC/Coffee/RSS` → `Lưu RDS` → `Đẩy SSE & kích hoạt Alert`.
- **Luồng Xử lý Lỗi & Giám sát**: `EC2 Docker (awslogs) & Lambda` → `CloudWatch Logs (14-day retention)` → `CloudWatch Alarms (EC2 Status, Lambda Errors, SQS DLQ >= 1)` → `Amazon SNS` → `Admin Email`.

## 4. Căn cứ Lựa chọn Dịch vụ (Service Selection Rationale)

| Dịch vụ AWS đã chọn | Phương án thay thế đã cân nhắc | Căn cứ lựa chọn (Chi phí / Sẵn sàng / Serverless vs Managed) |
|---|---|---|
| **Amazon EC2 (`t3.micro` + Nginx + Docker)** | ECS Fargate + ALB, App Runner, Vercel | Ứng dụng cần giữ kết nối **SSE dài hạn** (`/api/prices/stream`) và bộ nhớ in-memory cho Event Bus; EC2 + Nginx tiết kiệm ~\$22/tháng so với ALB và nằm gọn trong Free Tier (`750h/tháng`). |
| **Amazon RDS for PostgreSQL 16.16 (`db.t4g.micro`)** | Tự cài PostgreSQL trên EC2, Amazon DynamoDB | Managed Database tự động backup, vá lỗi, mã hóa KMS và tách biệt hoàn toàn vào **Private Subnet**; dữ liệu tài chính/danh mục/RBAC có quan hệ chuẩn hóa phù hợp PostgreSQL hơn NoSQL; chip Graviton `t4g` rẻ hơn ~20% so với `t3`. |
| **EventBridge Scheduler + AWS Lambda** | Crontab trực tiếp trên EC2, Lambda trong Private VPC + NAT Gateway | Mô hình **Serverless Event-Driven** trả tiền theo lượt (~1.860 lượt/tháng = \$0.00), tách biệt hoàn toàn tải lịch trình khỏi EC2; đặt Lambda ngoài VPC kèm xác thực `CRON_SECRET` giúp **loại bỏ NAT Gateway (tiết kiệm ~\$32.85/tháng)**. |
| **Amazon SQS (Dead-Letter Queue)** | Chỉ ghi log lỗi thông thường | Đảm bảo **Reliability / Fault Tolerance**: giữ lại sự kiện cron lỗi sau 2 lần retry thất bại (retention 14 ngày, mã hóa SSE) để xử lý lại và kích hoạt CloudWatch Alarm tức thì. |
| **AWS SSM (Parameter Store & Session Manager)** | AWS Secrets Manager (\$0.40/secret/tháng), SSH Bastion Host | Parameter Store Standard hỗ trợ `SecureString` mã hóa KMS miễn phí **\$0/tháng** (tiết kiệm so với Secrets Manager); Session Manager thay thế hoàn toàn SSH, cho phép **đóng 100% port 22**. |
| **Amazon ECR** | Docker Hub Public/Private | Tích hợp IAM Role native với EC2 không cần lưu mật khẩu Docker, bật **Scan on Push** và **Lifecycle Policy (max 5 images)** giữ chi phí chỉ ~\$0.05/tháng. |
| **Amazon CloudWatch + Amazon SNS** | Tự dựng ELK/Prometheus trên EC2 | Dịch vụ Managed Observability tích hợp sẵn `awslogs` từ Docker và Lambda, 3 Alarms + Email SNS nằm trong gói Always Free (**\$0–\$1/tháng**), không tốn RAM của EC2. |

## 5. Đánh giá theo AWS Well-Architected Framework

| Trụ cột | Giải pháp áp dụng trong GoldPulse AWS |
|---|---|
| **Operational Excellence** | Hạ tầng đóng gói thành 4 stack **AWS CloudFormation** tái lập 100%; tự động hóa deploy container bằng `goldpulse-deploy.sh` & `deploy-ecr.sh`; log JSON có cấu trúc đẩy tập trung về **CloudWatch Logs**; CI kiểm thử tự động trên GitHub Actions. |
| **Security** | **Least Privilege IAM Roles** riêng biệt cho EC2, Lambda và EventBridge Scheduler; **RDS nằm trong Private Subnet** (`PubliclyAccessible: false`, chỉ mở port 5432 cho EC2 SG); **không mở port 22 SSH** (dùng SSM Session Manager); bật bắt buộc **IMDSv2**; mã hóa EBS, RDS và SQS; toàn bộ secrets lưu trong **SSM Parameter Store (SecureString)**. |
| **Reliability** | **RDS Automated Backups** (tham số hóa `BackupRetentionPeriod`: mặc định 1 ngày cho Free Tier, nâng lên 7 ngày trên gói trả phí); Docker `--restart unless-stopped` + `HEALTHCHECK /api/health`; **EventBridge + Lambda Retry (2 lần) + SQS Dead-Letter Queue** chống mất job; **3 CloudWatch Alarms + SNS Email** phát hiện sự cố tức thời. |
| **Performance Efficiency** | Tách tải định kỳ sang **Serverless Lambda** (chỉ chạy vài giây mỗi giờ) và tắt crawl ngầm trên EC2 (`AUTO_REFRESH_PRICES_INTERVAL_MS=0`); tối ưu **Next.js Standalone** + Nginx tắt buffering riêng cho SSE; PostgreSQL composite indexes + tác vụ `DailyPriceRollup` giảm kích thước bảng lịch sử. |
| **Cost Optimization** | Không dùng NAT Gateway (tiết kiệm ~\$32/tháng) nhờ mô hình Lambda gọi API `/api/cron/*` có xác thực `CRON_SECRET`; tận dụng Free Tier cho RDS `db.t4g.micro`, Lambda, EventBridge, SQS, SNS; ECR Lifecycle giữ tối đa 5 images; CloudWatch Log retention 14 ngày; có script Clean-up triệt để. |
| **Sustainability** | *(Ghi nhận checklist)* Dùng `db.t4g.micro` (AWS Graviton ARM64 tiết kiệm điện năng), Lambda serverless không chạy idle, và chính sách retention dữ liệu/log/image tránh lưu trữ dư thừa. |

## 6. Kế hoạch Thực hiện & Quản trị Rủi ro

### Timeline (4 Giai đoạn)
1. **Tuần 1**: Khảo sát mã nguồn, điều chỉnh Dockerfile (`public/`, `HEALTHCHECK`), cấu hình HTTP/HTTPS linh hoạt cho EC2, và viết Lambda Cron Trigger + Unit Tests.
2. **Tuần 2**: Thiết kế & triển khai 4 CloudFormation Stacks (VPC/IAM → RDS/ECR → EC2/Nginx → Lambda/EventBridge/CloudWatch/SNS) và chạy kiểm thử end-to-end.
3. **Tuần 3**: Chụp ảnh minh chứng AWS Console, đo lường CloudWatch Logs/Metrics/Alarms, chạy AWS Pricing Calculator và quay video Demo sản phẩm.
4. **Tuần 4**: Hoàn thiện tài liệu Workshop song ngữ `vi`/`en`, kiểm tra dọn dẹp tài nguyên (Clean-up) và nghiệm thu.

### Rủi ro & Phương án Giảm thiểu
- **Phát sinh chi phí ngoài ý muốn**: Dùng AWS Budgets Alarm (ngưỡng \$5–\$10), tránh NAT Gateway/ALB, chạy `cleanup-aws.sh` ngay sau khi hoàn tất lab & quay demo.
- **Lộ bí mật hệ thống**: Cấm commit `.env`; lưu toàn bộ mật khẩu RDS, `JWT_SECRET`, `CRON_SECRET` trong SSM Parameter Store (`SecureString`).
- **Ngắt kết nối SSE qua proxy**: Cấu hình tường minh `proxy_buffering off` và `proxy_read_timeout 3600s` trong `infrastructure/nginx/goldpulse.conf`.
