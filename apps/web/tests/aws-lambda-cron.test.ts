import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  createCronHandler,
  resetSecretCache,
  validateCronPath,
  resolveCronSecret,
} from '../../../infrastructure/lambda/cron-trigger/index.mjs';

describe('AWS Lambda Cron Trigger (EventBridge -> EC2 /api/cron/*)', () => {
  beforeEach(() => {
    resetSecretCache();
  });

  it('1. Chấp nhận các đường dẫn cron hợp lệ và chặn đường dẫn ngoài phạm vi (chống SSRF)', () => {
    expect(validateCronPath('/api/cron/crawl')).toBe('/api/cron/crawl');
    expect(validateCronPath('/api/cron/daily-digest?session=MORNING')).toBe(
      '/api/cron/daily-digest?session=MORNING'
    );
    expect(validateCronPath('/api/alerts/check')).toBe('/api/alerts/check');

    expect(() => validateCronPath('/api/admin/users')).toThrow('FORBIDDEN_PATH');
    expect(() => validateCronPath('/api/cron/../../etc/passwd')).toThrow('FORBIDDEN_PATH');
    expect(() => validateCronPath('https://evil.example.com/api/cron/crawl')).toThrow(
      'FORBIDDEN_PATH'
    );
    expect(() => validateCronPath('')).toThrow('INVALID_EVENT');
  });

  it('2. Đọc CRON_SECRET từ SSM Parameter Store và cache trong RAM giữa các lần gọi warm container', async () => {
    const ssmFetcher = vi.fn().mockResolvedValue('super_secret_from_ssm_2026');
    let fakeNow = 1_000_000;

    const first = await resolveCronSecret({
      paramName: '/goldpulse/prod/CRON_SECRET',
      ssmFetcher,
      now: () => fakeNow,
      cacheTtlMs: 60_000,
    });
    const second = await resolveCronSecret({
      paramName: '/goldpulse/prod/CRON_SECRET',
      ssmFetcher,
      now: () => fakeNow + 10_000,
      cacheTtlMs: 60_000,
    });

    expect(first).toBe('super_secret_from_ssm_2026');
    expect(second).toBe('super_secret_from_ssm_2026');
    expect(ssmFetcher).toHaveBeenCalledTimes(1);

    // Hết TTL thì gọi lại SSM
    fakeNow += 120_000;
    await resolveCronSecret({
      paramName: '/goldpulse/prod/CRON_SECRET',
      ssmFetcher,
      now: () => fakeNow,
      cacheTtlMs: 60_000,
    });
    expect(ssmFetcher).toHaveBeenCalledTimes(2);
  });

  it('3. Gọi thành công endpoint EC2 /api/cron/* kèm Bearer token và ghi JSON log cho CloudWatch', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ success: true, message: 'Đã crawl thành công 12 bản ghi' }),
    });
    const logger = { log: vi.fn(), error: vi.fn() };

    const handler = createCronHandler({
      appBaseUrl: 'https://goldpulse.example.com/',
      paramName: '/goldpulse/prod/CRON_SECRET',
      ssmFetcher: async () => 'prod_cron_secret_token',
      fetch: mockFetch,
      logger,
    });

    const result = await handler({
      jobName: 'gold-crawl-hourly',
      path: '/api/cron/crawl',
      method: 'POST',
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = mockFetch.mock.calls[0];
    expect(calledUrl).toBe('https://goldpulse.example.com/api/cron/crawl');
    expect(calledInit.method).toBe('POST');
    expect(calledInit.headers.Authorization).toBe('Bearer prod_cron_secret_token');
    expect(calledInit.headers['X-GoldPulse-Job']).toBe('gold-crawl-hourly');

    expect(result.statusCode).toBe(200);
    expect(result.jobName).toBe('gold-crawl-hourly');
    expect(result.body).toEqual({ success: true, message: 'Đã crawl thành công 12 bản ghi' });
    expect(logger.log).toHaveBeenCalledTimes(1);
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('4. Ném lỗi khi EC2 trả 401/500 để kích hoạt Lambda retry, SQS DLQ và CloudWatch Alarm', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      text: async () => JSON.stringify({ success: false, error: 'UNAUTHORIZED' }),
    });
    const logger = { log: vi.fn(), error: vi.fn() };

    const handler = createCronHandler({
      appBaseUrl: 'http://13.212.10.20',
      envSecret: 'wrong_secret',
      fetch: mockFetch,
      logger,
    });

    await expect(
      handler({ jobName: 'coffee-crawl', path: '/api/cron/crawl-coffee' })
    ).rejects.toThrow('CRON_HTTP_401');

    expect(logger.error).toHaveBeenCalledTimes(1);
  });

  it('5. Báo lỗi rõ ràng khi thiếu APP_BASE_URL hợp lệ', async () => {
    const handler = createCronHandler({
      appBaseUrl: '',
      envSecret: 'secret',
    });

    await expect(handler({ path: '/api/cron/crawl' })).rejects.toThrow('MISSING_CONFIG');
  });
});
