import { NextRequest, NextResponse } from "next/server";
import { loadStayNotes, saveStayNote } from "@/lib/stay-notes";

export const dynamic = "force-dynamic";

/**
 * โน้ตบ้านต่อรอบเข้าพัก (หลังบ้านเท่านั้น — middleware บังคับล็อกอิน)
 * GET ?house=<กุญแจบ้าน> → โน้ตทุกรอบของบ้านนี้
 * POST { house, ids, from, to?, service?, text } → บันทึก/ลบ (text ว่าง) โน้ตของรอบนี้
 */
export async function GET(req: NextRequest) {
  const house = req.nextUrl.searchParams.get("house") || "";
  if (!house) return NextResponse.json({ entries: [] });
  return NextResponse.json({ entries: await loadStayNotes(house) });
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as {
    house?: string;
    ids?: unknown;
    from?: string;
    to?: string;
    service?: string;
    text?: string;
  };
  const ids = Array.isArray(body.ids) ? body.ids.map(String).filter(Boolean) : [];
  const from = String(body.from || "").slice(0, 10);
  if (!body.house || !ids.length || !/^\d{4}-\d{2}-\d{2}$/.test(from)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  try {
    const entries = await saveStayNote(body.house, {
      ids,
      from,
      to: body.to ? String(body.to).slice(0, 10) : undefined,
      service: body.service ? String(body.service) : undefined,
      text: String(body.text || ""),
    });
    return NextResponse.json({ entries });
  } catch (e) {
    return NextResponse.json({ error: "save_failed", message: String((e as Error).message) }, { status: 500 });
  }
}
