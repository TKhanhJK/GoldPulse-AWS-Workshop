# Kịch bản Quay Video Demo — GoldPulse AWS Workshop (~5–6 phút)

> **Mục tiêu video**: Chứng minh sản phẩm **GoldPulse** chạy thực tế 100% trên AWS (`ap-southeast-1`), khớp hoàn toàn với sơ đồ kiến trúc (**EC2 + Lambda + RDS** + 7 dịch vụ hỗ trợ), thể hiện rõ **Bảo mật (Security Pillar)**, **Giám sát (Observability)**, **Dự toán & Tối ưu chi phí (\$37.27/tháng)** và **Quy trình Clean-up**.

---

## 0. Checklist Chuẩn bị Trước Khi Bấm Quay (Mở sẵn các Tab)

Mở sẵn trình duyệt (khuyến nghị phóng to `110%`, tắt thanh bookmarks thừa) theo đúng thứ tự 7 tab:
1. **Tab 1**: Sơ đồ kiến trúc `screenshots/architecture-diagram.jpg`.
2. **Tab 2**: AWS Console (`ap-southeast-1`) → **CloudFormation → Stacks** (thấy đủ 4 stacks `goldpulse-prod-01..04`).
3. **Tab 3**: AWS Console → **VPC → `goldpulse-prod-vpc` → Resource map** (mở sẵn thêm 1 tab nhỏ Security Groups & RDS `Publicly accessible: No` hoặc SSM Parameter Store).
4. **Tab 4**: AWS Console → **EventBridge → Schedules** (6 lịch `Enabled`) + **CloudWatch → Alarms** (tab History của `goldpulse-prod-lambda-cron-errors` & Logs Insights).
5. **Tab 5**: **GoldPulse Live trên AWS**: `http://18.139.166.221` *(mở sẵn ở trạng thái chưa đăng nhập để lát demo đăng nhập User & Admin)*.
6. **Tab 6**: **AWS Pricing Calculator** (`https://calculator.aws/#/estimate?id=b924b1bc6c5d9fd45d6cd434011f56df9a455ddb`).
7. **Tab 7**: **Gmail** mở sẵn email cảnh báo `ALARM: "goldpulse-prod-lambda-cron-errors"`.

**Thông tin đăng nhập dùng trong lúc quay**:
- **User**: `investor@goldpulse.vn` / `User@123456`
- **Admin**: `admin@goldpulse.vn` / `Admin@123456`

---

## Phân cảnh 1 — Giới thiệu Bài toán & Sơ đồ Kiến trúc (0:00 – 0:50)
- **Màn hình**: Mở **Tab 1 (Sơ đồ kiến trúc draw.io)**.
- **Thao tác**: Di chuột lần lượt theo 3 luồng chính: User → EC2 → RDS (Private), EventBridge → Lambda → SQS DLQ, và CloudWatch → SNS.
- **Lời thoại gợi ý**:
  > *"Xin chào mọi người, hôm nay mình xin trình bày bài Workshop triển khai nền tảng **GoldPulse** — hệ thống theo dõi giá vàng, giá cà phê Việt Nam, phân tích dữ liệu, dự báo AI và cảnh báo thời gian thực — lên **AWS Region ap-southeast-1 (Singapore)**.*
  >
  > *Kiến trúc hệ thống xoay quanh 3 dịch vụ trụ cột là **Amazon EC2**, **Amazon RDS for PostgreSQL** và **AWS Lambda**, kết hợp tổng cộng **10 dịch vụ AWS** đóng gói thành **4 CloudFormation Stacks** tái lập 100%:*
  > - *Tầng Web chạy trên **EC2 `t3.micro`** với **Nginx Reverse Proxy** tối ưu cho kết nối thời gian thực **Server-Sent Events (SSE)** và Docker Next.js Standalone.*
  > - *Cơ sở dữ liệu **RDS PostgreSQL 16.16 (`db.t4g.micro`)** đặt cô lập hoàn toàn trong **Private Subnets**, không public ra Internet.*
  > - *Toàn bộ **6 tác vụ crawl & tổng hợp định kỳ** được tách sang **EventBridge Scheduler + AWS Lambda**, kèm **SQS Dead-Letter Queue** chống mất job và **CloudWatch + SNS** giám sát cảnh báo tự động."*

---

## Phân cảnh 2 — Minh chứng Hạ tầng & Bảo mật trên AWS Console (0:50 – 2:10)
- **Màn hình**: Chuyển lần lượt **Tab 2 → Tab 3 → Tab 4**.
- **Thao tác**:
  1. Ở **CloudFormation**: chỉ vào 4 stacks `goldpulse-prod-01-network`, `02-data`, `03-compute`, `04-scheduler` đều `CREATE_COMPLETE`.
  2. Ở **VPC Resource Map**: chỉ rõ `goldpulse-prod-vpc` (`10.0.0.0/16`), 2 Public Subnets nối IGW, 2 Private Subnets (`0 private subnets route to the Internet`).
  3. Lướt nhanh **Security Groups** (`ec2-sg` chỉ mở `80/443`, **không mở port 22 SSH**; `rds-sg` chỉ mở `5432` cho đúng `ec2-sg`) và **SSM Parameter Store** (9 tham số với 5 khóa `SecureString` mã hóa KMS).
  4. Lướt **EventBridge Schedules** (6 lịch `Enabled` gọi `goldpulse-prod-cron-trigger`).
- **Lời thoại gợi ý**:
  > *"Về hạ tầng thực tế trên AWS Console tại Singapore: toàn bộ hệ thống được triển khai bằng **4 CloudFormation Stacks** nên có thể dựng lại hoặc dọn dẹp hoàn toàn tự động.*
  >
  > *Ở trụ cột **Security**, mình áp dụng chặt nguyên tắc Least Privilege và cô lập mạng: **RDS nằm hoàn toàn trong Private Subnet** (`Publicly accessible: No`), Security Group của RDS chỉ cho phép cổng `5432` từ đúng Security Group của EC2. EC2 **không mở cổng 22 SSH** mà quản trị hoàn toàn qua **SSM Session Manager**. Toàn bộ mật khẩu DB, JWT, Cron Secret và Gemini API Key được mã hóa dạng **`SecureString`** trong **SSM Parameter Store**, tuyệt đối không hard-code vào mã nguồn.*
  >
  > *Về tính hướng sự kiện, **6 lịch EventBridge Scheduler** sẽ tự động gọi hàm **AWS Lambda `cron-trigger`** để đọc `CRON_SECRET` và kích hoạt các endpoint crawl trên EC2."*

---

## Phân cảnh 3 — Demo Sản phẩm Live trên AWS EC2 (2:10 – 4:00)
- **Màn hình**: Chuyển sang **Tab 5 (`http://18.139.166.221`)**.
- **Thao tác**:
  1. **Trang chủ (`/`)**: Cuộn xem bảng giá vàng SJC/DOJI/PNJ/BTMC cập nhật live (trạng thái SSE Realtime), **Biểu đồ biến động giá vàng 30 ngày**, quy đổi vàng thế giới **XAU/USD**, và mục **Tin tức AI Sentiment**.
  2. **Thị trường Cà phê (`/coffee`)**: Bấm menu **Cà Phê** → cho thấy bảng giá Tây Nguyên & Robusta/Arabica quốc tế + **Biểu đồ biến động giá cà phê 30 ngày**.
  3. **Dự báo AI (`/prediction`)**: Bấm menu **Dự Báo AI** → chọn khung `7 / 14 / 30 ngày` → chỉ vào biểu đồ dự báo, **Feature Importance (%)** và bảng kiểm định **Walk-Forward (`MAE/RMSE/MAPE`)**.
  4. **Đăng nhập User & Trợ lý AI Gemini**:
     - Bấm **Đăng nhập** → nhập `investor@goldpulse.vn` / `User@123456`.
     - Vào **Danh mục (`/portfolio`)**: cho thấy 3 lô tài sản Vàng & Cà phê đang tự tính lãi/lỗ P&L theo giá hiện tại từ RDS.
     - Vào **Cảnh báo (`/alerts`)**: cho thấy 2 quy tắc cảnh báo đang hoạt động.
     - Mở **Trợ lý AI Chatbox** (góc dưới phải) → gõ nhanh 1 câu hỏi (VD: *"So sánh giá vàng SJC và giá vàng thế giới hôm nay"*) → cho thấy AI Gemini streaming trả lời mượt từ dữ liệu thật trong RDS!
  5. **Phân quyền Admin (`/admin`)**:
     - Đăng xuất → đăng nhập `admin@goldpulse.vn` / `Admin@123456` → mở **`/admin`** → cho thấy bảng điều khiển giám sát Crawler, Users, Alerts.
- **Lời thoại gợi ý**:
  > *"Đây là ứng dụng GoldPulse đang chạy trực tiếp trên Elastic IP của EC2 tại `http://18.139.166.221`. Ở trang chủ, giá vàng các thương hiệu SJC, DOJI, PNJ, BTMC được đẩy realtime qua luồng **SSE** đi qua Nginx đã tắt buffering, kèm biểu đồ lịch sử 30 ngày và tin tức được chấm điểm tâm lý AI.*
  >
  > *Sang trang **Cà Phê**, hệ thống theo dõi giá nhân xô Tây Nguyên và sàn quốc tế Robusta London / Arabica New York. Ở mục **Dự Báo AI**, mô hình Damped Holt đa biến cho phép dự báo 7, 14 hoặc 30 ngày kèm khoảng tin cậy 95% và chỉ số kiểm định Walk-Forward.*
  >
  > *Khi đăng nhập tài khoản người dùng `investor@goldpulse.vn` (xác thực bcrypt + JWT lưu trên RDS Private), ta có thể theo dõi **Danh mục tài sản**, cài **Cảnh báo giá** và hỏi đáp trực tiếp với **Trợ lý AI Gemini** kết nối dữ liệu thực tế từ hệ thống. Cuối cùng, với tài khoản phân quyền **Admin**, ta truy cập được trung tâm quản trị `/admin` để theo dõi trạng thái toàn bộ crawler và người dùng."*

---

## Phân cảnh 4 — Giám sát CloudWatch, Cảnh báo SNS & Chi phí (4:00 – 5:15)
- **Màn hình**: Chuyển sang **Tab 4 (CloudWatch)** → **Tab 7 (Gmail SNS)** → **Tab 6 (AWS Pricing Calculator)**.
- **Thao tác**:
  1. Ở **CloudWatch Logs Insights**: chỉ vào các dòng log JSON từ `/aws/lambda/goldpulse-prod-cron-trigger` (EventBridge tự chạy `crawl-gold`, `crawl-news` đúng giờ) và `/goldpulse/prod/web` (`ec2-web`).
  2. Ở **CloudWatch Alarms → History**: chỉ vào vòng đời `OK → In alarm → Executed SNS action → OK` khi test lỗi chống SSRF (`FORBIDDEN_PATH`).
  3. Mở **Tab 7 (Gmail)**: cho thấy email cảnh báo thật `ALARM: "goldpulse-prod-lambda-cron-errors"` từ AWS SNS.
  4. Mở **Tab 6 (AWS Pricing Calculator)**: chỉ vào tổng chi phí **\$37.27/tháng On-Demand** (`\$447.24/năm`).
- **Lời thoại gợi ý**:
  > *"Về **Observability & Reliability**, toàn bộ log Docker từ EC2 và Lambda được gom tập trung về **CloudWatch Logs** (giữ 14 ngày). Khi mình kiểm thử kịch bản lỗi bảo mật SSRF trên Lambda, hàm lập tức từ chối bằng mã `FORBIDDEN_PATH`, **CloudWatch Alarm** lập tức chuyển sang trạng thái `In alarm` và gửi **Email cảnh báo thực tế qua Amazon SNS** như trên màn hình.*
  >
  > *Về **Dự toán & Tối ưu chi phí**, bảng tính từ **AWS Pricing Calculator** tại `ap-southeast-1` cho tổng chi phí On-Demand chỉ **\$37.27/tháng** (và chỉ khoảng **\$0.00 – \$3.65/tháng** trong AWS Free Tier) — giảm hơn **70%** so với kiến trúc phổ thông dùng ALB và NAT Gateway (~ \$125/tháng) nhờ bỏ NAT Gateway, dùng Nginx thay ALB, dùng chip Graviton `db.t4g.micro`, Serverless Lambda và các chính sách Lifecycle/Retention."*

---

## Phân cảnh 5 — Kết luận & Quy trình Clean-up (5:15 – 5:40)
- **Màn hình**: Mở nhanh file `infrastructure/scripts/cleanup-aws.sh` hoặc `docs/cleanup/CLEANUP_GUIDE.vi.md` (hoặc quay lại Tab 1 sơ đồ kiến trúc).
- **Lời thoại gợi ý**:
  > *"Ngay sau buổi demo này, toàn bộ hạ tầng sẽ được dọn dẹp triệt để bằng script tự động `cleanup-aws.sh` theo đúng thứ tự ngược từ Stack 04 về Stack 01, dọn rỗng ECR, xóa SSM Parameters, tắt Alarms và xác minh 0 Elastic IP bỏ trống để đảm bảo 0 chi phí phát sinh.*
  >
  > *Cảm ơn thầy/cô và các bạn đã theo dõi bài trình bày Workshop GoldPulse trên AWS!"*

---

## Mẹo quay video đẹp & ít phải quay lại
- **Công cụ quay miễn phí tốt nhất trên Windows**: **OBS Studio** hoặc **Xbox Game Bar (`Win + Alt + R`)** hoặc **Clipchamp**, quay độ phân giải **1080p (1920×1080)**, 30fps.
- **Mẹo chia đoạn**: Nếu sợ vấp lời, có thể quay liền mạch rồi cắt ghép nhẹ bằng Clipchamp (có sẵn trên Windows) hoặc quay 1 lèo theo đúng 7 tab đã mở sẵn.
- **Link Video Demo đã nộp**: [Xem Video Demo trên Google Drive](https://drive.google.com/file/d/1CeLKEYnoqMYVeH1RjeORmffro1xcE315/view?usp=sharing) *(đã gắn đồng bộ trong [demo/README.md](README.md), [README.md](../README.md) và [FCAJ_WORKSHOP_SUMMARY.md](../docs/summary/FCAJ_WORKSHOP_SUMMARY.md))*.
