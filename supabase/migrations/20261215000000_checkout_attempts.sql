-- One anonymous row per checkout attempt, for funnel/failure reporting.
--
-- Written only by server code with the service role key
-- (api/create-checkout.js and api/log-checkout-attempt.js via
-- api/_lib/checkoutAttempts.js). No anon/public policies are defined, so row
-- level security blocks all client access.
--
-- Deliberately holds NO personal data: no names, emails, addresses, IPs,
-- user agents, order ids or idempotency keys.
--
-- stage values (see CHECKOUT_ATTEMPT_STAGE in api/_lib/checkoutAttempts.js):
--   client_inventory  browser inventory check failed before the API call
--   request_invalid   request body rejected
--   config            server misconfiguration
--   inventory         server inventory revalidation could not verify stock
--   square            Square Payment Links error / unusable response
--   session_record    checkout_sessions correlation write failed
--   unexpected        unexpected exception
--   created           Payment Link created and returned (ok = true)
-- stage is length-checked rather than enum-checked so a newly added stage is
-- still recorded even before a follow-up migration.
create table if not exists public.checkout_attempts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  stage text not null,
  ok boolean not null,
  error_code text,
  item_count integer,
  is_mobile boolean,
  constraint checkout_attempts_stage_length check (length(stage) between 1 and 32),
  constraint checkout_attempts_error_code_length check (error_code is null or length(error_code) <= 64),
  constraint checkout_attempts_item_count_range check (item_count is null or item_count between 0 and 10000)
);

create index if not exists checkout_attempts_created_at_idx
  on public.checkout_attempts (created_at desc);

create index if not exists checkout_attempts_stage_created_at_idx
  on public.checkout_attempts (stage, created_at desc);

alter table public.checkout_attempts enable row level security;
