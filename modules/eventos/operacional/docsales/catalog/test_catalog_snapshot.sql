-- Executado na homologação, usuários fictícios e rollback.
begin;
insert into auth.users(id,email,email_confirmed_at) values ('10000000-0000-4000-8000-000000000101','ep-catalog-general@example.invalid',now()),('10000000-0000-4000-8000-000000000102','ep-catalog-unit@example.invalid',now());
insert into ep_security.allowed_accounts(email,scope,can_write) values ('ep-catalog-general@example.invalid','geral',true),('ep-catalog-unit@example.invalid','recreio',true);
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000102',true);
do $$begin if exists(select 1 from public.ep_docsales_catalog) then raise exception 'unit access leak'; end if; end$$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000101',true);
do $$begin if (select count(*) from public.ep_docsales_catalog)<>1 then raise exception 'manager read failed'; end if; if has_table_privilege('authenticated','public.ep_docsales_catalog','update') then raise exception 'write leak'; end if; end$$;
select 'PASS: confirmed general manager read; unit denied; writes denied' as result;
rollback;
