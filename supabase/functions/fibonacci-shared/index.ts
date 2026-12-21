import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
let adminKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
try {
  const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
  if (keys.default) adminKey = keys.default;
} catch (_) { /* legacy key fallback */ }
const admin = createClient(supabaseUrl, adminKey, { auth: { persistSession: false, autoRefreshToken: false } });
const allowedTables = ['appointments','boleto_sellers','boleto_contracts','boleto_receipts','boleto_commission_payouts','fibonacci_payment_sheet','fibonacci_payment_sheet_receipts'] as const;
type Table = typeof allowedTables[number];
const uuidRe = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const timeRe = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/;
const dateRe = /^\d{4}-\d{2}-\d{2}$/;
const dentists=['Dr. Leonardo Kuribaiashi','Dra. Rafaela Miranda'];
const procedures=['Clínico geral','Implante','Endodontia','Lentes de porcelana — início','Lentes de porcelana — finalização'];
const allowedOrigin = (origin: string|null) => !origin || /^https:\/\/fibonacci-management(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(origin);
function json(body: unknown, status = 200, origin: string|null = null) {
  const headers: Record<string,string> = {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin'};
  if (origin && allowedOrigin(origin)) headers['Access-Control-Allow-Origin'] = origin;
  return new Response(JSON.stringify(body), {status,headers});
}
const clean = (v:unknown,max=120) => typeof v==='string' ? v.trim().slice(0,max) : '';
const amount = (v:unknown) => {
  const n=Number(v);return Number.isFinite(n)&&n>0&&n<100000000? Math.round(n*100)/100:NaN;
};
function safeInsert(table:Table, p:Record<string,unknown>) {
  if (table==='appointments') {
    const name=clean(p.name),phone=clean(p.phone,25),starts_at=clean(p.starts_at,40);
    if(name.length<2 || !/^[0-9+ ()-]{10,25}$/.test(phone) || !timeRe.test(starts_at)) throw Error('Dados de agendamento inválidos');
    const dentist=clean(p.dentist,80),procedure=clean(p.procedure,100);
    if(!dentists.includes(dentist) || !procedures.includes(procedure)) throw Error('Selecione o dentista e o procedimento');
    return {name,phone,starts_at,dentist,procedure,status:'pending'};
  }
  if(table==='boleto_sellers'){
    const name=clean(p.name);if(name.length<2)throw Error('Nome do vendedor inválido');
    return {name};
  }
  if(table==='boleto_contracts'){
    const patient_name=clean(p.patient_name),seller_id=clean(p.seller_id),total_amount=amount(p.total_amount),installments=Number(p.installments);
    if(patient_name.length<2 || !uuidRe.test(seller_id) || !Number.isFinite(total_amount) || !Number.isInteger(installments)||installments<1||installments>72)throw Error('Contrato inválido');
    const first_due=p.first_due?clean(p.first_due,10):null;
    if(first_due && !dateRe.test(first_due))throw Error('Data de vencimento inválida');
    return {patient_name,patient_phone:clean(p.patient_phone,25)||null,seller_id,total_amount,installments,first_due,notes:clean(p.notes,1000)||null,cost_base:2500,commission_rate:0.15};
  }
  if(table==='boleto_receipts'){
    const contract_id=clean(p.contract_id),received_on=clean(p.received_on,10),v=amount(p.amount);
    const installment_number=p.installment_number==null?null:Number(p.installment_number);
    if(!uuidRe.test(contract_id)||!dateRe.test(received_on)||!Number.isFinite(v)|| (installment_number!==null&&(!Number.isInteger(installment_number)||installment_number<1||installment_number>72)))throw Error('Recebimento inválido');
    return {contract_id,received_on,amount:v,installment_number,notes:clean(p.notes,250)||null};
  }
  if(table==='boleto_commission_payouts'){
    const contract_id=clean(p.contract_id),paid_on=clean(p.paid_on,10),v=amount(p.amount);
    if(!uuidRe.test(contract_id)||!dateRe.test(paid_on)||!Number.isFinite(v))throw Error('Repasse inválido');
    return {contract_id,paid_on,amount:v,notes:clean(p.notes,250)||null};
  }

  if(table==='fibonacci_payment_sheet'){
    const patient_name=clean(p.patient_name),v=Number(p.contracted_amount),paid=p.paid_amount==null||p.paid_amount===''?null:Number(p.paid_amount);
    const reported=p.reported_balance==null||p.reported_balance===''?null:Number(p.reported_balance);
    const next_date=p.next_collection_date?clean(p.next_collection_date,10):null;
    const payment_status=clean(p.payment_status,40)||'AGUARDANDO';
    if(patient_name.length<2||!Number.isFinite(v)||v<0||v>=100000000||
       (paid!==null&&(!Number.isFinite(paid)||paid<0||paid>=100000000))||
       (reported!==null&&(!Number.isFinite(reported)||reported<0||reported>=100000000))||
       (next_date&&!dateRe.test(next_date))||
       !['PAGO','AGUARDANDO','DEVENDO','REGULAR','ATRASADO','COBRANÇA JUDICIAL'].includes(payment_status))
       throw Error('Confira os dados da planilha de pagamentos');
    const collection_stage=clean(p.collection_stage,40)||'AUTOMATICO';
    if(!['AUTOMATICO','JURIDICO_NEGATIVADO'].includes(collection_stage))throw Error('Classificação de cobrança inválida');
    return {patient_name,collection_stage,contracted_amount:Math.round(v*100)/100,
      paid_amount:paid===null?null:Math.round(paid*100)/100,
      reported_balance:reported===null?null:Math.round(reported*100)/100,
      next_collection_date:next_date,payment_status,notes:clean(p.notes,3000)||null};
  }
  if(table==='fibonacci_payment_sheet_receipts'){
    const sheet_id=clean(p.sheet_id),received_on=clean(p.received_on,10),v=amount(p.amount);
    if(!uuidRe.test(sheet_id)||!dateRe.test(received_on)||!Number.isFinite(v))
      throw Error('Recebimento inválido');
    return {sheet_id,received_on,amount:v,notes:clean(p.notes,250)||null};
  }
  throw Error('Tabela desconhecida');
}
async function checkFinancialLimit(table:Table, record:Record<string,unknown>) {
  if(table==='fibonacci_payment_sheet_receipts'){
    const id=record.sheet_id as string;
    const {data:sheet,error:sErr}=await admin.from('fibonacci_payment_sheet').select('contracted_amount,paid_amount').eq('id',id).maybeSingle();
    if(sErr||!sheet)throw Error('Paciente não encontrado na planilha');
    const {data:previous,error:pErr}=await admin.from('fibonacci_payment_sheet_receipts').select('amount').eq('sheet_id',id).is('voided_at',null);
    if(pErr)throw Error('Não foi possível conferir pagamentos');
    const actual=Number(sheet.paid_amount||0)+(previous||[]).reduce((n,r)=>n+Number(r.amount),0);
    if(actual+Number(record.amount)>Number(sheet.contracted_amount)+0.005)throw Error('O recebimento supera o total contratado');
    return;
  }
  if(table!=='boleto_receipts'&&table!=='boleto_commission_payouts')return;
  const contractId=record.contract_id as string;
  const {data:contract,error:contractError}=await admin.from('boleto_contracts').select('total_amount').eq('id',contractId).single();
  if(contractError||!contract)throw Error('Contrato não encontrado');
  const total=Math.round(Number(contract.total_amount)*100);
  const {data:rs,error:rError}=await admin.from('boleto_receipts').select('amount').eq('contract_id',contractId).is('voided_at',null);
  if(rError)throw Error('Erro ao verificar recebimentos');
  const collected=(rs||[]).reduce((n,r)=>n+Math.round(Number(r.amount)*100),0);
  const cents=Math.round(Number(record.amount)*100);
  if(table==='boleto_receipts'&&collected+cents>total)throw Error('Pagamento supera o saldo do contrato');
  if(table==='boleto_commission_payouts') {
    const {data:ps,error:pError}=await admin.from('boleto_commission_payouts').select('amount').eq('contract_id',contractId).is('voided_at',null);
    if(pError)throw Error('Erro ao verificar repasses');
    const paid=(ps||[]).reduce((n,p)=>n+Math.round(Number(p.amount)*100),0);
    const unlocked=Math.min(Math.round(Math.max(total-250000,0)*.15),Math.round(Math.max(Math.min(collected,total)-250000,0)*.15));
    if(paid+cents>unlocked)throw Error('Repasse supera a comissão liberada');
  }
}
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get('Origin');
 if(!allowedOrigin(origin))return json({error:'Origem não permitida'},403,origin);
 if(req.method==='OPTIONS'){
   return new Response(null,{status:204,headers:{
     'Access-Control-Allow-Origin': origin ?? '*',
     'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
     'Access-Control-Allow-Headers':'content-type',
     'Access-Control-Max-Age':'3600',
     'Vary':'Origin'
   }});
 }
 if(req.method==='GET'){
   const {error}=await admin.from('appointments').select('id').limit(1);
   return json({ok:!error,service:'Fibonacci Shared API',database:!error},error?503:200,origin);
 }
 if(req.method!=='POST')return json({error:'Método não permitido'},405,origin);
 let input:any;
 try{const raw=await req.text();if(raw.length>18000)throw Error('Requisição grande');input=JSON.parse(raw)}catch{return json({error:'Requisição inválida'},400,origin)}
 const table=input.table as Table,op=input.op;
 if(!allowedTables.includes(table))return json({error:'Tabela não permitida'},400,origin);
 try{
   if(op==='select'){
     const offset=Number(input.offset||0),limit=Number(input.limit||1000);
     if(!Number.isInteger(offset)||offset<0||offset>100000||!Number.isInteger(limit)||limit<1||limit>1000)throw Error('Paginação inválida');
     let query=admin.from(table).select('*').range(offset,offset+limit-1);
     if(table==='appointments')query=query.order('starts_at',{ascending:true});
     const {data,error}=await query;
     if(error)throw Error('Falha ao carregar dados');
     return json({data,error:null},200,origin);
   }
   if(op==='insert'){
     if(!input.payload||typeof input.payload!=='object'||Array.isArray(input.payload))throw Error('Registro inválido');
     const record=safeInsert(table,input.payload);
     await checkFinancialLimit(table,record);
     const {data,error}=await admin.from(table).insert(record).select('*').single();
     if(error)throw Error(error.code==='23P01'?'Este dentista já tem atendimento nesse período':error.code==='23505'?'Registro já existe':error.code==='23514'?'Verifique os limites e horários':'Não foi possível salvar o registro');
     return json({data,error:null},200,origin);
   }
   if(op==='update'){
     const id=clean(input.id);
     if(!uuidRe.test(id))throw Error('Registro inválido');
     if(table==='appointments'){
       const payload=input.payload;
       if(!payload||typeof payload!=='object'||Array.isArray(payload))throw Error('Alteração inválida');
       const keys=Object.keys(payload);
       if(!keys.length||keys.some(k=>!['status','name','phone','starts_at','dentist','procedure'].includes(k)))throw Error('Campos de alteração inválidos');
       const patch:Record<string,unknown>={};
       if('status' in payload){
         const status=clean(payload.status);
         if(!['pending','confirmed','completed','cancelled'].includes(status))throw Error('Status inválido');
         patch.status=status;
       }
       if('name' in payload){
         const name=clean(payload.name);
         if(name.length<2)throw Error('Nome inválido');
         patch.name=name;
       }
       if('phone' in payload){
         const phone=clean(payload.phone,25);
         if(!/^[0-9+ ()-]{10,25}$/.test(phone))throw Error('Telefone inválido');
         patch.phone=phone;
       }
       if('dentist' in payload){
         const dentist=clean(payload.dentist,80);
         if(!dentists.includes(dentist))throw Error('Dentista inválido');
         patch.dentist=dentist;
       }
       if('procedure' in payload){
         const procedure=clean(payload.procedure,100);
         if(!procedures.includes(procedure))throw Error('Procedimento inválido');
         patch.procedure=procedure;
       }
       if('starts_at' in payload){
         const starts_at=clean(payload.starts_at,40);
         if(!timeRe.test(starts_at)||!Number.isFinite(Date.parse(starts_at)))throw Error('Horário inválido');
         patch.starts_at=starts_at;
         const {data:existing,error:readError}=await admin.from('appointments').select('starts_at').eq('id',id).maybeSingle();
         if(readError||!existing)throw Error('Agendamento não encontrado');
         if(Date.parse(starts_at)!==Date.parse(existing.starts_at))patch.status='pending';
       }
       const {data,error}=await admin.from('appointments').update(patch).eq('id',id).select('*').maybeSingle();
       if(error)throw Error(error.code==='23P01'?'Este dentista já tem atendimento nesse período':error.code==='23514'?'Verifique o horário e os campos':'Não foi possível atualizar o agendamento');
       if(!data)throw Error('Agendamento não encontrado');
       return json({data,error:null},200,origin);
     }

     if(table==='fibonacci_payment_sheet'){
       const p=input.payload;
       if(!p||typeof p!=='object'||Array.isArray(p))throw Error('Alteração inválida');
       const keys=Object.keys(p);
       if(!keys.length||keys.some(k=>!['patient_name','next_collection_date','contracted_amount','paid_amount','reported_balance','payment_status','notes','collection_stage'].includes(k)))
         throw Error('Campos de alteração inválidos');
       const {data:old,error:oldErr}=await admin.from('fibonacci_payment_sheet').select('*').eq('id',id).maybeSingle();
       if(oldErr||!old)throw Error('Registro não encontrado');
       const candidate=safeInsert(table,{...old,...p});
       const {data,error}=await admin.from('fibonacci_payment_sheet').update(candidate).eq('id',id).select('*').maybeSingle();
       if(error||!data)throw Error('Falha ao salvar a planilha');
       return json({data,error:null},200,origin);
     }
     if(table==='fibonacci_payment_sheet_receipts'){
       const payload=input.payload;
       if(!payload||typeof payload!=='object'||Array.isArray(payload))throw Error('Alteração de pagamento inválida');
       const keys=Object.keys(payload);
       if(!keys.length||keys.some(k=>!['voided_at','amount','received_on','notes'].includes(k)))
         throw Error('Campos de pagamento inválidos');
       const {data:previous,error:previousError}=await admin.from('fibonacci_payment_sheet_receipts')
         .select('id,sheet_id,amount,received_on,notes,voided_at').eq('id',id).maybeSingle();
       if(previousError||!previous)throw Error('Recebimento não encontrado');
       if(previous.voided_at)throw Error('Recebimento já estornado');
       if('voided_at' in payload){
         if(keys.length!==1||!payload.voided_at)throw Error('Para estornar, use somente o campo de estorno');
         const {data,error}=await admin.from('fibonacci_payment_sheet_receipts')
           .update({voided_at:new Date().toISOString()}).eq('id',id).is('voided_at',null).select('*').maybeSingle();
         if(error||!data)throw Error('Não foi possível estornar recebimento');
         return json({data,error:null},200,origin);
       }
       const received_on=Object.hasOwn(payload,'received_on')?clean(payload.received_on,10):previous.received_on;
       const newAmount=Object.hasOwn(payload,'amount')?amount(payload.amount):Number(previous.amount);
       const notes=Object.hasOwn(payload,'notes')?clean(payload.notes,250)||null:previous.notes;
       if(!dateRe.test(received_on)||!Number.isFinite(Date.parse(received_on+'T12:00:00Z'))||!Number.isFinite(newAmount))
         throw Error('Confira a data e o valor do recebimento');
       const {data:contract,error:contractError}=await admin.from('fibonacci_payment_sheet')
         .select('contracted_amount,paid_amount').eq('id',previous.sheet_id).maybeSingle();
       if(contractError||!contract)throw Error('Registro do paciente não encontrado');
       const {data:other,error:othersError}=await admin.from('fibonacci_payment_sheet_receipts')
         .select('id,amount').eq('sheet_id',previous.sheet_id).is('voided_at',null);
       if(othersError)throw Error('Não foi possível verificar pagamentos existentes');
       const paidInOthers=(other||[]).filter(r=>r.id!==id)
         .reduce((sum,r)=>sum+Math.round(Number(r.amount)*100),0);
       const historicalCents=Math.round(Number(contract.paid_amount||0)*100);
       const contractedCents=Math.round(Number(contract.contracted_amount)*100);
       if(historicalCents+paidInOthers+Math.round(newAmount*100)>contractedCents)
         throw Error('Este valor supera o saldo do paciente');
       const {data,error}=await admin.from('fibonacci_payment_sheet_receipts')
         .update({amount:newAmount,received_on,notes}).eq('id',id).is('voided_at',null).select('*').maybeSingle();
       if(error||!data)throw Error('Não foi possível corrigir este recebimento');
       return json({data,error:null},200,origin);
     }
     if(table==='boleto_receipts'){
       if(!input.payload?.voided_at)throw Error('Apenas estorno é permitido');
       const {data,error}=await admin.from('boleto_receipts').update({voided_at:new Date().toISOString()}).eq('id',id).is('voided_at',null).select('*').maybeSingle();
       if(error||!data)throw Error('Não foi possível estornar recebimento');
       return json({data,error:null},200,origin);
     }
     throw Error('Alteração não permitida');
   }
   throw Error('Operação não permitida');
 } catch(e) {
   return json({data:null,error:{message:e instanceof Error?e.message:'Erro inesperado'}},400,origin);
 }
});