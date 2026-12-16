import { CHECKOUT_ATTEMPT_STAGE, logCheckoutAttempt } from './_lib/checkoutAttempts.js'

/**
 * Records a checkout attempt that failed in the browser before
 * /api/create-checkout was called (the client-side inventory check in
 * src/pages/Cart.jsx). Every other stage is logged by create-checkout itself,
 * so this endpoint only ever writes stage `client_inventory` with ok = false,
 * whatever the request body says. Fields are sanitized in
 * toCheckoutAttemptRow; anything else in the body is ignored.
 *
 * Always answers 204 (or 405) — the browser fires this without waiting.
 */
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  let body = req.body ?? {}
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body)
    } catch {
      body = {}
    }
  }

  await logCheckoutAttempt({
    stage: CHECKOUT_ATTEMPT_STAGE.CLIENT_INVENTORY,
    ok: false,
    errorCode: body?.errorCode,
    itemCount: body?.itemCount,
    isMobile: body?.isMobile,
  })

  return res.status(204).end()
}
