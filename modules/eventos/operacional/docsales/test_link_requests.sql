BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('20000000-0000-4000-8000-000000000031','ep-link-manager@example.invalid',now()),
 ('20000000-0000-4000-8000-000000000032','ep-link-unit@example.invalid',now()),
 ('20000000-0000-4000-8000-000000000033','ep-link-readonly@example.invalid',now()),
 ('20000000-0000-4000-8000-000000000034','ep-link-noaccess@example.invalid',now());
INSERT INTO ep_security.allowed_accounts(email,scope,can_write) VALUES
 ('ep-link-manager@example.invalid','geral',true),('ep-link-unit@example.invalid','barra',true),
 ('ep-link-readonly@example.invalid','geral',false);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000031',true);
DO $$ DECLARE e uuid; lead uuid; BEGIN
 IF NOT public.ep_can_request_contract_link() THEN RAISE EXCEPTION 'manager denied'; END IF;
 INSERT INTO public.ep_records(kind,scope,name,stage) VALUES('funil','barra','Fictício vínculo','Fechado') RETURNING id INTO e;
 INSERT INTO public.ep_records(kind,scope,name,stage) VALUES('funil','barra','Fictício lead','Lead') RETURNING id INTO lead;
 PERFORM set_config('ep.test.record',e::text,true);
 INSERT INTO public.ep_contract_link_requests(record_id,record_revision,provider_id) VALUES(e,1,'fiction-link-id');
 IF NOT EXISTS(SELECT 1 FROM public.ep_contract_link_requests WHERE record_id=e AND state='pending_review') THEN RAISE EXCEPTION 'request not visible'; END IF;
 IF EXISTS(SELECT 1 FROM public.ep_contracts WHERE record_id=e) THEN RAISE EXCEPTION 'unexpected actual link'; END IF;
 BEGIN INSERT INTO public.ep_contract_link_requests(record_id,record_revision,provider_id) VALUES(e,1,'fiction-link-id'); RAISE EXCEPTION 'duplicate accepted'; EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN INSERT INTO public.ep_contract_link_requests(record_id,record_revision,provider_id) VALUES(e,2,'stale-id'); RAISE EXCEPTION 'stale accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO public.ep_contract_link_requests(record_id,record_revision,provider_id) VALUES(lead,1,'lead-id'); RAISE EXCEPTION 'lead accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO public.ep_contract_link_requests(record_id,record_revision,provider_id) VALUES(e,1,'https://invalid.example/file'); RAISE EXCEPTION 'url accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE public.ep_contract_link_requests SET provider_id='tampered' WHERE record_id=e; RAISE EXCEPTION 'update allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN DELETE FROM public.ep_contract_link_requests WHERE record_id=e; RAISE EXCEPTION 'delete allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000032',true);
DO $$ BEGIN
 IF public.ep_can_request_contract_link() OR EXISTS(SELECT 1 FROM public.ep_contract_link_requests) THEN RAISE EXCEPTION 'unit access'; END IF;
 BEGIN INSERT INTO public.ep_contract_link_requests(record_id,record_revision,provider_id) VALUES(current_setting('ep.test.record')::uuid,1,'unit-id'); RAISE EXCEPTION 'unit insert allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000033',true);
DO $$ BEGIN IF public.ep_can_request_contract_link() OR EXISTS(SELECT 1 FROM public.ep_contract_link_requests) THEN RAISE EXCEPTION 'readonly access'; END IF; END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000034',true);
DO $$ BEGIN IF public.ep_can_request_contract_link() OR EXISTS(SELECT 1 FROM public.ep_contract_link_requests) THEN RAISE EXCEPTION 'unlisted access'; END IF; END $$;
RESET ROLE;
DO $$ BEGIN
 IF has_table_privilege('anon','public.ep_contract_link_requests','SELECT') OR has_function_privilege('anon','public.ep_can_request_contract_link()','EXECUTE') THEN RAISE EXCEPTION 'anon access'; END IF;
END $$;
ROLLBACK;