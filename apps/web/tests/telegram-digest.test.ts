import fs from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { prisma } from '@goldpulse/database';
import { createToken, hashPassword } from '../lib/auth';
import {
  escapeTelegramHtml,
  formatPriceAlertTelegramMessage,
  getTelegramBotUsername,
  isValidTelegramChatId,
  sendTelegramMessage,
} from '../lib/telegram-service';
import { checkAndTriggerPriceAlerts } from '../lib/alert-engine';
import { PATCH as patchProfile } from '../app/api/auth/profile/route';
import { POST as createAlertPost } from '../app/api/alerts/route';
import {
  GET as getTelegramStatus,
  POST as postTelegramTest,
} from '../app/api/notifications/telegram/test/route';
import {
  GET as getTelegramConnect,
  POST as postTelegramConnect,
} from '../app/api/notifications/telegram/connect/route';
import { POST as postTelegramWebhook } from '../app/api/notifications/telegram/webhook/route';
import {
  GET as getWebhookSetup,
  POST as postWebhookSetup,
} from '../app/api/notifications/telegram/webhook/setup/route';
import {
  buildTelegramDeepLinkUrl,
  createTelegramLinkToken,
  getTelegramWebhookSecret,
  handleTelegramUpdate,
  verifyTelegramLinkToken,
} from '../lib/telegram-bot';
import { GET as triggerDailyDigest } from '../app/api/cron/daily-digest/route';

describe('Telegram Bot Alerts, Multi-Channel Dispatch & Daily Market Digest Tests', () => {
  const originalEnv = { ...process.env };
  const createdUserIds: string[] = [];

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_BOT_USERNAME;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };

    while (createdUserIds.length > 0) {
      const id = createdUserIds.pop()!;
      await prisma.user.deleteMany({ where: { id } });
    }
  });

  it('1. Kiểm tra định dạng Telegram Chat ID, escape HTML và gửi tin nhắn chế độ Simulator / Live Bot API', async () => {
    expect(isValidTelegramChatId('123456789')).toBe(true);
    expect(isValidTelegramChatId('-1001234567890')).toBe(true);
    expect(isValidTelegramChatId('123')).toBe(false);
    expect(isValidTelegramChatId('@username')).toBe(false);
    expect(isValidTelegramChatId('<script>alert(1)</script>')).toBe(false);

    expect(escapeTelegramHtml('SJC <1L> & "Nhẫn"')).toBe('SJC &lt;1L&gt; &amp; "Nhẫn"');

    const alertText = formatPriceAlertTelegramMessage({
      chatId: '987654321',
      symbol: 'COFFEE_DAK_LAK',
      symbolName: 'Cà phê Đắk Lắk <Robusta>',
      assetType: 'COFFEE',
      unit: 'VND_PER_KG',
      condition: 'ABOVE',
      targetPrice: 125000,
      currentPrice: 126500,
    });
    expect(alertText).toContain('GOLDPULSE — CẢNH BÁO GIÁ');
    expect(alertText).toContain('Cà phê Đắk Lắk &lt;Robusta&gt;');
    expect(alertText).toContain('126.500');

    // Chế độ Simulator khi chưa đặt TELEGRAM_BOT_TOKEN
    const simRes = await sendTelegramMessage({ chatId: '987654321', text: 'Test simulator' });
    expect(simRes.success).toBe(true);
    expect(simRes.simulated).toBe(true);

    // Chế độ Live Bot API khi có TELEGRAM_BOT_TOKEN
    process.env.TELEGRAM_BOT_TOKEN = '123456:MOCK_TELEGRAM_TOKEN';
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true, result: { message_id: 7788 } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const liveRes = await sendTelegramMessage({ chatId: '987654321', text: 'Hello live' });
    expect(liveRes.success).toBe(true);
    expect(liveRes.simulated).toBe(false);
    expect(liveRes.messageId).toBe('7788');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toContain(
      'https://api.telegram.org/bot123456:MOCK_TELEGRAM_TOKEN/sendMessage'
    );

    // Chuẩn hóa và kiểm tra hợp lệ TELEGRAM_BOT_USERNAME
    process.env.TELEGRAM_BOT_USERNAME = '@GoldTGKbot';
    expect(getTelegramBotUsername()).toBe('GoldTGKbot');
    process.env.TELEGRAM_BOT_USERNAME = 'bad username!!';
    expect(getTelegramBotUsername()).toBeNull();

    // Thông báo hướng dẫn rõ ràng nếu người dùng chưa bấm /start với bot
    process.env.TELEGRAM_BOT_USERNAME = 'GoldTGKbot';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            ok: false,
            description: "Forbidden: bot can't initiate conversation with a user",
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );
    const blockedRes = await sendTelegramMessage({ chatId: '987654321', text: 'Need start' });
    expect(blockedRes.success).toBe(false);
    expect(blockedRes.error).toContain('@GoldTGKbot');
    expect(blockedRes.error).toContain('/start');
  });

  it('2. Cập nhật Telegram Chat ID + Daily Digest qua PATCH /api/auth/profile và kiểm tra POST /api/notifications/telegram/test', async () => {
    const user = await prisma.user.create({
      data: {
        email: `tg_profile_${Date.now()}@goldpulse.vn`,
        passwordHash: await hashPassword('SecurePass123!'),
        name: 'Telegram Investor',
      },
    });
    createdUserIds.push(user.id);

    const token = createToken({
      id: user.id,
      email: user.email,
      name: user.name,
      role: 'USER',
    });

    // Bật Telegram khi chưa có Chat ID -> 400
    const missingChatRes = await patchProfile(
      new Request('http://localhost:3000/api/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ telegramEnabled: true }),
      })
    );
    expect(missingChatRes.status).toBe(400);

    // Lưu Chat ID hợp lệ + bật Telegram + bật Daily Digest -> 200
    const saveRes = await patchProfile(
      new Request('http://localhost:3000/api/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          telegramChatId: '556677889',
          telegramEnabled: true,
          dailyDigestEnabled: true,
        }),
      })
    );
    expect(saveRes.status).toBe(200);
    const savedJson = await saveRes.json();
    expect(savedJson.user.telegramChatId).toBe('556677889');
    expect(savedJson.user.telegramEnabled).toBe(true);
    expect(savedJson.user.dailyDigestEnabled).toBe(true);

    // GET trạng thái Telegram Bot (Simulator vs Live + botUsername)
    const statusRes = await getTelegramStatus();
    expect(statusRes.status).toBe(200);
    expect(await statusRes.json()).toEqual({
      success: true,
      botConfigured: false,
      botUsername: null,
    });

    process.env.TELEGRAM_BOT_TOKEN = '999:MOCK_TOKEN';
    process.env.TELEGRAM_BOT_USERNAME = 'GoldTGKbot';
    const liveStatusRes = await getTelegramStatus();
    expect(liveStatusRes.status).toBe(200);
    expect(await liveStatusRes.json()).toEqual({
      success: true,
      botConfigured: true,
      botUsername: 'GoldTGKbot',
    });
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_BOT_USERNAME;

    // POST test kết nối Telegram (401 nếu chưa đăng nhập, 200 khi đã đăng nhập)
    const unauthTest = await postTelegramTest(
      new Request('http://localhost:3000/api/notifications/telegram/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chatId: '556677889' }),
      })
    );
    expect(unauthTest.status).toBe(401);

    const okTest = await postTelegramTest(
      new Request('http://localhost:3000/api/notifications/telegram/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ chatId: '556677889' }),
      })
    );
    expect(okTest.status).toBe(200);
    const testJson = await okTest.json();
    expect(testJson.success).toBe(true);
    expect(testJson.simulated).toBe(true);
  });

  it('3. Tạo cảnh báo kênh BOTH (Email + Telegram) và kích hoạt gửi đồng thời qua checkAndTriggerPriceAlerts', async () => {
    const user = await prisma.user.create({
      data: {
        email: `tg_alert_${Date.now()}@goldpulse.vn`,
        passwordHash: await hashPassword('SecurePass123!'),
        name: 'Multi Channel User',
        telegramChatId: '8899001122',
        telegramEnabled: true,
      },
    });
    createdUserIds.push(user.id);

    const token = createToken({
      id: user.id,
      email: user.email,
      name: user.name,
      role: 'USER',
    });

    const createRes = await createAlertPost(
      new Request('http://localhost:3000/api/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          symbol: 'TEST_TG_GOLD',
          condition: 'ABOVE',
          targetPrice: 90.0,
          channel: 'BOTH',
        }),
      })
    );
    expect(createRes.status).toBe(200);
    const created = await createRes.json();
    expect(created.data.channel).toBe('BOTH');

    // Mock Telegram Bot API sống + Email transporter
    process.env.TELEGRAM_BOT_TOKEN = '999:TG_LIVE_TEST';
    const tgFetch = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true, result: { message_id: 42 } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', tgFetch);

    let emailSentCount = 0;
    const result = await checkAndTriggerPriceAlerts(
      [
        {
          symbol: 'TEST_TG_GOLD',
          name: 'Vàng SJC Test Telegram',
          source: 'SJC',
          buyPrice: 90.5,
          sellPrice: 91.2,
          deltaBuy: 0.5,
          deltaSell: 0.5,
          spread: 0.7,
          updatedAt: new Date().toISOString(),
        },
      ],
      {
        assetType: 'GOLD',
        transporter: {
          async sendMail() {
            emailSentCount += 1;
            return { messageId: 'email-ok-1' };
          },
        },
      }
    );

    expect(result.triggeredAlertIds).toContain(created.data.id);
    expect(emailSentCount).toBe(1);
    expect(tgFetch).toHaveBeenCalledTimes(1);

    const logs = await prisma.alertLog.findMany({ where: { alertId: created.data.id } });
    expect(logs.length).toBe(1);
    expect(logs[0].status).toBe('SUCCESS');
    expect(logs[0].message).toContain('Email + Telegram');
  });

  it('4. Endpoint /api/cron/daily-digest bảo vệ 401 và gửi Bản tin thị trường tới các tài khoản đăng ký', async () => {
    const user = await prisma.user.create({
      data: {
        email: `digest_sub_${Date.now()}@goldpulse.vn`,
        passwordHash: await hashPassword('SecurePass123!'),
        name: 'Digest Subscriber',
        telegramChatId: '4455667788',
        telegramEnabled: true,
        dailyDigestEnabled: true,
      },
    });
    createdUserIds.push(user.id);

    process.env.CRON_SECRET = 'cron_digest_secret_2026';

    // Không có Bearer secret hoặc Admin -> 401
    const unauthRes = await triggerDailyDigest(
      new Request('http://localhost:3000/api/cron/daily-digest?session=MORNING')
    );
    expect(unauthRes.status).toBe(401);

    // Có Bearer CRON_SECRET hợp lệ -> 200 và tạo In-App Notification SYSTEM
    const okRes = await triggerDailyDigest(
      new Request('http://localhost:3000/api/cron/daily-digest?session=MORNING', {
        headers: {
          Authorization: 'Bearer cron_digest_secret_2026',
        },
      })
    );
    expect(okRes.status).toBe(200);
    const json = await okRes.json();
    expect(json.success).toBe(true);
    expect(json.result.sessionLabel).toBe('MORNING');
    expect(json.result.totalSubscribers).toBeGreaterThanOrEqual(1);
    expect(json.result.emailsSent).toBeGreaterThanOrEqual(1);
    expect(json.result.telegramsSent).toBeGreaterThanOrEqual(1);

    const notifs = await prisma.notification.findMany({
      where: { userId: user.id, type: 'SYSTEM' },
    });
    expect(notifs.length).toBeGreaterThanOrEqual(1);
    expect(notifs[0].title).toContain('08:30');
  });

  it('5. AccountSettingsModal đã ẩn gọn phần Kênh thông báo nhanh (Telegram & Bản tin)', () => {
    const modalPath = path.resolve(__dirname, '../components/account-settings-modal.tsx');
    const content = fs.readFileSync(modalPath, 'utf8');
    expect(content).not.toContain('notifySectionTitle');
    expect(content).not.toContain('/api/notifications/telegram/connect');
    expect(content).not.toContain('dailyDigestLabel');
  });

  it('6. Telegram Deep-Link token (<= 64 ký tự) tạo và xác thực chuẩn xác, từ chối token giả mạo/hết hạn', () => {
    const sampleUuid = 'a1b2c3d4-e5f6-4789-abcd-0123456789ef';
    const token = createTelegramLinkToken(sampleUuid, 900);
    expect(token.length).toBeLessThanOrEqual(64);
    expect(/^[A-Za-z0-9_-]+$/.test(token)).toBe(true);

    const verified = verifyTelegramLinkToken(token);
    expect(verified).toEqual({ valid: true, userId: sampleUuid });

    // Token giả mạo chữ ký -> invalid
    const tampered = `${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`;
    expect(verifyTelegramLinkToken(tampered)).toEqual({ valid: false });

    // Token hết hạn -> invalid
    const expired = createTelegramLinkToken(sampleUuid, -10);
    expect(verifyTelegramLinkToken(expired)).toEqual({ valid: false });

    process.env.TELEGRAM_BOT_USERNAME = 'GoldTGKbot';
    const deepLink = buildTelegramDeepLinkUrl(token);
    expect(deepLink).toBe(`https://t.me/GoldTGKbot?start=${token}`);
  });

  it('7. Webhook Telegram (/start, /start <linkToken>, /chatid, /price, /help) phản hồi và tự liên kết tài khoản', async () => {
    const user = await prisma.user.create({
      data: {
        email: `tg_webhook_${Date.now()}@goldpulse.vn`,
        passwordHash: await hashPassword('SecurePass123!'),
        name: 'Telegram Bot User',
      },
    });
    createdUserIds.push(user.id);

    process.env.TELEGRAM_BOT_TOKEN = '999:TG_WEBHOOK_TEST';
    process.env.TELEGRAM_BOT_USERNAME = 'GoldTGKbot';

    const sentPayloads: Array<{ chat_id: string; text: string }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/sendMessage')) {
          const parsed = JSON.parse(String(init?.body || '{}')) as { chat_id: string; text: string };
          sentPayloads.push(parsed);
          return new Response(JSON.stringify({ ok: true, result: { message_id: sentPayloads.length } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        throw new Error(`Unexpected fetch: ${url}`);
      })
    );

    // 1. Sai secret token -> 401
    const badWebhook = await postTelegramWebhook(
      new Request('http://localhost:3000/api/notifications/telegram/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Telegram-Bot-Api-Secret-Token': 'wrong-secret',
        },
        body: JSON.stringify({ update_id: 1, message: { message_id: 1, chat: { id: 123456 }, text: '/start' } }),
      })
    );
    expect(badWebhook.status).toBe(401);

    // 2. /start thường -> trả về welcome + Chat ID
    const secret = getTelegramWebhookSecret();
    const plainStart = await postTelegramWebhook(
      new Request('http://localhost:3000/api/notifications/telegram/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Telegram-Bot-Api-Secret-Token': secret,
        },
        body: JSON.stringify({
          update_id: 2,
          message: {
            message_id: 10,
            chat: { id: 77889900, type: 'private' },
            from: { id: 77889900, first_name: 'Minh' },
            text: '/start',
          },
        }),
      })
    );
    expect(plainStart.status).toBe(200);
    expect(sentPayloads[0].chat_id).toBe('77889900');
    expect(sentPayloads[0].text).toContain('77889900');

    // 3. /start <linkToken> -> tự động gắn telegramChatId + telegramEnabled = true vào DB
    const linkToken = createTelegramLinkToken(user.id);
    const linkedStart = await handleTelegramUpdate({
      update_id: 3,
      message: {
        message_id: 11,
        chat: { id: 77889900, type: 'private' },
        from: { id: 77889900, first_name: 'Minh' },
        text: `/start ${linkToken}`,
      },
    });
    expect(linkedStart.handled).toBe(true);
    expect(linkedStart.linkedUserId).toBe(user.id);

    const refreshed = await prisma.user.findUnique({ where: { id: user.id } });
    expect(refreshed?.telegramChatId).toBe('77889900');
    expect(refreshed?.telegramEnabled).toBe(true);

    // 4. /chatid và /price và /help đều phản hồi thành công
    await handleTelegramUpdate({
      update_id: 4,
      message: { message_id: 12, chat: { id: 77889900, type: 'private' }, text: '/chatid' },
    });
    await handleTelegramUpdate({
      update_id: 5,
      message: { message_id: 13, chat: { id: 77889900, type: 'private' }, text: '/price' },
    });
    await handleTelegramUpdate({
      update_id: 6,
      message: { message_id: 14, chat: { id: 77889900, type: 'private' }, text: '/help' },
    });

    expect(sentPayloads.length).toBe(5);
    expect(sentPayloads[2].text).toContain(user.email);
    expect(sentPayloads[3].text).toContain('BẢNG GIÁ NHANH GOLDPULSE');
    expect(sentPayloads[4].text).toContain('TRỢ GIÚP GOLDPULSE BOT');
  });

  it('8. GET/POST /api/notifications/telegram/connect đồng bộ /start trên localhost qua getUpdates & /webhook/setup bảo vệ quyền ADMIN/CRON', async () => {
    const user = await prisma.user.create({
      data: {
        email: `tg_connect_${Date.now()}@goldpulse.vn`,
        passwordHash: await hashPassword('SecurePass123!'),
        name: 'Local Sync User',
      },
    });
    createdUserIds.push(user.id);

    const token = createToken({
      id: user.id,
      email: user.email,
      name: user.name,
      role: 'USER',
    });

    process.env.TELEGRAM_BOT_TOKEN = '999:TG_CONNECT_TEST';
    process.env.TELEGRAM_BOT_USERNAME = 'GoldTGKbot';
    process.env.CRON_SECRET = 'cron_tg_setup_secret';

    // 1. GET /api/notifications/telegram/connect trả deepLinkUrl hợp lệ
    const getRes = await getTelegramConnect(
      new Request('http://localhost:3000/api/notifications/telegram/connect', {
        headers: { Authorization: `Bearer ${token}` },
      })
    );
    expect(getRes.status).toBe(200);
    const getJson = await getRes.json();
    expect(getJson.deepLinkUrl).toContain('https://t.me/GoldTGKbot?start=');
    const linkPayload = new URL(getJson.deepLinkUrl).searchParams.get('start')!;

    // 2. Mock getWebhookInfo (trống) + getUpdates chứa lệnh /start <linkPayload> + sendMessage + offset ack
    const confirmedOffsets: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        if (url.includes('/getWebhookInfo')) {
          return new Response(
            JSON.stringify({ ok: true, result: { url: '', pending_update_count: 1 } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url.includes('/getUpdates') && url.includes('offset=')) {
          confirmedOffsets.push(url);
          return new Response(JSON.stringify({ ok: true, result: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url.includes('/getUpdates')) {
          return new Response(
            JSON.stringify({
              ok: true,
              result: [
                {
                  update_id: 901,
                  message: {
                    message_id: 55,
                    chat: { id: 66554433, type: 'private' },
                    from: { id: 66554433, first_name: 'An' },
                    text: `/start ${linkPayload}`,
                  },
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url.endsWith('/sendMessage')) {
          return new Response(JSON.stringify({ ok: true, result: { message_id: 101 } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        throw new Error(`Unexpected fetch: ${url}`);
      })
    );

    const syncRes = await postTelegramConnect(
      new Request('http://localhost:3000/api/notifications/telegram/connect', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      })
    );
    expect(syncRes.status).toBe(200);
    const syncJson = await syncRes.json();
    expect(syncJson.connected).toBe(true);
    expect(syncJson.processedUpdates).toBe(1);
    expect(syncJson.user.telegramChatId).toBe('66554433');
    expect(syncJson.user.telegramEnabled).toBe(true);
    expect(confirmedOffsets.some((u) => u.includes('offset=902'))).toBe(true);

    // 3. /api/notifications/telegram/webhook/setup chặn user thường (403) và từ chối HTTP không phải HTTPS
    const nonAdminSetup = await getWebhookSetup(
      new Request('http://localhost:3000/api/notifications/telegram/webhook/setup', {
        headers: { Authorization: `Bearer ${token}` },
      })
    );
    expect(nonAdminSetup.status).toBe(403);

    const httpUrlRejected = await postWebhookSetup(
      new Request('http://localhost:3000/api/notifications/telegram/webhook/setup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer cron_tg_setup_secret',
        },
        body: JSON.stringify({ url: 'http://localhost:3000/api/notifications/telegram/webhook' }),
      })
    );
    expect(httpUrlRejected.status).toBe(400);
  });
});
