# Hướng dẫn Dọn dẹp Tài nguyên (Clean-up Guide)

> Phiên bản tiếng Anh: [CLEANUP_GUIDE.en.md](./CLEANUP_GUIDE.en.md) · Dự toán chi phí: [COST_ESTIMATION_AND_OPTIMIZATION.vi.md](../cost/COST_ESTIMATION_AND_OPTIMIZATION.vi.md)

Để tránh phát sinh chi phí ngoài ý muốn sau khi hoàn tất bài Workshop và quay video Demo, hãy xóa toàn bộ tài nguyên theo **đúng thứ tự ngược** (`Stack 04 → 03 → 02 → 01 → SSM Parameters`).

---

## Cách 1: Dọn dẹp tự động bằng Script (Khuyên dùng)
```bash
chmod +x infrastructure/scripts/cleanup-aws.sh
./infrastructure/scripts/cleanup-aws.sh ap-southeast-1 prod
```

---

## Cách 2: Dọn dẹp thủ công từng bước (AWS CLI / Console)

### Bước 1: Xóa Stack 04 (Lambda, EventBridge Scheduler, SQS DLQ, SNS, CloudWatch Alarms)
```bash
aws cloudformation delete-stack --region ap-southeast-1 --stack-name goldpulse-prod-04-scheduler
aws cloudformation wait stack-delete-complete --region ap-southeast-1 --stack-name goldpulse-prod-04-scheduler
```

### Bước 2: Xóa Stack 03 (EC2, Elastic IP, CloudWatch Web Log Group)
```bash
aws cloudformation delete-stack --region ap-southeast-1 --stack-name goldpulse-prod-03-compute
aws cloudformation wait stack-delete-complete --region ap-southeast-1 --stack-name goldpulse-prod-03-compute
```

### Bước 3: Dọn rỗng Amazon ECR & Xóa Stack 02 (RDS PostgreSQL + ECR)
*(CloudFormation sẽ báo `DELETE_FAILED` nếu ECR Repository vẫn còn image hoặc multi-arch manifest/attestation bên trong — dùng `batch-delete-image` theo danh sách `imageIds` đến khi `list-images` trả `[]`)*
```bash
IMAGE_IDS=$(aws ecr list-images --region ap-southeast-1 --repository-name goldpulse-web --query 'imageIds[*]' --output json)
aws ecr batch-delete-image --region ap-southeast-1 --repository-name goldpulse-web --image-ids "$IMAGE_IDS"

aws cloudformation delete-stack --region ap-southeast-1 --stack-name goldpulse-prod-02-data
aws cloudformation wait stack-delete-complete --region ap-southeast-1 --stack-name goldpulse-prod-02-data
```

### Bước 4: Xóa Stack 01 (VPC, Subnets, Security Groups, IAM Roles)
```bash
aws cloudformation delete-stack --region ap-southeast-1 --stack-name goldpulse-prod-01-network
aws cloudformation wait stack-delete-complete --region ap-southeast-1 --stack-name goldpulse-prod-01-network
```

### Bước 5: Xóa các tham số bí mật trong SSM Parameter Store
```bash
for name in $(aws ssm get-parameters-by-path --region ap-southeast-1 --path "/goldpulse/prod/" --query 'Parameters[*].Name' --output text); do
  aws ssm delete-parameter --region ap-southeast-1 --name "$name"
done
```

---

## Xác minh 0 Tài nguyên & 0 Chi phí (AWS CLI & Console)

### Lệnh kiểm tra nhanh qua AWS CLI
```bash
aws cloudformation list-stacks --region ap-southeast-1 --stack-status-filter CREATE_COMPLETE UPDATE_COMPLETE --query "StackSummaries[?starts_with(StackName, 'goldpulse')].StackName"
aws ec2 describe-addresses --region ap-southeast-1 --query "Addresses[*].PublicIp"
aws rds describe-db-instances --region ap-southeast-1 --query "DBInstances[?DBInstanceIdentifier=='goldpulse-prod-db'].DBInstanceIdentifier"
aws ssm get-parameters-by-path --region ap-southeast-1 --path "/goldpulse/prod/" --query "Parameters[*].Name"
```
**Kỳ vọng**: Tất cả các lệnh trên đều trả về mảng rỗng `[]`.

### Checklist Xác minh trên AWS Console *(Đã thực thi & xác minh ngày 22/12/2026 tại `ap-southeast-1`)*
- [x] **EC2 → Instances**: Không còn instance `goldpulse-prod-ec2` đang `running` (`0` instances).
- [x] **EC2 → Elastic IPs**: Không còn Elastic IP nào bị bỏ trống (`0` unassociated EIPs — tránh phí `\$0.005/giờ`).
- [x] **RDS → Databases & Snapshots**: Không còn DB `goldpulse-prod-db` và `0` manual snapshots sót lại.
- [x] **ECR → Repositories**: Repository `goldpulse-web` đã dọn rỗng và xóa hoàn toàn (`0` repositories).
- [x] **CloudWatch → Log Groups & Alarms**: Không còn Log Group `/goldpulse/prod/web`, `/aws/lambda/goldpulse-prod-cron-trigger` và 3 Alarms (`0` log groups / alarms).
- [x] **EventBridge → Schedules & SQS → Queues**: Đã xóa sạch 6 schedules, queue `goldpulse-prod-cron-dlq` và SNS topic `goldpulse-prod-ops-alerts`.
- [x] **SSM → Parameter Store**: Không còn tham số nào dưới `/goldpulse/prod/*` (`9/9` tham số đã xóa).
