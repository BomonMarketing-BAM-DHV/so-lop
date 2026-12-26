"use client";
import { Building2, CalendarDays, Gauge, LayoutGrid, Library, LogOut, MessageCircle, MoreHorizontal, Settings, ShieldCheck, Sparkles, ListTodo } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState, ViewTransition, type ReactNode } from "react";
import { sb, supabaseConfigured } from "@/lib/supabase/client";
import { APP_NAME } from "@/lib/brand";
import { applyNav, useNavPrefs } from "@/lib/prefs";
import { useAuth } from "./auth";
import { markEntered } from "./entry-redirect";
import { NotificationBell } from "./notification-bell";
import { Button, Card, cx, Skeleton } from "./ui";

// Trang đăng nhập (kèm phần mở đầu chuyển động) chỉ tải khi chưa đăng nhập: người đã đăng nhập không phải tải phần mã này
const LoginForm = dynamic(() => import("./login-form").then((m) => m.LoginForm), { loading: () => <ShellSkeleton /> });

export const TEACHER_NAV = [
  { href: "/tong-quan", label: "Tổng quan", icon: Gauge },
  { href: "/", label: "Lớp học", icon: LayoutGrid },
  { href: "/lich", label: "Thời khoá biểu", icon: CalendarDays },
  { href: "/viec", label: "Việc của tôi", icon: ListTodo },
  { href: "/hoc-lieu", label: "Học liệu", icon: Library },
  { href: "/bo-mon", label: "Bộ môn", icon: Building2 },
  { href: "/hoi-dap", label: "Hỏi đáp", icon: MessageCircle },
];

/** Khung trang giữ chỗ khi đang kiểm tra đăng nhập: đúng bố cục thật (thanh trên, vài thẻ, thanh dưới) để trang không nhảy. */
function ShellSkeleton({ label = "Đang mở sổ lớp…" }: { label?: string }) {
  return (
    <div className="min-h-dvh" role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div className="sticky top-0 z-30 border-b border-white/10 bg-galaxy-950/85 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center gap-3 py-2.5 pr-[max(0.75rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] md:px-4">
          <Skeleton className="h-8 w-8 rounded-xl" />
          <Skeleton className="h-4 w-20" />
          <Skeleton className="ml-auto h-8 w-24 rounded-xl" />
        </div>
      </div>
      <div className="mx-auto max-w-7xl space-y-4 pt-4 pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] md:px-4 md:pt-5">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-28 w-full rounded-2xl" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-36 rounded-2xl" />
          <Skeleton className="h-36 rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

/** Khung trang giảng viên: kiểm tra đăng nhập + vai trò, thanh tiêu đề kính. */
export function TeacherShell({ children, adminOnly }: { children: ReactNode; adminOnly?: boolean }) {
  const { ready, session, profile } = useAuth();
  const navPrefs = useNavPrefs(!!session);

  if (!supabaseConfigured) {
    return (
      <main className="flex min-h-dvh items-center justify-center p-4">
        <Card className="max-w-md p-6 text-sm">
          <h1 className="text-lg font-semibold">Chưa kết nối database</h1>
          <p className="mt-2 text-slate-300">Thiếu khoá Supabase (publishable key). Xem hướng dẫn trong web/README.md.</p>
        </Card>
      </main>
    );
  }
  if (!ready) return <ShellSkeleton />;
  if (!session) return <LoginForm />;
  if (!profile) return <ShellSkeleton label="Đang tải hồ sơ…" />;
  const isAdmin = profile.role === "admin";
  if (profile.role === "student") return <GoStudent />;
  if ((profile.role !== "lecturer" && !isAdmin) || (adminOnly && !isAdmin)) {
    return (
      <main className="flex min-h-dvh items-center justify-center p-4">
        <Card className="max-w-md space-y-3 p-6 text-sm">
          <h1 className="text-lg font-semibold">{adminOnly ? "Trang này chỉ dành cho quản trị" : "Tài khoản này không phải giảng viên"}</h1>
          <p className="text-slate-300">
            {adminOnly ? "Thầy/cô dùng tài khoản quản trị để mở trang này." : "Nếu thầy/cô là giảng viên, hãy nhờ quản trị mời bằng đúng email này rồi đăng ký lại."}
          </p>
          <div className="flex gap-2">
            {adminOnly && <Link href="/" className="rounded-xl px-3.5 py-2 text-sm text-cyan-300 hover:bg-white/5">← Về trang lớp học</Link>}
            <Button variant="secondary" onClick={() => sb().auth.signOut()}>Đăng xuất</Button>
          </div>
        </Card>
      </main>
    );
  }

  const mine = applyNav(TEACHER_NAV, navPrefs);
  const nav = isAdmin ? [...mine, { href: "/admin", label: "Quản trị", icon: ShieldCheck }] : mine;
  return <ShellFrame nav={nav} fullName={profile.full_name}>{children}</ShellFrame>;
}

/** Khung hiển thị (đầu trang + thanh dưới đáy) — tách riêng để dựng lại được không cần đăng nhập. */
export function ShellFrame({ nav, fullName, children }: { nav: NavItem[]; fullName?: string | null; children: ReactNode }) {
  // Đã vào app trong phiên này: bấm "Lớp học" về "/" thì không chuyển sang Tổng quan nữa (entry-redirect.tsx)
  useEffect(() => markEntered(), []);
  return (
    <div className="min-h-dvh">
      {/* Thanh trên giữ nguyên khi chuyển trang (chỉ phần nội dung trượt / mờ, xem globals.css "Chuyển trang") */}
      <header style={{ viewTransitionName: "app-header" }} className="sticky top-0 z-30 border-b border-white/15 bg-galaxy-900 pt-[env(safe-area-inset-top)] md:bg-galaxy-900/95 md:backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-3 py-1.5 pr-[max(0.75rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] md:px-4 md:py-2">
          <div className="flex min-w-0 items-center gap-1 sm:gap-4">
            <Link href="/tong-quan" className="flex shrink-0 items-center gap-2 font-semibold whitespace-nowrap text-slate-50">
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-[#0f766e] text-[#fff] shadow-glow-cyan">
                <Sparkles size={16} />
              </span>
              <span>{APP_NAME}</span>
            </Link>
            <div className="hidden md:block">
              <Suspense fallback={<NavLinks nav={nav} path={null} />}>
                <ActiveNav nav={nav} />
              </Suspense>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-0.5 md:gap-2">
            {/* Tên của chính người đang đăng nhập (họ tên lúc đăng ký), không ghi học hàm */}
            {fullName && <span className="hidden max-w-56 truncate text-sm whitespace-nowrap text-slate-300 2xl:inline">{fullName}</span>}
            <NotificationBell />
            <Link href="/cai-dat" aria-label="Cài đặt cá nhân" title="Cài đặt cá nhân" className="grid h-11 w-11 place-items-center rounded-xl text-slate-300 hover:bg-white/[0.07] hover:text-white md:h-9 md:w-9">
              <Settings size={18} aria-hidden />
            </Link>
            <Button variant="ghost" className="h-11 min-w-11 px-2.5 md:h-auto md:min-w-0 md:px-3.5" onClick={() => sb().auth.signOut()} aria-label="Đăng xuất" title="Đăng xuất">
              <LogOut size={17} />
              <span className="hidden whitespace-nowrap 2xl:inline">Đăng xuất</span>
            </Button>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-[1400px] pt-4 pr-[max(1rem,env(safe-area-inset-right))] pb-[calc(5.5rem+env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] md:px-4 md:pt-5 md:pb-5">
        {/* Chuyển trang (24/12/2026): bấm menu sang mục bên phải thì nội dung trượt sang trái, ngược lại trượt sang phải;
            link khác thì mờ dần + nổi lên. Trình duyệt chưa hỗ trợ View Transitions thì dùng hiệu ứng .page-enter như cũ. */}
        <ViewTransition
          enter={{ "nav-forward": "nav-forward", "nav-back": "nav-back", default: "page-fade" }}
          exit={{ "nav-forward": "nav-forward", "nav-back": "nav-back", default: "page-fade" }}
          default="none"
        >
          <div className="page-enter">{children}</div>
        </ViewTransition>
      </div>
      {/* Điện thoại: thanh điều hướng dưới đáy, có chữ (dễ bấm bằng ngón cái) */}
      <Suspense fallback={<BottomNav nav={nav} path={null} />}>
        <ActiveBottomNav nav={nav} />
      </Suspense>
    </div>
  );
}


export type NavItem = (typeof TEACHER_NAV)[number] | { href: string; label: string; icon: typeof ShieldCheck };

function ActiveNav({ nav }: { nav: NavItem[] }) {
  return <NavLinks nav={nav} path={usePathname()} />;
}

function ActiveBottomNav({ nav }: { nav: NavItem[] }) {
  return <BottomNav nav={nav} path={usePathname()} />;
}

const isActive = (href: string, path: string | null) => path != null && (href === "/" ? path === "/" || path.startsWith("/lop") : path.startsWith(href));

/** Hướng chuyển trang khi bấm menu: mục nằm bên phải mục đang mở → trượt tới, bên trái → trượt lui. */
function navTypes(nav: NavItem[], href: string, path: string | null): string[] | undefined {
  const cur = nav.findIndex((n) => isActive(n.href, path));
  const to = nav.findIndex((n) => n.href === href);
  if (cur < 0 || to < 0 || cur === to) return undefined;
  return [to > cur ? "nav-forward" : "nav-back"];
}

/** Điện thoại: 4 mục đầu (theo thứ tự menu riêng) + "Thêm" mở các mục còn lại (25/12/2026: 8 mục quá chật). */
const BOTTOM_MAX = 4;

function BottomNav({ nav, path }: { nav: NavItem[]; path: string | null }) {
  const [more, setMore] = useState(false);
  const main = nav.length > BOTTOM_MAX + 1 ? nav.slice(0, BOTTOM_MAX) : nav;
  const rest = nav.length > BOTTOM_MAX + 1 ? nav.slice(BOTTOM_MAX) : [];
  const restActive = rest.some((n) => isActive(n.href, path));
  const short = (label: string) => (label === "Thời khoá biểu" ? "Lịch dạy" : label === "Việc của tôi" ? "Việc" : label);
  const item = "flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 pt-1.5 pb-1 text-[11px] leading-4 font-medium whitespace-nowrap";
  const pill = (on: boolean) => cx("grid h-7 w-12 place-items-center rounded-full transition-colors", on && "bg-violet-500/30 ring-1 ring-inset ring-violet-300/30");
  return (
    <>
      {more && (
        <>
          <button type="button" aria-label="Đóng" onClick={() => setMore(false)} className="fixed inset-0 z-30 bg-[#000]/25 md:hidden" />
          <div role="menu" aria-label="Mục khác" className="mirror-dense fixed inset-x-3 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-40 grid grid-cols-3 gap-1 rounded-2xl p-2 shadow-[var(--shadow-3)] md:hidden">
            {rest.map(({ href, label, icon: Icon }) => {
              const active = isActive(href, path);
              return (
                <Link key={href} href={href} role="menuitem" onClick={() => setMore(false)} aria-current={active ? "page" : undefined}
                  className={cx("flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl text-xs font-medium", active ? "bg-violet-500/20 text-violet-100" : "text-slate-200 active:bg-white/[0.06]")}>
                  <Icon size={20} aria-hidden />
                  {short(label)}
                </Link>
              );
            })}
          </div>
        </>
      )}
      <nav aria-label="Điều hướng chính" style={{ viewTransitionName: "app-bottom-nav" }} className="fixed inset-x-0 bottom-0 z-30 border-t border-white/15 bg-galaxy-900 pr-[env(safe-area-inset-right)] pb-[max(0.25rem,env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] md:hidden">
        <div className="mx-auto flex max-w-lg px-1">
          {main.map(({ href, label, icon: Icon }) => {
            const active = isActive(href, path);
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setMore(false)}
                transitionTypes={navTypes(nav, href, path)}
                aria-current={active ? "page" : undefined}
                className={cx(item, active ? "text-violet-100" : "text-slate-400 active:text-white")}
              >
                <span className={pill(active)}>
                  <Icon size={18} aria-hidden />
                </span>
                {short(label)}
              </Link>
            );
          })}
          {rest.length > 0 && (
            <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} aria-haspopup="menu"
              className={cx(item, restActive || more ? "text-violet-100" : "text-slate-400")}>
              <span className={pill(restActive || more)}>
                <MoreHorizontal size={18} aria-hidden />
              </span>
              Thêm
            </button>
          )}
        </div>
      </nav>
    </>
  );
}

function NavLinks({ nav, path }: { nav: NavItem[]; path: string | null }) {
  return (
    <nav className="flex items-center gap-1">
      {nav.map(({ href, label, icon: Icon }) => {
        const active = isActive(href, path);
        return (
          <Link
            key={href}
            href={href}
            transitionTypes={navTypes(nav, href, path)}
            aria-current={active ? "page" : undefined}
            title={label}
            className={cx(
              "flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-sm whitespace-nowrap transition-colors",
              active ? "bg-violet-500/20 text-violet-100 ring-1 ring-inset ring-violet-300/30" : "text-slate-300 hover:bg-white/[0.07] hover:text-white",
            )}
          >
            <Icon size={16} aria-hidden />
            {/* Màn hình hẹp hơn 1280px: chỉ hiện biểu tượng (mục đang mở vẫn có chữ), để menu luôn nằm trên một dòng */}
            <span className={active ? undefined : "sr-only xl:not-sr-only"}>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** Sinh viên mở trang giảng viên → chuyển sang Cổng sinh viên. */
function GoStudent() {
  const router = useRouter();
  useEffect(() => router.replace("/sv"), [router]);
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <Card className="max-w-md space-y-3 p-6 text-sm">
        <p>Đang chuyển sang Cổng sinh viên…</p>
        <Link href="/sv" className="text-cyan-300 hover:underline">Bấm vào đây nếu trang không tự chuyển</Link>
      </Card>
    </main>
  );
}
