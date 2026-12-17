// Đọc hết các dòng, mỗi lần 1000 (Supabase mặc định chỉ trả tối đa 1000 dòng một lần gọi).
type Page = PromiseLike<{ data: unknown; error: unknown }>;
type Ranged = { range: (from: number, to: number) => Page };

export async function fetchAllRows<T>(make: () => Ranged, size = 1000): Promise<{ data: T[]; error: unknown }> {
  const out: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await make().range(from, from + size - 1);
    if (error) return { data: out, error };
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < size) return { data: out, error: null };
  }
}
