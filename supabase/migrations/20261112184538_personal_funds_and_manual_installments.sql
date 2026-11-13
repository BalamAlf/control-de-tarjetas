begin;
create or replace function public.ct_finances_valid(p jsonb) returns boolean language plpgsql immutable security invoker set search_path='' as $$
declare e jsonb; a jsonb; k text; seen text[]:='{}'; cats text[]:=array['uncategorized','housing','groceries','dining','transport','health','subscriptions','shopping','other']; funds text[]:=array['savings_deposit','savings_withdrawal','emergency_deposit','emergency_withdrawal'];
begin
 if p is null or jsonb_typeof(p)<>'object' or octet_length(p::text)>1500000 or not (p ?& array['version','ownerPersonId','entries','assignments','coverage']) or (p-array['version','ownerPersonId','entries','assignments','coverage'])<>'{}'::jsonb or p->'version'<>'1'::jsonb or jsonb_typeof(p->'ownerPersonId')<>'string' or not (p->>'ownerPersonId'='' or p->>'ownerPersonId'~'^[A-Za-z0-9_-]{1,100}$') or jsonb_typeof(p->'entries')<>'array' or jsonb_typeof(p->'assignments')<>'object' or jsonb_typeof(p->'coverage')<>'object' then return false;end if;
 if jsonb_array_length(p->'entries')>5000 or (select count(*) from jsonb_object_keys(p->'assignments'))>5000 or (select count(*) from jsonb_object_keys(p->'coverage'))>1200 then return false;end if;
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
create schema if not exists ct_internal;
revoke all on schema ct_internal from public, anon;
grant usage on schema ct_internal to authenticated;

create function ct_internal.set_installment_sequence(p_expected jsonb, p_month text, p_sequence integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_owner uuid := auth.uid();
  v_id text := p_expected->>'id';
  v_settings jsonb;
  v_purchase jsonb;
  v_terms integer;
  v_baseline date;
  v_month date;
  v_snapshot text;
  v_progress integer;
begin
  if v_owner is null then raise exception 'Inicia sesión.' using errcode='42501'; end if;
  if v_id is null or p_sequence is null or p_month is null or p_month !~ '^(19|20|21)[0-9]{2}-(0[1-9]|1[0-2])$' then
    raise exception 'Selecciona el mes y el número de cuota.';
  end if;
  select settings into v_settings from public.ct_books where owner_id=v_owner for update;
  select payload into v_purchase from public.ct_purchases where owner_id=v_owner and id=v_id for update;
  if v_purchase is null or v_purchase is distinct from p_expected then
    raise exception 'La compra cambió. Actualiza la página y vuelve a intentarlo.';
  end if;
  v_terms := (v_purchase->>'terms')::integer;
  if v_purchase->>'msi' is distinct from 'true' or v_terms<2 or p_sequence not between 1 and v_terms or v_settings->'purchaseControls'->v_id->>'deleted'='true' then
    raise exception 'El número de cuota debe corresponder a una compra activa a meses.';
  end if;
  v_month := (p_month||'-01')::date;
  if v_purchase->>'legacy'='true' then
    v_baseline := (v_settings->>'baseline'||'-01')::date;
    v_snapshot := coalesce(v_settings->>'snapshotMonth',case when v_settings->>'baseline'='2026-12' and v_settings->>'paidThrough'='2026-11' then '2026-11' end);
    if p_month=v_snapshot then
      v_progress := p_sequence;
    elsif v_month>=v_baseline then
      v_progress := p_sequence-1-((extract(year from v_month)-extract(year from v_baseline))*12+extract(month from v_month)-extract(month from v_baseline))::integer;
    end if;
    if v_progress is null or v_progress<0 or v_progress>v_terms then
      raise exception 'Elige un mes de referencia compatible con el historial de esta compra.';
    end if;
    v_purchase := v_purchase||jsonb_build_object('paid',v_progress,'remaining',v_terms-v_progress);
  else
    v_purchase := v_purchase||jsonb_build_object('start',to_char(v_month-make_interval(months=>p_sequence-1),'YYYY-MM'));
  end if;
  update public.ct_purchases set payload=v_purchase where owner_id=v_owner and id=v_id;
  return v_purchase;
end;
$$;
revoke all on function ct_internal.set_installment_sequence(jsonb,text,integer) from public,anon;
grant execute on function ct_internal.set_installment_sequence(jsonb,text,integer) to authenticated;

create function public.ct_set_installment_sequence(p_expected jsonb,p_month text,p_sequence integer)
returns jsonb language sql security invoker set search_path='' as $$
  select ct_internal.set_installment_sequence(p_expected,p_month,p_sequence);
$$;
revoke all on function public.ct_set_installment_sequence(jsonb,text,integer) from public,anon;
grant execute on function public.ct_set_installment_sequence(jsonb,text,integer) to authenticated;
notify pgrst,'reload schema';
commit;
