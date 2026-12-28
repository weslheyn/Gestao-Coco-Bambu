# Homologação de autenticação e isolamento — 28/12/2026

Projeto exclusivo Eventos-Premium-Homologacao, sem alteração na produção. Conta de gerência geral previamente indicada pelo usuário foi criada via Auth Admin API (HTTP 200); não foi auto-confirmada, não houve e-mail enviado e nenhuma senha foi registrada no repositório. Regra privada já existente e habilitada para gerência geral com escrita.

## Testes reais

Função temporária administrativa, restrita a chave de servidor, criou quatro contas fictícias sem disparo de e-mail, efetuou login real (password grant) com credenciais aleatórias descartáveis e verificou a própria identidade em Auth. Cada sessão consultou contagens de linhas via Data API com JWT de usuário (não chave administrativa).

| Identidade | Login | Total visível | Barra | Recreio | Pendente |
|---|---:|---:|---:|---:|---:|
| Gerência geral | 200 | 766 | 385 | 28 | 353 |
| Barra | 200 | 385 | 385 | 0 | 0 |
| Recreio | 200 | 28 | 0 | 28 | 0 |
| Sem autorização | 200 | 0 | 0 | 0 | 0 |

Identidade validada nas quatro sessões, logout HTTP 204 e remoção confirmada das quatro contas de teste. Permissões temporárias excluídas. Função temporária removida (painel mostrou somente ep-docsales-download). Consulta de conciliação posterior: 1 conta Auth (gerente não confirmado), 1 regra geral autorizada, zero contas/regras temporárias, 766 registros, zero vínculos de contrato, zero PDFs no bucket legado. Nenhuma informação pessoal versionada.

Cadastro público desativado no painel Supabase (Allow new users to sign up OFF); login anônimo OFF; Confirm email ON. Interface alterada para create_user=false; teste Node test_app.cjs passou, incluindo construção do payload OTP sem autocadastro. Isso impede autocadastro pela tela; as permissões de dados continuam aplicadas no banco.

## Limitações

O teste real de sessão usou contas fictícias e senha, não o fluxo de e-mail do gerente. Validação de entrega do e-mail, configuração do destino HTTPS da prévia privada e confirmação de identidade pelo titular ficam pendentes. Não foi publicada nenhuma página, não foi enviado contrato ou e-mail real e não foi contratado serviço.

Nota: tentativa inicial de criação foi recusada (HTTP 400); senha aleatória foi reduzida para dentro do limite e a repetição foi bem-sucedida. A primeira tentativa não criou usuários. 
