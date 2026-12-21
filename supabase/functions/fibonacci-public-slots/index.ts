import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const url=Deno.env.get('SUPABASE_URL')??'';
let secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')??'';
try {
  const keys=JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')??'{}');
  if(keys.default)secret=keys.default;
} catch { /* legacy configuration */ }
const db=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
const allowedOrigin=(origin:string|null)=>!origin||/^https:\/\/fibonacci-management(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(origin);
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get('Origin');
 if(!allowedOrigin(origin))return new Response(JSON.stringify({error:'Origem não permitida'}),{status:403,headers:{'Content-Type':'application/json'}});
 const headers:Record<string,string>={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin'};
 if(origin)headers['Access-Control-Allow-Origin']=origin;
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'content-type','Access-Control-Max-Age':'600'}});
 if(req.method!=='GET')return new Response(JSON.stringify({error:'Método não permitido'}),{status:405,headers});
 try {
   const now=new Date();
   const from=new Date(now.getTime()-48*3600*1000).toISOString();
   const until=new Date(now.getTime()+60*24*3600*1000).toISOString();
   const {data,error}=await db.from('appointments')
     .select('starts_at,dentist')
     .in('status',['pending','confirmed'])
     .gte('starts_at',from).lt('starts_at',until)
     .order('starts_at',{ascending:true}).limit(1000);
   if(error)throw error;
   const slots=(data||[]).map((e:{starts_at:string;dentist:string|null})=>({starts_at:e.starts_at,dentist:e.dentist||null}));
   return new Response(JSON.stringify({slots,limited_to_days:60}),{status:200,headers});
 } catch {
   return new Response(JSON.stringify({error:'Agenda indisponível no momento'}),{status:503,headers});
 }
});
