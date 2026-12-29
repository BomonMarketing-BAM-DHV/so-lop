import { describe, expect, it } from "vitest";
import { planAdd, planPick, planRemove, topicRows, teamRows, type Op, type PRow } from "@/lib/presentations";

let seq = 0;
const row = (name: string, p: Partial<PRow> = {}): PRow => ({ id: `id-${name}`, kind: "TT", name, topic: null, present_session: null, score: null, comment: null, leader_id: null, detail: null, ...p });

/** Áp thao tác lên bảng giả, kiểm luật unique (class, kind, name) như database. */
function apply(rows: PRow[], ops: Op[]): PRow[] {
  let out = rows.map((r) => ({ ...r }));
  for (const o of ops) {
    if (o.op === "insert") out.push({ id: `new-${++seq}`, leader_id: null, ...o.values });
    if (o.op === "update") out = out.map((r) => (r.id === o.id ? { ...r, ...o.values } as PRow : r));
    if (o.op === "delete") out = out.filter((r) => r.id !== o.id);
    const names = out.map((r) => `${r.kind}:${r.name}`);
    if (new Set(names).size !== names.length) throw new Error("trùng tên nhóm");
  }
  return out;
}
const topics = (rows: PRow[]) => rows.map((r) => r.topic).filter(Boolean).sort();

describe("tab Thuyết trình: chọn / bỏ nhóm không làm sinh viên rơi khỏi nhóm", () => {
  // 3 nhóm sinh viên tự chọn (Nhóm 1 có 4 bạn), 2 đề tài chưa có nhóm
  const base = () => [
    row("Nhóm 1", { leader_id: "e1" }),
    row("Nhóm 2", { topic: "Content mix", present_session: 5 }),
    row("Nhóm 3"),
    row("Đề tài 1", { topic: "Sứ mệnh", present_session: 3, detail: { no: 1 } }),
    row("Đề tài 2", { topic: "Thương hiệu", present_session: 4, detail: { no: 2 } }),
  ];
  const members = new Map([["id-Nhóm 1", 4], ["id-Nhóm 2", 5], ["id-Nhóm 3", 4]]);
  const teamsKept = (after: PRow[]) => {
    for (const t of ["Nhóm 1", "Nhóm 2", "Nhóm 3"]) expect(after.find((r) => r.id === `id-${t}`)?.name).toBe(t);
  };

  it("đề tài chọn nhóm trống: nhóm nhận đề tài, dòng đề tài cũ biến mất", () => {
    const rows = base();
    const after = apply(rows, planPick(rows, members, rows[4], "id-Nhóm 1"));
    teamsKept(after);
    expect(after.find((r) => r.name === "Nhóm 1")).toMatchObject({ topic: "Thương hiệu", present_session: 4, leader_id: "e1" });
    expect(after.some((r) => r.name === "Đề tài 2")).toBe(false);
    expect(topics(after)).toEqual(topics(rows));
  });

  it("chọn nhóm đã có đề tài: hai đề tài đổi chỗ", () => {
    const rows = base();
    const after = apply(rows, planPick(rows, members, rows[3], "id-Nhóm 2"));
    teamsKept(after);
    expect(after.find((r) => r.name === "Nhóm 2")?.topic).toBe("Sứ mệnh");
    expect(after.find((r) => r.id === "id-Đề tài 1")?.topic).toBe("Content mix");
    expect(topics(after)).toEqual(topics(rows));
  });

  it("bỏ chọn nhóm (bản cũ đổi tên dòng nhóm): nhóm giữ tên + sinh viên, đề tài ra dòng riêng", () => {
    const rows = base();
    const after = apply(rows, planPick(rows, members, rows[1], null));
    teamsKept(after);
    expect(after.find((r) => r.name === "Nhóm 2")?.topic).toBeNull();
    const moved = after.find((r) => r.topic === "Content mix")!;
    expect(moved.name).toMatch(/^Đề tài \d+$/);
    expect(moved.present_session).toBe(5);
    expect(topics(after)).toEqual(topics(rows));
  });

  it("đổi nhóm giữa hai nhóm có sinh viên", () => {
    const rows = base();
    const after = apply(rows, planPick(rows, members, rows[1], "id-Nhóm 3"));
    teamsKept(after);
    expect(after.find((r) => r.name === "Nhóm 3")?.topic).toBe("Content mix");
    expect(after.find((r) => r.name === "Nhóm 2")?.topic).toBeNull();
  });

  it("nhóm mới", () => {
    const rows = base();
    const after = apply(rows, planPick(rows, members, rows[3], "new"));
    teamsKept(after);
    expect(after.find((r) => r.name === "Nhóm 4")?.topic).toBe("Sứ mệnh");
    expect(after.some((r) => r.id === "id-Đề tài 1")).toBe(false);
  });

  it("xoá đề tài: dòng đề tài xoá hẳn, dòng nhóm chỉ xoá nội dung", () => {
    const rows = base();
    expect(planRemove(members, rows[3])).toEqual([{ op: "delete", id: "id-Đề tài 1" }]);
    const after = apply(rows, planRemove(members, rows[1]));
    teamsKept(after);
    expect(after.find((r) => r.name === "Nhóm 2")).toMatchObject({ topic: null, present_session: null });
  });

  it("bảng chỉ hiện đề tài, ô Nhóm liệt kê mọi nhóm", () => {
    const rows = base();
    expect(topicRows(rows, members).map((r) => r.name)).toEqual(["Đề tài 1", "Đề tài 2", "Nhóm 2"]); // buổi 3, 4, 5
    expect(teamRows(rows, members).map((r) => r.name)).toEqual(["Nhóm 1", "Nhóm 2", "Nhóm 3"]);
  });

  it("dòng có sinh viên dù tên lạ (dữ liệu hỏng 'Đề tài 1*') vẫn là nhóm, không bị xoá", () => {
    const rows = [row("Đề tài 1*", { topic: "Sứ mệnh", detail: { no: 1 } }), row("Nhóm 1", { topic: "Thương hiệu" })];
    const m = new Map([["id-Đề tài 1*", 4]]);
    const ops = planPick(rows, m, rows[0], null);
    expect(ops.some((o) => o.op === "delete")).toBe(false);
    const after = apply(rows, ops);
    expect(after.find((r) => r.id === "id-Đề tài 1*")?.name).toBe("Đề tài 1*");
  });

  it("đổi nhóm, đổi chỗ đề tài: không đề tài nào nhảy khỏi vị trí của nó (ảnh thầy gửi 24/12)", () => {
    // Nhóm 8 đang làm "Persona" (dữ liệu cũ, chưa có số thứ tự); thầy chọn Nhóm 8 cho "Sứ mệnh"
    const rows = [
      row("Đề tài 1", { topic: "Sứ mệnh", present_session: 3, detail: { no: 1 } }),
      row("Nhóm 1", { topic: "Thương hiệu", present_session: 4, detail: { no: 2 } }),
      row("Nhóm 8", { topic: "Persona", present_session: 2 }),
      row("Nhóm 2", { topic: "Content mix", present_session: 5 }),
    ];
    const m = new Map([["id-Nhóm 1", 4], ["id-Nhóm 8", 5], ["id-Nhóm 2", 5]]);
    const order0 = topicRows(rows, m).map((r) => r.topic);
    const after = apply(rows, planPick(rows, m, rows[0], "id-Nhóm 8"));
    expect(topicRows(after, m).map((r) => r.topic)).toEqual(order0);
    expect(after.find((r) => r.name === "Nhóm 8")?.topic).toBe("Sứ mệnh");
    const persona = topicRows(after, m).find((r) => r.topic === "Persona")!;
    expect(persona.name).toMatch(/^Đề tài/);
    expect(persona.present_session).toBe(2);
    // Bảng sắp theo buổi: đổi buổi thì đề tài chuyển tới đúng chỗ của buổi mới
    const after2 = after.map((r) => (r.topic === "Sứ mệnh" ? { ...r, present_session: 9 } : r));
    expect(topicRows(after2, m).map((r) => r.topic)).toEqual(["Persona", "Thương hiệu", "Content mix", "Sứ mệnh"]);
  });

  it("sắp theo buổi, chưa có buổi xếp cuối (ảnh thầy gửi: buổi 2 bị rớt xuống cuối)", () => {
    const rows = [
      row("Nhóm 5", { topic: "Sứ mệnh", present_session: 3, detail: { no: 1 } }),
      row("Nhóm 8", { topic: "Persona", present_session: 2, detail: { no: 8 } }),
      row("Đề tài 9", { topic: null, detail: { no: 2 } }),
      row("Nhóm 6", { topic: "Storytelling", present_session: 6 }),
    ];
    const m = new Map([["id-Nhóm 5", 4], ["id-Nhóm 8", 5], ["id-Nhóm 6", 5]]);
    expect(topicRows(rows, m).map((r) => r.topic ?? "(trống)")).toEqual(["Persona", "Sứ mệnh", "Storytelling", "(trống)"]);
  });

  it("thêm đề tài: dòng mới ở cuối, tên không trùng", () => {
    const rows = base();
    const after = apply(rows, planAdd(rows, members, "TT"));
    const shown = topicRows(after, members);
    expect(shown.at(-1)?.topic).toBeNull();
    expect(shown.at(-1)?.name).toBe("Đề tài 4");
    expect(shown.length).toBe(topicRows(rows, members).length + 1);
  });
});

describe("tách nhóm và đề tài (tab Nhóm, Bảng điểm)", () => {
  it("“Nhóm N” hoặc đang có sinh viên là nhóm; “Đề tài k” không sinh viên là đề tài", async () => {
    const { splitTeams, memberCounts } = await import("@/lib/presentations");
    const rows = [{ id: "a", name: "Nhóm 1" }, { id: "b", name: "Đề tài 1" }, { id: "c", name: "Đề tài 2" }, { id: "d", name: "Nhóm Marketing" }];
    const counts = memberCounts([{ tt_group_id: "c" }, { tt_group_id: "c", ck_group_id: "x" }]);
    expect(counts.get("c")).toBe(2);
    const r = splitTeams(rows, counts);
    expect(r.teams.map((x) => x.id)).toEqual(["a", "c"]);
    expect(r.topics.map((x) => x.id)).toEqual(["b", "d"]);
  });
});
