# Migração de Eventos — preparação isolada (28/12/2026)

**Não executar em produção nem publicar.** O importador não acessa rede, não modifica Firebase e não se conecta ao Supabase. O banco de destino não foi alterado. Não coloque JSON, SQL gerado, PDFs, tokens ou dados pessoais neste repositório (nem em GitHub Pages).

## Evidência e limites

Firebase Console: projeto coco-bambu-presenca, Realtime Database, nós eventos_premium e calendario_eventos confirmados. A navegação mostrou eventos_premium/eventos; também há clientes_cadastro na análise anterior do código legado, que precisa de exportação separada e autorização para o backup completo. Em ambos os nós solicitados, a ação Exportar o JSON foi acionada; o navegador não entregou arquivo verificável (timeouts de 30 s e 15 s). Portanto não há backup comprovado, contagem integral de dados reais ou validação de vínculos reais. Não importar antes de receber os dois arquivos e conferir caminho, tamanho e SHA-256. O código do módulo anterior é evidência de campos possíveis, não prova de todos os campos em produção.

## Mapeamento preliminar

| Caminho | Destino privado | Campos observados no código |
|---|---|---|
| eventos_premium/eventos/{id} | source_records, root=eventos_premium, source_key=eventos/{id} | cliente, telefone, email, data, horário, unidade, tipo, turno, pessoas, pacote, status, valorPessoa, valorTotal, valorEstimado, contratoBase/Servico/Total, excedentes, extras, gorjeta, diretores, timestamps; preservar todos os campos inclusive desconhecidos |
| eventos_premium/outros | source_records com prefixo meta/ | preservação integral, sem presumir estrutura |
| calendario_eventos/{id} | source_records | esquema a confirmar com exportação; payload integral |
| clientes_cadastro/{id} | source_records opcional | nome, telefone, email, cpfCnpj, razaoSocial, eventoId e outros |
| contratos futuros | contracts | ID externo, evento de origem, estado, caminho privado do PDF e SHA-256 |

Não deduplicar clientes por nome/telefone, não recalcular históricos, não presumir unidade nem alterar etapas. A chave Firebase e payload são preservados. Cada snapshot tem fingerprint dos bytes dos arquivos e armazena registros separados por batch. Não ligar o calendário à força por nome/data. Próxima etapa é reconciliar IDs, status, montantes, pacote/salão, histórico, duplicatas e registros órfãos; gerar modelo operacional normalizado somente após revisão. Os 12 pacotes continuam no catálogo versionado existente.

## Uso local

1. Console Firebase -> Realtime Database -> selecionar cada nó -> menu -> Exportar o JSON. Salvar em diretório privado fora do Git, com acesso restrito. Conferir que o JSON de eventos_premium contém a chave eventos, que o de calendario_eventos contém somente os filhos do nó e que o download não é HTML/erro.
2. Rodar `python3 modules/eventos/migration/prepare.py --eventos /local/privado/eventos_premium.json --calendario /local/privado/calendario_eventos.json`. O relatório contém hashes, quantidades e presença de campos conhecidos, não valores de clientes. O parâmetro opcional --clientes permite exportação adicional autorizada.
3. Somente após revisar o relatório, usar --private-sql /local/privado/import.sql (arquivo novo, modo 0600). Contém PII reversível, **não enviar ao Git**.
4. Em Postgres/Supabase de homologação descartável, aplicar schema.sql e então import.sql, usando conexão verificada do ambiente isolado. Não executar via frontend. Transações, contagem integral e importação repetível são propostas; execução PostgreSQL e RLS ainda precisam de teste em ambiente real isolado.
5. Comparar contagem por origem, hashes originais, IDs, valores, todos os campos e vínculos; nenhum merge/main antes de aprovação. Manter o Firebase intacto.

## Segurança de acesso

Schema privado e regras inicialmente fechadas; não há políticas de acesso público. Não expor por Data API. Antes de ligar o site, aprovar associação usuário/unidade e papéis, criar APIs autenticadas, RLS e testes negativos. Bucket de contratos privado (a criar somente na homologação aprovada), URLs assinadas de curta duração, download autorizado por evento. Nenhum segredo no JavaScript público.

## DocSales

Documentação oficial: https://www.docsales.com.br/esign-as-a-service/ descreve envio de PDF, assinaturas por email/WhatsApp, REST e webhooks. https://ajuda.docsales.com/veja-como-funciona-api-webservice-docsales/ descreve API de documentos de venda, token em Configurações > Integrações; documentação técnica https://web.docsales.com/api-docs/index.html. A documentação de vendas antiga distingue criação de envio; confirmar qual produto/plano está ativo na conta, endpoints, autenticação, templates, signatários, ordem, assinatura do webhook, download do PDF e custos. Não assumir que API de vendas permite envio automático.

Fluxo planejado: função backend autentica operador e autorização por unidade, gera PDF com modelo aprovado, envia a API DocSales com chave secreta do servidor, registra ID externo e status; webhook autenticado e idempotente consulta status oficial e baixa PDF assinado, verifica tipo e checksum, grava no bucket privado e vincula ao evento. Não marcar assinado sem PDF verificado; não reenviar por retry sem idempotência/reconciliação. Não executar chamadas reais nesta fase. Testes com mock e ambiente DocSales sandbox (se disponível) dependem de documentação e autorização da conta.

## Testes

`cd modules/eventos/migration && python3 -m unittest -v test_prepare.py` — dados exclusivamente fictícios, incluindo caracteres especiais, valor zero, array esparso, chaves duplicadas, contagem, preservação do payload e reexecução determinística. SQL não validado em servidor PostgreSQL; não usar como migração definitiva.
