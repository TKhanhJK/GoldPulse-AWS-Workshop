# Testing, Validation & Observability Guide

## 1. End-to-End API & SSE Verification on EC2
Replace `<EIP>` with your Elastic IP (or HTTPS domain):

```bash
# 1. Health check & RDS PostgreSQL connectivity (expect HTTP 200, database: "up")
curl -s http://<EIP>/api/health | jq .

# 2. Latest gold & coffee prices
curl -s http://<EIP>/api/prices/latest | jq '.data[0]'
curl -s http://<EIP>/api/coffee/latest | jq '.data[0]'

# 3. Security negative test: unauthenticated cron request MUST return HTTP 401
curl -i -X POST http://<EIP>/api/cron/crawl

# 4. Realtime SSE stream through Nginx (verify immediate snapshot without buffering)
curl -N -H "Accept: text/event-stream" http://<EIP>/api/prices/stream
```

## 2. AWS Lambda Cron Trigger Verification
```bash
aws lambda invoke \
  --region ap-southeast-1 \
  --function-name goldpulse-prod-cron-trigger \
  --cli-binary-format raw-in-base64-out \
  --payload '{"jobName":"manual-test-crawl","path":"/api/cron/crawl","method":"POST"}' \
  response.json && cat response.json
```
**Expected**: `statusCode: 200`, `ok: true`, fresh price records persisted in RDS PostgreSQL and broadcast over SSE.

## 3. Failure Injection, CloudWatch Logs & SNS Alarm Validation
Trigger a controlled `FORBIDDEN_PATH` error to verify SSRF protection, CloudWatch Lambda Error Alarm, and SNS email delivery:
```bash
aws lambda invoke \
  --region ap-southeast-1 \
  --function-name goldpulse-prod-cron-trigger \
  --cli-binary-format raw-in-base64-out \
  --payload '{"jobName":"ssrf-test","path":"/api/admin/users","method":"POST"}' \
  error_resp.json && cat error_resp.json
```
Query centralized logs in **CloudWatch → Logs Insights** across `/goldpulse/prod/web` and `/aws/lambda/goldpulse-prod-cron-trigger`:
```text
fields @timestamp, @logStream, @message
| filter @message like /goldpulse-lambda-cron|HEALTH|ERROR/
| sort @timestamp desc
| limit 30
```
![Amazon CloudWatch Logs Insights — centralized logs across EC2 Web & AWS Lambda Cron](../../screenshots/08-cloudwatch-logs-insights.jpg)

![Amazon CloudWatch Alarm History — goldpulse-prod-lambda-cron-errors transitioning OK -> In alarm -> SNS action -> OK](../../screenshots/08-cloudwatch-alarm-history.jpg)

![Amazon SNS Email Alert — live alarm email delivered to administrator inbox](../../screenshots/08-sns-alarm-email.jpg)

## 4. Automated Test Suites
Run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` to verify all application, Lambda ([aws-lambda-cron.test.ts](../../apps/web/tests/aws-lambda-cron.test.ts)), and CloudFormation ([aws-infrastructure.test.ts](../../apps/web/tests/aws-infrastructure.test.ts)) checks pass.
