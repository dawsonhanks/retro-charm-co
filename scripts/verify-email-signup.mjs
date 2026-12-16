/**
 * Email signup bot-protection suite (api/email-signup.js).
 * Run: npx vite-node scripts/verify-email-signup.mjs
 *
 * Uses an in-memory fake Supabase client — never the live database.
 */
import handler, {
  __setEmailSignupClientForTests,
  hashIp,
  isSuspectedGmailBot,
} from '../api/email-signup.js'

function assert(condition, message) {
  if (!condition) throw new Error(`FAIL: ${message}`)
}

const results = []
function pass(name) {
  results.push(name)
}

delete process.env.SUPABASE_URL
delete process.env.SUPABASE_SERVICE_ROLE_KEY
delete process.env.EMAIL_SIGNUP_IP_SALT

/**
 * Minimal fake of the supabase-js calls the handler makes:
 *   from('email_signups').upsert(row, { onConflict: 'email', ignoreDuplicates: true })
 *   from('email_signups').select('id', { count, head }).eq('ip_hash', h).gte('created_at', iso)
 * legacy: true simulates the table before the bot-check migration (no status/flag_reason/ip_hash).
 */
function fakeSupabase({ legacy = false } = {}) {
  const rows = []
  const NEW_COLUMNS = ['status', 'flag_reason', 'ip_hash']
  return {
    rows,
    from(table) {
      assert(table === 'email_signups', `unexpected table ${table}`)
      return {
        async upsert(row, opts) {
          assert(opts?.onConflict === 'email' && opts?.ignoreDuplicates === true, 'upsert options')
          const missing = Object.keys(row).find((k) => legacy && NEW_COLUMNS.includes(k))
          if (missing) {
            return {
              error: { code: 'PGRST204', message: `Could not find the '${missing}' column of 'email_signups' in the schema cache` },
            }
          }
          if (rows.some((r) => r.email === row.email)) return { error: null }
          rows.push({
            ...(legacy ? {} : { status: 'ok', flag_reason: null, ip_hash: null }),
            ...row,
            created_at: new Date().toISOString(),
          })
          return { error: null }
        },
        select() {
          const filters = []
          const query = {
            eq(col, val) {
              filters.push((r) => r[col] === val)
              return query
            },
            gte(col, val) {
              filters.push((r) => r[col] >= val)
              return query
            },
            then(resolve) {
              if (legacy) {
                resolve({ count: null, error: { code: '42703', message: 'column email_signups.ip_hash does not exist' } })
                return
              }
              resolve({ count: rows.filter((r) => filters.every((f) => f(r))).length, error: null })
            },
          }
          return query
        },
      }
    },
  }
}

function mockRes() {
  return {
    statusCode: null,
    body: undefined,
    status(code) {
      this.statusCode = code
      return this
    },
    json(payload) {
      this.body = payload
      return this
    },
  }
}

let ipCounter = 0
async function post(body, { ip = `203.0.113.${++ipCounter}` } = {}) {
  const res = mockRes()
  await handler({ method: 'POST', body, headers: { 'x-forwarded-for': `${ip}, 10.0.0.1` } }, res)
  return res
}

function assertLooksLikeSuccess(res, label) {
  assert(res.statusCode === 200, `${label}: status 200 (got ${res.statusCode})`)
  assert(JSON.stringify(res.body) === '{"ok":true}', `${label}: body is exactly {ok:true} (got ${JSON.stringify(res.body)})`)
}

const HUMAN = { website: '', elapsedMs: 8000, source: 'footer' }

// ── Gmail rule ───────────────────────────────────────────────────────────
assert(isSuspectedGmailBot('a.b.c1@gmail.com'), 'rule: 2 dots + digit on gmail')
assert(isSuspectedGmailBot('j.o.h.n9@GMAIL.com'), 'rule: domain case-insensitive')
assert(!isSuspectedGmailBot('a.b.c@gmail.com'), 'rule: no digit')
assert(!isSuspectedGmailBot('a.b1@gmail.com'), 'rule: only 1 dot')
assert(!isSuspectedGmailBot('a.b.c1@yahoo.com'), 'rule: not gmail')
assert(!isSuspectedGmailBot('jane.doe@gmail.com'), 'rule: real-looking gmail')
pass('gmail dots+digit rule matches only the bot pattern')

// ── Normal signup stored as ok ───────────────────────────────────────────
{
  const db = fakeSupabase()
  __setEmailSignupClientForTests(db)
  const res = await post({ ...HUMAN, email: '  Jane.Doe@Example.com ' }, { ip: '198.51.100.7' })
  assertLooksLikeSuccess(res, 'normal')
  assert(db.rows.length === 1, 'normal: one row stored')
  const row = db.rows[0]
  assert(row.email === 'jane.doe@example.com', 'normal: email trimmed + lowercased')
  assert(row.source === 'footer', 'normal: source stored')
  assert(row.status === 'ok' && row.flag_reason === null, 'normal: status ok, no flag')
  assert(row.ip_hash === hashIp('198.51.100.7'), 'normal: ip_hash is hash of first x-forwarded-for entry')
  assert(/^[0-9a-f]{64}$/.test(row.ip_hash) && !row.ip_hash.includes('198.51'), 'normal: ip_hash is sha256 hex, no raw IP')
  pass('normal signup stored with status ok and hashed IP')
}

// ── Salt env var changes the hash ────────────────────────────────────────
{
  const fallback = hashIp('198.51.100.7')
  process.env.EMAIL_SIGNUP_IP_SALT = 'another-salt'
  assert(hashIp('198.51.100.7') !== fallback, 'salt: EMAIL_SIGNUP_IP_SALT is used')
  delete process.env.EMAIL_SIGNUP_IP_SALT
  pass('EMAIL_SIGNUP_IP_SALT changes the hash; fixed fallback otherwise')
}

// ── Honeypot: not stored, looks like success ─────────────────────────────
{
  const db = fakeSupabase()
  __setEmailSignupClientForTests(db)
  const res = await post({ ...HUMAN, email: 'bot@example.com', website: 'https://spam.example' })
  assertLooksLikeSuccess(res, 'honeypot')
  assert(db.rows.length === 0, 'honeypot: nothing stored')
  pass('honeypot signup not stored, answers {ok:true}')
}

// ── Too fast: not stored, looks like success ─────────────────────────────
{
  const db = fakeSupabase()
  __setEmailSignupClientForTests(db)
  const res = await post({ ...HUMAN, email: 'fast@example.com', elapsedMs: 1200 })
  assertLooksLikeSuccess(res, 'too fast')
  assert(db.rows.length === 0, 'too fast: nothing stored')
  const edge = await post({ ...HUMAN, email: 'edge@example.com', elapsedMs: 2999 })
  assertLooksLikeSuccess(edge, 'too fast edge')
  assert(db.rows.length === 0, 'too fast: 2999ms not stored')
  await post({ ...HUMAN, email: 'ontime@example.com', elapsedMs: 3000 })
  assert(db.rows.length === 1 && db.rows[0].status === 'ok', 'exactly 3000ms is stored as ok')
  pass('submit under 3s not stored, answers {ok:true}; 3000ms is stored')
}

// ── Gmail bot pattern stored as suspected_bot ────────────────────────────
{
  const db = fakeSupabase()
  __setEmailSignupClientForTests(db)
  const res = await post({ ...HUMAN, email: 'ja.ck.so.n42@gmail.com' })
  assertLooksLikeSuccess(res, 'gmail bot')
  assert(db.rows.length === 1, 'gmail bot: row stored')
  assert(db.rows[0].status === 'suspected_bot', 'gmail bot: status suspected_bot')
  assert(db.rows[0].flag_reason === 'gmail_dots_digits', 'gmail bot: flag_reason')
  pass('gmail address with 3 dots + digit stored as suspected_bot')
}

// ── No fill time sent: stored but flagged ────────────────────────────────
{
  const db = fakeSupabase()
  __setEmailSignupClientForTests(db)
  const res = await post({ email: 'direct@example.com', source: 'footer' })
  assertLooksLikeSuccess(res, 'missing elapsedMs')
  assert(db.rows.length === 1 && db.rows[0].status === 'suspected_bot', 'missing elapsedMs: stored as suspected_bot')
  assert(db.rows[0].flag_reason === 'missing_fill_time', 'missing elapsedMs: flag_reason')
  pass('signup without fill time stored as suspected_bot (missing_fill_time)')
}

// ── Rate limit: 3 rows per ip_hash per hour ──────────────────────────────
{
  const db = fakeSupabase()
  __setEmailSignupClientForTests(db)
  const ip = '192.0.2.50'
  for (let i = 1; i <= 3; i++) await post({ ...HUMAN, email: `person${i}@example.com` }, { ip })
  assert(db.rows.length === 3, 'rate limit: first 3 stored')
  const res = await post({ ...HUMAN, email: 'person4@example.com' }, { ip })
  assertLooksLikeSuccess(res, 'rate limited')
  assert(db.rows.length === 3, 'rate limit: 4th from same IP not stored')
  await post({ ...HUMAN, email: 'other@example.com' }, { ip: '192.0.2.51' })
  assert(db.rows.length === 4, 'rate limit: other IP unaffected')
  // Rows older than an hour don't count.
  for (const r of db.rows) r.created_at = new Date(Date.now() - 61 * 60 * 1000).toISOString()
  await post({ ...HUMAN, email: 'person5@example.com' }, { ip })
  assert(db.rows.length === 5, 'rate limit: window expires after an hour')
  pass('4th signup from one IP within an hour not stored; window is one hour')
}

// ── Migration not applied yet: falls back to email + source ──────────────
{
  const db = fakeSupabase({ legacy: true })
  __setEmailSignupClientForTests(db)
  const res = await post({ ...HUMAN, email: 'legacy@example.com' })
  assertLooksLikeSuccess(res, 'legacy')
  assert(db.rows.length === 1, 'legacy: row stored')
  assert(JSON.stringify(Object.keys(db.rows[0]).sort()) === '["created_at","email","source"]', 'legacy: only email + source written')
  pass('without the new columns, falls back to storing email + source')
}

// ── Storage failure and duplicates still look like success ───────────────
{
  __setEmailSignupClientForTests({
    from: () => ({
      upsert: async () => ({ error: { code: '500', message: 'boom' } }),
      select: () => {
        const q = { eq: () => q, gte: () => q, then: (r) => r({ count: 0, error: null }) }
        return q
      },
    }),
  })
  const realError = console.error
  console.error = () => {}
  const res = await post({ ...HUMAN, email: 'err@example.com' })
  console.error = realError
  assertLooksLikeSuccess(res, 'storage error')

  const db = fakeSupabase()
  __setEmailSignupClientForTests(db)
  await post({ ...HUMAN, email: 'dup@example.com' })
  const dup = await post({ ...HUMAN, email: 'dup@example.com' })
  assertLooksLikeSuccess(dup, 'duplicate')
  assert(db.rows.length === 1, 'duplicate: one row')
  pass('storage errors and duplicates answer {ok:true}')
}

// ── Invalid email and wrong method unchanged ─────────────────────────────
{
  __setEmailSignupClientForTests(fakeSupabase())
  const bad = await post({ ...HUMAN, email: 'not-an-email' })
  assert(bad.statusCode === 400, 'invalid email: 400')
  const res = mockRes()
  await handler({ method: 'GET', headers: {} }, res)
  assert(res.statusCode === 405, 'GET: 405')
  pass('invalid email 400, non-POST 405 (unchanged)')
}

__setEmailSignupClientForTests(null)
for (const name of results) console.log(`✓ ${name}`)
console.log(`\nverify-email-signup: ${results.length} checks passed`)
