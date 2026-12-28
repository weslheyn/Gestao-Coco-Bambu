-- Real permissions test, synthetic rows only, rollback.
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('10000000-0000-4000-8000-000000000031','ep-direct-manager@example.invalid',now()),
 ('10000000-0000-4000-8000-000000000032','ep-direct-unit@example.invalid',now());
INSERT INTO ep_security.allowed_accounts(email,scope,can_write) VALUES
 ('ep-direct-manager@example.invalid','geral',true),('ep-direct-unit@example.invalid','recreio',true);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000031',true);
DO $$ DECLARE e uuid; BEGIN
 INSERT INTO public.ep_records(kind,scope,name,stage) VALUES('funil','barra','Fictício - download','Fechado') RETURNING id INTO e;
 PERFORM set_config('ep.test.event',e::text,true);
 BEGIN
 INSERT INTO storage.objects(bucket_id,name) VALUES('eventos-contratos-private','manual/'||e||'/10000000-0000-4000-8000-000000000099.pdf');
 RAISE EXCEPTION 'upload accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
INSERT INTO public.ep_contracts(record_id,provider_id,state) VALUES(current_setting('ep.test.event')::uuid,'fictional-provider-test','signed');
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.ep_contracts WHERE provider_id='fictional-provider-test' AND object_path IS NOT NULL) THEN RAISE EXCEPTION 'unexpected copy'; END IF;
 BEGIN
 INSERT INTO public.ep_contracts(record_id,provider_id,state,object_path) VALUES(current_setting('ep.test.event')::uuid,'fictional-copy-test','signed','test.pdf');
 RAISE EXCEPTION 'copy accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000031',true);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.ep_contracts WHERE provider_id='fictional-provider-test') THEN RAISE EXCEPTION 'manager read failed'; END IF;
 IF has_table_privilege('authenticated','public.ep_contracts','INSERT') OR has_table_privilege('authenticated','public.ep_contracts','UPDATE') THEN RAISE EXCEPTION 'client link mutation'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000032',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.ep_contracts WHERE provider_id='fictional-provider-test') THEN RAISE EXCEPTION 'cross unit access'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF has_table_privilege('anon','public.ep_contracts','SELECT') THEN RAISE EXCEPTION 'anonymous read'; END IF;
END $$;
ROLLBACK;
