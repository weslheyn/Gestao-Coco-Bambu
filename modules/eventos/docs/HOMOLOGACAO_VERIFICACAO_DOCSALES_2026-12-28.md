# Homologação — verificação de vínculo DocSales (28/12/2026)

## Mudança
Projeto exclusivo pbbbgjauvgnnduvnoafn. Migração aditiva verify_link.sql cria campos de auditoria na fila (verified_by, verified_at, contract_id), preserva pedidos existentes e registra vínculo sem PDF. RPC público invoker apenas para service_role encaminha para função privada de escopo limitado; esta revalida gerente geral com escrita e e-mail confirmado, bloqueia revisão/etapa obsoleta, exige ID do provedor e referência do evento exatos e impede duplicidade entre eventos. Transação atômica e idempotente. Nenhuma permissão de aprovação ao cliente.

Edge ep-docsales-link v1, ACTIVE, verify_jwt=true: verifica sessão real (Auth), capacidade geral via RLS, solicitação interna e evento corrente; consulta GET do DocSales, não recebe provider_id nem URL do cliente. Exige id canônico e deal_id como string exatamente igual ao UUID do evento. Não presume correspondência por cliente, e-mail, data, nome ou código. Chave service_role somente no backend para RPC restrito; nunca é enviada ao provedor ou ao navegador. Resposta não inclui dados do documento, URL, credenciais ou PDF. Função de download existente v3 preservada. Interface oferece conferência explícita, atualiza vínculo e mostra download após confirmação.

## Testes reais no banco de homologação
test_verify_link.sql executado com rollback. Gerente fictício, usuário de unidade e duas oportunidades fictícias. Cliente não pode chamar RPC; usuário de unidade não pode aprovar nem via serviço; prova com deal_id ou provider_id divergente recusada; primeira confirmação cria somente metadados, com object_path/sha256 nulos; repetição devolve mesmo ID; tentativa cruzada duplicada e revisão desatualizada recusadas. Após rollback: 766 registros, 84 sugestões, 0 contratos, 0 solicitações, 0 usuários de teste e 0 PDFs.

## Testes de código e navegador
Node test_link_handler.mjs passou (origem, autenticação, autorização, ID interno, revisão, etapa, ausência/divergência de referência, ID incorreto, 404, falha concorrente, confirmação; somente GET no provedor e sem Storage). test_app.cjs e sintaxe JS passaram.
Chromium local com mock e CSP sem rede: em Evento realizado fictício, solicitação wrong-fixture gerou aviso de referência divergente e não exibiu download; verified-fixture confirmou vínculo, reabriu painel correto, habilitou botão e evento de download de PDF fictício foi capturado. Nenhum contato real com DocSales nesta QA.
Advisor: alerta pré-existente de proteção de senha vazada desabilitada permanece; não houve mudança de plano ou configuração de Auth.

## Limitações
O formato deal_id foi utilizado como referência de correlação prevista na integração de geração; **a presença e o formato exatos no GET de um documento real da conta não foram comprovados nesta etapa**. Se ausente ou divergente o fluxo falha fechado, e registros legados precisam de estratégia de conciliação autorizada. Nenhum vínculo real, envio, assinatura, PDF real, teste ponta-a-ponta em Edge com conta real ou publicação do site. O login OTP real e a seleção de modelos continuam pendentes. Não alterar Caixa, main, Firebase original ou produção.
