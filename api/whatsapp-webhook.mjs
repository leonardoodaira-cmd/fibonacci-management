import { createHmac, timingSafeEqual } from 'node:crypto';
import { db, metaSend } from '../lib/wa-service.mjs';

// Endpoint oficial da Meta: sempre confira a assinatura do corpo bruto.
export function GET(request) {
  const qs = new URL(request.url).searchParams;
  const valid = process.env.WHATSAPP_VERIFY_TOKEN
    && qs.get('hub.mode') === 'subscribe'
    && qs.get('hub.verify_token') === process.env.WHATSAPP_VERIFY_TOKEN;
  if (!valid) return new Response('Não autorizado',{status:403});
  return new Response(qs.get('hub.challenge') || '',{status:200});
}

function secureSignature(raw, received, secret) {
  if (!secret || !/^sha256=[a-f0-9]{64}$/i.test(received||'')) return false;
  const expected=createHmac('sha256',secret).update(raw).digest();
  const actual=Buffer.from(received.slice(7),'hex');
  return expected.length===actual.length && timingSafeEqual(expected,actual);
}

const routing = {
  '1':'agendamentos', '2':'financeiro', '3':'comercial',
  '4':'clinico', '5':'cursos', '6':'administrativo'
};
const menu = 'Olá! Bem-vindo à Fibonacci Odontologia.\nPara direcionarmos seu atendimento, responda com o número do setor:\n1 - Agendamentos e avaliações\n2 - Financeiro e pagamentos\n3 - Lentes em porcelana\n4 - Pós-atendimento clínico\n5 - Cursos e mentorias\n6 - Outros assuntos.';

async function saveOutbound(conversationId, externalId, text) {
  await db('wa_messages',{method:'POST',body:{
    conversation_id:conversationId,external_id:externalId,direction:'outbound',
    body:text,message_type:'text',status:'accepted'
  }});
}

async function saveMessage(m, contacts, echo=false) {
  // Echo de coexistência pode usar "to" em vez de "from".
  const waId = String(echo?(m.to||m.recipient_id||''):(m.from||''));
  if (!/^[0-9]{8,20}$/.test(waId) || !m.id) return;
  const externalId=String(m.id);
  const found=await db('wa_messages',{query:'select=id&external_id=eq.'+encodeURIComponent(externalId)+'&limit=1'});
  if (found?.length) return;
  const type=String(m.type||'text');
  const text=type==='text'?String(m.text?.body||'').slice(0,4096):
    '[Mensagem do tipo '+type.slice(0,25)+' — mídia não importada automaticamente]';
  const contact=contacts.find(c=>c.wa_id===waId);
  const contactName=String(contact?.profile?.name||'Contato do WhatsApp').slice(0,120);
  const results=await db('wa_conversations',{query:'select=id,department_slug&wa_id=eq.'+encodeURIComponent(waId)+'&limit=1'});
  const newChat=!results?.length;
  let convo=results?.[0];
  const ts=m.timestamp && /^\d{10,13}$/.test(String(m.timestamp))
    ? new Date(Number(m.timestamp)*(String(m.timestamp).length===10?1000:1)).toISOString()
    : new Date().toISOString();
  if (!convo) {
    try {
      const rows=await db('wa_conversations',{method:'POST',prefer:'return=representation',body:{
        wa_id:waId, contact_name:contactName, department_slug:'triagem',
        last_inbound_at:echo?null:ts,last_message_at:ts
      }});
      convo=rows?.[0];
    } catch {
      const rows=await db('wa_conversations',{query:'select=id,department_slug&wa_id=eq.'+encodeURIComponent(waId)+'&limit=1'});
      convo=rows?.[0];
    }
  }
  if (!convo?.id) throw new Error('Falha ao registrar conversa');
  const nextDept = !echo ? routing[text.trim()] : undefined;
  const patch = {last_message_at:ts};
  if (!echo) patch.last_inbound_at=ts;
  if (nextDept) patch.department_slug=nextDept;
  if (contact) patch.contact_name=contactName;
  await db('wa_conversations',{query:'id=eq.'+encodeURIComponent(convo.id),method:'PATCH',body:patch});
  try {
    await db('wa_messages',{method:'POST',body:{
      conversation_id:convo.id,external_id:externalId,
      direction:echo?'echo':'inbound',body:text,message_type:type,status:'received',
      created_at:ts
    }});
  } catch(err) {
    if (!String(err.message).includes('409')) throw err; // webhook repetido
    return;
  }
  if (!echo && process.env.WHATSAPP_AUTO_MENU_ENABLED==='true' && (newChat || nextDept)) {
    const ack = nextDept ? 'Sua conversa foi encaminhada para '+({
      agendamentos:'Agendamentos',financeiro:'Financeiro',comercial:'Lentes em porcelana',
      clinico:'Atendimento clínico',cursos:'Cursos e mentorias',administrativo:'Administrativo'
    })[nextDept]+'. Nossa equipe dará continuidade ao atendimento.' : menu;
    try {
      const messageId=await metaSend(waId,ack);
      await saveOutbound(convo.id,messageId,ack);
    } catch(err) {
      console.error('Resposta automática indisponível:',err.message);
    }
  }
}

export async function POST(request) {
  const raw=Buffer.from(await request.arrayBuffer());
  if (!secureSignature(raw,request.headers.get('x-hub-signature-256'),process.env.WHATSAPP_APP_SECRET)) {
    return new Response('Assinatura inválida',{status:403});
  }
  let payload;
  try { payload=JSON.parse(raw.toString('utf8')); }
  catch {return new Response('Corpo inválido',{status:400});}
  if(payload?.object!=='whatsapp_business_account') return Response.json({ok:true});
  try {
    for(const entry of payload.entry||[]) for(const change of entry.changes||[]) {
      if(change.field!=='messages') continue;
      const value=change.value||{};
      if(process.env.WHATSAPP_PHONE_NUMBER_ID &&
        value.metadata?.phone_number_id &&
        String(value.metadata.phone_number_id)!==String(process.env.WHATSAPP_PHONE_NUMBER_ID)) continue;
      const contacts=value.contacts||[];
      for(const m of value.messages||[]) await saveMessage(m,contacts);
      for(const m of value.smb_message_echoes||[]) await saveMessage(m,contacts,true);
      for(const status of value.statuses||[]) {
        if(!status.id) continue;
        await db('wa_messages',{query:'external_id=eq.'+encodeURIComponent(status.id),
          method:'PATCH',body:{status:String(status.status||'unknown').slice(0,40)}});
      }
    }
    return Response.json({ok:true});
  } catch(error) {
    console.error('Falha webhook WhatsApp:',error?.message);
    return Response.json({error:'Falha temporária ao registrar evento'}, {status:503});
  }
}
