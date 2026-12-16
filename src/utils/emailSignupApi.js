/**
 * Submit an email to /api/email-signup.
 * Network/server failures are swallowed so the UI can still show success.
 * @param {string} email
 * @param {string} [source]
 * @param {{ website?: string, elapsedMs?: number | null }} [botCheck]
 *   website: the honeypot field's value (real visitors leave it empty).
 *   elapsedMs: milliseconds between the form appearing and the submit.
 */
export async function submitEmailSignup(email, source, botCheck = {}) {
  try {
    const res = await fetch('/api/email-signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        source,
        website: botCheck.website ?? '',
        elapsedMs: botCheck.elapsedMs ?? null,
      }),
    })

    if (!res.ok) {
      console.warn('[email-signup] request failed:', res.status)
      return { ok: false }
    }

    return { ok: true }
  } catch (error) {
    console.warn('[email-signup] network error:', error)
    return { ok: false }
  }
}
