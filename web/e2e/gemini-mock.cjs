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
    if (/cập nhật lịch dạy/.test(text)) {
      const code = (text.match(/\b([A-Z]{2,}\d{2,})\b/) || [])[1] || "DEMO01";
      const [d1, d2] = text.match(/\d{4}-\d{2}-\d{2}/g) || [];
      out = { changes: [{ section_code: code, action: "doi_ngay", date: d1, new_date: d2, start_time: "18:00", end_time: "20:30", room: "P.501", note: "Thông báo của khoa" }] };
    } else if (/ghi lại việc được giao/.test(text)) {
      out = { title: "Nộp đề thi cuối kỳ MAR421", giver: "Phòng Khảo thí", due_date: "2026-12-20", due_time: "16:00", priority: "high",
        description: "Nộp đề + đáp án + phiếu thẩm định", checklist: ["Đề thi", "Đáp án", "Phiếu thẩm định"] };
    } else {
      out = { courses: [{ course_code: "MAR421", course_name: "Truyền thông marketing tích hợp", credits: 3, semester_no: 5, kind: "required" }] };
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] }, finishReason: "STOP" }] }));
  });
}).listen(PORT, () => console.log("gemini-mock on", PORT));
