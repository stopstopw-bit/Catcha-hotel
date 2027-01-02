import { NextRequest, NextResponse } from "next/server";
import { getSessionFrom } from "@/lib/auth";
import { getCustomer, setCatGroomInfoById, setCatStayInfo, setCustomerIdCard } from "@/lib/customers-store";
import { uploadDataUrlToStorage } from "@/lib/supabase/storage";
import { formatThaiDateShort } from "@/lib/format-thai-date";
import { FLEA_UPDATE_SOURCE, MAX_FLEA_PHOTOS, MAX_FLEA_STORED, fleaQuestions, parseFleaInfo } from "@/lib/flea-update";
import { getSiteConfig } from "@/lib/config-store";
import { isFeatureOn } from "@/lib/features";
import { parseGroomInfo, groomInfoSummary, sanitizeIntakeInfo } from "@/lib/groom-info";
import { groomFieldHidden, resolveGroomForm } from "@/lib/groom-form";
import { combinedBathFields, resolveStayForm, stayFieldHidden } from "@/lib/stay-form";
import { householdSameCare } from "@/lib/same-care";
import { formatBookingTelegram } from "@/lib/telegram";
import { sendTelegramLater } from "@/lib/after-response";

export const dynamic = "force-dynamic";

type Kind = "groom" | "stay";

/**
 * พนักงานกรอกฟอร์มดูแลน้องแทนลูกค้า (ข้อมูลก่อนเข้าพัก / ประวัติก่อนอาบน้ำ) — หลังร้านเท่านั้น
 * ใช้คำถามชุดเดียวกับที่ลูกค้าเห็น · เก็บที่ตัวน้องเหมือนลูกค้ากรอกเอง (ลูกค้าไม่มี LINE ก็กรอกได้)
 * GET ?customer=<id>&cat=<catId>&kind=stay|groom → คำตอบเดิม
 * POST { customerId, catId, kind, info } → บันทึก
 * POST { action: "flea", customerId, catId, method, date, photos? } → อัปเดตยาเห็บหมัดแทนลูกค้า
 * POST { action: "idcard", customerId, image } → แนบบัตรประชาชนแทนลูกค้า (รูปขีดทับมาจากเครื่องแล้ว)
 * POST { action: "idcard_remove", customerId } → ลบรูปบัตรประชาชน (แนบผิด/ลูกค้าขอลบ)
 * POST { action: "flea_photo_remove", customerId, catId, url } → ลบรูปหลักฐานยาเห็บหมัดรูปเดียว
 */
async function target(customerId: string, catId: string) {
  const c = customerId ? await getCustomer(customerId) : undefined;
  const cat = c?.cats.find((x) => x.id === catId);
  return c && cat ? { c, cat } : null;
}

export async function GET(req: NextRequest) {
  if (!(await getSessionFrom(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const kind: Kind = sp.get("kind") === "stay" ? "stay" : "groom";
  const t = await target(sp.get("customer") || "", sp.get("cat") || "");
  if (!t) return NextResponse.json({ found: false });
  const stored = kind === "stay" ? t.cat.stayInfo : t.cat.groomHealthInfo;
  return NextResponse.json({
    found: true,
    kind,
    booking: { id: t.cat.id, catName: t.cat.name },
    customerName: t.c.name,
    info: parseGroomInfo(stored),
    knownMedical: Boolean(t.cat.medical?.trim()),
    knownAllergy: Boolean(t.cat.allergy?.trim()),
    notNeutered: t.cat.neutered === false,
    withBath: false,
    siblings: kind === "stay" ? await siblingsFor(t.c.cats, t.cat.id) : [],
  });
}

/** น้องตัวอื่นในบ้านที่กรอกไว้แล้ว — พนักงานกรอกแทนก็กด "การดูแลเหมือนน้อง…" ได้เหมือนลูกค้า */
async function siblingsFor(cats: Parameters<typeof householdSameCare>[0], exceptCatId: string) {
  const cfg = await getSiteConfig();
  if (!isFeatureOn(cfg, "sameCare")) return [];
  return householdSameCare(cats, exceptCatId, {
    stayFields: resolveStayForm(cfg.stayForm),
    bathFields: combinedBathFields(resolveGroomForm(cfg.groomForm)),
    cfg: cfg.sameCare,
  });
}

export async function POST(req: NextRequest) {
  if (!(await getSessionFrom(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  if (body.action === "idcard") return saveIdCard(body);
  if (body.action === "idcard_remove") return removeIdCard(body);
  if (body.action === "flea_photo_remove") return removeFleaPhoto(body);
  if (body.action === "flea") return saveFlea(body);
  const kind: Kind = body.kind === "stay" ? "stay" : "groom";
  const t = await target(String(body.customerId || ""), String(body.catId || ""));
  if (!t) return NextResponse.json({ error: "not found" }, { status: 404 });
  const cfg = await getSiteConfig();
  const feature = kind === "stay" ? "stayInfo" : "groomInfo";
  if (!isFeatureOn(cfg, feature)) {
    return NextResponse.json({ error: "feature_disabled", feature }, { status: 403 });
  }
  const fields = kind === "stay" ? resolveStayForm(cfg.stayForm) : resolveGroomForm(cfg.groomForm);
  // filledBy = ร้านกรอกให้ (หน้าสรุปจะได้รู้ว่าไม่ใช่ลูกค้ากรอกเอง)
  const payload: Record<string, unknown> = { ...sanitizeIntakeInfo(fields, body.info || {}), filledBy: "staff" };
  // อาบครั้งแรก → ไม่เก็บคำตอบวิธีเป่าขน (ข้อนี้ถูกซ่อนในฟอร์ม)
  if (kind === "groom") for (const f of fields) if (groomFieldHidden(f.key, payload)) delete payload[f.key];
  // ทำหมันแล้ว / ยังไม่ตอบเรื่องทำหมัน → ไม่ถาม "ติดสัดไหม"
  if (kind === "stay") for (const f of fields) if (stayFieldHidden(f.key, t.cat)) delete payload[f.key];
  let res: { ok: boolean; error?: string };
  if (kind === "stay") {
    // เก็บข้อมูลยาเห็บหมัด (การ์ดอัปเดตยาเห็บหมัด / รูปหลักฐาน) ไว้ต่อ ไม่ให้หายตอนกรอกฟอร์มนี้
    const keepFlea = (() => {
      try {
        const prev = t.cat.stayInfo ? (JSON.parse(t.cat.stayInfo) as Record<string, unknown>) : {};
        return Object.fromEntries(Object.entries(prev).filter(([k]) => k.startsWith("flea") && !(k in payload)));
      } catch {
        return {};
      }
    })();
    res = await setCatStayInfo(t.c.id, t.cat.id, JSON.stringify({ ...keepFlea, ...payload }));
  } else {
    res = await setCatGroomInfoById(t.c.id, t.cat.id, JSON.stringify(payload));
  }
  if (res.ok) {
    sendTelegramLater(
      formatBookingTelegram(
        kind === "stay" ? "🏠 ข้อมูลน้องก่อนเข้าพัก (ร้านกรอกให้)" : "🩺 ประวัติน้องก่อนอาบน้ำ (ร้านกรอกให้)",
        { น้อง: t.cat.name, ลูกค้า: t.c.name || "-", ...groomInfoSummary(payload, kind === "stay" ? fields.filter((f) => !stayFieldHidden(f.key, t.cat)) : fields) }
      )
    );
  }
  return NextResponse.json({ ok: res.ok, needSql: !res.ok && res.error === "need_sql" });
}

/** แนบบัตรประชาชนแทนลูกค้า (ลูกค้าส่งรูปมาในแชท / ถ่ายที่ร้าน) */
async function saveIdCard(body: Record<string, unknown>) {
  const cfg = await getSiteConfig();
  if (!isFeatureOn(cfg, "idCard")) return NextResponse.json({ error: "feature_disabled" }, { status: 403 });
  const image = String(body.image || "");
  if (!image.startsWith("data:image/")) return NextResponse.json({ error: "image required" }, { status: 400 });
  const c = await getCustomer(String(body.customerId || ""));
  if (!c) return NextResponse.json({ error: "not found" }, { status: 404 });
  const url = await uploadDataUrlToStorage(`id-cards/${c.id}-${Date.now()}`, image);
  const res = await setCustomerIdCard(c.id, url);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 500 });
  return NextResponse.json({ ok: true });
}

/** ลบรูปบัตรประชาชนของลูกค้า — ลูกค้าจะถูกขอแนบใหม่ตามปกติ (ขอครั้งเดียวต่อคน) */
async function removeIdCard(body: Record<string, unknown>) {
  const c = await getCustomer(String(body.customerId || ""));
  if (!c) return NextResponse.json({ error: "not found" }, { status: 404 });
  const res = await setCustomerIdCard(c.id, null);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 500 });
  return NextResponse.json({ ok: true });
}

/** ลบรูปหลักฐานยาเห็บหมัดรูปเดียว (เก็บใน stayInfo.fleaPhotos ของน้อง) — ข้อมูลวิธี/วันที่ให้ยาคงเดิม */
async function removeFleaPhoto(body: Record<string, unknown>) {
  const t = await target(String(body.customerId || ""), String(body.catId || ""));
  if (!t) return NextResponse.json({ error: "not found" }, { status: 404 });
  const url = String(body.url || "");
  let info: Record<string, unknown> = {};
  try {
    info = t.cat.stayInfo ? (JSON.parse(t.cat.stayInfo) as Record<string, unknown>) : {};
  } catch {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const photos = Array.isArray(info.fleaPhotos) ? info.fleaPhotos.map(String) : [];
  if (!url || !photos.includes(url)) return NextResponse.json({ error: "not found" }, { status: 404 });
  const res = await setCatStayInfo(t.c.id, t.cat.id, JSON.stringify({ ...info, fleaPhotos: photos.filter((p) => p !== url) }));
  if (!res.ok) return NextResponse.json({ error: "save failed" }, { status: 500 });
  return NextResponse.json({ ok: true });
}

/** อัปเดตยากำจัดเห็บหมัดแทนลูกค้า — เก็บแบบเดียวกับที่ลูกค้าอัปเดตเองจากการ์ด */
async function saveFlea(body: Record<string, unknown>) {
  const cfg = await getSiteConfig();
  if (!isFeatureOn(cfg, "fleaUpdate")) return NextResponse.json({ error: "feature_disabled" }, { status: 403 });
  const t = await target(String(body.customerId || ""), String(body.catId || ""));
  if (!t) return NextResponse.json({ error: "not found" }, { status: 404 });
  const opt = fleaQuestions(cfg).methods.find((o) => o.key === String(body.method || ""));
  if (!opt) return NextResponse.json({ error: "method" }, { status: 400 });
  const date = String(body.date || "");
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) return NextResponse.json({ error: "date" }, { status: 400 });
  // ร้านกรอกให้ — รูปหลักฐานไม่บังคับ (แนบได้ถ้าลูกค้าส่งมาในแชท)
  const raw = Array.isArray(body.photos) ? body.photos.map((v: unknown) => String(v || "")) : [];
  const added: string[] = [];
  for (const [i, v] of raw.slice(0, MAX_FLEA_PHOTOS).entries()) {
    if (!v.startsWith("data:image/")) continue;
    added.push(await uploadDataUrlToStorage(`flea-proof/${t.cat.id}-${Date.now()}-${i}`, v));
  }
  let info: Record<string, unknown> = {};
  try {
    info = t.cat.stayInfo ? (JSON.parse(t.cat.stayInfo) as Record<string, unknown>) : {};
  } catch {
    info = {};
  }
  const prev = parseFleaInfo(t.cat.stayInfo);
  const next: Record<string, unknown> = {
    ...info,
    ...(t.cat.stayInfo ? {} : { source: FLEA_UPDATE_SOURCE }),
    fleaMethod: opt.key,
    fleaLast: formatThaiDateShort(date),
    fleaDate: date,
    fleaPhotos: [...prev.photos, ...added].slice(-MAX_FLEA_STORED),
    fleaUpdatedAt: new Date().toISOString(),
  };
  const res = await setCatStayInfo(t.c.id, t.cat.id, JSON.stringify(next));
  if (!res.ok) return NextResponse.json({ error: "save failed" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
