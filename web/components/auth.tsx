"use client";
import type { Session } from "@supabase/supabase-js";
import { createContext, use, useEffect, useState, type ReactNode } from "react";
import { sb, supabaseConfigured } from "@/lib/supabase/client";
import { invalidateAll } from "@/lib/swr";
import type { Profile } from "@/lib/types";
import { defaultTen, useXungHo, xhWord } from "@/lib/xung-ho";

type AuthState = { ready: boolean; session: Session | null; profile: Profile | null; refreshProfile: () => Promise<void> };
const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!supabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);

  async function loadProfile(s: Session | null) {
    if (!s) return setProfile(null);
    const { data } = await sb().from("profiles").select("id, role, full_name, student_code").eq("id", s.user.id).maybeSingle();
    setProfile((data as Profile) ?? null);
  }

  useEffect(() => {
    if (!supabaseConfigured) return;
    const client = sb();
    client.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      await loadProfile(data.session);
      setReady(true);
    });
    let uid: string | undefined;
    const { data: sub } = client.auth.onAuthStateChange((_e, s) => {
      // Đăng xuất hoặc đổi tài khoản: bỏ hết dữ liệu đã nhớ của người trước (lib/swr.ts)
      if (s?.user.id !== uid) invalidateAll();
      uid = s?.user.id;
      setSession(s);
      // gọi ngoài callback để tránh khoá phiên của supabase-js
      setTimeout(() => loadProfile(s), 0);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  return <Ctx value={{ ready, session, profile, refreshProfile: () => loadProfile(session) }}>{children}</Ctx>;
}

export function useAuth(): AuthState {
  const v = use(Ctx);
  if (!v) throw new Error("useAuth phải nằm trong AuthProvider");
  return v;
}

/**
 * Cách gọi người đang đăng nhập trong lời chào (31/12/2026): "thầy Kiên", "cô Linh" theo Cài đặt → Xưng hô;
 * chưa chọn xưng hô thì chỉ tên gọi (mặc định chữ cuối họ tên).
 */
export function useCallName(): string {
  const full = useAuth().profile?.full_name;
  const p = useXungHo();
  const ten = p.ten || defaultTen(full);
  return p.xh ? (ten ? `${xhWord(p.xh)} ${ten}` : xhWord(p.xh)) : ten;
}
