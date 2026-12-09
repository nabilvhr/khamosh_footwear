-- Table and function grants for the API roles. RLS policies still decide which rows each role sees.
-- (Tables created by migration 0001 ended up without SELECT/INSERT/UPDATE/DELETE for `authenticated`,
-- so every request failed with "permission denied for table".)
grant usage on schema public to anon, authenticated;

revoke all on all tables in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Business functions the app calls through supabase.rpc()
grant execute on function public.app_role(), public.app_location(), public.is_manager(), public.can_see_cost() to authenticated;
grant execute on function public.generate_skus(uuid) to authenticated;
grant execute on function public.create_purchase_order(uuid, jsonb, date, text) to authenticated;
grant execute on function public.create_grn(uuid, uuid, jsonb, text, date, numeric, text) to authenticated;
grant execute on function public.confirm_grn(uuid, boolean) to authenticated;
grant execute on function public.post_opening_stock(uuid, jsonb, text) to authenticated;
grant execute on function public.post_adjustment(uuid, jsonb, text) to authenticated;
grant execute on function public.send_transfer(uuid, uuid, jsonb, text) to authenticated;
grant execute on function public.receive_transfer(uuid, jsonb) to authenticated;

-- Future tables/functions get the same grants automatically
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
