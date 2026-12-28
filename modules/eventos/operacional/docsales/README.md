# DocSales: preparação isolada e sem envio

- Projeto único autorizado: Eventos-Premium-Homologacao (`pbbbgjauvgnnduvnoafn`).
- `drafts.sql`: migração aditiva, solicitação de minuta interna vinculada à revisão do evento fechado/realizado. RLS e privilégio por coluna; nenhuma gravação externa. Revisões antigas permanecem.
- `test_drafts.sql`: ensaio transacional, dados fictícios, rollback.
- `adapter.mjs`: preparação do corpo HTTP e leitura de estado/PDF, **somente backend**. Não importar no frontend; não há método que envie a requisição POST. Nenhum token no repositório.
- `test_adapter.mjs`: HTTP simulado sem rede (Node com fetch/Web Crypto).
- A tela solicita minuta, mas não cria PDF, envia contrato ou altera o estado da assinatura.

## Referência técnica verificada
https://web.docsales.com/api-docs/index.html — eSign API, Bearer token; POST /api/v1/esign/documents?user_email=…; GET /api/v1/esign/documents/{id}. O corpo possui esign_document, PDF em base64 e signers com delivery_method por signatário (email true, whatsapp false). Leia status do GET: sent, approved, rejected, cancelled, expired. PDF final em approval.pdf_url conforme documentação. O formato real da resposta, a origem/caminho autorizado do PDF e a disponibilidade desse recurso ainda precisam ser confirmados em conta habilitada. O adaptador rejeita URLs fora de origem/caminho autorizado; não segue redirecionamentos. Webhook não habilitado: autenticação do evento não confirmada.

## Antes de habilitar
1. Confirmar plano/entitlement e custo zero adicional na conta existente; oferta pública de API pode ser paga.
2. Validar modelo, campos obrigatórios, PDF, destinatários e fluxo de assinatura. Não pressupor cláusulas.
3. Guardar token somente em segredo de backend. Validar com conta de teste autorizada, sem envio real.
4. Implementar operação de envio no backend com confirmação explícita, idempotência, trilha e controle de acesso. Registrar ID do provedor no contrato e só atualizar estado após GET autenticado.
5. Arquivar PDF assinado no bucket privado eventos-contratos-private pelo backend após validação, vincular o objeto ao contrato/evento e permitir download por URL temporária somente após verificação das políticas.
6. Confirmar login verdadeiro em origem de homologação autorizada. Nenhuma publicação, alteração de main, Caixa, base original ou contrato real nesta etapa.

## Validação
`node test_adapter.mjs` (simulação); executar `test_drafts.sql` somente em homologação, com rollback. Não inclui teste integrado de conta DocSales ou entrega de contratos.

## Arquivo privado e resumo interno
- `manual_archive.sql`: autoriza anexos PDF manuais apenas no namespace `manual/<id-evento>/<id-arquivo>.pdf`. A leitura segue a unidade do evento e o envio ao bucket exige permissão de escrita e etapa Fechado/Realizado. Não há atualização/exclusão pelo cliente. O namespace de assinatura verificada permanece separado.
- `event_summary.js`: produz PDF de **resumo comercial sem validade contratual**, sem cláusulas ou assinaturas inventadas; geração local a partir da revisão salva. Teste independente com pdf-lib em `test_summary.cjs` (dependência apenas de teste).
- A ficha permite baixar o resumo ou anexar PDF existente (até 6 MB); respectivos documentos são baixados via requisição autenticada. Não certifica assinatura de arquivo anexado manualmente. Não transmite ao DocSales.
- `test_manual_archive.sql`: RLS com metadados fictícios em transação revertida, sem arquivos binários. Validou acesso do gerente, restrições a outra unidade, usuário somente leitura e anônimo, evento aberto, namespace de assinatura e alteração/exclusão. O teste de upload/download binário real e o login por e-mail permanecem pendentes.
- A tentativa de abrir a conta DocSales pelo navegador expirou; não houve confirmação de plano, modelos ou token. A tentativa de iniciar Chromium local falhou por ausência do executável real. Não declarar homologação visual concluída.
