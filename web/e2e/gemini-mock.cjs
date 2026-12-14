// Máy chủ Gemini GIẢ cho bấm thử: trả kết quả cố định theo loại yêu cầu, không gọi Google.
// Chạy: node e2e/gemini-mock.cjs  (cổng 54400), rồi chạy app với GEMINI_API_KEY=gia GEMINI_API_BASE=http://127.0.0.1:54400/models
const http = require("http");
const PORT = Number(process.env.PORT || 54400);
http.createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const body = JSON.parse(raw || "{}");
    const text = (body.contents?.[0]?.parts ?? []).map((p) => p.text ?? "").join("\n");
    let out;
    if (/trợ lý của một giảng viên đại học/.test(text)) {
      const day = (n) => new Date(Date.now() + 7 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);
      out = /khuyến mãi/i.test(text)
        ? { relevant: false, summary: "Thư quảng cáo", items: [] }
        : { relevant: true, summary: "Phòng Khảo thí nhắc nộp đề thi và mời họp khoa", items: [
            { kind: "task", title: "Nộp đề thi cuối kỳ MAR421", date: day(3), time: "16:00", notes: "Nộp đề + đáp án cho Phòng Khảo thí", priority: "high" },
            { kind: "event", title: "Họp khoa đầu học kỳ", date: day(2), time: "14:00", end_time: "16:00", location: "Phòng A.201" },
          ] };
    } else if (/cập nhật lịch dạy/.test(text)) {
      const code = (text.match(/\b([A-Z]{2,}\d{2,})\b/) || [])[1] || "DEMO01";
      const [d1, d2] = text.match(/\d{4}-\d{2}-\d{2}/g) || [];
      out = { changes: [{ section_code: code, action: "doi_ngay", date: d1, new_date: d2, start_time: "18:00", end_time: "20:30", room: "P.501", note: "Thông báo của khoa" }] };
    } else if (/ghi lại việc được giao/.test(text)) {
      out = { title: "Nộp đề thi cuối kỳ MAR421", giver: "Phòng Khảo thí", due_date: "2026-12-20", due_time: "16:00", priority: "high",
        description: "Nộp đề + đáp án + phiếu thẩm định", checklist: ["Đề thi", "Đáp án", "Phiếu thẩm định"] };
    } else if (/nhập bảng phân công giảng dạy/.test(text)) {
      out = { rows: [
        { course_code: "MAR101", course_name: "Marketing căn bản", credits: 3, section_code: "MK2701", lecturer_name: "ThS. GV Quản trị", students: 60,
          slots: [{ thu: 2, period_from: 1, period_to: 4, room: "P.301" }], start_date: "2027-02-15", end_date: "2027-06-30", exam_date: "2027-06-20", exam_form: "tieu_luan" },
        { course_code: "MAR101", course_name: "Marketing căn bản", credits: 3, section_code: "MK2702", lecturer_name: "Cô Khách Mời", students: 55,
          slots: [{ thu: 5, start_time: "18:00", end_time: "20:30", room: "A.105" }] },
      ] };
    } else if (/đề cương chi tiết học phần/.test(text)) {
      out = { course_name: "Marketing căn bản",
        sessions: [{ no: 1, topic: "Chương 1: Tổng quan về marketing" }, { no: 2, topic: "Chương 2: Môi trường marketing" }, { no: 3, topic: "Chương 3: Hành vi khách hàng; kiểm tra 15 phút" }],
        assignments: [
          { title: "Bài tập 1: Phân tích SWOT", description: "Cá nhân, 2 trang", kind: "individual", mode: "file", due_session_no: 3, is_graded: true },
          { title: "Tiểu luận nhóm cuối kỳ", kind: "group_final", mode: "file", due_date: "2027-06-10", is_graded: true },
        ] };
    } else if (/nhập danh sách lớp/.test(text)) {
      out = { students: [{ student_code: "E2E0001", full_name: "Nguyễn Văn Thử", phone: null }, { student_code: "E2E0002 ", full_name: "Trần  Thị Mẫu", phone: "0900000000" }] };
    } else if (/soạn thông báo của giảng viên/.test(text)) {
      const code = (text.match(/Lớp:\n- (\S+)/) || [])[1] || "?";
      out = { message: `Thông báo lớp ${code} – Marketing căn bản\nThầy/Cô thông báo: buổi 15 dời sang Thứ 6. Các em sắp xếp thời gian nhé 🙏` };
    } else {
      out = { courses: [{ course_code: "MAR421", course_name: "Truyền thông marketing tích hợp", credits: 3, semester_no: 5, kind: "required" }] };
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] }, finishReason: "STOP" }] }));
  });
}).listen(PORT, () => console.log("gemini-mock on", PORT));
