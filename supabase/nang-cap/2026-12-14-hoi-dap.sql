-- 0021: Hỏi đáp tự động cho sinh viên cố vấn học tập (yêu cầu 14/12/2026).
--
-- Giảng viên tạo một "trang hỏi đáp" (qa_channels), gắn với Bộ môn để các giảng viên trong bộ môn cùng trả lời,
-- rồi gửi đường link /hoi/<mã> cho sinh viên. Sinh viên KHÔNG cần tài khoản:
--   · xem danh sách câu hỏi thường gặp (qa_faqs) giảng viên đã đăng;
--   · gửi câu hỏi → máy chủ app (/api/hoi/ask) nhờ Gemini trả lời CHỈ dựa trên câu hỏi thường gặp + tài liệu nguồn
--     (qa_sources: quy chế, thông báo… giảng viên dán vào). Không đủ căn cứ / hỏi việc riêng (điểm, hồ sơ, xin phép)
--     → câu hỏi vào hàng chờ, báo chuông cho giảng viên của trang; giảng viên nào rảnh thì nhận và trả lời;
--   · xem lại câu trả lời bằng mã riêng của câu hỏi (lưu trên máy sinh viên). Sinh viên không thấy câu hỏi của người khác.
-- Câu trả lời hay của giảng viên có thể lưu thành câu hỏi thường gặp để lần sau AI trả lời được.
-- AI không bao giờ nhận điểm, danh sách lớp hay dữ liệu sinh viên: chỉ nhận câu hỏi (đã che MSSV, email, số điện thoại)
-- và tài liệu giảng viên đăng. Thông tin liên hệ sinh viên tự ghi (không bắt buộc) chỉ giảng viên của trang thấy.
--
-- Không có dữ liệu sinh viên trong file. Chạy sau 0020. Chạy lại file này lần nữa vẫn an toàn.

-- ===== 1. BẢNG =====
create table if not exists qa_channels (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default encode(extensions.gen_random_bytes(5), 'hex') check (code ~ '^[a-z0-9]{6,16}$'),
  name text not null check (length(trim(name)) between 1 and 120),
  intro text check (length(intro) <= 2000),
  department_id uuid references departments on delete set null,
  owner_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  is_open boolean not null default true,
  ai_enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists qa_faqs (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references qa_channels on delete cascade,
  question text not null check (length(trim(question)) between 3 and 500),
  answer text not null check (length(trim(answer)) between 1 and 4000),
  topic text check (length(topic) <= 80),
  published boolean not null default true,
  source text not null default 'manual' check (source in ('manual', 'answer', 'import')),
  from_question uuid,
  hits int not null default 0,
  created_by uuid default auth.uid() references profiles(id) on delete set null,
  updated_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists qa_faqs_channel on qa_faqs (channel_id);

create table if not exists qa_sources (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references qa_channels on delete cascade,
  title text not null check (length(trim(title)) between 1 and 200),
  content text not null check (length(trim(content)) between 1 and 60000),
  published boolean not null default true,
  created_by uuid default auth.uid() references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists qa_sources_channel on qa_sources (channel_id);

-- ai_wait: vừa gửi, AI đang đọc · auto: AI đã trả lời · pending: chờ giảng viên
-- answered: giảng viên đã trả lời · closed: đã xong (sinh viên bấm "Đã rõ" hoặc giảng viên đóng)
create table if not exists qa_questions (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references qa_channels on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  question text not null check (length(question) between 5 and 2500),
  contact text check (length(contact) <= 120),
  status text not null default 'ai_wait' check (status in ('ai_wait', 'auto', 'pending', 'answered', 'closed')),
  ai_answer text,
  ai_note text,
  ai_faq_ids uuid[] not null default '{}',
  answer text,
  answered_by uuid references profiles(id) on delete set null,
  answered_at timestamptz,
  claimed_by uuid references profiles(id) on delete set null,
  claimed_at timestamptz,
  helpful boolean,
  followups int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists qa_questions_channel on qa_questions (channel_id, created_at desc);

-- Giảng viên tắt chuông của một trang
create table if not exists qa_mutes (
  channel_id uuid not null references qa_channels on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  primary key (channel_id, user_id)
);

-- Chuông: thêm loại 'qa'
alter table notifications drop constraint if exists notifications_kind_check;
alter table notifications add constraint notifications_kind_check
  check (kind in ('task', 'task_due', 'event', 'outlook', 'teaching', 'deadline', 'qa'));

-- ===== 2. QUYỀN =====
-- Trả lời: chủ trang hoặc thành viên bộ môn của trang. Quản lý (đổi tên, link, bật/tắt): chủ trang hoặc trưởng bộ môn.
create or replace function qa_can_answer(p_channel uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_teacher() and exists (select 1 from qa_channels c where c.id = p_channel
    and (c.owner_id = auth.uid() or (c.department_id is not null and is_dept_member(c.department_id))))
$$;

create or replace function qa_can_manage(p_channel uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_teacher() and exists (select 1 from qa_channels c where c.id = p_channel
    and (c.owner_id = auth.uid() or (c.department_id is not null and can_manage_dept(c.department_id))))
$$;

alter table qa_channels enable row level security;
alter table qa_faqs enable row level security;
alter table qa_sources enable row level security;
alter table qa_questions enable row level security;
alter table qa_mutes enable row level security;

drop policy if exists qa_channels_read on qa_channels;
create policy qa_channels_read on qa_channels for select using (qa_can_answer(id));
drop policy if exists qa_channels_delete on qa_channels;
create policy qa_channels_delete on qa_channels for delete using (qa_can_manage(id));

drop policy if exists qa_faqs_all on qa_faqs;
create policy qa_faqs_all on qa_faqs for all using (qa_can_answer(channel_id)) with check (qa_can_answer(channel_id));
drop policy if exists qa_sources_all on qa_sources;
create policy qa_sources_all on qa_sources for all using (qa_can_answer(channel_id)) with check (qa_can_answer(channel_id));
-- qa_questions, qa_mutes: chỉ qua hàm (không cấp quyền bảng)

-- Giữ trang, người tạo; ghi giờ sửa. Lượt dùng (hits) chỉ hàm qa_store_ai tăng.
create or replace function qa_touch() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if tg_table_name = 'qa_faqs' then new.hits := 0; end if;
  else
    new.channel_id := old.channel_id;
    new.created_by := old.created_by;
    if auth.uid() is null then return new; end if; -- qa_store_ai (sinh viên) chỉ tăng lượt dùng
    if tg_table_name = 'qa_faqs' then new.hits := old.hits; new.source := old.source; end if;
  end if;
  new.updated_at := now();
  if tg_table_name = 'qa_faqs' then new.updated_by := auth.uid(); end if;
  return new;
end $$;
drop trigger if exists qa_faqs_touch on qa_faqs;
create trigger qa_faqs_touch before insert or update on qa_faqs for each row execute function qa_touch();
drop trigger if exists qa_sources_touch on qa_sources;
create trigger qa_sources_touch before insert or update on qa_sources for each row execute function qa_touch();

-- ===== 3. THÔNG BÁO (nội bộ) =====
-- Báo chủ trang + thành viên bộ môn (trừ người tắt chuông). Mỗi lần câu hỏi vào hàng chờ một mã chống trùng riêng.
create or replace function qa_notify(p_q uuid) returns void
language sql security definer set search_path = public as $$
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select distinct u.uid, 'qa', 'Sinh viên hỏi: ' || left(regexp_replace(q.question, '\s+', ' ', 'g'), 140),
         c.name || coalesce(' · ' || nullif(trim(q.contact), ''), '') || coalesce(' · AI: ' || q.ai_note, ''),
         '/hoi-dap?q=' || q.id, 'qa:' || q.id || ':' || q.followups
  from qa_questions q
  join qa_channels c on c.id = q.channel_id
  join lateral (select c.owner_id uid
                union select m.user_id from department_members m where m.department_id = c.department_id) u on true
  join profiles p on p.id = u.uid and p.role in ('admin', 'lecturer')
  where q.id = p_q
    and not exists (select 1 from qa_mutes x where x.channel_id = c.id and x.user_id = u.uid)
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing
$$;

-- Câu hỏi kẹt ở "AI đang đọc" quá 3 phút (máy chủ hết giờ / lỗi mạng) → chuyển chờ giảng viên.
create or replace function qa_release_stuck(p_channel uuid default null) returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in update qa_questions q set status = 'pending', ai_note = coalesce(q.ai_note, 'không kịp trả lời tự động'), updated_at = now()
           where q.status = 'ai_wait' and q.created_at < now() - interval '3 minutes'
             and (p_channel is null or q.channel_id = p_channel)
           returning q.id loop
    perform qa_notify(r.id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ===== 4. SINH VIÊN (không đăng nhập) =====
create or replace function qa_channel_public(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', c.name, 'intro', c.intro, 'ai_enabled', c.ai_enabled,
    'faqs', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'question', f.question, 'answer', f.answer, 'topic', f.topic)
                                       order by f.hits desc, f.created_at)
                      from qa_faqs f where f.channel_id = c.id and f.published), '[]'::jsonb))
  from qa_channels c where c.code = lower(trim(p_code)) and c.is_open
$$;

create or replace function qa_ask(p_code text, p_question text, p_contact text default null)
returns table (id uuid, token text, status text)
language plpgsql security definer set search_path = public as $$
declare v_c qa_channels; v_q text := trim(coalesce(p_question, '')); v_row qa_questions;
begin
  select * into v_c from qa_channels c where c.code = lower(trim(p_code)) and c.is_open;
  if v_c.id is null then raise exception 'Không tìm thấy trang hỏi đáp hoặc trang đã đóng'; end if;
  if length(v_q) < 5 then raise exception 'Câu hỏi quá ngắn'; end if;
  if length(v_q) > 1000 then raise exception 'Câu hỏi quá dài (tối đa 1000 ký tự)'; end if;
  if (select count(*) from qa_questions x where x.channel_id = v_c.id and x.created_at > now() - interval '10 minutes') >= 40 then
    raise exception 'Đang có nhiều câu hỏi, bạn thử lại sau ít phút';
  end if;
  perform qa_release_stuck(v_c.id);
  insert into qa_questions (channel_id, question, contact, status)
  values (v_c.id, v_q, nullif(left(trim(coalesce(p_contact, '')), 120), ''),
          case when v_c.ai_enabled then 'ai_wait' else 'pending' end)
  returning * into v_row;
  if v_row.status = 'pending' then perform qa_notify(v_row.id); end if;
  return query select v_row.id, v_row.token, v_row.status;
end $$;

-- Máy chủ app lấy tài liệu cho AI bằng mã của câu hỏi (chỉ khi câu hỏi đang chờ AI, trong 5 phút).
create or replace function qa_kb(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'channel', c.name, 'question', q.question,
    'faqs', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'question', f.question, 'answer', f.answer, 'topic', f.topic)
                                       order by f.hits desc, f.created_at)
                      from qa_faqs f where f.channel_id = c.id and f.published), '[]'::jsonb),
    'sources', coalesce((select jsonb_agg(jsonb_build_object('title', s.title, 'content', s.content) order by s.created_at)
                         from qa_sources s where s.channel_id = c.id and s.published), '[]'::jsonb))
  from qa_questions q join qa_channels c on c.id = q.channel_id
  where q.token = p_token and q.status = 'ai_wait' and q.created_at > now() - interval '5 minutes'
$$;

create or replace function qa_store_ai(p_token text, p_answerable boolean, p_answer text default null,
                                       p_faq_ids uuid[] default '{}', p_note text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare v_q qa_questions; v_ids uuid[];
begin
  select * into v_q from qa_questions q where q.token = p_token;
  if v_q.id is null then raise exception 'Không tìm thấy câu hỏi'; end if;
  if v_q.status <> 'ai_wait' then return v_q.status; end if;
  if coalesce(p_answerable, false) and length(trim(coalesce(p_answer, ''))) > 0 then
    select coalesce(array_agg(f.id), '{}') into v_ids from qa_faqs f
    where f.channel_id = v_q.channel_id and f.id = any (coalesce(p_faq_ids, '{}'));
    update qa_faqs set hits = hits + 1 where id = any (v_ids);
    update qa_questions set status = 'auto', ai_answer = left(trim(p_answer), 4000), ai_faq_ids = v_ids,
                            ai_note = null, updated_at = now() where id = v_q.id;
    return 'auto';
  end if;
  update qa_questions set status = 'pending', ai_note = left(nullif(trim(coalesce(p_note, '')), ''), 200), updated_at = now()
  where id = v_q.id;
  perform qa_notify(v_q.id);
  return 'pending';
end $$;

-- Sinh viên xem lại các câu hỏi của mình (mã lưu trên máy)
create or replace function qa_tickets(p_tokens text[])
returns table (token text, id uuid, channel_code text, question text, status text, ai_answer text, answer text,
               answered_by_name text, answered_at timestamptz, helpful boolean, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare v_tokens text[] := (select coalesce(array_agg(t), '{}') from (select unnest(p_tokens) t limit 50) x);
begin
  perform qa_release_stuck(q.channel_id) from qa_questions q
  where q.token = any (v_tokens) and q.status = 'ai_wait' and q.created_at < now() - interval '3 minutes';
  return query
  select q.token, q.id, c.code, q.question, q.status, q.ai_answer, q.answer, p.full_name, q.answered_at, q.helpful, q.created_at
  from qa_questions q join qa_channels c on c.id = q.channel_id
  left join profiles p on p.id = q.answered_by
  where q.token = any (v_tokens)
  order by q.created_at desc;
end $$;

-- "Đã rõ" → xong. "Chưa rõ" (+ hỏi thêm) → quay lại hàng chờ giảng viên.
create or replace function qa_feedback(p_token text, p_helpful boolean, p_more text default null) returns text
language plpgsql security definer set search_path = public as $$
declare v_q qa_questions; v_more text := trim(coalesce(p_more, ''));
begin
  select * into v_q from qa_questions q where q.token = p_token;
  if v_q.id is null then raise exception 'Không tìm thấy câu hỏi'; end if;
  if v_q.status not in ('auto', 'answered') then raise exception 'Câu hỏi này chưa có câu trả lời'; end if;
  if p_helpful then
    update qa_questions set helpful = true, status = 'closed', updated_at = now() where id = v_q.id;
    return 'closed';
  end if;
  if v_q.followups >= 3 then raise exception 'Bạn đã hỏi thêm nhiều lần; vui lòng gặp trực tiếp giảng viên cố vấn'; end if;
  if length(v_more) > 1000 then raise exception 'Nội dung hỏi thêm quá dài (tối đa 1000 ký tự)'; end if;
  update qa_questions set helpful = false, status = 'pending', followups = followups + 1, claimed_by = null, claimed_at = null,
         question = case when v_more = '' then question else question || E'\n\nHỏi thêm: ' || v_more end,
         ai_note = case when status = 'auto' then 'sinh viên chưa rõ câu trả lời tự động' else 'sinh viên hỏi thêm' end,
         updated_at = now()
  where id = v_q.id;
  perform qa_notify(v_q.id);
  return 'pending';
end $$;

-- ===== 5. GIẢNG VIÊN =====
create or replace function qa_create_channel(p_name text, p_dept uuid default null, p_intro text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not is_teacher() then raise exception 'Chỉ giảng viên tạo được trang hỏi đáp'; end if;
  if p_dept is not null and not is_dept_member(p_dept) then raise exception 'Bạn không thuộc bộ môn này'; end if;
  insert into qa_channels (name, department_id, intro, owner_id)
  values (trim(p_name), p_dept, nullif(trim(coalesce(p_intro, '')), ''), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create or replace function qa_update_channel(p_id uuid, p_name text, p_intro text, p_open boolean, p_ai boolean, p_dept uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare v_c qa_channels;
begin
  if not qa_can_manage(p_id) then raise exception 'Chỉ người tạo trang hoặc trưởng bộ môn được sửa'; end if;
  select * into v_c from qa_channels where id = p_id;
  if p_dept is distinct from v_c.department_id and p_dept is not null and not is_dept_member(p_dept) then
    raise exception 'Bạn không thuộc bộ môn này';
  end if;
  update qa_channels set name = trim(p_name), intro = nullif(trim(coalesce(p_intro, '')), ''),
         is_open = coalesce(p_open, is_open), ai_enabled = coalesce(p_ai, ai_enabled), department_id = p_dept
  where id = p_id;
end $$;

-- Đổi link (link cũ hết dùng được). Câu hỏi cũ sinh viên vẫn xem lại được bằng mã riêng.
create or replace function qa_regen_code(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  if not qa_can_manage(p_id) then raise exception 'Chỉ người tạo trang hoặc trưởng bộ môn được đổi link'; end if;
  update qa_channels set code = encode(extensions.gen_random_bytes(5), 'hex') where id = p_id returning code into v_code;
  return v_code;
end $$;

create or replace function qa_my_channels()
returns table (id uuid, code text, name text, intro text, department_id uuid, department_name text, is_open boolean,
               ai_enabled boolean, can_manage boolean, notify boolean, pending int, total int, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not is_teacher() then return; end if;
  perform qa_release_stuck(c.id) from qa_channels c where qa_can_answer(c.id);
  return query
  select c.id, c.code, c.name, c.intro, c.department_id, d.name, c.is_open, c.ai_enabled, qa_can_manage(c.id),
         not exists (select 1 from qa_mutes x where x.channel_id = c.id and x.user_id = auth.uid()),
         (select count(*)::int from qa_questions q where q.channel_id = c.id and q.status = 'pending'),
         (select count(*)::int from qa_questions q where q.channel_id = c.id),
         c.created_at
  from qa_channels c left join departments d on d.id = c.department_id
  where qa_can_answer(c.id)
  order by c.created_at;
end $$;

-- p_scope: 'pending' (chờ giảng viên) · 'done' (AI / giảng viên đã trả lời, đã đóng)
create or replace function qa_list(p_channel uuid, p_scope text default 'pending')
returns table (id uuid, question text, contact text, status text, ai_answer text, ai_note text, answer text,
               answered_by_name text, answered_at timestamptz, claimed_by uuid, claimed_by_name text, claimed_at timestamptz,
               helpful boolean, followups int, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not qa_can_answer(p_channel) then raise exception 'Bạn không phải giảng viên của trang hỏi đáp này'; end if;
  return query
  select q.id, q.question, q.contact, q.status, q.ai_answer, q.ai_note, q.answer, a.full_name, q.answered_at,
         case when q.claimed_at > now() - interval '30 minutes' then q.claimed_by end,
         case when q.claimed_at > now() - interval '30 minutes' then k.full_name end,
         q.claimed_at, q.helpful, q.followups, q.created_at
  from qa_questions q
  left join profiles a on a.id = q.answered_by
  left join profiles k on k.id = q.claimed_by
  where q.channel_id = p_channel
    and case when p_scope = 'pending' then q.status = 'pending' else q.status in ('auto', 'answered', 'closed') end
  order by case when p_scope = 'pending' then q.created_at end asc, q.created_at desc
  limit 300;
end $$;

-- Nhận trả lời (giữ chỗ 30 phút để giảng viên khác không trả lời trùng)
create or replace function qa_claim(p_q uuid, p_take boolean default true) returns void
language plpgsql security definer set search_path = public as $$
declare v_q qa_questions; v_name text;
begin
  select * into v_q from qa_questions where id = p_q;
  if v_q.id is null or not qa_can_answer(v_q.channel_id) then raise exception 'Không tìm thấy câu hỏi'; end if;
  if not p_take then
    update qa_questions set claimed_by = null, claimed_at = null where id = p_q and claimed_by = auth.uid();
    return;
  end if;
  if v_q.claimed_by is not null and v_q.claimed_by <> auth.uid() and v_q.claimed_at > now() - interval '30 minutes' then
    select full_name into v_name from profiles where id = v_q.claimed_by;
    raise exception '% đang trả lời câu này', coalesce(v_name, 'Giảng viên khác');
  end if;
  update qa_questions set claimed_by = auth.uid(), claimed_at = now() where id = p_q;
end $$;

-- Trả lời; tuỳ chọn lưu thành câu hỏi thường gặp (để lần sau AI trả lời được). Trả về id câu hỏi thường gặp (nếu lưu).
create or replace function qa_answer(p_q uuid, p_answer text, p_save_faq boolean default false,
                                     p_faq_question text default null, p_topic text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_q qa_questions; v_faq uuid;
begin
  select * into v_q from qa_questions where id = p_q;
  if v_q.id is null or not qa_can_answer(v_q.channel_id) then raise exception 'Không tìm thấy câu hỏi'; end if;
  if length(trim(coalesce(p_answer, ''))) = 0 then raise exception 'Chưa nhập câu trả lời'; end if;
  if length(trim(p_answer)) > 4000 then raise exception 'Câu trả lời quá dài (tối đa 4000 ký tự)'; end if;
  update qa_questions set status = 'answered', answer = trim(p_answer), answered_by = auth.uid(), answered_at = now(),
         claimed_by = null, claimed_at = null, helpful = null, updated_at = now()
  where id = p_q;
  if p_save_faq then
    insert into qa_faqs (channel_id, question, answer, topic, source, from_question)
    values (v_q.channel_id, left(coalesce(nullif(trim(coalesce(p_faq_question, '')), ''), v_q.question), 500), trim(p_answer),
            nullif(left(trim(coalesce(p_topic, '')), 80), ''), 'answer', v_q.id)
    returning id into v_faq;
  end if;
  update notifications set read_at = now()
  where kind = 'qa' and read_at is null and ref_id like 'qa:' || p_q || ':%';
  return v_faq;
end $$;

-- Đóng (câu hỏi rác / đã giải quyết ngoài app) hoặc mở lại vào hàng chờ
create or replace function qa_set_status(p_q uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare v_q qa_questions;
begin
  select * into v_q from qa_questions where id = p_q;
  if v_q.id is null or not qa_can_answer(v_q.channel_id) then raise exception 'Không tìm thấy câu hỏi'; end if;
  if p_status not in ('pending', 'closed') then raise exception 'Trạng thái không hợp lệ'; end if;
  update qa_questions set status = p_status, claimed_by = null, claimed_at = null, updated_at = now() where id = p_q;
  if p_status = 'closed' then
    update notifications set read_at = now() where kind = 'qa' and read_at is null and ref_id like 'qa:' || p_q || ':%';
  end if;
end $$;

create or replace function qa_set_notify(p_channel uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not qa_can_answer(p_channel) then raise exception 'Bạn không phải giảng viên của trang hỏi đáp này'; end if;
  if p_on then
    delete from qa_mutes where channel_id = p_channel and user_id = auth.uid();
  else
    insert into qa_mutes (channel_id, user_id) values (p_channel, auth.uid()) on conflict do nothing;
  end if;
end $$;

-- ===== 6. CẤP QUYỀN =====
grant select, delete on qa_channels to authenticated;
grant select, insert, update, delete on qa_faqs, qa_sources to authenticated;

revoke execute on function qa_notify(uuid), qa_release_stuck(uuid) from public;
revoke execute on function qa_can_answer(uuid), qa_can_manage(uuid), qa_channel_public(text), qa_ask(text, text, text),
  qa_kb(text), qa_store_ai(text, boolean, text, uuid[], text), qa_tickets(text[]), qa_feedback(text, boolean, text),
  qa_create_channel(text, uuid, text), qa_update_channel(uuid, text, text, boolean, boolean, uuid), qa_regen_code(uuid),
  qa_my_channels(), qa_list(uuid, text), qa_claim(uuid, boolean), qa_answer(uuid, text, boolean, text, text),
  qa_set_status(uuid, text), qa_set_notify(uuid, boolean) from public;
grant execute on function qa_channel_public(text), qa_ask(text, text, text), qa_kb(text),
  qa_store_ai(text, boolean, text, uuid[], text), qa_tickets(text[]), qa_feedback(text, boolean, text) to anon, authenticated;
grant execute on function qa_can_answer(uuid), qa_can_manage(uuid), qa_create_channel(text, uuid, text),
  qa_update_channel(uuid, text, text, boolean, boolean, uuid), qa_regen_code(uuid), qa_my_channels(), qa_list(uuid, text),
  qa_claim(uuid, boolean), qa_answer(uuid, text, boolean, text, text), qa_set_status(uuid, text),
  qa_set_notify(uuid, boolean) to authenticated;
