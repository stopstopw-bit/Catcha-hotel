"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { LocaleProvider } from "@/components/LocaleProvider";
import { ConfigProvider, useConfig } from "@/components/ConfigProvider";
import { Logo } from "@/components/Logo";
import { HeaderBand } from "@/components/HeaderBand";
import {
  AdminBottomBar,
  AdminNav,
  AdminSidebar,
  getAllowedMenus,
  isPathAllowed,
} from "@/components/AdminNav";
import { Toaster } from "@/components/Toast";
import { Icon } from "@/components/Icon";
import { disabledFeatureForAdminPath } from "@/lib/features";

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

function LogoutButton({ onClick, subtle }: { onClick: () => void; subtle?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="ออกจากระบบ"
      className={`flex h-10 w-10 items-center justify-center rounded-full text-catcha-chocolate ${
        subtle ? "bg-paper" : "bg-card/70 shadow-catcha-sm backdrop-blur"
      }`}
    >
      <Icon name="logout" size={19} />
    </button>
  );
}

function AdminShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [ok, setOk] = useState(false);
  const [connFail, setConnFail] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // ร้านปิดฟีเจอร์นี้ในตั้งค่า (เปิด/ปิดฟีเจอร์) — เปิดลิงก์ตรงมาก็เด้งกลับหน้าหลัก
  const { config, loading: configLoading } = useConfig();
  const featureBlocked = !configLoading && Boolean(disabledFeatureForAdminPath(config, pathname));
  useEffect(() => {
    if (featureBlocked) router.replace("/admin");
  }, [featureBlocked, router]);

  // เปลี่ยนเมนู → เริ่มหน้าใหม่ที่บนสุด (เมื่อก่อนค้างตำแหน่งเลื่อนของหน้าเดิม)
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  useEffect(() => {
    if (pathname === "/admin/login") {
      setOk(true);
      return;
    }
    // สิทธิ์จริงถูกตรวจที่ middleware แล้ว (คุกกี้เซ็นชื่อ) — ตรงนี้แค่ยืนยันกับเซิร์ฟเวอร์
    // ว่ายังล็อกอินอยู่ไหม แล้วซิงก์บทบาท/เมนูให้ตรงกับของจริง
    let alive = true;
    (async () => {
      // เน็ตกระตุก/เซิร์ฟเวอร์ตอบช้า ≠ หมดเวลาล็อกอิน — ลองใหม่ก่อน (เมื่อก่อนเด้งไปหน้าล็อกอิน
      // หรือค้างจอว่างจนต้องรีเฟรช) เด้งออกเฉพาะเมื่อเซิร์ฟเวอร์ตอบชัด ๆ ว่า 401
      let res: Response | null = null;
      for (let attempt = 0; attempt < 3 && alive; attempt++) {
        if (attempt) await new Promise((r) => setTimeout(r, 1500 * attempt));
        res = await fetch("/api/auth/login", { cache: "no-store" }).catch(() => null);
        if (res && (res.ok || res.status === 401)) break;
      }
      if (!alive) return;
      if (res?.status === 401) {
        sessionStorage.removeItem("catcha-role");
        sessionStorage.removeItem("catcha-menus");
        router.replace(`/admin/login?next=${encodeURIComponent(pathname)}`);
        return;
      }
      const me = res?.ok ? await res.json().catch(() => null) : null;
      if (!alive) return;
      if (!me?.ok) {
        // เช็คกับเซิร์ฟเวอร์ไม่ได้ แต่ middleware ตรวจคุกกี้ให้แล้วตอนเปิดหน้า — แสดงหน้าไปก่อนด้วยสิทธิ์ที่จำไว้
        // ดีกว่าค้างจอว่าง (คำขอข้อมูลของหน้ายังถูกตรวจสิทธิ์ที่เซิร์ฟเวอร์ทุกครั้ง)
        if (sessionStorage.getItem("catcha-role") && isPathAllowed(pathname, getAllowedMenus())) setOk(true);
        else setConnFail(true);
        return;
      }
      sessionStorage.setItem("catcha-role", me.role);
      sessionStorage.setItem("catcha-staff-name", me.name || "พนักงาน");
      if (me.role === "staff") {
        sessionStorage.setItem("catcha-menus", JSON.stringify(me.menus || []));
      } else {
        sessionStorage.removeItem("catcha-menus");
      }
      // พนักงาน — เข้าได้เฉพาะเมนูที่เจ้าของอนุญาต ถ้าหลุดมาหน้าอื่นเด้งกลับเมนูแรกที่มีสิทธิ์
      const allowed = getAllowedMenus();
      if (!isPathAllowed(pathname, allowed)) {
        router.replace(allowed && allowed[0] ? allowed[0] : "/admin/login");
        return;
      }
      setOk(true);
      // อัปเดตฐานข้อมูลอัตโนมัติครั้งเดียวต่อ session (idempotent, ไม่บล็อก UI)
      if (!sessionStorage.getItem("catcha-migrated")) {
        sessionStorage.setItem("catcha-migrated", "1");
        fetch("/api/admin/migrate?auto=1", { method: "POST" }).catch(() => {});
      }
    })();
    return () => {
      alive = false;
    };
  }, [pathname, router]);

  if (connFail && !ok) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-lg">
          <p className="text-sm font-bold text-catcha-chocolate">เชื่อมต่อระบบไม่ได้ชั่วคราว — ตรวจสอบเน็ตแล้วลองใหม่</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 w-full rounded-xl bg-catcha-chocolate py-2.5 text-sm font-extrabold text-white"
          >
            🔄 โหลดใหม่
          </button>
        </div>
      </div>
    );
  }
  if (!ok || featureBlocked) return null;

  if (pathname === "/admin/login") {
    return <>{children}</>;
  }

  const logout = async () => {
    // ต้องล้างคุกกี้ที่เซิร์ฟเวอร์ด้วย ไม่ใช่แค่ล้างใน sessionStorage
    await fetch("/api/auth/login", { method: "DELETE" }).catch(() => {});
    sessionStorage.clear();
    router.push("/admin/login");
  };

  // แดชบอร์ด: แถบหัวสูง ให้การ์ดสรุปเกยขึ้นไป · หน้าอื่นมีหัวข้อของตัวเองอยู่แล้ว ใช้แถบหัวแบบเตี้ย
  const isDashboard = pathname === "/admin";

  return (
    <div className="min-h-screen bg-catcha-gradient pb-[calc(7.5rem+env(safe-area-inset-bottom))] lg:pb-0">
      <Toaster />
      {isDashboard ? (
        <header className="print:hidden">
          <HeaderBand className="pb-12 lg:pb-14">
            <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 pb-1 pt-5 lg:max-w-6xl lg:px-6 lg:pt-6">
              <Logo size={46} />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-catcha-chocolate/60">
                  {greeting()}
                </p>
                <p className="truncate text-xl font-extrabold text-catcha-chocolate lg:text-2xl">
                  CatCha Hotel
                </p>
                <p className="truncate text-[11px] font-bold text-catcha-chocolate/70">
                  {new Date().toLocaleDateString("th-TH", {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </p>
              </div>
              <LogoutButton onClick={logout} />
            </div>
          </HeaderBand>
        </header>
      ) : (
        <header className="sticky top-0 z-30 border-b border-catcha-line/70 bg-cream/85 backdrop-blur-md print:hidden">
          <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-2.5 lg:max-w-6xl lg:px-6">
            <Logo size={34} />
            <div className="min-w-0 flex-1 leading-tight">
              {/* ชื่อหน้าอยู่ที่หัวของแต่ละหน้าแล้ว แถบนี้จึงแสดงแค่ชื่อร้าน ไม่ให้หัวซ้ำสองชั้น */}
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-latte-deep">Back office</p>
              <p className="truncate text-sm font-extrabold text-catcha-chocolate">CatCha Hotel</p>
            </div>
            <LogoutButton onClick={logout} subtle />
          </div>
        </header>
      )}
      <AdminNav menuOpen={menuOpen} setMenuOpen={setMenuOpen} />
      <div className={`mx-auto max-w-3xl ${isDashboard ? "-mt-8" : "mt-4 lg:mt-6"} px-4 lg:grid lg:max-w-6xl lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-6 lg:px-6`}>
        <aside className="print:hidden">
          <AdminSidebar />
        </aside>
        <main className="relative min-w-0 rounded-t-catcha pb-5 lg:pb-8">{children}</main>
      </div>
      <AdminBottomBar menuOpen={menuOpen} onMenu={() => setMenuOpen(!menuOpen)} />
    </div>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <LocaleProvider>
      <ConfigProvider>
        <AdminShell>{children}</AdminShell>
      </ConfigProvider>
    </LocaleProvider>
  );
}
