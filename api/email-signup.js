import crypto from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Submits faster than this after the form appeared are dropped as bots. */
export const MIN_FILL_MS = 3000
/** Rows allowed per hashed IP inside RATE_WINDOW_MS before new signups are dropped. */
export const RATE_LIMIT_PER_WINDOW = 3
export const RATE_WINDOW_MS = 60 * 60 * 1000
const DEFAULT_IP_SALT = 'retro-charm-email-signup-v1'

/** Postgres / PostgREST codes meaning a column does not exist (migration not applied yet). */
const MISSING_COLUMN_CODES = new Set(['42703', 'PGRST204'])

let clientOverride = null

/** Test hook: inject a fake Supabase client (pass null to restore the real one). */
export function __setEmailSignupClientForTests(client) {
  clientOverride = client
}

function getSupabaseAdmin() {
  if (clientOverride) return clientOverride

  const url = process.env.SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !serviceRoleKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
  }

  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

/**
 * Bot pattern seen in production: gmail.com addresses whose part before the @
 * has 2 or more dots and at least one digit. Must stay in sync with the UPDATE in
 * supabase/migrations/20261216000000_email_signup_bot_check.sql.
 */
export function isSuspectedGmailBot(email) {
  const at = email.lastIndexOf('@')
  if (at < 1) return false
  const local = email.slice(0, at)
  const domain = email.slice(at + 1).toLowerCase()
  if (domain !== 'gmail.com') return false
  const dots = local.split('.').length - 1
  return dots >= 2 && /[0-9]/.test(local)
}

/** First entry of x-forwarded-for, else the socket address. */
function clientIp(req) {
  const fwd = req.headers?.['x-forwarded-for']
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim()
  return first || req.socket?.remoteAddress || null
}

export function hashIp(ip) {
  if (!ip) return null
  const salt = process.env.EMAIL_SIGNUP_IP_SALT || DEFAULT_IP_SALT
  return crypto.createHash('sha256').update(`${salt}:${ip}`).digest('hex')
}

function isMissingColumnError(error) {
  if (!error) return false
  if (MISSING_COLUMN_CODES.has(error.code)) return true
  return /column/i.test(error.message ?? '') && /(does not exist|could not find)/i.test(error.message ?? '')
}

/** True when this ip_hash already has RATE_LIMIT_PER_WINDOW rows in the last hour. Fails open. */
async function isRateLimited(supabase, ipHash) {
  if (!ipHash) return false
  const since = new Date(Date.now() - RATE_WINDOW_MS).toISOString()
  const { count, error } = await supabase
    .from('email_signups')
    .select('id', { count: 'exact', head: true })
    .eq('ip_hash', ipHash)
    .gte('created_at', since)
  if (error) {
    if (!isMissingColumnError(error)) console.error('[email-signup] rate-limit lookup failed:', error)
    return false
  }
  return (count ?? 0) >= RATE_LIMIT_PER_WINDOW
}

function parseBody(req) {
  const body = req.body ?? {}
  if (typeof body !== 'string') return body
  try {
    return JSON.parse(body)
  } catch {
    return {}
  }
}

/**
 * Persist an email signup to Supabase.
 *
 * Every outcome a visitor (or bot) can reach after a valid-looking submit is the same
 * 200 { ok: true }: dropped bots, flagged bots, rate-limited IPs, duplicates and
 * storage errors all look like success, so bots get no signal to adapt to.
 *
 * Dropped without storing: honeypot filled, submitted under MIN_FILL_MS after the form
 * appeared, or the hashed IP already has RATE_LIMIT_PER_WINDOW rows in the last hour.
 * Stored as status 'suspected_bot': the gmail dots-and-digit pattern, or no fill time sent
 * (a direct API post, or a page loaded before this check shipped).
 * If the bot-check columns don't exist yet, falls back to storing just email and source.
 */
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const body = parseBody(req)

  const honeypot = typeof body.website === 'string' ? body.website.trim() : ''
  if (honeypot) {
    return res.status(200).json({ ok: true })
  }

  const elapsedMs = typeof body.elapsedMs === 'number' && Number.isFinite(body.elapsedMs) ? body.elapsedMs : null
  if (elapsedMs !== null && elapsedMs < MIN_FILL_MS) {
    return res.status(200).json({ ok: true })
  }

  const rawEmail = typeof body.email === 'string' ? body.email.trim() : ''
  const email = rawEmail.toLowerCase()
  const source = typeof body.source === 'string' && body.source.trim() ? body.source.trim() : null

  if (!email || !EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'A valid email is required' })
  }

  let status = 'ok'
  let flagReason = null
  if (isSuspectedGmailBot(email)) {
    status = 'suspected_bot'
    flagReason = 'gmail_dots_digits'
  } else if (elapsedMs === null) {
    status = 'suspected_bot'
    flagReason = 'missing_fill_time'
  }

  try {
    const supabase = getSupabaseAdmin()
    const ipHash = hashIp(clientIp(req))

    if (await isRateLimited(supabase, ipHash)) {
      return res.status(200).json({ ok: true })
    }

    const upsertOpts = { onConflict: 'email', ignoreDuplicates: true }
    let { error } = await supabase
      .from('email_signups')
      .upsert({ email, source, status, flag_reason: flagReason, ip_hash: ipHash }, upsertOpts)

    if (error && isMissingColumnError(error)) {
      // Bot-check migration not applied yet: store the signup the old way.
      ;({ error } = await supabase.from('email_signups').upsert({ email, source }, upsertOpts))
    }

    if (error) {
      console.error('[email-signup] Supabase error:', error)
    }
  } catch (error) {
    console.error('[email-signup] unexpected error:', error)
  }

  // Same answer whatever happened above; email capture should not block UX.
  return res.status(200).json({ ok: true })
}
