import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { AuthProviderType, UserSession } from '@goldpulse/types';
import { prisma } from '@goldpulse/database';

const DEV_FALLBACK_JWT_SECRET = 'goldpulse_dev_only_jwt_secret_not_for_production';
const TOKEN_EXPIRY = '7d';
export const AUTH_COOKIE_NAME = 'gp_token';

interface DbUserSessionFields {
  id: string;
  email: string;
  name: string | null;
  role: string;
  avatarUrl?: string | null;
  googleId?: string | null;
  passwordHash?: string | null;
  authProvider?: string | null;
  telegramChatId?: string | null;
  telegramEnabled?: boolean;
  dailyDigestEnabled?: boolean;
}

/**
 * Chuẩn hóa bản ghi User từ Prisma sang UserSession DTO an toàn (không bao giờ lộ passwordHash hay googleId)
 */
export function toUserSession(user: DbUserSessionFields): UserSession {
  const hasPassword = Boolean(user.passwordHash);
  const googleLinked = Boolean(user.googleId);
  let authProvider: AuthProviderType = 'LOCAL';

  if (user.authProvider === 'BOTH' || (hasPassword && googleLinked)) {
    authProvider = 'BOTH';
  } else if (user.authProvider === 'GOOGLE' || (googleLinked && !hasPassword)) {
    authProvider = 'GOOGLE';
  }

  return {
    id: user.id,
    email: user.email,
    name: user.name ?? null,
    role: (user.role as 'USER' | 'ADMIN') || 'USER',
    avatarUrl: user.avatarUrl ?? null,
    authProvider,
    hasPassword,
    googleLinked,
    telegramChatId: user.telegramChatId ?? null,
    telegramEnabled: Boolean(user.telegramEnabled),
    dailyDigestEnabled: Boolean(user.dailyDigestEnabled),
  };
}

/**
 * Lấy JWT_SECRET từ biến môi trường.
 * Trong môi trường production bắt buộc phải cấu hình JWT_SECRET để tránh lộ secret mặc định.
 */
export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (secret) {
    return secret;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('CRITICAL SECURITY ERROR: Thiếu biến môi trường JWT_SECRET trong môi trường production');
  }
  return DEV_FALLBACK_JWT_SECRET;
}

/**
 * Xác định cờ Secure cho cookie phiên đăng nhập.
 * Mặc định bật ở môi trường production; cho phép tắt tường minh qua COOKIE_SECURE=false
 * khi chạy EC2 qua HTTP thuần (trước khi gắn chứng chỉ TLS/HTTPS).
 */
export function resolveAuthCookieSecure(): boolean {
  const override = process.env.COOKIE_SECURE?.trim().toLowerCase();
  if (override === 'true' || override === '1') {
    return true;
  }
  if (override === 'false' || override === '0') {
    return false;
  }
  return process.env.NODE_ENV === 'production';
}

/**
 * Cấu hình cookie phiên đăng nhập chuẩn bảo mật (httpOnly, sameSite, secure ở production)
 */
export function getAuthCookieOptions(maxAge: number = 7 * 24 * 60 * 60) {
  return {
    httpOnly: true,
    secure: resolveAuthCookieSecure(),
    path: '/',
    sameSite: 'lax' as const,
    maxAge,
  };
}

/**
 * Băm mật khẩu người dùng bằng bcrypt với độ phức tạp salt = 10
 */
export async function hashPassword(password: string): Promise<string> {
  return await bcrypt.hash(password, 10);
}

/**
 * So khớp mật khẩu đầu vào với mật khẩu đã băm trong database
 */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return await bcrypt.compare(password, hash);
}

/**
 * Tạo JWT token chứa thông tin phiên đăng nhập UserSession
 */
export function createToken(payload: UserSession): string {
  return jwt.sign(
    {
      id: payload.id,
      email: payload.email,
      name: payload.name,
      role: payload.role,
    },
    getJwtSecret(),
    { expiresIn: TOKEN_EXPIRY }
  );
}

/**
 * Giải mã và xác thực tính hợp lệ của JWT token
 */
export function verifyToken(token: string): UserSession | null {
  const secret = getJwtSecret();
  try {
    const decoded = jwt.verify(token, secret) as UserSession;
    if (!decoded || !decoded.id || !decoded.email) {
      return null;
    }
    return {
      id: decoded.id,
      email: decoded.email,
      name: decoded.name || null,
      role: decoded.role || 'USER',
    };
  } catch {
    return null;
  }
}

/**
 * Trích xuất token từ Authorization Header (Bearer token) hoặc Cookie
 */
export function extractTokenFromRequest(request: Request): string | null {
  // 1. Kiểm tra header Authorization
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7).trim();
  }

  // 2. Kiểm tra Cookie header
  const cookieHeader = request.headers.get('cookie');
  if (cookieHeader) {
    const cookies = cookieHeader.split(';').map(c => c.trim());
    for (const cookie of cookies) {
      if (cookie.startsWith(`${AUTH_COOKIE_NAME}=`)) {
        return decodeURIComponent(cookie.substring(AUTH_COOKIE_NAME.length + 1));
      }
    }
  }

  return null;
}

/**
 * Trích xuất và kiểm tra thông tin UserSession từ request
 */
export async function getUserFromRequest(request: Request): Promise<UserSession | null> {
  const token = extractTokenFromRequest(request);
  if (!token) return null;

  const session = verifyToken(token);
  if (!session) return null;

  // Xác thực lại với database để đảm bảo user vẫn tồn tại
  const user = await prisma.user.findUnique({
    where: { id: session.id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      avatarUrl: true,
      googleId: true,
      passwordHash: true,
      authProvider: true,
      telegramChatId: true,
      telegramEnabled: true,
      dailyDigestEnabled: true,
    },
  });

  if (!user) return null;

  return toUserSession(user);
}

