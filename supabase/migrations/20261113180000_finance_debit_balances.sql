create or replace function public.ct_finances_valid(p jsonb) returns boolean language plpgsql immutable security invoker set search_path='' as $$
declare e jsonb; a jsonb; k text; seen text[]:='{}'; cats text[]:=array['uncategorized','housing','groceries','dining','transport','health','subscriptions','shopping','other']; funds text[]:=array['savings_deposit','savings_withdrawal','emergency_deposit','emergency_withdrawal','savings_opening','emergency_opening'];
begin
 if p is null or jsonb_typeof(p)<>'object' or octet_length(p::text)>1500000 or not (p ?& array['version','ownerPersonId','entries','assignments','coverage']) or (p-array['version','ownerPersonId','entries','assignments','coverage','debitAccounts'])<>'{}'::jsonb or p->'version'<>'1'::jsonb or jsonb_typeof(p->'ownerPersonId')<>'string' or not (p->>'ownerPersonId'='' or p->>'ownerPersonId'~'^[A-Za-z0-9_-]{1,100}$') or jsonb_typeof(p->'entries')<>'array' or jsonb_typeof(p->'assignments')<>'object' or jsonb_typeof(p->'coverage')<>'object' then return false;end if;
 if jsonb_array_length(p->'entries')>5000 or (select count(*) from jsonb_object_keys(p->'assignments'))>5000 or (select count(*) from jsonb_object_keys(p->'coverage'))>1200 then return false;end if;
 if p ? 'debitAccounts' then
  if jsonb_typeof(p->'debitAccounts')<>'array' then return false; end if;
  if jsonb_array_length(p->'debitAccounts')>20 then return false; end if;
  for a in select value from jsonb_array_elements(p->'debitAccounts') loop
   if jsonb_typeof(a)<>'object' or not (a ?& array['id','name','balanceCents','date']) or (a-array['id','name','balanceCents','date'])<>'{}'::jsonb then return false; end if;
   if jsonb_typeof(a->'id')<>'string' or a->>'id'!~'^[A-Za-z0-9_-]{1,100}$' or (a->>'id')=any(seen) or jsonb_typeof(a->'name')<>'string' or length(trim(a->>'name'))<1 or length(a->>'name')>60 or jsonb_typeof(a->'balanceCents')<>'number' or a->>'balanceCents'!~'^[0-9]+$' or (a->>'balanceCents')::numeric not between 0 and 10000000000 or jsonb_typeof(a->'date')<>'string' or a->>'date'!~'^(19|20|21)[0-9]{2}-(0[1-9]|1[0-2])-[0-9]{2}$' or (a->>'date')::date::text<>a->>'date' then return false; end if;
   seen:=array_append(seen,a->>'id');
  end loop;
  seen:='{}';
 end if;
 for e in select value from jsonb_array_elements(p->'entries') loop
  if jsonb_typeof(e)<>'object' or not (e ?& array['id','type','description','amountCents','date','status','scope','category','shareBps','contributor','method','deleted']) or (e-array['id','type','description','amountCents','date','status','scope','category','shareBps','contributor','method','deleted'])<>'{}'::jsonb then return false;end if;
  foreach k in array array['id','type','description','date','status','scope','category','contributor','method'] loop if jsonb_typeof(e->k)<>'string' then return false;end if;end loop;
  if e->>'id'!~'^[A-Za-z0-9_-]{1,100}$' or (e->>'id')=any(seen) or e->>'type' not in ('income','expense','contribution') or length(trim(e->>'description')) not between 1 and 160 or jsonb_typeof(e->'amountCents')<>'number' or e->>'amountCents'!~'^[0-9]+$' or (e->>'amountCents')::numeric not between 1 and 10000000000 or e->>'date'!~'^(19|20|21)[0-9]{2}-(0[1-9]|1[0-2])-[0-9]{2}$' or (e->>'date')::date::text<>e->>'date' or e->>'status' not in ('confirmed','planned') or e->>'scope' not in ('personal','household') or not ((e->>'category')=any(cats||funds)) or jsonb_typeof(e->'shareBps')<>'number' or e->>'shareBps'!~'^[0-9]+$' or (e->>'shareBps')::integer not between 0 and 10000 or e->>'contributor' not in ('alonso','fabiola') or e->>'method' not in ('cash','debit','transfer') or jsonb_typeof(e->'deleted')<>'boolean' then return false;end if;
  if e->>'type'='income' and (e->>'scope'<>'personal' or e->>'contributor'<>'alonso') or e->>'type'='contribution' and e->>'scope'<>'household' then return false;end if;
  if (e->>'category')=any(funds) and (e->>'type'<>'expense' or e->>'scope'<>'personal' or e->>'contributor'<>'alonso') then return false;end if;
  seen:=array_append(seen,e->>'id');
 end loop;
 for k,a in select key,value from jsonb_each(p->'assignments') loop
  if k!~'^[A-Za-z0-9_-]{1,100}$' or jsonb_typeof(a)<>'object' or not (a ?& array['scope','category','shareBps']) or (a-array['scope','category','shareBps'])<>'{}'::jsonb or jsonb_typeof(a->'scope')<>'string' or a->>'scope' not in ('personal','household','third_party') or jsonb_typeof(a->'category')<>'string' or not ((a->>'category')=any(cats)) or jsonb_typeof(a->'shareBps')<>'number' or a->>'shareBps'!~'^[0-9]+$' or (a->>'shareBps')::integer not between 0 and 10000 then return false;end if;
 end loop;
 for k,a in select key,value from jsonb_each(p->'coverage') loop
  if k!~'^(19|20|21)[0-9]{2}-(0[1-9]|1[0-2])$' or jsonb_typeof(a)<>'object' or not (a ?& array['income','expenses']) or (a-array['income','expenses'])<>'{}'::jsonb or jsonb_typeof(a->'income')<>'boolean' or jsonb_typeof(a->'expenses')<>'boolean' then return false;end if;
 end loop;
 return true;
exception when others then return false;
end;$$;
