BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ('00000000-0000-4000-8000-000000000101','qa-central-gerencia@example.invalid',now()),('00000000-0000-4000-8000-000000000102','qa-central-operacao@example.invalid',now());
INSERT INTO ep_security.allowed_accounts(email,scope,can_write,enabled) VALUES ('qa-central-gerencia@example.invalid','geral',true,true),('qa-central-operacao@example.invalid','recreio',true,true);
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000101',true); END $$;
SET LOCAL ROLE authenticated;
DO $$ DECLARE sample jsonb := '{"menu_starters":"Entrada fictícia QA","menu_mains":"","menu_desserts":"","menu_drinks":"Bebida fictícia QA","menu_coffee":"","menu_equipment":"","menu_playroom":"","menu_other":""}'::jsonb; BEGIN
 IF NOT public.ep_can_request_contract_link() THEN RAISE EXCEPTION 'Gerência sem autorização'; END IF;
 INSERT INTO public.ep_package_menu_revisions(package_name,revision,state,menu) VALUES ('Gold',1,'draft',sample);
 INSERT INTO public.ep_package_menu_revisions(package_name,revision,state,menu) VALUES ('Gold',2,'active',sample);
 IF (SELECT count(*) FROM public.ep_package_menu_revisions WHERE package_name='Gold')<>2 THEN RAISE EXCEPTION 'Revisões não preservadas'; END IF;
 BEGIN
 INSERT INTO public.ep_package_menu_revisions(package_name,revision,state,menu) VALUES ('Gold',4,'draft',sample);
 RAISE EXCEPTION 'Revisão fora da sequência aceita';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
 BEGIN
 INSERT INTO public.ep_package_menu_revisions(package_name,revision,state,menu,docsales_fields) VALUES ('Gold',3,'draft',sample,'{"bebidas":"Opção fictícia inexistente"}');
 RAISE EXCEPTION 'Opção inválida aceita';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
 UPDATE public.ep_package_menu_revisions SET state='draft' WHERE package_name='Gold';
 RAISE EXCEPTION 'UPDATE indevidamente autorizado';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
 DELETE FROM public.ep_package_menu_revisions WHERE package_name='Gold';
 RAISE EXCEPTION 'DELETE indevidamente autorizado';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000102',true);
 IF (SELECT count(*) FROM public.ep_package_menu_revisions WHERE package_name='Gold')<>1 THEN RAISE EXCEPTION 'Operação não deve ver rascunhos'; END IF;
 BEGIN
 INSERT INTO public.ep_package_menu_revisions(package_name,revision,state,menu) VALUES ('Gold',3,'draft',sample);
 RAISE EXCEPTION 'Operação não gerencial inseriu revisão';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000000',true);
 IF (SELECT count(*) FROM public.ep_package_menu_revisions)<>0 THEN RAISE EXCEPTION 'Leitura por usuário não autorizado'; END IF;
 BEGIN
 INSERT INTO public.ep_package_menu_revisions(package_name,revision,state,menu) VALUES ('Gold',3,'draft',sample);
 RAISE EXCEPTION 'Inserção não autorizada';
 EXCEPTION WHEN insufficient_privilege OR serialization_failure THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
 BEGIN
 PERFORM package_name FROM public.ep_package_menu_revisions;
 RAISE EXCEPTION 'Leitura anônima';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;