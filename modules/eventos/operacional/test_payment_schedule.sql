BEGIN;
CREATE TEMP TABLE ep_payment_fixture(kind text, contract_profile jsonb);
CREATE TRIGGER ep_payment_fixture_validate BEFORE INSERT OR UPDATE ON ep_payment_fixture FOR EACH ROW EXECUTE FUNCTION ep_security.validate_contract_profile();
DO $test$
DECLARE base jsonb; valid jsonb; x jsonb; rejected int:=0;
BEGIN
 SELECT jsonb_object_agg(k,'""'::jsonb) INTO base FROM unnest(ARRAY['document_identifier','billing_address','signer_name','event_end','layout','payment_terms','payment_method','menu_starters','menu_mains','menu_desserts','menu_drinks','menu_coffee','menu_equipment','menu_playroom','menu_other','child_age']) k;
 valid:=jsonb_build_array(jsonb_build_object('type','sinal','due_date','2027-01-02','amount_cents',10000),jsonb_build_object('type','saldo','due_date','2027-01-10','amount_cents',20000));
 INSERT INTO ep_payment_fixture VALUES('funil',base),('funil',base||jsonb_build_object('payment_schedule',valid)),('funil',base||jsonb_build_object('payment_schedule','[]'::jsonb));
 FOR x IN SELECT value FROM jsonb_array_elements(jsonb_build_array(
  'null'::jsonb,'{}'::jsonb,
  '[{"type":"sinal","due_date":"2027-02-30","amount_cents":100}]'::jsonb,
  '[{"type":"sinal","due_date":"2027-01-01","amount_cents":0}]'::jsonb,
  '[{"type":"sinal","due_date":"2027-01-01","amount_cents":1.5}]'::jsonb,
  '[{"type":"sinal","due_date":"2027-01-01","amount_cents":-100}]'::jsonb,
  '[{"type":"unknown","due_date":"2027-01-01","amount_cents":100}]'::jsonb,
  '[{"type":"sinal","due_date":"2027-01-01","amount_cents":100,"extra":"x"}]'::jsonb,
  (SELECT jsonb_agg(valid->0) FROM generate_series(1,25))
 )) LOOP
 BEGIN
  INSERT INTO ep_payment_fixture VALUES('funil',base||jsonb_build_object('payment_schedule',x));
 EXCEPTION WHEN SQLSTATE '22023' THEN rejected:=rejected+1;
 END;
 END LOOP;
 IF rejected<>9 OR (SELECT count(*) FROM ep_payment_fixture)<>3 THEN RAISE EXCEPTION 'Teste falhou'; END IF;
END $test$;
ROLLBACK;
SELECT count(*) AS registros_preservados FROM public.ep_records;