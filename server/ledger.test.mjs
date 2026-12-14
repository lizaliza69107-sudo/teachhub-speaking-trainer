import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

process.env.NODE_ENV = 'test';
process.env.TEACHHUB_DB = 'memory';
delete process.env.DATABASE_URL;

const { sql } = await import('./lib/db.mjs');
const { applyBalanceDelta, claimFreeTrial, grantLessonBonus } = await import('./lib/minutes.mjs');
const {
  endVoiceSession,
  startMeteredVoiceSession,
  sweepTimedOutVoiceSessions,
  tickVoiceSession,
} = await import('./lib/voiceGate.mjs');
const { registerStudent } = await import('./lib/auth.mjs');

async function makeStudent({ verified = true, balance = 120 } = {}) {
  const id = randomUUID();
  await sql(
    `insert into students (id, email, email_verified, password_hash, display_name, privacy_consent, balance_seconds, free_trial_claimed)
     values ($1, $2, $3, 'hash', 'Test', true, $4, $5)`,
    [id, `${id}@example.test`, verified, balance, balance > 0],
  );
  return id;
}

test('free trial credit and flag are atomic and happen once', async () => {
  const id = await makeStudent({ balance: 0 });
  await sql('update students set free_trial_claimed = false, balance_seconds = 0 where id = $1', [id]);

  const [first, second] = await Promise.all([claimFreeTrial(id), claimFreeTrial(id)]);
  const outcomes = [first, second];
  assert.equal(outcomes.filter((row) => row.ok).length, 1);
  assert.equal(outcomes.filter((row) => row.error === 'trial_already_claimed').length, 1);

  const rows = await sql('select balance_seconds, free_trial_claimed from students where id = $1', [id]);
  assert.equal(rows[0].balance_seconds, 120);
  assert.equal(rows[0].free_trial_claimed, true);
});

test('retrying the same tick debits once', async () => {
  const id = await makeStudent({ balance: 120 });
  const started = await startMeteredVoiceSession(id, 'free-talk');
  await sql(
    `update voice_sessions set last_billed_at = now() - interval '2 seconds' where id = $1`,
    [started.voiceSessionId],
  );

  const first = await tickVoiceSession(id, started.voiceSessionId, 1);
  const retry = await tickVoiceSession(id, started.voiceSessionId, 1);
  assert.equal(first.duplicate, false);
  assert.equal(retry.duplicate, true);
  assert.ok(first.used >= 2 && first.used <= 4);
  assert.equal(retry.balanceSeconds, first.balanceSeconds);

  const ledger = await sql(
    `select count(*)::int as n from balance_ledger
     where student_id = $1 and ref_type = 'voice_session_tick' and ref_id = $2`,
    [id, `${started.voiceSessionId}:1`],
  );
  assert.equal(ledger[0].n, 1);
});

test('concurrent debits do not lose updates', async () => {
  const id = await makeStudent({ balance: 100 });
  const results = await Promise.all(
    Array.from({ length: 8 }, (_, i) =>
      applyBalanceDelta({
        studentId: id,
        deltaSeconds: -5,
        reason: 'voice_usage',
        refType: 'concurrent',
        refId: `${id}:${i}`,
        actor: 'test',
      }),
    ),
  );
  assert.equal(results.every((row) => row.balanceSeconds >= 0), true);
  const rows = await sql('select balance_seconds from students where id = $1', [id]);
  assert.equal(rows[0].balance_seconds, 60);
});

test('a client that never ticks is still billed when the session closes', async () => {
  const id = await makeStudent({ balance: 120 });
  const started = await startMeteredVoiceSession(id, 'ielts');
  await sql(
    `update voice_sessions
     set last_billed_at = now() - interval '3 seconds',
         last_tick_at = now() - interval '3 seconds'
     where id = $1`,
    [started.voiceSessionId],
  );
  const ended = await endVoiceSession(id, started.voiceSessionId);
  assert.ok(ended.used >= 3 && ended.used <= 5);
  assert.equal(ended.balanceSeconds, 120 - ended.used);
});

test('timeout sweep bills and closes a session that stopped ticking', async () => {
  const id = await makeStudent({ balance: 90 });
  const started = await startMeteredVoiceSession(id, 'free-talk');
  await sql(
    `update voice_sessions
     set last_billed_at = now() - interval '50 seconds',
         last_tick_at = now() - interval '50 seconds'
     where id = $1`,
    [started.voiceSessionId],
  );
  const closed = await sweepTimedOutVoiceSessions();
  const mine = closed.find((row) => row.voiceSessionId === started.voiceSessionId);
  assert.ok(mine);
  assert.ok(mine.used >= 50 && mine.used <= 52);
  const session = await sql('select status, seconds_used from voice_sessions where id = $1', [
    started.voiceSessionId,
  ]);
  assert.equal(session[0].status, 'ended');
  assert.equal(session[0].seconds_used, mine.used);
});

test('mint is refused below the minimum balance', async () => {
  const id = await makeStudent({ balance: 10 });
  const started = await startMeteredVoiceSession(id, 'free-talk');
  assert.equal(started.error, 'no_minutes');
  assert.equal(started.balanceSeconds, 10);
});

test('lesson bonus is granted once', async () => {
  const id = await makeStudent({ balance: 0 });
  await sql('update students set lesson_bonus_claimed = false where id = $1', [id]);
  const first = await grantLessonBonus(id);
  const second = await grantLessonBonus(id);
  assert.equal(first.ok, true);
  assert.equal(first.balanceSeconds, 600);
  assert.equal(second.error, 'bonus_already_claimed');
  const rows = await sql('select balance_seconds, lesson_bonus_claimed from students where id = $1', [id]);
  assert.equal(rows[0].balance_seconds, 600);
  assert.equal(rows[0].lesson_bonus_claimed, true);
});

test('registration does not return a verification token unless the dev flag is on', async () => {
  delete process.env.ALLOW_DEV_VERIFY_TOKEN;
  const closed = await registerStudent({
    email: `closed-${randomUUID()}@example.test`,
    password: 'password1',
    privacyConsent: true,
  });
  assert.equal(closed.verificationToken, undefined);

  process.env.ALLOW_DEV_VERIFY_TOKEN = 'true';
  const open = await registerStudent({
    email: `open-${randomUUID()}@example.test`,
    password: 'password1',
    privacyConsent: true,
  });
  assert.equal(typeof open.verificationToken, 'string');
  delete process.env.ALLOW_DEV_VERIFY_TOKEN;
});
