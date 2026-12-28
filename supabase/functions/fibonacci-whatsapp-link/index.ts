import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const url = Deno.env.get('SUPABASE_URL') ?? '';
let serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
try {
  const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
  if (keys.default) serviceKey = keys.default;
} catch (_) { /* Use legacy service key */ }

const admin = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false }
});
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const allowedOrigin = (o: string | null) => !o ||
  /^https:\/\/fibonacci-management(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(o);

function response(body: unknown, status: number, origin: string | null) {
  const headers: Record<string,string> = {
    'Content-Type':'application/json; charset=utf-8',
    'Cache-Control':'no-store', 'Vary':'Origin'
  };
  if (origin && allowedOrigin(origin)) headers['Access-Control-Allow-Origin'] = origin;
  return new Response(JSON.stringify(body), {status, headers});
}
function fail(message: string, origin: string | null, status=400) {
  return response({error:message},status,origin);
}
async function sha256(token: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,'0')).join('');
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('Origin');
  if (!allowedOrigin(origin)) return fail('Origem não autorizada',origin,403);
  if (req.method==='OPTIONS') {
    return new Response(null,{status:204,headers:{
      'Access-Control-Allow-Origin':origin??'*',
      'Access-Control-Allow-Methods':'POST, OPTIONS',
      'Access-Control-Allow-Headers':'content-type',
      'Access-Control-Max-Age':'3600',
      'Vary':'Origin'
    }});
  }
  if (req.method!=='POST') return fail('Método não permitido',origin,405);
  let input: any;
  try {
    const raw=await req.text();
    if (raw.length>9000) return fail('Requisição muito grande',origin,413);
    input=JSON.parse(raw);
  } catch {return fail('JSON inválido',origin);}
  const access=String(input?.access??'');
  if (!/^[A-Za-z0-9_-]{40,128}$/.test(access)) return fail('Link de acesso inválido',origin,403);
  try {
    const hash=await sha256(access);
    const {data:link,error:linkError}=await admin.from('wa_link_access')
      .select('active,expires_at').eq('token_hash',hash).maybeSingle();
    if(linkError) throw Error('Falha ao verificar acesso');
    if(!link?.active || (link.expires_at && Date.parse(link.expires_at)<=Date.now()))
      return fail('Link desativado ou inválido',origin,403);

    const op=String(input?.op??'');
    if(op==='bootstrap') {
      const {data,error}=await admin.from('wa_departments').select('slug,name,sort_order')
        .eq('active',true).order('sort_order');
      if(error) throw error;
      return response({departments:data||[],connected:Boolean(Deno.env.get('WHATSAPP_ACCESS_TOKEN') && Deno.env.get('WHATSAPP_PHONE_NUMBER_ID'))},200,origin);
    }

    if(op==='list') {
      const {data,error}=await admin.from('wa_conversations')
        .select('id,wa_id,contact_name,department_slug,status,assigned_to,last_inbound_at,last_message_at')
        .order('last_message_at',{ascending:false}).limit(250);
      if(error) throw error;
      return response({conversations:data||[]},200,origin);
    }

    const id=String(input?.conversation_id??'');
    if(!uuid.test(id)) return fail('Conversa inválida',origin);

    if(op==='messages') {
      const {data,error}=await admin.from('wa_messages')
        .select('id,direction,body,status,created_at,message_type')
        .eq('conversation_id',id).order('created_at',{ascending:true}).limit(500);
      if(error) throw error;
      return response({messages:data||[]},200,origin);
    }

    if(op==='update') {
      const payload: Record<string,unknown>={};
      if(input?.status !== undefined) {
        if(!['open','closed'].includes(input.status)) return fail('Status inválido',origin);
        payload.status=input.status;
      }
      if(input?.department_slug !== undefined) {
        const slug=String(input.department_slug);
        const {data:dept,error:deptError}=await admin.from('wa_departments')
          .select('slug').eq('slug',slug).eq('active',true).maybeSingle();
        if(deptError||!dept) return fail('Setor inválido',origin);
        payload.department_slug=slug;
        payload.assigned_to=null;
      }
      if(!Object.keys(payload).length) return fail('Nenhuma alteração solicitada',origin);
      const {data,error}=await admin.from('wa_conversations')
        .update(payload).eq('id',id).select('id,status,department_slug').maybeSingle();
      if(error) throw error;
      if(!data) return fail('Conversa não encontrada',origin,404);
      return response({conversation:data},200,origin);
    }

    if(op==='send') {
      const body=String(input?.body??'').trim();
      if(!body || body.length>4096) return fail('Mensagem deve ter entre 1 e 4096 caracteres',origin);
      const phoneId=Deno.env.get('WHATSAPP_PHONE_NUMBER_ID');
      const token=Deno.env.get('WHATSAPP_ACCESS_TOKEN');
      if(!phoneId||!token) return fail('Número WhatsApp ainda não conectado à Meta.',origin,503);
      const {data:c,error:ce}=await admin.from('wa_conversations')
        .select('id,wa_id,status,last_inbound_at').eq('id',id).maybeSingle();
      if(ce) throw ce;
      if(!c) return fail('Conversa não encontrada',origin,404);
      if(c.status!=='open') return fail('Reabra a conversa antes de responder',origin,409);
      if(!c.last_inbound_at || Date.now()-Date.parse(c.last_inbound_at)>=24*60*60*1000)
        return fail('Janela de 24 horas encerrada. Use um modelo aprovado pela Meta.',origin,409);
      const version=Deno.env.get('WHATSAPP_GRAPH_API_VERSION') || 'v27.0';
      if(!/^v\d+\.\d+$/.test(version)) return fail('Versão da Meta inválida',origin,503);
      const meta=await fetch('https://graph.facebook.com/'+version+'/'+encodeURIComponent(phoneId)+'/messages',{
        method:'POST',
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
        body:JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',
          to:c.wa_id,type:'text',text:{preview_url:false,body}})
      });
      const accepted=await meta.json().catch(()=>({}));
      if(!meta.ok||!accepted.messages?.[0]?.id) {
        console.error('Meta WhatsApp request failed:',meta.status,accepted?.error?.code);
        return fail('Meta não aceitou a mensagem. Verifique o canal e a janela de atendimento.',origin,502);
      }
      const externalId=accepted.messages[0].id;
      const {error:writeError}=await admin.from('wa_messages').insert({
        conversation_id:id,external_id:externalId,direction:'outbound',
        message_type:'text',body,status:'accepted',sent_by:null
      });
      if(writeError) console.error('Mensagem enviada mas não registrada:',writeError.code);
      await admin.from('wa_conversations').update({last_message_at:new Date().toISOString()}).eq('id',id);
      return response({ok:true},200,origin);
    }
    return fail('Ação desconhecida',origin);
  } catch(error) {
    console.error('fibonacci-whatsapp-link error:',error instanceof Error?error.message:'unexpected');
    return fail('Não foi possível processar a solicitação.',origin,503);
  }
});
