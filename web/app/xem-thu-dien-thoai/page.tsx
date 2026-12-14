"use client";
// TRANG TẠM để chụp ảnh trước / sau trên khổ điện thoại (dữ liệu giả, không đăng nhập). Sẽ xoá trước khi merge.
import { useEffect, useState } from "react";
import { ShellFrame, TEACHER_NAV } from "@/components/app-shell";
import { ItemRow, MailList } from "@/components/my-work";
import { Button, Card, Dialog, Field, Input, Select, Textarea } from "@/components/ui";
import type { MailItem, MyItem } from "@/lib/my-items";

const base = { notes: null, ends_at: null, all_day: false, done_at: null, mail_id: null, created_at: "2026-12-14T00:00:00Z", type_id: null, in_report: false } as const;
const items: MyItem[] = [
  { ...base, id: "1", kind: "task", title: "Nhận bài chấm thi HK1 NH 2026-2027", starts_at: null, location: "Văn phòng TT KT&ĐBCL (Phòng HEC810)", priority: "normal", source: "mail", status: "todo" },
  { ...base, id: "2", kind: "task", title: "Chấm thi và nộp điểm HK1 NH 2026-2027", starts_at: "2026-12-26T10:00:00Z", location: null, priority: "high", source: "mail", status: "doing", in_report: true },
];
const ERR = "Đã hết lượt dùng AI miễn phí trong lúc này (giới hạn của Google). Đợi vài phút rồi thử lại.";
const mb = { source: "gmail", summary: null, suggestions: [] as MailItem["suggestions"], created_count: 0, created_at: new Date().toISOString(), attempts: 2, next_try_at: new Date(Date.now() + 3600e3).toISOString() };
const mails: MailItem[] = [
  { ...mb, id: "m1", sender: "Phòng Đào tạo <daotao@example.edu.vn>", subject: "THÔNG BÁO MỜI NHẬN BẢNG ĐIỂM BỔ SUNG HK1 NĂM HỌC 2026 – 2027 (ĐỢT 2)", received_at: "2026-12-01T07:27:00Z", status: "error", error: ERR },
  { ...mb, id: "m2", sender: "Phòng Đào tạo <daotao@example.edu.vn>", subject: "Thống kê danh sách sinh viên vắng học HK1 đối với các lớp học phần chưa điểm danh trực tuyến", received_at: "2026-12-03T03:16:00Z", status: "error", error: ERR },
  { ...mb, id: "m3", sender: "Phòng Đào tạo <daotao@example.edu.vn>", subject: "Thư mời tham gia cuộc thi “30 sáng kiến cải tiến công tác giảng dạy” (lần 2)", received_at: "2026-12-03T02:42:00Z", status: "error", error: "Không kết nối được Gemini (quá thời gian hoặc mất mạng). Thử lại sau ít phút." },
  { ...mb, id: "m4", sender: "Phòng Đào tạo <daotao@example.edu.vn>", subject: "Recall: THÔNG BÁO MỜI NHẬN BẢNG ĐIỂM BỔ SUNG HK1", received_at: "2026-12-01T08:28:00Z", status: "error", error: ERR },
  { ...mb, id: "m5", sender: "Khoa QTKD <khoa@example.edu.vn>", subject: "Lịch họp khoa tháng 12", received_at: "2026-12-10T02:00:00Z", status: "done", error: null, summary: "Họp khoa 9:00 thứ Sáu 19/12 tại phòng họp A.", created_count: 1 },
];
const noop = () => {};

export default function Page() {
  const rowProps = { onChange: noop, onDone: noop, onStatus: noop, onReport: noop, typeOf: new Map(), v23: true };
  const [ready, setReady] = useState(false);
  const [dialog, setDialog] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- trang tạm
  useEffect(() => { setReady(true); setDialog(new URLSearchParams(window.location.search).has("hop-thoai")); }, []);
  if (!ready) return null;
  return (
    <ShellFrame nav={[...TEACHER_NAV, { href: "/admin", label: "Quản trị", icon: TEACHER_NAV[0].icon }]} fullName="Giảng viên thử">
      <div className="space-y-4">
        <Card className="p-4"><h2 className="mb-1 font-semibold">Việc cần làm</h2><ul className="divide-y divide-white/10">{items.map((t) => <ItemRow key={t.id} it={t} {...rowProps} />)}</ul></Card>
        <Card className="p-4"><h2 className="mb-2 font-semibold">Email đã đọc</h2><MailList mails={mails} ai onChange={noop} /></Card>
      </div>
      <Dialog open={dialog} onClose={() => setDialog(false)} title="Thêm việc / lịch">
        <div className="space-y-3">
          <Field label="Tên việc"><Input defaultValue="Chấm thi và nộp điểm HK1" /></Field>
          <Field label="Loại"><Select defaultValue="task"><option value="task">Việc cần làm</option></Select></Field>
          <Field label="Ghi chú"><Textarea rows={3} /></Field>
          <div className="flex justify-end gap-2"><Button variant="ghost">Huỷ</Button><Button>Lưu</Button></div>
        </div>
      </Dialog>
    </ShellFrame>
  );
}
