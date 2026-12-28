# DocSales — fonte única dos contratos

Projeto autorizado: Eventos-Premium-Homologacao (pbbbgjauvgnnduvnoafn).
No client or backend storage of PDFs; the DocSales official copy is downloaded on demand.

## Current architecture
- `direct_download.sql` supersedes the earlier archive design. It disables client uploads and updates to the private bucket and permits a signed record with the unique provider ID and event ID only. Legacy columns, read policies, and the empty private bucket remain for compatibility; no files or links were deleted. Apply after the historical schema, drafts and manual archive migrations.
- `ep_contracts` maintains metadata, provider ID and stable event relation; client cannot insert/update/delete links. Matching historical contracts requires confirmed reconciliation; no automated guessing or bulk linking.
- `direct_handler.mjs` + `index.ts` + `adapter.mjs` implement the isolated Edge Function ep-docsales-download. JWT enforcement at the gateway plus live user verification and the caller's RLS-scoped query. Only internal event/contract UUIDs are accepted; provider ID is resolved by the backend. No service role is used. It queries DocSales on each action; displays the live status, but does not persist a newer status yet. The original signed PDF is returned in memory, with no-store response, not persisted or logged. Only the DocSales HTTPS origin /files/ is accepted, no redirects, 10 MiB maximum. Provider URL and secret are never sent to the browser.
- `event_summary.js` generates a local internal summary (not a contract) with no network transmission.
- `drafts.sql` remains the internal request workflow without sending. No external creation, cancellation, restoration or send API is exposed.

## Provider details checked
https://web.docsales.com/api-docs/index.html#tag/e-sign/GET/esign/documents/%7Bid%7D
GET /api/v1/esign/documents/{id} using Bearer authentication. Store the canonical returned **id**, not the optional code; a mismatch fails closed. States: active, sent, read, approved, rejected, cancelled, expired, error. Final signed PDF: approval.pdf_url; approval.storage indicates availability, and available_until may expire. A fresh GET is made at each download. If archived or unavailable, no automatic restoration call is performed (could entail costs). Actual account response and plan still require validation. The provider file URL may contain a temporary token and is not stored. 
The account presented its login page. No token was acquired or regenerated; no external API calls or contracts sent. The official documentation confirms the flow but does not verify the user's subscription, quotas or preservation period.

## Homologation
The isolated function was deployed with verify_jwt=true. Secrets are environment variables only: DOCSALES_API_TOKEN (not configured by this step) and optional EP_ALLOWED_ORIGINS (default https://weslheyn.github.io; set explicitly for other approved preview origins). It uses the project's built-in publishable/anon key. Authentication, actual provider access and real contract linkage remain necessary before operational use. No website published.

## Tests
- `node test_direct_handler.mjs` uses fictitious HTTP responses, verifying auth, RLS-filtered lookup, origin, provider mismatch, archive status, download without persistence and refusal of an external file origin.
- `test_direct_download.sql` executed in isolated database, with synthetic metadata and rollback: no upload, signed link without PDF, client immutability, unit isolation and anonymous access denial.
- Prior `test_adapter.mjs`, `test_summary.cjs`, `test_drafts.sql` still applicable. Historical `test_manual_archive.sql` describes superseded behavior and must not be executed after direct migration.
- Before enabling actual usage, confirm plan/API access at no added cost, template and exact contract mapping; validate a permitted account and real download without sending a contract.

## Solicitação de vínculo de documento existente
A migração `link_requests.sql` adiciona fila de metadados exclusiva da gerência geral com escrita. A interface registra o ID canônico e revisão do evento. Solicitar conferência não associa automaticamente, não consulta o provedor e não permite download. Aprovação de identidade do contrato e vínculo real continuam pendentes. Ver ../../docs/HOMOLOGACAO_VINCULOS_DOCSALES_2026-12-28.md.

## Verificação de vínculo
`verify_link.sql` é posterior a link_requests.sql. A função isolada ep-docsales-link usa link_index.ts (implantado como index.ts), link_handler.mjs e adapter.mjs. O GET DocSales deve devolver id e deal_id exato do evento; ausência/divergência mantém pendência. O RPC final exige service_role, revalida gerente e revisão e não persiste PDF. Ver ../../docs/HOMOLOGACAO_VERIFICACAO_DOCSALES_2026-12-28.md. A resposta real de documento existente ainda precisa validação.

## Preparação interna e unidade confirmada
`contract_preparation.sql` é posterior a drafts.sql e verify_link.sql: habilita preparação pré-contrato por unidade, edição de campos restritos com revisão, classificação individual do funil pendente por gerência e histórico. Modelo é candidato, não ID oficial; nenhuma chamada externa. Ver ../../docs/HOMOLOGACAO_PREPARACAO_CONTRATOS_2026-12-28.md.
