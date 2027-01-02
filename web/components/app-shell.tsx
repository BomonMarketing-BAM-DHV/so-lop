"use client";
import { Building2, CalendarDays, Gauge, LayoutGrid, Library, LogOut, MessageCircle, Moon, Presentation, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Search, Settings, ShieldCheck, Sparkles, Sun, ListTodo } from "lucide-react";
import { m as motion } from "framer-motion";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState, ViewTransition, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { sb, supabaseConfigured } from "@/lib/supabase/client";
import { APP_NAME } from "@/lib/brand";
import { applyNav, useNavPrefs } from "@/lib/prefs";
import { getTheme, isNeonNow, setTheme, THEME_EVENT, watchSystemTheme, type ThemeMode } from "@/lib/theme";
import { defaultTen, initXungHo, useXungHo, xhCall } from "@/lib/xung-ho";
import { Xh } from "./xh";
import { useAuth } from "./auth";
import { markEntered } from "./entry-redirect";
import { BackToTop, useScrolled } from "./scroll-chrome";
import { NotificationBell } from "./notification-bell";
import { Hotkeys } from "./hotkeys";
import { Button, Card, cx, Skeleton } from "./ui";
import { useMotionLevel } from "./ui/motion";

// Trang đăng nhập (kèm phần mở đầu chuyển động) chỉ tải khi chưa đăng nhập: người đã đăng nhập không phải tải phần mã này
// Thanh menu kiểu Dock + giọt nước (side-dock.tsx): chỉ tải trên máy có chuột
const DockFx = dynamic(() => import("./side-dock").then((m) => m.DockFx), { ssr: false });
const LoginForm = dynamic(() => import("./login-form").then((m) => m.LoginForm), { loading: () => <ShellSkeleton /> });

export const TEACHER_NAV = [
  { href: "/tong-quan", label: "Tổng quan", icon: Gauge },
  { href: "/", label: "Lớp học", icon: LayoutGrid },
  { href: "/lich", label: "Thời khoá biểu", icon: CalendarDays },
  { href: "/viec", label: "Việc của tôi", icon: ListTodo },
  { href: "/hoc-lieu", label: "Học liệu", icon: Library },
  { href: "/bo-mon", label: "Bộ môn", icon: Building2 },
  { href: "/tuong-tac", label: "Tương tác", icon: Presentation },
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
  // Xưng hô của người đang đăng nhập (lib/xung-ho.ts): đọc đúng tài khoản này, đổi tài khoản không lẫn
  useEffect(() => initXungHo(profile && profile.role !== "student" ? profile.id : null), [profile]);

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
            {adminOnly ? <><Xh cap /> dùng tài khoản quản trị để mở trang này.</> : "Nếu thầy/cô là giảng viên, hãy nhờ quản trị mời bằng đúng email này rồi đăng ký lại."}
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

/** Khung hiển thị (thanh bên + đầu trang + thanh dưới đáy) — tách riêng để dựng lại được không cần đăng nhập.
 *  26/12/2026 (giao diện mới): máy tính / máy tính bảng có thanh menu bên trái (thu gọn được), ô tìm nhanh Ctrl K;
 *  điện thoại giữ thanh trên gọn + thanh dưới đáy như cũ. */
export function ShellFrame({ nav, fullName, children }: { nav: NavItem[]; fullName?: string | null; children: ReactNode }) {
  // Đã vào app trong phiên này: bấm "Lớp học" về "/" thì không chuyển sang Tổng quan nữa (entry-redirect.tsx)
  useEffect(() => markEntered(), []);
  useEffect(() => watchSystemTheme(), []);
  const [rail, setRail] = useRail();
  const [palette, setPalette] = useState(false);
  const openPalette = useCallback(() => setPalette(true), []);
  // Giao diện Neon: lớp tương tác riêng (con trỏ, nghiêng thẻ, hiện dần), chỉ tải khi đang ở Neon
  const [neon, setNeon] = useState(false);
  useEffect(() => {
    const on = () => setNeon(isNeonNow());
    on();
    window.addEventListener(THEME_EVENT, on);
    return () => window.removeEventListener(THEME_EVENT, on);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // Máy tính: cuộn xuống thì thanh trên thu thành thanh nổi bo tròn, nền mờ (globals.css .app-header)
  const scrolled = useScrolled(12);
  const initials = (fullName ?? "").trim().split(/\s+/).slice(-2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "GV";
  return (
    <div className={cx("min-h-dvh md:pl-[4.5rem]", !rail && "xl:pl-64")}>
      {/* Thanh menu bên trái (từ 768px): đứng yên khi chuyển trang */}
      <aside
        style={{ viewTransitionName: "app-sidebar" }}
        aria-label="Menu chính"
        className={cx("fixed inset-y-0 left-0 z-40 hidden w-[4.5rem] flex-col border-r border-[var(--line)] bg-galaxy-900 py-3 md:flex", !rail && "xl:w-64")}
      >
        <Link href="/tong-quan" className={cx("mb-4 flex items-center gap-2.5 px-4 font-semibold whitespace-nowrap text-slate-50", !rail && "xl:px-5")}>
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#0f766e] text-[#fff] shadow-[0_6px_16px_-6px_rgb(15_118_110/0.7)]">
            <Sparkles size={17} aria-hidden />
          </span>
          <span className={cx("hidden text-[15px] tracking-tight", !rail && "xl:inline")}>{APP_NAME}</span>
        </Link>
        <div className="min-h-0 flex-1 overflow-y-auto px-3">
          <Suspense fallback={<SideNav nav={nav} path={null} rail={rail} />}>
            <ActiveSideNav nav={nav} rail={rail} />
          </Suspense>
        </div>
        <div className="space-y-1 border-t border-[var(--line)] px-3 pt-3">
          <ThemeButton rail={rail} />
          <Link href="/cai-dat" title="Cài đặt cá nhân" className={cx(sideItem, "text-slate-300 hover:bg-white/[0.05] hover:text-white")}>
            <Settings size={18} aria-hidden className="shrink-0" />
            <span className={labelCls(rail)}>Cài đặt</span>
          </Link>
          <button type="button" onClick={() => setRail(!rail)} title={rail ? "Mở rộng menu" : "Thu gọn menu"} aria-label={rail ? "Mở rộng menu" : "Thu gọn menu"}
            className={cx(sideItem, "hidden w-full text-slate-400 hover:bg-white/[0.05] hover:text-white xl:flex")}>
            {rail ? <PanelLeftOpen size={18} aria-hidden className="shrink-0" /> : <PanelLeftClose size={18} aria-hidden className="shrink-0" />}
            <span className={labelCls(rail)}>Thu gọn</span>
          </button>
          {/* Menu thu gọn (máy tính bảng, hoặc tự thu gọn): nút đăng xuất đứng riêng vì không còn chỗ cạnh tên */}
          <button type="button" onClick={() => sb().auth.signOut()} title="Đăng xuất" aria-label="Đăng xuất"
            className={cx(sideItem, "w-full text-slate-400 hover:bg-white/[0.05] hover:text-white", !rail && "xl:hidden")}>
            <LogOut size={18} aria-hidden className="shrink-0" />
          </button>
          <div className={cx("mt-2 flex items-center gap-2.5 rounded-xl px-2 py-2", !rail && "xl:px-2.5")}>
            <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] text-xs font-semibold text-[var(--accent)]">{initials}</span>
            <ProfileLabel fullName={fullName} className={cx("hidden min-w-0 flex-1", !rail && "xl:block")} />
            <button type="button" onClick={() => sb().auth.signOut()} aria-label="Đăng xuất" title="Đăng xuất"
              className={cx("hidden h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-white/[0.06] hover:text-white", !rail && "xl:grid")}>
              <LogOut size={16} aria-hidden />
            </button>
          </div>
        </div>
      </aside>

      {/* Thanh trên: điện thoại có logo + nút; máy tính chỉ có ô tìm nhanh + thông báo. Đứng yên khi chuyển trang. */}
      <header style={{ viewTransitionName: "app-header" }} data-scrolled={scrolled || undefined} className="app-header sticky top-0 z-30 border-b border-[var(--line)] bg-galaxy-950/90 pt-[env(safe-area-inset-top)] backdrop-blur-md max-md:bg-galaxy-900">
        <div className="app-header-bar mx-auto flex max-w-[1400px] items-center gap-2 py-1.5 pr-[max(0.75rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] md:px-6 md:py-2.5">
          <Link href="/tong-quan" className="flex shrink-0 items-center gap-2 font-semibold whitespace-nowrap text-slate-50 md:hidden">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-[#0f766e] text-[#fff]">
              <Sparkles size={16} aria-hidden />
            </span>
            <span>{APP_NAME}</span>
          </Link>
          <button type="button" onClick={() => setPalette(true)} aria-label="Tìm lớp, trang hoặc lệnh (Ctrl K)"
            className="tap ml-auto flex h-11 min-w-11 items-center justify-center gap-2.5 rounded-xl text-sm text-slate-400 hover:text-white md:mr-auto md:ml-0 md:h-10 md:w-full md:max-w-md md:justify-start md:border md:border-[var(--line)] md:bg-galaxy-900 md:px-3 md:hover:border-[var(--line-2)]">
            <Search size={17} aria-hidden className="shrink-0" />
            <span className="hidden md:inline">Tìm lớp, trang, lệnh…</span>
            <kbd className="ml-auto hidden rounded-md border border-[var(--line)] px-1.5 py-0.5 font-sans text-[11px] text-slate-400 md:inline">Ctrl K</kbd>
          </button>
          <div className="flex shrink-0 items-center gap-0.5 md:gap-1">
            <NotificationBell />
            <Link href="/cai-dat" aria-label="Cài đặt cá nhân" title="Cài đặt cá nhân" className="grid h-11 w-11 place-items-center rounded-xl text-slate-300 hover:bg-white/[0.07] hover:text-white md:hidden">
              <Settings size={18} aria-hidden />
            </Link>
            <button type="button" className="grid h-11 w-11 place-items-center rounded-xl text-slate-300 hover:bg-white/[0.07] hover:text-white md:hidden" onClick={() => sb().auth.signOut()} aria-label="Đăng xuất" title="Đăng xuất">
              <LogOut size={17} aria-hidden />
            </button>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-[1400px] pt-4 pr-[max(1rem,env(safe-area-inset-right))] pb-[calc(5.5rem+env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] md:px-6 md:pt-6 md:pb-8">
        {/* Chuyển trang (24/12/2026): bấm menu sang mục bên dưới thì nội dung trượt, ngược lại trượt về;
            link khác thì mờ dần + nổi lên. Trình duyệt chưa hỗ trợ View Transitions thì dùng hiệu ứng .page-enter như cũ. */}
        <ViewTransition
          enter={{ "nav-forward": "nav-forward", "nav-back": "nav-back", default: "page-fade" }}
          exit={{ "nav-forward": "nav-forward", "nav-back": "nav-back", default: "page-fade" }}
          default="none"
        >
          <div className="page-enter">{children}</div>
        </ViewTransition>
      </div>
      <BackToTop />
      {/* Điện thoại: thanh điều hướng dưới đáy, có chữ (dễ bấm bằng ngón cái) */}
      <Suspense fallback={<BottomNav nav={nav} path={null} />}>
        <ActiveBottomNav nav={nav} />
      </Suspense>
      {palette && <CommandPalette nav={nav} onClose={() => setPalette(false)} />}
      {neon && <NeonFx />}
      <Hotkeys onSearch={openPalette} />
    </div>
  );
}

// Ô lệnh Ctrl K: chỉ tải phần mã khi mở lần đầu
const CommandPalette = dynamic(() => import("./command-palette").then((m) => m.CommandPalette));
const NeonFx = dynamic(() => import("./neon-fx"), { ssr: false });

const RAIL_KEY = "so-lop:rail";
/** Thanh bên thu gọn (chỉ biểu tượng) hay mở rộng; lưu trên máy. Màn hình 768–1279px luôn thu gọn. */
function useRail(): [boolean, (v: boolean) => void] {
  const [rail, set] = useState(() => {
    try {
      return typeof window !== "undefined" && localStorage.getItem(RAIL_KEY) === "1";
    } catch {
      return false;
    }
  });
  return [
    rail,
    (v: boolean) => {
      set(v);
      try {
        if (v) localStorage.setItem(RAIL_KEY, "1");
        else localStorage.removeItem(RAIL_KEY);
      } catch {
        /* chế độ riêng tư */
      }
    },
  ];
}

const sideItem = "tap relative flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium whitespace-nowrap";
const labelCls = (rail: boolean) => cx("hidden truncate", !rail && "xl:inline");

/** Nút đổi nhanh giao diện ở thanh bên: Sáng → Tối → Neon → Sáng (31/12/2026 thêm Neon theo mẫu Cyber Neon thầy Kiên gửi). */
function ThemeButton({ rail }: { rail: boolean }) {
  const [mode, setMode] = useState<ThemeMode>(() => (typeof document === "undefined" ? "light" : getTheme()));
  const next: ThemeMode = mode === "light" ? "dark" : mode === "dark" ? "neon" : "light";
  const label = next === "light" ? "Giao diện sáng" : next === "dark" ? "Giao diện tối" : "Giao diện Neon";
  const Icon = next === "light" ? Sun : next === "dark" ? Moon : Sparkles;
  return (
    <button type="button" title={`Chuyển sang ${label.toLowerCase()}`} aria-label={`Chuyển sang ${label.toLowerCase()}`}
      onClick={() => { setTheme(next); setMode(next); }}
      className={cx(sideItem, "w-full text-slate-300 hover:bg-white/[0.05] hover:text-white")}>
      <Icon size={18} aria-hidden className="shrink-0" />
      <span className={labelCls(rail)}>{label}</span>
    </button>
  );
}

/** Thẻ tên dưới thanh bên: họ tên + cách gọi đã chọn ("cô Linh"), bấm vào mở Cài đặt → Xưng hô. */
function ProfileLabel({ fullName, className }: { fullName?: string | null; className?: string }) {
  const p = useXungHo();
  const ten = p.ten || defaultTen(fullName);
  return (
    <Link href="/cai-dat#xung-ho" className={cx("truncate leading-tight hover:underline", className)} title="Đổi xưng hô, tên gọi">
      <span className="block truncate text-sm text-slate-200">{fullName || "Giảng viên"}</span>
      <span className="block truncate text-[11px] text-slate-400">{p.xh ? xhCall({ xh: p.xh, ten }, true) : "Chọn xưng hô"}</span>
    </Link>
  );
}

function ActiveSideNav({ nav, rail }: { nav: NavItem[]; rail: boolean }) {
  return <SideNav nav={nav} path={usePathname()} rail={rail} />;
}

/** Menu dọc: mục đang mở có nền nhấn + vạch xanh bên trái, vạch trượt mượt sang mục mới (layoutId). */
function SideNav({ nav, path, rail }: { nav: NavItem[]; path: string | null; rail: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const fine = useFinePointer();
  return (
    <nav ref={ref} className="relative isolate flex flex-col gap-0.5">
      {fine && <DockFx navRef={ref} />}
      {nav.map(({ href, label, icon: Icon }) => {
        const active = isActive(href, path);
        return (
          <Link
            key={href}
            href={href}
            transitionTypes={navTypes(nav, href, path)}
            aria-current={active ? "page" : undefined}
            title={label}
            className={cx(sideItem, active ? "text-[var(--accent)]" : "text-slate-300 hover:bg-white/[0.05] hover:text-white")}
          >
            {active && (
              <motion.span layoutId="side-active" transition={{ type: "spring", stiffness: 520, damping: 40 }} aria-hidden
                className="side-active absolute inset-0 -z-10 rounded-xl bg-[var(--accent-soft)] before:absolute before:top-2 before:bottom-2 before:-left-3 before:w-[3px] before:rounded-r-full before:bg-[var(--accent)]" />
            )}
            <Icon size={18} aria-hidden className="dock-icon shrink-0" />
            <span data-dock-label className={labelCls(rail)}>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** Máy có chuột (không phải màn hình cảm ứng): theo dõi cả khi cắm / rút chuột. */
function useFinePointer() {
  const [fine, setFine] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(hover: hover) and (pointer: fine)");
    const on = () => setFine(q.matches);
    on();
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return fine;
}

export type NavItem = (typeof TEACHER_NAV)[number] | { href: string; label: string; icon: typeof ShieldCheck };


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
  // 02/01/2027 (thầy Kiên: "Làm trên điện thoại luôn"): chạm mục nào thì khối màu trượt mềm sang ngay mục đó
  // (chưa chờ trang mới tải xong), giãn ra rồi tròn lại như giọt nước; biểu tượng nảy lên rồi về cỡ cũ.
  const { still } = useMotionLevel();
  const [tapped, setTapped] = useState<{ href: string; from: string | null } | null>(null);
  const shown = tapped && tapped.from === path ? tapped.href : null;
  const main = nav.length > BOTTOM_MAX + 1 ? nav.slice(0, BOTTOM_MAX) : nav;
  const rest = nav.length > BOTTOM_MAX + 1 ? nav.slice(BOTTOM_MAX) : [];
  const restActive = rest.some((n) => isActive(n.href, path));
  const short = (label: string) => (label === "Thời khoá biểu" ? "Lịch dạy" : label === "Việc của tôi" ? "Việc" : label);
  const item = "flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 pt-1.5 pb-1 text-[11px] leading-4 font-medium whitespace-nowrap";
  const pill = "relative isolate grid h-7 w-12 place-items-center rounded-full";
  const blob = (on: boolean) =>
    on &&
    (still ? (
      <span aria-hidden className="absolute inset-0 -z-10 rounded-full bg-[var(--accent-soft)]" />
    ) : (
      <motion.span layoutId="bottom-active" transition={{ type: "spring", stiffness: 420, damping: 32, mass: 0.8 }} aria-hidden className="absolute inset-0 -z-10">
        <span className="tab-blob block h-full w-full rounded-full bg-[var(--accent-soft)]" />
      </motion.span>
    ));
  // Nảy biểu tượng ngay lúc chạm (không chờ điều hướng)
  const pop = (e: ReactPointerEvent<HTMLElement>) => {
    if (still) return;
    const icon = e.currentTarget.querySelector<HTMLElement>(".tab-icon");
    if (!icon) return;
    icon.classList.remove("tab-pop");
    icon.getBoundingClientRect();
    icon.classList.add("tab-pop");
  };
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
                  className={cx("flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl text-xs font-medium", active ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "text-slate-200 active:bg-white/[0.06]")}>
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
            const lit = shown ? shown === href : active && !more;
            return (
              <Link
                key={href}
                href={href}
                onPointerDown={pop}
                onClick={() => { setMore(false); if (!active) setTapped({ href, from: path }); }}
                transitionTypes={navTypes(nav, href, path)}
                aria-current={active ? "page" : undefined}
                className={cx(item, lit ? "text-[var(--accent)]" : "text-slate-400 active:text-white")}
              >
                <span className={pill}>
                  {blob(lit)}
                  <Icon size={18} aria-hidden className="tab-icon" />
                </span>
                {short(label)}
              </Link>
            );
          })}
          {rest.length > 0 && (
            <button type="button" onPointerDown={pop} onClick={() => setMore((v) => !v)} aria-expanded={more} aria-haspopup="menu"
              className={cx(item, (restActive && !shown) || more ? "text-[var(--accent)]" : "text-slate-400")}>
              <span className={pill}>
                {blob(((restActive && !shown) || more))}
                <MoreHorizontal size={18} aria-hidden className="tab-icon" />
              </span>
              Thêm
            </button>
          )}
        </div>
      </nav>
    </>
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
