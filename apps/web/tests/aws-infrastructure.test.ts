import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const REPO_ROOT = path.resolve(__dirname, '../../..');
const CFN_DIR = path.join(REPO_ROOT, 'infrastructure/cloudformation');
const NGINX_CONF = path.join(REPO_ROOT, 'infrastructure/nginx/goldpulse.conf');

describe('AWS Workshop Infrastructure (CloudFormation & Nginx) Consistency Tests', () => {
  it('1. Đầy đủ 4 CloudFormation stacks theo thứ tự phân tầng và tuân thủ Security Pillar', () => {
    const netYaml = fs.readFileSync(path.join(CFN_DIR, '01-network-security.yaml'), 'utf8');
    const dataYaml = fs.readFileSync(path.join(CFN_DIR, '02-database-ecr.yaml'), 'utf8');
    const ec2Yaml = fs.readFileSync(path.join(CFN_DIR, '03-compute-ec2.yaml'), 'utf8');
    const schedYaml = fs.readFileSync(path.join(CFN_DIR, '04-scheduler-observability.yaml'), 'utf8');

    // Stack 01: VPC Public/Private, không mở SSH Port 22, dùng SSM + Least Privilege
    expect(netYaml).toContain('AWS::EC2::VPC');
    expect(netYaml).toContain('PublicSubnetA');
    expect(netYaml).toContain('PrivateSubnetA');
    expect(netYaml).toContain('AmazonSSMManagedInstanceCore');
    expect(netYaml).not.toContain('FromPort: 22');
    expect(netYaml).toContain('FromPort: 5432');
    expect(netYaml).toContain('SourceSecurityGroupId: !Ref Ec2SecurityGroup');

    // Stack 02: RDS PostgreSQL private + mã hóa + backup (mặc định 1 ngày tương thích Free Tier), ECR scan + lifecycle
    expect(dataYaml).toContain('AWS::RDS::DBInstance');
    expect(dataYaml).toContain('PubliclyAccessible: false');
    expect(dataYaml).toContain('StorageEncrypted: true');
    expect(dataYaml).toContain('EngineVersion: !Ref DbEngineVersion');
    expect(dataYaml).toContain('BackupRetentionPeriod: !Ref BackupRetentionPeriod');
    expect(dataYaml).toContain('ScanOnPush: true');
    expect(dataYaml).toContain('LifecyclePolicy');

    // Stack 03: EC2 IMDSv2 required + EBS encrypted + CloudWatch awslogs
    expect(ec2Yaml).toContain('AWS::EC2::Instance');
    expect(ec2Yaml).toContain('HttpTokens: required');
    expect(ec2Yaml).toContain('Encrypted: true');
    expect(ec2Yaml).toContain('--log-driver=awslogs');
    expect(ec2Yaml).toContain('RetentionInDays: 14');

    // Stack 04: Lambda + EventBridge Scheduler + SQS DLQ + SNS + 3 Alarms
    expect(schedYaml).toContain('AWS::Lambda::Function');
    expect(schedYaml).toContain('AWS::SQS::Queue');
    expect(schedYaml).toContain('AWS::SNS::Topic');
    expect(schedYaml).toContain('AWS::CloudWatch::Alarm');
    expect(schedYaml).toContain('DeadLetterConfig');
  });

  it('2. Stack 04 EventBridge Scheduler bao phủ đủ 100% 6 cron jobs trong vercel.json', () => {
    const vercelConfig = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'vercel.json'), 'utf8')
    ) as { crons: Array<{ path: string; schedule: string }> };
    const schedYaml = fs.readFileSync(path.join(CFN_DIR, '04-scheduler-observability.yaml'), 'utf8');

    for (const cron of vercelConfig.crons) {
      expect(schedYaml).toContain(cron.path);
    }
  });

  it('3. Cấu hình Nginx hỗ trợ Server-Sent Events (/api/prices/stream) không buffering và tương thích HTTP thuần', () => {
    const nginx = fs.readFileSync(NGINX_CONF, 'utf8');
    expect(nginx).toContain('location /api/prices/stream');
    expect(nginx).toContain('proxy_buffering off;');
    expect(nginx).toContain('proxy_read_timeout 3600s;');
    expect(nginx).toContain('proxy_pass http://127.0.0.1:3000;');
    expect(nginx).toContain('proxy_hide_header Strict-Transport-Security;');
    expect(nginx).toContain('proxy_hide_header Content-Security-Policy;');
    const cspLine = nginx.split('\n').find((line) => line.includes('add_header Content-Security-Policy'));
    expect(cspLine).toBeTruthy();
    expect(cspLine).not.toContain('upgrade-insecure-requests');
  });

  it('4. Bộ tài liệu AWS Workshop song ngữ (vi/en) đầy đủ 5 phần bắt buộc gồm Cost & Clean-up', () => {
    const requiredDocs = [
      'docs/architecture/PROPOSAL_AND_ARCHITECTURE.vi.md',
      'docs/architecture/PROPOSAL_AND_ARCHITECTURE.en.md',
      'docs/labs/STEP_BY_STEP_LAB_GUIDE.vi.md',
      'docs/labs/STEP_BY_STEP_LAB_GUIDE.en.md',
      'docs/cost/COST_ESTIMATION_AND_OPTIMIZATION.vi.md',
      'docs/cost/COST_ESTIMATION_AND_OPTIMIZATION.en.md',
      'docs/testing/TESTING_AND_OBSERVABILITY.vi.md',
      'docs/testing/TESTING_AND_OBSERVABILITY.en.md',
      'docs/cleanup/CLEANUP_GUIDE.vi.md',
      'docs/cleanup/CLEANUP_GUIDE.en.md',
    ];

    for (const relPath of requiredDocs) {
      const fullPath = path.join(REPO_ROOT, relPath);
      expect(fs.existsSync(fullPath)).toBe(true);
      expect(fs.readFileSync(fullPath, 'utf8').length).toBeGreaterThan(500);
    }

    const costVi = fs.readFileSync(
      path.join(REPO_ROOT, 'docs/cost/COST_ESTIMATION_AND_OPTIMIZATION.vi.md'),
      'utf8'
    );
    expect(costVi).toContain('AWS Pricing Calculator');
    expect(costVi).toContain('NAT Gateway');
  });

  it('5. README mục lục AWS Workshop, Lab Guide đồng bộ t3.micro và không chứa liên kết cục bộ file:///', () => {
    const readme = fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8');
    const expectedReadmeLinks = [
      'docs/architecture/PROPOSAL_AND_ARCHITECTURE.vi.md',
      'docs/architecture/PROPOSAL_AND_ARCHITECTURE.en.md',
      'docs/labs/STEP_BY_STEP_LAB_GUIDE.vi.md',
      'docs/labs/STEP_BY_STEP_LAB_GUIDE.en.md',
      'docs/cost/COST_ESTIMATION_AND_OPTIMIZATION.vi.md',
      'docs/cost/COST_ESTIMATION_AND_OPTIMIZATION.en.md',
      'docs/testing/TESTING_AND_OBSERVABILITY.vi.md',
      'docs/testing/TESTING_AND_OBSERVABILITY.en.md',
      'docs/cleanup/CLEANUP_GUIDE.vi.md',
      'docs/cleanup/CLEANUP_GUIDE.en.md',
      'docs/summary/FCAJ_WORKSHOP_SUMMARY.md',
      'infrastructure/cloudformation/01-network-security.yaml',
      'infrastructure/scripts/cleanup-aws.sh',
      'demo/DEMO_SCRIPT.vi.md',
    ];

    for (const link of expectedReadmeLinks) {
      expect(readme).toContain(link);
    }

    const labVi = fs.readFileSync(path.join(REPO_ROOT, 'docs/labs/STEP_BY_STEP_LAB_GUIDE.vi.md'), 'utf8');
    const labEn = fs.readFileSync(path.join(REPO_ROOT, 'docs/labs/STEP_BY_STEP_LAB_GUIDE.en.md'), 'utf8');
    expect(labVi).toContain('--parameter-overrides InstanceType=t3.micro');
    expect(labEn).toContain('--parameter-overrides InstanceType=t3.micro');
    expect(labVi).toContain('git clone https://github.com/TKhanhJK/GoldPulse-AWS-Workshop.git');
    expect(labEn).toContain('git clone https://github.com/TKhanhJK/GoldPulse-AWS-Workshop.git');
    expect(readme).not.toContain('35 test suites');
    expect(readme).not.toContain('226 tests');

    const markdownFilesToAudit = [
      'README.md',
      'demo/README.md',
      'demo/DEMO_SCRIPT.vi.md',
      'docs/architecture/PROPOSAL_AND_ARCHITECTURE.vi.md',
      'docs/architecture/PROPOSAL_AND_ARCHITECTURE.en.md',
      'docs/labs/STEP_BY_STEP_LAB_GUIDE.vi.md',
      'docs/labs/STEP_BY_STEP_LAB_GUIDE.en.md',
      'docs/cost/COST_ESTIMATION_AND_OPTIMIZATION.vi.md',
      'docs/cost/COST_ESTIMATION_AND_OPTIMIZATION.en.md',
      'docs/testing/TESTING_AND_OBSERVABILITY.vi.md',
      'docs/testing/TESTING_AND_OBSERVABILITY.en.md',
      'docs/cleanup/CLEANUP_GUIDE.vi.md',
      'docs/cleanup/CLEANUP_GUIDE.en.md',
      'docs/summary/FCAJ_WORKSHOP_SUMMARY.md',
    ];

    const imgRegex = /!\[[^\]]*\]\(([^)]+)\)/g;
    for (const relPath of markdownFilesToAudit) {
      const fullPath = path.join(REPO_ROOT, relPath);
      const content = fs.readFileSync(fullPath, 'utf8');
      expect(content).not.toContain('file:///');

      let match: RegExpExecArray | null;
      while ((match = imgRegex.exec(content)) !== null) {
        const target = match[1];
        if (!target.startsWith('http://') && !target.startsWith('https://')) {
          const resolved = path.resolve(path.dirname(fullPath), target);
          expect(fs.existsSync(resolved), `Missing image ${target} referenced in ${relPath}`).toBe(true);
        }
      }
    }

    const archDiagramPath = path.join(REPO_ROOT, 'screenshots/architecture-diagram.jpg');
    expect(fs.existsSync(archDiagramPath)).toBe(true);
    expect(fs.statSync(archDiagramPath).size).toBeGreaterThan(10_000);

    const archVi = fs.readFileSync(
      path.join(REPO_ROOT, 'docs/architecture/PROPOSAL_AND_ARCHITECTURE.vi.md'),
      'utf8'
    );
    const archEn = fs.readFileSync(
      path.join(REPO_ROOT, 'docs/architecture/PROPOSAL_AND_ARCHITECTURE.en.md'),
      'utf8'
    );
    expect(archVi).toContain('../../screenshots/architecture-diagram.jpg');
    expect(archEn).toContain('../../screenshots/architecture-diagram.jpg');
    expect(readme).toContain('screenshots/architecture-diagram.jpg');
    expect(archVi).not.toContain('CHÈN HÌNH SƠ ĐỒ');
    expect(archEn).not.toContain('INSERT SELF-DRAWN ARCHITECTURE DIAGRAM');
  });

  it('6. Đầy đủ chuẩn FCAJ: Service Selection, 5+1 Well-Architected Pillars, Cost Governance & File Summary .md', () => {
    const archVi = fs.readFileSync(
      path.join(REPO_ROOT, 'docs/architecture/PROPOSAL_AND_ARCHITECTURE.vi.md'),
      'utf8'
    );
    const archEn = fs.readFileSync(
      path.join(REPO_ROOT, 'docs/architecture/PROPOSAL_AND_ARCHITECTURE.en.md'),
      'utf8'
    );
    const costVi = fs.readFileSync(
      path.join(REPO_ROOT, 'docs/cost/COST_ESTIMATION_AND_OPTIMIZATION.vi.md'),
      'utf8'
    );
    const costEn = fs.readFileSync(
      path.join(REPO_ROOT, 'docs/cost/COST_ESTIMATION_AND_OPTIMIZATION.en.md'),
      'utf8'
    );
    const summaryPath = path.join(REPO_ROOT, 'docs/summary/FCAJ_WORKSHOP_SUMMARY.md');
    expect(fs.existsSync(summaryPath)).toBe(true);
    const summary = fs.readFileSync(summaryPath, 'utf8');

    const pillars = [
      'Operational Excellence',
      'Security',
      'Reliability',
      'Performance Efficiency',
      'Cost Optimization',
      'Sustainability',
    ];

    for (const pillar of pillars) {
      expect(archVi).toContain(pillar);
      expect(archEn).toContain(pillar);
      expect(summary).toContain(pillar);
    }

    // Service Selection Rationale & Troubleshooting present in both proposals
    expect(archVi).toContain('Service Selection Rationale');
    expect(archEn).toContain('Service Selection Rationale');
    expect(archVi).toContain('Troubleshooting');
    expect(archEn).toContain('Troubleshooting');
    expect(archVi).toContain('37.27');
    expect(archEn).toContain('37.27');

    // Cost Governance (AWS Budgets, Scenarios, Pricing Calculator public link)
    const expectedCalculatorUrl =
      'https://calculator.aws/#/estimate?id=b924b1bc6c5d9fd45d6cd434011f56df9a455ddb';
    const expectedDemoVideoUrl =
      'https://drive.google.com/file/d/1CeLKEYnoqMYVeH1RjeORmffro1xcE315/view?usp=sharing';
    const readme = fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8');
    const demoReadme = fs.readFileSync(path.join(REPO_ROOT, 'demo/README.md'), 'utf8');
    const demoScript = fs.readFileSync(path.join(REPO_ROOT, 'demo/DEMO_SCRIPT.vi.md'), 'utf8');
    for (const doc of [costVi, costEn, summary, archVi, archEn, readme, demoReadme]) {
      expect(doc).toContain(expectedCalculatorUrl);
      expect(doc).not.toContain('7c9bd995ef0e4be2df32c9eb55df70c18787b7d4');
    }
    expect(demoScript.trim().length).toBeGreaterThan(50);
    expect(demoScript).not.toContain('7c9bd995ef0e4be2df32c9eb55df70c18787b7d4');
    for (const doc of [readme, demoReadme, summary]) {
      expect(doc).toContain(expectedDemoVideoUrl);
    }
    expect(readme).toContain('demo/README.md');
    expect(readme).not.toContain('sau khi hoàn tất ghi hình');
    expect(summary).not.toContain('Gắn link Live Demo');
    for (const doc of [costVi, costEn, summary]) {
      expect(doc).toContain('37.27');
      expect(doc).toContain('AWS Budgets');
    }

    // Summary .md references all 4 CloudFormation stacks & cleanup script
    expect(summary).toContain('01-network-security.yaml');
    expect(summary).toContain('02-database-ecr.yaml');
    expect(summary).toContain('03-compute-ec2.yaml');
    expect(summary).toContain('04-scheduler-observability.yaml');
    expect(summary).toContain('cleanup-aws.sh');
  });
});
