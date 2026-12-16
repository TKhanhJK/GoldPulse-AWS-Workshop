import { describe, it, expect, afterEach } from 'vitest';
import { prisma } from '@goldpulse/database';
import {
  hashPassword,
  verifyPassword,
  createToken,
  verifyToken,
  extractTokenFromRequest,
  getJwtSecret,
  getAuthCookieOptions,
} from '../lib/auth';
import { buildContentSecurityPolicy, getSecurityHeaders } from '../lib/security-headers';
import { PATCH as patchProfile } from '../app/api/auth/profile/route';

describe('User Authentication & Security Layer', () => {
  const testUser = {
    id: 'user-test-uuid-12345',
    email: 'investor@goldpulse.vn',
    name: 'Nhà Đầu Tư Vàng',
    role: 'USER' as const,
  };

  it('1. Băm mật khẩu và so khớp mật khẩu chính xác bằng bcrypt', async () => {
    const rawPassword = 'SecurePassword2026@';
    const hash = await hashPassword(rawPassword);

    expect(hash).toBeDefined();
    expect(hash).not.toEqual(rawPassword);
    expect(hash.startsWith('$2')).toBe(true);

    const isMatch = await verifyPassword(rawPassword, hash);
    expect(isMatch).toBe(true);

    const isWrong = await verifyPassword('WrongPassword123', hash);
    expect(isWrong).toBe(false);
  });

  it('2. Tạo JWT token và giải mã xác thực thông tin UserSession', () => {
    const token = createToken(testUser);
    expect(token).toBeDefined();
    expect(typeof token).toBe('string');

    const decoded = verifyToken(token);
    expect(decoded).not.toBeNull();
    expect(decoded?.id).toBe(testUser.id);
    expect(decoded?.email).toBe(testUser.email);
    expect(decoded?.name).toBe(testUser.name);
    expect(decoded?.role).toBe('USER');
  });

  it('3. Từ chối token không hợp lệ hoặc bị giả mạo', () => {
    const invalidToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.invalidpayload.invalidsignature';
    const decoded = verifyToken(invalidToken);
    expect(decoded).toBeNull();
  });

  it('4. Trích xuất token từ Authorization Bearer header', () => {
    const fakeToken = 'sample_jwt_token_123';
    const request = new Request('http://localhost:3000/api/auth/me', {
      headers: {
        Authorization: `Bearer ${fakeToken}`,
      },
    });

    const extracted = extractTokenFromRequest(request);
    expect(extracted).toBe(fakeToken);
  });

  it('5. Trích xuất token từ Cookie header gp_token', () => {
    const fakeToken = 'sample_cookie_token_456';
    const request = new Request('http://localhost:3000/api/auth/me', {
      headers: {
        Cookie: `other_cookie=xyz; gp_token=${fakeToken}; theme=light`,
      },
    });

    const extracted = extractTokenFromRequest(request);
    expect(extracted).toBe(fakeToken);
  });

  describe('6. P0 Production Security Guards', () => {
    const originalEnv = { ...process.env };

    afterEach(() => {
      process.env = { ...originalEnv };
    });

    it('phải throw lỗi khi thiếu JWT_SECRET trong môi trường production', () => {
      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
      delete process.env.JWT_SECRET;

      expect(() => getJwtSecret()).toThrow('CRITICAL SECURITY ERROR');
    });

    it('chấp nhận JWT_SECRET khi được cấu hình đầy đủ ở production và bật cờ cookie secure', () => {
      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
      process.env.JWT_SECRET = 'super_strong_production_secret_key_2026';
      delete process.env.COOKIE_SECURE;

      expect(getJwtSecret()).toBe('super_strong_production_secret_key_2026');

      const cookieOpts = getAuthCookieOptions();
      expect(cookieOpts.httpOnly).toBe(true);
      expect(cookieOpts.secure).toBe(true);
      expect(cookieOpts.sameSite).toBe('lax');
    });

    it('cho phép tắt cờ cookie secure và HTTPS headers khi triển khai EC2 HTTP thuần qua env override', () => {
      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
      process.env.COOKIE_SECURE = 'false';
      process.env.ENABLE_HTTPS_HEADERS = 'false';

      expect(getAuthCookieOptions().secure).toBe(false);

      const csp = buildContentSecurityPolicy(true);
      expect(csp).not.toContain('upgrade-insecure-requests');

      const headers = getSecurityHeaders(true);
      expect(headers.some((h) => h.key === 'Strict-Transport-Security')).toBe(false);
    });
  });

  it('7. PATCH /api/auth/profile cập nhật tên hiển thị và đổi mật khẩu khi đúng mật khẩu cũ', async () => {
    const initialHash = await hashPassword('OldPass123!');
    const created = await prisma.user.create({
      data: {
        email: `profile_test_${Date.now()}@goldpulse.vn`,
        passwordHash: initialHash,
        name: 'Tên Ban Đầu',
        role: 'USER',
      },
    });

    try {
      const token = createToken({
        id: created.id,
        email: created.email,
        name: created.name,
        role: 'USER',
      });

      // 1. Sai mật khẩu cũ -> 400
      const wrongPassRes = await patchProfile(
        new Request('http://localhost:3000/api/auth/profile', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            currentPassword: 'WrongPassword',
            newPassword: 'NewPassword456!',
          }),
        })
      );
      expect(wrongPassRes.status).toBe(400);

      // 2. Cập nhật tên + mật khẩu hợp lệ -> 200
      const okRes = await patchProfile(
        new Request('http://localhost:3000/api/auth/profile', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            name: 'Tên Mới Đã Đổi',
            currentPassword: 'OldPass123!',
            newPassword: 'NewPassword456!',
          }),
        })
      );
      expect(okRes.status).toBe(200);
      const okJson = await okRes.json();
      expect(okJson.user.name).toBe('Tên Mới Đã Đổi');

      const refreshed = await prisma.user.findUnique({ where: { id: created.id } });
      expect(refreshed?.name).toBe('Tên Mới Đã Đổi');
      expect(refreshed?.passwordHash).toBeTruthy();
      expect(await verifyPassword('NewPassword456!', refreshed!.passwordHash!)).toBe(true);
    } finally {
      await prisma.user.delete({ where: { id: created.id } });
    }
  });
});

