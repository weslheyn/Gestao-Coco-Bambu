create table public.ep_docsales_catalog (
 id text primary key check(id='recreio'),
 captured_at timestamptz not null default now(),
 catalog jsonb not null check(jsonb_typeof(catalog)='object')
);
alter table public.ep_docsales_catalog enable row level security;
revoke all on public.ep_docsales_catalog from public, anon, authenticated;
grant select on public.ep_docsales_catalog to authenticated;
create policy ep_docsales_catalog_manager_read on public.ep_docsales_catalog for select to authenticated using ((select public.ep_can_request_contract_link()));
comment on table public.ep_docsales_catalog is 'Sanitized read-only official DocSales catalog snapshot, never credentials, customers, documents or PDFs.';
