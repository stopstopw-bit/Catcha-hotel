import { NextRequest, NextResponse } from "next/server";
import { generateAiText } from "@/lib/ai-text";
import { bangkokToday } from "@/lib/bangkok-date";
import { buildCareSheets } from "@/lib/care-sheet-server";
import { getSiteConfig } from "@/lib/config-store";
import { resolveCareSheet, type CareCol, type CareSheetSection } from "@/lib/care-sheet";

export const dynamic = "force-dynamic";

/**
 * ใบเช็กลิสต์ดูแลน้องรายวัน (หลังบ้าน › ตารางนัด › พิมพ์เช็กลิสต์ดูแล)
 * มีข้อมูลสุขภาพน้อง จึงอยู่ใต้ /api/admin (middleware บังคับล็อกอินหลังบ้าน)
 *   GET  ?date=YYYY-MM-DD → ทุกบ้านที่พักอยู่วันนั้น
 *   POST { date, key }   → ให้ AI อ่านคำตอบลูกค้าของบ้านนั้น ย่อให้สั้น + จัดช่องติ๊กของแต่ละตัว (ไม่บันทึก แค่ใช้พิมพ์)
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
- cats: ช่องติ๊กรายวันของแต่ละตัว จัดตามคำตอบจริงของตัวนั้น (แต่ละบ้านไม่เหมือนกัน)
  meals = ช่องให้อาหาร เรียงตามเวลา ชื่อสั้นไม่เกิน 12 ตัวอักษร เช่น "เม็ดบุฟเฟต์" "เม็ดเช้า" "เปียกเย็น" "ป้อนบาร์ฟเย็น" "มื้อเที่ยง" ใส่ time เฉพาะเวลาที่ลูกค้าบอก หรือเวลามาตรฐานของร้านตามช่วงที่ให้ไว้ ไม่รู้ให้เว้น
  care = ช่องดูแลเพิ่มที่ลูกค้าขอหรือจำเป็น เช่น "ยาเย็น" "หยอดหู" "ขนม" "ส่งรูปเย็น" (ไม่ต้องใส่อึ/ฉี่ ระบบใส่ให้เอง)
- groomItems: ช่องตารางดูแลขนและตา เช่น ["หวีขน","เช็ดตา"] เฉพาะเมื่อลูกค้าขอ ไม่มีให้เป็น []
ตอบเป็น JSON อย่างเดียว ไม่มีข้อความอื่น รูปแบบ:
{"alerts":["..."],"sections":[{"title":"อาหาร","lines":["..."]}],"cats":[{"name":"ชื่อน้อง","meals":[{"label":"เม็ดเช้า","time":"08:00"}],"care":[{"label":"ยาเย็น"}]}],"groomItems":[]}`;

type AiCat = { name: string; meals: CareCol[]; care: CareCol[] };
const cleanCols = (v: unknown): CareCol[] =>
  Array.isArray(v)
    ? v
        .map((c) => ({
          label: String((c as CareCol)?.label ?? c ?? "").trim().slice(0, 16),
          time: /^\d{1,2}[:.]\d{2}$/.test(String((c as CareCol)?.time ?? "").trim()) ? String((c as CareCol).time).trim() : undefined,
        }))
        .filter((c) => c.label)
        .slice(0, 8)
    : [];

function parseJson(
  text: string,
  names: string[]
): { alerts: string[]; sections: CareSheetSection[]; cats: AiCat[]; groomItems?: string[] } | null {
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
    const cats: AiCat[] = Array.isArray(v.cats)
      ? v.cats
          .map((c: { name?: unknown; meals?: unknown; care?: unknown }) => ({
            name: String(c?.name ?? "").trim(),
            meals: cleanCols(c?.meals),
            care: cleanCols(c?.care),
          }))
          .filter((c: AiCat) => names.includes(c.name) && c.meals.length)
      : [];
    const groomItems = Array.isArray(v.groomItems)
      ? v.groomItems.map((g: unknown) => String(g).trim().slice(0, 12)).filter(Boolean).slice(0, 4)
      : undefined;
    // ช่องต้องครบทุกตัว ไม่งั้นใช้ที่ระบบจัดไว้
    return sections.length
      ? { alerts, sections, cats: cats.length === names.length ? cats : [], groomItems }
      : null;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const date = dateOf(body.date);
  const [sheets, cfg] = await Promise.all([buildCareSheets(date), getSiteConfig()]);
  const found = sheets.find((x) => x.sheet.key === body.key);
  const sheetCfg = resolveCareSheet(cfg.careSheet);
  if (!found) return NextResponse.json({ error: "ไม่พบบ้านนี้ในวันที่เลือก" }, { status: 404 });

  const prompt = [
    `น้อง ${found.sheet.cats.length} ตัว: ${found.sheet.cats.map((c) => c.name).join(", ")}`,
    `เรื่องที่ระบบเตือนไว้แล้ว: ${found.sheet.alerts.join(" / ") || "-"}`,
    `เวลามาตรฐานของร้าน: ${sheetCfg.meals.map((m) => `${m.label}${m.time ? ` ${m.time}` : ""}`).join(", ") || "-"}`,
    "คำตอบแบบสอบถามของแต่ละตัว (key: food=อาหาร meals=มื้อ/ปริมาณ snacks=ขนม likes=ชอบ dislikes=ไม่ชอบ note=ฝากดูแล medical/registerMedical=โรคประจำตัวและยา allergy=แพ้ seizure=ประวัติชัก vaccinated=วัคซีน staffNote=โน้ตร้าน):",
    JSON.stringify(found.raw),
  ].join("\n");

  try {
    const ai = await generateAiText({ system: SYSTEM, prompt, maxTokens: 1400, temperature: 0.3, fast: true });
    if (!ai) return NextResponse.json({ error: "ยังไม่ได้ใส่คีย์ AI ในระบบ — ใช้สรุปอัตโนมัติแทนได้" }, { status: 400 });
    const parsed = parseJson(ai.text, found.sheet.cats.map((c) => c.name));
    if (!parsed) return NextResponse.json({ error: "AI ตอบกลับมาอ่านไม่ได้ ลองกดใหม่อีกครั้ง" }, { status: 502 });
    return NextResponse.json({ ...parsed, ai: ai.provider });
  } catch (e) {
    console.error("[care-sheet] AI error:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "AI ไม่ตอบ ลองใหม่อีกครั้ง" }, { status: 502 });
  }
}
