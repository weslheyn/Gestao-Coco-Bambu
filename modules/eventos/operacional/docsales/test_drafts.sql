-- Transactional staging checks: synthetic identities and records only.
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('10000000-0000-4000-8000-000000000011','ep-draft-manager@example.invalid',now()),
 ('10000000-0000-4000-8000-000000000012','ep-draft-unlisted@example.invalid',now()),
 ('10000000-0000-4000-8000-000000000013','ep-draft-readonly@example.invalid',now());
INSERT INTO ep_security.allowed_accounts(email,scope,can_write) VALUES
 ('ep-draft-manager@example.invalid','geral',true),('ep-draft-readonly@example.invalid','geral',false);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000011',true);
DO $$ DECLARE closed_id uuid; open_id uuid; BEGIN
 INSERT INTO public.ep_records(kind,scope,name,stage) VALUES('funil','barra','Fictício – minuta','Fechado') RETURNING id INTO closed_id;
 INSERT INTO public.ep_records(kind,scope,name,stage) VALUES('funil','barra','Fictício – lead','Lead') RETURNING id INTO open_id;
 PERFORM set_config('ep.test.closed_id',closed_id::text,true);
 INSERT INTO public.ep_contract_drafts(record_id,record_revision,model_intent) VALUES(closed_id,1,'barra_standard');
 IF (SELECT count(*) FROM public.ep_contract_drafts WHERE record_id=closed_id)<>1 THEN RAISE EXCEPTION 'draft missing'; END IF;
 BEGIN
  INSERT INTO public.ep_contract_drafts(record_id,record_revision,model_intent) VALUES(closed_id,1,'barra_standard');
  RAISE EXCEPTION 'duplicate accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
  INSERT INTO public.ep_contract_drafts(record_id,record_revision,model_intent) VALUES(closed_id,2,'barra_standard');
  RAISE EXCEPTION 'wrong revision accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  INSERT INTO public.ep_contract_drafts(record_id,record_revision,model_intent) VALUES(open_id,1,'barra_standard');
  RAISE EXCEPTION 'lead event accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000012',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.ep_contract_drafts) THEN RAISE EXCEPTION 'unlisted draft access'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000013',true);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.ep_contract_drafts) THEN RAISE EXCEPTION 'read-only access missing'; END IF;
 BEGIN
  INSERT INTO public.ep_contract_drafts(record_id,record_revision,model_intent) VALUES(current_setting('ep.test.closed_id')::uuid,1,'barra_standard');
  RAISE EXCEPTION 'read-only write accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF has_table_privilege('anon','public.ep_contract_drafts','SELECT') OR
 has_column_privilege('authenticated','public.ep_contract_drafts','state','UPDATE') OR
 has_table_privilege('authenticated','public.ep_contract_drafts','DELETE') OR
 has_column_privilege('authenticated','public.ep_contract_drafts','state','INSERT') THEN RAISE EXCEPTION 'privilege leak'; END IF;
END $$;
ROLLBACK;
