// Acesso Supabase exclusivamente no servidor. Nunca importar em HTML público.
export const supabaseUrl = process.env.SUPABASE_URL || 'https://utgnupyeeofnlwinlbgt.supabase.co';
const serviceKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY;

export async function db(table, { query = '', method = 'GET', body, prefer } = {}) {
  if (!serviceKey()) throw new Error('Supabase não configurado no servidor');
  const url = supabaseUrl + '/rest/v1/' + table + (query ? '?' + query : '');
  const headers = {
    apikey: serviceKey(),
    Authorization: 'Bearer ' + serviceKey(),
    'Content-Type': 'application/json'
  };
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(url, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body)
  });
  const value = await res.text();
  if (!res.ok) throw new Error('Supabase ' + res.status + ': ' + value.slice(0, 250));
  return value ? JSON.parse(value) : null;
}

export async function currentStaff(request) {
  const authorization = request.headers.get('authorization') || '';
  if (!authorization.startsWith('Bearer ')) return null;
  const publishable = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!publishable) throw new Error('SUPABASE_PUBLISHABLE_KEY ausente');
  const response = await fetch(supabaseUrl + '/auth/v1/user', {
    headers: { apikey: publishable, Authorization: authorization }
  });
  if (!response.ok) return null;
  const user = await response.json();
  if (!user || !/^[0-9a-f-]{36}$/i.test(user.id || '')) return null;
  const staff = await db('staff', {query:'select=role&user_id=eq.'+encodeURIComponent(user.id)+'&limit=1'});
  if (!staff?.length) return null;
  return { id: user.id, role: staff[0].role };
}

export async function mayUseDepartment(user, slug) {
  if (user.role === 'admin') return true;
  const rows = await db('wa_memberships', {
    query:'select=user_id&user_id=eq.'+encodeURIComponent(user.id)+'&department_slug=eq.'+encodeURIComponent(slug)+'&limit=1'
  });
  return Boolean(rows?.length);
}

export async function metaSend(to, body) {
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const version = process.env.WHATSAPP_GRAPH_API_VERSION || 'v27.0';
  if (!phoneId || !token) throw new Error('WhatsApp ainda não conectado');
  if (!/^v[0-9]+\.[0-9]+$/.test(version)) throw new Error('Versão da Graph API inválida');
  const r = await fetch('https://graph.facebook.com/'+version+'/'+encodeURIComponent(phoneId)+'/messages', {
    method: 'POST',
    headers:{'Content-Type':'application/json', Authorization:'Bearer '+token},
    body: JSON.stringify({messaging_product:'whatsapp', recipient_type:'individual', to,
      type:'text', text:{preview_url:false, body}})
  });
  const payload = await r.json().catch(()=>({}));
  if (!r.ok || !payload.messages?.[0]?.id)
    throw new Error(payload?.error?.message || 'Falha no envio para a Meta (' + r.status + ')');
  return payload.messages[0].id;
}
