/**
 * ใบเช็กลิสต์ดูแลน้องรายวัน (พิมพ์ติดหน้าห้อง) — โครงที่ร้านตั้งเองได้ทั้งหมดในหลังบ้าน
 * หน้า: หลังบ้าน › ตารางนัด › พิมพ์เช็กลิสต์ดูแล (/admin/schedule/care-sheet) › ตั้งค่าแบบฟอร์ม
 * เก็บใน site_config.careSheet (ไม่ต้องแก้ฐานข้อมูล) · ไฟล์นี้ใช้ได้ทั้งฝั่งหน้าเว็บและเซิร์ฟเวอร์
 */

export type CareSheetMeal = { label: string; time?: string };

export type CareSheetConfig = {
  /** หัวตาราง */
  title?: string;
  /** มื้ออาหาร (ช่องติ๊กต่อวัน) — เรียงตามที่ใส่ */
  meals?: CareSheetMeal[];
  /** ช่องอาหารแยกรายตัว (ไม่ติ๊ก = บ้านเดียวกันติ๊กรวม) */
  mealsPerCat?: boolean;
  /** รอบเช็กขับถ่าย เช่น เช้า / เย็น */
  toiletSlots?: string[];
  trackPoop?: boolean;
  trackPee?: boolean;
  /** น้องที่ลูกค้าแจ้งว่ามียา/โรคประจำตัว → เพิ่มช่อง "ยา" ให้น้องตัวนั้น */
  medColumn?: boolean;
  /** ช่องติ๊กเพิ่มต่อตัวทุกวัน เช่น หยอดหู (ร้านพิมพ์เอง) */
  extraColumns?: string[];
  /** ตารางย่อยดูแลขนและตา — แต่ละวันมีช่องตามรายการนี้ */
  groomItems?: string[];
  showGroomTable?: boolean;
  showPhotos?: boolean;
  /** กล่องสรุปคำตอบลูกค้า (อาหาร / การดูแล / สุขภาพ) */
  showSummary?: boolean;
  /** จำนวนบรรทัดบันทึกเพิ่มเติม */
  noteLines?: number;
  /** ข้อความท้ายใบ เช่น ของแถมที่ให้ในห้อง */
  footer?: string;
};

export const CARE_SHEET_DEFAULTS: Required<CareSheetConfig> = {
  title: "เช็กลิสต์ดูแลรายวัน",
  meals: [
    { label: "มื้อเช้า", time: "08:00" },
    { label: "มื้อเที่ยง", time: "12:00" },
    { label: "มื้อเย็น", time: "18:00" },
  ],
  mealsPerCat: false,
  toiletSlots: ["เช้า", "เย็น"],
  trackPoop: true,
  trackPee: true,
  medColumn: true,
  extraColumns: [],
  groomItems: ["หวีขน", "เช็ดตา"],
  showGroomTable: true,
  showPhotos: true,
  showSummary: true,
  noteLines: 2,
  footer: "",
};

const cleanList = (v: unknown): string[] =>
  Array.isArray(v) ? v.map((s) => String(s ?? "").trim()).filter(Boolean) : [];

/** รวมค่าเริ่มต้นกับที่ร้านตั้งไว้ */
export function resolveCareSheet(c?: CareSheetConfig | null): Required<CareSheetConfig> {
  const d = CARE_SHEET_DEFAULTS;
  const meals = Array.isArray(c?.meals)
    ? c!.meals!.map((m) => ({ label: String(m?.label ?? "").trim(), time: String(m?.time ?? "").trim() })).filter((m) => m.label)
    : d.meals;
  const bool = (v: unknown, def: boolean) => (typeof v === "boolean" ? v : def);
  return {
    title: c?.title?.trim() || d.title,
    meals,
    mealsPerCat: bool(c?.mealsPerCat, d.mealsPerCat),
    toiletSlots: Array.isArray(c?.toiletSlots) ? cleanList(c!.toiletSlots) : d.toiletSlots,
    trackPoop: bool(c?.trackPoop, d.trackPoop),
    trackPee: bool(c?.trackPee, d.trackPee),
    medColumn: bool(c?.medColumn, d.medColumn),
    extraColumns: Array.isArray(c?.extraColumns) ? cleanList(c!.extraColumns) : d.extraColumns,
    groomItems: Array.isArray(c?.groomItems) ? cleanList(c!.groomItems) : d.groomItems,
    showGroomTable: bool(c?.showGroomTable, d.showGroomTable),
    showPhotos: bool(c?.showPhotos, d.showPhotos),
    showSummary: bool(c?.showSummary, d.showSummary),
    noteLines: Math.max(0, Math.min(8, Number.isFinite(Number(c?.noteLines)) ? Math.round(Number(c?.noteLines)) : d.noteLines)),
    footer: typeof c?.footer === "string" ? c.footer : d.footer,
  };
}

/** สรุปคำตอบ 1 หัวข้อ เช่น "อาหาร" → ["Royal Canin เปียก + เม็ด", "เช้า เที่ยง เย็น มื้อละ 1/4"] */
export type CareSheetSection = { title: string; lines: string[] };

export type CareSheetCat = {
  name: string;
  photo?: string;
  /** ลูกค้าแจ้งว่ามียา/โรคประจำตัว */
  hasMeds: boolean;
  sections: CareSheetSection[];
};

export type CareSheet = {
  /** บ้าน + รอบเข้าพัก */
  key: string;
  customerName: string;
  room?: string;
  checkin: string;
  checkout: string;
  pickupTime?: string;
  cats: CareSheetCat[];
  /** แถบเหลืองด้านบน — เรื่องที่ต้องระวังที่สุด */
  alerts: string[];
  /** วันอาบน้ำก่อนกลับ (ถ้ามี) */
  bathDate?: string;
  /** สรุปที่ AI ย่อให้ (ถ้ากดย่อ) — แทน sections ทั้งบ้าน */
  aiSummary?: CareSheetSection[];
};

/** วันที่ทุกวันตั้งแต่เข้าจนออก (รวมวันออก) */
export function stayDays(checkin: string, checkout: string): string[] {
  const out: string[] = [];
  const start = Date.parse(`${checkin}T12:00:00Z`);
  const end = Date.parse(`${(checkout || checkin)}T12:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return [checkin];
  for (let t = start; t <= end && out.length < 62; t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}
