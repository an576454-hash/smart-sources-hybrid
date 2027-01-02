-- Smart Sources Hybrid: run once in Supabase > SQL Editor (safe to re-run)
create table if not exists apps (
  id text primary key, name text not null, category text not null,
  key_hash text unique, active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists sources (
  id bigint generated always as identity primary key,
  name text not null unique, url text not null,
  adapter text not null check (adapter in ('frankfurter','opentdb','thesportsdb','rss','json','daleelak')),
  category text not null, config jsonb not null default '{}',
  interval_minutes int not null default 360 check (interval_minutes >= 15),
  reliability int not null default 50 check (reliability between 0 and 100),
  enabled boolean not null default false,
  terms_verified boolean not null default false, terms_note text,
  backup_source_id bigint references sources(id) on delete set null,
  status text not null default 'never_run',
  consecutive_failures int not null default 0, last_error text,
  last_success_at timestamptz, next_run_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create table if not exists items (
  id bigint generated always as identity primary key,
  source_id bigint not null references sources(id) on delete cascade,
  category text not null, kind text not null, dedupe_key text not null,
  title text not null, value numeric, data jsonb not null default '{}',
  url text, published_at timestamptz,
  verification text not null default 'single_source',
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (source_id, dedupe_key)
);
create index if not exists items_cat on items (category, published_at desc);
create index if not exists items_key on items (category, dedupe_key);
create table if not exists runs (
  id bigint generated always as identity primary key,
  source_id bigint references sources(id) on delete cascade,
  ok boolean not null, item_count int not null default 0,
  duration_ms int not null default 0, error text,
  created_at timestamptz not null default now()
);

-- Cross-source comparison: corroborated / conflicted (>1% numeric difference)
create or replace function refresh_verification(p_category text) returns void
language sql as $$
  with g as (
    select dedupe_key,
      case when count(distinct source_id) < 2 then 'single_source'
           when min(value) is not null and max(value) - min(value) > abs(min(value)) * 0.01 then 'conflicted'
           else 'corroborated' end as v
    from items where category = p_category group by dedupe_key
  )
  update items i set verification = g.v from g
  where i.category = p_category and i.dedupe_key = g.dedupe_key and i.verification <> g.v;
$$;

create or replace function cleanup_old() returns void language sql as $$
  delete from runs where created_at < now() - interval '14 days';
  delete from items where last_seen_at < now() - interval '90 days';
$$;

create or replace function engine_stats() returns json language sql as $$
  select json_build_object(
    'sources', (select count(*) from sources),
    'active', (select count(*) from sources where enabled),
    'disabled', (select count(*) from sources where not enabled),
    'failing', (select count(*) from sources where status = 'error'),
    'items', (select count(*) from items),
    'conflicted', (select count(*) from items where verification = 'conflicted'),
    'avg_ms_24h', (select coalesce(round(avg(duration_ms)),0) from runs where created_at > now() - interval '24 hours'),
    'errors_24h', (select count(*) from runs where not ok and created_at > now() - interval '24 hours'));
$$;

-- Only the Worker (secret key) may access data
alter table apps enable row level security;
alter table sources enable row level security;
alter table items enable row level security;
alter table runs enable row level security;
revoke all on apps, sources, items, runs from anon, authenticated;
grant usage on schema public to service_role;
grant all on apps, sources, items, runs to service_role;
grant usage, select on all sequences in schema public to service_role;
revoke execute on function refresh_verification(text), cleanup_old(), engine_stats() from public, anon, authenticated;
grant execute on function refresh_verification(text), cleanup_old(), engine_stats() to service_role;

insert into apps (id, name, category) values
  ('hearth','Hearth','economy'), ('sportora','SPORTORA','sports'),
  ('moqim','مُقيم','gulf'), ('tahadi9','تحدي 9','challenges')
on conflict (id) do nothing;

insert into sources (name, url, adapter, category, interval_minutes, reliability, enabled, terms_verified, terms_note) values
  ('Frankfurter reference rates',
   'https://api.frankfurter.dev/v2/rates?base=USD&quotes=EGP,SAR,AED,KWD,QAR,BHD,OMR,EUR,GBP',
   'frankfurter','economy',360,80,true,true,
   'Free incl. commercial use. Daily reference rates, NOT bank buy/sell prices. Underlying data subject to providers terms.'),
  ('Open Trivia DB',
   'https://opentdb.com/api.php?amount=20&encode=url3986',
   'opentdb','challenges',720,60,true,true,
   'CC BY-SA 4.0: attribution and share-alike required. 1 request per 5s. English only.'),
  ('TheSportsDB - EPL next events (testing only)',
   'https://www.thesportsdb.com/api/v1/json/123/eventsnextleague.php?id=4328',
   'thesportsdb','sports',360,50,false,false,
   'Free key is for development only; publishing an app to a store needs a paid subscription.')
on conflict (name) do nothing;

insert into sources (name, url, adapter, category, interval_minutes, reliability, enabled, terms_verified, terms_note) values
  ('Daleelak bank rates', 'https://getdaleelak.com/api/v1/feed.json', 'daleelak', 'economy', 60, 60, true, true,
   'Free incl. commercial use. Show a visible Daleelak link and an indicative-rates note. No resale, no own public API, no long per-seller archive.')
on conflict (name) do nothing;
