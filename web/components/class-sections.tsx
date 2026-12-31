"use client";
// Mục riêng trong lớp (0026, bảng class_sections): giảng viên tự đặt đầu mục nhiều cấp cho từng lớp
// (kế hoạch dạy, ghi chú, tài liệu, liên hệ…), mỗi mục có nội dung ghi chú. Chỉ giảng viên của lớp thấy.
import { ChevronRight, FolderTree, Plus, Save, Settings2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CAT_COLORS, type CatColor } from "@/lib/dept";
import { sb, viError } from "@/lib/supabase/client";
import { isMissingObject } from "@/lib/system-status";
import { buildTree, flatten, MAX_DEPTH, pathOf } from "@/lib/tree";
import { TreeEditor } from "./tree-editor";
import { Button, Card, cx, Dialog, ErrorText, Input, Spinner, Textarea } from "./ui";
import { Xh } from "./xh";

export type ClassSection = {
  id: string; class_id: string; parent_id: string | null; name: string; body: string;
  color: CatColor; sort_order: number; hidden: boolean; updated_at: string;
};

/** Gợi ý ban đầu cho lớp chưa có mục nào. */
export const SECTION_STARTER: { name: string; color: CatColor; children?: string[] }[] = [
  { name: "Kế hoạch giảng dạy", color: "violet", children: ["Đề cương, lịch trình", "Điều chỉnh trong kỳ"] },
  { name: "Ghi chú lớp", color: "cyan", children: ["Ban cán sự, liên hệ", "Lưu ý về sinh viên"] },
  { name: "Tài liệu, đường dẫn", color: "emerald" },
];

async function must<T>(p: PromiseLike<{ data: T; error: { message: string; code?: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw error;
  return data;
}

export function ClassSectionsTab({ classId }: { classId: string }) {
  const [rows, setRows] = useState<ClassSection[] | null>(null);
  const [missing, setMissing] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [edit, setEdit] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const tbl = () => sb().from("class_sections");

  const load = useCallback(async () => {
    const { data, error } = await sb().from("class_sections")
      .select("id, class_id, parent_id, name, body, color, sort_order, hidden, updated_at").eq("class_id", classId);
    if (error) {
      if (isMissingObject(error)) return setMissing(true);
      return setErr(viError(error));
    }
    setRows(data as ClassSection[]);
  }, [classId]);
  useEffect(() => { Promise.resolve().then(load); }, [load]);

  const run = useCallback(async (fn: () => Promise<unknown>) => {
    setErr("");
    setBusy(true);
    try {
      await fn();
      await load();
      return true;
    } catch (e) {
      const m = viError(e);
      setErr(/duplicate|unique/i.test(m) ? "Đã có mục trùng tên." : m);
      return false;
    } finally {
      setBusy(false);
    }
  }, [load]);

  const byId = useMemo(() => new Map((rows ?? []).map((r) => [r.id, r])), [rows]);
  const visible = useMemo(() => flatten(buildTree(rows ?? [])).filter((r) => showHidden || !pathOf(r.node.id, byId).some((n) => n.hidden)), [rows, byId, showHidden]);
  const current = sel ? byId.get(sel) ?? null : null;
  const kidsOf = (id: string | null) => (rows ?? []).filter((r) => r.parent_id === id);

  async function addSection(parent: ClassSection | null, name: string) {
    let id = "";
    const ok = await run(async () => {
      const r = await must(tbl().insert({ class_id: classId, parent_id: parent?.id ?? null, name, color: parent?.color ?? "violet", sort_order: kidsOf(parent?.id ?? null).length }).select("id").single());
      id = (r as { id: string }).id;
    });
    if (ok && id) setSel(id);
  }

  async function applyStarter() {
    await run(async () => {
      for (const [i, s] of SECTION_STARTER.entries()) {
        const p = await must(tbl().insert({ class_id: classId, name: s.name, color: s.color, sort_order: i }).select("id").single());
        for (const [j, c] of (s.children ?? []).entries())
          await must(tbl().insert({ class_id: classId, parent_id: (p as { id: string }).id, name: c, color: s.color, sort_order: j }));
      }
    });
  }

  if (missing)
    return <Card dense className="p-4 text-sm text-slate-300">Mục riêng cần database bản 26. <Xh cap /> chạy file nâng cấp mới nhất (2026-12-15-dau-muc-nhieu-cap.sql) rồi tải lại trang.</Card>;
  if (!rows) return err ? <ErrorText>{err}</ErrorText> : <Spinner />;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm text-slate-300">Đầu mục riêng của <Xh /> cho lớp này, thêm mục con tuỳ ý (tối đa {MAX_DEPTH} cấp). Sinh viên không thấy.</p>
        {rows.some((r) => r.hidden) && (
          <Button variant="ghost" onClick={() => setShowHidden((v) => !v)}>{showHidden ? "Giấu mục ẩn" : "Hiện mục ẩn"}</Button>
        )}
        <Button variant="secondary" onClick={() => setEdit(true)}><Settings2 size={15} aria-hidden /> Sắp xếp đầu mục</Button>
      </div>
      <ErrorText>{err}</ErrorText>

      {rows.length === 0 ? (
        <Card dense className="space-y-3 p-4 text-sm">
          <p className="flex items-center gap-2 font-medium"><FolderTree size={16} aria-hidden /> Lớp này chưa có mục riêng</p>
          <p className="text-slate-300">Gợi ý: {SECTION_STARTER.map((s) => (s.children ? `${s.name} (${s.children.join(", ")})` : s.name)).join(" · ")}</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={applyStarter}>Dùng bộ gợi ý này</Button>
            <AddInline busy={busy} placeholder="Hoặc tự đặt mục đầu tiên" onAdd={(n) => addSection(null, n)} />
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
          <Card dense className="p-2">
            <ul className="space-y-0.5" aria-label="Các mục riêng">
              {visible.map(({ node: n, depth }) => (
                <li key={n.id}>
                  <button type="button" onClick={() => setSel(n.id)} aria-current={sel === n.id ? "true" : undefined}
                    className={cx("flex min-h-10 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition-colors",
                      sel === n.id ? "bg-violet-500/20 text-white ring-1 ring-inset ring-violet-300/40" : "text-slate-200 hover:bg-white/[0.06]",
                      n.hidden && "opacity-60")}
                    style={{ paddingLeft: `${0.5 + (depth - 1) * 0.9}rem` }}>
                    <span className={cx("h-2 w-2 shrink-0 rounded-full", CAT_COLORS[n.color].dot)} aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{n.name}</span>
                    {n.body.trim() && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" title="Có ghi chú" aria-label="có ghi chú" />}
                  </button>
                </li>
              ))}
            </ul>
            <div className="mt-2 border-t border-white/10 pt-2">
              <AddInline busy={busy} placeholder="Thêm mục mới" onAdd={(n) => addSection(null, n)} />
            </div>
          </Card>
          {current ? (
            <SectionPanel key={current.id} s={current} byId={byId} kids={kidsOf(current.id)} busy={busy} run={run}
              onOpen={setSel} onAddChild={(n) => addSection(current, n)} />
          ) : (
            <Card dense className="grid place-items-center p-6 text-sm text-slate-400">Chọn một mục bên trái để xem và ghi chú.</Card>
          )}
        </div>
      )}

      <Dialog open={edit} onClose={() => setEdit(false)} title="Sắp xếp đầu mục của lớp">
        <div className="space-y-3 text-sm">
          <p className="text-slate-300">Sửa chữ để đổi tên, mũi tên để đổi thứ tự hoặc chuyển vào / ra một cấp, con mắt để ẩn, + để thêm mục con.</p>
          <TreeEditor<ClassSection>
            nodes={rows}
            busy={busy}
            run={run}
            noun="mục"
            rootPlaceholder="Mục mới, vd Kế hoạch giảng dạy"
            ops={{
              add: (parent, name, sort) => must(tbl().insert({ class_id: classId, parent_id: parent?.id ?? null, name, color: parent?.color ?? "violet", sort_order: sort })),
              rename: (n, name) => must(tbl().update({ name }).eq("id", n.id)),
              setParent: (n, parent, sort) => must(tbl().update({ parent_id: parent, sort_order: sort }).eq("id", n.id)),
              reorder: (ids) => must(sb().rpc("class_sections_reorder", { p_ids: ids })),
              remove: (n) => must(tbl().delete().eq("id", n.id)),
              setColor: (n, color) => must(tbl().update({ color }).eq("id", n.id)),
              setHidden: (n, hidden) => must(tbl().update({ hidden }).eq("id", n.id)),
            }}
          />
          <p className="text-xs text-slate-400">Xoá một mục thì các mục con và ghi chú bên trong cũng bị xoá.</p>
          <ErrorText>{err}</ErrorText>
          <div className="flex justify-end"><Button variant="ghost" onClick={() => setEdit(false)}>Xong</Button></div>
        </div>
      </Dialog>
    </div>
  );
}

function SectionPanel({ s, byId, kids, busy, run, onOpen, onAddChild }: {
  s: ClassSection; byId: Map<string, ClassSection>; kids: ClassSection[]; busy: boolean;
  run: (fn: () => Promise<unknown>) => Promise<boolean>; onOpen: (id: string) => void; onAddChild: (name: string) => void;
}) {
  const [body, setBody] = useState(s.body);
  const dirty = body !== s.body;
  const path = pathOf(s.id, byId);
  const depth = path.length;
  const save = () => dirty && run(async () => {
    const { error } = await sb().from("class_sections").update({ body, updated_at: new Date().toISOString() }).eq("id", s.id);
    if (error) throw error;
  });
  return (
    <Card dense className="space-y-3 p-3">
      <nav aria-label="Vị trí mục" className="flex flex-wrap items-center gap-1 text-xs text-slate-400">
        {path.map((p, i) => (
          <span key={p.id} className="flex items-center gap-1">
            {i > 0 && <ChevronRight size={12} aria-hidden />}
            {i < path.length - 1 ? <button type="button" className="hover:text-white hover:underline" onClick={() => onOpen(p.id)}>{p.name}</button> : <span className="text-slate-200">{p.name}</span>}
          </span>
        ))}
      </nav>
      <h3 className="flex items-center gap-2 text-base font-semibold">
        <span className={cx("h-2.5 w-2.5 rounded-full", CAT_COLORS[s.color].dot)} aria-hidden />{s.name}
      </h3>
      <Textarea value={body} onChange={(e) => setBody(e.target.value)} onBlur={save} rows={8} maxLength={20000}
        placeholder="Ghi chú, kế hoạch, đường dẫn tài liệu… (tự lưu khi bấm ra ngoài)" aria-label={`Nội dung mục ${s.name}`} />
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
        <span>{dirty ? "Chưa lưu" : `Lưu lúc ${new Date(s.updated_at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}`}</span>
        {dirty && <Button variant="secondary" disabled={busy} onClick={save} className="ml-auto"><Save size={14} aria-hidden /> Lưu</Button>}
      </div>
      <div className="space-y-2 border-t border-white/10 pt-3">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Mục con</p>
        {kids.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {[...kids].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, "vi")).map((k) => (
              <button key={k.id} type="button" onClick={() => onOpen(k.id)}
                className={cx("inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset", CAT_COLORS[k.color].cls, k.hidden && "opacity-60")}>
                {k.name}<ChevronRight size={12} aria-hidden />
              </button>
            ))}
          </div>
        )}
        {depth < MAX_DEPTH ? <AddInline busy={busy} placeholder={`Mục con trong ${s.name}`} onAdd={onAddChild} /> : <p className="text-xs text-slate-500">Đã tới cấp {MAX_DEPTH}, không thêm mục con được.</p>}
      </div>
    </Card>
  );
}

function AddInline({ busy, placeholder, onAdd }: { busy: boolean; placeholder: string; onAdd: (name: string) => void }) {
  const [name, setName] = useState("");
  const go = () => { const n = name.trim(); if (n) { onAdd(n); setName(""); } };
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <Input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go()} placeholder={placeholder} aria-label={placeholder} className="min-w-0 flex-1 py-1.5!" />
      <Button variant="secondary" disabled={busy || !name.trim()} onClick={go} className="shrink-0"><Plus size={15} aria-hidden /> Thêm</Button>
    </div>
  );
}
