-- Homologation only. Optional internal schedule, not a DocSales API payload.
CREATE OR REPLACE FUNCTION ep_security.validate_contract_profile()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE k text; v jsonb; maxlen int; extra jsonb; installment jsonb; schedule jsonb; d text; base_keys text[]:=ARRAY['document_identifier','billing_address','signer_name','event_end','layout','payment_terms','payment_method','menu_starters','menu_mains','menu_desserts','menu_drinks','menu_coffee','menu_equipment','menu_playroom','menu_other','child_age'];
 allowed_fields text[]:=ARRAY['tipo_servico','duracao_do_evento','horario_inicio_da_montagem_do_evento','custo_do_salao','entradas','camarao','peixes','carne_frango','carne','frango','lagosta','massas','arroz','saladas','sobremesa','buffet','buffet_infantil','coquetel','ilha_gourmet','bebidas','coffee_break','audio_visual','brinquedoteca','tempo_entrada','tempo_pratos_principais','tempo_sobremesa','tempo_coffee_break','tempo_coquetel','tempo_ilha_gourmet','faturado_ou_antecipado','data_do_faturamento','limite_de_dias_para_pagamento_antes_da_data_reservada','observacoes_sobre_o_pagamento','nome_da_reserva','data_da_reserva','horario_inicio_da_reserva','horario_fim_da_reserva','horario_inicio_da_montagem_da_reserva','responsavel','politica_de_pagamento_da_loja','valor_extra'];
BEGIN
 IF NEW.contract_profile IS NULL THEN RETURN NEW; END IF;
 IF NEW.kind<>'funil' OR jsonb_typeof(NEW.contract_profile)<>'object' THEN
  RAISE EXCEPTION 'Dados do contrato inválidos' USING ERRCODE='22023';
 END IF;
 IF NOT(NEW.contract_profile ?& base_keys) OR EXISTS(SELECT 1 FROM jsonb_object_keys(NEW.contract_profile) x WHERE NOT(x=ANY(base_keys||ARRAY['docsales_fields','payment_schedule']))) THEN
  RAISE EXCEPTION 'Dados do contrato inválidos' USING ERRCODE='22023';
 END IF;
 FOR k,v IN SELECT key,value FROM jsonb_each(NEW.contract_profile-'docsales_fields'-'payment_schedule') LOOP
  maxlen:=CASE WHEN k='document_identifier' THEN 32 WHEN k='event_end' THEN 5 WHEN k='signer_name' THEN 160 ELSE 1500 END;
  IF jsonb_typeof(v)<>'string' OR length(v#>>'{}')>maxlen THEN RAISE EXCEPTION 'Campo de contrato inválido' USING ERRCODE='22023'; END IF;
 END LOOP;
 IF NEW.contract_profile->>'event_end'<>'' AND NEW.contract_profile->>'event_end' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN
  RAISE EXCEPTION 'Horário final inválido' USING ERRCODE='22023';
 END IF;
 IF NEW.contract_profile ? 'docsales_fields' THEN
  extra:=NEW.contract_profile->'docsales_fields';
  IF jsonb_typeof(extra)<>'object' THEN RAISE EXCEPTION 'Campos DocSales inválidos' USING ERRCODE='22023'; END IF;
  FOR k,v IN SELECT key,value FROM jsonb_each(extra) LOOP
   IF NOT(k=ANY(allowed_fields)) OR jsonb_typeof(v)<>'string' OR length(v#>>'{}')>1500 THEN
    RAISE EXCEPTION 'Campo DocSales inválido' USING ERRCODE='22023';
   END IF;
  END LOOP;
 END IF;
 IF NEW.contract_profile ? 'payment_schedule' THEN
  schedule:=NEW.contract_profile->'payment_schedule';
  IF jsonb_typeof(schedule)<>'array' THEN RAISE EXCEPTION 'Cronograma financeiro inválido' USING ERRCODE='22023'; END IF;
  IF jsonb_array_length(schedule)>24 THEN RAISE EXCEPTION 'Até 24 pagamentos' USING ERRCODE='22023'; END IF;
  FOR installment IN SELECT value FROM jsonb_array_elements(schedule) LOOP
   IF jsonb_typeof(installment)<>'object' THEN RAISE EXCEPTION 'Pagamento inválido' USING ERRCODE='22023'; END IF;
   IF NOT(installment ?& ARRAY['type','due_date','amount_cents']) OR (SELECT count(*) FROM jsonb_object_keys(installment))<>3 OR jsonb_typeof(installment->'type')<>'string' OR installment->>'type' NOT IN ('sinal','parcela','saldo','integral') OR jsonb_typeof(installment->'due_date')<>'string' OR jsonb_typeof(installment->'amount_cents')<>'number' THEN
    RAISE EXCEPTION 'Pagamento inválido' USING ERRCODE='22023';
   END IF;
   d:=installment->>'due_date';
   IF d !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR (installment->>'amount_cents') !~ '^[0-9]{1,11}$' OR (installment->>'amount_cents')::numeric NOT BETWEEN 1 AND 10000000000 THEN
    RAISE EXCEPTION 'Vencimento ou valor inválido' USING ERRCODE='22023';
   END IF;
   BEGIN
    IF to_char(d::date,'YYYY-MM-DD')<>d THEN RAISE EXCEPTION 'Vencimento inválido' USING ERRCODE='22023'; END IF;
   EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN RAISE EXCEPTION 'Vencimento inválido' USING ERRCODE='22023';
   END;
  END LOOP;
 END IF;
 RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION ep_security.validate_contract_profile() FROM PUBLIC,anon,authenticated;
