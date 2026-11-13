alter table public.ct_proposals alter column expires_at set default (clock_timestamp() + interval '12 hours');
