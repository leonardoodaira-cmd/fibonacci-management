# Fibonacci Management — Central WhatsApp

## Estado em 28/12/2026

- Backend preparado em branch de integração, com webhook e envio via **Meta WhatsApp Cloud API**.
- Banco Supabase `fibonacci-management`: tabelas `wa_departments`, `wa_memberships`, `wa_conversations`, `wa_messages` criadas, RLS habilitada, sem mensagens importadas.
- 7 filas: triagem, agendamentos, financeiro, comercial, clínico, cursos e administrativo.
- A página `/whatsapp` usa login **individual** por OTP (Supabase Auth). Diferentemente da agenda e financeiro antigos, não usa o acesso compartilhado por link.
- Não há envio real até configurar credenciais privadas e ativar a conexão com a Meta.

## Ativação do número atual (Coexistência)

1. Faça backup do WhatsApp Business e mantenha o aplicativo instalado.
2. Confira a elegibilidade de **WhatsApp Business App Coexistence** com um Tech Provider / Solution Partner aprovado pela Meta e tenha acesso de administrador ao Meta Business Portfolio.
3. Use o fluxo Embedded Signup de coexistência para vincular o número existente. Não migre/descadastre o número do aplicativo.
4. Escolha conscientemente a autorização de compartilhamento de histórico. Esta implementação recebe mensagens novas via webhook; **não faz, por enquanto, importação retroativa de histórico**, mesmo se a Meta autorizar.
5. As credenciais abaixo são de **API da Meta diretamente**. Se o parceiro fornecer somente uma API proprietária (por exemplo, chave D360), será necessário adaptar o envio e a autenticação do webhook antes de habilitar produção.

## Variáveis privadas Vercel

Em **Vercel > fibonacci-management > Settings > Environment Variables**, configurar via interface segura, nunca enviando chaves por chat ou commit:

- `SUPABASE_URL` = URL do projeto Supabase de produção.
- `SUPABASE_PUBLISHABLE_KEY` = chave pública do mesmo projeto, usada somente na verificação de usuário.
- `SUPABASE_SERVICE_ROLE_KEY` = chave privada do Supabase, restrita ao servidor.
- `WHATSAPP_PHONE_NUMBER_ID` = ID do número da conta Meta.
- `WHATSAPP_ACCESS_TOKEN` = token de acesso Meta Cloud API de produção.
- `WHATSAPP_APP_SECRET` = App Secret Meta, usada para verificar `X-Hub-Signature-256`.
- `WHATSAPP_VERIFY_TOKEN` = string secreta criada pela clínica para verificar o webhook.
- `WHATSAPP_GRAPH_API_VERSION` = versão confirmada da Graph API (padrão no código: v27.0).
- `WHATSAPP_AUTO_MENU_ENABLED` = `true` somente após validação dos fluxos (padrão: inativo).

Nunca coloque `SUPABASE_SERVICE_ROLE_KEY`, tokens Meta ou App Secret como `NEXT_PUBLIC_` ou no navegador.

## Webhook

Depois que o código for publicado:
- URL: `https://fibonacci-management-fibonacciclub.vercel.app/api/whatsapp-webhook`
- GET: valida `hub.verify_token` e retorna `hub.challenge`.
- POST: exige `X-Hub-Signature-256` válida, lê mensagens, status e ecos de coexistência.
- Configure eventos de mensagens e status da conta Meta associada.
- Recebimento de mídia fica representado por marcador textual; não realiza armazenamento de anexos, áudio ou documentação clínica.

## Configuração de usuários e setores

O sistema já tem um usuário `admin` no `public.staff`. Os demais precisam de contas individuais em Supabase Auth e linha correspondente em `public.staff`. A tabela `wa_memberships` atribui setores a cada usuário.

Exemplo ilustrativo, após o cadastro e usando UUID efetivo de um membro do `staff`:

```sql
insert into public.wa_memberships(user_id,department_slug,display_name)
values ('<uuid-do-usuario>', 'comercial', 'Guilherme');
```

Não inserir UUID inventado. Administrador pode acessar todos os setores automaticamente. Funcionários somente visualizam conversas das filas atribuídas (RLS), mesmo se tentarem acesso direto ao banco.

## Testes de aceitação antes de liberar

- Login como administrador e como funcionário de apenas um setor.
- Confirmar que o funcionário não enxerga conversas de outra fila.
- Validar assinatura inválida e payloads duplicados do webhook.
- Enviar mensagem de teste para a clínica; confirmar triagem, menu, escolha de fila e resposta.
- Validar transferência e status de conclusão.
- Confirmar bloqueio de texto livre após 24h sem mensagem recebida do paciente.
- Testar ecos de mensagens enviadas pelo WhatsApp Business (dependendo do suporte do provedor).
- Confirmar consentimento e políticas de retenção adequadas à LGPD e ao sigilo odontológico.
- Verificar tarifas e limites da Meta/provedor antes de habilitar respostas automáticas.

## Limites desta entrega

Esta branch não foi mesclada em produção; a conexão do número real não foi ativada. Integração com agendamentos, pacientes e cobranças **por ID de paciente**, modelos aprovados de mensagem, mídia e importação de histórico ficarão para etapa seguinte, após testar o canal e confirmar regras de consentimento.

Referências:
- https://developers.facebook.com/documentation/business-messaging/whatsapp/
- https://docs.360dialog.com/partner/onboarding/whatsapp-coexistence
- https://supabase.com/docs/guides/database/postgres/row-level-security
