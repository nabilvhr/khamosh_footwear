-- The plpgsql variable "fy" clashed with the doc_counters.fy column ("column reference fy is ambiguous").
create or replace function public.next_doc_no(p_type text, p_prefix text)
returns text language plpgsql volatile as $$
declare v_fy text := public.fy_label(); n int;
begin
  insert into public.doc_counters (doc_type, fy, last_no) values (p_type, v_fy, 1)
  on conflict (doc_type, fy) do update set last_no = public.doc_counters.last_no + 1
  returning last_no into n;
  return p_prefix || '/' || v_fy || '/' || lpad(n::text, 5, '0');
end $$;
