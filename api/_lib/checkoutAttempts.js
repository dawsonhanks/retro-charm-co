/**
 * Best-effort checkout funnel logging to Supabase (`checkout_attempts`).
 *
 * Vercel custom events (src/lib/analytics.js) are not retained on the Hobby
 * plan, so every checkout attempt — successful or not — is also written here
 * as one anonymous row. Schema:
 *   supabase/migrations/20261215000000_checkout_attempts.sql
 *
 * Rules:
 *  - Never block or fail checkout. logCheckoutAttempt never throws, and it
 *    waits at most LOG_TIMEOUT_MS for the insert before letting the caller
 *    carry on.
 *  - No personal data. Only a stage, ok flag, a short machine error code,
 *    an item count and a phone/desktop flag are stored. Free text (error
 *    messages, names, emails, addresses) must never be passed as errorCode.
 *
 * Uses the shared server Supabase client from webhookStore.js (service role,
 * SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY), so tests inject the same fake.
 */
import { getSupabaseClientForWebhook } from './webhookStore.js'

/** Where in the checkout flow an attempt ended. */
export const CHECKOUT_ATTEMPT_STAGE = Object.freeze({
  /** Browser-side inventory check failed before /api/create-checkout was called. */
  CLIENT_INVENTORY: 'client_inventory',
  /** Request body rejected (no items, unknown item, bad quantity). */
  REQUEST_INVALID: 'request_invalid',
  /** Server misconfiguration (Square, site URL or shipping settings). */
  CONFIG: 'config',
  /** Server-side inventory revalidation could not verify stock. */
  INVENTORY: 'inventory',
  /** Square Payment Links call failed or returned an unusable response. */
  SQUARE: 'square',
  /** The checkout_sessions correlation write failed. */
  SESSION_RECORD: 'session_record',
  /** Unexpected exception. */
  UNEXPECTED: 'unexpected',
  /** Payment Link created and handed to the customer. */
  CREATED: 'created',
})

const VALID_STAGES = new Set(Object.values(CHECKOUT_ATTEMPT_STAGE))
const ERROR_CODE_RE = /^[A-Za-z0-9_.:-]{1,64}$/
const MAX_ITEM_COUNT = 10000
const LOG_TIMEOUT_MS = 800

/** Total quantity across cart lines, counting only well-formed quantities. */
export function countCartItems(items) {
  if (!Array.isArray(items)) return null
  let total = 0
  for (const item of items) {
    const qty = item?.quantity
    if (Number.isInteger(qty) && qty > 0) total += qty
  }
  return Math.min(total, MAX_ITEM_COUNT)
}

/** Build a safe row, or null if the stage is not one we recognize. */
export function toCheckoutAttemptRow({ stage, ok, errorCode, itemCount, isMobile } = {}) {
  if (!VALID_STAGES.has(stage)) return null
  return {
    stage,
    ok: ok === true,
    error_code:
      errorCode == null ? null : typeof errorCode === 'string' && ERROR_CODE_RE.test(errorCode) ? errorCode : 'other',
    item_count:
      Number.isInteger(itemCount) && itemCount >= 0 ? Math.min(itemCount, MAX_ITEM_COUNT) : null,
    is_mobile: typeof isMobile === 'boolean' ? isMobile : null,
  }
}

/**
 * Insert one checkout_attempts row. Always resolves; never throws; never
 * waits longer than `timeoutMs` for the database.
 */
export async function logCheckoutAttempt(attempt, { timeoutMs = LOG_TIMEOUT_MS } = {}) {
  let timer
  try {
    const row = toCheckoutAttemptRow(attempt)
    if (!row) return
    const supabase = getSupabaseClientForWebhook()
    if (!supabase) return

    const insert = Promise.resolve()
      .then(() => supabase.from('checkout_attempts').insert(row))
      .then(
        (result) => {
          if (result?.error) {
            console.warn('[checkout-attempts] insert failed:', result.error.message ?? result.error)
          }
        },
        (error) => {
          console.warn('[checkout-attempts] insert threw:', error?.message ?? error)
        },
      )
    const timeout = new Promise((resolve) => {
      timer = setTimeout(resolve, timeoutMs)
    })
    await Promise.race([insert, timeout])
  } catch (error) {
    console.warn('[checkout-attempts] logging skipped:', error?.message ?? error)
  } finally {
    clearTimeout(timer)
  }
}
