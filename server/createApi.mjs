/**
 * TeachHub Speaking AI — API
 * Voice minting, student accounts, minutes ledger, admin, Stripe scaffolding.
 * Never expose XAI_API_KEY or Stripe secrets to the browser.
 */
import { randomUUID } from 'node:crypto';
import express from 'express';
import { ensureDb, sql } from './lib/db.mjs';
import {
  adminConfigured,
  clearSessionCookie,
  loginStudent,
  logoutStudent,
  openVoiceAllowed,
  readSessionToken,
  registerStudent,
  requireAdmin,
  requireStudent,
  setSessionCookie,
  verifyEmail,
} from './lib/auth.mjs';
import { PACKAGE_CATALOG, packageById } from './lib/packages.mjs';
import { applyBalanceDelta, grantLessonBonus } from './lib/minutes.mjs';
import { createCheckoutSession, handleStripeWebhook, paymentsLive } from './lib/payments.mjs';
import {
  endVoiceSession,
  isVoiceSessionId,
  startMeteredVoiceSession,
  sweepTimedOutVoiceSessions,
  tickVoiceSession,
} from './lib/voiceGate.mjs';
import { rateLimit } from './lib/rateLimit.mjs';

let dbReady;
let sweepStarted = false;

function startVoiceSweep() {
  if (sweepStarted) return;
  sweepStarted = true;
  const timer = setInterval(() => {
    sweepTimedOutVoiceSessions().catch((err) => {
      console.error('[voice sweep]', err instanceof Error ? err.message : 'sweep failed');
    });
  }, 15_000);
  timer.unref?.();
}

async function withDb(req, res, next) {
  try {
    dbReady ??= ensureDb();
    await dbReady;
    next();
  } catch (err) {
    console.error('[db]', err instanceof Error ? err.message : 'database error');
    res.status(500).json({ error: 'database_unavailable', message: 'Database is unavailable.' });
  }
}

function sendAdminFailure(res, admin) {
  if (admin.error === 'admin_not_configured') {
    res.status(503).json({ error: 'admin_not_configured' });
    return;
  }
  if (admin.error === 'rate_limited') {
    res.status(429).json({ error: 'rate_limited', message: 'Too many admin attempts. Try again later.' });
    return;
  }
  res.status(401).json({ error: 'unauthorized' });
}

export function createApiApp() {
  const app = express();
  startVoiceSweep();

  // Stripe webhooks need raw body — mount before json parser.
  app.post('/api/payments/stripe/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
    try {
      await ensureDb();
      const result = await handleStripeWebhook(req.body, req.headers['stripe-signature']);
      res.json({ received: true, ...result });
    } catch (err) {
      console.error('[stripe webhook]', err instanceof Error ? err.message : 'webhook failed');
      res.status(400).json({ error: 'webhook_failed', message: 'Webhook could not be processed.' });
    }
  });

  app.use(express.json({ limit: '64kb' }));
  app.use(withDb);

  const authLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, prefix: 'auth' });

  app.get('/api/health', async (_req, res) => {
    const settings = await sql(`select key, value from admin_settings where key in ('payments_live', 'global_xai_spend_cap_usd')`);
    const map = Object.fromEntries(settings.map((r) => [r.key, r.value]));
    res.json({
      ok: true,
      voiceConfigured: Boolean(process.env.XAI_API_KEY),
      paymentsLive: paymentsLive(),
      paymentsConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
      adminConfigured: adminConfigured(),
      openVoice: openVoiceAllowed(),
      xaiSpendCapUsd: Number(map.global_xai_spend_cap_usd || 5),
      service: 'teachhub-speaking-ai',
    });
  });

  app.get('/api/packages', (_req, res) => {
    res.json({
      packages: PACKAGE_CATALOG,
      sharedBalance: true,
      note: 'Free Talk and IELTS Speaking share the same minute balance. No unlimited plans.',
    });
  });

  // ——— Auth ———
  app.post('/api/auth/register', authLimit, async (req, res) => {
    try {
      const result = await registerStudent(req.body || {});
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/auth/verify-email', authLimit, async (req, res) => {
    try {
      const result = await verifyEmail(String(req.body?.token || ''));
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/auth/login', authLimit, async (req, res) => {
    try {
      const { token, studentId } = await loginStudent(req.body || {});
      setSessionCookie(res, token);
      res.json({ ok: true, studentId });
    } catch (err) {
      res.status(401).json({ error: err.message });
    }
  });

  app.post('/api/auth/logout', async (req, res) => {
    await logoutStudent(readSessionToken(req));
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/me', async (req, res) => {
    const student = await requireStudent(req);
    if (!student) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    const settings = await sql(
      `select key, value from admin_settings where key in ('lesson_booking_url', 'privacy_policy_url')`,
    );
    const map = Object.fromEntries(settings.map((r) => [r.key, r.value]));
    res.json({
      id: student.id,
      email: student.email,
      emailVerified: student.email_verified,
      displayName: student.display_name,
      balanceSeconds: student.balance_seconds,
      balanceMinutes: Math.floor(student.balance_seconds / 60),
      freeTrialClaimed: student.free_trial_claimed,
      lessonBonusClaimed: student.lesson_bonus_claimed,
      privacyConsent: student.privacy_consent,
      lessonBookingUrl: map.lesson_booking_url || 'https://yourteachhub.com',
      privacyPolicyUrl: map.privacy_policy_url || '',
    });
  });

  app.get('/api/me/purchases', async (req, res) => {
    const student = await requireStudent(req);
    if (!student) return res.status(401).json({ error: 'unauthorized' });
    const rows = await sql(
      `select id, package_id, amount_eur_cents, minutes_credited, status, created_at, paid_at
       from purchases where student_id = $1 order by created_at desc limit 50`,
      [student.id],
    );
    res.json({ purchases: rows });
  });

  app.get('/api/me/summaries', async (req, res) => {
    const student = await requireStudent(req);
    if (!student) return res.status(401).json({ error: 'unauthorized' });
    if (!student.privacy_consent) return res.json({ summaries: [] });
    const rows = await sql(
      `select id, mode, summary, created_at from conversation_summaries
       where student_id = $1 and consented = true order by created_at desc limit 30`,
      [student.id],
    );
    res.json({ summaries: rows });
  });

  // ——— Payments (inactive until approved) ———
  app.post('/api/payments/checkout', async (req, res) => {
    const student = await requireStudent(req);
    if (!student) return res.status(401).json({ error: 'unauthorized' });
    try {
      const result = await createCheckoutSession({
        studentId: student.id,
        packageId: req.body?.packageId,
        successUrl: req.body?.successUrl || 'http://127.0.0.1:5173/?billing=success',
        cancelUrl: req.body?.cancelUrl || 'http://127.0.0.1:5173/?billing=cancel',
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // ——— Voice (metered) ———
  app.post('/api/voice/session', async (req, res) => {
    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error: 'missing_api_key',
        message:
          'Live voice is not configured on this server yet. Set XAI_API_KEY in the server environment, then restart.',
      });
      return;
    }

    const student = await requireStudent(req);
    const openVoice = openVoiceAllowed();
    if (!student && !openVoice) {
      res.status(401).json({
        error: 'login_required',
        message: 'Sign in with a verified account that has remaining voice minutes.',
      });
      return;
    }
    if (student && !student.email_verified) {
      res.status(403).json({
        error: 'email_not_verified',
        message: 'Verify your email before starting a voice session.',
      });
      return;
    }

    const mode = req.body?.mode === 'ielts' ? 'ielts' : 'free-talk';
    const voice = typeof req.body?.voice === 'string' ? req.body.voice : mode === 'ielts' ? 'leo' : 'eve';

    let meter = null;
    if (student) {
      meter = await startMeteredVoiceSession(student.id, mode);
      if (meter.error === 'no_minutes') {
        res.status(402).json({
          error: 'no_minutes',
          message: 'Not enough voice minutes to start. At least 15 seconds are required.',
          balanceSeconds: meter.balanceSeconds ?? 0,
        });
        return;
      }
      if (meter.error) {
        res.status(403).json({ error: meter.error, message: 'This account cannot start a voice session.' });
        return;
      }
    }

    try {
      const response = await fetch('https://api.x.ai/v1/realtime/client_secrets', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ expires_after: { seconds: 600 } }),
      });

      const text = await response.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        data = { raw: text };
      }

      if (!response.ok) {
        if (meter?.voiceSessionId && student) {
          await endVoiceSession(student.id, meter.voiceSessionId);
        }
        res.status(response.status).json({
          error: 'xai_client_secret_failed',
          message: 'Voice session could not be started.',
        });
        return;
      }

      const value = data.value || data.client_secret || data.secret;
      if (!value) {
        if (meter?.voiceSessionId && student) {
          await endVoiceSession(student.id, meter.voiceSessionId);
        }
        res.status(502).json({
          error: 'invalid_secret_response',
          message: 'Voice session could not be started.',
        });
        return;
      }

      res.json({
        clientSecret: value,
        expiresAt: data.expires_at ?? null,
        realtimeUrl: 'wss://api.x.ai/v1/realtime?model=grok-voice-latest',
        voice,
        mode,
        voiceSessionId: meter?.voiceSessionId ?? null,
        balanceSeconds: meter?.balanceSeconds ?? null,
        tickSeconds: meter?.tickSeconds ?? 15,
        maxSeconds: meter?.maxSeconds ?? null,
      });
    } catch (err) {
      if (meter?.voiceSessionId && student) {
        await endVoiceSession(student.id, meter.voiceSessionId).catch(() => undefined);
      }
      console.error('[voice mint]', err instanceof Error ? err.message : 'mint failed');
      res.status(502).json({
        error: 'session_mint_failed',
        message: 'Voice session could not be started.',
      });
    }
  });

  app.post('/api/voice/tick', async (req, res) => {
    const voiceSessionId = String(req.body?.voiceSessionId || '');
    if (!isVoiceSessionId(voiceSessionId)) {
      return res.status(400).json({ error: 'invalid_voice_session' });
    }
    const student = await requireStudent(req);
    if (!student) return res.status(401).json({ error: 'unauthorized' });
    const result = await tickVoiceSession(student.id, voiceSessionId, req.body?.tickIndex);
    if (result.error === 'invalid_voice_session' || result.error === 'invalid_tick_index') {
      return res.status(400).json(result);
    }
    if (result.error === 'session_not_found') return res.status(404).json(result);
    if (result.error) return res.status(409).json(result);
    res.json(result);
  });

  app.post('/api/voice/end', async (req, res) => {
    const voiceSessionId = String(req.body?.voiceSessionId || '');
    if (!isVoiceSessionId(voiceSessionId)) {
      return res.status(400).json({ error: 'invalid_voice_session' });
    }
    const student = await requireStudent(req);
    if (!student) return res.status(401).json({ error: 'unauthorized' });
    const result = await endVoiceSession(student.id, voiceSessionId);
    if (result.error === 'session_not_found') return res.status(404).json(result);
    if (result.error) return res.status(400).json(result);
    res.json(result);
  });

  // ——— Admin ———
  app.get('/api/admin/students', async (req, res) => {
    const admin = requireAdmin(req);
    if (!admin.ok) return sendAdminFailure(res, admin);
    const rows = await sql(
      `select id, email, email_verified, display_name, balance_seconds, free_trial_claimed,
              lesson_bonus_claimed, disabled, created_at
       from students order by created_at desc limit 200`,
    );
    res.json({ students: rows });
  });

  app.post('/api/admin/minutes', async (req, res) => {
    const admin = requireAdmin(req);
    if (!admin.ok) return sendAdminFailure(res, admin);
    try {
      const studentId = String(req.body?.studentId || '');
      const deltaMinutes = Number(req.body?.deltaMinutes || 0);
      if (!Number.isFinite(deltaMinutes)) {
        return res.status(400).json({ error: 'invalid_delta' });
      }
      const reason = String(req.body?.reason || 'admin_adjust');
      const result = await applyBalanceDelta({
        studentId,
        deltaSeconds: Math.round(deltaMinutes * 60),
        reason,
        refType: 'admin',
        refId: randomUUID(),
        actor: 'admin',
        allowNegative: false,
      });
      await sql(`insert into admin_audit (id, action, details) values ($1, $2, $3)`, [
        randomUUID(),
        'adjust_minutes',
        JSON.stringify({ studentId, deltaMinutes, reason }),
      ]);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'adjust_failed' });
    }
  });

  app.post('/api/admin/lesson-bonus', async (req, res) => {
    const admin = requireAdmin(req);
    if (!admin.ok) return sendAdminFailure(res, admin);
    try {
      const result = await grantLessonBonus(String(req.body?.studentId || ''), 'admin');
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'bonus_failed' });
    }
  });

  app.get('/api/admin/purchases', async (req, res) => {
    const admin = requireAdmin(req);
    if (!admin.ok) return sendAdminFailure(res, admin);
    const rows = await sql(
      `select p.*, s.email from purchases p
       join students s on s.id = p.student_id
       order by p.created_at desc limit 200`,
    );
    const paid = rows.filter((r) => r.status === 'paid');
    const revenueCents = paid.reduce((sum, r) => sum + r.amount_eur_cents, 0);
    res.json({ purchases: rows, revenueEurCents: revenueCents, paymentsLive: paymentsLive() });
  });

  app.post('/api/admin/packages/:id', async (req, res) => {
    const admin = requireAdmin(req);
    if (!admin.ok) return sendAdminFailure(res, admin);
    const id = req.params.id;
    const pkg = packageById(id);
    if (!pkg) return res.status(404).json({ error: 'unknown_package' });
    const price = Number(req.body?.priceEurCents);
    const minutes = Number(req.body?.minutes);
    if (!Number.isFinite(price) || price < 0 || !Number.isFinite(minutes) || minutes <= 0) {
      return res.status(400).json({ error: 'invalid_price_or_minutes' });
    }
    await sql(
      `update packages set price_eur_cents = $1, minutes = $2 where id = $3`,
      [price, minutes, id],
    );
    res.json({
      ok: true,
      note: 'DB price updated. Checkout still uses the in-memory catalog until it is loaded from the database.',
      id,
      priceEurCents: price,
      minutes,
    });
  });

  app.post('/api/admin/settings', async (req, res) => {
    const admin = requireAdmin(req);
    if (!admin.ok) return sendAdminFailure(res, admin);
    const entries = req.body || {};
    for (const [key, value] of Object.entries(entries)) {
      if (!['payments_live', 'global_xai_spend_cap_usd', 'lesson_booking_url', 'privacy_policy_url'].includes(key)) {
        continue;
      }
      await sql(
        `insert into admin_settings (key, value, updated_at) values ($1, $2, now())
         on conflict (key) do update set value = excluded.value, updated_at = now()`,
        [key, String(value)],
      );
    }
    res.json({ ok: true });
  });

  app.post('/api/admin/disable-student', async (req, res) => {
    const admin = requireAdmin(req);
    if (!admin.ok) return sendAdminFailure(res, admin);
    const studentId = String(req.body?.studentId || '');
    const disabled = Boolean(req.body?.disabled);
    await sql('update students set disabled = $1, updated_at = now() where id = $2', [
      disabled,
      studentId,
    ]);
    res.json({ ok: true, studentId, disabled });
  });

  app.use((err, _req, res, _next) => {
    console.error('[api]', err instanceof Error ? err.message : 'request failed');
    if (res.headersSent) return;
    res.status(500).json({ error: 'server_error', message: 'Request failed.' });
  });

  return app;
}
