# Testing, Validation & Observability Guide

> Vietnamese version: [TESTING_AND_OBSERVABILITY.vi.md](./TESTING_AND_OBSERVABILITY.vi.md) · Deployment Lab Guide: [STEP_BY_STEP_LAB_GUIDE.en.md](../labs/STEP_BY_STEP_LAB_GUIDE.en.md)

---

## 1. End-to-End API, Private RDS Data & SSE Verification on EC2
Replace `<EIP>` with your Elastic IP (or HTTPS domain):

### 1.1. Health Check & Private RDS PostgreSQL Connectivity
```bash
curl -s http://<EIP>/api/health | jq .
```
**Expected**: HTTP `200 OK`, `"status": "ok"`, `"database": "up"`, DB latency (`latencyMs`), and live row counts (`goldPrices`, `news`, `crawlerHealth`) queried from Private RDS.

### 1.2. Market Prices & AI Prediction Endpoints
```bash
# Latest domestic gold prices (SJC, DOJI, PNJ, BTMC)
curl -s http://<EIP>/api/prices/latest | jq '.data[0]'

# Latest Central Highlands & global coffee prices
curl -s http://<EIP>/api/coffee/latest | jq '.data[0]'

# 7-day AI forecast with Walk-Forward MAE/RMSE/MAPE metrics
curl -s "http://<EIP>/api/prediction?symbol=SJC_1L&days=7" | jq '{symbol, days, metrics}'
```

### 1.3. Realtime SSE Stream through Nginx
```bash
curl -N -H "Accept: text/event-stream" http://<EIP>/api/prices/stream
```
**Expected**: Immediate `event: snapshot` followed by periodic heartbeats without Nginx response buffering (`proxy_buffering off`).

---

## 2. AWS Lambda Cron Trigger & EventBridge Verification
Invoke `goldpulse-prod-cron-trigger` directly from AWS CLI (simulating EventBridge Scheduler):
```bash
aws lambda invoke \
  --region ap-southeast-1 \
  --function-name goldpulse-prod-cron-trigger \
  --cli-binary-format raw-in-base64-out \
  --payload '{"jobName":"manual-test-crawl","path":"/api/cron/crawl","method":"POST"}' \
  response.json && cat response.json
```
**Expected**: `statusCode: 200`, `ok: true`, structured JSON log with `durationMs`, fresh market data written into **Private RDS PostgreSQL**, and SSE events broadcast to connected clients.

---

## 3. Negative Testing, Failure Injection, SQS DLQ & SNS Alert Validation

### 3.1. Unauthenticated Cron Rejection (`401`) & Invalid Payload Validation (`400`)
```bash
# 1. Calling /api/cron/crawl without CRON_SECRET MUST return HTTP 401 Unauthorized
curl -i -X POST http://<EIP>/api/cron/crawl

# 2. Malformed login payload MUST return HTTP 400 Bad Request (Zod validation)
curl -i -X POST http://<EIP>/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"invalid-email","password":"123"}'
```

### 3.2. SSRF Protection (`FORBIDDEN_PATH`) Triggering CloudWatch Alarm → Amazon SNS Email
```bash
aws lambda invoke \
  --region ap-southeast-1 \
  --function-name goldpulse-prod-cron-trigger \
  --cli-binary-format raw-in-base64-out \
  --payload '{"jobName":"ssrf-test","path":"/api/admin/users","method":"POST"}' \
  error_resp.json && cat error_resp.json
```
**Expected**: Lambda immediately throws `FORBIDDEN_PATH`, increments `AWS/Lambda Errors >= 1`, transitions **CloudWatch Alarm `goldpulse-prod-lambda-cron-errors`** (`OK → In alarm`), delivers a live email via **Amazon SNS**, and recovers to `OK`.

---

## 4. Centralized Observability: CloudWatch Logs, Metrics & 3 Alarms

### 4.1. Active CloudWatch Alarms
| Alarm Name | Namespace & Metric | Threshold | Notification Action |
|---|---|---|---|
| `goldpulse-prod-ec2-status-failed` | `AWS/EC2 :: StatusCheckFailed` | `Maximum >= 1` (5 min) | Publish to SNS `goldpulse-prod-ops-alerts` |
| `goldpulse-prod-lambda-cron-errors` | `AWS/Lambda :: Errors` | `Sum >= 1` (5 min) | Publish to SNS `goldpulse-prod-ops-alerts` |
| `goldpulse-prod-cron-dlq-messages` | `AWS/SQS :: ApproximateNumberOfMessagesVisible` | `Sum >= 1` (5 min) | Publish to SNS `goldpulse-prod-ops-alerts` |

### 4.2. CloudWatch Logs Insights Query
Open **CloudWatch → Logs → Logs Insights**, select both `/goldpulse/prod/web` and `/aws/lambda/goldpulse-prod-cron-trigger`:
```text
fields @timestamp, @logStream, @message
| filter @message like /goldpulse-lambda-cron|HEALTH|ERROR/
| sort @timestamp desc
| limit 30
```

![Amazon CloudWatch Logs Insights — centralized logs across EC2 Web & AWS Lambda Cron](../../screenshots/08-cloudwatch-logs-insights.jpg)

![Amazon CloudWatch Alarm History — goldpulse-prod-lambda-cron-errors transitioning OK -> In alarm -> SNS action -> OK](../../screenshots/08-cloudwatch-alarm-history.jpg)

![Amazon SNS Email Alert — live alarm email delivered to administrator inbox](../../screenshots/08-sns-alarm-email.jpg)

---

## 5. Automated Test Suites (Local & CI)
```bash
npm run lint
npm run typecheck
npm test
npm run build
```
**Verified Monorepo Test Results**: **49 test files / 295 tests passed** (`@goldpulse/web`: 44 suites / 262 tests, `@goldpulse/crawler`: 3 suites / 24 tests, `@goldpulse/database`: 2 suites / 9 tests), including dedicated AWS & deployment test suites:
- [aws-lambda-cron.test.ts](../../apps/web/tests/aws-lambda-cron.test.ts): SSM secret caching, SSRF path allowlist, Bearer auth, and 401/500 DLQ error propagation.
- [aws-infrastructure.test.ts](../../apps/web/tests/aws-infrastructure.test.ts): Consistency across all 4 CloudFormation stacks, all 6 cron rules, closed SSH port 22, Private RDS, Nginx SSE config, and bilingual documentation.
- [deployment-docs.test.ts](../../apps/web/tests/deployment-docs.test.ts): `vercel.json`, `Dockerfile`, PostgreSQL Prisma schema, and technical specification parity.
