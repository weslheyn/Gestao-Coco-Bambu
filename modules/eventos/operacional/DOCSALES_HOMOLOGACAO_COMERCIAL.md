# Homologação comercial DocSales — 28/12/2026 (Brasília)

Consulta somente leitura no navegador Chrome autenticado, nas páginas Serviços e Produtos, Meios de Pagamento e Modelos de Documentos. Nenhum documento criado, alterado, enviado ou baixado; nenhum token, dado de cliente, conta bancária ou valor comercial real registrado neste repositório.

## Resultado

- Catálogo privado da homologação: 20 serviços ativos com valor pontual numérico confirmado na respectiva ficha (antes, 4 preenchidos); cinco famílias, duas faixas de dias e dois anos. Preços mantidos como cadastrados, inclusive quando duas variantes têm o mesmo preço.
- 13 meios de pagamento ativos, com identificador estável e nome sanitizado; chave PIX fica no provedor, não no snapshot. Condições de pagamento ainda não comprovadas como lista do provedor; preenchimento manual não equivale a confirmação oficial.
- Minuta de fornecimento de alimentos e bebidas de Recreio confirmada na área de modelos. O catálogo conserva 55 campos; a geração nativa por API permanece não comprovada. Nenhum envio autorizado nesta etapa.
- Atualização não destrutiva apenas em `ep_docsales_catalog`, juntando por ID dos 20 serviços já mapeados; nenhuma alteração em registros de eventos, calendário ou clientes. A data `commercial_verified_at` distingue a verificação comercial. Preço confirmado usa a origem `docsales_service_detail`.

## Testes executados

- Consulta pós-atualização: 20 preços positivos, 13 meios de pagamento, 55 campos, modelo Recreio preservado, condições ainda não verificadas.
- Total de registros em `ep_records`: 766.
- Código operacional: `node --check` passou; testes locais com as 20 combinações oficiais (pacote × ano × dia), 13 meios, inativos excluídos e condições não inventadas passaram.
- Não é uma sincronização automática: dependerá de endpoint documentado, credencial protegida no backend e validação dos dados. Nenhuma publicação na main nesta etapa.
