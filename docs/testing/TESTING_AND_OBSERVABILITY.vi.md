# Kiểm thử, Đo lường & Giám sát (Testing, Validation & Observability)

## 1. Kiểm thử API & Kết nối Realtime SSE trên EC2
Thay `<EIP>` bằng Elastic IP (hoặc tên miền HTTPS) của hệ thống:

### 1.1. Kiểm tra Health Check & Kết nối RDS PostgreSQL
```bash
curl -s http://<EIP>/api/health | jq .
```
**Kỳ vọng**: HTTP `200 OK`, `"status": "ok"`, `"database": "up"`, hiển thị số lượng bản ghi `goldPrices`, `news` và `crawlerHealth`.

### 1.2. Kiểm tra API Giá vàng, Giá cà phê & Bảo mật Endpoint Cron (401)
```bash
# Giá vàng mới nhất
curl -s http://<EIP>/api/prices/latest | jq '.data[0]'

# Giá cà phê mới nhất
curl -s http://<EIP>/api/coffee/latest | jq '.data[0]'

# Kịch bản lỗi bảo mật: gọi /api/cron/crawl KHÔNG có CRON_SECRET -> bắt buộc trả 401 Unauthorized
curl -i -X POST http://<EIP>/api/cron/crawl
```

### 1.3. Kiểm tra luồng Server-Sent Events (SSE) qua Nginx
```bash
curl -N -H "Accept: text/event-stream" http://<EIP>/api/prices/stream
```
**Kỳ vọng**: Nhận ngay sự kiện `event: snapshot` và heartbeat định kỳ không bị Nginx buffer.

---

## 2. Kiểm thử AWS Lambda Cron Trigger & EventBridge
Kích hoạt thủ công Lambda `goldpulse-prod-cron-trigger` từ AWS CLI (tương đương EventBridge Scheduler):
```bash
aws lambda invoke \
  --region ap-southeast-1 \
  --function-name goldpulse-prod-cron-trigger \
  --cli-binary-format raw-in-base64-out \
  --payload '{"jobName":"manual-test-crawl","path":"/api/cron/crawl","method":"POST"}' \
  response.json && cat response.json
```
**Kỳ vọng**: Trả về `"statusCode": 200`, `"ok": true` và dữ liệu giá vàng mới được ghi vào RDS PostgreSQL đồng thời đẩy sự kiện SSE ra giao diện Web.

---

## 3. Kiểm thử Kịch bản Lỗi (Failure Handling, SQS DLQ & SNS Alarm)
1. **Kiểm thử chống SSRF / Path Injection**:
   ```bash
   aws lambda invoke \
     --region ap-southeast-1 \
     --function-name goldpulse-prod-cron-trigger \
     --cli-binary-format raw-in-base64-out \
     --payload '{"jobName":"ssrf-test","path":"/api/admin/users","method":"POST"}' \
     error_resp.json && cat error_resp.json
   ```
   **Kỳ vọng**: Lambda từ chối ngay với lỗi `FORBIDDEN_PATH`, tăng metric `AWS/Lambda Errors` lên `>= 1` và kích hoạt **CloudWatch Alarm `goldpulse-prod-lambda-cron-errors`** gửi email cảnh báo qua **Amazon SNS**.
2. **Kiểm tra CloudWatch Logs Insights**:
   - Mở **CloudWatch → Logs → Logs Insights**, chọn 2 Log Groups `/goldpulse/prod/web` và `/aws/lambda/goldpulse-prod-cron-trigger`:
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

## 4. Kiểm thử Tự động trong Repository (Local & CI)
```bash
npm run lint
npm run typecheck
npm test
npm run build
```
Bao gồm các bộ kiểm thử chuyên biệt cho AWS:
- [aws-lambda-cron.test.ts](file:///c:/Users/JIKAYWK/OneDrive/Documents/HK6/AWS/GoldPulse/apps/web/tests/aws-lambda-cron.test.ts): Kiểm thử SSM cache, chống SSRF, Bearer auth và xử lý lỗi 401/500 cho DLQ.
- [aws-infrastructure.test.ts](file:///c:/Users/JIKAYWK/OneDrive/Documents/HK6/AWS/GoldPulse/apps/web/tests/aws-infrastructure.test.ts): Kiểm thử tính nhất quán của 4 CloudFormation stacks, đủ 6 lịch cron, không mở port 22, RDS private và Nginx SSE config.
