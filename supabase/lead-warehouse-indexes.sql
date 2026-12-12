-- Cover the new foreign keys without changing existing dashboard tables.
create index lead_warehouse_created_by on public.lead_warehouse(created_by);
create index lead_warehouse_updated_by on public.lead_warehouse(updated_by);
create index lead_warehouse_history_actor on public.lead_warehouse_history(actor_id);
