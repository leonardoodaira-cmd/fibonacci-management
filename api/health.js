export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET')return res.status(405).json({ok:false});
 try{
  const r=await fetch('https://utgnupyeeofnlwinlbgt.supabase.co/functions/v1/fibonacci-shared',{method:'GET',cache:'no-store'});
  return res.status(r.ok?200:503).json({ok:r.ok,edgeStatus:r.status});
 }catch{return res.status(503).json({ok:false,edgeStatus:'unreachable'})}
}