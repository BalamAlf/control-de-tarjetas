
create schema if not exists ct_finances_access;
create table ct_finances_access.manage_keys(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 label text not null check(length(label) between 1 and 80),
 digest text unique not null,
 revoked_at timestamptz,
 window_start timestamptz not null default now(),
 requests integer not null default 0,
 created_at timestamptz not null default now()
);
create table ct_finances_access.changes(
 key_id uuid not null references ct_finances_access.manage_keys(id) on delete cascade,
 intent uuid not null,
 request_hash text not null,
 result jsonb not null,
 created_at timestamptz not null default now(),
 primary key(key_id,intent)
);
alter table ct_finances_access.manage_keys enable row level security;
alter table ct_finances_access.changes enable row level security;
revoke all on ct_finances_access.manage_keys,ct_finances_access.changes from public,anon,authenticated;

create function public.ct_finances_manage_key(p_label text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();token text;k uuid;
begin
 if uid is null then raise exception 'Inicia sesión.' using errcode='42501';end if;
 if p_label is null or length(trim(p_label)) not between 1 and 80 then raise exception 'Nombre inválido.';end if;
 perform 1 from public.ct_finances where owner_id=uid for update;
 if not found then raise exception 'Configura Finanzas primero.';end if;
 if (select count(*) from ct_finances_access.manage_keys where owner_id=uid and revoked_at is null)>=10 then raise exception 'Revoca un acceso anterior antes de crear otro.';end if;
 token:='ctf_manage_'||replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
 insert into ct_finances_access.manage_keys(owner_id,label,digest) values(uid,trim(p_label),encode(sha256(convert_to(token,'UTF8')),'hex')) returning id into k;
 return jsonb_build_object('credentialId',k,'token',token,'expiresAt',null);
end $$;
create function public.ct_finances_revoke_manage(p_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Inicia sesión.' using errcode='42501';end if;
 update ct_finances_access.manage_keys set revoked_at=now() where owner_id=auth.uid() and id=p_id and revoked_at is null;
 return found;
end $$;
revoke all on function public.ct_finances_manage_key(text),public.ct_finances_revoke_manage(uuid) from public,anon;
grant execute on function public.ct_finances_manage_key(text),public.ct_finances_revoke_manage(uuid) to authenticated;

create function public.ct_finances_manage(p_digest text,p_action text,p_body jsonb default '{}'::jsonb,p_intent uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare k ct_finances_access.manage_keys%rowtype; f public.ct_finances%rowtype; prior ct_finances_access.changes%rowtype;
 t timestamptz; h text; next_payload jsonb; item jsonb; old jsonb; rows jsonb; result jsonb; item_id text;
begin
 select * into k from ct_finances_access.manage_keys where digest=p_digest for update;
 if not found then return jsonb_build_object('status',401,'code','unauthorized');end if;
 t:=clock_timestamp();
 if k.revoked_at is not null then return jsonb_build_object('status',401,'code','unauthorized');end if;
 if k.window_start+interval '1 minute'<=t then
  update ct_finances_access.manage_keys set window_start=t,requests=1 where id=k.id;
 elsif k.requests>=30 then
  return jsonb_build_object('status',429,'code','rate_limited','retryAfter',greatest(1,ceil(extract(epoch from k.window_start+interval '1 minute'-t))::int));
 else update ct_finances_access.manage_keys set requests=requests+1 where id=k.id;end if;
 if p_action='connection' then return jsonb_build_object('status',200,'environment','production','access','read_write','version','1',
 'scopes',jsonb_build_array('finances:state:read','finances:entries:write','finances:debit:write'));end if;
 select * into f from public.ct_finances where owner_id=k.owner_id for update;
 if not found then return jsonb_build_object('status',404,'code','finances_not_found');end if;
 if p_action='state' then
  return jsonb_build_object('status',200,'revision',f.revision,'entries',coalesce((select jsonb_agg(e) from jsonb_array_elements(f.payload->'entries') e where e->>'type' in ('income','expense') and (e->>'scope'='personal' or (e->>'shareBps')::int>0)),'[]'::jsonb),'debitAccounts',coalesce(f.payload->'debitAccounts','[]'::jsonb));
 end if;
 if p_action not in ('upsert_entry','discard_entry','restore_entry','set_debit') or p_action is null or p_intent is null or p_body is null or jsonb_typeof(p_body)<>'object' or octet_length(p_body::text)>12000 then return jsonb_build_object('status',400,'code','invalid_request');end if;
 h:=encode(sha256(convert_to(p_action||':'||p_body::text,'UTF8')),'hex');
 select * into prior from ct_finances_access.changes where key_id=k.id and intent=p_intent;
 if found then
  if prior.request_hash<>h then return jsonb_build_object('status',409,'code','idempotency_conflict');end if;
  return prior.result;
 end if;
 if p_body->>'expectedRevision' is null or p_body->>'expectedRevision'!~'^[0-9]{1,10}$' or (p_body->>'expectedRevision')::bigint<>f.revision then return jsonb_build_object('status',409,'code','revision_conflict');end if;
 next_payload:=f.payload;
 if p_action in ('upsert_entry','set_debit') then
  if p_body-array['expectedRevision','entry','account']<>'{}'::jsonb then return jsonb_build_object('status',400,'code','invalid_request');end if;
  item:=case when p_action='set_debit' then p_body->'account' else p_body->'entry' end;
  item_id:=item->>'id';
  if item is null or jsonb_typeof(item)<>'object' or item_id is null or item_id!~'^[A-Za-z0-9_-]{1,100}$' then return jsonb_build_object('status',400,'code','invalid_item');end if;
  if p_action='upsert_entry' then
   select e into old from jsonb_array_elements(next_payload->'entries') e where e->>'id'=item_id;
   if item->>'type' not in ('income','expense') or item->>'type' is null or item->>'contributor' is distinct from 'alonso' or item->>'scope' is distinct from 'personal' or item->>'shareBps' is distinct from '10000' or (old is not null and (old->>'scope'<>'personal' or old->>'contributor'<>'alonso' or old->>'type'='contribution')) then return jsonb_build_object('status',403,'code','personal_only');end if;
   if item->>'deleted' is distinct from 'false' or old->>'deleted'='true' then return jsonb_build_object('status',400,'code','use_restore_or_discard');end if;
   select coalesce(jsonb_agg(case when e->>'id'=item_id then item else e end order by ord),'[]') into rows from jsonb_array_elements(next_payload->'entries') with ordinality a(e,ord);
   if old is null then rows:=rows||jsonb_build_array(item);end if;
   next_payload:=jsonb_set(next_payload,'{entries}',rows);
  else
   select e into old from jsonb_array_elements(coalesce(next_payload->'debitAccounts','[]')) e where e->>'id'=item_id;
   select coalesce(jsonb_agg(case when e->>'id'=item_id then item else e end order by ord),'[]') into rows from jsonb_array_elements(coalesce(next_payload->'debitAccounts','[]')) with ordinality a(e,ord);
   if old is null then rows:=rows||jsonb_build_array(item);end if;
   next_payload:=jsonb_set(next_payload,'{debitAccounts}',rows);
  end if;
 else
  if p_body-array['expectedRevision','id']<>'{}'::jsonb then return jsonb_build_object('status',400,'code','invalid_request');end if;
  item_id:=p_body->>'id';
  select e into old from jsonb_array_elements(next_payload->'entries') e where e->>'id'=item_id;
  if old is null then return jsonb_build_object('status',404,'code','entry_not_found');end if;
  if old->>'scope'<>'personal' or old->>'contributor'<>'alonso' or old->>'type'='contribution' then return jsonb_build_object('status',403,'code','personal_only');end if;
  select jsonb_agg(case when e->>'id'=item_id then jsonb_set(e,'{deleted}',to_jsonb(p_action='discard_entry')) else e end order by ord) into rows from jsonb_array_elements(next_payload->'entries') with ordinality a(e,ord);
  next_payload:=jsonb_set(next_payload,'{entries}',rows);
 end if;
 if not public.ct_finances_valid(next_payload) then return jsonb_build_object('status',400,'code','invalid_item');end if;
 update public.ct_finances set payload=next_payload,revision=f.revision+1 where owner_id=k.owner_id;
 result:=jsonb_build_object('status',200,'revision',f.revision+1,'id',item_id,'action',p_action);
 insert into ct_finances_access.changes(key_id,intent,request_hash,result) values(k.id,p_intent,h,result);
 return result;
end $$;
revoke all on function public.ct_finances_manage(text,text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.ct_finances_manage(text,text,jsonb,uuid) to service_role;

