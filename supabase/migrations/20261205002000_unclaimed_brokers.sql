-- Unclaimed broker profiles: Purvey builds a brokerage's profile from public
-- information, publishes it marked "unclaimed", and the brokerage claims it
-- free (or asks for it to be removed).

-- A retailer the broker names on its website, call frequency unknown.
alter type public.call_frequency add value if not exists 'listed';

alter table public.broker_listings
  add column if not exists claim_status text not null default 'claimed' check (claim_status in ('claimed', 'unclaimed')),
  add column if not exists source_url text check (source_url is null or source_url ~* '^https?://'),
  add column if not exists imported_at timestamptz,
  add column if not exists claim_invited_at timestamptz,
  add column if not exists claim_invites smallint not null default 0,
  add column if not exists claim_optout_at timestamptz;

-- Requests to claim or remove an unclaimed profile. Service role only (no grants, no policies).
create table if not exists public.claim_requests (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.broker_listings(id) on delete cascade,
  kind text not null check (kind in ('claim', 'remove')),
  name text check (name is null or char_length(name) <= 120),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  domain_match boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'emailed', 'done', 'rejected')),
  nonce text,
  decided_by uuid references public.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists claim_requests_listing on public.claim_requests (listing_id, created_at desc);
alter table public.claim_requests enable row level security;
revoke all on public.claim_requests from anon, authenticated;

-- Imported (unclaimed) profiles going live shouldn't email Purvey's admins one by one.
create or replace function public.listing_status_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_kind text; v_name text;
begin
  if new.status is not distinct from old.status and new.admin_paused is not distinct from old.admin_paused then return new; end if;
  select name into v_name from public.organizations where id = new.org_id;
  v_kind := case
    when new.status = 'submitted' and old.status = 'draft' then 'listing_submitted'
    when new.status = 'live' and old.status <> 'live' then 'listing_live'
    when new.status = 'paused' and old.status = 'live' then 'listing_paused'
    when new.admin_paused and not old.admin_paused then 'listing_paused'
    else null end;
  if v_kind is null then return new; end if;
  insert into public.email_outbox (to_user_id, kind, payload)
  select m.user_id, v_kind, jsonb_build_object('broker', v_name, 'by_admin', new.admin_paused and not old.admin_paused)
    from public.org_members m where m.org_id = new.org_id and m.role = 'owner';
  if v_kind = 'listing_submitted' and new.claim_status <> 'unclaimed' then
    perform public.enqueue_admin_email('admin_listing_submitted', jsonb_build_object('broker', v_name, 'listing_id', new.id));
  end if;
  return new;
end $$;

-- Brokerages that asked to be removed: the importer never lists them again.
create table if not exists public.removed_brokers (
  domain text primary key check (domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$'),
  name text,
  removed_at timestamptz not null default now()
);
alter table public.removed_brokers enable row level security;
revoke all on public.removed_brokers from anon, authenticated;
