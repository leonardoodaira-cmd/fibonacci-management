import { db, currentStaff, mayUseDepartment, metaSend } from '../lib/wa-service.mjs';

const json = (data, status=200) => Response.json(data, {status, headers:{'Cache-Control':'no-store'}});

export async function POST(request) {
  try {
    const staff = await currentStaff(request);
    if (!staff) return json({error:'Faça login como funcionário autorizado.'}, 401);
    let input;
    try { input = await request.json(); } catch { return json({error:'JSON inválido'},400); }
    const id = String(input?.conversation_id || '');
    const body = String(input?.body || '').trim();
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({error:'Conversa inválida'},400);
    if (!body || body.length > 4096) return json({error:'Mensagem deve ter de 1 a 4096 caracteres.'},400);
    const matches = await db('wa_conversations', {
      query:'select=id,wa_id,department_slug,status,last_inbound_at&limit=1&id=eq.'+encodeURIComponent(id)
    });
    const convo = matches?.[0];
    if (!convo) return json({error:'Conversa não encontrada'},404);
    if (!(await mayUseDepartment(staff,convo.department_slug))) return json({error:'Sem permissão para este setor'},403);
    if (convo.status !== 'open') return json({error:'Reabra a conversa antes de responder.'},409);
    const openedAt = Date.parse(convo.last_inbound_at || '');
    if (!Number.isFinite(openedAt) || Date.now() - openedAt >= 24*60*60*1000) {
      return json({error:'Janela de 24 horas encerrada. Para iniciar contato, use um modelo de mensagem aprovado pela Meta.'},409);
    }
    const externalId = await metaSend(convo.wa_id,body);
    await db('wa_messages',{method:'POST',body:{
      conversation_id:convo.id, external_id:externalId, direction:'outbound',
      message_type:'text', body, status:'accepted',sent_by:staff.id
    }});
    await db('wa_conversations',{query:'id=eq.'+encodeURIComponent(convo.id), method:'PATCH',
      body:{last_message_at:new Date().toISOString()}});
    return json({ok:true,external_id:externalId});
  } catch (error) {
    const connection = /não conectado|não configurado|ausente/.test(String(error?.message||''));
    console.error('WhatsApp send failed:', error?.message);
    return json({error:connection?'A integração do número ainda precisa ser configurada.':'Não foi possível enviar a mensagem. Verifique a configuração da Meta.'},connection?503:502);
  }
}
