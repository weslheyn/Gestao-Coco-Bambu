BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('50000000-0000-4000-8000-000000000031','ep-form-manager@example.invalid',now()),
 ('50000000-0000-4000-8000-000000000032','ep-form-barra@example.invalid',now()),
 ('50000000-0000-4000-8000-000000000033','ep-form-recreio@example.invalid',now());
INSERT INTO ep_security.allowed_accounts(email,scope,can_write) VALUES
 ('ep-form-manager@example.invalid','geral',true),('ep-form-barra@example.invalid','barra',true),('ep-form-recreio@example.invalid','recreio',true);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000031',true);
DO $$ DECLARE e uuid; d uuid; rev bigint; BEGIN
 INSERT INTO public.ep_records(kind,scope,name,stage) VALUES('funil','pendente','Evento fictício','Reunião de alinhamento') RETURNING id INTO e;
 PERFORM set_config('ep.form.record',e::text,true);
 BEGIN INSERT INTO public.ep_contract_drafts(record_id,record_revision,model_intent) VALUES(e,1,'barra_standard'); RAISE EXCEPTION 'pending unit accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.ep_records SET scope='barra' WHERE id=e; RAISE EXCEPTION 'direct scope update'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 rev:=public.ep_classify_event_unit(e,1,'barra');
 IF rev<>2 OR NOT EXISTS(SELECT 1 FROM public.ep_history WHERE record_id=e AND action='unit_classified' AND from_scope='pendente' AND to_scope='barra') THEN RAISE EXCEPTION 'classification not audited'; END IF;
 BEGIN PERFORM public.ep_classify_event_unit(e,2,'recreio'); RAISE EXCEPTION 'reclassification accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN INSERT INTO public.ep_contract_drafts(record_id,record_revision,model_intent) VALUES(e,2,'recreio_standard'); RAISE EXCEPTION 'wrong model intent'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 INSERT INTO public.ep_contract_drafts(record_id,record_revision,model_intent,signer_name,payment_terms) VALUES(e,2,'barra_standard','Fictício','A definir') RETURNING id INTO d;
 PERFORM set_config('ep.form.draft',d::text,true);
 UPDATE public.ep_contract_drafts SET payment_terms='Fictício revisado' WHERE id=d AND draft_revision=1;
 IF NOT EXISTS(SELECT 1 FROM public.ep_contract_drafts WHERE id=d AND draft_revision=2 AND state='draft') THEN RAISE EXCEPTION 'draft revision wrong'; END IF;
 UPDATE public.ep_contract_drafts SET payment_terms='stale' WHERE id=d AND draft_revision=1;
 IF FOUND THEN RAISE EXCEPTION 'stale edit accepted'; END IF;
 BEGIN UPDATE public.ep_contract_drafts SET state='sent' WHERE id=d; RAISE EXCEPTION 'send accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000033',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.ep_contract_drafts WHERE id=current_setting('ep.form.draft')::uuid) THEN RAISE EXCEPTION 'cross-unit read'; END IF;
 BEGIN PERFORM public.ep_classify_event_unit(current_setting('ep.form.record')::uuid,2,'recreio'); RAISE EXCEPTION 'unit classification'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000032',true);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.ep_contract_drafts WHERE id=current_setting('ep.form.draft')::uuid) THEN RAISE EXCEPTION 'unit read failed'; END IF;
 UPDATE public.ep_contract_drafts SET payment_terms='Fictício da unidade' WHERE id=current_setting('ep.form.draft')::uuid AND draft_revision=2;
 IF NOT FOUND THEN RAISE EXCEPTION 'unit edit failed'; END IF;
 UPDATE public.ep_records SET name='Evento fictício revisado' WHERE id=current_setting('ep.form.record')::uuid;
 UPDATE public.ep_contract_drafts SET payment_terms='stale event revision' WHERE id=current_setting('ep.form.draft')::uuid;
 IF FOUND THEN RAISE EXCEPTION 'stale event edit accepted'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF has_function_privilege('anon','public.ep_classify_event_unit(uuid,bigint,text)','EXECUTE') OR has_table_privilege('anon','public.ep_contract_drafts','SELECT') THEN RAISE EXCEPTION 'anonymous access'; END IF;
 IF EXISTS(SELECT 1 FROM public.ep_contracts WHERE record_id=current_setting('ep.form.record')::uuid) THEN RAISE EXCEPTION 'contract unexpectedly created'; END IF;
END $$;
ROLLBACK;