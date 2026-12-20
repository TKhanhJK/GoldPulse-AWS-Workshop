import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { prisma } from '@goldpulse/database';
import {
  AUTH_COOKIE_NAME,
  createToken,
  hashPassword,
  verifyToken,
} from '../lib/auth';
import {
  GOOGLE_AUTHORIZATION_ENDPOINT,
  GOOGLE_JWKS_URI,
  GOOGLE_OAUTH_COOKIE_NAME,
  GOOGLE_TOKEN_ENDPOINT,
  GoogleOidcVerificationError,
  buildGoogleAuthorizationUrl,
  clearGoogleJwksCache,
  createOAuthStateToken,
  createPkceChallenge,
  generatePkcePair,
  getGoogleOAuthConfig,
  isGoogleOAuthConfigured,
  resolveGoogleRedirectUri,
  sanitizeReturnTo,
  verifyGoogleIdToken,
  verifyOAuthStateToken,
} from '../lib/google-oauth';
import { GET as getProviders } from '../app/api/auth/providers/route';
import { GET as startGoogleOAuth } from '../app/api/auth/google/route';
import { GET as handleGoogleCallback } from '../app/api/auth/google/callback/route';
import { POST as loginPost } from '../app/api/auth/login/route';
import { PATCH as patchProfile } from '../app/api/auth/profile/route';

function generateRsaJwkPair(kid: string) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  const jwk = publicKey.export({ format: 'jwk' }) as Record<string, unknown>;
  return {
    kid,
    privateKey,
    publicJwk: {
      ...jwk,
      kid,
      alg: 'RS256',
      use: 'sig',
    },
  };
}

function signMockGoogleIdToken(
  privateKey: crypto.KeyObject,
  kid: string,
  claims: Record<string, unknown>
): string {
  return jwt.sign(claims, privateKey, {
    algorithm: 'RS256',
    keyid: kid,
    expiresIn: '1h',
  });
}

function extractSetCookieValue(response: Response, cookieName: string): string | null {
  const setCookieHeader =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie().join('; ')
      : response.headers.get('set-cookie') || '';
  const regex = new RegExp(`${cookieName}=([^;]+)`);
  const match = setCookieHeader.match(regex);
  return match ? decodeURIComponent(match[1]) : null;
}

describe('Google OAuth 2.0 / OpenID Connect Integration', () => {
  const originalEnv = { ...process.env };
  const createdUserIds: string[] = [];
  let testIpCounter = 1;

  function nextTestIp() {
    testIpCounter += 1;
    return `198.51.100.${testIpCounter}`;
  }

  beforeEach(() => {
    clearGoogleJwksCache();
    process.env = { ...originalEnv };
    process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
    process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret-value';
    delete process.env.GOOGLE_REDIRECT_URI;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    clearGoogleJwksCache();
    process.env = { ...originalEnv };

    while (createdUserIds.length > 0) {
      const id = createdUserIds.pop()!;
      await prisma.user.deleteMany({ where: { id } });
    }
  });

  describe('1. Configuration, Redirect URI & Open Redirect Guards', () => {
    it('phát hiện đúng trạng thái cấu hình Google OAuth và trả về GET /api/auth/providers', async () => {
      expect(isGoogleOAuthConfigured()).toBe(true);
      expect(getGoogleOAuthConfig()?.clientId).toBe('test-client-id.apps.googleusercontent.com');

      const enabledRes = await getProviders();
      expect(enabledRes.status).toBe(200);
      expect(enabledRes.headers.get('Cache-Control')).toBe('no-store');
      expect(await enabledRes.json()).toEqual({
        success: true,
        google: { enabled: true },
      });

      delete process.env.GOOGLE_CLIENT_SECRET;
      expect(isGoogleOAuthConfigured()).toBe(false);

      const disabledRes = await getProviders();
      expect(await disabledRes.json()).toEqual({
        success: true,
        google: { enabled: false },
      });
    });

    it('suy ra redirect_uri chuẩn từ reverse proxy hoặc ưu tiên GOOGLE_REDIRECT_URI', () => {
      const req = new Request('http://internal:3000/api/auth/google', {
        headers: {
          'x-forwarded-host': 'goldpulse.vn',
          'x-forwarded-proto': 'https',
        },
      });
      expect(resolveGoogleRedirectUri(req)).toBe('https://goldpulse.vn/api/auth/google/callback');

      process.env.GOOGLE_REDIRECT_URI = 'https://auth.goldpulse.vn/api/auth/google/callback';
      expect(resolveGoogleRedirectUri(req, getGoogleOAuthConfig())).toBe(
        'https://auth.goldpulse.vn/api/auth/google/callback'
      );
    });

    it('chặn Open Redirect và dọn sạch query authError/authSuccess khỏi returnTo', () => {
      expect(sanitizeReturnTo('/alerts?tab=history#top')).toBe('/alerts?tab=history#top');
      expect(
        sanitizeReturnTo('/portfolio?tab=gold&authError=oauth_cancelled&authMode=login&authIntent=link')
      ).toBe('/portfolio?tab=gold');

      // Chặn URL ngoài & protocol-relative & backslash
      expect(sanitizeReturnTo('https://evil.example/steal')).toBe('/');
      expect(sanitizeReturnTo('//evil.example/steal')).toBe('/');
      expect(sanitizeReturnTo('/\\evil.example')).toBe('/');
      expect(sanitizeReturnTo('javascript:alert(1)')).toBe('/');
      expect(sanitizeReturnTo('/ok\r\nSet-Cookie: bad=1')).toBe('/');
      expect(sanitizeReturnTo(null)).toBe('/');
    });
  });

  describe('2. PKCE (S256), Signed OAuth State Cookie & Authorization URL', () => {
    it('sinh cặp PKCE S256 chuẩn RFC 7636 và tạo URL ủy quyền Google OIDC đầy đủ tham số', () => {
      const { codeVerifier, codeChallenge } = generatePkcePair();
      expect(codeVerifier.length).toBeGreaterThanOrEqual(40);
      expect(codeChallenge).toBe(createPkceChallenge(codeVerifier));

      const authUrl = buildGoogleAuthorizationUrl({
        clientId: 'client-123',
        redirectUri: 'http://localhost:3000/api/auth/google/callback',
        state: 'state-abc',
        nonce: 'nonce-xyz',
        codeChallenge,
      });

      const parsed = new URL(authUrl);
      expect(`${parsed.origin}${parsed.pathname}`).toBe(GOOGLE_AUTHORIZATION_ENDPOINT);
      expect(parsed.searchParams.get('client_id')).toBe('client-123');
      expect(parsed.searchParams.get('response_type')).toBe('code');
      expect(parsed.searchParams.get('scope')).toBe('openid email profile');
      expect(parsed.searchParams.get('state')).toBe('state-abc');
      expect(parsed.searchParams.get('nonce')).toBe('nonce-xyz');
      expect(parsed.searchParams.get('code_challenge')).toBe(codeChallenge);
      expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
      expect(parsed.searchParams.get('prompt')).toBe('select_account');
    });

    it('ký và xác thực OAuth transaction cookie, đồng thời từ chối token bị giả mạo', () => {
      const token = createOAuthStateToken({
        state: 's1',
        nonce: 'n1',
        codeVerifier: 'v1',
        redirectUri: 'http://localhost:3000/api/auth/google/callback',
        returnTo: '/alerts',
        mode: 'register',
        intent: 'auth',
      });

      const decoded = verifyOAuthStateToken(token);
      expect(decoded).not.toBeNull();
      expect(decoded?.state).toBe('s1');
      expect(decoded?.nonce).toBe('n1');
      expect(decoded?.mode).toBe('register');
      expect(decoded?.returnTo).toBe('/alerts');

      expect(verifyOAuthStateToken(`${token}tampered`)).toBeNull();
    });
  });

  describe('3. RS256 OIDC ID Token Cryptographic Verification & JWKS Rotation', () => {
    const key1 = generateRsaJwkPair('google-kid-1');
    const key2 = generateRsaJwkPair('google-kid-2');

    it('xác thực thành công Google ID Token RS256 hợp lệ và loại bỏ avatar không dùng HTTPS', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: string | URL) => {
          if (String(input) === GOOGLE_JWKS_URI) {
            return new Response(JSON.stringify({ keys: [key1.publicJwk] }), {
              status: 200,
              headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=3600' },
            });
          }
          throw new Error(`Unexpected fetch: ${String(input)}`);
        })
      );

      const idToken = signMockGoogleIdToken(key1.privateKey, key1.kid, {
        iss: 'https://accounts.google.com',
        aud: 'test-client-id.apps.googleusercontent.com',
        sub: 'google-sub-001',
        email: '  Nguyen.An@Gmail.com ',
        email_verified: true,
        name: 'Nguyễn Văn An',
        picture: 'https://lh3.googleusercontent.com/a/avatar-an',
        nonce: 'expected-nonce-123',
      });

      const profile = await verifyGoogleIdToken({
        idToken,
        clientId: 'test-client-id.apps.googleusercontent.com',
        expectedNonce: 'expected-nonce-123',
      });

      expect(profile).toEqual({
        sub: 'google-sub-001',
        email: 'nguyen.an@gmail.com',
        emailVerified: true,
        name: 'Nguyễn Văn An',
        picture: 'https://lh3.googleusercontent.com/a/avatar-an',
      });

      // Ảnh đại diện không phải HTTPS (VD: javascript:...) bị lọc bỏ về null
      const unsafeAvatarToken = signMockGoogleIdToken(key1.privateKey, key1.kid, {
        iss: 'accounts.google.com',
        aud: 'test-client-id.apps.googleusercontent.com',
        sub: 'google-sub-002',
        email: 'safe@gmail.com',
        email_verified: true,
        picture: 'javascript:alert(1)',
        nonce: 'expected-nonce-123',
      });
      const safeProfile = await verifyGoogleIdToken({
        idToken: unsafeAvatarToken,
        clientId: 'test-client-id.apps.googleusercontent.com',
        expectedNonce: 'expected-nonce-123',
      });
      expect(safeProfile.picture).toBeNull();
    });

    it('từ chối ID Token sai chữ ký, sai aud, sai iss, sai nonce hoặc email chưa xác minh', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () =>
          new Response(JSON.stringify({ keys: [key1.publicJwk] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        )
      );

      const baseClaims = {
        iss: 'https://accounts.google.com',
        aud: 'test-client-id.apps.googleusercontent.com',
        sub: 'google-sub-bad',
        email: 'bad@gmail.com',
        email_verified: true,
        nonce: 'valid-nonce',
      };

      // 1. Ký bằng khóa khác nhưng gắn kid của key1
      const wrongSigToken = signMockGoogleIdToken(key2.privateKey, key1.kid, baseClaims);
      await expect(
        verifyGoogleIdToken({
          idToken: wrongSigToken,
          clientId: baseClaims.aud,
          expectedNonce: 'valid-nonce',
        })
      ).rejects.toMatchObject({ code: 'oauth_token_invalid' });

      // 2. Sai audience
      const wrongAudToken = signMockGoogleIdToken(key1.privateKey, key1.kid, {
        ...baseClaims,
        aud: 'another-client-id',
      });
      await expect(
        verifyGoogleIdToken({
          idToken: wrongAudToken,
          clientId: baseClaims.aud,
          expectedNonce: 'valid-nonce',
        })
      ).rejects.toBeInstanceOf(GoogleOidcVerificationError);

      // 3. Sai issuer
      const wrongIssToken = signMockGoogleIdToken(key1.privateKey, key1.kid, {
        ...baseClaims,
        iss: 'https://evil-idp.example',
      });
      await expect(
        verifyGoogleIdToken({
          idToken: wrongIssToken,
          clientId: baseClaims.aud,
          expectedNonce: 'valid-nonce',
        })
      ).rejects.toMatchObject({ code: 'oauth_token_invalid' });

      // 4. Sai nonce (chống replay attack)
      const wrongNonceToken = signMockGoogleIdToken(key1.privateKey, key1.kid, {
        ...baseClaims,
        nonce: 'replayed-nonce',
      });
      await expect(
        verifyGoogleIdToken({
          idToken: wrongNonceToken,
          clientId: baseClaims.aud,
          expectedNonce: 'valid-nonce',
        })
      ).rejects.toMatchObject({ code: 'oauth_state_invalid' });

      // 5. Email chưa xác minh
      const unverifiedToken = signMockGoogleIdToken(key1.privateKey, key1.kid, {
        ...baseClaims,
        email_verified: false,
      });
      await expect(
        verifyGoogleIdToken({
          idToken: unverifiedToken,
          clientId: baseClaims.aud,
          expectedNonce: 'valid-nonce',
        })
      ).rejects.toMatchObject({ code: 'oauth_email_unverified' });
    });

    it('tự động làm mới Google JWKS một lần khi gặp kid mới (key rotation)', async () => {
      let jwksCallCount = 0;
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
          jwksCallCount += 1;
          const keys = jwksCallCount === 1 ? [key1.publicJwk] : [key1.publicJwk, key2.publicJwk];
          return new Response(JSON.stringify({ keys }), {
            status: 200,
            headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=3600' },
          });
        })
      );

      // Lần 1 dùng key1 -> lưu cache chỉ có key1
      const token1 = signMockGoogleIdToken(key1.privateKey, key1.kid, {
        iss: 'https://accounts.google.com',
        aud: 'test-client-id.apps.googleusercontent.com',
        sub: 'sub-rot-1',
        email: 'rot1@gmail.com',
        email_verified: true,
        nonce: 'nonce-rot',
      });
      await verifyGoogleIdToken({
        idToken: token1,
        clientId: 'test-client-id.apps.googleusercontent.com',
        expectedNonce: 'nonce-rot',
      });
      expect(jwksCallCount).toBe(1);

      // Lần 2 token ký bằng key2 -> tự refresh JWKS và xác thực thành công
      const token2 = signMockGoogleIdToken(key2.privateKey, key2.kid, {
        iss: 'https://accounts.google.com',
        aud: 'test-client-id.apps.googleusercontent.com',
        sub: 'sub-rot-2',
        email: 'rot2@gmail.com',
        email_verified: true,
        nonce: 'nonce-rot-2',
      });
      const profile2 = await verifyGoogleIdToken({
        idToken: token2,
        clientId: 'test-client-id.apps.googleusercontent.com',
        expectedNonce: 'nonce-rot-2',
      });
      expect(jwksCallCount).toBe(2);
      expect(profile2.sub).toBe('sub-rot-2');
    });
  });

  describe('4. End-to-End API Routes (/api/auth/google -> /api/auth/google/callback)', () => {
    const rsaKey = generateRsaJwkPair('e2e-google-kid');

    function mockGoogleEndpoints(claimsFactory: (nonce: string) => Record<string, unknown>, expectedChallenge: string) {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: string | URL, init?: RequestInit) => {
          const target = String(input);
          if (target === GOOGLE_TOKEN_ENDPOINT) {
            const params = new URLSearchParams(String(init?.body || ''));
            const verifier = params.get('code_verifier') || '';
            expect(createPkceChallenge(verifier)).toBe(expectedChallenge);
            expect(params.get('grant_type')).toBe('authorization_code');
            expect(params.get('client_id')).toBe('test-client-id.apps.googleusercontent.com');
            expect(params.get('client_secret')).toBe('test-client-secret-value');

            const idToken = signMockGoogleIdToken(rsaKey.privateKey, rsaKey.kid, claimsFactory(''));
            return new Response(
              JSON.stringify({ id_token: idToken, access_token: 'mock-access-token' }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          if (target === GOOGLE_JWKS_URI) {
            return new Response(JSON.stringify({ keys: [rsaKey.publicJwk] }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          throw new Error(`Unexpected fetch: ${target}`);
        })
      );
    }

    it('chuyển hướng về trang nguồn kèm authError=google_not_configured khi thiếu biến môi trường', async () => {
      delete process.env.GOOGLE_CLIENT_ID;
      delete process.env.GOOGLE_CLIENT_SECRET;

      const res = await startGoogleOAuth(
        new Request('http://localhost:3000/api/auth/google?mode=register&returnTo=%2Falerts', {
          headers: { 'x-forwarded-for': nextTestIp() },
        })
      );

      expect(res.status).toBe(302);
      const location = new URL(res.headers.get('location')!);
      expect(location.pathname).toBe('/alerts');
      expect(location.searchParams.get('authError')).toBe('google_not_configured');
      expect(location.searchParams.get('authMode')).toBe('register');
    });

    it('xử lý người dùng hủy xác thực (access_denied) và từ chối state không khớp', async () => {
      const startRes = await startGoogleOAuth(
        new Request('http://localhost:3000/api/auth/google?mode=login&returnTo=%2Fportfolio', {
          headers: { 'x-forwarded-for': nextTestIp() },
        })
      );
      expect(startRes.status).toBe(302);
      const oauthCookie = extractSetCookieValue(startRes, GOOGLE_OAUTH_COOKIE_NAME);
      expect(oauthCookie).toBeTruthy();

      // 1. User bấm Hủy tại màn hình Google Consent
      const cancelRes = await handleGoogleCallback(
        new Request('http://localhost:3000/api/auth/google/callback?error=access_denied', {
          headers: {
            cookie: `${GOOGLE_OAUTH_COOKIE_NAME}=${oauthCookie}`,
            'x-forwarded-for': nextTestIp(),
          },
        })
      );
      expect(cancelRes.status).toBe(302);
      const cancelLoc = new URL(cancelRes.headers.get('location')!);
      expect(cancelLoc.pathname).toBe('/portfolio');
      expect(cancelLoc.searchParams.get('authError')).toBe('oauth_cancelled');

      // 2. Sai state (CSRF attempt)
      const csrfRes = await handleGoogleCallback(
        new Request('http://localhost:3000/api/auth/google/callback?code=abc&state=forged_state', {
          headers: {
            cookie: `${GOOGLE_OAUTH_COOKIE_NAME}=${oauthCookie}`,
            'x-forwarded-for': nextTestIp(),
          },
        })
      );
      expect(csrfRes.status).toBe(302);
      const csrfLoc = new URL(csrfRes.headers.get('location')!);
      expect(csrfLoc.searchParams.get('authError')).toBe('oauth_state_invalid');
    });

    it('đăng ký mới người dùng Google, cấp HttpOnly gp_token, hỗ trợ thiết lập mật khẩu lần đầu và đăng nhập lại', async () => {
      const uniqueSuffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
      const email = `google_new_${uniqueSuffix}@gmail.com`;
      const googleSub = `sub_new_${uniqueSuffix}`;

      // Bước 1: Bắt đầu luồng Google OAuth
      const startRes = await startGoogleOAuth(
        new Request('http://localhost:3000/api/auth/google?mode=register&returnTo=%2Falerts', {
          headers: { 'x-forwarded-for': nextTestIp() },
        })
      );
      expect(startRes.status).toBe(302);

      const authRedirect = new URL(startRes.headers.get('location')!);
      const state = authRedirect.searchParams.get('state')!;
      const nonce = authRedirect.searchParams.get('nonce')!;
      const codeChallenge = authRedirect.searchParams.get('code_challenge')!;
      const oauthCookie = extractSetCookieValue(startRes, GOOGLE_OAUTH_COOKIE_NAME)!;

      // Bước 2: Giả lập callback trả về từ Google
      mockGoogleEndpoints(
        () => ({
          iss: 'https://accounts.google.com',
          aud: 'test-client-id.apps.googleusercontent.com',
          sub: googleSub,
          email,
          email_verified: true,
          name: 'Trần Minh Google',
          picture: 'https://lh3.googleusercontent.com/a/minh-avatar',
          nonce,
        }),
        codeChallenge
      );

      const cbRes = await handleGoogleCallback(
        new Request(
          `http://localhost:3000/api/auth/google/callback?code=auth_code_123&state=${encodeURIComponent(state)}`,
          {
            headers: {
              cookie: `${GOOGLE_OAUTH_COOKIE_NAME}=${oauthCookie}`,
              'x-forwarded-for': nextTestIp(),
            },
          }
        )
      );

      expect(cbRes.status).toBe(302);
      const cbLoc = new URL(cbRes.headers.get('location')!);
      expect(cbLoc.pathname).toBe('/alerts');
      expect(cbLoc.searchParams.get('authError')).toBeNull();

      const sessionCookie = extractSetCookieValue(cbRes, AUTH_COOKIE_NAME);
      expect(sessionCookie).toBeTruthy();

      const decodedSession = verifyToken(sessionCookie!);
      expect(decodedSession?.email).toBe(email);

      const dbUser = await prisma.user.findUnique({ where: { email } });
      expect(dbUser).not.toBeNull();
      createdUserIds.push(dbUser!.id);
      expect(dbUser?.googleId).toBe(googleSub);
      expect(dbUser?.passwordHash).toBeNull();
      expect(dbUser?.authProvider).toBe('GOOGLE');
      expect(dbUser?.avatarUrl).toBe('https://lh3.googleusercontent.com/a/minh-avatar');

      // Bước 3: Thử đăng nhập bằng email+password khi chưa tạo mật khẩu -> trả 401 rõ ràng, không crash
      const localLoginBefore = await loginPost(
        new Request('http://localhost:3000/api/auth/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': nextTestIp(),
          },
          body: JSON.stringify({ email, password: 'AnyPassword123' }),
        })
      );
      expect(localLoginBefore.status).toBe(401);
      const beforeBody = await localLoginBefore.json();
      expect(beforeBody.error).toContain('Google');

      // Bước 4: Thiết lập mật khẩu lần đầu trong Profile (không cần currentPassword) -> nâng cấp thành BOTH
      const setPassRes = await patchProfile(
        new Request('http://localhost:3000/api/auth/profile', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${sessionCookie}`,
          },
          body: JSON.stringify({
            name: 'Trần Minh Updated',
            newPassword: 'MyNewLocalPassword2026!',
          }),
        })
      );
      expect(setPassRes.status).toBe(200);
      const setPassJson = await setPassRes.json();
      expect(setPassJson.user.authProvider).toBe('BOTH');
      expect(setPassJson.user.hasPassword).toBe(true);
      expect(setPassJson.user.googleLinked).toBe(true);

      // Bước 5: Đăng nhập bằng email+password giờ đã thành công!
      const localLoginAfter = await loginPost(
        new Request('http://localhost:3000/api/auth/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': nextTestIp(),
          },
          body: JSON.stringify({ email, password: 'MyNewLocalPassword2026!' }),
        })
      );
      expect(localLoginAfter.status).toBe(200);
      const afterJson = await localLoginAfter.json();
      expect(afterJson.success).toBe(true);
      expect(afterJson.user.googleLinked).toBe(true);
    });

    it('tự động liên kết tài khoản Local sẵn có trùng email đã xác minh thành BOTH và bảo toàn dữ liệu', async () => {
      const uniqueSuffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
      const email = `local_existing_${uniqueSuffix}@gmail.com`;
      const googleSub = `sub_link_auto_${uniqueSuffix}`;

      const localUser = await prisma.user.create({
        data: {
          email,
          passwordHash: await hashPassword('ExistingPass123!'),
          name: 'Nhà Đầu Tư Cũ',
          authProvider: 'LOCAL',
          role: 'USER',
        },
      });
      createdUserIds.push(localUser.id);

      const startRes = await startGoogleOAuth(
        new Request('http://localhost:3000/api/auth/google?mode=login&returnTo=%2F', {
          headers: { 'x-forwarded-for': nextTestIp() },
        })
      );
      const authRedirect = new URL(startRes.headers.get('location')!);
      const state = authRedirect.searchParams.get('state')!;
      const nonce = authRedirect.searchParams.get('nonce')!;
      const codeChallenge = authRedirect.searchParams.get('code_challenge')!;
      const oauthCookie = extractSetCookieValue(startRes, GOOGLE_OAUTH_COOKIE_NAME)!;

      mockGoogleEndpoints(
        () => ({
          iss: 'https://accounts.google.com',
          aud: 'test-client-id.apps.googleusercontent.com',
          sub: googleSub,
          email,
          email_verified: true,
          name: 'Google Name Should Not Overwrite Existing',
          picture: 'https://lh3.googleusercontent.com/a/linked-avatar',
          nonce,
        }),
        codeChallenge
      );

      const cbRes = await handleGoogleCallback(
        new Request(
          `http://localhost:3000/api/auth/google/callback?code=code_auto_link&state=${encodeURIComponent(state)}`,
          {
            headers: {
              cookie: `${GOOGLE_OAUTH_COOKIE_NAME}=${oauthCookie}`,
              'x-forwarded-for': nextTestIp(),
            },
          }
        )
      );

      expect(cbRes.status).toBe(302);
      const updated = await prisma.user.findUnique({ where: { id: localUser.id } });
      expect(updated?.googleId).toBe(googleSub);
      expect(updated?.authProvider).toBe('BOTH');
      expect(updated?.name).toBe('Nhà Đầu Tư Cũ'); // Giữ nguyên tên cũ
      expect(updated?.avatarUrl).toBe('https://lh3.googleusercontent.com/a/linked-avatar');
    });

    it('hỗ trợ liên kết tường minh (intent=link) trong Cài đặt tài khoản và chặn trùng Google ID giữa 2 tài khoản', async () => {
      const uniqueSuffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
      const sharedGoogleSub = `sub_explicit_${uniqueSuffix}`;

      const user1 = await prisma.user.create({
        data: {
          email: `link_user1_${uniqueSuffix}@goldpulse.vn`,
          passwordHash: await hashPassword('PassUser1!'),
          name: 'User One',
          authProvider: 'LOCAL',
          role: 'USER',
        },
      });
      const user2 = await prisma.user.create({
        data: {
          email: `link_user2_${uniqueSuffix}@goldpulse.vn`,
          passwordHash: await hashPassword('PassUser2!'),
          name: 'User Two',
          authProvider: 'LOCAL',
          role: 'USER',
        },
      });
      createdUserIds.push(user1.id, user2.id);

      // Chưa đăng nhập mà gọi intent=link -> redirect về oauth_link_requires_login
      const unauthLinkRes = await startGoogleOAuth(
        new Request('http://localhost:3000/api/auth/google?intent=link&returnTo=%2F', {
          headers: { 'x-forwarded-for': nextTestIp() },
        })
      );
      expect(unauthLinkRes.status).toBe(302);
      expect(new URL(unauthLinkRes.headers.get('location')!).searchParams.get('authError')).toBe(
        'oauth_link_requires_login'
      );

      // User 1 liên kết tài khoản Google thành công
      const user1Token = createToken({
        id: user1.id,
        email: user1.email,
        name: user1.name,
        role: 'USER',
      });
      const start1 = await startGoogleOAuth(
        new Request('http://localhost:3000/api/auth/google?intent=link&returnTo=%2Fportfolio', {
          headers: {
            cookie: `${AUTH_COOKIE_NAME}=${user1Token}`,
            'x-forwarded-for': nextTestIp(),
          },
        })
      );
      const authUrl1 = new URL(start1.headers.get('location')!);
      const oauthCookie1 = extractSetCookieValue(start1, GOOGLE_OAUTH_COOKIE_NAME)!;

      mockGoogleEndpoints(
        () => ({
          iss: 'https://accounts.google.com',
          aud: 'test-client-id.apps.googleusercontent.com',
          sub: sharedGoogleSub,
          email: `personal_gmail_${uniqueSuffix}@gmail.com`,
          email_verified: true,
          name: 'Personal Gmail',
          picture: 'https://lh3.googleusercontent.com/a/user1',
          nonce: authUrl1.searchParams.get('nonce')!,
        }),
        authUrl1.searchParams.get('code_challenge')!
      );

      const cb1 = await handleGoogleCallback(
        new Request(
          `http://localhost:3000/api/auth/google/callback?code=link_code_1&state=${encodeURIComponent(
            authUrl1.searchParams.get('state')!
          )}`,
          {
            headers: {
              cookie: `${AUTH_COOKIE_NAME}=${user1Token}; ${GOOGLE_OAUTH_COOKIE_NAME}=${oauthCookie1}`,
              'x-forwarded-for': nextTestIp(),
            },
          }
        )
      );
      expect(cb1.status).toBe(302);
      const cb1Loc = new URL(cb1.headers.get('location')!);
      expect(cb1Loc.pathname).toBe('/portfolio');
      expect(cb1Loc.searchParams.get('authSuccess')).toBe('google_linked');

      const refreshedUser1 = await prisma.user.findUnique({ where: { id: user1.id } });
      expect(refreshedUser1?.googleId).toBe(sharedGoogleSub);
      expect(refreshedUser1?.authProvider).toBe('BOTH');

      // User 2 cố liên kết cùng Google Sub -> bị chặn bằng google_already_linked + authIntent=link
      const user2Token = createToken({
        id: user2.id,
        email: user2.email,
        name: user2.name,
        role: 'USER',
      });
      const start2 = await startGoogleOAuth(
        new Request('http://localhost:3000/api/auth/google?intent=link&returnTo=%2F', {
          headers: {
            cookie: `${AUTH_COOKIE_NAME}=${user2Token}`,
            'x-forwarded-for': nextTestIp(),
          },
        })
      );
      const authUrl2 = new URL(start2.headers.get('location')!);
      const oauthCookie2 = extractSetCookieValue(start2, GOOGLE_OAUTH_COOKIE_NAME)!;

      mockGoogleEndpoints(
        () => ({
          iss: 'https://accounts.google.com',
          aud: 'test-client-id.apps.googleusercontent.com',
          sub: sharedGoogleSub,
          email: `personal_gmail_${uniqueSuffix}@gmail.com`,
          email_verified: true,
          name: 'Personal Gmail',
          nonce: authUrl2.searchParams.get('nonce')!,
        }),
        authUrl2.searchParams.get('code_challenge')!
      );

      const cb2 = await handleGoogleCallback(
        new Request(
          `http://localhost:3000/api/auth/google/callback?code=link_code_2&state=${encodeURIComponent(
            authUrl2.searchParams.get('state')!
          )}`,
          {
            headers: {
              cookie: `${AUTH_COOKIE_NAME}=${user2Token}; ${GOOGLE_OAUTH_COOKIE_NAME}=${oauthCookie2}`,
              'x-forwarded-for': nextTestIp(),
            },
          }
        )
      );
      expect(cb2.status).toBe(302);
      const cb2Loc = new URL(cb2.headers.get('location')!);
      expect(cb2Loc.searchParams.get('authError')).toBe('google_already_linked');
      expect(cb2Loc.searchParams.get('authIntent')).toBe('link');
    });
  });

  describe('5. Frontend Auth UI Integration Checks', () => {
    const componentsDir = path.resolve(__dirname, '../components');

    it('AuthModal tích hợp nút Đăng nhập / Đăng ký bằng Google gọi /api/auth/google và ẩn nút khi Google OAuth tắt', () => {
      const content = fs.readFileSync(path.join(componentsDir, 'auth-modal.tsx'), 'utf8');
      expect(content).toContain('/api/auth/providers');
      expect(content).toContain('/api/auth/google');
      expect(content).toContain('GoogleBrandIcon');
      expect(content).toContain('google-oauth-button');
      expect(content).toContain('googleEnabled === true');
    });

    it('AccountSettingsModal hiển thị trạng thái liên kết Google khi được bật và hỗ trợ intent=link / thiết lập mật khẩu lần đầu', () => {
      const content = fs.readFileSync(path.join(componentsDir, 'account-settings-modal.tsx'), 'utf8');
      expect(content).toContain('/api/auth/google?intent=link');
      expect(content).toContain('isPasswordlessGoogleUser');
      expect(content).toContain('GoogleBrandIcon');
      expect(content).toContain('googleEnabled === true || isGoogleLinked');
    });
  });
});
