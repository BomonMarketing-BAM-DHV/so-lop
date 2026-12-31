"use client";
// Trang Hỏi đáp của giảng viên (0021): hàng chờ câu hỏi sinh viên, câu đã trả lời (xem AI trả lời gì),
// câu hỏi thường gặp, tài liệu nguồn cho AI, link chia sẻ + cài đặt. Một giảng viên có thể có nhiều trang
// (mỗi lớp cố vấn / khoá một trang), trang gắn Bộ môn thì cả bộ môn cùng trả lời.
import { MessageCircle, Plus } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { sb, viError } from "@/lib/supabase/client";
import { Badge, Button, Card, cx, ErrorText, Field, Input, LoadError, ScrollTabs, Select, Spinner } from "../ui";
import { QaKnowledge } from "./knowledge";
import { QaQueue } from "./queue";
import { QaSettings } from "./settings";
import { Xh } from "../xh";
import { xhWord } from "@/lib/xung-ho";

export type QaChannel = {
  id: string; code: string; name: string; intro: string | null; department_id: string | null; department_name: string | null;
  is_open: boolean; ai_enabled: boolean; can_manage: boolean; notify: boolean; pending: number; total: number; created_at: string;
};
type Dept = { id: string; name: string };

type Tab = "cho" | "da-tra-loi" | "faq" | "tai-lieu" | "chia-se";
const TABS: { k: Tab; label: string }[] = [
  { k: "cho", label: "Chờ trả lời" },
  { k: "da-tra-loi", label: "Đã trả lời" },
  { k: "faq", label: "Câu hỏi thường gặp" },
  { k: "tai-lieu", label: "Tài liệu nguồn" },
  { k: "chia-se", label: "Chia sẻ & cài đặt" },
];
const LAST = "solop.qa.channel";

export function QaHub() {
  const router = useRouter();
  const params = useSearchParams();
  const focusQ = params.get("q");
  const [list, setList] = useState<QaChannel[] | null>(null);
  const [depts, setDepts] = useState<Dept[]>([]);
  const [sel, setSel] = useState("");
  const [tab, setTab] = useState<Tab>("cho");
  const [err, setErr] = useState("");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async (prefer?: string) => {
    const { data, error } = await sb().rpc("qa_my_channels");
    if (error) return setErr(viError(error));
    const l = (data ?? []) as QaChannel[];
    setList(l);
    setSel((cur) => {
      const want = prefer || cur || localStorage.getItem(LAST) || "";
      return l.find((c) => c.id === want)?.id ?? l[0]?.id ?? "";
    });
  }, []);

  useEffect(() => {
    Promise.resolve().then(async () => {
      await load();
      const { data } = await sb().rpc("my_departments");
      setDepts(((data ?? []) as Dept[]).map((d) => ({ id: d.id, name: d.name })));
    });
  }, [load]);

  // Bấm thông báo "Sinh viên hỏi: …" → mở đúng trang, tab Chờ trả lời
  useEffect(() => {
    if (!focusQ || !list?.length) return;
    let alive = true;
    Promise.resolve().then(async () => {
      for (const c of list) {
        const { data } = await sb().rpc("qa_list", { p_channel: c.id, p_scope: "pending" });
        if (!alive) return;
        if (((data ?? []) as { id: string }[]).some((x) => x.id === focusQ)) {
          setSel(c.id);
          setTab("cho");
          return;
        }
      }
      setTab("da-tra-loi");
    });
    return () => {
      alive = false;
    };
  }, [focusQ, list]);

  useEffect(() => {
    if (sel) localStorage.setItem(LAST, sel);
  }, [sel]);

  const ch = list?.find((c) => c.id === sel);
  if (!list) return err ? <LoadError>{err}</LoadError> : <Spinner />;

  if (!list.length || creating)
    return (
      <CreateChannel
        depts={depts}
        first={!list.length}
        onCancel={() => setCreating(false)}
        onCreated={async (id) => {
          setCreating(false);
          await load(id);
          setTab("chia-se");
        }}
      />
    );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {list.length > 1 ? (
          <label className="min-w-0 flex-1 sm:flex-none">
            <span className="sr-only">Chọn trang hỏi đáp</span>
            <Select value={sel} onChange={(e) => setSel(e.target.value)} className="w-full sm:w-72">
              {list.map((c) => (
                <option key={c.id} value={c.id}>{c.name}{c.pending ? ` (${c.pending} chờ)` : ""}</option>
              ))}
            </Select>
          </label>
        ) : (
          <p className="flex items-center gap-2 font-medium"><MessageCircle size={18} className="text-cyan-300" aria-hidden /> {ch?.name}</p>
        )}
        {ch?.department_name && <Badge tone="violet">{ch.department_name}</Badge>}
        {ch && !ch.is_open && <Badge tone="rose">Đang đóng</Badge>}
        {ch && !ch.ai_enabled && <Badge tone="amber">Tắt trả lời tự động</Badge>}
        <Button variant="ghost" className="ml-auto" onClick={() => setCreating(true)}><Plus size={16} aria-hidden /> Trang mới</Button>
      </div>

      <ScrollTabs label="Mục hỏi đáp" active={tab} wrap tablist>
        {TABS.map((t) => (
          <button
            key={t.k}
            role="tab"
            aria-selected={tab === t.k}
            onClick={() => setTab(t.k)}
            className={cx("flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-sm",
              tab === t.k ? "bg-violet-500/30 text-violet-50" : "text-slate-300 hover:text-white")}
          >
            {t.label}
            {t.k === "cho" && !!ch?.pending && <Badge tone="amber">{ch.pending}</Badge>}
          </button>
        ))}
      </ScrollTabs>

      <ErrorText>{err}</ErrorText>
      {ch && tab === "cho" && <QaQueue key={ch.id + "p"} channel={ch} scope="pending" focus={focusQ} onChanged={() => { load(); if (focusQ) router.replace("/hoi-dap", { scroll: false }); }} />}
      {ch && tab === "da-tra-loi" && <QaQueue key={ch.id + "d"} channel={ch} scope="done" focus={focusQ} onChanged={() => load()} />}
      {ch && tab === "faq" && <QaKnowledge key={ch.id + "f"} channel={ch} kind="faq" />}
      {ch && tab === "tai-lieu" && <QaKnowledge key={ch.id + "s"} channel={ch} kind="source" />}
      {ch && tab === "chia-se" && <QaSettings key={ch.id + "c"} channel={ch} depts={depts} onChanged={(id) => load(id)} />}
    </div>
  );
}

function CreateChannel({ depts, first, onCreated, onCancel }: { depts: Dept[]; first: boolean; onCreated: (id: string) => void; onCancel: () => void }) {
  const [name, setName] = useState("Hỏi đáp cố vấn học tập");
  const [dept, setDept] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (depts.length === 1) Promise.resolve().then(() => setDept(depts[0].id));
  }, [depts]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const { data, error } = await sb().rpc("qa_create_channel", { p_name: name, p_dept: dept || null });
    setBusy(false);
    if (error) return setErr(viError(error));
    onCreated(String(data));
  }

  return (
    <Card className="max-w-xl space-y-3 p-5">
      {first && (
        <div className="space-y-2 text-sm text-slate-300">
          <p className="text-base font-medium text-slate-50">Một chỗ để sinh viên tự hỏi, máy trả lời trước</p>
          <p>Sinh viên mở link (không cần tài khoản), xem câu hỏi thường gặp và gửi câu hỏi. Máy trả lời tự động dựa trên câu hỏi thường gặp và tài liệu <Xh /> đăng. Câu nào không đủ căn cứ, hoặc hỏi việc riêng như điểm, xin phép, thì vào hàng chờ và báo chuông cho giảng viên của trang.</p>
          <p>Gắn trang với Bộ môn thì các giảng viên trong bộ môn cùng thấy hàng chờ; ai rảnh bấm “Nhận trả lời”.</p>
        </div>
      )}
      <form onSubmit={create} className="space-y-3">
        <Field label="Tên trang (sinh viên thấy)">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required />
        </Field>
        <Field label="Giảng viên cùng trả lời" hint={depts.length ? "Chọn bộ môn để các thành viên bộ môn cùng nhận câu hỏi." : `Chưa thuộc bộ môn nào: chỉ mình ${xhWord()} trả lời.`}>
          <Select value={dept} onChange={(e) => setDept(e.target.value)}>
            <option value="">Chỉ mình tôi</option>
            {depts.map((d) => <option key={d.id} value={d.id}>Cả {d.name}</option>)}
          </Select>
        </Field>
        <ErrorText>{err}</ErrorText>
        <div className="flex gap-2">
          <Button type="submit" disabled={busy || !name.trim()}><Plus size={16} aria-hidden /> Tạo trang hỏi đáp</Button>
          {!first && <Button type="button" variant="ghost" onClick={onCancel}>Huỷ</Button>}
        </div>
      </form>
    </Card>
  );
}
