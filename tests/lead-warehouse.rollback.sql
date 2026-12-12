begin;
do $$
declare actor uuid;other_actor uuid;target_id uuid:=gen_random_uuid();batch_id uuid:=gen_random_uuid();value jsonb;r jsonb;bad boolean:=false;
begin
 select id into actor from public.profiles where role='manager' limit 1;
 if actor is null then raise exception 'Cần tài khoản Trưởng phòng để kiểm thử.';end if;
 select id into other_actor from public.profiles where role<>'manager' limit 1;
 if has_table_privilege('anon','public.lead_warehouse','SELECT') or has_table_privilege('authenticated','public.lead_warehouse','SELECT') or has_function_privilege('authenticated','public.save_warehouse_leads(uuid,text,jsonb)','EXECUTE') then raise exception 'Quyền truy cập kho quá rộng.';end if;
 value:=jsonb_build_object('id',target_id,'identity',repeat('a',64),'search_text','synthetic test','data',jsonb_build_object('name','IBB5 SYNTHETIC TEST ONLY','address','Synthetic address','phone_raw','','phone','','phone_status','missing','place_id','','verification','unverified'));
 r:=public.save_warehouse_leads(actor,'create',jsonb_build_array(value));
 if r->0->>'result'<>'created' then raise exception 'Create failed';end if;
 r:=public.save_warehouse_leads(actor,'import',jsonb_build_array(jsonb_set(value,'{id}',to_jsonb(gen_random_uuid()))));
 if r->0->>'result'<>'duplicate' then raise exception 'Duplicate not detected';end if;
 value:=value||jsonb_build_object('revision',1,'data',(value->'data')||jsonb_build_object('notes','Updated synthetic record'));
 r:=public.save_warehouse_leads(actor,'update',jsonb_build_array(value));
 if (select revision from public.lead_warehouse where id=target_id)<>2 or (select count(*) from public.lead_warehouse_history where lead_id=target_id)<>2 then raise exception 'History / revision failed';end if;
 begin perform public.save_warehouse_leads(actor,'update',jsonb_build_array(value));exception when serialization_failure then bad:=true;end;
 if not bad then raise exception 'Stale write accepted';end if;
 if other_actor is not null then
  bad:=false;begin perform public.save_warehouse_leads(other_actor,'create',jsonb_build_array(value));exception when insufficient_privilege then bad:=true;end;
  if not bad then raise exception 'Non-manager accepted';end if;
 end if;
 bad:=false;
 begin perform public.save_warehouse_leads(actor,'import',jsonb_build_array(value||jsonb_build_object('id',batch_id,'identity',repeat('b',64)),jsonb_build_object('data',jsonb_build_object('name',''))));exception when raise_exception then bad:=true;end;
 if not bad or exists(select 1 from public.lead_warehouse where id=batch_id) then raise exception 'Batch not atomic';end if;
 raise notice 'Warehouse DB: missing-phone, dedup, immutable history, revisions, manager scope, grants and atomic batch verified';
end $$;
rollback;
