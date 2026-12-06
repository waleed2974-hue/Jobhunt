-- JobBot schema (Postgres). Run with: npm run db:migrate
create table if not exists profile (
  id int primary key default 1 check (id = 1),
  cv_text text,
  cv_json jsonb,
  prefs jsonb,
  updated_at timestamptz default now()
);

create table if not exists runs (
  id serial primary key,
  trigger text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  results int not null default 0,
  new_jobs int not null default 0,
  scored int not null default 0,
  shown int not null default 0,
  note text
);

create table if not exists searches (
  id serial primary key,
  run_id int references runs(id) on delete cascade,
  source text not null,
  query text not null,
  location text,
  results int not null default 0,
  new_jobs int not null default 0,
  error text,
  created_at timestamptz not null default now()
);

create table if not exists jobs (
  id serial primary key,
  run_id int references runs(id) on delete set null,
  search_id int references searches(id) on delete set null,
  source text not null,
  url text not null unique,
  title text not null,
  company text,
  location text,
  email text,
  apply_links jsonb not null default '[]',
  description text,
  posted text,
  score int,
  reason text,
  status text not null default 'new',
  found_at timestamptz not null default now()
);
create index if not exists jobs_status_idx on jobs(status);
create index if not exists jobs_title_company_idx on jobs(lower(title), lower(coalesce(company, '')));

create table if not exists applications (
  id serial primary key,
  job_id int references jobs(id) on delete cascade,
  method text not null,               -- email | link
  to_email text,
  subject text,
  cover_letter text,
  resume_name text,
  resume_b64 text,
  kw_missing jsonb,
  msg_id text,
  status text not null default 'sent',
  sent_at timestamptz not null default now()
);

create table if not exists mail_events (
  id serial primary key,
  uid text unique,
  from_addr text,
  subject text,
  type text,
  company text,
  summary text,
  action text,
  deadline text,
  application_id int references applications(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists usage (
  date text primary key,
  llm_tokens int not null default 0,
  searches int not null default 0,
  sends int not null default 0
);

create table if not exists kv (k text primary key, v text);

create table if not exists login_attempts (
  ip text not null,
  at timestamptz not null default now()
);
create index if not exists login_attempts_ip_idx on login_attempts(ip, at);
