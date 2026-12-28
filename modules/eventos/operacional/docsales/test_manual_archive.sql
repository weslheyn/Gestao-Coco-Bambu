-- RLS only: synthetic storage metadata, no binary objects, rollback all.
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('10000000-0000-4000-8000-000000000021','ep-archive-manager@example.invalid',now()),
 ('10000000-0000-4000-8000-000000000022','ep-archive-unit@example.invalid',now()),
 ('10000000-0000-4000-8000-000000000023','ep-archive-reader@example.invalid',now());
INSERT INTO ep_security.allowed_accounts(email,scope,can_write) VALUES
 ('ep-archive-manager@example.invalid','geral',true),('ep-archive-unit@example.invalid','recreio',true),('ep-archive-reader@example.invalid','geral',false);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000021',true);
DO $$ DECLARE e uuid; lead_id uuid; object_name text; BEGIN
 INSERT INTO public.ep_records(kind,scope,name,stage) VALUES('funil','barra','Fictício — arquivo','Fechado') RETURNING id INTO e;
 INSERT INTO public.ep_records(kind,scope,name,stage) VALUES('funil','barra','Fictício — aberto','Lead') RETURNING id INTO lead_id;
 object_name:='manual/'||e||'/10000000-0000-4000-8000-000000000099.pdf';
 PERFORM set_config('ep.test.archive_name',object_name,true);
 INSERT INTO storage.objects(bucket_id,name) VALUES('eventos-contratos-private',object_name);
 IF NOT EXISTS(SELECT 1 FROM storage.objects WHERE name=object_name) THEN RAISE EXCEPTION 'read failed'; END IF;
 BEGIN
  INSERT INTO storage.objects(bucket_id,name) VALUES('eventos-contratos-private','manual/'||lead_id||'/10000000-0000-4000-8000-000000000099.pdf');
  RAISE EXCEPTION 'open event accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  INSERT INTO storage.objects(bucket_id,name) VALUES('eventos-contratos-private','signed/'||e||'/10000000-0000-4000-8000-000000000099.pdf');
  RAISE EXCEPTION 'signed namespace accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 UPDATE storage.objects SET name=name WHERE name=object_name;
 IF FOUND THEN RAISE EXCEPTION 'overwrite accepted'; END IF;
 -- Storage denies direct SQL deletion; verify there is no client DELETE policy below.
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000022',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM storage.objects WHERE name=current_setting('ep.test.archive_name')) THEN RAISE EXCEPTION 'cross-unit read accepted'; END IF;
 BEGIN
 INSERT INTO storage.objects(bucket_id,name) VALUES('eventos-contratos-private',regexp_replace(current_setting('ep.test.archive_name'),'099.pdf$','098.pdf'));
 RAISE EXCEPTION 'cross-unit write accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000023',true);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM storage.objects WHERE name=current_setting('ep.test.archive_name')) THEN RAISE EXCEPTION 'reader missing'; END IF;
 BEGIN
 INSERT INTO storage.objects(bucket_id,name) VALUES('eventos-contratos-private',regexp_replace(current_setting('ep.test.archive_name'),'099.pdf$','098.pdf'));
 RAISE EXCEPTION 'readonly write accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM storage.objects WHERE name=current_setting('ep.test.archive_name')) THEN RAISE EXCEPTION 'anonymous read accepted'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND cmd IN ('DELETE','ALL') AND roles && ARRAY['authenticated','public']::name[]) THEN RAISE EXCEPTION 'unexpected delete policy'; END IF;
END $$;
ROLLBACK;
