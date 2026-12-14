import {createFinanceManager} from './handler.mjs';
const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
if(!url||!key)throw Error('Missing configuration');
Deno.serve(createFinanceManager(async ({digest,action,body,intent})=>{
 const result=await fetch(url+'/rest/v1/rpc/ct_finances_manage',{method:'POST',
  headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
  body:JSON.stringify({p_digest:digest,p_action:action,p_body:body,p_intent:intent}),
  signal:AbortSignal.timeout(12000)});
 if(!result.ok)throw Error('Database unavailable');
 return result.json();
}));
