BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('30000000-0000-4000-8000-000000000031','ep-verify-manager@example.invalid',now()),
 ('30000000-0000-4000-8000-000000000032','ep-verify-unit@example.invalid',now());
INSERT INTO ep_security.allowed_accounts(email,scope,can_write) VALUES
 ('ep-verify-manager@example.invalid','geral',true),('ep-verify-unit@example.invalid','barra',true);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000031',true);
DO $$ DECLARE e uuid; e2 uuid; q uuid; q2 uuid; stale uuid; BEGIN
 INSERT INTO public.ep_records(kind,scope,name,stage) VALUES('funil','barra','Fictício verificação','Fechado') RETURNING id INTO e;
 INSERT INTO public.ep_records(kind,scope,name,stage) VALUES('funil','recreio','Fictício outro','Fechado') RETURNING id INTO e2;
 INSERT INTO public.ep_contract_link_requests(record_id,record_revision,provider_id) VALUES(e,1,'fake-verified-id') RETURNING id INTO q;
 INSERT INTO public.ep_contract_link_requests(record_id,record_revision,provider_id) VALUES(e2,1,'fake-verified-id') RETURNING id INTO q2;
 INSERT INTO public.ep_contract_link_requests(record_id,record_revision,provider_id) VALUES(e2,1,'fake-stale-id') RETURNING id INTO stale;
 PERFORM set_config('ep.verify.event',e::text,true); PERFORM set_config('ep.verify.event2',e2::text,true);
 PERFORM set_config('ep.verify.request',q::text,true); PERFORM set_config('ep.verify.request2',q2::text,true); PERFORM set_config('ep.verify.stale',stale::text,true);
 BEGIN PERFORM public.ep_verify_contract_link(q,auth.uid(),'fake-verified-id',e::text,'signed'); RAISE EXCEPTION 'client approved'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SET LOCAL ROLE service_role;
DO $$ DECLARE q uuid:=current_setting('ep.verify.request')::uuid; e text:=current_setting('ep.verify.event'); a uuid:='30000000-0000-4000-8000-000000000031'; c uuid; BEGIN
 BEGIN PERFORM public.ep_verify_contract_link(q,'30000000-0000-4000-8000-000000000032','fake-verified-id',e,'signed'); RAISE EXCEPTION 'unit approved'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.ep_verify_contract_link(q,a,'fake-verified-id','wrong','signed'); RAISE EXCEPTION 'wrong deal accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.ep_verify_contract_link(q,a,'wrong',e,'signed'); RAISE EXCEPTION 'wrong provider accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 c:=public.ep_verify_contract_link(q,a,'fake-verified-id',e,'signed');
 IF c IS NULL OR NOT EXISTS(SELECT 1 FROM public.ep_contracts WHERE id=c AND record_id=e::uuid AND state='signed' AND object_path IS NULL AND sha256 IS NULL) THEN RAISE EXCEPTION 'approved link invalid'; END IF;
 IF public.ep_verify_contract_link(q,a,'fake-verified-id',e,'signed') IS DISTINCT FROM c THEN RAISE EXCEPTION 'not idempotent'; END IF;
 BEGIN PERFORM public.ep_verify_contract_link(current_setting('ep.verify.request2')::uuid,a,'fake-verified-id',current_setting('ep.verify.event2'),'signed'); RAISE EXCEPTION 'cross-event duplicate'; EXCEPTION WHEN unique_violation THEN NULL; END;
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000031',true);
UPDATE public.ep_records SET name='Fictício revisão alterada' WHERE id=current_setting('ep.verify.event2')::uuid;
SET LOCAL ROLE service_role;
DO $$ BEGIN
 BEGIN PERFORM public.ep_verify_contract_link(current_setting('ep.verify.stale')::uuid,'30000000-0000-4000-8000-000000000031','fake-stale-id',current_setting('ep.verify.event2'),'signed'); RAISE EXCEPTION 'stale accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 IF (SELECT count(*) FROM public.ep_contracts WHERE provider_id LIKE 'fake-%')<>1 THEN RAISE EXCEPTION 'unexpected contracts'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN IF has_function_privilege('anon','public.ep_verify_contract_link(uuid,uuid,text,text,text)','EXECUTE') OR has_function_privilege('authenticated','ep_security.verify_contract_link(uuid,uuid,text,text,text)','EXECUTE') THEN RAISE EXCEPTION 'client access'; END IF; END $$;
ROLLBACK;