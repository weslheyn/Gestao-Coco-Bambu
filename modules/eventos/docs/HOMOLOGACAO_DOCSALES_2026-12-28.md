# Homologação real da conexão DocSales — 28/12/2026

Ambiente exclusivo: Supabase Eventos-Premium-Homologacao (`pbbbgjauvgnnduvnoafn`).
Escopo: consulta somente leitura; sem criação, envio, assinatura ou download de documentos reais.

## Evidência observada no painel de testes

Foi implantada uma função temporária `ep-docsales-homologacao-probe` que consultou `GET https://web.docsales.com/api/v1/registration-data` com o segredo de servidor já configurado. Não retornou nomes, IDs, conteúdo de documentos, dados cadastrais ou credenciais; apenas estado HTTP, tipo e contagem de modelos.

Resposta HTTP 200 da função, com resposta HTTP 200 do provedor:

```json
{"configured":true,"providerStatus":200,"json":true,"models":[{"field":"templates","count":13}]}
```

Teste negativo (retirada da chave administrativa): HTTP 403, `{"error":"forbidden"}`. A função temporária foi removida após o teste; o painel confirmou a exclusão e exibiu somente `ep-docsales-download`, cuja versão 2 não foi modificada.

## Conciliação posterior, somente leitura

| Métrica | Quantidade |
| --- | ---: |
| Funil | 97 |
| Calendário | 539 |
| Clientes | 130 |
| Total migrado | 766 |
| Vínculos em ep_contracts | 0 |
| Objetos no bucket ep-contracts | 0 |

Nenhuma alteração de dados, nenhuma contratação de serviço e nenhuma publicação em produção nesta etapa.

## Limites da validação

A consulta confirma que o token é aceito e que a conta possui 13 modelos de documentos. Não confirma os nomes, a seleção de modelos, as permissões de envio e assinatura e o formato real da resposta eSign de cada documento. Não há contrato vinculado em homologação, portanto o fluxo de download final ainda não foi testado contra um PDF do provedor. Não confundir os 13 modelos DocSales com os 12 pacotes de eventos.

Referência oficial: https://ajuda.docsales.com/veja-como-funciona-api-webservice-docsales/

## Próximos passos

Identificar o modelo de contrato de eventos pelas informações autorizadas do provedor; conferir o esquema de status e o endereço oficial do PDF; testar com documento fictício aprovado ou documento de teste já existente. Manter o envio desabilitado até aprovação explícita; manter os PDFs exclusivamente no DocSales.
