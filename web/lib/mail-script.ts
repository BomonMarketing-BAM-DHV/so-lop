// Mẫu Google Apps Script chạy trong Gmail của chính giảng viên (0019): 15 phút / lần gửi email mới
// (kèm file lời mời .ics nếu có) tới /api/mail/inbound bằng mã riêng. Không cần cấp quyền OAuth cho app,
// không cần Google duyệt: script chạy bằng tài khoản Gmail của chính người dùng.

export const DEFAULT_QUERY = "in:inbox newer_than:2d -category:promotions -category:social -category:forums";

export function gmailScript(origin: string, token: string, query = DEFAULT_QUERY) {
  return `// Sổ lớp: chuyển email mới sang "Việc của tôi" để tự tạo việc + hạn chót + lịch họp.
// Cài: bấm Chạy (▶) hàm caiDat một lần, cho phép quyền Gmail. Sau đó script tự chạy 15 phút / lần.
// Muốn dừng: chạy hàm tatTuDong. Email đã xử lý không bị đánh dấu hay thay đổi gì trong Gmail. Mã bên dưới là mã riêng của thầy/cô, không chia sẻ cho người khác.
const SOLOP_URL = ${JSON.stringify(`${origin}/api/mail/inbound`)};
const SOLOP_TOKEN = ${JSON.stringify(token)};
// Email nào được gửi sang (cú pháp tìm kiếm của Gmail). Ví dụ chỉ email của trường:
//   'in:inbox newer_than:2d from:(vhu.edu.vn OR dhv.edu.vn)'
const SOLOP_QUERY = ${JSON.stringify(query)};

function caiDat() {
  tatTuDong();
  ScriptApp.newTrigger('chuyenEmail').timeBased().everyMinutes(15).create();
  chuyenEmail();
}

function tatTuDong() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
}

function chuyenEmail() {
  const props = PropertiesService.getUserProperties();
  // Mốc đã gửi tới đâu (lần đầu: email trong 1 ngày qua). Gửi trùng cũng không sao: Sổ lớp tự bỏ email đã nhận.
  let last = Number(props.getProperty('solop_last') || (Date.now() - 24 * 3600 * 1000));
  const threads = GmailApp.search(SOLOP_QUERY + ' after:' + Math.floor(last / 1000 - 3600), 0, 30);
  const me = Session.getActiveUser().getEmail().toLowerCase();
  const msgs = [];
  threads.forEach(function (th) {
    th.getMessages().forEach(function (m) {
      const t = m.getDate().getTime();
      if (t <= last - 3600 * 1000) return;
      if (me && m.getFrom().toLowerCase().indexOf(me) >= 0) return; // bỏ thư mình gửi
      const ics = m.getAttachments().filter(function (a) {
        return /\.ics$/i.test(a.getName()) || /calendar/i.test(a.getContentType());
      }).map(function (a) { return a.getDataAsString().slice(0, 300000); });
      msgs.push({ id: m.getId(), t: t, from: m.getFrom(), subject: m.getSubject(), date: m.getDate().toISOString(),
                  text: m.getPlainBody().slice(0, 15000), ics: ics });
    });
  });
  msgs.sort(function (a, b) { return a.t - b.t; });
  for (let i = 0; i < msgs.length; i += 5) {
    const part = msgs.slice(i, i + 5);
    const res = UrlFetchApp.fetch(SOLOP_URL, {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-solop-token': SOLOP_TOKEN },
      payload: JSON.stringify({ source: 'gmail', messages: part }),
    });
    if (res.getResponseCode() === 413) { console.log('Bỏ qua 5 thư quá lớn'); }
    else if (res.getResponseCode() !== 200) { console.log('Sổ lớp báo lỗi ' + res.getResponseCode() + ': ' + res.getContentText()); return; }
    last = Math.max(last, part[part.length - 1].t);
    props.setProperty('solop_last', String(last));
  }
  if (!msgs.length) props.setProperty('solop_last', String(Math.max(last, Date.now() - 3600 * 1000)));
}
`;
}
