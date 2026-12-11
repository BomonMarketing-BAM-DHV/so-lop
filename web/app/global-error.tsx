"use client";
// Lỗi ở chính khung app (layout): trang tối giản, không phụ thuộc CSS của app.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="vi">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#060818", color: "#f8fafc", fontFamily: "system-ui, sans-serif" }}>
        <main style={{ maxWidth: 420, padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 20 }}>Sổ lớp gặp lỗi</h1>
          <p style={{ color: "#cbd5e1", fontSize: 14 }}>Bấm Thử lại hoặc tải lại trang. Dữ liệu đã lưu không bị mất.</p>
          <button onClick={reset} style={{ marginTop: 12, padding: "8px 16px", borderRadius: 12, border: 0, background: "#06b6d4", color: "white", fontSize: 14 }}>Thử lại</button>
        </main>
      </body>
    </html>
  );
}
