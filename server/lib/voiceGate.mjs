import { randomUUID } from 'node:crypto';
import { sql, withTransaction } from './db.mjs';
import { applyBalanceDeltaTx } from './minutes.mjs';

export const TICK_SECONDS = 15;
export const MIN_VOICE_BALANCE_SECONDS = 15;
export const TICK_TIMEOUT_MS = 45_000;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isVoiceSessionId(value) {
  return UUID_RE.test(String(value || ''));
}

/** Whole seconds billed for an interval. Any started second counts (ceil). Zero elapsed bills 0. */
export function billableSeconds(elapsedMs) {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0;
  return Math.ceil(elapsedMs / 1000);
}

function elapsedMs(from, now = Date.now()) {
  const start = from ? new Date(from).getTime() : now;
  if (!Number.isFinite(start)) return 0;
  return Math.max(0, now - start);
}

async function billLockedSession(tx, session, { refType, refId, closeStatus, now = Date.now() }) {
  const seconds = billableSeconds(elapsedMs(session.last_billed_at || session.started_at, now));
  let used = 0;
  let balanceSeconds = 0;
  let expired = false;

  if (seconds > 0) {
    const debit = await applyBalanceDeltaTx(tx, {
      studentId: session.student_id,
      deltaSeconds: -seconds,
      reason: 'voice_usage',
      refType,
      refId,
      actor: 'voice',
    });
    if (debit.duplicate) {
      used = 0;
      balanceSeconds = debit.balanceSeconds;
    } else if (debit.insufficient) {
      const remaining = debit.balanceSeconds;
      if (remaining > 0) {
        const finalDebit = await applyBalanceDeltaTx(tx, {
          studentId: session.student_id,
          deltaSeconds: -remaining,
          reason: 'voice_usage',
          refType: `${refType}_remainder`,
          refId,
          actor: 'voice',
        });
        used = finalDebit.duplicate ? 0 : remaining;
        balanceSeconds = finalDebit.balanceSeconds;
      } else {
        balanceSeconds = 0;
      }
      expired = true;
    } else {
      used = seconds;
      balanceSeconds = debit.balanceSeconds;
      expired = balanceSeconds <= 0;
    }
  } else {
    const bal = await tx('select balance_seconds from students where id = $1', [session.student_id]);
    balanceSeconds = bal[0]?.balance_seconds ?? 0;
    expired = balanceSeconds <= 0;
  }

  const secondsUsed = session.seconds_used + used;
  const status = expired ? 'expired' : closeStatus || session.status;
  const ended = status !== 'active';
  await tx(
    `update voice_sessions
     set seconds_used = $1,
         last_billed_at = to_timestamp($2 / 1000.0),
         status = $3,
         ended_at = case when $4 then now() else ended_at end
     where id = $5`,
    [secondsUsed, now, status, ended, session.id],
  );

  return {
    balanceSeconds,
    secondsUsed,
    used,
    terminate: expired || ended,
    reason: expired ? 'allowance_expired' : null,
  };
}

/** Start a metered session only when the verified student has at least the minimum balance. */
export async function startMeteredVoiceSession(studentId, mode) {
  return withTransaction(async (tx) => {
    const students = await tx(
      'select balance_seconds, email_verified, disabled from students where id = $1 for update',
      [studentId],
    );
    const student = students[0];
    if (!student || student.disabled) return { error: 'student_unavailable' };
    if (!student.email_verified) return { error: 'email_not_verified' };
    if (student.balance_seconds < MIN_VOICE_BALANCE_SECONDS) {
      return {
        error: 'no_minutes',
        balanceSeconds: student.balance_seconds,
        minimumSeconds: MIN_VOICE_BALANCE_SECONDS,
      };
    }

    const stale = await tx(
      `select * from voice_sessions where student_id = $1 and status = 'active' for update`,
      [studentId],
    );
    for (const session of stale) {
      await billLockedSession(tx, session, {
        refType: 'voice_session_close',
        refId: session.id,
        closeStatus: 'ended',
      });
    }

    const balanceRows = await tx('select balance_seconds from students where id = $1', [studentId]);
    const balance = balanceRows[0]?.balance_seconds ?? 0;
    if (balance < MIN_VOICE_BALANCE_SECONDS) {
      return { error: 'no_minutes', balanceSeconds: balance, minimumSeconds: MIN_VOICE_BALANCE_SECONDS };
    }

    const id = randomUUID();
    await tx(
      `insert into voice_sessions
         (id, student_id, mode, status, last_billed_at, last_tick_at, last_tick_index)
       values ($1, $2, $3, 'active', now(), now(), 0)`,
      [id, studentId, mode],
    );

    return {
      voiceSessionId: id,
      balanceSeconds: balance,
      tickSeconds: TICK_SECONDS,
      maxSeconds: balance,
      minimumSeconds: MIN_VOICE_BALANCE_SECONDS,
    };
  });
}

export async function tickVoiceSession(studentId, voiceSessionId, tickIndex) {
  if (!isVoiceSessionId(voiceSessionId)) return { error: 'invalid_voice_session' };
  const index = Number(tickIndex);
  if (!Number.isInteger(index) || index < 1) return { error: 'invalid_tick_index' };

  return withTransaction(async (tx) => {
    const rows = await tx(
      `select * from voice_sessions where id = $1 and student_id = $2 for update`,
      [voiceSessionId, studentId],
    );
    const session = rows[0];
    if (!session) return { error: 'session_not_found' };

    if (index <= session.last_tick_index) {
      const bal = await tx('select balance_seconds from students where id = $1', [studentId]);
      return {
        duplicate: true,
        balanceSeconds: bal[0]?.balance_seconds ?? 0,
        secondsUsed: session.seconds_used,
        terminate: session.status !== 'active',
        reason: session.status === 'expired' ? 'allowance_expired' : null,
      };
    }
    if (session.status !== 'active') return { error: 'session_not_active' };
    if (index !== session.last_tick_index + 1) return { error: 'tick_out_of_order' };

    await tx('update voice_sessions set last_tick_at = now(), last_tick_index = $1 where id = $2', [
      index,
      session.id,
    ]);
    const billed = await billLockedSession(tx, session, {
      refType: 'voice_session_tick',
      refId: `${voiceSessionId}:${index}`,
    });
    return { ...billed, duplicate: false };
  });
}

export async function endVoiceSession(studentId, voiceSessionId) {
  if (!isVoiceSessionId(voiceSessionId)) return { error: 'invalid_voice_session' };

  return withTransaction(async (tx) => {
    const rows = await tx(
      `select * from voice_sessions where id = $1 and student_id = $2 for update`,
      [voiceSessionId, studentId],
    );
    const session = rows[0];
    if (!session) return { error: 'session_not_found' };
    if (session.status !== 'active') {
      const bal = await tx('select balance_seconds from students where id = $1', [studentId]);
      return {
        duplicate: true,
        balanceSeconds: bal[0]?.balance_seconds ?? 0,
        secondsUsed: session.seconds_used,
      };
    }
    return billLockedSession(tx, session, {
      refType: 'voice_session_close',
      refId: voiceSessionId,
      closeStatus: 'ended',
    });
  });
}

/** Close active sessions that have not ticked within TICK_TIMEOUT_MS, billing server elapsed time. */
export async function sweepTimedOutVoiceSessions(now = Date.now()) {
  const stale = await sql(
    `select id, student_id from voice_sessions
     where status = 'active'
       and coalesce(last_tick_at, started_at) < to_timestamp($1 / 1000.0)`,
    [now - TICK_TIMEOUT_MS],
  );
  const closed = [];
  for (const row of stale) {
    const result = await withTransaction(async (tx) => {
      const rows = await tx(
        `select * from voice_sessions where id = $1 and status = 'active' for update`,
        [row.id],
      );
      const session = rows[0];
      if (!session) return null;
      const last = new Date(session.last_tick_at || session.started_at).getTime();
      if (now - last < TICK_TIMEOUT_MS) return null;
      return billLockedSession(tx, session, {
        refType: 'voice_session_timeout',
        refId: session.id,
        closeStatus: 'ended',
        now,
      });
    });
    if (result) closed.push({ voiceSessionId: row.id, ...result });
  }
  return closed;
}
