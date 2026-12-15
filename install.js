/* Installation and standalone access recovery for Fibonacci Management. */
(()=>{
const paths=new Set(['/agenda','/painel','/financeiro']);
const path=location.pathname.replace(/\/$/,'')||'/';
if(!paths.has(path))return;
if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(()=>{}));
const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
let deferred=null;
const privateKey=(k)=>/^[A-Za-z0-9_-]{32,200}$/.test(k||'');
const storageKey='fib_shared_access_session_v1';
window.addEventListener('beforeinstallprompt',event=>{
 event.preventDefault();deferred=event;
});
if(standalone&&!window.fibonacciHasAccess){
 window.addEventListener('DOMContentLoaded',()=>{
  const veil=document.createElement('div');
  veil.style='position:fixed;z-index:10003;inset:0;background:rgba(8,20,37,.94);display:grid;place-items:center;padding:22px;color:#203149';
  const box=document.createElement('div');box.style='background:white;max-width:440px;width:100%;border-radius:18px;padding:27px;box-shadow:0 18px 60px #0004';
  const heading=document.createElement('h2');heading.textContent='Conectar o aplicativo Fibonacci';heading.style='font-size:21px;margin:0 0 10px;color:#13243c';
  const note=document.createElement('p');note.textContent='Para usar o aplicativo instalado neste aparelho, cole uma vez o link completo de acesso que recebeu da administração da clínica.';note.style='font:14px/1.5 system-ui;color:#65738b';
  const input=document.createElement('input');input.type='text';input.placeholder='Cole o link de acesso completo';input.setAttribute('aria-label','Link operacional completo');input.autocomplete='off';input.style='box-sizing:border-box;width:100%;padding:12px;border:1px solid #ccd5e0;border-radius:9px;font-size:13px';
  const action=document.createElement('button');action.textContent='Conectar';action.style='background:#14243d;color:white;font-weight:700;border:0;border-radius:9px;padding:12px 20px;margin-top:15px;width:100%;cursor:pointer';
  const error=document.createElement('div');error.style='color:#9b543b;margin-top:10px;font-size:12px';
  action.addEventListener('click',()=>{
   let token=input.value.trim();
   try{
    if(!privateKey(token)){
     const url=new URL(token);
     if(url.origin!==location.origin)throw Error('Outro site');
     token=new URLSearchParams(url.hash.slice(1)).get('acesso')||'';
    }
   }catch{}
   if(!privateKey(token)){error.textContent='Cole o link completo da agenda ou do financeiro, incluindo a chave de acesso.';return;}
   try{localStorage.setItem(storageKey,token);sessionStorage.setItem(storageKey,token);}catch{}
   location.replace('/agenda#acesso='+encodeURIComponent(token));
  });
  box.append(heading,note,input,action,error);veil.append(box);document.body.append(veil);
 });
 return;
}
if(standalone)return;
window.addEventListener('DOMContentLoaded',()=>{
 if(!window.fibonacciHasAccess||localStorage.getItem('fib-pwa-install-dismissed')==='yes')return;
 const container=document.createElement('div');
 container.style='position:fixed;z-index:9998;right:16px;bottom:16px;max-width:320px;width:calc(100% - 32px);display:flex;align-items:center;gap:11px;padding:13px 13px 13px 17px;background:#14243d;border:1px solid #bda074;color:white;border-radius:13px;box-shadow:0 14px 36px #0b182b55;font:13px/1.4 system-ui';
 const caption=document.createElement('div');caption.style='flex:1';
 const strong=document.createElement('strong');strong.textContent='Fibonacci no celular';strong.style='display:block;color:#f2e8d8';
 const desc=document.createElement('span');desc.textContent='Instale para abrir como aplicativo.';
 caption.append(strong,desc);
 const b=document.createElement('button');b.textContent='Instalar';b.style='border:0;padding:9px 12px;border-radius:8px;background:#d0b17c;color:#13243c;font-weight:750;cursor:pointer';
 const dismiss=document.createElement('button');dismiss.textContent='×';dismiss.setAttribute('aria-label','Ocultar aviso');dismiss.style='border:0;background:transparent;color:#fff;font-size:20px;padding:0 3px;cursor:pointer';
 dismiss.onclick=()=>{container.remove();try{localStorage.setItem('fib-pwa-install-dismissed','yes')}catch{}};
 b.onclick=async()=>{
  if(deferred){
   const p=deferred;deferred=null;
   try{await p.prompt();await p.userChoice}catch{}
  }else if(ios){
   alert('No iPhone: abra este link no Safari, toque em Compartilhar e escolha Adicionar à Tela de Início. Ative Abrir como App, quando aparecer.');
  }else{
   alert('No Chrome ou Edge: abra o menu do navegador e escolha Instalar aplicativo ou Adicionar à tela inicial.');
  }
 };
 container.append(caption,b,dismiss);document.body.append(container);
 window.addEventListener('appinstalled',()=>container.remove(),{once:true});
});
})();