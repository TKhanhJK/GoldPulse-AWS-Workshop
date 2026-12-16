export interface SecurityHeaderEntry {
  key: string;
  value: string;
}

/**
 * Xác định có bật các header ép HTTPS (HSTS & CSP upgrade-insecure-requests) hay không.
 * Mặc định bật ở production; có thể đặt ENABLE_HTTPS_HEADERS=false khi chạy EC2 qua HTTP thuần.
 */
export function shouldEnforceHttpsHeaders(isProduction = process.env.NODE_ENV === 'production'): boolean {
  const override = process.env.ENABLE_HTTPS_HEADERS?.trim().toLowerCase();
  if (override === 'true' || override === '1') {
    return true;
  }
  if (override === 'false' || override === '0') {
    return false;
  }
  return isProduction;
}

/**
 * Xây dựng Content-Security-Policy phù hợp với Next.js 15, Google Fonts, Recharts SVG và SSE.
 */
export function buildContentSecurityPolicy(isProduction = process.env.NODE_ENV === 'production'): string {
  const scriptSrc = isProduction
    ? "script-src 'self' 'unsafe-inline'"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval'";

  const directives = [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    "connect-src 'self' https:",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];

  if (shouldEnforceHttpsHeaders(isProduction)) {
    directives.push('upgrade-insecure-requests');
  }

  return directives.join('; ');
}

/**
 * Bộ HTTP Security Headers chuẩn bảo vệ ứng dụng web khỏi XSS, clickjacking, MIME sniffing,
 * rò rỉ referrer và giới hạn quyền thiết bị không cần thiết.
 */
export function getSecurityHeaders(isProduction = process.env.NODE_ENV === 'production'): SecurityHeaderEntry[] {
  const headers: SecurityHeaderEntry[] = [
    { key: 'Content-Security-Policy', value: buildContentSecurityPolicy(isProduction) },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    { key: 'X-DNS-Prefetch-Control', value: 'on' },
  ];

  if (shouldEnforceHttpsHeaders(isProduction)) {
    headers.push({
      key: 'Strict-Transport-Security',
      value: 'max-age=31536000; includeSubDomains',
    });
  }

  return headers;
}
