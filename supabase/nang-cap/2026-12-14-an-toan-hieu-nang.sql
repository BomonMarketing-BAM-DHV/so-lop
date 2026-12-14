-- 0022: Dọn theo cảnh báo an toàn / hiệu năng của Supabase (rà soát 14/12/2026).
--
-- 1. Hàm chưa cố định search_path (cảnh báo "Function Search Path Mutable"): đặt search_path = public, extensions,
--    pg_temp cho mọi hàm trong schema public chưa có, trừ hàm của extension. Giữ cả "extensions" như mặc định của
--    Supabase, nên hàm nào đang gọi pgcrypto không đổi hành vi.
-- 2. Chỉ mục cho khoá ngoại chưa có chỉ mục (cảnh báo "Unindexed foreign keys", 32 chỗ): xoá / lọc theo các cột này nhanh hơn.
-- 3. Hàm trigger thông báo (notify_*) không ai cần gọi thẳng qua API: thu quyền EXECUTE của anon / authenticated
--    (trigger vẫn chạy bình thường, quyền chỉ kiểm lúc tạo trigger).
-- 4. app_schema_version(): trang Quản trị đọc để biết database đã chạy tới file nào.
--
-- Không đổi dữ liệu, không đụng dữ liệu sinh viên. Không phụ thuộc 0021 (hỏi đáp). Nếu chạy file hỏi đáp SAU file này
-- thì chạy lại file này một lần nữa để phủ cả các bảng / hàm hỏi đáp.
-- Chạy lại file này lần nữa vẫn an toàn.

-- 1. search_path cố định
do $do$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind in ('f', 'p')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
  loop
    begin
      execute format('alter function %s set search_path = public, extensions, pg_temp', r.sig);
    exception when others then
      raise notice 'Bỏ qua hàm % (%)', r.sig, sqlerrm;
    end;
  end loop;
end $do$;

-- 2. Chỉ mục cho mọi khoá ngoại chưa có (kể cả bảng của file sau, nếu chạy lại file này sau khi chạy file đó).
--    Tên chỉ mục: <bảng>_<cột>_fk_idx.
do $do$
declare r record;
begin
  for r in
    select c.conrelid::regclass as tbl, c.conrelid::regclass::text as tname,
           string_agg(quote_ident(a.attname), ', ' order by k.ord) as cols,
           string_agg(a.attname, '_' order by k.ord) as colnames
    from pg_constraint c
    cross join lateral unnest(c.conkey) with ordinality k(attnum, ord)
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
    where c.contype = 'f' and c.connamespace = 'public'::regnamespace
      and not exists (
        select 1 from pg_index i
        where i.indrelid = c.conrelid
          and (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] @> c.conkey)
    group by c.oid, c.conrelid
  loop
    execute format('create index if not exists %I on %s (%s)', left(r.tname || '_' || r.colnames, 56) || '_fk_idx', r.tbl, r.cols);
  end loop;
end $do$;

-- 3. Hàm trigger: không gọi thẳng qua API
revoke execute on function notify_dept_event(), notify_task_assigned(), notify_task_comment(), notify_task_status()
  from public, anon, authenticated;

-- 4. Phiên bản database (file migration mới nhất đã chạy). File sau nâng số này.
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 22 $$;
revoke execute on function app_schema_version() from public;
grant execute on function app_schema_version() to authenticated;
