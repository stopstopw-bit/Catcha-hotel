/**
 * รูปที่ส่งไปพร้อมการ์ดขอแบบสอบถามทาง LINE
 * - stayCard: ส่งเมื่อการ์ดขอ "ข้อมูลก่อนเข้าพัก" (นัดเข้าพักเท่านั้น)
 * - stayBathCard: แทน stayCard เมื่อนัดเข้าพักนั้นมีอาบน้ำก่อนกลับบ้าน (ฟอร์มรวมเข้าพัก + อาบน้ำ) — รูปเดียวชุดเดียว
 * - groomCard: ส่งเมื่อการ์ดขอ "ประวัติก่อนอาบน้ำ" (นัดอาบน้ำเท่านั้น)
 * ลูกค้าที่ตอบแบบสอบถามนั้นแล้วจะไม่ถูกขอซ้ำ จึงไม่ได้รูปซ้ำ
 * ร้านเปลี่ยน/ลบรูปได้ที่หลังบ้าน › การ์ด & ฟอร์ม › การ์ดรวมขอข้อมูล (config.formPosters.stayCard / groomCard)
 */
import { getAppUrl } from "@/lib/app-url";
import { resolveFormPosters, type FormPostersConfig } from "@/lib/form-posters";

/** LINE ส่งได้ 5 ข้อความต่อครั้ง — รูปไม่ควรแย่งที่การ์ด (ต่อแบบสอบถาม) */
export const MAX_INTAKE_CARD_IMAGES = 2;

function absolute(src: string): string | null {
  const s = src.trim();
  if (/^https:\/\//i.test(s)) return s;
  if (s.startsWith("/")) return `${getAppUrl()}${s}`;
  return null; // data URL / http — LINE รับเฉพาะ https
}

function images(
  cfg: { formPosters?: FormPostersConfig } | undefined,
  key: "stayCard" | "stayBathCard" | "groomCard"
): object[] {
  return resolveFormPosters(cfg?.formPosters, key)
    .map(absolute)
    .filter((u): u is string => Boolean(u))
    .slice(0, MAX_INTAKE_CARD_IMAGES)
    .map((url) => ({ type: "image", originalContentUrl: url, previewImageUrl: url }));
}

/** ข้อความรูปภาพ LINE ที่ต้องส่งก่อนการ์ดขอข้อมูล (ว่าง = ไม่ต้องส่งรูป) */
export function intakeImageMessages(
  cfg: { formPosters?: FormPostersConfig } | undefined,
  entries: { kind: string }[],
  /** นัดเข้าพักนี้มีอาบน้ำก่อนกลับบ้าน (ดู inStayBathText) */
  opts?: { withBath?: boolean }
): object[] {
  return [
    ...(entries.some((e) => e.kind === "stayInfo") ? images(cfg, opts?.withBath ? "stayBathCard" : "stayCard") : []),
    // เข้าพัก + อาบน้ำก่อนกลับ = รูปรวมใบเดียวด้านบนแล้ว ไม่ส่งรูปอาบน้ำซ้ำ
    ...(entries.some((e) => e.kind === "info") && !(opts?.withBath && entries.some((e) => e.kind === "stayInfo"))
      ? images(cfg, "groomCard")
      : []),
  ];
}
