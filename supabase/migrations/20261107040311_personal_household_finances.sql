begin;
create function public.ct_finances_valid(p jsonb) returns boolean language plpgsql immutable security invoker set search_path='' as $$
declare e jsonb; a jsonb; k text; seen text[]:='{}'; cats text[]:=array['uncategorized','housing','groceries','dining','transport','health','subscriptions','shopping','other'];
begin
 if p is null or jsonb_typeof(p)<>'object' or octet_length(p::text)>1500000 or not (p ?& array['version','ownerPersonId','entries','assignments','coverage']) or (p-array['version','ownerPersonId','entries','assignments','coverage'])<>'{}'::jsonb or p->'version'<>'1'::jsonb or jsonb_typeof(p->'ownerPersonId')<>'string' or not (p->>'ownerPersonId'='' or p->>'ownerPersonId'~'^[A-Za-z0-9_-]{1,100}$') or jsonb_typeof(p->'entries')<>'array' or jsonb_typeof(p->'assignments')<>'object' or jsonb_typeof(p->'coverage')<>'object' then return false;end if;
 if jsonb_array_length(p->'entries')>5000 or (select count(*) from jsonb_object_keys(p->'assignments'))>5000 or (select count(*) from jsonb_object_keys(p->'coverage'))>1200 then return false;end if;
 for e in select value from jsonb_array_elements(p->'entries') loop
  if jsonb_typeof(e)<>'object' or not (e ?& array['id','type','description','amountCents','date','status','scope','category','shareBps','contributor','method','deleted']) or (e-array['id','type','description','amountCents','date','status','scope','category','shareBps','contributor','method','deleted'])<>'{}'::jsonb then return false;end if;
  foreach k in array array['id','type','description','date','status','scope','category','contributor','method'] loop if jsonb_typeof(e->k)<>'string' then return false;end if;end loop;
  if e->>'id'!~'^[A-Za-z0-9_-]{1,100}$' or (e->>'id')=any(seen) or e->>'type' not in ('income','expense','contribution') or length(trim(e->>'description')) not between 1 and 160 or jsonb_typeof(e->'amountCents')<>'number' or e->>'amountCents'!~'^[0-9]+$' or (e->>'amountCents')::numeric not between 1 and 10000000000 or e->>'date'!~'^(19|20|21)[0-9]{2}-(0[1-9]|1[0-2])-[0-9]{2}$' or (e->>'date')::date::text<>e->>'date' or e->>'status' not in ('confirmed','planned') or e->>'scope' not in ('personal','household') or not ((e->>'category')=any(cats)) or jsonb_typeof(e->'shareBps')<>'number' or e->>'shareBps'!~'^[0-9]+$' or (e->>'shareBps')::integer not between 0 and 10000 or e->>'contributor' not in ('alonso','fabiola') or e->>'method' not in ('cash','debit','transfer') or jsonb_typeof(e->'deleted')<>'boolean' then return false;end if;
  if e->>'type'='income' and (e->>'scope'<>'personal' or e->>'contributor'<>'alonso') or e->>'type'='contribution' and e->>'scope'<>'household' then return false;end if;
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
revoke all on function public.ct_finances_valid(jsonb) from public,anon;
grant execute on function public.ct_finances_valid(jsonb) to authenticated;
create table public.ct_finances(
 owner_id uuid primary key references auth.users(id) on delete cascade,
 revision integer not null check(revision>0),
 payload jsonb not null check(public.ct_finances_valid(payload))
);
alter table public.ct_finances enable row level security;
revoke all on public.ct_finances from public,anon,authenticated;
grant select,insert on public.ct_finances to authenticated;
grant update(payload,revision) on public.ct_finances to authenticated;
create policy ct_finances_read on public.ct_finances for select to authenticated using((select auth.uid())=owner_id);
create policy ct_finances_insert on public.ct_finances for insert to authenticated with check((select auth.uid())=owner_id);
create policy ct_finances_update on public.ct_finances for update to authenticated using((select auth.uid())=owner_id) with check((select auth.uid())=owner_id);
create function public.ct_save_finances(p_payload jsonb,p_revision integer) returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_owner uuid:=auth.uid();v public.ct_finances%rowtype;
begin
 if v_owner is null then raise exception 'Inicia sesión.' using errcode='42501';end if;
 if p_revision is null or p_revision<0 or not public.ct_finances_valid(p_payload) then raise exception 'Datos de Finanzas inválidos.' using errcode='22023';end if;
 if p_revision=0 then
  insert into public.ct_finances(owner_id,revision,payload) values(v_owner,1,p_payload) on conflict(owner_id) do nothing returning * into v;
 else
  update public.ct_finances set payload=p_payload,revision=p_revision+1 where owner_id=v_owner and revision=p_revision returning * into v;
 end if;
 if v.owner_id is null then
  select * into v from public.ct_finances where owner_id=v_owner;
  if v.owner_id is null or v.revision<>p_revision+1 or v.payload<>p_payload then raise exception 'Finanzas cambió en otro dispositivo. Actualiza y vuelve a intentar.' using errcode='40001';end if;
 end if;
 return jsonb_build_object('payload',v.payload,'revision',v.revision);
end;$$;
revoke all on function public.ct_save_finances(jsonb,integer) from public,anon;
grant execute on function public.ct_save_finances(jsonb,integer) to authenticated;
notify pgrst,'reload schema';
commit;
