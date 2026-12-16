-- Email signup bot protection.
-- Adds triage columns to email_signups and flags existing bot rows.
-- Rows are never deleted: suspected bots stay in the table with status 'suspected_bot'.
--
-- The gmail rule below must stay in sync with isSuspectedGmailBot in api/email-signup.js:
-- domain is gmail.com, and the part before the @ has 2 or more dots and at least one digit.

-- api/email-signup.js already writes `source`, but no earlier migration created it.
-- No-op on the live table; keeps a fresh database in step with production.
alter table public.email_signups
  add column if not exists source text;

alter table public.email_signups
  add column if not exists status text not null default 'ok'
    constraint email_signups_status_check check (status in ('ok', 'suspected_bot')),
  add column if not exists flag_reason text,
  add column if not exists ip_hash text;

-- Per-IP rate limit lookup: rows for one ip_hash in the last hour.
create index if not exists email_signups_ip_hash_created_at_idx
  on public.email_signups (ip_hash, created_at);

update public.email_signups
set status = 'suspected_bot',
    flag_reason = 'gmail_dots_digits'
where status = 'ok'
  and lower(split_part(email, '@', 2)) = 'gmail.com'
  and length(split_part(email, '@', 1)) - length(replace(split_part(email, '@', 1), '.', '')) >= 2
  and split_part(email, '@', 1) ~ '[0-9]';

-- RLS stays on with no policies: only the server (service role) reads or writes this table.
