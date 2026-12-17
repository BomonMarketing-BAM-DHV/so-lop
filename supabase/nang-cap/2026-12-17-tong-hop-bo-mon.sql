-- 0030: Trang tổng hợp minh chứng và kê khai cho trưởng bộ môn (17/12/2026).
--
-- Trưởng bộ môn (hoặc quản trị) xem SỐ LIỆU tổng hợp theo từng thành viên trong một khoảng ngày:
-- số minh chứng tự tải lên, số lần được gắn thẻ đã xác nhận / đang chờ, số minh chứng theo loại,
-- và tổng giờ của đợt kê khai gần nhất (I, II, III, IV, tổng giờ chuẩn). Không trả tên file, ghi chú hay nội dung dòng kê khai:
-- muốn xem minh chứng cụ thể vẫn phải được gắn thẻ hoặc là việc bộ môn như trước.
-- app_schema_version() = 30. Cần chạy sau file 2026-12-17-dot-ke-khai.sql (0029). Chạy lại vẫn an toàn.

create or replace function dept_evidence_summary(p_dept uuid, p_from date, p_to date)
returns table (
  user_id uuid, full_name text, email text, role text,
  evidence_count int, by_category jsonb, tags_confirmed int, tags_pending int,
  declaration_title text, declaration_updated timestamptz,
  h_giang_day numeric, h_nckh numeric, h_huong_dan numeric, h_hanh_chinh numeric, h_tong numeric
)
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  if not (is_dept_head(p_dept) or is_admin()) then raise exception 'Chỉ trưởng bộ môn xem được tổng hợp'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'Khoảng ngày không hợp lệ'; end if;
  return query
  with mem as (
    select m.user_id as uid, p.full_name as fname, p.email as mail, m.role as mrole
    from department_members m join profiles p on p.id = m.user_id
    where m.department_id = p_dept
  ),
  ev as (
    select e.owner_id, e.category from evidence e
    where e.owner_id in (select uid from mem)
      and coalesce(e.happened_on, (e.created_at at time zone 'Asia/Ho_Chi_Minh')::date) between p_from and p_to
  ),
  tg as (
    select t.user_id as uid, count(*) filter (where t.status = 'xac_nhan')::int as ok, count(*) filter (where t.status = 'cho')::int as wait
    from evidence_tags t join evidence e on e.id = t.evidence_id
    where t.user_id in (select uid from mem)
      and coalesce(e.happened_on, (e.created_at at time zone 'Asia/Ho_Chi_Minh')::date) between p_from and p_to
    group by t.user_id
  ),
  dc as (
    select distinct on (d.owner_id) d.owner_id, d.id, d.title, d.updated_at
    from declarations d
    where d.owner_id in (select uid from mem) and d.from_date <= p_to and d.to_date >= p_from
    order by d.owner_id, d.updated_at desc
  ),
  hrs as (
    select l.declaration_id,
      sum(x.h) filter (where l.section = 'giang_day') as g, sum(x.h) filter (where l.section = 'nckh') as n,
      sum(x.h) filter (where l.section = 'huong_dan') as hd, sum(x.h) filter (where l.section = 'hanh_chinh') as hc
    from declaration_lines l
    cross join lateral (select case when l.quantity is not null and l.rate is not null then l.quantity * l.rate else l.hours end as h) x
    where l.declaration_id in (select id from dc)
    group by l.declaration_id
  )
  select mem.uid, mem.fname, mem.mail, mem.mrole,
    (select count(*)::int from ev where ev.owner_id = mem.uid),
    coalesce((select jsonb_object_agg(c.category, c.n) from (select ev.category, count(*) as n from ev where ev.owner_id = mem.uid group by ev.category) c), '{}'::jsonb),
    coalesce(tg.ok, 0), coalesce(tg.wait, 0),
    dc.title, dc.updated_at,
    round(coalesce(hrs.g, 0), 2), round(coalesce(hrs.n, 0), 2), round(coalesce(hrs.hd, 0), 2), round(coalesce(hrs.hc, 0), 2),
    round(coalesce(hrs.g, 0) + coalesce(hrs.n, 0) / 3 + coalesce(hrs.hd, 0) + coalesce(hrs.hc, 0) / 3, 2)
  from mem
  left join tg on tg.uid = mem.uid
  left join dc on dc.owner_id = mem.uid
  left join hrs on hrs.declaration_id = dc.id
  order by mem.mrole = 'head' desc, mem.fname nulls last, mem.mail;
end $$;
revoke execute on function dept_evidence_summary(uuid, date, date) from public, anon;
grant execute on function dept_evidence_summary(uuid, date, date) to authenticated;

create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 30 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
