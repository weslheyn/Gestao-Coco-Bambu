-- Test only on disposable homologation. No persistent test users or records.
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('10000000-0000-4000-8000-000000000001','ep-general@example.invalid',now()),
 ('10000000-0000-4000-8000-000000000002','ep-barra@example.invalid',now()),
 ('10000000-0000-4000-8000-000000000003','ep-unlisted@example.invalid',now());
INSERT INTO ep_security.allowed_accounts(email,scope,can_write) VALUES
 ('ep-general@example.invalid','geral',true),('ep-barra@example.invalid','barra',true);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.ep_records) OR EXISTS(SELECT 1 FROM public.ep_links) THEN RAISE EXCEPTION 'unlisted access'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.ep_records WHERE scope='barra') OR EXISTS(SELECT 1 FROM public.ep_records WHERE scope<>'barra') THEN RAISE EXCEPTION 'unit isolation failed'; END IF;
 IF EXISTS(SELECT 1 FROM public.ep_links l JOIN public.ep_records r ON r.id=l.left_id WHERE r.scope<>'barra') THEN RAISE EXCEPTION 'link isolation failed'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
DO $$ DECLARE new_id uuid; n integer; BEGIN
 IF (SELECT count(*) FROM public.ep_records)<>766 OR (SELECT count(*) FROM public.ep_links)<>84 THEN RAISE EXCEPTION 'global count mismatch'; END IF;
 INSERT INTO public.ep_records(kind,scope,name,stage) VALUES('funil','barra','Fictício – teste transacional','Lead') RETURNING id INTO new_id;
 UPDATE public.ep_records SET stage='Proposta enviada' WHERE id=new_id AND revision=1;
 SELECT count(*) INTO n FROM public.ep_records WHERE id=new_id AND stage='Proposta enviada' AND revision=2;
 IF n<>1 OR (SELECT count(*) FROM public.ep_history WHERE record_id=new_id)<>2 THEN RAISE EXCEPTION 'write/audit failed'; END IF;
 UPDATE public.ep_records SET stage='Fechado' WHERE id=new_id AND revision=1;
 IF FOUND THEN RAISE EXCEPTION 'stale write accepted'; END IF;
 BEGIN
  UPDATE public.ep_links SET decision='accepted' WHERE id=(SELECT id FROM public.ep_links WHERE ambiguous LIMIT 1);
  RAISE EXCEPTION 'ambiguous link accepted';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM <> 'Vínculo exige revisão administrativa' THEN RAISE; END IF;
 END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF has_table_privilege('anon','public.ep_records','SELECT') OR
 has_table_privilege('authenticated','public.ep_contracts','INSERT') OR
 has_table_privilege('authenticated','public.ep_records','DELETE') THEN RAISE EXCEPTION 'privilege leak'; END IF;
 IF (SELECT public FROM storage.buckets WHERE id='eventos-contratos-private') IS DISTINCT FROM false THEN RAISE EXCEPTION 'bucket not private'; END IF;
END $$;
ROLLBACK;
