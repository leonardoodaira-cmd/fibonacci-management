# Central WhatsApp sem login — compartilhamento por link

A partir de 28/12/2026, a Central WhatsApp dispõe de acesso por um **link exclusivo**, sem e-mail, senha ou conta individual.

- Página: `/whatsapp#access=<token-aleatorio>`
- O código após o `#` faz parte do link e não é enviado ao servidor na URL inicial.
- A interface envia esse código pelo corpo das requisições HTTPS à função `fibonacci-whatsapp-link` do Supabase.
- O servidor só guarda um hash SHA-256; a tabela `wa_link_access` não tem permissões `anon`.
- O link concede acesso a **todos os setores**, incluindo conversas e transferências. Compartilhar com pessoas externas equivale a dar acesso a dados de pacientes.
- A administração pode desativar ou rotacionar links por `wa_link_access.active`, sem alterar as contas dos funcionários.
- A janela de envio de texto da Meta (24h após última mensagem recebida) continua sendo respeitada.

## Pré-requisitos do envio e recebimento

O layout e a API de consulta são independentes da conexão do número atual. Para usar com pacientes reais, falta ativar a API oficial de WhatsApp Business (coexistência elegível) e configurar no Supabase Edge Function as variáveis de serviço `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN` e `WHATSAPP_GRAPH_API_VERSION` (opcional). O webhook de entrada no Vercel também requer suas credenciais específicas conforme `docs/whatsapp-integracao.md`.

**Não colocar token do link em commits, tickets, prints, relatórios ou e-mails públicos.** A revogação é possível no banco; quem receber o link completo pode acessar e administrar os atendimentos da central.

## Testes

1. Abrir o link completo em janela anônima sem logar — interface aparece.
2. Abrir `/whatsapp` sem fragmento — painel de link incompleto, sem mensagens.
3. Usar um token aleatório inválido — servidor recusa.
4. Desativar o link em `wa_link_access` — acesso seguinte é negado.
5. Validar que `anon` não possui SELECT direto nas tabelas `wa_messages` e `wa_conversations`.
6. Depois de conectar a Meta, testar recebimento, classificação, transferência e envio real, com política LGPD e sigilo profissional definida.
