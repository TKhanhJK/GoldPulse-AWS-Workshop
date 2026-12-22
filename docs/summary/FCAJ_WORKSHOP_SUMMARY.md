# FCAJ Workshop Submission Summary — GoldPulse on AWS

> **Bản tóm tắt kỹ thuật nộp nhóm (Group Summary `.md`) cho cổng [FCAJ Submission](https://fcj.awsstudygroup.com/)** — Song ngữ tóm lược EN / VI · **AWS Region**: `ap-southeast-1` (Asia Pacific - Singapore)

---

## 1. Thông tin Tổng quan Dự án (Project & Submission Metadata)

| Hạng mục / Field | Chi tiết / Details |
|---|---|
| **Tên Workshop / Project Name** | **GoldPulse on AWS** — Real-time Vietnam Gold & Coffee Market Tracking, AI Forecasting, Portfolio Valuation & Event-Driven Alerting Platform |
| **AWS Region** | `ap-southeast-1` (Asia Pacific - Singapore) |
| **Repository (IaC & Source Code)** | `https://github.com/TKhanhJK/GoldPulse-AWS-Workshop` *(nhánh chính `main` & `aws-workshop`)* |
| **Số dịch vụ AWS tích hợp** | **10 dịch vụ cốt lõi + AWS IAM** *(11 khối dịch vụ trên sơ đồ)*: Amazon VPC, Amazon EC2 (Elastic IP), Amazon ECR, Amazon RDS for PostgreSQL 16.16, AWS Lambda, Amazon EventBridge Scheduler, Amazon SQS (DLQ), AWS Systems Manager (Parameter Store & Session Manager), Amazon CloudWatch, Amazon SNS, AWS IAM |
| **Infrastructure as Code (IaC)** | **4 AWS CloudFormation Stacks** phân tầng (`01-network` → `02-data` → `03-compute` → `04-scheduler`), tái lập 100% |
| **Sơ đồ Kiến trúc & File `.xml`** | Tự thiết kế bằng draw.io (bộ AWS4 Icons chính thức): [screenshots/architecture-diagram.jpg](../../screenshots/architecture-diagram.jpg) *(Nộp kèm file `.xml` xuất trực tiếp từ bản draw.io tự vẽ trên FCAJ Submission)* |
| **Dự toán Chi phí (Public Estimate)** | **[AWS Pricing Calculator — \$37.27/tháng On-Demand (\$447.24/năm, trả trước \$0.00)](https://calculator.aws/#/estimate?id=b924b1bc6c5d9fd45d6cd434011f56df9a455ddb)** · Free Tier: **~\$0.00 – \$3.65/tháng** · Giảm **~70.4%** so với kiến trúc phổ thông ALB + NAT Gateway |
| **Demo & Minh chứng Sản phẩm** | **[Video Demo sản phẩm (Google Drive)](https://drive.google.com/file/d/1CeLKEYnoqMYVeH1RjeORmffro1xcE315/view?usp=sharing)** · [demo/README.md](../../demo/README.md) · [demo/DEMO_SCRIPT.vi.md](../../demo/DEMO_SCRIPT.vi.md) · 17 ảnh minh chứng (15 ảnh AWS Console + sơ đồ kiến trúc + Pricing Calculator) tại [screenshots/](../../screenshots/) |

---

## 2. Bài toán Thực tế & Mục tiêu Giải pháp (Problem Statement & Objectives)

- **Vấn đề thực tế**: Nhà đầu tư cá nhân và thương lái nông sản tại Việt Nam phải tra cứu giá **Vàng** (SJC, DOJI, PNJ, BTMC, XAU/USD) và **Cà phê** (Tây Nguyên & sàn quốc tế London Robusta / New York Arabica) rời rạc từ nhiều nguồn web/RSS, không có lịch sử chuẩn hóa, không có cảnh báo thời gian thực (SSE) và thiếu công cụ đánh giá danh mục P&L / dự báo định lượng.
- **Thách thức Cloud Engineering được giải quyết trên AWS**:
  1. Vận hành ứng dụng **Next.js 15 Standalone** 24/7 với kết nối thời gian thực **Server-Sent Events (`/api/prices/stream`)** qua **Nginx** tắt buffering (`proxy_buffering off`).
  2. Chuyển đổi toàn bộ **6 cron jobs** định kỳ từ `vercel.json` sang kiến trúc hướng sự kiện **EventBridge Scheduler + AWS Lambda + SQS Dead-Letter Queue**.
  3. Cô lập hoàn toàn **RDS PostgreSQL 16.16** trong **Private Subnets** (`PubliclyAccessible: false`), đóng 100% **SSH port 22** (quản trị qua **SSM Session Manager**), mã hóa toàn bộ secrets trong **SSM Parameter Store (`SecureString`)**.
  4. Giám sát tập trung qua **CloudWatch Logs Insights + 3 CloudWatch Alarms → Amazon SNS Email**, đồng thời tối ưu chi phí vận hành xuống **\$37.27/tháng On-Demand** (~**\$0.00–\$3.65/tháng** Free Tier).

---

## 3. Kiến trúc AWS & Luồng Dữ liệu (Architecture & 10 Data Flows)

![GoldPulse AWS Production Architecture (ap-southeast-1 — EC2 + Lambda + Private RDS)](../../screenshots/architecture-diagram.jpg)

### 4 CloudFormation Stacks Triển khai Thực tế
1. **`goldpulse-prod-01-network`** ([01-network-security.yaml](../../infrastructure/cloudformation/01-network-security.yaml)): Custom VPC (`10.0.0.0/16`) trên 2 AZs (`ap-southeast-1a/1b`), 2 Public Subnets (`10.0.1.0/24`, `10.0.2.0/24`), 2 Private Subnets (`10.0.11.0/24`, `10.0.12.0/24`), IGW, `ec2-sg` (`80/443`, không port `22`), `rds-sg` (`5432` chỉ từ `ec2-sg`), IAM Role Least Privilege cho EC2.
2. **`goldpulse-prod-02-data`** ([02-database-ecr.yaml](../../infrastructure/cloudformation/02-database-ecr.yaml)): Amazon RDS PostgreSQL `16.16` (`db.t4g.micro` Graviton, 20 GB `gp3` encrypted, `PubliclyAccessible: false`, backup 1 ngày Free Tier / tham số hóa 7 ngày) + Amazon ECR `goldpulse-web` (`ScanOnPush`, `AES256`, Lifecycle giữ tối đa 5 images).
3. **`goldpulse-prod-03-compute`** ([03-compute-ec2.yaml](../../infrastructure/cloudformation/03-compute-ec2.yaml)): Amazon EC2 (`t3.micro` + 2 GB Swap + Elastic IP, EBS 20 GB `gp3` encrypted, bắt buộc **IMDSv2**), Nginx Reverse Proxy hỗ trợ SSE, script `goldpulse-deploy.sh` kéo secrets từ SSM & đẩy log Docker về CloudWatch (`/goldpulse/prod/web`, retention 14 ngày).
4. **`goldpulse-prod-04-scheduler`** ([04-scheduler-observability.yaml](../../infrastructure/cloudformation/04-scheduler-observability.yaml)): AWS Lambda `goldpulse-prod-cron-trigger` (Node.js 20, 128 MB, đọc & cache `CRON_SECRET` từ SSM, chống SSRF allowlist), **6 EventBridge Schedules** (`MaximumRetryAttempts: 2`), **SQS DLQ** (`goldpulse-prod-cron-dlq`, 14d SSE), **3 CloudWatch Alarms** (`ec2-status-failed`, `lambda-cron-errors`, `cron-dlq-messages`) và **SNS Topic** (`goldpulse-prod-ops-alerts`).

### Tóm tắt 10 Luồng Dữ liệu Khớp Sơ đồ
- `(1)` User Browser → IGW → EC2 Nginx (`80/443`, `/api/prices/stream` SSE) → Next.js Container (:3000).
- `(2)` EC2 → Private RDS PostgreSQL 16.16 (`TCP 5432 SSL`, SG-to-SG only).
- `(3) → (5)` EventBridge Scheduler (6 jobs) → AWS Lambda → SSM (`GetParameter CRON_SECRET`) → `POST /api/cron/*` lên EC2 (`Bearer CRON_SECRET`) → Crawl nguồn ngoài & lưu RDS.
- `(6)` EventBridge/Lambda lỗi sau 2 retries → Amazon SQS DLQ → DLQ Depth Metric.
- `(7) → (8)` EC2 `docker pull` từ ECR (IAM Role), đọc 9 SSM Parameters & quản trị qua SSM Session Manager.
- `(9) → (10)` EC2 (`awslogs`) & Lambda → CloudWatch (2 Log Groups, 3 Alarms) → Amazon SNS → Admin Email.

---

## 4. Đánh giá AWS Well-Architected Framework (5 Trụ cột Chấm điểm + Sustainability)

| Trụ cột (Pillar) | Giải pháp triển khai thực tế trong GoldPulse AWS |
|---|---|
| **Operational Excellence** | 4 CloudFormation Stacks phân tầng; tự động hóa build/deploy/cleanup (`deploy-ecr.sh`, `goldpulse-deploy.sh`, `cleanup-aws.sh`); structured JSON logs về CloudWatch Logs Insights; CI GitHub Actions + Vitest IaC/Lambda tests. |
| **Security** | **3 IAM Roles Least Privilege** (`ec2-role`, `lambda-cron-role`, `scheduler-role`); **RDS Private Subnet** (`PubliclyAccessible: false`, SG-to-SG `5432`); **Zero SSH port 22** (SSM Session Manager); bắt buộc **IMDSv2**; mã hóa EBS/RDS/SQS/ECR; 5 secrets `SecureString` trong SSM; Lambda SSRF allowlist & API `401` guard. |
| **Reliability** | RDS Automated Backups (1d Free Tier / tham số hóa 7–35d) + VPC sẵn sàng 2 AZs; Docker `--restart unless-stopped` + `HEALTHCHECK /api/health`; EventBridge Retry (2×) + **SQS DLQ (14 ngày)**; **3 CloudWatch Alarms → SNS Email**; `Promise.allSettled` cách ly lỗi từng crawler. |
| **Performance Efficiency** | Tách 6 cron jobs sang Serverless Lambda (`AUTO_REFRESH_PRICES_INTERVAL_MS=0` trên EC2); Next.js Standalone (~90.23 MB); Nginx tắt buffering cho SSE; Lambda cache SSM secret 5 phút; RDS Graviton ARM64 + `DailyPriceRollup`. |
| **Cost Optimization** | **\$37.27/tháng** On-Demand (**~\$0.00–\$3.65/tháng** Free Tier), **tiết kiệm ~70.4%** nhờ bỏ NAT Gateway (-\$32.85) & ALB (-\$22); ECR max 5 images; CloudWatch Logs retention 14 ngày; AWS Budgets + `cleanup-aws.sh`. |
| **Sustainability** *(Checklist)* | Chip AWS Graviton ARM64 (`db.t4g.micro`), Serverless Lambda không chạy idle, right-sizing `t3.micro`, và chính sách retention dữ liệu/log/image tự động. |

---

## 5. Dự toán & Tối ưu Chi phí (Cost Estimation & Optimization)

![AWS Pricing Calculator — GoldPulse Monthly Estimate: \$37.27/month](../../screenshots/aws-pricing-calculator.jpg)

| Nhóm dịch vụ (`ap-southeast-1`) | On-Demand (USD/tháng) | Free Tier (12 tháng đầu) | Tối ưu đã áp dụng |
|---|---:|---:|---|
| Amazon EC2 `t3.micro` + 20 GB EBS `gp3` + 10 GB Transfer | \$11.56 | \$0.00 | Right-sizing + 2 GB Swap + Nginx thay ALB (**-\$22/tháng**) |
| Amazon VPC (1 Elastic IP gắn EC2) | \$3.65 | \$0.00 – \$3.65 | Bỏ NAT Gateway nhờ Lambda gọi API xác thực (**-\$32.85/tháng**) |
| Amazon RDS PostgreSQL `db.t4g.micro` + 20 GB `gp3` | \$21.01 | \$0.00 | Chip Graviton ARM64 + `DailyPriceRollup` nén dữ liệu |
| Amazon ECR (`goldpulse-web`, ~0.5 GB) | \$0.05 | \$0.00 | Lifecycle Policy chỉ giữ 5 images gần nhất |
| Amazon CloudWatch (2 Log Groups 14d + 3 Alarms) | \$1.00 | \$0.00 | Log retention 14 ngày (không để `Never expire`) |
| Lambda + EventBridge (6 lịch) + SQS DLQ + SNS + SSM + IAM | \$0.00 | \$0.00 | Serverless pay-per-use nằm trọn hạn mức Always Free |
| **TỔNG CỘNG (24/7)** | **\$37.27/tháng** *(\$447.24/năm)* | **~\$0.00 – \$3.65/tháng** | **Giảm ~70.4% so với baseline (~\$125.85/tháng)** |

*(Chi tiết phân tích kịch bản tải, 1-Year Savings Plans/RI và AWS Budgets xem tại [COST_ESTIMATION_AND_OPTIMIZATION.vi.md](../cost/COST_ESTIMATION_AND_OPTIMIZATION.vi.md) / [EN](../cost/COST_ESTIMATION_AND_OPTIMIZATION.en.md).)*

---

## 6. Minh chứng AWS Console, Kiểm thử & Clean-up

### 6.1. Bảng Minh chứng 17 Ảnh AWS Console, Sơ đồ & Pricing Calculator
| Bước / Hạng mục | Tệp ảnh minh chứng (`screenshots/`) | Xác nhận kỹ thuật |
|---|---|---|
| **Kiến trúc & Chi phí** | `architecture-diagram.jpg`, `aws-pricing-calculator.jpg` | Sơ đồ draw.io tự vẽ (10 flows) & Calculator `\$37.27/tháng` |
| **Stack 01 (VPC & SG)** | `01-vpc-resource-map.jpg`, `01-sg-ec2.png`, `01-sg-rds.png` | 2 Public + 2 Private Subnets, `0` port 22 SSH, RDS `5432` từ `ec2-sg` |
| **Stack 02 (RDS & ECR)** | `02-rds-database.jpg`, `02-ecr-repository.png` | RDS PG 16.16 `Publicly accessible: No`, ECR Private Repo |
| **Build & Push Image** | `03-ecr-images.jpg`, `03-ecr-image-details.jpg` | Image `goldpulse-web:latest` (90.23 MB, Active) |
| **SSM & EC2 Deploy** | `05-ssm-parameters.jpg`, `06-session-manager-health.jpg` | 9 tham số `/goldpulse/prod/*` (5 `SecureString`), `/api/health` OK via Session Manager |
| **Stack 04 (Cron & Alarms)** | `07-eventbridge-schedules.jpg`, `07-lambda-function.jpg`, `07-cloudwatch-alarms.jpg` | 6 Schedules `Enabled`, Lambda Node.js 20, 3 CloudWatch Alarms `OK` |
| **Testing & SNS Alert** | `08-cloudwatch-logs-insights.jpg`, `08-cloudwatch-alarm-history.jpg`, `08-sns-alarm-email.jpg` | Log tập trung EC2+Lambda, test `FORBIDDEN_PATH` kích hoạt Alarm → Email SNS thật |

### 6.2. Kiểm thử Tự động & Dọn dẹp Tài nguyên (Clean-up)
- **Automated Verification**: `npm run lint`, `npm run typecheck`, `npm test` (**49 test files / 295 tests passed**: `@goldpulse/web` 262 + `@goldpulse/crawler` 24 + `@goldpulse/database` 9 — bao gồm `aws-infrastructure.test.ts`, `aws-lambda-cron.test.ts`, `deployment-docs.test.ts`).
- **Clean-up 0 Chi phí (Đã thực thi & xác minh ngày 22/12/2026)**: Đã xóa toàn bộ tài nguyên theo đúng thứ tự ngược `Stack 04 → 03 → Empty ECR & Stack 02 → Stack 01 → 9/9 SSM Parameters` ([cleanup-aws.sh](../../infrastructure/scripts/cleanup-aws.sh)) và kiểm toán AWS CLI xác nhận **0 CFN Stacks, 0 EC2, 0 Elastic IPs, 0 RDS/Snapshots, 0 ECR, 0 CloudWatch Logs/Alarms, 0 EventBridge/SQS/SNS, 0 SSM Parameters** ([CLEANUP_GUIDE.vi.md](../cleanup/CLEANUP_GUIDE.vi.md) / [EN](../cleanup/CLEANUP_GUIDE.en.md)).

---

## 7. Mục lục Tài liệu Song ngữ (`VI` / `EN`) & Ánh xạ Hugo FCAJ Template

| Nội dung trong Báo cáo FCAJ | Tiếng Việt (`vi`) | English (`en`) |
|---|---|---|
| **Mục 2 — Proposal & Architecture** | [PROPOSAL_AND_ARCHITECTURE.vi.md](../architecture/PROPOSAL_AND_ARCHITECTURE.vi.md) | [PROPOSAL_AND_ARCHITECTURE.en.md](../architecture/PROPOSAL_AND_ARCHITECTURE.en.md) |
| **Mục 5 — Workshop Lab Guide (5.1–5.4)** | [STEP_BY_STEP_LAB_GUIDE.vi.md](../labs/STEP_BY_STEP_LAB_GUIDE.vi.md) | [STEP_BY_STEP_LAB_GUIDE.en.md](../labs/STEP_BY_STEP_LAB_GUIDE.en.md) |
| **Mục 5.5 — Testing & Observability** | [TESTING_AND_OBSERVABILITY.vi.md](../testing/TESTING_AND_OBSERVABILITY.vi.md) | [TESTING_AND_OBSERVABILITY.en.md](../testing/TESTING_AND_OBSERVABILITY.en.md) |
| **Mục 2 & 5.5 — Cost Estimation (Bắt buộc)** | [COST_ESTIMATION_AND_OPTIMIZATION.vi.md](../cost/COST_ESTIMATION_AND_OPTIMIZATION.vi.md) | [COST_ESTIMATION_AND_OPTIMIZATION.en.md](../cost/COST_ESTIMATION_AND_OPTIMIZATION.en.md) |
| **Mục 5.6 — Clean-up Guide** | [CLEANUP_GUIDE.vi.md](../cleanup/CLEANUP_GUIDE.vi.md) | [CLEANUP_GUIDE.en.md](../cleanup/CLEANUP_GUIDE.en.md) |

### Checklist Tự rà soát Barem 4.5 Điểm FCAJ
- [x] **Architecture / Production (3.0đ)**: Sơ đồ tự vẽ đúng AWS Icons + 10 flows khớp 100% Production; đầy đủ bảng Service Selection Rationale & 5 trụ cột Well-Architected + Sustainability checklist.
- [x] **Workshop / Trình bày (1.0đ)**: Đầy đủ song ngữ `VI / EN`, Step-by-step tái lập bằng 4 CloudFormation Stacks, 15 ảnh AWS Console + sơ đồ + Pricing Calculator, Testing & CloudWatch/SNS Alert, **Cost Estimation bằng AWS Pricing Calculator**, và Clean-up triệt để.
- [x] **Demo (0.5đ)**: Sản phẩm chạy thực tế trên AWS EC2 + RDS Private, kèm **[Video Demo (Google Drive)](https://drive.google.com/file/d/1CeLKEYnoqMYVeH1RjeORmffro1xcE315/view?usp=sharing)** và kịch bản chi tiết ([demo/README.md](../../demo/README.md), [demo/DEMO_SCRIPT.vi.md](../../demo/DEMO_SCRIPT.vi.md)).
