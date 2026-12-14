import { randomUUID } from 'node:crypto';
import { sql, withTransaction } from './db.mjs';
import { FREE_TRIAL_MINUTES, LESSON_BONUS_MINUTES } from './packages.mjs';

/** Whole seconds only. Callers pass integers; this rejects fractions. */
export function wholeSeconds(value) {
  const n = Number(value);
  if (!Number.isInteger(n)) {
    throw new Error('seconds_must_be_whole');
  }
  return n;
}

export async function getStudentBalance(studentId) {
  const rows = await sql('select balance_seconds from students where id = $1', [studentId]);
  return rows[0]?.balance_seconds ?? 0;
}

/**
 * Credit or debit whole seconds inside a transaction with a student row lock.
 * Idempotent when ref_type + ref_id are provided: a retry returns the current balance
 * and does not write a second ledger row.
 */
export async function applyBalanceDelta(change) {
  return withTransaction((tx) => applyBalanceDeltaTx(tx, change));
}

export async function applyBalanceDeltaTx(
  tx,
  {
    studentId,
    deltaSeconds,
    reason,
    refType = null,
    refId = null,
    actor = 'system',
    allowNegative = false,
  },
) {
  const delta = wholeSeconds(deltaSeconds);

  if (refType && refId) {
    const existing = await tx(
      'select id from balance_ledger where reason = $1 and ref_type = $2 and ref_id = $3',
      [reason, refType, refId],
    );
    if (existing.length) {
      const bal = await tx('select balance_seconds from students where id = $1', [studentId]);
      return { duplicate: true, balanceSeconds: bal[0]?.balance_seconds ?? 0 };
    }
  }

  const students = await tx(
    'select balance_seconds, disabled from students where id = $1 for update',
    [studentId],
  );
  const student = students[0];
  if (!student) throw new Error('student_not_found');
  if (student.disabled) throw new Error('student_disabled');

  const next = student.balance_seconds + delta;
  if (!allowNegative && next < 0) {
    return { insufficient: true, balanceSeconds: student.balance_seconds, duplicate: false };
  }

  const balanceSeconds = Math.max(0, next);
  await tx('update students set balance_seconds = $1, updated_at = now() where id = $2', [
    balanceSeconds,
    studentId,
  ]);
  await tx(
    `insert into balance_ledger (id, student_id, delta_seconds, reason, ref_type, ref_id, actor)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [randomUUID(), studentId, delta, reason, refType, refId, actor],
  );

  return { balanceSeconds, duplicate: false };
}

/** Set the trial flag and credit 2 minutes in one locked transaction. */
export async function claimFreeTrial(studentId) {
  return withTransaction(async (tx) => {
    const rows = await tx(
      'select free_trial_claimed, email_verified, balance_seconds from students where id = $1 for update',
      [studentId],
    );
    const student = rows[0];
    if (!student) throw new Error('student_not_found');
    if (!student.email_verified) return { error: 'email_not_verified' };
    if (student.free_trial_claimed) {
      return { error: 'trial_already_claimed', balanceSeconds: student.balance_seconds };
    }

    await tx('update students set free_trial_claimed = true, updated_at = now() where id = $1', [
      studentId,
    ]);
    const result = await applyBalanceDeltaTx(tx, {
      studentId,
      deltaSeconds: FREE_TRIAL_MINUTES * 60,
      reason: 'free_trial',
      refType: 'student',
      refId: studentId,
      actor: 'system',
    });
    return { ok: true, ...result, minutes: FREE_TRIAL_MINUTES };
  });
}

/** Credit the 10-minute lesson bonus once, flag and ledger in one transaction. */
export async function grantLessonBonus(studentId, actor = 'admin') {
  return withTransaction(async (tx) => {
    const rows = await tx(
      'select lesson_bonus_claimed, balance_seconds from students where id = $1 for update',
      [studentId],
    );
    const student = rows[0];
    if (!student) throw new Error('student_not_found');
    if (student.lesson_bonus_claimed) {
      return { error: 'bonus_already_claimed', balanceSeconds: student.balance_seconds };
    }

    await tx(
      'update students set lesson_bonus_claimed = true, updated_at = now() where id = $1',
      [studentId],
    );
    const result = await applyBalanceDeltaTx(tx, {
      studentId,
      deltaSeconds: LESSON_BONUS_MINUTES * 60,
      reason: 'lesson_bonus',
      refType: 'student',
      refId: `${studentId}:lesson-bonus`,
      actor,
    });
    return { ok: true, ...result, minutes: LESSON_BONUS_MINUTES };
  });
}
