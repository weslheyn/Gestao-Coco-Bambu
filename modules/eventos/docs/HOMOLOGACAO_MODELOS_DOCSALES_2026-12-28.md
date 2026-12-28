# Segunda etapa de homologação DocSales — 28/12/2026

Consulta autenticada GET `/api/v1/registration-data` retornou HTTP 200, JSON e 13 modelos com identificador. O diagnóstico temporário restringiu a saída a palavras empresariais permitidas, omitindo termos não reconhecidos e quaisquer identificadores, informações de clientes ou credenciais.

Candidatos identificados (ordem observada na resposta, **não usar ordinal como identificador**): 
- 7: minuta padrão de contrato de fornecimento de alimentos e bebidas — Barra.
- 10: minuta padrão de contrato de fornecimento de alimentos e bebidas — Recreio.
- 8 e 9: variantes Barra; parte dos qualificadores foi suprimida. Não selecionar automaticamente.

Os nomes integrais/variáveis obrigatórias, o ID estável e a adequação jurídica ainda precisam ser confirmados antes de gerar contrato. Os 13 modelos do DocSales não são os 12 pacotes comerciais do Eventos Premium.

Teste real adicional, exclusivamente leitura: GET `/api/v1/esign/documents/00000000-0000-4000-8000-000000000000` (ID fictício) retornou HTTP 404 e JSON. Nenhum contrato foi criado ou enviado. Isso não comprova download de PDF real nem a estrutura de um documento existente.

Alteração de código: resposta 404 do provedor agora gera 409 no backend (orienta revisão do vínculo após autorização do usuário e conferência do vínculo). Outros erros continuam genéricos; nenhum corpo do provedor é retornado. Testes locais `test_adapter.mjs` e `test_direct_handler.mjs` passaram, inclusive 404, 401 do provedor, zero chamadas de gravação e download de PDF fictício em memória.

A função de diagnóstico temporária foi removida; apenas a função de download permanece. Nenhum PDF persistido. Sem autorização para envio, assinatura ou publicação real.
