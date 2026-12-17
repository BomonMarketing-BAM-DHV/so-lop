-- 0029: Đợt kê khai và tính giờ (17/12/2026).
--
-- Cuối năm mỗi giảng viên kê khai BM01 (giờ giảng, hướng dẫn, NCKH, giờ hành chính) kèm minh chứng.
-- Mỗi giảng viên tự lập một hoặc nhiều đợt kê khai (vd "Năm 2026, 01/01–31/12"). Mỗi dòng thuộc một phần:
--   • giang_day  : I. Khối lượng giảng dạy (giờ chuẩn, nhập tay theo bảng PĐT gửi)
--   • nckh       : II. Nghiên cứu khoa học (giờ NCKH, nhập tay theo Phụ lục II; 3 giờ NCKH = 1 giờ chuẩn)
--   • huong_dan  : III. Hướng dẫn TT, KLTN, hội đồng, CTĐT (số lượng × định mức giờ chuẩn)
--   • hanh_chinh : IV. Hoạt động khác (số lượng × định mức giờ hành chính; 3 giờ HC = 1 giờ chuẩn)
-- Dòng gắn được nhiều minh chứng trong Kho (evidence_ids). App chỉ tính tham khảo; số chốt vẫn do Khoa xác nhận.
-- Quyền: chỉ chủ đợt xem / sửa / xoá (riêng tư). Không có cột Mã CBGD, CCCD, số tài khoản.
-- app_schema_version() = 29. Cần chạy sau file 2026-12-17-gan-the-minh-chung.sql (0028). Chạy lại vẫn an toàn.

create table if not exists declarations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 200),
  from_date date not null,
  to_date date not null,
  note text check (note is null or length(note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (to_date >= from_date)
);
create index if not exists declarations_owner_id_fk_idx on declarations (owner_id, from_date desc);
alter table declarations enable row level security;
drop policy if exists declarations_own on declarations;
create policy declarations_own on declarations for all
  using (owner_id = auth.uid() and is_teacher()) with check (owner_id = auth.uid() and is_teacher());
grant select, insert, update, delete on declarations to authenticated;

create table if not exists declaration_lines (
  id uuid primary key default gen_random_uuid(),
  declaration_id uuid not null references declarations(id) on delete cascade,
  owner_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  section text not null check (section in ('giang_day', 'nckh', 'huong_dan', 'hanh_chinh')),
  code text check (code is null or length(code) <= 20),
  content text not null check (length(trim(content)) between 1 and 1000),
  unit text check (unit is null or length(unit) <= 40),
  quantity numeric(10, 3) check (quantity is null or quantity >= 0),
  rate numeric(10, 3) check (rate is null or rate >= 0),
  hours numeric(10, 3) not null default 0 check (hours >= 0),
  evidence_note text check (evidence_note is null or length(evidence_note) <= 2000),
  evidence_ids uuid[] not null default '{}' check (cardinality(evidence_ids) <= 50),
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists declaration_lines_declaration_id_fk_idx on declaration_lines (declaration_id, section, position);
create index if not exists declaration_lines_owner_id_fk_idx on declaration_lines (owner_id);
alter table declaration_lines enable row level security;
drop policy if exists declaration_lines_own on declaration_lines;
create policy declaration_lines_own on declaration_lines for all
  using (owner_id = auth.uid() and is_teacher())
  with check (owner_id = auth.uid() and is_teacher()
    and exists (select 1 from declarations d where d.id = declaration_id and d.owner_id = auth.uid()));
grant select, insert, update, delete on declaration_lines to authenticated;

-- Sửa dòng thì cập nhật thời điểm sửa của đợt; không cho đổi chủ / đổi đợt.
create or replace function declaration_lines_touch() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if tg_op = 'UPDATE' and (new.owner_id <> old.owner_id or new.declaration_id <> old.declaration_id) then
    raise exception 'Không đổi được chủ hoặc đợt của dòng kê khai';
  end if;
  update declarations set updated_at = now() where id = coalesce(new.declaration_id, old.declaration_id);
  return coalesce(new, old);
end $$;
drop trigger if exists declaration_lines_touch on declaration_lines;
create trigger declaration_lines_touch after insert or update or delete on declaration_lines
  for each row execute function declaration_lines_touch();

create or replace function declarations_guard() returns trigger
language plpgsql set search_path = public, extensions, pg_temp as $$
begin
  if new.owner_id <> old.owner_id then raise exception 'Không đổi được chủ đợt kê khai'; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists declarations_guard on declarations;
create trigger declarations_guard before update on declarations for each row execute function declarations_guard();

revoke execute on function declaration_lines_touch(), declarations_guard() from public, anon;

create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 29 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
