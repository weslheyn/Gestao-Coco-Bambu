BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES('60000000-0000-4000-8000-000000000041','ep-v2-manager@example.invalid',now()),('60000000-0000-4000-8000-000000000042','ep-v2-other@example.invalid',now());
INSERT INTO ep_security.allowed_accounts(email,scope,can_write) VALUES('ep-v2-manager@example.invalid','geral',true),('ep-v2-other@example.invalid','barra',true);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','60000000-0000-4000-8000-000000000041',true);
DO $$ DECLARE e uuid; f jsonb:='{"version":2,"adults":{"qty":19,"price":164.90,"rate":13},"children":{"qty":1,"price":82.45,"rate":13},"extra_adults":{"qty":2,"price":100,"rate":13},"extra_children":{"qty":0,"price":0,"rate":13},"extras":[{"description":"Chopp","unit":"pessoa","qty":10,"price":35,"service":true},{"description":"Vinho","unit":"unidade","qty":2,"price":120,"service":false}]}'::jsonb; BEGIN
 INSERT INTO public.ep_records(kind,scope,name,stage,room,financial,amount) VALUES('funil','recreio','Fictício orçamento V2','Lead','Salão Jeri',f,1) RETURNING id INTO e;
 PERFORM set_config('ep.v2.record',e::text,true);
 IF NOT EXISTS(SELECT 1 FROM public.ep_records WHERE id=e AND amount=4495.07 AND guests='22') THEN RAISE EXCEPTION 'v2 total mismatch'; END IF;
 BEGIN UPDATE public.ep_records SET room='Salão Beira Mar' WHERE id=e; RAISE EXCEPTION 'beira accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN UPDATE public.ep_records SET financial=jsonb_set(f,'{extras}',jsonb_build_array(f->'extras'->0,f->'extras'->0,f->'extras'->0,f->'extras'->0,f->'extras'->0,f->'extras'->0)) WHERE id=e; RAISE EXCEPTION 'six extras accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN UPDATE public.ep_records SET amount=0 WHERE id=e; RAISE EXCEPTION 'tamper accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN INSERT INTO public.ep_records(kind,scope,name,stage,room) VALUES('funil','barra','Fictício interditado','Lead','Salão Barra'); RAISE EXCEPTION 'barra accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 UPDATE public.ep_records SET financial='{"people":15,"price":239.90,"rate":13,"extra_people":0,"extra_price":0,"extra_rate":13,"consumption_rate":13,"extras":[0,0]}' WHERE id=e;
 IF NOT EXISTS(SELECT 1 FROM public.ep_records WHERE id=e AND amount=4066.31 AND guests='15') THEN RAISE EXCEPTION 'legacy mismatch'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','60000000-0000-4000-8000-000000000042',true);
DO $$ BEGIN IF EXISTS(SELECT 1 FROM public.ep_records WHERE id=current_setting('ep.v2.record')::uuid) THEN RAISE EXCEPTION 'cross unit access'; END IF; END $$;
ROLLBACK;