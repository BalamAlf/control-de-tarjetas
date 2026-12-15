import openapi from './openapi.mjs';

const scopes=['finances:state:read','finances:entries:write','finances:debit:write'];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cors={
 'Access-Control-Allow-Origin':'*',
 'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
 'Access-Control-Allow-Headers':'Authorization, Content-Type, Idempotency-Key',
 'Access-Control-Expose-Headers':'Retry-After'
};
const json=(value,status=200,headers={})=>Response.json(value,{status,headers:{'Cache-Control':'no-store',...cors,...headers}});
const error=(status,code,message,headers={})=>json({error:{code,message}},status,headers);
export function createFinanceManager(call){
 return async request=>{
  const url=new URL(request.url);
  const relative=url.pathname.replace(/^(?:\/functions\/v1)?(?:\/finances-manage)?\/v1/,'').replace(/\/$/,'');
  const metadata=['','/docs','/openapi.json'].includes(relative);
  const known=metadata||['/connection','/state','/changes'].includes(relative);
  if(request.method==='OPTIONS'&&known)return new Response(null,{status:204,headers:cors});
  if(metadata){
   if(request.method!=='GET')return error(405,'method_not_allowed','Usa GET.',{Allow:'GET'});
   if(relative==='/openapi.json')return json(openapi);
   return json({
    name:'Finanzas — Edición',version:'1.0.1',documentation:openapi.servers[0].url+'/openapi.json',
    authentication:'Bearer exclusivo ctf_manage_',routes:{connection:'GET /connection',state:'GET /state',write:'POST /changes'},
    savings:{action:'upsert_entry',entryType:'expense',category:'savings_deposit',amountUnit:'centavos MXN'},
    instructions:'Consultar state, usar revision como expectedRevision y enviar Idempotency-Key UUID estable durante reintentos.',
    example:openapi.paths['/changes'].post.requestBody.content['application/json'].example
   });
  }
  const path=url.pathname.replace(/\/$/,'').match(/^(?:\/functions\/v1)?(?:\/finances-manage)?\/v1\/(connection|state|changes)$/)?.[1];
  if(!path)return error(404,'not_found','Ruta desconocida.');
  const method=path==='changes'?'POST':'GET';
  if(request.method!==method)return error(405,'method_not_allowed','Método no permitido.',{Allow:method});
  const token=request.headers.get('Authorization')?.match(/^Bearer (ctf_manage_[a-f0-9]{64})$/)?.[1];
  if(!token)return error(401,'unauthorized','Acceso no autorizado.');
  let action=path,body={},intent=null;
  if(path==='changes'){
   intent=request.headers.get('Idempotency-Key');
   if(!uuid.test(intent??''))return error(400,'invalid_intent','Usa un UUID estable en Idempotency-Key.');
   if(!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))return error(415,'invalid_content_type','Usa application/json.');
   try{
    const reader=request.body?.getReader();
    if(!reader)return error(400,'invalid_request','Falta el cuerpo JSON.');
    let size=0;const chunks=[];
    while(true){
     const {done,value}=await reader.read();
     if(done)break;
     size+=value.byteLength;
     if(size>16000){await reader.cancel();return error(413,'body_too_large','Solicitud demasiado grande.');}
     chunks.push(value);
    }
    const bytes=new Uint8Array(size);let offset=0;
    for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    const parsed=JSON.parse(new TextDecoder().decode(bytes));
    if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)||!['upsert_entry','discard_entry','restore_entry','set_debit'].includes(parsed.action))return error(400,'invalid_request','Acción inválida.');
    action=parsed.action;body={...parsed};delete body.action;
   }catch{return error(400,'invalid_json','JSON inválido.');}
  }
  try{
   const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
   const digest=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
   const result=await call({digest,action,body,intent});
   const status=result.status;
   if(![200,400,401,403,404,409,429].includes(status))throw Error('Unexpected status');
   if(status!==200){
    const messages={revision_conflict:'Finanzas cambió. Consulta state y vuelve a revisar el cambio.',idempotency_conflict:'El identificador ya pertenece a otra solicitud.',personal_only:'Solo se pueden editar movimientos personales del titular.',unauthorized:'Acceso no autorizado.',rate_limited:'Intenta después.'};
    return error(status,result.code,messages[result.code]??'Revisa los datos de la solicitud.',status===429?{'Retry-After':String(result.retryAfter)}:{});
   }
   if(path==='connection')return json({...result,scopes});
   return json(result);
  }catch{return error(500,'internal_error','No se pudo completar la operación. Consulta state antes de reintentar.');}
 };
}

