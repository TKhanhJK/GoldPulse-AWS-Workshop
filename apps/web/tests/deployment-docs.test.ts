import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const REPO_ROOT = path.resolve(__dirname, '../../..');
const DOCS_DIR = path.join(REPO_ROOT, 'docs');
const WEB_APP_API_DIR = path.join(REPO_ROOT, 'apps/web/app/api');

describe('Deployment Documentation & Configuration Consistency Tests', () => {
  it('1. vercel.json hợp lệ và mọi cron path đều tương ứng Route Handler thật', () => {
    const vercelRaw = fs.readFileSync(path.join(REPO_ROOT, 'vercel.json'), 'utf8');
    const vercelConfig = JSON.parse(vercelRaw) as {
      crons?: Array<{ path: string; schedule: string }>;
    };

    expect(Array.isArray(vercelConfig.crons)).toBe(true);
    expect(vercelConfig.crons?.length).toBe(6);

    for (const cron of vercelConfig.crons ?? []) {
      const cleanPath = cron.path.split('?')[0].replace(/^\/api\//, '');
      const routeFile = path.join(WEB_APP_API_DIR, cleanPath, 'route.ts');
      expect(fs.existsSync(routeFile)).toBe(true);
    }
  });

  it('2. Dockerfile và schema PostgreSQL sẵn sàng cho build standalone Production', () => {
    const dockerfile = fs.readFileSync(path.join(REPO_ROOT, 'Dockerfile'), 'utf8');
    const pgSchemaPath = path.join(
      REPO_ROOT,
      'packages/database/prisma/schema.postgresql.prisma'
    );
    const pgSchema = fs.readFileSync(pgSchemaPath, 'utf8');

    expect(dockerfile).toContain('ARG PRISMA_SCHEMA=schema.prisma');
    expect(dockerfile).toContain('ENV DOCKER_BUILD=1');
    expect(dockerfile).toContain('COPY --from=builder --chown=nextjs:nodejs /app/apps/web/public ./apps/web/public');
    expect(dockerfile).toContain('HEALTHCHECK');
    expect(dockerfile).toContain('CMD ["node", "apps/web/server.js"]');
    expect(dockerfile).toContain('USER nextjs');

    expect(pgSchema).toContain('provider  = "postgresql"');
    expect(pgSchema).toContain('directUrl = env("DIRECT_URL")');
  });

  it('3. TECHNICAL_SPECIFICATION.md Mục 10 đồng bộ đầy đủ 5 cron, phương án Docker/VPS, Vercel và biến môi trường', () => {
    const techSpec = fs.readFileSync(
      path.join(DOCS_DIR, 'TECHNICAL_SPECIFICATION.md'),
      'utf8'
    );
    const vercelConfig = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'vercel.json'), 'utf8')
    ) as { crons: Array<{ path: string; schedule: string }> };

    expect(techSpec).toContain('## 10. Phương án Triển khai & Vận hành Đám mây (Cloud & DevOps)');
    expect(techSpec).toContain('Docker trên VPS');
    expect(techSpec).toContain('Vercel Serverless');
    expect(techSpec).toContain('schema.postgresql.prisma');
    expect(techSpec).toContain('UPSTASH_REDIS_REST_URL');
    expect(techSpec).toContain('GET /api/health');
    expect(techSpec).toContain('HTTPS');

    for (const cron of vercelConfig.crons) {
      expect(techSpec).toContain(cron.path);
    }
  });

  it('4. PRODUCT_DESIGN.md Mục 4.8 nhất quán với kiến trúc triển khai và dẫn chiếu TECHNICAL_SPECIFICATION.md', () => {
    const prd = fs.readFileSync(path.join(DOCS_DIR, 'PRODUCT_DESIGN.md'), 'utf8');

    expect(prd).toContain('### 4.8. Phân hệ 8: Đóng gói Triển khai & Khả năng Vận hành Đám mây');
    expect(prd).toContain('schema.postgresql.prisma');
    expect(prd).toContain('TECHNICAL_SPECIFICATION.md');
    expect(prd).toContain('/api/health');
  });

  it('5. README.md đồng bộ đầy đủ các phân hệ (/coffee, /portfolio), API và hướng dẫn triển khai mới nhất', () => {
    const readme = fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8');

    expect(readme).toContain('/coffee');
    expect(readme).toContain('/portfolio');
    expect(readme).toContain('/api/coffee');
    expect(readme).toContain('/api/portfolio');
    expect(readme).toContain('schema.postgresql.prisma');
    expect(readme).toContain('UPSTASH_REDIS_REST_URL');
    expect(readme).toContain('GET /api/health');
    expect(readme).toContain('/api/cron/crawl-coffee');
    expect(readme).toContain('/api/cron/daily-digest');
    expect(readme).toContain('docs/TECHNICAL_SPECIFICATION.md');
  });
});
