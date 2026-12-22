# GoldPulse on AWS — Video Demo & Walkthrough

- **Video Demo (Google Drive)**: [Xem Video Demo GoldPulse AWS Workshop (~5–6 phút)](https://drive.google.com/file/d/1CeLKEYnoqMYVeH1RjeORmffro1xcE315/view?usp=sharing)
- **Kịch bản chi tiết / Demo Script**: [DEMO_SCRIPT.vi.md](DEMO_SCRIPT.vi.md)
- **Tóm tắt nộp bài FCAJ / Group Summary**: [FCAJ_WORKSHOP_SUMMARY.md](../docs/summary/FCAJ_WORKSHOP_SUMMARY.md)
- **AWS Pricing Calculator (Public Estimate)**: [GoldPulse AWS Workshop — `$37.27/tháng` (`ap-southeast-1`)](https://calculator.aws/#/estimate?id=b924b1bc6c5d9fd45d6cd434011f56df9a455ddb)

---

## Nội dung Trình bày trong Video / Video Chapters

| Phân cảnh / Scene | Nội dung chính / Key Highlights |
|---|---|
| **1. Tổng quan & Sơ đồ Kiến trúc** | Giới thiệu bài toán GoldPulse (giá Vàng & Cà phê Việt Nam, AI Prediction, Portfolio, Alerts) và sơ đồ kiến trúc 10 dịch vụ AWS + IAM trên `ap-southeast-1` ([architecture-diagram.jpg](../screenshots/architecture-diagram.jpg)). |
| **2. Hạ tầng & Bảo mật trên AWS Console** | Minh chứng 4 CloudFormation Stacks (`CREATE_COMPLETE`), VPC 2 AZs (2 Public + 2 Private Subnets), Security Groups (`ec2-sg` không mở SSH 22; `rds-sg` chỉ mở 5432 từ `ec2-sg`), RDS `Publicly accessible: No`, 9 tham số SSM Parameter Store (`5 SecureString`), và 6 lịch EventBridge Scheduler. |
| **3. Demo Sản phẩm Live trên AWS EC2** | Trải nghiệm ứng dụng live chạy trên Elastic IP + Nginx SSE + Private RDS PostgreSQL 16.16: bảng giá Vàng realtime SSE, thị trường Cà phê (`/coffee`), Dự báo AI 7/14/30 ngày (`/prediction`), đăng nhập User (`/portfolio`, `/alerts`, Trợ lý AI Gemini), và phân quyền Admin (`/admin`). |
| **4. Giám sát CloudWatch, SNS & Chi phí** | CloudWatch Logs Insights tập trung (EC2 + Lambda), vòng đời Alarm `OK → In alarm → SNS Email → OK` khi kiểm thử chống SSRF (`FORBIDDEN_PATH`), và phân tích dự toán AWS Pricing Calculator (`$37.27/tháng` On-Demand, giảm ~70.4% so với baseline). |
| **5. Quy trình Clean-up 0 Chi phí** | Giới thiệu quy trình dọn dẹp tự động theo thứ tự ngược (`Stack 04 → 01`, empty ECR, xóa SSM Parameters, xác minh 0 Elastic IP bỏ trống) bằng [cleanup-aws.sh](../infrastructure/scripts/cleanup-aws.sh). |
