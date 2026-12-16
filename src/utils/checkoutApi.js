/**
 * Call /api/create-checkout and safely parse JSON (empty/non-JSON bodies included).
 * @param {{ items: unknown[], idempotencyKey?: string, braceletBuilds?: unknown, isMobile?: boolean | null }} body
 */
export async function createCheckoutSession(body) {
  const res = await fetch('/api/create-checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

  const text = await res.text()
  let data = null
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      throw new Error(
        res.ok
          ? 'Checkout returned an invalid response. Please try again.'
          : `Checkout failed (${res.status}). Please try again.`,
      )
    }
  }

  if (!res.ok) {
    throw new Error(data?.error || `Checkout failed (${res.status}). Please try again.`)
  }

  if (!data?.checkoutUrl) {
    throw new Error(data?.error || 'No checkout URL returned. Please try again.')
  }

  return data
}

/** True on phone-width screens (below Tailwind `md`), null if unknown. */
export function isMobileViewport() {
  try {
    return window.matchMedia('(max-width: 767px)').matches
  } catch {
    return null
  }
}

/**
 * Fire-and-forget: record a checkout attempt that failed in the browser
 * before /api/create-checkout was called. Never awaited, never throws, and
 * sends no personal data — only a short error code, item count and a
 * phone/desktop flag.
 * @param {{ errorCode: string, itemCount: number }} attempt
 */
export function logClientCheckoutFailure({ errorCode, itemCount }) {
  try {
    fetch('/api/log-checkout-attempt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ errorCode, itemCount, isMobile: isMobileViewport() }),
      keepalive: true,
    }).catch(() => {})
  } catch {
    // Logging must never affect checkout.
  }
}
