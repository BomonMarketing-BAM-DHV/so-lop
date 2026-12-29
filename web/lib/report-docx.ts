// Xuất báo cáo công tác tháng ra file Word (.docx thật) theo đúng mẫu của trường:
// khổ A4, lề 2 / 2 / 2 / 3 cm, Times New Roman, đầu trang 2 cột (trường – bộ môn | quốc hiệu – ngày ký) cỡ 12,
// tiêu đề cỡ 14 đậm, nội dung cỡ 14, giãn dòng 1,5, thụt đầu dòng 1,27 cm, canh đều, chữ ký bên phải.
// Tự dựng bằng fflate (đã có trong app), không thêm thư viện.
import { strToU8, zipSync } from "fflate";
import { dmy, reportPeriod, SECTIONS, sectionTitle, type ReportHeader, type ReportLine } from "./work-report";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type Run = { t: string; b?: boolean; i?: boolean; sz?: number };
type Para = { runs: Run[]; jc?: "center" | "both" | "left"; firstLine?: number; left?: number; after?: number; line?: number };

const run = ({ t, b, i, sz = 28 }: Run) =>
  `<w:r><w:rPr>${b ? "<w:b/><w:bCs/>" : ""}${i ? "<w:i/><w:iCs/>" : ""}<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;

const para = (p: Para) => {
  const ppr = [
    p.after != null || p.line ? `<w:spacing w:before="0" w:after="${p.after ?? 0}"${p.line ? ` w:line="${p.line}" w:lineRule="auto"` : ""}/>` : "",
    p.firstLine || p.left ? `<w:ind${p.left ? ` w:left="${p.left}"` : ""}${p.firstLine ? ` w:firstLine="${p.firstLine}"` : ""}/>` : "",
    p.jc ? `<w:jc w:val="${p.jc}"/>` : "",
  ].join("");
  return `<w:p><w:pPr>${ppr}</w:pPr>${p.runs.map(run).join("")}</w:p>`;
};

const cell = (w: number, paras: Para[]) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/></w:tcPr>${paras.map(para).join("")}</w:tc>`;

export function reportDocumentXml(month: string, lines: ReportLine[], h: ReportHeader): string {
  const p = reportPeriod(month);
  const [y, m] = month.split("-");
  const [sy, sm, sd] = p.sign.split("-");
  const body: string[] = [];

  // Đầu trang: bảng 2 cột, không kẻ
  body.push(
    `<w:tbl><w:tblPr><w:tblW w:w="9639" w:type="dxa"/><w:tblInd w:w="-108" w:type="dxa"/><w:tblLayout w:type="fixed"/>` +
      `<w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders>` +
      `<w:tblCellMar><w:left w:w="10" w:type="dxa"/><w:right w:w="10" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
      `<w:tblGrid><w:gridCol w:w="3969"/><w:gridCol w:w="5670"/></w:tblGrid><w:tr>` +
      cell(3969, [
        { runs: [{ t: h.org.trim(), b: true, sz: 24 }], jc: "center" },
        { runs: [{ t: h.unit.trim(), b: true, sz: 24 }], jc: "center" },
      ]) +
      cell(5670, [
        { runs: [{ t: "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", b: true, sz: 24 }], jc: "center" },
        { runs: [{ t: "Độc lập - Tự do - Hạnh phúc", b: true, sz: 24 }], jc: "center" },
        { runs: [], jc: "center" },
        { runs: [{ t: `${h.place.trim() || "TP. Hồ Chí Minh"}, ngày ${sd} tháng ${sm} năm ${sy}`, i: true, sz: 24 }], jc: "center", after: 240 },
      ]) +
      `</w:tr></w:tbl>`,
  );
  body.push(para({ runs: [] }));
  body.push(para({ runs: [{ t: `BÁO CÁO CÔNG TÁC THÁNG ${Number(m)} NĂM ${y}`, b: true }], jc: "center", after: 40 }));
  body.push(para({ runs: [{ t: `(Từ ngày ${dmy(p.from)} đến ngày ${dmy(p.to)})`, i: true }], jc: "center", after: 240 }));

  const text = { jc: "both" as const, firstLine: 720, line: 360 };
  for (const s of SECTIONS) {
    body.push(para({ ...text, runs: [{ t: `${s.id}. ${sectionTitle(s.id, month)}`, b: true }] }));
    const ls = lines.filter((l) => l.on && l.section === s.id && l.text.trim());
    for (const l of ls.length ? ls : [{ text: "Không có." }]) body.push(para({ ...text, runs: [{ t: `- ${l.text.trim()}` }] }));
  }

  // Chữ ký: nửa bên phải
  const sign = { jc: "center" as const, left: 4536 };
  body.push(para({ runs: [] }));
  body.push(para({ ...sign, runs: [{ t: "NGƯỜI BÁO CÁO", b: true }], after: 20 }));
  body.push(para({ ...sign, runs: [{ t: "(Ký, ghi rõ họ tên)", i: true }], after: 1200 }));
  body.push(para({ ...sign, runs: [{ t: h.signer.trim(), b: true }] }));

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>` +
    body.join("") +
    `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1701" w:header="708" w:footer="708" w:gutter="0"/><w:cols w:space="720"/></w:sectPr>` +
    `</w:body></w:document>`
  );
}

const STYLES =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
  `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:eastAsia="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>` +
  `<w:sz w:val="26"/><w:szCs w:val="26"/><w:lang w:val="vi-VN" w:eastAsia="en-US" w:bidi="ar-SA"/></w:rPr></w:rPrDefault>` +
  `<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
  `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>` +
  `<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/>` +
  `<w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>` +
  `</w:styles>`;

const CONTENT_TYPES =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
  `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
  `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
  `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
  `</Types>`;

const RELS =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;

const DOC_RELS =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;

/** Gói .docx (Uint8Array). */
export function reportDocx(month: string, lines: ReportLine[], h: ReportHeader): Uint8Array {
  return zipSync({
    "[Content_Types].xml": strToU8(CONTENT_TYPES),
    "_rels/.rels": strToU8(RELS),
    "word/_rels/document.xml.rels": strToU8(DOC_RELS),
    "word/styles.xml": strToU8(STYLES),
    "word/document.xml": strToU8(reportDocumentXml(month, lines, h)),
  });
}

/**
 * Tên file như thầy Kiên vẫn đặt: "Báo cáo công tác - Kiên (Tháng 12.2026).docx". Tên gọi = chữ cuối họ tên của giảng viên
 * đang tải (ô "Người báo cáo", mặc định họ tên trong hồ sơ); trống thì lấy phần trước @ của email.
 */
export function reportFileName(month: string, signer: string, email?: string | null): string {
  const [y, m] = month.split("-");
  const full = (signer.trim() || (email ?? "").split("@")[0]).replace(/^(ThS|TS|PGS\.?\s*TS|GS\.?\s*TS|CN|NCS)\.?\s*/i, "").replace(/[\\/:*?"<>|]+/g, " ").trim();
  const name = full.split(/\s+/).at(-1) ?? "";
  return `Báo cáo công tác${name ? ` - ${name}` : ""} (Tháng ${Number(m)}.${y}).docx`.normalize("NFC");
}

export function downloadDocx(month: string, lines: ReportLine[], h: ReportHeader, email?: string | null) {
  const bytes = reportDocx(month, lines, h);
  const blob = new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = reportFileName(month, h.signer, email);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
