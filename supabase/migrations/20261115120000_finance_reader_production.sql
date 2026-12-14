create schema if not exists ct_finances_access;
create table if not exists ct_finances_access.keys (
 digest text primary key,
 owner_id uuid not null references auth.users(id) on delete cascade,
 expires_at timestamptz not null,
 window_start timestamptz not null default now(),
 requests integer not null default 0
);
alter table ct_finances_access.keys enable row level security;
revoke all on schema ct_finances_access from public, anon, authenticated;
revoke all on ct_finances_access.keys from public, anon, authenticated;
create or replace function public.ct_finances_reader_snapshot(p_digest text,p_route text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare k ct_finances_access.keys%rowtype; t timestamptz; result jsonb;
begin
 if p_route is null or p_route not in ('connection','summary','spending') then return jsonb_build_object('status',403);end if;
 select * into k from ct_finances_access.keys where digest=p_digest for update;
 if not found then return jsonb_build_object('status',401);end if;
 t:=clock_timestamp();
 if k.expires_at<=t then return jsonb_build_object('status',401);end if;
 if k.window_start+interval '1 minute'<=t then
  update ct_finances_access.keys set window_start=t,requests=1 where digest=p_digest;
 elsif k.requests>=30 then
  return jsonb_build_object('status',429,'retryAfter',greatest(1,ceil(extract(epoch from (k.window_start+interval '1 minute'-t)))::int));
 else
  update ct_finances_access.keys set requests=requests+1 where digest=p_digest;
 end if;
 if p_route='connection' then return jsonb_build_object('status',200);end if;
 select jsonb_build_object('status',200,'finances',f.payload,'book',
  b.settings||jsonb_build_object('purchases',coalesce(
   (select jsonb_agg(p.payload order by p.id) from public.ct_purchases p where p.owner_id=k.owner_id),'[]'::jsonb)))
 into result
 from public.ct_books b left join public.ct_finances f on f.owner_id=b.owner_id
 where b.owner_id=k.owner_id;
 return coalesce(result,jsonb_build_object('status',200,'finances',null,'book',null));
end;
$$;
revoke all on function public.ct_finances_reader_snapshot(text,text) from public,anon,authenticated;
grant execute on function public.ct_finances_reader_snapshot(text,text) to service_role;
