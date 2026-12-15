(()=>{
'use strict';
const ENDPOINT='https://utgnupyeeofnlwinlbgt.supabase.co/functions/v1/fibonacci-shared';
const STORE='fib_shared_access_session_v1';
const keyFromUrl=new URLSearchParams(location.hash.slice(1)).get('acesso')||'';
let key=keyFromUrl;
try {
 if(keyFromUrl) {
   sessionStorage.setItem(STORE,keyFromUrl);
   localStorage.setItem(STORE,keyFromUrl);
 } else {
   key=sessionStorage.getItem(STORE)||localStorage.getItem(STORE)||'';
 }
} catch {
 try {if(!keyFromUrl)key=sessionStorage.getItem(STORE)||'';}catch{}
}
if(!/^[A-Za-z0-9_-]{32,200}$/.test(key))key='';
window.fibonacciHasAccess=Boolean(key);
window.fibonacciCurrentKey=()=>key;
document.addEventListener('DOMContentLoaded',()=>{
 if(!key)return;
 for(const a of document.querySelectorAll('a[href]')){
  const href=a.getAttribute('href')||'';
  if(/^\/(?:agenda|painel|financeiro)(?:\/)?$/.test(href))a.href=href+'#acesso='+encodeURIComponent(key);
 }
});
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
    if(!key)return {data:null,error:{message:'Abra o link completo da Fibonacci, incluindo a chave de acesso.'}};
    try{
     const response=await fetch(ENDPOINT,{
      method:'POST',mode:'cors',cache:'no-store',referrerPolicy:'no-referrer',
      headers:{'Content-Type':'application/json','X-Fibonacci-Access':key},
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