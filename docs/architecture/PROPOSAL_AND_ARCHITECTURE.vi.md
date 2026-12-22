# Proposal & Kiến trúc Giải pháp: GoldPulse trên AWS (EC2 + Lambda + RDS)

> **Tài liệu này là phần Proposal & Architecture (song ngữ `vi` / `en`) thuộc bộ báo cáo Workshop FCAJ — Region triển khai: `ap-southeast-1` (Asia Pacific - Singapore).**  
> Phiên bản tiếng Anh: [PROPOSAL_AND_ARCHITECTURE.en.md](./PROPOSAL_AND_ARCHITECTURE.en.md) · Tóm tắt nộp nhóm FCAJ: [FCAJ_WORKSHOP_SUMMARY.md](../summary/FCAJ_WORKSHOP_SUMMARY.md)

---

## 1. Tổng quan Bài toán & Vấn đề Thực tế (Problem Statement)

### 1.1. Bối cảnh & Đối tượng Sử dụng (Context & Target Users)
- **Bối cảnh thực tế**: Tại Việt Nam, biến động giá **Vàng** (SJC, DOJI, PNJ, Bảo Tín Minh Châu, vàng thế giới XAU/USD) và giá **Cà phê** (Tây Nguyên: Đắk Lắk, Đắk Nông, Gia Lai, Lâm Đồng; sàn quốc tế Robusta London ICE & Arabica New York ICE) diễn ra liên tục trong ngày. Tuy nhiên, dữ liệu đang phân tán ở nhiều nguồn web/API/RSS khác nhau, thiếu chuẩn hóa lịch sử, không có cảnh báo tức thời và thiếu công cụ định giá danh mục tài sản hay phân tích tác động tin tức.
- **Đối tượng sử dụng mục tiêu**:
  1. **Nhà đầu tư cá nhân & hộ kinh doanh** theo dõi giá vàng, quy đổi giá 1 chỉ / 1 lượng, so sánh chênh lệch nội – ngoại, quản lý danh mục P&L và nhận cảnh báo giá.
  2. **Nông hộ, thương lái & đại lý cà phê Tây Nguyên** cần cập nhật giá nhân xô theo tỉnh, đối chiếu giá sàn quốc tế và theo dõi xu hướng dự báo 7/14/30 ngày.
  3. **Quản trị viên hệ thống (Admin/Ops)** cần giám sát trạng thái các bộ thu thập dữ liệu (crawlers), cảnh báo lỗi tự động và quản lý người dùng theo phân quyền RBAC.

### 1.2. Các Thách thức Kỹ thuật cần Giải quyết trên Cloud
1. **Kết nối thời gian thực 24/7 (Stateful SSE)**: Ứng dụng phát luồng giá trực tiếp qua **Server-Sent Events** (`/api/prices/stream`), đòi hỏi kiến trúc compute chạy ổn định, reverse proxy không buffer và không bị giới hạn timeout serverless ngắn hạn.
2. **Tách tải 6 tác vụ định kỳ (Event-Driven Scheduling)**: Hệ thống có **6 cron jobs** (crawl vàng, crawl cà phê, crawl tin tức & chấm điểm AI Sentiment, bản tin sáng/tối, và rollup/dọn dẹp dữ liệu lịch sử) trước đây phụ thuộc `vercel.json`; cần chuyển sang kiến trúc hướng sự kiện có cơ chế retry và chống mất job (Dead-Letter Queue).
3. **Bảo mật dữ liệu & Quản trị bí mật**: Tách biệt hoàn toàn Cơ sở dữ liệu PostgreSQL vào **Private Subnets** (không public Internet), đóng hoàn toàn SSH port 22, không hard-code credentials trong mã nguồn/Git.
4. **Giám sát tập trung & Tối ưu chi phí**: Gom toàn bộ log ứng dụng & cron về một nơi, có cảnh báo tự động khi có sự cố, đồng thời giữ tổng chi phí phù hợp quy mô sinh viên / SME (tận dụng AWS Free Tier và loại bỏ NAT Gateway / ALB không cần thiết).

---

## 2. Mục tiêu, Phạm vi & Tiêu chí Đo lường Thành công (Objectives, Scope & KPIs)

### 2.1. Mục tiêu & Phạm vi
- Triển khai **GoldPulse** end-to-end trên AWS Region **`ap-southeast-1` (Singapore)** bằng **4 AWS CloudFormation Stacks** phân tầng (tái lập 100%, hỗ trợ dọn dẹp sạch trong 1 lệnh).
- Tích hợp **10 dịch vụ AWS cốt lõi** (+ **AWS IAM** phân quyền Least Privilege, tổng 11 khối dịch vụ trên sơ đồ): **Amazon VPC, Amazon EC2 (Elastic IP), Amazon ECR, Amazon RDS for PostgreSQL 16.16, AWS Lambda, Amazon EventBridge Scheduler, Amazon SQS (DLQ), AWS Systems Manager (Parameter Store & Session Manager), Amazon CloudWatch, Amazon SNS** và **AWS IAM**.
- Đảm bảo **Production thực tế khớp 100% với Architecture Diagram**, đáp ứng toàn diện 5 trụ cột chấm điểm của **AWS Well-Architected Framework**.

### 2.2. Tiêu chí Đo lường Thành công (Success Criteria / KPIs)

| Hạng mục | Tiêu chí đo lường thành công (Target) | Cách kiểm chứng thực tế |
|---|---|---|
| **Tính sẵn sàng & API** | `GET /api/health` trả HTTP `200`, `database: "up"`, thời gian phản hồi `< 200ms` | Kiểm thử `curl` qua SSM Session Manager & Public EIP |
| **Realtime SSE** | `/api/prices/stream` phát ngay `event: snapshot` không bị Nginx buffer | `curl -N -H "Accept: text/event-stream"` & giao diện Live Dashboard |
| **Event-Driven Cron** | Đủ **6/6 lịch EventBridge Scheduler** ở trạng thái `ENABLED`, kích hoạt Lambda thành công (`statusCode: 200`) | AWS Console EventBridge + CloudWatch Logs Insights |
| **Bảo mật (Security)** | `0` port SSH 22 mở; RDS `PubliclyAccessible: false`; `0` secret hard-code; `100%` endpoint `/api/cron/*` chặn truy cập không có `CRON_SECRET` (`401`) | AWS Console Security Groups / RDS / SSM + Negative Security Test (`401`, `FORBIDDEN_PATH`) |
| **Giám sát & Cảnh báo** | **3/3 CloudWatch Alarms** hoạt động; sự cố kích hoạt email **Amazon SNS** trong vòng `< 5 phút` | Failure Injection Test (`FORBIDDEN_PATH`) + ảnh Alarm History & SNS Email |
| **Tối ưu chi phí** | On-Demand `≤ $40/tháng` (thực tế **\$37.27/tháng**), giảm `> 70%` so với kiến trúc ALB + NAT Gateway; chi phí Free Tier `~$0.00–$3.65/tháng` | Link công khai **AWS Pricing Calculator** + Clean-up 0 tài nguyên sót lại |
| **Tính tái lập (IaC)** | Dựng lại & xóa sạch 4 CloudFormation Stacks không lỗi thủ công | 4 template YAML + Vitest IaC consistency tests (`aws-infrastructure.test.ts`) |

---

## 3. Kiến trúc Chi tiết & Luồng Dữ liệu (Architecture & Data Flow)

![Kiến trúc Hệ thống GoldPulse trên AWS (ap-southeast-1 — EC2 + Lambda + RDS Private)](../../screenshots/architecture-diagram.jpg)

> *Ghi chú*: Sơ đồ kiến trúc do sinh viên tự thiết kế bằng **draw.io** sử dụng bộ **AWS Architecture Icons** chính thức, thể hiện đầy đủ 10 luồng dữ liệu đánh số `(1) → (10)` khớp 100% với hạ tầng thực tế triển khai từ 4 CloudFormation Stacks.

### 3.1. Chi tiết các Khối Hạ tầng trên Sơ đồ
1. **AWS Cloud (`ap-southeast-1`) → Custom VPC (`10.0.0.0/16`) trải trên 2 Availability Zones (`ap-southeast-1a`, `ap-southeast-1b`)**:
   - **Internet Gateway (`goldpulse-prod-igw`)**: Cổng kết nối Internet cho các Public Subnets.
   - **Public Subnets (`10.0.1.0/24` AZ1, `10.0.2.0/24` AZ2 — sẵn sàng Multi-AZ)**: Đặt **Amazon EC2** (`t3.micro`: 2 vCPU, 1 GiB RAM + 2 GB Swap, gắn Elastic IP) chạy **Nginx Reverse Proxy** (cổng `80/443`, không mở port `22`) + **Docker Container Next.js Standalone (:3000)**, gắn **IAM Instance Profile (`goldpulse-prod-ec2-profile`)**.
   - **Private Subnets (`10.0.11.0/24` AZ1, `10.0.12.0/24` AZ2 — DB Subnet Group sẵn sàng Multi-AZ)**: Đặt **Amazon RDS for PostgreSQL 16.16** (`db.t4g.micro`, 20 GB `gp3` mã hóa KMS, `PubliclyAccessible: false`, Automated Backups 1 ngày tương thích Free Tier / tùy chọn nâng lên 7 ngày). Route Table Private hoàn toàn không có đường ra Internet; Security Group `rds-sg` chỉ mở TCP `5432` cho đúng nguồn `ec2-sg`.
2. **Các Dịch vụ AWS Managed / Serverless (Ngoài VPC)**:
   - **Amazon ECR (`goldpulse-web`)**: Lưu trữ Docker image tối ưu (~90.23 MB/image), bật **Scan on Push**, mã hóa `AES256` và **Lifecycle Policy** tự động chỉ giữ tối đa **5 images**.
   - **AWS Systems Manager**: **Parameter Store** quản lý 9 tham số dưới `/goldpulse/prod/*` (5 `SecureString`: `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `CRON_SECRET`, `GEMINI_API_KEY` + 4 `String` cấu hình runtime); **Session Manager** cho phép kết nối quản trị EC2 hoàn toàn không cần SSH key hay port 22.
   - **AWS IAM**: Tách biệt **3 IAM Roles theo nguyên tắc Least Privilege** (`goldpulse-prod-ec2-role`, `goldpulse-prod-lambda-cron-role`, `goldpulse-prod-scheduler-role`).
   - **Amazon EventBridge Scheduler**: 6 lịch cron độc lập (`crawl-gold`, `crawl-coffee`, `crawl-news`, `digest-morning`, `digest-evening`, `retention-rollup`), cấu hình `MaximumRetryAttempts: 2`.
   - **AWS Lambda (`goldpulse-prod-cron-trigger`, Node.js 20.x, 128 MB RAM)**: Đọc và cache `CRON_SECRET` (TTL 5 phút) từ SSM, kiểm tra whitelist chống SSRF (`ALLOWED = ['/api/cron/', '/api/alerts/check']`), sau đó gọi `POST /api/cron/*` kèm `Authorization: Bearer <CRON_SECRET>` tới EC2.
   - **Amazon SQS (`goldpulse-prod-cron-dlq`)**: Dead-Letter Queue lưu trữ sự kiện lỗi (retention 14 ngày, bật SQS Managed SSE) nếu EventBridge/Lambda thất bại sau 2 lần retry.
   - **Amazon CloudWatch & Amazon SNS (`goldpulse-prod-ops-alerts`)**: Tập trung 2 Log Groups (`/goldpulse/prod/web` và `/aws/lambda/goldpulse-prod-cron-trigger`, retention 14 ngày) và **3 CloudWatch Alarms** gửi cảnh báo tức thời tới Email quản trị viên.

### 3.2. Chi tiết 10 Luồng Dữ liệu Đánh số `(1) → (10)` trên Sơ đồ
- **`(1)` Web & Realtime SSE**: `User Browser` → `Internet Gateway` → `EC2 Nginx (80/443, proxy_buffering off cho /api/prices/stream)` → `Next.js Container (:3000)`.
- **`(2)` Truy vấn Cơ sở dữ liệu Cô lập**: `EC2 Next.js Container` → `RDS PostgreSQL 16.16 (Private Subnet A, TCP 5432 SSL, SG-to-SG only)`.
- **`(3)` Lập lịch Event-Driven**: `EventBridge Scheduler (6 Schedules)` → kích hoạt `AWS Lambda (goldpulse-prod-cron-trigger)`.
- **`(4)` Lấy Bí mật Cron An toàn**: `AWS Lambda` → `SSM Parameter Store (GetParameter /goldpulse/prod/CRON_SECRET với WithDecryption=true)`.
- **`(5)` Kích hoạt Tác vụ Thu thập**: `AWS Lambda` → `IGW` → `EC2 Nginx` → `POST /api/cron/* (Bearer CRON_SECRET)` → `EC2` gọi outbound tới các nguồn dữ liệu bên ngoài (SJC, DOJI, PNJ, BTMC, Coffee, RSS, Gemini AI) → lưu vào RDS & phát SSE.
- **`(6)` Xử lý Lỗi & Chống mất Job**: Nếu EventBridge/Lambda thất bại sau 2 lần retry → đẩy sự kiện vào `Amazon SQS (goldpulse-prod-cron-dlq)` và báo chỉ số `DLQ Depth Metric` lên CloudWatch.
- **`(7)` Triển khai Container Image**: `EC2` xác thực bằng IAM Role → `docker pull` từ `Amazon ECR (goldpulse-web)`.
- **`(8)` Cấu hình & Quản trị Không SSH**: `EC2` đọc 9 tham số cấu hình từ `SSM Parameter Store` khi chạy `goldpulse-deploy.sh`; quản trị viên kết nối EC2 qua `SSM Session Manager`.
- **`(9)` Thu thập Log & Metric Tập trung**: `EC2 Docker (--log-driver=awslogs)` và `AWS Lambda` đẩy log JSON có cấu trúc và metrics về `Amazon CloudWatch` (retention 14 ngày).
- **`(10)` Cảnh báo Vận hành Tự động**: `3 CloudWatch Alarms` (`EC2 StatusCheckFailed`, `Lambda Errors`, `SQS DLQ Visible Messages`) kích hoạt `Amazon SNS (goldpulse-prod-ops-alerts)` → gửi Email cảnh báo tới quản trị viên.

---

## 4. Căn cứ Lựa chọn Dịch vụ (Service Selection Rationale)

| Dịch vụ AWS đã chọn | Phương án thay thế đã cân nhắc | Căn cứ lựa chọn (Chi phí / Tính sẵn sàng / Bảo mật / Serverless vs Managed) |
|---|---|---|
| **Amazon VPC** *(Custom 2 AZs, Public/Private Subnets)* | Default VPC (mọi tài nguyên public) | Bắt buộc cô lập tầng Database trong **Private Subnets** không có route ra Internet; tạo sẵn 2 AZs (`ap-southeast-1a/1b`) đáp ứng yêu cầu DB Subnet Group và sẵn sàng nâng cấp Multi-AZ. |
| **Amazon EC2** *(`t3.micro` + 2 GB Swap + Nginx + Docker + Elastic IP)* | ECS Fargate + ALB, AWS App Runner, Vercel | Ứng dụng cần giữ kết nối **SSE dài hạn** (`/api/prices/stream`) và Event Bus in-memory; dùng Nginx trực tiếp trên EC2 tiết kiệm **~\$22/tháng** phí ALB, không bị timeout serverless, và tận dụng **750h/tháng Free Tier**. |
| **Amazon RDS for PostgreSQL 16.16** *(`db.t4g.micro`, Private Subnet)* | Tự cài PostgreSQL trên EC2, Amazon DynamoDB | **Managed Database** tự động backup, vá lỗi minor version, mã hóa KMS và tách biệt khỏi compute; dữ liệu giá/danh mục/RBAC có quan hệ chuẩn hóa phù hợp PostgreSQL hơn NoSQL; chip **AWS Graviton (`t4g`)** tiết kiệm ~20% chi phí & năng lượng so với `t3`. |
| **Amazon EventBridge Scheduler + AWS Lambda** *(Node.js 20, 128 MB)* | Crontab cục bộ trên EC2, Lambda đặt trong Private VPC + NAT Gateway | Mô hình **Serverless Event-Driven** trả tiền theo lượt (~1.860 lượt/tháng = **\$0.00** Always Free), tách biệt tải định kỳ khỏi EC2, tích hợp sẵn Retry; đặt Lambda ngoài VPC kèm xác thực `CRON_SECRET` giúp **loại bỏ hoàn toàn NAT Gateway (tiết kiệm ~\$32.85/tháng)**. |
| **Amazon SQS** *(Standard Dead-Letter Queue)* | Chỉ ghi log lỗi, không có hàng đợi lỗi | Đảm bảo **Reliability**: lưu giữ payload cron thất bại sau 2 lần retry tới 14 ngày (bật mã hóa SSE) để điều tra/replay và tạo chỉ số kích hoạt Alarm (`\$0.00` trong 1M req/tháng Free Tier). |
| **AWS Systems Manager** *(Parameter Store & Session Manager)* | AWS Secrets Manager (\$0.40/secret/tháng), SSH Bastion Host | Parameter Store Standard hỗ trợ `SecureString` mã hóa KMS hoàn toàn miễn phí (**\$0.00/tháng**); Session Manager thay thế hoàn toàn SSH, cho phép **đóng 100% port 22** và lưu vết phiên thao tác. |
| **AWS IAM** *(3 Roles Least Privilege)* | Dùng chung 1 Role rộng hoặc Access Key tĩnh | Tuân thủ nghiêm ngặt Security Pillar: không dùng Access Key tĩnh trên server, mỗi dịch vụ (`EC2`, `Lambda`, `Scheduler`) chỉ có đúng quyền tối thiểu theo từng ARN tài nguyên. |
| **Amazon ECR** *(Private Repository)* | Docker Hub Public/Private | Tích hợp IAM native với EC2 không cần lưu mật khẩu Docker, bật **Scan on Push** phát hiện lỗ hổng CVE và **Lifecycle Policy (max 5 images)** giữ chi phí ở mức **~\$0.05/tháng**. |
| **Amazon CloudWatch + Amazon SNS** | Tự dựng ELK/Prometheus/Grafana trên EC2 | **Managed Observability** tích hợp sẵn Docker `awslogs` và Lambda Logs, hỗ trợ Logs Insights và 3 Alarms gửi Email SNS tức thời (**~\$0–\$1/tháng**) mà không tiêu tốn RAM trên EC2 `t3.micro`. |

---

## 5. Đánh giá Chuyên sâu theo AWS Well-Architected Framework

### 5.1. Bảng Tổng hợp 6 Trụ cột

| Trụ cột | Giải pháp cốt lõi áp dụng trong GoldPulse AWS | Bằng chứng triển khai thực tế |
|---|---|---|
| **Operational Excellence** | IaC phân tầng **4 CloudFormation Stacks**; tự động hóa build/deploy (`deploy-ecr.sh`, `goldpulse-deploy.sh`) & clean-up (`cleanup-aws.sh`); structured JSON logging về CloudWatch Logs; GitHub Actions CI + Vitest IaC/Lambda tests. | `infrastructure/cloudformation/01..04*.yaml`, `infrastructure/scripts/*`, `screenshots/08-cloudwatch-logs-insights.jpg` |
| **Security** | **3 IAM Roles Least Privilege**; **RDS Private Subnet** (`PubliclyAccessible: false`, SG-to-SG port `5432`); **không mở SSH port 22** (dùng SSM Session Manager); bắt buộc **IMDSv2**; mã hóa EBS/RDS/SQS/ECR; 5 secrets `SecureString` trong SSM; chống SSRF/CSRF/Rate Limit. | `01-network-security.yaml`, `screenshots/01-sg-ec2.png`, `01-sg-rds.png`, `02-rds-database.jpg`, `05-ssm-parameters.jpg` |
| **Reliability** | **RDS Automated Backups** (1 ngày Free Tier / tham số hóa tới 7–35 ngày); VPC sẵn sàng 2 AZs; Docker `--restart unless-stopped` + `HEALTHCHECK /api/health`; **EventBridge Retry (2 lần) + SQS DLQ (14 ngày)**; **3 CloudWatch Alarms + SNS Email**; crawler dùng `Promise.allSettled`. | `02-database-ecr.yaml`, `04-scheduler-observability.yaml`, `screenshots/07-cloudwatch-alarms.jpg`, `08-cloudwatch-alarm-history.jpg`, `08-sns-alarm-email.jpg` |
| **Performance Efficiency** | Tách 6 cron jobs sang **Serverless Lambda** + tắt auto-refresh trên EC2 (`AUTO_REFRESH_PRICES_INTERVAL_MS=0`); Next.js Standalone (~90 MB) + Nginx `proxy_buffering off` cho SSE; Lambda cache SSM secret 5 phút; RDS Graviton ARM64 + `DailyPriceRollup`. | `Dockerfile`, `infrastructure/nginx/goldpulse.conf`, `04-scheduler-observability.yaml`, `screenshots/03-ecr-images.jpg` |
| **Cost Optimization** | Tổng On-Demand **\$37.27/tháng** (~**\$0.00–\$3.65/tháng** Free Tier), giảm **~70.4%** nhờ bỏ NAT Gateway (-\$32.85) & ALB (-\$22); ECR Lifecycle max 5 images; CloudWatch Logs retention 14 ngày; `DailyPriceRollup`; AWS Budgets & `cleanup-aws.sh`. | [COST_ESTIMATION_AND_OPTIMIZATION.vi.md](../cost/COST_ESTIMATION_AND_OPTIMIZATION.vi.md), `screenshots/aws-pricing-calculator.jpg` |
| **Sustainability** *(Checklist)* | Dùng chip **AWS Graviton ARM64** (`db.t4g.micro` tiết kiệm điện năng), chạy cron serverless không tiêu thụ tài nguyên idle, right-sizing `t3.micro`, và tự động xóa log/image/dữ liệu thô cũ. | `02-database-ecr.yaml`, `03-compute-ec2.yaml`, `04-scheduler-observability.yaml` |

### 5.2. Phân tích Chi tiết Kiểm soát Kỹ thuật theo từng Trụ cột

#### A. Operational Excellence (Vận hành xuất sắc)
- **Infrastructure as Code phân tầng (Blast Radius Isolation)**: Tách thành 4 stack độc lập (`01-network` → `02-data` → `03-compute` → `04-scheduler`) giao tiếp qua `Export / Fn::ImportValue`, giúp nâng cấp tầng Compute hoặc Scheduler mà không ảnh hưởng tới mạng VPC hay dữ liệu RDS.
- **Tự động hóa vòng đời (Deployment & Teardown Automation)**: Script `deploy-ecr.sh` tự động build `linux/amd64` với `schema.postgresql.prisma` và đẩy lên ECR; `goldpulse-deploy.sh` trên EC2 tự lấy secrets từ SSM Parameter Store (không ghi vào git), pull image mới và kiểm tra `/api/health`; `cleanup-aws.sh` dọn sạch toàn bộ hạ tầng theo thứ tự ngược.
- **Kiểm thử tự động hóa cấu hình hạ tầng**: Bộ test `apps/web/tests/aws-infrastructure.test.ts` và `aws-lambda-cron.test.ts` tự động xác minh sự đồng bộ giữa `vercel.json` (6 cron), 4 template CloudFormation, cấu hình Nginx SSE và tài liệu song ngữ trong CI.

#### B. Security (Bảo mật — Tiêu chí trọng tâm)
- **IAM Least Privilege tuyệt đối**:
  - `goldpulse-prod-ec2-role`: Chỉ có `AmazonSSMManagedInstanceCore`, quyền pull duy nhất repository `ecr:repository/goldpulse-*`, đọc tham số dưới `ssm:parameter/goldpulse/prod/*` và đẩy log vào `log-group:/goldpulse/prod/*`.
  - `goldpulse-prod-lambda-cron-role`: Chỉ được đọc **duy nhất 1 tham số** `/goldpulse/prod/CRON_SECRET`, ghi log vào đúng Log Group của Lambda và `sqs:SendMessage` tới đúng `CronDeadLetterQueue.Arn`.
  - `goldpulse-prod-scheduler-role`: Chỉ được `lambda:InvokeFunction` vào `CronTriggerFunction` và `sqs:SendMessage` vào DLQ.
- **Phòng thủ chiều sâu mạng & máy chủ (Defense in Depth)**:
  - **RDS Private Subnet**: `PubliclyAccessible: false`, Private Route Table không có IGW/NAT, `rds-sg` chỉ mở `5432` cho đúng `SourceSecurityGroupId: Ec2SecurityGroup`.
  - **Zero-SSH & IMDSv2**: `ec2-sg` chỉ mở `80/443`, tuyệt đối không mở port `22`; quản trị qua **SSM Session Manager**; bật bắt buộc **IMDSv2** (`HttpTokens: required`) chống đánh cắp credentials qua lỗ hổng SSRF.
- **Bảo vệ Dữ liệu & Ứng dụng**:
  - **Mã hóa at-rest & in-transit**: EBS `gp3` `Encrypted: true`, RDS `StorageEncrypted: true` + bắt buộc `sslmode=require`, SQS `SqsManagedSseEnabled: true`, ECR `AES256` + `ScanOnPush: true`, SSM `SecureString` mã hóa KMS.
  - **Chống SSRF & bảo vệ API**: Lambda chỉ cho phép đường dẫn bắt đầu bằng `/api/cron/` hoặc `/api/alerts/check` và chặn `..` / `://`; ứng dụng bảo vệ bằng `bcrypt`, `JWT HttpOnly`, Same-Origin CSRF, Rate Limiting và xác thực `Bearer CRON_SECRET`.

#### C. Reliability (Độ tin cậy & Khả năng phục hồi)
- **Sao lưu & phục hồi dữ liệu (Backup & Recovery)**: RDS bật Automated Backups (`BackupRetentionPeriod` mặc định 1 ngày cho Free Tier, nâng lên 7–35 ngày chỉ bằng 1 tham số CloudFormation) và `UpdateReplacePolicy: Snapshot`.
- **Chịu lỗi ở tầng Compute & Crawler**: Container chạy `--restart unless-stopped` kèm Docker `HEALTHCHECK` gọi `/api/health`; các crawler nguồn giá/tin tức chạy bằng `Promise.allSettled` kèm retry để lỗi 1 nhà cung cấp (VD: SJC bảo trì) không làm sập toàn bộ chu kỳ cập nhật.
- **Chống mất tác vụ bất đồng bộ**: Cả EventBridge Scheduler (`MaximumRetryAttempts: 2`) và AWS Lambda đều gắn `DeadLetterConfig` về **SQS DLQ** (lưu 14 ngày), kết hợp **3 CloudWatch Alarms** cảnh báo tức thời qua **Amazon SNS**.

#### D. Performance Efficiency (Hiệu năng)
- **Đúng tài nguyên cho từng workload**: Tách tác vụ định kỳ ngắn sang **Serverless Lambda** và tắt vòng lặp tự refresh trên EC2 (`AUTO_REFRESH_PRICES_INTERVAL_MS=0`) giúp EC2 `t3.micro` dành 100% CPU/RAM cho phục vụ người dùng và luồng SSE.
- **Tối ưu truyền tải & truy vấn**: Multi-stage Next.js Standalone giảm dung lượng image xuống **~90.23 MB**; Nginx cấu hình chuyên biệt `proxy_buffering off`, `proxy_cache off`, `proxy_read_timeout 3600s` cho `/api/prices/stream`; Lambda cache `CRON_SECRET` trong RAM 5 phút giảm độ trễ gọi SSM; cron `/api/cron/retention` nén lịch sử thô thành `DailyPriceRollup` giữ truy vấn PostgreSQL luôn nhanh.

#### E. Cost Optimization (Tối ưu chi phí)
- Thiết kế ưu tiên **Serverless + Free Tier + Right-sizing** giúp giảm **~70.4%** chi phí On-Demand (từ ~\$125.85/tháng xuống **\$37.27/tháng**, và **~\$0.00–\$3.65/tháng** trong 12 tháng Free Tier) — xem phân tích chi tiết ở Mục 6 và tài liệu [COST_ESTIMATION_AND_OPTIMIZATION.vi.md](../cost/COST_ESTIMATION_AND_OPTIMIZATION.vi.md).

---

## 6. Tóm tắt Dự toán Ngân sách & Chi phí (Cost Estimation Summary)

> **Link công khai AWS Pricing Calculator (`ap-southeast-1`)**: [GoldPulse AWS Workshop — \$37.27/tháng On-Demand (\$447.24/năm, trả trước \$0.00)](https://calculator.aws/#/estimate?id=b924b1bc6c5d9fd45d6cd434011f56df9a455ddb)  
> Xem bảng chi tiết từng dịch vụ, kịch bản tải, so sánh Trước/Sau tối ưu (~70.4%) và thiết lập AWS Budgets tại: **[COST_ESTIMATION_AND_OPTIMIZATION.vi.md](../cost/COST_ESTIMATION_AND_OPTIMIZATION.vi.md)**.

| Nhóm Dịch vụ AWS | Dịch vụ & Cấu hình (`ap-southeast-1`) | On-Demand (USD/tháng) | Free Tier (12 tháng đầu) |
|---|---|---:|---:|
| **Compute & Storage** | Amazon EC2 `t3.micro` (730h) + 20 GB EBS `gp3` + 10 GB Transfer | \$11.56 | \$0.00 |
| **Network (Public IPv4)** | Amazon VPC + 1 Elastic IP gắn EC2 (`$0.005/giờ`) | \$3.65 | \$0.00 – \$3.65 |
| **Managed Database** | Amazon RDS PostgreSQL 16.16 `db.t4g.micro` (730h) + 20 GB `gp3` | \$21.01 | \$0.00 |
| **Container Registry** | Amazon ECR (`goldpulse-web`, ~0.5 GB, max 5 images) | \$0.05 | \$0.00 |
| **Serverless & Security** | Lambda (1.860 lượt), EventBridge (6 lịch), SQS DLQ, SSM (9 params), IAM, SNS | \$0.00 | \$0.00 |
| **Observability** | Amazon CloudWatch (2 Log Groups 14 ngày + 3 Alarms) | \$1.00 | \$0.00 |
| **TỔNG CỘNG 24/7** | **Toàn bộ hệ thống Production** | **\$37.27/tháng** | **~\$0.00 – \$3.65/tháng** |

---

## 7. Kế hoạch Thực hiện, Quản trị Rủi ro & Bài học Kinh nghiệm

### 7.1. Kế hoạch & Timeline Triển khai (4 Giai đoạn)

| Giai đoạn | Hạng mục công việc chính | Đầu ra bàn giao (Deliverables) |
|---|---|---|
| **Tuần 1** | Khảo sát kiến trúc ứng dụng; tối ưu `Dockerfile` (`public/`, `HEALTHCHECK`, PostgreSQL schema); thêm biến môi trường HTTP/HTTPS linh hoạt; viết hàm Lambda Cron Trigger & unit tests. | `Dockerfile`, `infrastructure/lambda/cron-trigger/`, `aws-lambda-cron.test.ts` |
| **Tuần 2** | Thiết kế & triển khai 4 CloudFormation Stacks (`01-network` → `04-scheduler`) lên `ap-southeast-1`; cấu hình 9 SSM Parameters; đồng bộ Prisma schema lên Private RDS; kiểm thử end-to-end. | `infrastructure/cloudformation/01..04*.yaml`, `goldpulse.conf`, Production Live URL |
| **Tuần 3** | Thu thập ảnh minh chứng AWS Console (Bước 1–7); chạy Failure Injection kiểm chứng CloudWatch Logs Insights, Alarm History & SNS Email; lập AWS Pricing Calculator & tự vẽ sơ đồ draw.io; quay Video Demo. | `screenshots/*`, `aws-pricing-calculator.jpg`, `architecture-diagram.jpg`, `demo/README.md`, `demo/DEMO_SCRIPT.vi.md` |
| **Tuần 4** | Hoàn thiện trọn bộ tài liệu Workshop song ngữ (`vi`/`en`), file Summary nộp FCAJ, chạy kiểm thử tự động CI và chạy kịch bản Clean-up xác minh 0 chi phí. | `docs/**/*.md`, `docs/summary/FCAJ_WORKSHOP_SUMMARY.md`, `cleanup-aws.sh` |

### 7.2. Ma trận Rủi ro & Phương án Giảm thiểu (Risk Management)

| Rủi ro | Mức độ | Phương án giảm thiểu đã áp dụng |
|---|---|---|
| **Phát sinh chi phí ngoài ý muốn** (NAT Gateway, unassociated EIP, để quên RDS) | Cao | Bỏ NAT Gateway & ALB; bật **AWS Budgets Alarm** (ngưỡng \$5–\$10); gắn tags `Project=goldpulse`; chạy `cleanup-aws.sh` ngay sau khi hoàn tất lab & demo. |
| **Lộ thông tin nhạy cảm** (RDS password, JWT/Cron secret, Gemini key) | Cao | Không commit `.env`; lưu 100% secrets dạng `SecureString` trong **SSM Parameter Store**; EC2 chỉ lấy động khi deploy vào file quyền `600`. |
| **Ngắt kết nối hoặc treo luồng SSE qua proxy** | Trung bình | Cấu hình tường minh `proxy_buffering off`, `proxy_cache off`, `proxy_read_timeout 3600s` cho `/api/prices/stream` trong Nginx và kiểm thử tự động trong `aws-infrastructure.test.ts`. |
| **Nguồn crawl bên ngoài (SJC/DOJI/RSS) bị chậm hoặc chặn tạm thời** | Trung bình | Cách ly lỗi từng adapter bằng `Promise.allSettled`, retry 2 lần trên EventBridge + lưu vết lỗi qua `SQS DLQ` và cảnh báo SNS. |
| **Sự cố đơn điểm (Single-AZ) khi mở rộng tải lớn** | Thấp *(phạm vi Workshop)* | Thiết kế sẵn VPC 2 AZs (`Public/Private Subnet A & B`) để chuyển sang Multi-AZ RDS + ALB/Auto Scaling mà không cần dựng lại mạng. |

### 7.3. Khó khăn Thực tế, Xử lý Sự cố & Bài học Kinh nghiệm (Troubleshooting & Reflection)
Trong quá trình triển khai và dọn dẹp thực tế trên AWS `ap-southeast-1`, nhóm đã gặp và xử lý dứt điểm **5 lỗi kỹ thuật thực tế**:
1. **Lỗi Next.js ép HTTPS làm vỡ CSS/JS khi chạy trên HTTP Elastic IP**: Khi build Production, header bảo mật `Strict-Transport-Security` và chỉ thị CSP `upgrade-insecure-requests` khiến trình duyệt tự nâng các file static sang `https://` dù EC2 đang chạy HTTP thuần cổng 80. **Giải pháp**: Tham số hóa `ENABLE_HTTPS_HEADERS=false`, `COOKIE_SECURE=false` trong SSM và bổ sung `proxy_hide_header` + chính sách CSP tương thích HTTP trong `infrastructure/nginx/goldpulse.conf` và Stack 03.
2. **Lỗi tạo RDS PostgreSQL trên AWS Free Tier (`BackupRetentionPeriod` & `EngineVersion`)**: Thiết lập mặc định `BackupRetentionPeriod: 7` hoặc phiên bản Postgres không khớp danh sách hỗ trợ mới nhất tại `ap-southeast-1` làm CloudFormation rollback. **Giải pháp**: Tham số hóa `DbEngineVersion` (mặc định `'16.16'`) và `BackupRetentionPeriod` (mặc định `1` ngày tương thích Free Tier, dễ dàng đổi lên `7` khi lên gói trả phí).
3. **Giới hạn RAM 1 GiB của EC2 `t3.micro` khi chạy Docker + Crawler**: Chạy đồng thời Next.js, Nginx và nhiều tác vụ crawl song song dễ gây áp lực RAM. **Giải pháp**: Tự động tạo **2 GB Swap** trong `UserData` Stack 03, tắt tự động refresh ngầm trên EC2 (`AUTO_REFRESH_PRICES_INTERVAL_MS=0`) và chuyển toàn bộ 6 cron jobs sang Serverless Lambda.
4. **Nginx mặc định gom bộ đệm (buffering) làm trễ luồng SSE `/api/prices/stream`**: Nếu dùng cấu hình proxy mặc định, trình duyệt không nhận ngay sự kiện `snapshot`. **Giải pháp**: Tách riêng `location /api/prices/stream` tắt `proxy_buffering`, tắt `proxy_cache` và nâng `proxy_read_timeout 3600s`.
5. **Lỗi `DELETE_FAILED` trên `EcrRepository` khi Clean-up Stack 02 do multi-arch manifest**: Ảnh Docker build bằng BuildKit tạo các manifest con/attestation khiến xóa từng digest lẻ không làm rỗng hoàn toàn repository. **Giải pháp**: Dùng `aws ecr list-images --query "imageIds"` xuất nguyên mảng JSON đưa vào `aws ecr batch-delete-image` cho tới khi trả `[]` rồi mới xóa Stack 02, đảm bảo dọn dẹp sạch 100% (`0` tài nguyên sót lại).

### 7.4. Định hướng Phát triển & Mở rộng (Future Roadmap)
- **Bảo mật & Tên miền**: Gắn tên miền riêng qua **Amazon Route 53** + chứng chỉ TLS miễn phí (**AWS ACM / Let's Encrypt**) và bật lại `COOKIE_SECURE=true`, `ENABLE_HTTPS_HEADERS=true`, bổ sung **AWS WAF** chống bot/DDoS.
- **Sẵn sàng cao (High Availability)**: Khi lưu lượng vượt 1.000+ người dùng đồng thời, nâng cấp từ cấu trúc 2 AZs có sẵn sang **Application Load Balancer + Auto Scaling Group (EC2)**, **RDS Multi-AZ** và **Amazon ElastiCache (Redis)** để đồng bộ SSE & Rate Limit giữa nhiều node.
- **CI/CD Tự động hoàn toàn**: Tích hợp GitHub Actions dùng **OIDC Federation** (không cần AWS Access Key tĩnh) để tự động build image, push ECR và kích hoạt `SSM Run Command` deploy zero-downtime lên EC2.
