/**
 * GoldPulse AWS Lambda Cron Trigger (Node.js 20 ESM)
 *
 * Duoc kich hoat boi Amazon EventBridge Scheduler de thay the 6 lich cron cua vercel.json.
 * - Doc CRON_SECRET tu AWS Systems Manager Parameter Store (SecureString) va cache trong RAM.
 * - Chi cho phep goi cac endpoint /api/cron/* va /api/alerts/check (chong SSRF/path injection).
 * - Ghi structured JSON log len CloudWatch Logs.
 * - Nem loi khi HTTP >= 400 hoac timeout de kich hoat Lambda retry, SQS DLQ va CloudWatch Alarm.
 */

const ALLOWED_PATH_PREFIXES = ['/api/cron/', '/api/alerts/check'];
const DEFAULT_TIMEOUT_MS = 25_000;
const DEFAULT_SECRET_CACHE_TTL_MS = 5 * 60 * 1000;

let cachedSecret = null;
let cachedSecretExpiresAt = 0;

/**
 * Xoa cache secret (phuc vu unit test)
 */
export function resetSecretCache() {
  cachedSecret = null;
  cachedSecretExpiresAt = 0;
}

/**
 * Kiem tra cron path hop le de ngan chan goi nham endpoint ngoai pham vi cron
 */
export function validateCronPath(rawPath) {
  if (typeof rawPath !== 'string' || !rawPath.trim()) {
    throw new Error('INVALID_EVENT: Thieu truong "path" trong EventBridge payload');
  }

  const trimmed = rawPath.trim();
  const isAllowed = ALLOWED_PATH_PREFIXES.some((prefix) => trimmed.startsWith(prefix));
  if (!isAllowed || trimmed.includes('..') || trimmed.includes('://')) {
    throw new Error(`FORBIDDEN_PATH: Duong dan "${trimmed}" khong thuoc danh sach cron duoc phep`);
  }

  return trimmed;
}

/**
 * Lay CRON_SECRET tu SSM Parameter Store (co cache 5 phut) hoac bien moi truong CRON_SECRET
 */
export async function resolveCronSecret(options = {}) {
  const now = options.now ? options.now() : Date.now();
  const ttlMs = options.cacheTtlMs ?? DEFAULT_SECRET_CACHE_TTL_MS;

  if (cachedSecret && now < cachedSecretExpiresAt) {
    return cachedSecret;
  }

  const paramName = options.paramName ?? process.env.CRON_SECRET_PARAM_NAME?.trim();
  if (paramName) {
    let secretValue;

    if (typeof options.ssmFetcher === 'function') {
      secretValue = await options.ssmFetcher(paramName);
    } else {
      const { SSMClient, GetParameterCommand } = await import('@aws-sdk/client-ssm');
      const client = new SSMClient({});
      const res = await client.send(
        new GetParameterCommand({
          Name: paramName,
          WithDecryption: true,
        })
      );
      secretValue = res.Parameter?.Value;
    }

    if (!secretValue || !secretValue.trim()) {
      throw new Error(`MISSING_SECRET: Tham so SSM "${paramName}" rong hoac khong ton tai`);
    }

    cachedSecret = secretValue.trim();
    cachedSecretExpiresAt = now + ttlMs;
    return cachedSecret;
  }

  const envSecret = (options.envSecret ?? process.env.CRON_SECRET)?.trim();
  if (!envSecret) {
    throw new Error('MISSING_SECRET: Can cau hinh CRON_SECRET_PARAM_NAME hoac CRON_SECRET');
  }

  cachedSecret = envSecret;
  cachedSecretExpiresAt = now + ttlMs;
  return cachedSecret;
}

/**
 * Tao handler co the inject dependencies (fetch, ssmFetcher, logger) de test doc lap
 */
export function createCronHandler(deps = {}) {
  const fetchImpl = deps.fetch ?? globalThis.fetch;
  const logger = deps.logger ?? console;

  return async function handler(event = {}) {
    const startedAt = Date.now();
    const jobName = typeof event.jobName === 'string' && event.jobName.trim()
      ? event.jobName.trim()
      : 'unnamed-cron-job';
    const method = (typeof event.method === 'string' ? event.method : 'POST').toUpperCase();

    if (method !== 'GET' && method !== 'POST') {
      throw new Error(`INVALID_METHOD: Chi ho tro GET/POST, nhan duoc "${method}"`);
    }

    const baseUrl = (deps.appBaseUrl ?? process.env.APP_BASE_URL ?? '').trim().replace(/\/+$/, '');
    if (!baseUrl || (!baseUrl.startsWith('http://') && !baseUrl.startsWith('https://'))) {
      throw new Error('MISSING_CONFIG: Bien moi truong APP_BASE_URL khong hop le (phai bat dau bang http:// hoac https://)');
    }

    const path = validateCronPath(event.path);
    const targetUrl = `${baseUrl}${path}`;
    const timeoutMs = Number(deps.timeoutMs ?? process.env.REQUEST_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS);

    const secret = await resolveCronSecret({
      paramName: deps.paramName,
      envSecret: deps.envSecret,
      ssmFetcher: deps.ssmFetcher,
      now: deps.now,
    });

    let response;
    let bodyText = '';

    try {
      response = await fetchImpl(targetUrl, {
        method,
        headers: {
          Authorization: `Bearer ${secret}`,
          'Content-Type': 'application/json',
          'User-Agent': 'GoldPulse-AWS-Lambda-Cron/1.0',
          'X-GoldPulse-Job': jobName,
        },
        signal: AbortSignal.timeout(Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS),
      });
      bodyText = await response.text();
    } catch (networkErr) {
      const durationMs = Date.now() - startedAt;
      logger.error(
        JSON.stringify({
          level: 'ERROR',
          service: 'goldpulse-lambda-cron',
          jobName,
          path,
          durationMs,
          error: networkErr instanceof Error ? networkErr.message : String(networkErr),
        })
      );
      throw networkErr;
    }

    const durationMs = Date.now() - startedAt;
    let parsedBody = null;
    try {
      parsedBody = bodyText ? JSON.parse(bodyText) : null;
    } catch {
      parsedBody = { raw: bodyText.slice(0, 500) };
    }

    const logEntry = {
      level: response.ok ? 'INFO' : 'ERROR',
      service: 'goldpulse-lambda-cron',
      jobName,
      path,
      statusCode: response.status,
      durationMs,
      ok: response.ok,
      responsePreview: parsedBody,
    };

    if (!response.ok) {
      logger.error(JSON.stringify(logEntry));
      throw new Error(
        `CRON_HTTP_${response.status}: Job "${jobName}" (${path}) that bai voi ma HTTP ${response.status}`
      );
    }

    logger.log(JSON.stringify(logEntry));
    return {
      statusCode: response.status,
      jobName,
      path,
      durationMs,
      body: parsedBody,
    };
  };
}

export const handler = createCronHandler();
