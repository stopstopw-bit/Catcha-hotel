import { NextRequest, NextResponse } from "next/server";
import { verifyCronSecret } from "@/lib/cron-auth";
import { bangkokNowTime, bangkokToday } from "@/lib/bangkok-date";
import { runCustomCardSchedule } from "@/lib/custom-cards-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Cron ทุกชั่วโมง — ส่งการ์ดที่ร้านสร้างเอง (ปรับแต่งการ์ด LINE › การ์ดที่สร้างเอง)
 * ตามที่ร้านตั้งว่า "กี่วันก่อน/หลังนัด กี่โมง" (รอบที่พลาด รอบถัดไปของวันเดียวกันส่งตาม) · ไม่มีการ์ดตั้งเวลาไว้ = ไม่ทำอะไร
 * ทดสอบเอง: ?hour=10 = ทำเหมือนตอนนี้ 10:xx น. · ?dry=1 = แค่ดูว่าจะส่งใคร ไม่ส่งจริง
 */
export async function GET(req: NextRequest) {
  const denied = verifyCronSecret(req);
  if (denied) return denied;
  const today = bangkokToday();
  const q = req.nextUrl.searchParams.get("hour");
  const hour = q != null && /^\d{1,2}$/.test(q) ? Number(q) : Number(bangkokNowTime().slice(0, 2));
  try {
    const result = await runCustomCardSchedule(today, hour, { dry: req.nextUrl.searchParams.get("dry") === "1" });
    return NextResponse.json({ ok: true, today, hour, ...result });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
