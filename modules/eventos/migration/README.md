# Migração Eventos Premium — homologação v2

**Não publicar, mesclar ou executar em produção.** O pipeline offline lê o backup integral do Firebase e seleciona exclusivamente eventos_premium, calendario_eventos e clientes_cadastro. Nunca anexar backup, SQL gerado, IDs reais, PDFs, chaves ou logs com dados pessoais ao GitHub. O módulo de prévia continua desconectado do banco.

## Estrutura e preservação

- eventos_premium/eventos/{id}: registro individual, tipo funil.
- calendario_eventos/{ano}/eventos/{id}: registro individual, tipo calendario; ano mantido no caminho original.
- clientes_cadastro/{id}: registro individual, tipo cliente.
- Outros filhos das raízes selecionadas e metadados de cada ano: tipo metadata, preservados como subárvores integrais.
- A origem, chave, payload JSON e fingerprint do lote são mantidos em schema privado. O importador valida os IDs e reconstrói as três raízes, comparando hashes do JSON canônico antes de gerar SQL. Números decimais são preservados via Decimal. O import não arredonda nem recalcula valores históricos.
- O SQL carrega em tabela temporária, insere sem sobrescrever, verifica igualdade JSONB registro por registro e confere contagens na mesma transação. O mesmo lote é idempotente. Snapshots diferentes permanecem separados, portanto não somar lotes para indicadores.
- Não há fusão de clientes nem eventos. Sugestões exigem mesma data e telefone completo normalizado ou nome completo normalizado. Todos os vínculos ficam pendentes. Multiplicidade e divergência de unidade são sinalizadas; nenhuma delas autoriza vínculo automático. Campos ausentes não são inventados. Não somar funil e calendário para faturamento.

## Execução offline

Em diretório privado, fora de qualquer Git checkout:

```sh
python3 modules/eventos/migration/prepare.py --backup /privado/firebase.json
python3 modules/eventos/migration/prepare.py --backup /privado/firebase.json --private-sql /privado/import.sql
```

O SQL gerado contém dados pessoais em base64 reversível; não é criptografia. Deve ficar em local protegido e nunca ser enviado ao GitHub. Usar exclusivamente conexão confirmada do ambiente isolado; aplicar schema.sql antes do import. O arquivo SQL é criado com permissões 0600 e não sobrescreve saída existente.

## Homologação efetivamente executada

- Projeto Supabase separado Eventos-Premium-Homologacao (São Paulo), criado após autorização expressa para custo zero; custo consultado de US$ 0/mês. Nenhum SQL foi executado no projeto do Caixa.
- Import a partir do backup real: 97 funil, 539 calendário (512 de 2026 e 27 de 2027), 130 clientes e 1 objeto de metadados do calendário. Total 767 linhas, das quais 766 são registros operacionais. Todos os campos internos preservados.
- Reconstrução local das três raízes: igualdade dos hashes. SQL executado duas vezes com verificação de igualdade de payload e contagens, sem duplicação: um lote, zero IDs inconsistentes; soma decimal bruta do funil igual à origem (não é faturamento confirmado).
- 84 sugestões pendentes: 15 funil/calendário, 52 cliente/funil, 17 cliente/calendário. Destas, 14 são ambíguas e 14 têm divergência literal de unidade (categorias podem se sobrepor). Não houve confirmação de nenhum vínculo.
- RLS ligado nas quatro tabelas; anon e authenticated sem SELECT e sem USAGE no schema. Advisor de segurança retornou quatro avisos INFO por RLS sem policies, esperado para staging bloqueado. Tabelas privadas, nenhum contrato enviado ou cadastrado.
- Testes unitários: `cd modules/eventos/migration && python3 -m unittest -v test_prepare.py` (8 casos aprovados). Teste de reexecução e contagens no PostgreSQL real separado aprovado.

## Próximos passos / limites

Este schema é staging, não o banco operacional final. Aprovar conciliação humana com acesso autenticado por unidade e papéis; criar modelo operacional e APIs privadas com RLS e validação por evento; tratar status históricos e valores em branco sem inventar dados; manter catálogo original de 12 pacotes. Nenhum dado real deve ser exibido no GitHub Pages. Definir conflitos entre funil, calendário e cliente antes de alimentar indicadores. Preservar arquivos de origem; novos registros após a exportação exigem novo snapshot e revisão de diferenças. Não conectar frontend ou publicar antes de aprovação.

DocSales: https://www.docsales.com.br/esign-as-a-service/ e https://web.docsales.com/api-docs/index.html. Confirmar modalidade da conta, autenticação, templates, assinatura do webhook, PDF e custos; manter segredos somente no backend. Planejar função autenticada, envio idempotente, callback verificado, download do PDF assinado para bucket privado e vínculo ao evento. A tabela contracts está vazia; integração e bucket ainda não implementados. Não executar envio real em homologação.

Referências: https://supabase.com/docs/guides/api/securing-your-api ; https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy
