
create or replace function ct_internal.shift_msi(p_expected jsonb,p_start text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); p jsonb; s jsonb; old_start text; snapshot text; new_purchase jsonb;
 months jsonb; moved jsonb:='{}'; m record; target text; offset_months int; terms int; progress int;
begin
 if uid is null then raise exception 'Inicia sesión.' using errcode='42501';end if;
 if p_start is null or p_start!~'^(19|20|21)[0-9]{2}-(0[1-9]|1[0-2])$' then raise exception 'Selecciona un mes válido.';end if;
 select settings into s from public.ct_books where owner_id=uid for update;
 if s is null then raise exception 'No se encontró la compra en tu cuenta.' using errcode='42501';end if;
 select payload into p from public.ct_purchases where owner_id=uid and id=p_expected->>'id' for update;
 if p is null or p is distinct from p_expected then raise exception 'La compra cambió. Actualiza y vuelve a abrirla.' using errcode='40001';end if;
 terms:=(p->>'terms')::int;
 if p->>'msi' is distinct from 'true' or terms<2 or s#>>array['purchaseControls',p->>'id','deleted']='true' then raise exception 'Selecciona una compra activa a MSI.';end if;
 if to_char((p_start||'-01')::date+make_interval(months=>terms-1),'YYYY-MM')>'2199-12' then raise exception 'El calendario supera el rango de fechas.';end if;
 old_start:=p->>'start';
 if p->>'legacy'='true' then
  snapshot:=coalesce(s->>'snapshotMonth',case when s->>'baseline'='2026-12' and s->>'paidThrough'='2026-11' then '2026-11' end);
  progress:=(p->>'paid')::int;
  if progress is null then raise exception 'Confirma primero qué cuota corresponde al mes actual.';end if;
  old_start:=to_char((coalesce(snapshot,s->>'baseline')||'-01')::date-make_interval(months=>case when snapshot is not null and progress>0 then progress-1 else progress end),'YYYY-MM');
 end if;
 if old_start is null then raise exception 'La compra no tiene un mes de referencia.';end if;
 offset_months:=(extract(year from (p_start||'-01')::date)-extract(year from (old_start||'-01')::date))::int*12+(extract(month from (p_start||'-01')::date)-extract(month from (old_start||'-01')::date))::int;
 months:=coalesce(s->'monthAdjustments','{}');
 for m in select key,value from jsonb_each(months) loop
  if m.value ? (p->>'id') then
   target:=to_char((m.key||'-01')::date+make_interval(months=>offset_months),'YYYY-MM');
   if target<'1900-01' or target>'2199-12' then raise exception 'Los ajustes quedan fuera del rango de fechas.';end if;
   moved:=moved||jsonb_build_object(target,m.value->(p->>'id'));
   months:=jsonb_set(months,array[m.key],m.value-(p->>'id'));
  end if;
 end loop;
 for m in select key,value from jsonb_each(moved) loop
  months:=jsonb_set(months,array[m.key],coalesce(months->m.key,'{}')||jsonb_build_object(p->>'id',m.value));
 end loop;
 new_purchase:=p||jsonb_build_object('start',p_start,'legacy',false,'paid',0,'remaining',terms);
 update public.ct_purchases set payload=new_purchase where owner_id=uid and id=p->>'id';
 update public.ct_books set settings=jsonb_set(s,'{monthAdjustments}',months) where owner_id=uid;
 return jsonb_build_object('purchase',new_purchase,'monthAdjustments',months);
end $$;
revoke all on function ct_internal.shift_msi(jsonb,text) from public,anon;
grant execute on function ct_internal.shift_msi(jsonb,text) to authenticated;
create function public.ct_shift_msi(p_expected jsonb,p_start text) returns jsonb
language sql security invoker set search_path='' as $$ select ct_internal.shift_msi(p_expected,p_start); $$;
revoke all on function public.ct_shift_msi(jsonb,text) from public,anon;
grant execute on function public.ct_shift_msi(jsonb,text) to authenticated;

