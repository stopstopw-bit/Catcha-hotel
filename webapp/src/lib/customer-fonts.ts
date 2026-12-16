/**
 * ฟอนต์/ขนาด/สีตัวหนังสือหน้าลูกค้า (/app) ที่ร้านเลือกเองได้ใน ตั้งค่า › ร้าน
 * ไม่ตั้ง = ใช้ค่าเดิมของระบบ (IBM Plex Sans Thai Looped, ขนาด 100%, สีเดิม)
 */
export type CustomerTextConfig = {
  /** ชื่อฟอนต์ Google Fonts จาก CUSTOMER_FONTS — ว่าง = ค่าเริ่มต้น */
  font?: string;
  /** ขนาดตัวหนังสือเป็น % (90–130) — ว่าง = 100 */
  size?: number;
  /** สีตัวหนังสือหลัก (#rrggbb) — ว่าง = สีเดิม */
  color?: string;
};

export const CUSTOMER_FONTS: { name: string; note: string }[] = [
  { name: "IBM Plex Sans Thai Looped", note: "ค่าเริ่มต้น · มีหัว อ่านง่าย" },
  { name: "Noto Sans Thai Looped", note: "มีหัว · เรียบ" },
  { name: "Sarabun", note: "มีหัว · ทางการ" },
  { name: "Krub", note: "มีหัว · นุ่มนวล" },
  { name: "Mali", note: "มีหัว · น่ารัก ลายมือ" },
  { name: "Niramit", note: "มีหัว · โปร่ง" },
  { name: "Itim", note: "ลายมือ · น่ารัก" },
  { name: "Mitr", note: "ไม่มีหัว · กลมมน" },
  { name: "Prompt", note: "ไม่มีหัว · ทันสมัย" },
  { name: "Kanit", note: "ไม่มีหัว · หนาชัด" },
  { name: "K2D", note: "ไม่มีหัว · สะอาดตา" },
  { name: "Bai Jamjuree", note: "ไม่มีหัว · เรียบหรู" },
];

export const DEFAULT_CUSTOMER_FONT = CUSTOMER_FONTS[0].name;

/** ลิงก์ Google Fonts ของฟอนต์ที่เลือก (null = ใช้ฟอนต์เดิมที่โหลดไว้แล้ว) */
export function customerFontHref(font?: string): string | null {
  if (!font || font === DEFAULT_CUSTOMER_FONT) return null;
  if (!CUSTOMER_FONTS.some((f) => f.name === font)) return null;
  const fam = font.replace(/ /g, "+");
  return `https://fonts.googleapis.com/css2?family=${fam}:wght@400;500;600;700&display=swap`;
}

export function clampCustomerSize(n?: number): number {
  if (!n || !Number.isFinite(n)) return 100;
  return Math.min(130, Math.max(90, Math.round(n)));
}

export function validCustomerColor(c?: string): string | null {
  return c && /^#[0-9a-fA-F]{6}$/.test(c) ? c : null;
}
