/**
 * เก็บโน้ตบ้านต่อรอบเข้าพัก — ไม่เพิ่มตาราง/คอลัมน์:
 * ใช้ตาราง site_config แถว id = "stay-notes:<กุญแจบ้าน>" (แบบเดียวกับ ai-chat)
 * ห้ามใช้ bookings.notes เพราะช่องนั้นโผล่ในการ์ด LINE ที่ลูกค้าเห็น
 */
import { getSupabase } from "./supabase/server";
import type { StayNoteEntry } from "./stay-notes-shared";

const mem = new Map<string, StayNoteEntry[]>();
const rowId = (house: string) => `stay-notes:${house}`;
/** เก็บย้อนหลังพอประมาณ — โชว์แค่รอบล่าสุดอยู่แล้ว */
const KEEP = 40;

export async function loadStayNotes(house: string): Promise<StayNoteEntry[]> {
  const sb = getSupabase();
  if (!sb) return mem.get(house) || [];
  const { data } = await sb.from("site_config").select("data").eq("id", rowId(house)).maybeSingle();
  const entries = (data?.data as { entries?: StayNoteEntry[] } | undefined)?.entries;
  return Array.isArray(entries) ? entries : [];
}

export async function loadStayNotesMany(houses: string[]): Promise<Map<string, StayNoteEntry[]>> {
  const out = new Map<string, StayNoteEntry[]>();
  const uniq = Array.from(new Set(houses.filter(Boolean)));
  if (!uniq.length) return out;
  const sb = getSupabase();
  if (!sb) {
    for (const h of uniq) out.set(h, mem.get(h) || []);
    return out;
  }
  const { data } = await sb.from("site_config").select("id, data").in("id", uniq.map(rowId));
  for (const row of (data || []) as { id: string; data: { entries?: StayNoteEntry[] } }[]) {
    const entries = row.data?.entries;
    if (Array.isArray(entries)) out.set(row.id.slice("stay-notes:".length), entries);
  }
  return out;
}

/** บันทึกโน้ตของรอบ (หาเจอจาก id นัดตัวใดตัวหนึ่ง) — ข้อความว่าง = ลบโน้ตรอบนี้ */
export async function saveStayNote(house: string, entry: Omit<StayNoteEntry, "updatedAt">) {
  const list = await loadStayNotes(house);
  const ids = new Set(entry.ids);
  const rest = list.filter((e) => !e.ids.some((id) => ids.has(id)));
  const text = entry.text.trim().slice(0, 2000);
  const next = text
    ? [...rest, { ...entry, text, updatedAt: new Date().toISOString() }]
    : rest;
  const kept = next.sort((a, b) => a.from.localeCompare(b.from)).slice(-KEEP);
  const sb = getSupabase();
  if (sb) {
    const { error } = await sb
      .from("site_config")
      .upsert({ id: rowId(house), data: { entries: kept }, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
  } else {
    mem.set(house, kept);
  }
  return kept;
}
