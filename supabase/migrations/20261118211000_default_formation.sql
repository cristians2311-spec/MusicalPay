create function private.save_default_quote_format(p_name text, p_budget jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  owner_band bigint;
  formation_id bigint;
begin
  select band_id into owner_band from public.app_users
  where user_id = (select auth.uid()) and is_active and role = 'owner';
  if not found then raise exception 'No autorizado' using errcode = '42501'; end if;

  perform 1 from public.bands where id = owner_band for update;
  formation_id := public.save_quote_format(p_name, p_budget);
  update public.formations set is_default = false where band_id = owner_band and is_default and id <> formation_id;
  update public.formations set is_default = true where band_id = owner_band and id = formation_id;
  return formation_id;
end;
$$;
revoke all on function private.save_default_quote_format(text, jsonb) from public, anon;
grant execute on function private.save_default_quote_format(text, jsonb) to authenticated;

create function public.save_default_quote_format(p_name text, p_budget jsonb)
returns bigint language sql security invoker set search_path = '' as $$
  select private.save_default_quote_format(p_name, p_budget);
$$;
revoke all on function public.save_default_quote_format(text, jsonb) from public, anon;
grant execute on function public.save_default_quote_format(text, jsonb) to authenticated;
