# GoldPulse — Nền tảng Theo dõi Giá Vàng & Cà Phê Việt Nam, Dự báo AI, Danh mục Tài sản & Tin tức Chính sách

[![Next.js 15](https://img.shields.io/badge/Next.js-15.5-black?style=flat&logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue?style=flat&logo=typescript)](https://www.typescriptlang.org/)
[![Prisma ORM](https://img.shields.io/badge/Prisma-5.22-teal?style=flat&logo=prisma)](https://www.prisma.io/)
[![Tailwind CSS](https://img.shields.io/badge/TailwindCSS-3.4-38B2AC?style=flat&logo=tailwind-css)](https://tailwindcss.com/)
[![Vitest](https://img.shields.io/badge/Vitest-2.1-yellow?style=flat&logo=vitest)](https://vitest.dev/)

> **GoldPulse — Fintech Intelligence** là nền tảng phân tích, dự báo và cảnh báo đa tài sản cho thị trường **Vàng Việt Nam** (SJC, DOJI, PNJ, Bảo Tín Minh Châu, XAU/USD) và **Cà phê Tây Nguyên & Quốc tế** (Đắk Lắk, Đắk Nông, Gia Lai, Lâm Đồng, Robusta London ICE, Arabica New York ICE): dữ liệu thời gian thực (SSE + Polling fallback), thị trường cà phê (`/coffee`), phân tích chuyên sâu (`/analytics`), dự báo AI độc lập 7/14/30 ngày kèm kiểm định Walk-Forward MAE/RMSE/MAPE (`/prediction`), quản lý danh mục đầu tư & quy đổi đơn vị (`/portfolio`), cảnh báo thông minh In-App / Browser / Email / Telegram kèm Bản tin thị trường hàng ngày (`/alerts`), Trợ lý AI đa tài sản toàn cục hỗ trợ biểu đồ nội tuyến, song ngữ VI/EN và bảng điều khiển quản trị RBAC (`/admin`).

---

## ☁️ AWS Workshop (FCAJ — `ap-southeast-1` Singapore)

Repository **GoldPulse AWS Workshop** *(đã hợp nhất đầy đủ trên nhánh chính `main` và `aws-workshop`)* đóng gói toàn bộ hạ tầng **Production End-to-End trên AWS** bằng **4 AWS CloudFormation Stacks** tích hợp **10 dịch vụ AWS + AWS IAM** (**Amazon VPC, Amazon EC2 + Elastic IP, Amazon ECR, Amazon RDS for PostgreSQL 16.16 trong Private Subnet, AWS Lambda, Amazon EventBridge Scheduler, Amazon SQS DLQ, AWS SSM Parameter Store & Session Manager, Amazon CloudWatch, Amazon SNS, AWS IAM**).

### 📚 Mục lục Tài liệu Workshop Song ngữ (`VI` / `EN`)

| Hạng mục | Tiếng Việt (`vi`) | English (`en`) |
|---|---|---|
| **1. Proposal & Kiến trúc Giải pháp** | [PROPOSAL_AND_ARCHITECTURE.vi.md](docs/architecture/PROPOSAL_AND_ARCHITECTURE.vi.md) | [PROPOSAL_AND_ARCHITECTURE.en.md](docs/architecture/PROPOSAL_AND_ARCHITECTURE.en.md) |
| **2. Hướng dẫn Triển khai Thực hành (Lab Guide)** | [STEP_BY_STEP_LAB_GUIDE.vi.md](docs/labs/STEP_BY_STEP_LAB_GUIDE.vi.md) | [STEP_BY_STEP_LAB_GUIDE.en.md](docs/labs/STEP_BY_STEP_LAB_GUIDE.en.md) |
| **3. Dự toán & Tối ưu Chi phí (`$37.27/tháng`)** | [COST_ESTIMATION_AND_OPTIMIZATION.vi.md](docs/cost/COST_ESTIMATION_AND_OPTIMIZATION.vi.md) | [COST_ESTIMATION_AND_OPTIMIZATION.en.md](docs/cost/COST_ESTIMATION_AND_OPTIMIZATION.en.md) |
| **4. Kiểm thử, Đo lường & Giám sát (Observability)** | [TESTING_AND_OBSERVABILITY.vi.md](docs/testing/TESTING_AND_OBSERVABILITY.vi.md) | [TESTING_AND_OBSERVABILITY.en.md](docs/testing/TESTING_AND_OBSERVABILITY.en.md) |
| **5. Hướng dẫn Dọn dẹp Tài nguyên (Clean-up)** | [CLEANUP_GUIDE.vi.md](docs/cleanup/CLEANUP_GUIDE.vi.md) | [CLEANUP_GUIDE.en.md](docs/cleanup/CLEANUP_GUIDE.en.md) |
| **6. Tóm tắt Nộp bài FCAJ (Group Summary)** | [FCAJ_WORKSHOP_SUMMARY.md](docs/summary/FCAJ_WORKSHOP_SUMMARY.md) | [FCAJ_WORKSHOP_SUMMARY.md](docs/summary/FCAJ_WORKSHOP_SUMMARY.md) |
| **6. File Summary nộp nhóm FCAJ Submission** | [FCAJ_WORKSHOP_SUMMARY.md](docs/summary/FCAJ_WORKSHOP_SUMMARY.md) *(Song ngữ tóm lược EN/VI)* | [FCAJ_WORKSHOP_SUMMARY.md](docs/summary/FCAJ_WORKSHOP_SUMMARY.md) |

### 🔗 Tài nguyên Hạ tầng, Chi phí & Demo
- **Infrastructure as Code (4 CloudFormation Stacks)**: [01-network-security.yaml](infrastructure/cloudformation/01-network-security.yaml) · [02-database-ecr.yaml](infrastructure/cloudformation/02-database-ecr.yaml) · [03-compute-ec2.yaml](infrastructure/cloudformation/03-compute-ec2.yaml) · [04-scheduler-observability.yaml](infrastructure/cloudformation/04-scheduler-observability.yaml)
- **Serverless Cron & Automation Scripts**: [Lambda Cron Trigger](infrastructure/lambda/cron-trigger/index.mjs) · [Nginx SSE Proxy](infrastructure/nginx/goldpulse.conf) · [deploy-ecr.sh](infrastructure/scripts/deploy-ecr.sh) · [cleanup-aws.sh](infrastructure/scripts/cleanup-aws.sh)
- **AWS Pricing Calculator (Public Share)**: [GoldPulse AWS Workshop — `$37.27/tháng` On-Demand (~`$0.00–$3.65/tháng` Free Tier)](https://calculator.aws/#/estimate?id=b924b1bc6c5d9fd45d6cd434011f56df9a455ddb)
- **Video Demo & Kịch bản**: **[Xem Video Demo (Google Drive)](https://drive.google.com/file/d/1CeLKEYnoqMYVeH1RjeORmffro1xcE315/view?usp=sharing)** · [demo/README.md](demo/README.md) · [demo/DEMO_SCRIPT.vi.md](demo/DEMO_SCRIPT.vi.md)
- **Ảnh minh chứng AWS Console & Sơ đồ**: Thư mục [screenshots/](screenshots/) *(gồm sơ đồ kiến trúc, Bước 1–7, CloudWatch Logs Insights, Alarm History, SNS Email và AWS Pricing Calculator)*

![GoldPulse AWS Production Architecture (ap-southeast-1)](screenshots/architecture-diagram.jpg)

---

## 🌟 Tính năng Cốt lõi

1. **Crawler Engine Đa Tài Sản & Tin Tức (`Promise.allSettled` + Retry + Fault Tolerance)**:
   - **Giá vàng (`IGoldPriceAdapter`)**: Thu thập tự động từ **SJC** (hỗ trợ XML/HTML), **DOJI**, **PNJ** và **Bảo Tín Minh Châu (BTMC)**, hiển thị kèm **logo nhận diện thương hiệu** và quy đổi **giá 1 chỉ** (`1 lượng = 10 chỉ`).
   - **Giá cà phê (`ICoffeePriceAdapter`)**: Thu thập giá nhân xô Tây Nguyên từ **Giacaphe**, **Tin Tây Nguyên / Nông Nghiệp** (`COFFEE_VN_AVG`, Đắk Lắk, Đắk Nông, Gia Lai, Lâm Đồng) và sàn quốc tế **Robusta London / Arabica New York** qua Yahoo Finance.
   - **Tin tức (`INewsAdapter`)**: Thu thập tin chính sách vàng & cà phê mới nhất từ **Ngân hàng Nhà nước (SBV)**, **CafeF** và luồng **RSS báo chí Việt Nam** (VnExpress, Tuổi Trẻ, Thanh Niên, VietNamNet), hỗ trợ làm mới trực tiếp qua `POST /api/news/refresh`, chống trùng lặp bằng `UNIQUE` trên `News.url` và ghi log `CrawlLog` cách ly lỗi.
2. **Thị trường Cà phê (`/coffee`) & Phân tích Chuyên sâu (`/analytics`)**:
   - Theo dõi bảng giá Cà phê nội địa (`VNĐ/kg`) và quốc tế (`USD/tấn`, `USc/lb`), quy đổi Robusta London sang VNĐ/kg kèm chênh lệch nội – ngoại.
   - Lịch sử đa khung thời gian `7d / 30d / 90d / 6m / 1y`, so sánh thương hiệu/vùng miền, quy đổi **XAU/USD** theo **USD/VND** (`1 lượng = 37,5g`), phát hiện phiên biến động bất thường theo **Z-Score** kèm **AI Anomaly Attribution** (tự động gắn tin tức liên quan để lý giải nguyên nhân) và **AI News Intelligence** (`BULLISH / BEARISH / NEUTRAL`, điểm tác động 1–5, Chỉ số Tâm lý Thị trường 0–100).
3. **Dự báo Giá AI Đa biến (`/prediction` — Gold & Coffee AI Prediction)**:
   - Module `apps/web/lib/prediction/` hỗ trợ dự báo **7 / 14 / 30 ngày** cho các mã **Vàng** (SJC, DOJI, PNJ, BTMC, XAU/USD) và **Cà phê** (`COFFEE_VN_AVG`, `COFFEE_DAK_LAK`, `COFFEE_ROBUSTA_LONDON`, `COFFEE_ARABICA_NY`, ...).
   - Tự động **Auto-Tuning tham số (`α, β, φ`)** theo Walk-Forward RMSE cho từng mã, kết hợp **Multivariate Adjustment** (tương quan XAU/USD, ICE Robusta, chỉ báo kỹ thuật RSI/SMA, Tâm lý tin tức AI), hiển thị **Explainable AI Feature Importance (%)**, **khoảng dự báo 95%**, kiểm định **Walk-Forward (`MAE/RMSE/MAPE`)** và **Prediction Audit Log (`PredictionLog`)** chấm điểm thực tế theo thời gian.
4. **Danh mục Đầu tư, Quét Chứng từ AI Vision & Quy đổi Đơn vị (`/portfolio`)**:
   - Ghi nhận tài sản Vàng (`TAEL`) và Cà phê (`KG | TON | LB`), tự động định giá theo thị trường mới nhất, tính tổng giá vốn, lãi/lỗ (**P&L**) quy đổi về **VNĐ** và tích hợp công cụ quy đổi đơn vị tài sản.
   - Tích hợp **Multimodal Receipt & Weigh-Ticket OCR (`POST /api/portfolio/scan-receipt`)** qua **Gemini Vision** (kèm mẫu thử & parser tiếng Việt): quét ảnh hóa đơn mua vàng hoặc phiếu cân cà phê để tự động điền vào danh mục.
5. **Cảnh báo Giá Thông minh (`/alerts` — Multi-Channel Smart Alerts)**:
   - Hỗ trợ 4 điều kiện cho cả Vàng & Cà phê: `ABOVE`, `BELOW`, `PERCENT_UP`, `PERCENT_DOWN`, giới hạn tối đa 20 quy tắc/tài khoản, cooldown 120 phút chống spam và tự cập nhật `baselinePrice`.
   - Gửi đồng thời **Thông báo In-App** (`Notification` + `NotificationBell` tích hợp **Browser Notification**), **Email SMTP / Simulator**, **Telegram Bot API** (`EMAIL | TELEGRAM | BOTH`) và **Bản tin thị trường hàng ngày (08:30 & 17:00)**.
6. **Trợ Lý Tài Chính AI Agentic Copilot Đa Tài Sản Toàn Cục**:
   - Gắn toàn cục qua `GlobalChatboxMount` trong `layout.tsx`, hỗ trợ **phóng to/thu gọn modal**, **Streaming SSE thật từ Gemini (`:streamGenerateContent?alt=sse`)**, quy đổi nhanh **1 chỉ vàng**, kiểm chứng đúng/sai dựa trên DB và **đồng bộ lịch sử hội thoại đa thiết bị trên DB** (`/api/chat/history`, giữ `localStorage` cho khách vãng lai).
   - Kết nối **Google Gemini 4 (`gemini-4-hydrogen`)** với **Smart Model Routing** (tự động định tuyến câu hỏi tra giá nhanh sang `gemini-3.5-flash-lite`, giữ `gemini-4-hydrogen` cho phân tích chuyên sâu), hỗ trợ lọc `thought` & giữ `thoughtSignature`, **Lazy-load + TTL Cache 45s**, nén ngữ cảnh Prompt và **Function Calling (6 công cụ Agentic)**: `get_price_history` (tới `1y`), `run_prediction` (`7/14/30N`), `compare_assets` (so sánh đa tài sản/chéo), `simulate_portfolio` (mô phỏng What-If danh mục), `draft_price_alert` (thẻ xác nhận tạo cảnh báo 1 chạm) và `analyze_market_sentiment` (phân tích tâm lý tin tức); hoạt động cả ở chế độ Local Agentic Fallback, trả về mini-chart Recharts nội tuyến và tích hợp hỏi đáp AI trực tiếp trên **Telegram Bot** (`/ask`).
7. **Xác Thực, Bảo Mật & Trung Tâm Quản Trị (`/admin` — RBAC)**:
   - Đăng ký / Đăng nhập Email & Mật khẩu (**bcrypt** + **JWT HttpOnly Cookie** `gp_token`), **Đăng nhập bằng Google (OAuth 2.0 / OIDC + PKCE S256 + xác thực chữ ký RS256 JWKS)**, liên kết/gỡ liên kết tài khoản Google và **Quên / Đặt lại mật khẩu 1 lần qua Email (`/reset-password`)**.
   - Bảo vệ **CSP**, **Same-Origin CSRF**, **Rate Limiting** (hỗ trợ Upstash Redis REST), chuyển đổi ngôn ngữ **VI / EN** và bảng điều khiển `/admin` phân quyền `ADMIN`.

---

## 🔌 Danh mục RESTful API

| Nhóm | Endpoint | Xác thực | Mô tả |
|---|---|---|---|
| **Giá vàng** | `GET /api/prices/latest` | Công khai | Giá vàng mới nhất kèm `deltaBuy`, `deltaSell`, `spread` (`no-store`) |
| **Realtime** | `GET /api/prices/stream` | Công khai | Luồng Server-Sent Events (SSE) đẩy biến động giá tức thời |
| **Vàng thế giới** | `GET /api/prices/world` | Công khai | Quy đổi XAU/USD → triệu VNĐ/lượng & chênh lệch SJC nội – ngoại |
| **Lịch sử vàng** | `GET /api/prices/history?symbol=SJC_1L&range=7d\|30d\|90d\|6m\|1y` | Công khai | Chuỗi thời gian theo ngày cho biểu đồ |
| **Cà phê** | `GET /api/coffee/{latest,history,world}` | Công khai | Giá cà phê Tây Nguyên & quốc tế, chuỗi lịch sử và quy đổi Robusta/Arabica |
| **Analytics** | `GET /api/analytics/{history,compare,insights}` | Công khai | Lịch sử thống kê, so sánh đa thương hiệu/vùng miền & bất thường Z-Score |
| **AI Prediction** | `GET /api/prediction?symbol=...&days=7\|14\|30` | Công khai | Dự báo Damped Holt 7/14/30 ngày (Vàng & Cà phê), khoảng tin cậy 95%, MAE/RMSE/MAPE |
| **Dự báo nhanh** | `GET /api/forecast?symbol=SJC_1L&days=5` | Công khai | Dự báo ngắn hạn & Wilder RSI / SMA trên Dashboard |
| **Tin tức** | `GET /api/news?page=1&limit=6&category=&source=&q=`, `POST /api/news/refresh` | Công khai | Danh sách tin tức Vàng & Cà phê có phân trang, Sentiment AI, lọc nguồn và làm mới RSS trực tiếp (cooldown 2 phút) |
| **Trợ lý AI** | `POST /api/chat`, `GET\|DELETE /api/chat/history` | Công khai / User | Agentic Copilot đa tài sản (Gemini 4 SSE Streaming + Smart Routing + Function Calling 6 công cụ + biểu đồ JSON + thẻ cảnh báo 1 chạm + đồng bộ lịch sử DB) |
| **Sức khỏe** | `GET /api/health` | Công khai | Kiểm tra trạng thái DB, độ trễ và số client SSE đang kết nối |
| **Auth** | `POST /api/auth/{register,login,logout,forgot-password,reset-password}`, `GET /api/auth/{me,providers,google,google/callback,reset-password}`, `PATCH /api/auth/profile` | Cookie JWT / OIDC | Tài khoản Local & Google OAuth PKCE, đặt lại mật khẩu, cài đặt Telegram & Daily Digest |
| **Danh mục & OCR** | `GET`, `POST`, `PATCH`, `DELETE /api/portfolio`, `POST /api/portfolio/scan-receipt` | User / Public | Quản lý nắm giữ Vàng & Cà phê, tính giá vốn/P&L VNĐ và quét ảnh hóa đơn vàng / phiếu cân cà phê bằng AI Vision |
| **Smart Alerts** | `GET`, `POST`, `PATCH`, `DELETE /api/alerts` | User | Quản lý cảnh báo Vàng & Cà phê (`ABOVE/BELOW/PERCENT_UP/PERCENT_DOWN`, `EMAIL/TELEGRAM/BOTH`, tối đa 20) |
| **In-App & Telegram** | `GET`, `PATCH /api/notifications`, `GET\|POST /api/notifications/telegram/{test,connect,webhook,webhook/setup}` | User / Bot / Admin | Thông báo chưa đọc, Browser Notification, kết nối 1 chạm Telegram (`/start`, `/ask`, `/chatid`, `/price`, `/help`) & cài đặt Webhook |
| **Quét cảnh báo** | `POST /api/alerts/check` | `ADMIN` hoặc `CRON_SECRET` | Quét toàn bộ cảnh báo, tạo In-App Notification, gửi Email và Telegram |
| **Cron** | `GET\|POST /api/cron/{crawl,crawl-coffee,crawl-news,daily-digest}` | `Bearer CRON_SECRET` | Thu thập giá vàng/cà phê/tin tức định kỳ & gửi Bản tin thị trường 08:30 / 17:00 |
| **Admin** | `GET /api/admin/{stats,crawls,alerts,alert-logs,users}`, `POST /api/admin/crawls/trigger`, `PATCH /api/admin/users/[id]`, `PATCH\|DELETE /api/admin/alerts/[id]` | `ADMIN` | Thống kê, giám sát, phân quyền và kích hoạt crawler (`type=prices\|coffee\|news`) |

---

## 🤖 Kiến trúc 4 Trụ cột AI trong GoldPulse

```mermaid
flowchart LR
  User["Người dùng (Web / Telegram)"] --> Copilot["1. Agentic Copilot\n(Smart Routing: gemini-3.5-flash-lite / gemini-4-hydrogen\nSSE Streaming + 6 Function Tools)"]
  User --> Vision["2. Multimodal OCR\n(Gemini Vision quét hóa đơn vàng\n& phiếu cân cà phê)"]
  Crawler["Crawler Đa nguồn\n(SJC/DOJI/PNJ/BTMC + RSS VN)"] --> NewsAI["3. AI News Intelligence\n(Sentiment, Impact 1-5,\nAnomaly Attribution)"]
  Crawler --> PredAI["4. AI Prediction Đa biến\n(Auto-Tuned Damped Holt,\nFeature Importance, Audit Log)"]
  NewsAI --> Copilot
  PredAI --> Copilot
```

---

## 🏗️ Kiến trúc Dự án (Monorepo)

```text
GoldPulse/
├── apps/
│   └── web/                         # Next.js 15 App Router, UI Components, REST API Handlers
│       ├── app/
│       │   ├── api/                 # prices, coffee, analytics, prediction, forecast, news, chat, portfolio, notifications, alerts, auth, cron, admin, health
│       │   ├── coffee/page.tsx      # Thị trường Cà phê Tây Nguyên & Sàn Quốc tế
│       │   ├── analytics/page.tsx   # Advanced Market Analytics (Vàng & Cà phê)
│       │   ├── prediction/page.tsx  # AI Price Prediction (7/14/30d)
│       │   ├── portfolio/page.tsx   # Quản lý Danh mục Tài sản & Quy đổi Đơn vị
│       │   ├── alerts/page.tsx      # Smart Price Alert Management
│       │   ├── admin/page.tsx       # Admin Control Center (RBAC)
│       │   ├── reset-password/page.tsx # Đặt lại mật khẩu qua Email token
│       │   ├── layout.tsx           # Root layout, SEO metadata, fonts, GlobalChatboxMount
│       │   └── page.tsx             # Dashboard trang chủ (SSR + Client Shell)
│       ├── components/              # DashboardShell, SiteNavbar, CoffeeMarketPage, PortfolioDashboard, AnalyticsDashboard, AiPredictionDashboard, SmartAlertsPage, AiChatbox, ...
│       ├── lib/
│       │   ├── prediction/          # Module AI Prediction độc lập (model.ts, explainer.ts, service.ts, index.ts)
│       │   └── ...                  # auth, google-oauth, password-reset, alert-engine, daily-digest-service, email-service, telegram-service, portfolio-math, realtime-service, chat-service, rate-limit, redis-rest, ...
│       └── tests/                   # 44 test suites (262 tests, Vitest — gồm AWS Lambda & IaC tests)
├── packages/
│   ├── types/                       # Shared DTOs & Adapter Interfaces
│   ├── database/                    # Prisma schema (10 models — SQLite & PostgreSQL), Client singleton, Seed script (9 tests)
│   └── crawler/                     # Gold (SJC, DOJI, PNJ, BTMC), Coffee (Giacaphe, TinTayNguyen, World) & News (SBV, CafeF, Coffee) Crawler Services & Adapters (24 tests)
├── infrastructure/                  # AWS CloudFormation (4 stacks), Lambda Cron Trigger, Nginx SSE & Clean-up scripts
├── docs/
│   ├── architecture/                # Proposal & Solution Architecture (vi/en)
│   ├── labs/                        # Step-by-Step AWS Lab Guide (vi/en)
│   ├── cost/                        # AWS Cost Estimation & Optimization (vi/en)
│   ├── testing/                     # Testing, Validation & Observability (vi/en)
│   ├── cleanup/                     # AWS Resource Clean-up Guide (vi/en)
│   ├── summary/                     # FCAJ Workshop Group Summary (FCAJ_WORKSHOP_SUMMARY.md)
│   ├── PRODUCT_DESIGN.md
│   └── TECHNICAL_SPECIFICATION.md
├── demo/                            # Video Demo (Google Drive) & Kịch bản quay Demo AWS Workshop
├── screenshots/                     # Ảnh minh chứng AWS Console, CloudWatch/SNS & Pricing Calculator
├── vercel.json                      # Cấu hình 6 Cron Jobs định kỳ (ánh xạ sang EventBridge Scheduler + Lambda trên AWS)
├── Dockerfile                       # Multi-stage Next.js standalone container
└── package.json                     # Workspaces configuration
```

---

## 🚀 Hướng dẫn Cài đặt & Khởi chạy Cục bộ

### Yêu cầu môi trường
- Node.js >= 20.x
- npm >= 10.x

### Bước 1: Cài đặt dependencies & cấu hình biến môi trường
```bash
npm install
cp .env.example .env
```
Xem chi tiết các biến môi trường trong [.env.example](.env.example) (`DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `CRON_SECRET`, `NEXT_PUBLIC_APP_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `SMTP_*`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `GEMINI_*`, `UPSTASH_REDIS_REST_*`, `SSE_MAX_LIFETIME_MS`, `AI_PREDICTION_SERVICE_URL`).
> **Lưu ý Production:** Trong môi trường `NODE_ENV=production`, hệ thống **bắt buộc** phải cấu hình `JWT_SECRET`, `CRON_SECRET` và chạy qua **HTTPS** (cookie `gp_token` và `gp_google_oauth` đặt cờ `secure: true`).

### Bước 2: Khởi tạo Cơ sở Dữ liệu & Seed dữ liệu mẫu
```bash
npm run db:generate
npm run db:push
npm run db:seed
```

### Bước 3: Khởi chạy môi trường Phát triển
```bash
npm run dev
```
Mở trình duyệt tại:
- Dashboard tổng quan: [http://localhost:3000](http://localhost:3000)
- Thị trường Cà phê: [http://localhost:3000/coffee](http://localhost:3000/coffee)
- Phân tích chuyên sâu: [http://localhost:3000/analytics](http://localhost:3000/analytics)
- Dự báo giá AI: [http://localhost:3000/prediction](http://localhost:3000/prediction)
- Danh mục tài sản: [http://localhost:3000/portfolio](http://localhost:3000/portfolio)
- Cảnh báo giá thông minh: [http://localhost:3000/alerts](http://localhost:3000/alerts)
- Trung tâm Quản trị (RBAC): [http://localhost:3000/admin](http://localhost:3000/admin)

---

## 🧪 Kiểm Thử, Lint & Build

```bash
# Kiểm tra ESLint (ESLint CLI)
npm run lint

# Chạy toàn bộ test suites trong toàn bộ Monorepo (49 files / 295 tests: apps/web 262 + crawler 24 + database 9)
npm test

# Build production toàn bộ workspace
npm run build
```

---

## 🐳 Triển Khai Production với Docker (VPS / PaaS — Khuyên dùng)

Khuyến nghị triển khai bằng [Dockerfile](Dockerfile) trên **VPS đặt tại Việt Nam/Singapore** hoặc **PaaS Container (Railway / Fly.io / Render)** kết nối **PostgreSQL** (Supabase / Neon / Postgres riêng) vì:
- Crawler gọi trực tiếp tới `sjc.com.vn`, `giavang.doji.vn`, `giavang.pnj.com.vn`, `api.btmc.vn`, `sbv.gov.vn`, `cafef.vn`, `giacaphe.com` — server gần Việt Nam ổn định và ít bị WAF chặn hơn.
- Tiến trình Node.js chạy liên tục (`node apps/web/server.js`) giúp Event Bus SSE trong bộ nhớ đẩy giá tức thời, không bị giới hạn timeout serverless đối với AI Chat (`GEMINI_TIMEOUT_MS = 15_000`, Streaming SSE) hay cron tổng hợp.
- Chủ động chạy đủ 6 cron job qua **AWS EventBridge Scheduler + Lambda** (hoặc `crontab` / scheduler) mà không phụ thuộc giới hạn gói miễn phí.

```bash
# 1. Build image Production cho PostgreSQL
docker build \
  --build-arg PRISMA_SCHEMA=schema.postgresql.prisma \
  -t goldpulse:latest .

# 2. Đồng bộ schema PostgreSQL trước khi chạy
DATABASE_URL="postgresql://..." DIRECT_URL="postgresql://..." \
  npx --workspace=packages/database prisma db push --schema=prisma/schema.postgresql.prisma

# 3. Khởi chạy container (đặt sau Reverse Proxy HTTPS như Nginx / Caddy / Cloudflare)
docker run -d --name goldpulse -p 3000:3000 --restart unless-stopped \
  -e DATABASE_URL="postgresql://..." \
  -e DIRECT_URL="postgresql://..." \
  -e JWT_SECRET="your_strong_jwt_secret" \
  -e CRON_SECRET="your_strong_cron_secret" \
  -e NEXT_PUBLIC_APP_URL="https://your-domain.com" \
  goldpulse:latest
```

---

## ☁️ Triển Khai Lên Vercel & Supabase (Phù hợp Demo / MVP)

1. **Cơ sở dữ liệu Supabase (PostgreSQL)**:
   - Tạo project PostgreSQL trên Supabase (nên chọn region Singapore `ap-southeast-1`), lấy Connection Pooler URL (cổng `6543`) và Direct URL (cổng `5432`).
   - Trên Vercel, đặt **Build Command** generate đúng schema PostgreSQL vì mặc định `npm run generate` dùng SQLite `schema.prisma`:
     ```bash
     npx --workspace=packages/database prisma generate --schema=prisma/schema.postgresql.prisma && npm run build
     ```
2. **Biến môi trường & Region trên Vercel**:
   - Đặt Function Region ở **Singapore (`sin1`)**.
   - Bắt buộc: `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `CRON_SECRET`, `NEXT_PUBLIC_APP_URL`.
   - Khuyến nghị thêm **Upstash Redis REST** (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`) để đồng bộ Rate Limiting và cache giá thế giới giữa các serverless instance.
   - Tùy chọn: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `SMTP_*`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `GEMINI_API_KEY`, `SSE_MAX_LIFETIME_MS`.
3. **Lưu ý Cron Jobs (`vercel.json`)**:
   - `vercel.json` định nghĩa 6 cron (`/api/cron/crawl`, `/api/cron/crawl-coffee`, `/api/cron/crawl-news`, `/api/cron/daily-digest?session=MORNING|EVENING`, `/api/cron/retention`).
   - Gói **Vercel Hobby** giới hạn tần suất/số lượng cron (không hỗ trợ chạy theo giờ như cấu hình mặc định); nếu dùng Vercel Hobby, hãy bỏ lịch dày đặc trong `vercel.json` và dùng scheduler ngoài (GitHub Actions `schedule` hoặc `cron-job.org`) gọi HTTP kèm header `Authorization: Bearer <CRON_SECRET>`, hoặc nâng cấp Vercel Pro.
4. **Giám sát**: Dùng `GET /api/health` để kiểm tra trạng thái DB, độ trễ và số client SSE. Xem chi tiết kiến trúc triển khai và vận hành tại [docs/TECHNICAL_SPECIFICATION.md](docs/TECHNICAL_SPECIFICATION.md) (Mục 10) và [docs/PRODUCT_DESIGN.md](docs/PRODUCT_DESIGN.md).

---

## ⚠️ Miễn Trừ Trách Nhiệm
Dữ liệu giá vàng, cà phê, tin tức, kết quả dự báo định lượng và phản hồi từ Trợ lý AI trên GoldPulse chỉ phục vụ mục đích cung cấp thông tin tham khảo, không cấu thành lời khuyên hay khuyến nghị đầu tư tài chính.
