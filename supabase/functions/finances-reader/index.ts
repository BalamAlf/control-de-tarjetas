import {createHandler} from './handler.mjs';
const url=Deno.env.get('SUPABASE_URL');
const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
if(url!=='https://outymkzrkgsrrsbyaasf.supabase.co'||!key)throw Error('Production configuration unavailable');
Deno.serve(createHandler(async (digest,route)=>{
 const response=await fetch(url+'/rest/v1/rpc/ct_finances_reader_snapshot',{method:'POST',
  headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
  body:JSON.stringify({p_digest:digest,p_route:route}),signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error('Database unavailable');
 return response.json();
}));

