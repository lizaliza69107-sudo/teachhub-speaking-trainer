/**
 * Stripe Checkout scaffolding for Speak packages.
 * Live customer payments stay OFF until PAYMENTS_LIVE=true and the payment secrets are set.
 */
import { randomUUID } from 'node:crypto';
import { sql } from './db.mjs';
import { packageById } from './packages.mjs';
import { applyBalanceDelta } from './minutes.mjs';

export function paymentsLive() {
  return (
    process.env.PAYMENTS_LIVE === 'true' &&
    Boolean(process.env.STRIPE_SECRET_KEY) &&
    Boolean(process.env.STRIPE_WEBHOOK_SECRET)
  );
}

async function resolvePackage(packageId) {
  const rows = await sql(
    'select id, name, price_eur_cents, minutes, validity_days, featured, active from packages where id = $1',
    [packageId],
  );
  if (rows[0]?.active) {
    return {
      id: rows[0].id,
      name: rows[0].name,
      priceEurCents: rows[0].price_eur_cents,
      minutes: rows[0].minutes,
      validityDays: rows[0].validity_days,
      featured: rows[0].featured,
    };
  }
  return packageById(packageId);
}

export async function createCheckoutSession({ studentId, packageId, successUrl, cancelUrl }) {
  const pkg = await resolvePackage(packageId);
  if (!pkg) throw new Error('unknown_package');

  if (!paymentsLive()) {
    // Dry-run: create a pending purchase row without calling Stripe.
    const id = randomUUID();
    await sql(
      `insert into purchases (id, student_id, package_id, provider, provider_session_id, amount_eur_cents, minutes_credited, status)
       values ($1, $2, $3, 'stripe', $4, $5, $6, 'pending')`,
      [id, studentId, pkg.id, `dryrun_${id}`, pkg.priceEurCents, pkg.minutes],
    );
    return {
      mode: 'dry_run',
      purchaseId: id,
      message:
        'Payments are not live in this snapshot. Checkout stays inactive until PAYMENTS_LIVE=true and the payment secrets are set.',
      package: pkg,
      checkoutUrl: null,
    };
  }

  const Stripe = (await import('stripe')).default;
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  const purchaseId = randomUUID();

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    success_url: successUrl,
    cancel_url: cancelUrl,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: 'eur',
          unit_amount: pkg.priceEurCents,
          product_data: {
            name: `TeachHub ${pkg.name}`,
            description: `${pkg.minutes} voice minutes (Free Talk + IELTS)`,
          },
        },
      },
    ],
    metadata: {
      purchaseId,
      studentId,
      packageId: pkg.id,
      minutes: String(pkg.minutes),
    },
  });

  await sql(
    `insert into purchases (id, student_id, package_id, provider, provider_session_id, amount_eur_cents, minutes_credited, status)
     values ($1, $2, $3, 'stripe', $4, $5, $6, 'pending')`,
    [purchaseId, studentId, pkg.id, session.id, pkg.priceEurCents, pkg.minutes],
  );

  return { mode: 'live', purchaseId, checkoutUrl: session.url, package: pkg };
}

/** Credit minutes only once per successful payment id. */
export async function creditPaidPurchase({
  purchaseId,
  providerPaymentId,
  providerSessionId,
}) {
  const rows = await sql('select * from purchases where id = $1', [purchaseId]);
  const purchase = rows[0];
  if (!purchase) throw new Error('purchase_not_found');
  if (purchase.status === 'paid') {
    return { duplicate: true, purchase };
  }

  if (providerSessionId && purchase.provider_session_id !== providerSessionId) {
    throw new Error('session_mismatch');
  }

  await sql(
    `update purchases set status = 'paid', provider_payment_id = $1, paid_at = now()
     where id = $2 and status = 'pending'`,
    [providerPaymentId || null, purchaseId],
  );

  const result = await applyBalanceDelta({
    studentId: purchase.student_id,
    deltaSeconds: purchase.minutes_credited * 60,
    reason: 'purchase',
    refType: 'purchase',
    refId: purchaseId,
    actor: 'stripe',
  });

  return { duplicate: Boolean(result.duplicate), purchase, balanceSeconds: result.balanceSeconds };
}

export async function handleStripeWebhook(rawBody, signature) {
  if (!paymentsLive()) {
    return { ignored: true, reason: 'payments_not_live' };
  }
  const Stripe = (await import('stripe')).default;
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  const event = stripe.webhooks.constructEvent(
    rawBody,
    signature,
    process.env.STRIPE_WEBHOOK_SECRET,
  );

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    const purchaseId = session.metadata?.purchaseId;
    if (!purchaseId) return { ignored: true, reason: 'missing_purchase_id' };
    return creditPaidPurchase({
      purchaseId,
      providerPaymentId: session.payment_intent,
      providerSessionId: session.id,
    });
  }

  return { ignored: true, reason: event.type };
}
