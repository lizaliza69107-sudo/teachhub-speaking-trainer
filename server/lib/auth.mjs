import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { sql } from './db.mjs';
import { claimFreeTrial } from './minutes.mjs';
import { clientKey, hitRateLimit } from './rateLimit.mjs';

const SESSION_DAYS = 30;
const COOKIE_NAME = 'th_session';
const ADMIN_FAIL_WINDOW_MS = 15 * 60 * 1000;
const ADMIN_FAIL_MAX = 8;

export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function readSessionToken(req) {
  const cookie = req.headers.cookie || '';
  const match = cookie.match(/(?:^|;\s*)th_session=([^;]+)/);
  if (match) return decodeURIComponent(match[1]);
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return null;
}

export function setSessionCookie(res, token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure}`,
  );
}

export function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

/** Dev-only. Never true when NODE_ENV is production. Default off. */
export function devVerifyTokenAllowed() {
  return process.env.NODE_ENV !== 'production' && process.env.ALLOW_DEV_VERIFY_TOKEN === 'true';
}

export async function registerStudent({ email, password, displayName, privacyConsent }) {
  const normalized = String(email || '')
    .trim()
    .toLowerCase();
  if (!normalized || !normalized.includes('@')) throw new Error('invalid_email');
  if (!password || String(password).length < 8) throw new Error('weak_password');
  if (!privacyConsent) throw new Error('privacy_consent_required');

  const existing = await sql('select id from students where email = $1', [normalized]);
  if (existing.length) throw new Error('email_taken');

  const id = randomUUID();
  const passwordHash = await bcrypt.hash(String(password), 10);
  await sql(
    `insert into students (id, email, email_verified, password_hash, display_name, privacy_consent)
     values ($1, $2, false, $3, $4, true)`,
    [id, normalized, passwordHash, String(displayName || '').trim()],
  );

  const verifyToken = randomBytes(32).toString('hex');
  await sql(
    `insert into email_verifications (id, student_id, token_hash, expires_at)
     values ($1, $2, $3, now() + interval '2 days')`,
    [randomUUID(), id, hashToken(verifyToken)],
  );

  if (devVerifyTokenAllowed()) {
    return {
      studentId: id,
      email: normalized,
      verificationToken: verifyToken,
      message: 'Registered. Verify email with the returned token (dev flag ALLOW_DEV_VERIFY_TOKEN).',
    };
  }

  if (!process.env.SMTP_URL) {
    console.log(
      '[auth] verification email was not sent because SMTP_URL is not configured. The account stays unverified. No verification token was returned.',
    );
  } else {
    console.log(
      '[auth] SMTP_URL is set, but outbound verification mail is not implemented. The account stays unverified. No verification token was returned.',
    );
  }

  return {
    studentId: id,
    email: normalized,
    message:
      'Registered. Email verification is required before sign-in. The verification email could not be sent.',
  };
}

export async function verifyEmail(token) {
  const hash = hashToken(token);
  const rows = await sql(
    `select id, student_id from email_verifications
     where token_hash = $1 and used_at is null and expires_at > now()`,
    [hash],
  );
  const row = rows[0];
  if (!row) throw new Error('invalid_or_expired_token');

  await sql('update email_verifications set used_at = now() where id = $1', [row.id]);
  await sql(
    'update students set email_verified = true, updated_at = now() where id = $1',
    [row.student_id],
  );

  const trial = await claimFreeTrial(row.student_id);
  return { studentId: row.student_id, trial };
}

export async function loginStudent({ email, password }) {
  const normalized = String(email || '')
    .trim()
    .toLowerCase();
  const rows = await sql(
    'select id, password_hash, email_verified, disabled from students where email = $1',
    [normalized],
  );
  const s = rows[0];
  if (!s) throw new Error('invalid_credentials');
  if (s.disabled) throw new Error('student_disabled');
  const ok = await bcrypt.compare(String(password || ''), s.password_hash);
  if (!ok) throw new Error('invalid_credentials');
  if (!s.email_verified) throw new Error('email_not_verified');

  const token = randomBytes(32).toString('hex');
  await sql(
    `insert into sessions (id, student_id, token_hash, expires_at)
     values ($1, $2, $3, now() + interval '30 days')`,
    [randomUUID(), s.id, hashToken(token)],
  );
  return { token, studentId: s.id };
}

export async function logoutStudent(token) {
  if (!token) return;
  await sql('delete from sessions where token_hash = $1', [hashToken(token)]);
}

export async function requireStudent(req) {
  const token = readSessionToken(req);
  if (!token) return null;
  const rows = await sql(
    `select s.id, s.email, s.email_verified, s.display_name, s.balance_seconds,
            s.free_trial_claimed, s.lesson_bonus_claimed, s.disabled, s.privacy_consent
     from sessions sess
     join students s on s.id = sess.student_id
     where sess.token_hash = $1 and sess.expires_at > now()`,
    [hashToken(token)],
  );
  const student = rows[0];
  if (!student || student.disabled) return null;
  return student;
}

function safeEqual(left, right) {
  const a = createHash('sha256').update(String(left)).digest();
  const b = createHash('sha256').update(String(right)).digest();
  return timingSafeEqual(a, b);
}

export function adminConfigured() {
  return Boolean(process.env.ADMIN_PASSWORD);
}

export function requireAdmin(req) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return { ok: false, error: 'admin_not_configured' };

  const failKey = `admin-fail:${clientKey(req)}`;
  const header = req.headers['x-admin-password'] || '';
  const auth = req.headers.authorization || '';
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const provided = header || bearer;
  if (provided && safeEqual(provided, expected)) return { ok: true };

  if (hitRateLimit(failKey, { windowMs: ADMIN_FAIL_WINDOW_MS, max: ADMIN_FAIL_MAX })) {
    return { ok: false, error: 'rate_limited' };
  }
  return { ok: false, error: 'unauthorized' };
}

export function openVoiceAllowed() {
  return process.env.NODE_ENV !== 'production' && process.env.ALLOW_OPEN_VOICE === 'true';
}
