import { NextRequest, NextResponse } from "next/server";
import { generateAiText } from "@/lib/ai-text";
import { bangkokToday } from "@/lib/bangkok-date";
import { buildCareSheets } from "@/lib/care-sheet-server";
import type { CareSheetSection } from "@/lib/care-sheet";

export const dynamic = "force-dynamic";

/**
 * ใบเช็กลิสต์ดูแลน้องรายวัน (หลังบ้าน › ตารางนัด › พิมพ์เช็กลิสต์ดูแล)
 * มีข้อมูลสุขภาพน้อง จึงอยู่ใต้ /api/admin (middleware บังคับล็อกอินหลังบ้าน)
 *   GET  ?date=YYYY-MM-DD → ทุกบ้านที่พักอยู่วันนั้น
 *   POST { date, key }   → ให้ AI ย่อคำตอบลูกค้าของบ้านนั้นให้สั้นกระชับ (ไม่บันทึก แค่ใช้พิมพ์)
 */
const dateOf = (q: unknown) => {
  const s = String(q || "");
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : bangkokToday();
};

export async function GET(req: NextRequest) {
  const date = dateOf(req.nextUrl.searchParams.get("date"));
  const sheets = (await buildCareSheets(date)).map((x) => x.sheet);
  return NextResponse.json({ date, sheets });
}

const SYSTEM = `คุณเป็นผู้ช่วยโรงแรมแมว ย่อคำตอบแบบสอบถามของเจ้าของแมว ให้พนักงานอ่านบนใบเช็กลิสต์ที่ติดหน้าห้อง
กติกา:
- ภาษาไทย สั้น กระชับ แต่ละบรรทัดไม่เกิน 70 ตัวอักษร คั่นเรื่องย่อยด้วย " | "
- ใช้เฉพาะข้อมูลที่ให้มา ห้ามแต่งเพิ่ม ห้ามเดาปริมาณ/เวลา/ชื่อยา ถ้าคำตอบกำกวม (เช่น ไม่บอกหน่วย) ให้เขียนว่า "ยืนยันกับลูกค้าก่อน"
- ห้ามแนะนำยาหรือการรักษาเอง
- alerts = เรื่องที่พนักงานต้องระวังที่สุด (ยา เวลาให้ยา แพ้ ชัก ดุ เข้ากับตัวอื่นไม่ได้ วัคซีนไม่ครบ) ไม่เกิน 3 ข้อ ไม่มีให้เป็น []
- sections: หัวข้อ "อาหาร" "การดูแล" "สุขภาพที่ลูกค้าแจ้ง" ถ้ามีหลายตัวให้ขึ้นต้นหัวข้อด้วยชื่อน้อง เช่น "ถั่ว · อาหาร" หรือรวมเป็น "อาหารของทั้ง 3 ตัว" ถ้าเหมือนกัน
ตอบเป็น JSON อย่างเดียว ไม่มีข้อความอื่น รูปแบบ:
{"alerts":["..."],"sections":[{"title":"อาหาร","lines":["..."]}]}`;

function parseJson(text: string): { alerts: string[]; sections: CareSheetSection[] } | null {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const v = JSON.parse(m[0]);
    const alerts = Array.isArray(v.alerts) ? v.alerts.map((s: unknown) => String(s).trim()).filter(Boolean).slice(0, 5) : [];
    const sections: CareSheetSection[] = Array.isArray(v.sections)
      ? v.sections
          .map((s: { title?: unknown; lines?: unknown }) => ({
            title: String(s?.title ?? "").trim(),
            lines: Array.isArray(s?.lines) ? s.lines.map((l: unknown) => String(l).trim()).filter(Boolean).slice(0, 4) : [],
          }))
          .filter((s: CareSheetSection) => s.title && s.lines.length)
          .slice(0, 12)
      : [];
    return sections.length ? { alerts, sections } : null;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const date = dateOf(body.date);
  const found = (await buildCareSheets(date)).find((x) => x.sheet.key === body.key);
  if (!found) return NextResponse.json({ error: "ไม่พบบ้านนี้ในวันที่เลือก" }, { status: 404 });

  const prompt = [
    `น้อง ${found.sheet.cats.length} ตัว: ${found.sheet.cats.map((c) => c.name).join(", ")}`,
    `เรื่องที่ระบบเตือนไว้แล้ว: ${found.sheet.alerts.join(" / ") || "-"}`,
    "คำตอบแบบสอบถามของแต่ละตัว (key: food=อาหาร meals=มื้อ/ปริมาณ snacks=ขนม likes=ชอบ dislikes=ไม่ชอบ note=ฝากดูแล medical/registerMedical=โรคประจำตัวและยา allergy=แพ้ seizure=ประวัติชัก vaccinated=วัคซีน staffNote=โน้ตร้าน):",
    JSON.stringify(found.raw),
  ].join("\n");

  try {
    const ai = await generateAiText({ system: SYSTEM, prompt, maxTokens: 900, temperature: 0.3, fast: true });
    if (!ai) return NextResponse.json({ error: "ยังไม่ได้ใส่คีย์ AI ในระบบ — ใช้สรุปอัตโนมัติแทนได้" }, { status: 400 });
    const parsed = parseJson(ai.text);
    if (!parsed) return NextResponse.json({ error: "AI ตอบกลับมาอ่านไม่ได้ ลองกดใหม่อีกครั้ง" }, { status: 502 });
    return NextResponse.json({ ...parsed, ai: ai.provider });
  } catch (e) {
    console.error("[care-sheet] AI error:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "AI ไม่ตอบ ลองใหม่อีกครั้ง" }, { status: 502 });
  }
}
