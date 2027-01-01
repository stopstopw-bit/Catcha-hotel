/**
 * เก็บของฝากลูกค้า — ไม่เพิ่มตาราง/คอลัมน์: ตาราง site_config แถว id = "belongings"
 * รูปอัปขึ้น Storage (เก็บแค่ลิงก์) · ดูความหมายใน belongings-shared.ts
 */
import { getSupabase } from "./supabase/server";
import type { BelongingsEntry } from "./belongings-shared";

const ROW_ID = "belongings";
/** เก็บย้อนหลังพอประมาณ — ของที่คืนแล้วนานเกิน 60 วันตัดทิ้ง */
const KEEP = 400;
const RETURNED_KEEP_MS = 60 * 24 * 3600 * 1000;

let mem: BelongingsEntry[] = [];

export async function loadBelongings(): Promise<BelongingsEntry[]> {
  const sb = getSupabase();
  if (!sb) return mem;
  const { data } = await sb.from("site_config").select("data").eq("id", ROW_ID).maybeSingle();
  const entries = (data?.data as { entries?: BelongingsEntry[] } | undefined)?.entries;
  return Array.isArray(entries) ? entries : [];
}

export async function saveBelongings(entries: BelongingsEntry[]) {
  const now = Date.now();
  const kept = entries
    .filter((e) => !e.returnedAt || now - Date.parse(e.returnedAt) < RETURNED_KEEP_MS)
    .sort((a, b) => a.from.localeCompare(b.from))
    .slice(-KEEP);
  const sb = getSupabase();
  if (sb) {
    const { error } = await sb
      .from("site_config")
      .upsert({ id: ROW_ID, data: { entries: kept }, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
  } else {
    mem = kept;
  }
  return kept;
}
