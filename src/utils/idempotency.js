// Square idempotency keys for /api/create-checkout.
//
// A key must be:
//   - STABLE across retries of the same checkout attempt (a flaky network
//     response, or a double-click that slips past the disabled-button guard),
//     so Square returns the same payment link instead of creating a second one.
//   - UNIQUE per shopper/session. A key derived only from cart contents is
//     shared by every customer who buys the same thing, so Square would hand a
//     second shopper the first shopper's payment link (and order) — or an
//     already-paid one for a repeat purchase.
//   - CHANGED whenever anything in the request body changes (items, quantities,
//     or bracelet build layout), because Square rejects a reused key sent with
//     a different body (IDEMPOTENCY_KEY_REUSED).
//
// So the key is `cart-<fingerprint>-<per-session nonce>`.

function hashString(value) {
  let hash = 0
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0
  }
  return `${hash.toString(16)}${value.length.toString(16)}`
}

/** Fingerprint of everything in the cart that affects the checkout request body. */
export function hashCartItems(items, braceletBuilds = []) {
  const normalizedItems = items
    .map(({ id, quantity }) => `${id}:${quantity}`)
    .sort()
    .join('|')

  const normalizedBuilds = (Array.isArray(braceletBuilds) ? braceletBuilds : [])
    .map((build) => {
      const baseId = build?.baseId ?? build?.metal ?? ''
      const charmIds = Array.isArray(build?.charms) ? build.charms.map((c) => c?.id ?? '').join(',') : ''
      return `${baseId}:${charmIds}`
    })
    .join('|')

  return hashString(`${normalizedItems}#${normalizedBuilds}`)
}

function randomNonce() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

/**
 * Returns a function that yields an idempotency key for the current cart.
 * Repeated calls with an unchanged cart return the same key; any change to the
 * cart yields a fresh key. Each factory (one per Cart page mount) has its own
 * random nonce, so different shoppers/sessions never share a key.
 */
export function createCheckoutIdempotencyKeyFactory() {
  let last = null
  return function getKey(items, braceletBuilds) {
    const fingerprint = hashCartItems(items, braceletBuilds)
    if (!last || last.fingerprint !== fingerprint) {
      last = { fingerprint, key: `cart-${fingerprint}-${randomNonce()}` }
    }
    return last.key
  }
}
