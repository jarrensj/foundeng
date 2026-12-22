-- iMessage match alerts: who asked to be texted about new matches for which search.
-- Only the server touches this table, with the service role key. Row level security is on with no
-- policies, so the public anon key can read or write nothing here.

create table public.alert_subscriptions (
  id uuid primary key default gen_random_uuid(),
  -- E.164, e.g. +15555550123. Personal data: never log it.
  phone text not null check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  role text not null check (role in ('eng', 'gtm')),
  intent text not null default '' check (char_length(intent) <= 500),
  interests text[] not null default '{}' check (cardinality(interests) <= 6),
  -- The pooled msgbubbles line that texts this person. A pooled line is reserved per recipient, so it stays fixed.
  from_handle text not null,
  -- Random secret in every unsubscribe link. Unsubscribing deletes the row.
  unsubscribe_token text not null unique,
  -- The consent wording they agreed to, kept as shown.
  consent_text text not null,
  consented_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index alert_subscriptions_phone_created_idx on public.alert_subscriptions (phone, created_at);
create index alert_subscriptions_created_idx on public.alert_subscriptions (created_at);

alter table public.alert_subscriptions enable row level security;
