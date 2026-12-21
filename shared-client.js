(()=>{
'use strict';
const ENDPOINT='https://utgnupyeeofnlwinlbgt.supabase.co/functions/v1/fibonacci-shared';
// Acesso por link, sem chave de acesso. Apenas as tabelas da API operacional são permitidas.
window.fibonacciHasAccess=true;
function query(table){
 const q={op:'select',table,payload:null,id:null,offset:0,limit:1000};
 const obj={
  select(){return obj},
  insert(data){q.op='insert';q.payload=data;return obj},
  update(data){q.op='update';q.payload=data;return obj},
  eq(name,value){if(name==='id')q.id=value;return obj},
  is(){return obj},
  range(start,end){q.offset=Number(start);q.limit=Math.min(1000,Number(end)-Number(start)+1);return obj},
  limit(count){q.limit=Math.min(1000,Number(count));return obj},
  order(){return obj},
  single(){return obj},
  maybeSingle(){return obj},
  then(resolve,reject){
   const run=async()=>{

    try{
     const response=await fetch(ENDPOINT,{
      method:'POST',mode:'cors',cache:'no-store',referrerPolicy:'no-referrer',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify(q)
     });
     const payload=await response.json();
     if(!response.ok)return {data:null,error:{message:typeof payload.error==='string'?payload.error:(payload.error?.message||'Falha de comunicação com o servidor')}};
     return {data:payload.data??null,error:null};
    }catch(err){return {data:null,error:{message:'Não foi possível conectar ao servidor da clínica. Verifique sua conexão.'}}}
   };
   return Promise.resolve().then(run).then(resolve,reject)
  }
 };
 return obj;
}
window.fibonacciDB={from:query};
})();