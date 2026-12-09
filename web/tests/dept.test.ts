import { describe, expect, it } from "vitest";
import { dueState, initials, normalizeUrl, sortTasks, type Task } from "@/lib/dept";

const now = Date.parse("2026-12-09T03:00:00Z"); // 10:00 09/12 giờ VN

describe("lib/dept", () => {
  it("dueState theo giờ VN", () => {
    expect(dueState("2026-12-08T10:00:00Z", false, now)).toEqual({ text: "Quá hạn · 17:00 08/12", tone: "rose" });
    expect(dueState("2026-12-09T10:00:00Z", false, now)).toEqual({ text: "Hôm nay · 17:00", tone: "amber" });
    expect(dueState("2026-12-11T10:00:00Z", false, now)).toEqual({ text: "Còn 2 ngày · 17:00 11/12", tone: "amber" });
    expect(dueState("2026-12-30T10:00:00Z", false, now)?.tone).toBe("slate");
    expect(dueState("2026-12-08T10:00:00Z", true, now)?.tone).toBe("slate");
    expect(dueState(null, false, now)).toBeNull();
  });
  it("initials, normalizeUrl", () => {
    expect(initials("Lê Nguyễn Trung Kiên")).toBe("TK");
    expect(normalizeUrl("drive.google.com/x")).toBe("https://drive.google.com/x");
    expect(normalizeUrl("javascript:alert(1)")).toBe("");
  });
  it("sortTasks: chưa xong, hạn gần, ưu tiên cao trước", () => {
    const t = (id: string, o: Partial<Task>) => ({ id, status: "todo", due_at: null, priority: "normal", created_at: "2026-12-01", ...o }) as Task;
    const list = [t("a", { status: "done", due_at: "2026-12-01T00:00:00Z" }), t("b", {}), t("c", { due_at: "2026-12-20T00:00:00Z" }), t("d", { due_at: "2026-12-20T00:00:00Z", priority: "urgent" })];
    expect(list.sort(sortTasks).map((x) => x.id)).toEqual(["d", "c", "b", "a"]);
  });
});
