-- 0055: Tương tác trực tiếp trên lớp kiểu Mentimeter (29/12/2026, thầy Kiên: "mình có thêm tính năng như mentimeter cho app
-- sổ lớp được không?"). Giảng viên tạo phiên (live_decks) gồm các câu (live_slides): bình chọn (poll), đám mây từ (cloud),
-- câu đố có đáp án đúng + bảng xếp hạng (quiz), câu hỏi mở (open), hỏi đáp (qa: sinh viên gửi câu hỏi, bấm thích câu của bạn).
-- Màn chiếu có mã 6 số + QR; sinh viên vào /vao (không cần đăng nhập), ghi tên hiển thị, trả lời trên điện thoại.
--
-- Quyền: giảng viên chủ phiên đọc / ghi mọi bảng của phiên mình (RLS). Sinh viên không đọc bảng trực tiếp, chỉ qua các hàm
-- live_join / live_view / live_answer / live_ask / live_vote, nhận ra nhau bằng mã riêng (token) lưu trên điện thoại.
-- Chỉ trả lời được câu đang chiếu, khi phiên đang chạy và đang mở nhận trả lời. Mỗi bạn 1 câu trả lời / câu (không sửa),
-- hỏi đáp tối đa 3 câu hỏi / bạn / câu. Câu đố: hết giờ thì không nhận; đúng được 500–1000 điểm (trả lời càng nhanh càng nhiều).
-- Kết quả lưu lại để xem sau; giảng viên xoá phiên thì xoá hết. Không đổi điểm của lớp.
-- live_answers, live_questions vào publication Realtime (màn chiếu cập nhật ngay); số người vào màn chiếu tự đếm lại vài giây / lần.
-- app_schema_version() = 55. Chạy lại vẫn an toàn.

-- 1. Phiên tương tác
create table if not exists live_decks (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  class_id uuid references classes(id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  code text not null unique check (code ~ '^[0-9]{6}$'),
  status text not null default 'draft' check (status in ('draft', 'live', 'ended')),
  current_slide uuid,
  accepting boolean not null default true,
  show_results boolean not null default true,
  nonce int not null default 0,
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists live_decks_teacher_idx on live_decks (teacher_id, created_at desc);
create index if not exists live_decks_class_idx on live_decks (class_id);

-- 2. Các câu trong phiên
create table if not exists live_slides (
  id uuid primary key default gen_random_uuid(),
  deck_id uuid not null references live_decks(id) on delete cascade,
  position int not null default 0,
  kind text not null check (kind in ('poll', 'cloud', 'quiz', 'open', 'qa')),
  prompt text not null check (char_length(btrim(prompt)) between 1 and 300),
  options jsonb not null default '[]' check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) <= 8),
  correct jsonb not null default '[]' check (jsonb_typeof(correct) = 'array'),
  multi boolean not null default false,
  time_limit int not null default 20 check (time_limit between 5 and 300),
  opened_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists live_slides_deck_idx on live_slides (deck_id, position);

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'live_decks_current_slide_fkey') then
    alter table live_decks add constraint live_decks_current_slide_fkey foreign key (current_slide) references live_slides(id) on delete set null;
  end if;
end $$;
create index if not exists live_decks_current_slide_fk_idx on live_decks (current_slide);

-- 3. Người tham gia (sinh viên, không cần tài khoản)
create table if not exists live_players (
  id uuid primary key default gen_random_uuid(),
  deck_id uuid not null references live_decks(id) on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  created_at timestamptz not null default now()
);
create unique index if not exists live_players_name_uq on live_players (deck_id, lower(btrim(name)));

-- 4. Câu trả lời: poll / quiz = id lựa chọn; cloud = tối đa 3 từ; open = 1 đoạn
create table if not exists live_answers (
  id uuid primary key default gen_random_uuid(),
  deck_id uuid not null references live_decks(id) on delete cascade,
  slide_id uuid not null references live_slides(id) on delete cascade,
  player_id uuid not null references live_players(id) on delete cascade,
  value text[] not null,
  correct boolean,
  points int not null default 0,
  created_at timestamptz not null default now(),
  unique (slide_id, player_id)
);
create index if not exists live_answers_deck_idx on live_answers (deck_id);
create index if not exists live_answers_player_fk_idx on live_answers (player_id);

-- 5. Hỏi đáp
create table if not exists live_questions (
  id uuid primary key default gen_random_uuid(),
  deck_id uuid not null references live_decks(id) on delete cascade,
  slide_id uuid not null references live_slides(id) on delete cascade,
  player_id uuid not null references live_players(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 300),
  votes int not null default 0,
  answered boolean not null default false,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists live_questions_deck_idx on live_questions (deck_id);
create index if not exists live_questions_slide_idx on live_questions (slide_id);
create index if not exists live_questions_player_fk_idx on live_questions (player_id);

create table if not exists live_votes (
  question_id uuid not null references live_questions(id) on delete cascade,
  player_id uuid not null references live_players(id) on delete cascade,
  primary key (question_id, player_id)
);
create index if not exists live_votes_player_fk_idx on live_votes (player_id);

-- 6. Quyền giảng viên
create or replace function owns_live_deck(p_deck uuid) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and exists (select 1 from live_decks d where d.id = p_deck and d.teacher_id = auth.uid())
$$;
revoke execute on function owns_live_deck(uuid) from public, anon;
grant execute on function owns_live_deck(uuid) to authenticated;

alter table live_decks enable row level security;
alter table live_slides enable row level security;
alter table live_players enable row level security;
alter table live_answers enable row level security;
alter table live_questions enable row level security;
alter table live_votes enable row level security;

drop policy if exists live_decks_owner on live_decks;
create policy live_decks_owner on live_decks for all
  using (teacher_id = (select auth.uid()) and is_teacher())
  with check (teacher_id = (select auth.uid()) and is_teacher() and (class_id is null or owns_class(class_id)));
drop policy if exists live_slides_owner on live_slides;
create policy live_slides_owner on live_slides for all using (owns_live_deck(deck_id)) with check (owns_live_deck(deck_id));
drop policy if exists live_players_owner on live_players;
create policy live_players_owner on live_players for select using (owns_live_deck(deck_id));
drop policy if exists live_players_owner_del on live_players;
create policy live_players_owner_del on live_players for delete using (owns_live_deck(deck_id));
drop policy if exists live_answers_owner on live_answers;
create policy live_answers_owner on live_answers for select using (owns_live_deck(deck_id));
drop policy if exists live_answers_owner_del on live_answers;
create policy live_answers_owner_del on live_answers for delete using (owns_live_deck(deck_id));
drop policy if exists live_questions_owner on live_questions;
create policy live_questions_owner on live_questions for select using (owns_live_deck(deck_id));
drop policy if exists live_questions_owner_upd on live_questions;
create policy live_questions_owner_upd on live_questions for update using (owns_live_deck(deck_id)) with check (owns_live_deck(deck_id));
drop policy if exists live_questions_owner_del on live_questions;
create policy live_questions_owner_del on live_questions for delete using (owns_live_deck(deck_id));

-- project cũ có thể tự cấp mọi quyền bảng mới cho anon / authenticated: thu hết rồi cấp đúng phần cần
revoke all on live_decks, live_slides, live_players, live_answers, live_questions, live_votes from anon, authenticated;
grant select, insert, update, delete on live_decks, live_slides to authenticated;
grant select (id, deck_id, name, created_at), delete on live_players to authenticated; -- không cho đọc mã riêng (token)
grant select, delete on live_answers to authenticated;
grant select, update (answered, hidden), delete on live_questions to authenticated;

-- 7. Mã 6 số, trạng thái phiên, mở câu
create or replace function live_decks_before() returns trigger
language plpgsql set search_path = public, extensions, pg_temp as $$
declare v text; i int := 0;
begin
  if tg_op = 'INSERT' then
    if new.code is null or new.code = '' then
      loop
        v := lpad((floor(random() * 1000000))::int::text, 6, '0');
        exit when v <> '000000' and not exists (select 1 from live_decks where code = v);
        i := i + 1;
        if i > 50 then raise exception 'Không tạo được mã phiên, thầy/cô thử lại'; end if;
      end loop;
      new.code := v;
    end if;
  else
    new.code := old.code;
    new.teacher_id := old.teacher_id;
    if new.current_slide is distinct from old.current_slide or new.status is distinct from old.status
       or new.accepting is distinct from old.accepting or new.show_results is distinct from old.show_results then
      new.nonce := old.nonce + 1;
    end if;
    new.updated_at := now();
  end if;
  if new.current_slide is not null and not exists (select 1 from live_slides s where s.id = new.current_slide and s.deck_id = new.id) then
    raise exception 'Câu này không thuộc phiên';
  end if;
  if new.status = 'live' and new.started_at is null then new.started_at := now(); end if;
  if new.status = 'ended' and (tg_op = 'INSERT' or old.status <> 'ended') then new.ended_at := now(); end if;
  if new.status <> 'ended' then new.ended_at := null; end if;
  return new;
end $$;
drop trigger if exists live_decks_before on live_decks;
create trigger live_decks_before before insert or update on live_decks for each row execute function live_decks_before();

-- Chuyển sang câu nào thì câu đó bắt đầu tính giờ (lần đầu được chiếu)
create or replace function live_decks_after() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if new.current_slide is not null and new.status = 'live'
     and (tg_op = 'INSERT' or new.current_slide is distinct from old.current_slide or old.status <> 'live') then
    update live_slides set opened_at = now() where id = new.current_slide and opened_at is null;
  end if;
  return null;
end $$;
revoke execute on function live_decks_after() from public, anon, authenticated;
drop trigger if exists live_decks_after on live_decks;
create trigger live_decks_after after insert or update on live_decks for each row execute function live_decks_after();

-- Kiểm nội dung câu: lựa chọn {id, label}, câu đố có ít nhất 1 đáp án đúng nằm trong lựa chọn
create or replace function live_slides_check() returns trigger
language plpgsql set search_path = public, extensions, pg_temp as $$
declare n int; ids text[];
begin
  new.prompt := btrim(new.prompt);
  if new.kind in ('poll', 'quiz') then
    select count(*), array_agg(o->>'id') into n, ids from jsonb_array_elements(new.options) o
      where coalesce(btrim(o->>'id'), '') <> '' and coalesce(btrim(o->>'label'), '') <> '' and char_length(o->>'label') <= 120;
    if n < 2 or n <> jsonb_array_length(new.options) then raise exception 'Câu này cần 2–8 lựa chọn, mỗi lựa chọn có chữ (≤ 120 ký tự)'; end if;
    if (select count(distinct x) from unnest(ids) x) <> n then raise exception 'Lựa chọn bị trùng mã'; end if;
  else
    new.options := '[]';
  end if;
  if new.kind = 'quiz' then
    if jsonb_array_length(new.correct) < 1 or exists (select 1 from jsonb_array_elements_text(new.correct) c where c <> all (ids)) then
      raise exception 'Câu đố cần chọn ít nhất 1 đáp án đúng';
    end if;
    new.multi := false;
  else
    new.correct := '[]';
  end if;
  if new.kind <> 'poll' then new.multi := false; end if;
  return new;
end $$;
drop trigger if exists live_slides_check on live_slides;
create trigger live_slides_check before insert or update on live_slides for each row execute function live_slides_check();

-- Giảng viên làm lại một câu: xoá câu trả lời / câu hỏi của câu đó, tính giờ lại
create or replace function live_reset_slide(p_slide uuid) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_deck uuid;
begin
  select deck_id into v_deck from live_slides where id = p_slide;
  if v_deck is null or not owns_live_deck(v_deck) then raise exception 'Không có quyền với câu này'; end if;
  delete from live_answers where slide_id = p_slide;
  delete from live_questions where slide_id = p_slide;
  update live_slides set opened_at = case when exists (select 1 from live_decks d where d.id = v_deck and d.current_slide = p_slide and d.status = 'live') then now() end
    where id = p_slide;
  update live_decks set nonce = nonce + 1 where id = v_deck;
end $$;
revoke execute on function live_reset_slide(uuid) from public, anon;
grant execute on function live_reset_slide(uuid) to authenticated;

-- 8. Sinh viên: vào phiên, xem, trả lời
create or replace function live_player(p_code text, p_token text) returns live_players
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select p.* from live_players p join live_decks d on d.id = p.deck_id
  where d.code = btrim(coalesce(p_code, '')) and p.token = coalesce(p_token, '')
$$;
revoke execute on function live_player(text, text) from public, anon, authenticated;

create or replace function live_join(p_code text, p_name text, p_token text default null) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare d live_decks; p live_players; v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
begin
  select * into d from live_decks where code = btrim(coalesce(p_code, ''));
  if d.id is null then raise exception 'Không có phiên nào mang mã này. Bạn xem lại mã trên màn chiếu'; end if;
  select * into p from live_player(p_code, p_token);
  if p.id is not null then
    return jsonb_build_object('token', p.token, 'name', p.name, 'title', d.title);
  end if;
  if d.status = 'ended' then raise exception 'Phiên này đã kết thúc'; end if;
  if char_length(v_name) < 1 then raise exception 'Bạn ghi tên để vào phiên'; end if;
  if char_length(v_name) > 40 then raise exception 'Tên dài quá 40 ký tự'; end if;
  if (select count(*) from live_players where deck_id = d.id) >= 500 then raise exception 'Phiên đã đủ 500 người'; end if;
  if exists (select 1 from live_players where deck_id = d.id and lower(btrim(name)) = lower(v_name)) then
    raise exception 'Tên này đã có bạn dùng. Bạn thêm họ hoặc số cuối MSSV';
  end if;
  insert into live_players (deck_id, name) values (d.id, v_name) returning * into p;
  return jsonb_build_object('token', p.token, 'name', p.name, 'title', d.title);
end $$;
revoke execute on function live_join(text, text, text) from public;
grant execute on function live_join(text, text, text) to anon, authenticated;

create or replace function live_view(p_code text, p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare d live_decks; p live_players; s live_slides; a live_answers; v_total int; v_pos int; v_res jsonb; v_q jsonb;
        v_me jsonb; v_slide jsonb := null; v_points int; v_rank int; v_players int;
begin
  select * into p from live_player(p_code, p_token);
  if p.id is null then raise exception 'Bạn vào lại phiên bằng mã trên màn chiếu'; end if;
  select * into d from live_decks where id = p.deck_id;
  select count(*) into v_total from live_slides where deck_id = d.id;
  select coalesce(sum(points), 0) into v_points from live_answers where player_id = p.id;
  if d.status = 'live' and d.current_slide is not null then
    select * into s from live_slides where id = d.current_slide;
    select count(*) + 1 into v_pos from live_slides where deck_id = d.id and (position, created_at) < (s.position, s.created_at);
    select * into a from live_answers where slide_id = s.id and player_id = p.id;
    if d.show_results and s.kind in ('poll', 'quiz') and (s.kind = 'poll' or not d.accepting
        or s.opened_at + make_interval(secs => s.time_limit) < now()) then
      select coalesce(jsonb_object_agg(x, n), '{}') into v_res from (
        select x, count(*) n from live_answers la cross join unnest(la.value) x where la.slide_id = s.id group by x) t;
    end if;
    if s.kind = 'qa' then
      select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'body', q.body, 'votes', q.votes, 'answered', q.answered,
               'mine', q.player_id = p.id, 'voted', exists (select 1 from live_votes v where v.question_id = q.id and v.player_id = p.id))
             order by q.answered, q.votes desc, q.created_at), '[]') into v_q
      from (select * from live_questions where slide_id = s.id and not hidden order by answered, votes desc, created_at limit 100) q;
    end if;
    v_slide := jsonb_build_object('id', s.id, 'kind', s.kind, 'prompt', s.prompt, 'multi', s.multi, 'time_limit', s.time_limit,
      'opened_at', s.opened_at, 'pos', v_pos, 'total', v_total,
      'options', (select coalesce(jsonb_agg(jsonb_build_object('id', o->>'id', 'label', o->>'label')), '[]') from jsonb_array_elements(s.options) o),
      'results', v_res, 'questions', v_q,
      'voters', case when v_res is not null then (select count(*) from live_answers where slide_id = s.id) end,
      'reveal', case when s.kind = 'quiz' and v_res is not null then s.correct end);
    v_me := jsonb_build_object('value', a.value,
      'correct', case when s.kind = 'quiz' and v_res is not null then a.correct end,
      'points', case when s.kind = 'quiz' and v_res is not null then a.points end);
  end if;
  if d.status = 'ended' or (d.status = 'live' and s.kind = 'quiz' and v_res is not null) then
    select count(*) into v_players from live_players where deck_id = d.id;
    select count(*) + 1 into v_rank from (select player_id, sum(points) t from live_answers where deck_id = d.id group by player_id) x where x.t > v_points;
  end if;
  return jsonb_build_object('title', d.title, 'status', d.status, 'accepting', d.accepting, 'show_results', d.show_results,
    'nonce', d.nonce, 'now', now(), 'name', p.name, 'points', v_points, 'rank', v_rank, 'players', v_players,
    'slide', v_slide, 'me', v_me);
end $$;
revoke execute on function live_view(text, text) from public;
grant execute on function live_view(text, text) to anon, authenticated;

-- Phiên đang chạy + câu đang chiếu + đang nhận trả lời (nội bộ)
create or replace function live_open_slide(p live_players, p_slide uuid) returns live_slides
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare d live_decks; s live_slides;
begin
  if p.id is null then raise exception 'Bạn vào lại phiên bằng mã trên màn chiếu'; end if;
  select * into d from live_decks where id = p.deck_id;
  if d.status <> 'live' then raise exception 'Phiên chưa bắt đầu hoặc đã kết thúc'; end if;
  if d.current_slide is distinct from p_slide then raise exception 'Câu này đã qua, bạn xem câu đang chiếu'; end if;
  if not d.accepting then raise exception 'Giảng viên đã khoá trả lời câu này'; end if;
  select * into s from live_slides where id = p_slide;
  return s;
end $$;
revoke execute on function live_open_slide(live_players, uuid) from public, anon, authenticated;

create or replace function live_answer(p_code text, p_token text, p_slide uuid, p_value text[]) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare p live_players; s live_slides; v text[]; v_ok boolean; v_pts int := 0; v_ids text[]; v_ms numeric;
begin
  select * into p from live_player(p_code, p_token);
  s := live_open_slide(p, p_slide);
  select coalesce(array_agg(x), '{}') into v from (
    select distinct on (lower(t)) t x from unnest(coalesce(p_value, '{}')) with ordinality u(raw, ord)
    cross join lateral (select regexp_replace(btrim(raw), '\s+', ' ', 'g') t) c where t <> '' order by lower(t), ord) z;
  if cardinality(v) = 0 then raise exception 'Bạn chưa chọn / chưa ghi câu trả lời'; end if;
  if s.kind = 'qa' then raise exception 'Câu này là hỏi đáp: bạn gửi câu hỏi'; end if;
  if s.kind in ('poll', 'quiz') then
    select array_agg(o->>'id') into v_ids from jsonb_array_elements(s.options) o;
    if exists (select 1 from unnest(v) x where x <> all (v_ids)) then raise exception 'Lựa chọn không có trong câu'; end if;
    if cardinality(v) > 1 and not s.multi then raise exception 'Câu này chỉ chọn 1'; end if;
  elsif s.kind = 'cloud' then
    if cardinality(v) > 3 then raise exception 'Tối đa 3 từ'; end if;
    if exists (select 1 from unnest(v) x where char_length(x) > 30) then raise exception 'Mỗi từ / cụm từ tối đa 30 ký tự'; end if;
  elsif s.kind = 'open' then
    v := array[array_to_string(v, ' ')];
    if char_length(v[1]) > 500 then raise exception 'Câu trả lời dài quá 500 ký tự'; end if;
  end if;
  if s.kind = 'quiz' then
    v_ms := extract(epoch from (now() - coalesce(s.opened_at, now())));
    if v_ms > s.time_limit + 1 then raise exception 'Hết giờ trả lời câu này'; end if;
    v_ok := v[1] = any (array(select jsonb_array_elements_text(s.correct)));
    if v_ok then v_pts := 500 + round(500 * greatest(0, 1 - v_ms / s.time_limit))::int; end if;
  end if;
  insert into live_answers (deck_id, slide_id, player_id, value, correct, points)
  values (p.deck_id, s.id, p.id, v, v_ok, v_pts)
  on conflict (slide_id, player_id) do nothing;
  if not found then raise exception 'Bạn đã trả lời câu này rồi'; end if;
end $$;
revoke execute on function live_answer(text, text, uuid, text[]) from public;
grant execute on function live_answer(text, text, uuid, text[]) to anon, authenticated;

create or replace function live_ask(p_code text, p_token text, p_slide uuid, p_body text) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare p live_players; s live_slides; v text := regexp_replace(btrim(coalesce(p_body, '')), '\s+', ' ', 'g');
begin
  select * into p from live_player(p_code, p_token);
  s := live_open_slide(p, p_slide);
  if s.kind <> 'qa' then raise exception 'Câu này không nhận câu hỏi'; end if;
  if v = '' then raise exception 'Bạn ghi câu hỏi'; end if;
  if char_length(v) > 300 then raise exception 'Câu hỏi dài quá 300 ký tự'; end if;
  if (select count(*) from live_questions where slide_id = s.id and player_id = p.id) >= 3 then
    raise exception 'Mỗi bạn gửi tối đa 3 câu hỏi';
  end if;
  insert into live_questions (deck_id, slide_id, player_id, body) values (p.deck_id, s.id, p.id, v);
end $$;
revoke execute on function live_ask(text, text, uuid, text) from public;
grant execute on function live_ask(text, text, uuid, text) to anon, authenticated;

-- Thích / bỏ thích câu hỏi (không thích câu của chính mình)
create or replace function live_vote(p_code text, p_token text, p_question uuid) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare p live_players; q live_questions;
begin
  select * into p from live_player(p_code, p_token);
  select * into q from live_questions where id = p_question and deck_id = p.deck_id and not hidden;
  if q.id is null then raise exception 'Không thấy câu hỏi này'; end if;
  perform live_open_slide(p, q.slide_id);
  if q.player_id = p.id then raise exception 'Đây là câu hỏi của bạn'; end if;
  delete from live_votes where question_id = q.id and player_id = p.id;
  if not found then insert into live_votes (question_id, player_id) values (q.id, p.id); end if;
  update live_questions set votes = (select count(*) from live_votes where question_id = q.id) where id = q.id;
end $$;
revoke execute on function live_vote(text, text, uuid) from public;
grant execute on function live_vote(text, text, uuid) to anon, authenticated;

-- 9. Realtime cho màn chiếu
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['live_answers', 'live_questions'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = t) then
        execute format('alter publication supabase_realtime add table %I', t);
      end if;
    end loop;
  end if;
end $$;

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 55 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
