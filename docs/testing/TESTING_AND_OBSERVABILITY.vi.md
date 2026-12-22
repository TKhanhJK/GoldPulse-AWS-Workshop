# Kiểm thử, Đo lường & Giám sát (Testing, Validation & Observability)

> Phiên bản tiếng Anh: [TESTING_AND_OBSERVABILITY.en.md](./TESTING_AND_OBSERVABILITY.en.md) · Hướng dẫn triển khai: [STEP_BY_STEP_LAB_GUIDE.vi.md](../labs/STEP_BY_STEP_LAB_GUIDE.vi.md)

---

## 1. Kiểm thử API, Dữ liệu RDS & Kết nối Realtime SSE trên EC2
Thay `<EIP>` bằng Elastic IP (hoặc tên miền HTTPS) của hệ thống:

### 1.1. Kiểm tra Health Check & Xác thực Dữ liệu trong Private RDS PostgreSQL
```bash
curl -s http://<EIP>/api/health | jq .
```
**Kỳ vọng**: HTTP `200 OK`, `"status": "ok"`, `"database": "up"`, đo được độ trễ kết nối DB (`latencyMs`) và hiển thị số lượng bản ghi thực tế từ RDS (`goldPrices`, `news`, `crawlerHealth`).

### 1.2. Kiểm tra API Giá vàng, Giá cà phê & Dự báo AI
```bash
# Giá vàng mới nhất (SJC, DOJI, PNJ, BTMC)
curl -s http://<EIP>/api/prices/latest | jq '.data[0]'

# Giá cà phê Tây Nguyên & quốc tế mới nhất
curl -s http://<EIP>/api/coffee/latest | jq '.data[0]'

# Dự báo AI 7 ngày kèm MAE/RMSE/MAPE
curl -s "http://<EIP>/api/prediction?symbol=SJC_1L&days=7" | jq '{symbol, days, metrics}'
```

### 1.3. Kiểm tra luồng Server-Sent Events (SSE) qua Nginx
```bash
curl -N -H "Accept: text/event-stream" http://<EIP>/api/prices/stream
```
**Kỳ vọng**: Nhận ngay sự kiện `event: snapshot` và heartbeat định kỳ không bị Nginx buffer (`proxy_buffering off`).

---

## 2. Kiểm thử AWS Lambda Cron Trigger & EventBridge Scheduler
Kích hoạt thủ công Lambda `goldpulse-prod-cron-trigger` từ AWS CLI (mô phỏng EventBridge Scheduler):
```bash
aws lambda invoke \
  --region ap-southeast-1 \
  --function-name goldpulse-prod-cron-trigger \
  --cli-binary-format raw-in-base64-out \
  --payload '{"jobName":"manual-test-crawl","path":"/api/cron/crawl","method":"POST"}' \
  response.json && cat response.json
```
**Kỳ vọng**: Trả về `"statusCode": 200`, `"ok": true`, log JSON ghi rõ `durationMs`, dữ liệu giá vàng mới được lưu vào **Private RDS PostgreSQL** đồng thời phát sự kiện SSE tới trình duyệt.

---

## 3. Kiểm thử Kịch bản Lỗi & Bảo mật (Negative Testing, SQS DLQ & SNS Alarm)

### 3.1. Chặn truy cập Cron trái phép (`401 Unauthorized`) & Request sai định dạng (`400 Bad Request`)
```bash
# 1. Gọi /api/cron/crawl KHÔNG có CRON_SECRET -> bắt buộc trả HTTP 401 Unauthorized
curl -i -X POST http://<EIP>/api/cron/crawl

# 2. Gọi API với tham số không hợp lệ -> trả HTTP 400 Bad Request (Zod validation)
curl -i -X POST http://<EIP>/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"invalid-email","password":"123"}'
```

### 3.2. Kiểm thử Chống SSRF (`FORBIDDEN_PATH`) kích hoạt CloudWatch Alarm → Amazon SNS Email
```bash
aws lambda invoke \
  --region ap-southeast-1 \
  --function-name goldpulse-prod-cron-trigger \
  --cli-binary-format raw-in-base64-out \
  --payload '{"jobName":"ssrf-test","path":"/api/admin/users","method":"POST"}' \
  error_resp.json && cat error_resp.json
```
**Kỳ vọng**: Lambda lập tức từ chối bằng lỗi `FORBIDDEN_PATH`, tăng metric `AWS/Lambda Errors` lên `>= 1` và kích hoạt **CloudWatch Alarm `goldpulse-prod-lambda-cron-errors`** chuyển từ `OK → In alarm` → gửi email cảnh báo thực tế qua **Amazon SNS** → phục hồi `OK`.

---

## 4. Giám sát Tập trung: CloudWatch Logs, Metrics & 3 Alarms

### 4.1. Danh mục 3 CloudWatch Alarms đang vận hành
| Tên Alarm | Metric & Namespace | Ngưỡng kích hoạt | Hành động (Action) |
|---|---|---|---|
| `goldpulse-prod-ec2-status-failed` | `AWS/EC2 :: StatusCheckFailed` | `Maximum >= 1` trong 5 phút | Gửi cảnh báo tới SNS `goldpulse-prod-ops-alerts` |
| `goldpulse-prod-lambda-cron-errors` | `AWS/Lambda :: Errors` | `Sum >= 1` trong 5 phút | Gửi cảnh báo tới SNS `goldpulse-prod-ops-alerts` |
| `goldpulse-prod-cron-dlq-messages` | `AWS/SQS :: ApproximateNumberOfMessagesVisible` | `Sum >= 1` trong 5 phút | Gửi cảnh báo tới SNS `goldpulse-prod-ops-alerts` |

### 4.2. Truy vấn CloudWatch Logs Insights
Mở **CloudWatch → Logs → Logs Insights**, chọn đồng thời 2 Log Groups `/goldpulse/prod/web` và `/aws/lambda/goldpulse-prod-cron-trigger`:
```text
fields @timestamp, @logStream, @message
| filter @message like /goldpulse-lambda-cron|HEALTH|ERROR/
| sort @timestamp desc
| limit 30
```

![Amazon CloudWatch Logs Insights — log tập trung từ EC2 Web & AWS Lambda Cron](../../screenshots/08-cloudwatch-logs-insights.jpg)

![Amazon CloudWatch Alarm History — goldpulse-prod-lambda-cron-errors chuyển OK -> In alarm -> gửi SNS -> phục hồi OK](../../screenshots/08-cloudwatch-alarm-history.jpg)

![Amazon SNS Email Alert — thư cảnh báo thực tế gửi tới email quản trị viên](../../screenshots/08-sns-alarm-email.jpg)

---

## 5. Kiểm thử Tự động trong Repository (Local & CI)
```bash
npm run lint
npm run typecheck
npm test
npm run build
```
**Kết quả xác minh toàn Monorepo**: **49 test files / 295 tests passed** (`@goldpulse/web`: 44 suites / 262 tests, `@goldpulse/crawler`: 3 suites / 24 tests, `@goldpulse/database`: 2 suites / 9 tests), bao gồm các bộ kiểm thử chuyên biệt cho AWS & triển khai:
- [aws-lambda-cron.test.ts](../../apps/web/tests/aws-lambda-cron.test.ts): Kiểm thử SSM cache, chống SSRF, Bearer auth và xử lý lỗi 401/500 cho SQS DLQ.
- [aws-infrastructure.test.ts](../../apps/web/tests/aws-infrastructure.test.ts): Kiểm thử tính nhất quán của 4 CloudFormation stacks, đủ 6 lịch cron, không mở port 22, RDS private, Nginx SSE config và trọn bộ tài liệu song ngữ.
- [deployment-docs.test.ts](../../apps/web/tests/deployment-docs.test.ts): Kiểm thử `vercel.json`, `Dockerfile`, Prisma PostgreSQL schema và tài liệu kỹ thuật.
