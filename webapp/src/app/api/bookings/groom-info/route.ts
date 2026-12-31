import { NextRequest, NextResponse } from "next/server";
import { confirmHouseholdFrom } from "@/lib/booking-confirm";
import { resolveCustomerLineId } from "@/lib/customer-session";
import { getBooking, listBookings } from "@/lib/bookings-store";
import { stayForGroom } from "@/lib/booking-group";
import {
  addCat,
  findCustomerByLine,
  getCatGroomInfo,
  setCatGroomInfo,
  setCatStayInfo,
  type CustomerRecord,
} from "@/lib/customers-store";
import { formatBookingTelegram } from "@/lib/telegram";
import { formatThaiDateShort } from "@/lib/format-thai-date";
import { sendTelegramLater } from "@/lib/after-response";
import { parseGroomInfo, groomInfoSummary, sanitizeIntakeInfo } from "@/lib/groom-info";
import { getSiteConfig } from "@/lib/config-store";
import { isFeatureOn } from "@/lib/features";
import { groomFieldHidden, resolveGroomForm } from "@/lib/groom-form";
import { BATH_SHARED_WITH_STAY, COMBINED_BATH_DERIVED, combinedBathFields, combinedBathToGroom, resolveStayForm, stayFieldHidden } from "@/lib/stay-form";
import { householdSameCare } from "@/lib/same-care";
import { requireCustomerSession, noCustomerSessionResponse } from "@/lib/customer-session";
import { catNameKey } from "@/lib/cat-name-replace";

/**
 * หาน้องในบัญชีจากชื่อในนัด — เทียบแบบ normalize (ตัวอักษรล่องหน/รูปแบบยูนิโค้ด/เว้นวรรค)
 * แล้วลองตัด "น้อง" ข้างหน้าออก (ร้านลง "น้องส้ม" แต่ลูกค้าสมัครเป็น "ส้ม")
 */
function findCatByName<T extends { name: string }>(cats: T[] | undefined, name: string): T | undefined {
  const key = (n: string) => catNameKey(n).trim();
  const exact = cats?.find((c) => key(c.name) === key(name));
  if (exact) return exact;
  const bare = (n: string) => key(n).replace(/^น้อง\s*/, "");
  return bare(name) ? cats?.find((c) => bare(c.name) === bare(name)) : undefined;
}

type Kind = "groom" | "stay";

/**
 * หาน้องที่ฟอร์มนี้พูดถึง — จากนัด (bookingId) หรือจากตัวน้องโดยตรง (catId, ลิงก์จากหน้าข้อมูลลูกค้า ยังไม่มีนัด)
 * ต้องเป็นของคนที่ล็อกอิน LINE อยู่เท่านั้น · kind: นัดเข้าพัก = ฟอร์มก่อนเข้าพัก, อื่นๆ = ก่อนอาบน้ำ (ส่ง kind มาบังคับได้)
 */
async function resolveTarget(lineUserId: string, bookingId: string, catId: string, kindParam: string) {
  const me = await findCustomerByLine(lineUserId);
  if (catId) {
    const cat = me?.cats.find((c) => c.id === catId);
    if (!me || !cat) return null;
    return { kind: (kindParam === "stay" ? "stay" : "groom") as Kind, catName: cat.name, me, cat, booking: undefined };
  }
  const b = await getBooking(bookingId);
  if (!b) return null;
  if (b.lineUserId && b.lineUserId !== lineUserId) return "forbidden" as const;
  const cat = findCatByName(me?.cats, String(b.catName));
  const kind: Kind = kindParam === "stay" || kindParam === "groom" ? kindParam : b.service === "room" ? "stay" : "groom";
  return { kind, catName: String(b.catName), me, cat, booking: b };
}

/**
 * เข้าพัก + อาบก่อนกลับ (นัดเดียวกัน) และน้องยังไม่เคยกรอกประวัติอาบน้ำ →
 * ฟอร์มก่อนเข้าพักถามเรื่องอาบน้ำต่อท้ายในหน้าเดียว (ข้อที่ซ้ำกันถามครั้งเดียว)
 */
async function needsBathPart(
  t: Exclude<Awaited<ReturnType<typeof resolveTarget>>, null | "forbidden">,
  lineUserId: string
): Promise<boolean> {
  const b = t.booking;
  if (t.kind !== "stay" || !b || b.service !== "room") return false;
  const list = await listBookings(b.lineUserId || lineUserId);
  const hasBath = list.some((g) => g.service === "groom" && stayForGroom(g, list)?.id === b.id);
  if (!hasBath) return false;
  const groomStored = t.cat?.groomHealthInfo ?? (await getCatGroomInfo(b.lineUserId || lineUserId, t.catName));
  return !parseGroomInfo(groomStored);
}

/**
 * ดึงข้อมูลนัด/ตัวน้อง + คำตอบที่เคยกรอกไว้ (เก็บถาวรที่แมว) — มีข้อมูลสุขภาพน้อง
 * ต้องเป็นเจ้าของจริง (ตรวจจากคุกกี้เซสชัน) ไม่ใช่แค่รู้ id
 */
async function getHandler(req: NextRequest) {
  const session = await requireCustomerSession(req);
  if (!session) {
    return noCustomerSessionResponse();
  }
  const sp = req.nextUrl.searchParams;
  const id = sp.get("id")?.trim() || "";
  const catId = sp.get("cat")?.trim() || "";
  if (!id && !catId) return NextResponse.json({ error: "id required" }, { status: 400 });
  const t = await resolveTarget(session.lineUserId, id, catId, sp.get("kind") || "");
  if (t === "forbidden") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!t) return NextResponse.json({ found: false });
  const stored =
    t.kind === "stay"
      ? t.cat?.stayInfo
      : t.cat?.groomHealthInfo ?? (t.booking?.lineUserId ? await getCatGroomInfo(t.booking.lineUserId, t.catName) : undefined);
  return NextResponse.json({
    found: true,
    kind: t.kind,
    booking: t.booking
      ? { id: t.booking.id, catName: t.catName, service: t.booking.service, date: t.booking.date, time: t.booking.time }
      : { id: t.cat!.id, catName: t.catName },
    info: parseGroomInfo(stored),
    // ตอบโรคประจำตัวไว้แล้วตอนสมัครสมาชิก → ฟอร์มก่อนเข้าพักไม่ถามซ้ำ
    knownMedical: Boolean(t.cat?.medical?.trim()),
    // ตอบประวัติการแพ้ไว้แล้วตอนสมัคร → ส่วนอาบน้ำของฟอร์มรวมไม่ถามซ้ำ
    knownAllergy: Boolean(t.cat?.allergy?.trim()),
    // ตอบตอนสมัครว่ายังไม่ทำหมัน → ฟอร์มก่อนเข้าพักถาม "ติดสัดไหม"
    notNeutered: t.cat?.neutered === false,
    withBath: await needsBathPart(t, session.lineUserId),
    // น้องตัวอื่นในบ้านที่กรอกไว้แล้ว → ติ๊ก "การดูแลเหมือนน้อง…" ได้ (ร้านปิดได้ / เลือกข้อที่คัดลอกได้เอง)
    siblings: t.kind === "stay" && t.me ? await siblingsFor(t.me, t.cat?.id) : [],
  });
}

async function siblingsFor(me: CustomerRecord, exceptCatId?: string) {
  const cfg = await getSiteConfig();
  if (!isFeatureOn(cfg, "sameCare")) return [];
  return householdSameCare(me.cats, exceptCatId, {
    stayFields: resolveStayForm(cfg.stayForm),
    bathFields: combinedBathFields(resolveGroomForm(cfg.groomForm)),
    cfg: cfg.sameCare,
  });
}

/** ลูกค้ากรอกข้อมูลน้อง (ก่อนอาบน้ำ / ก่อนเข้าพัก) — บันทึกถาวรที่แมว */
async function postHandler(req: NextRequest) {
  const session = await requireCustomerSession(req);
  if (!session) {
    return noCustomerSessionResponse();
  }
  const body = await req.json().catch(() => ({}));
  const bookingId = String(body.bookingId || "").trim();
  const catId = String(body.catId || "").trim();
  const info = body.info || {};
  if (!bookingId && !catId) {
    return NextResponse.json({ error: "bookingId required" }, { status: 400 });
  }
  const t = await resolveTarget(session.lineUserId, bookingId, catId, String(body.kind || ""));
  if (t === "forbidden") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!t) return NextResponse.json({ error: "not found" }, { status: 404 });

  // เก็บตามคำถามที่ร้านตั้งไว้จริง (ร้านเพิ่ม/แก้ตัวเลือกเองได้)
  const cfg = await getSiteConfig();
  // ร้านปิดฟอร์มนี้ในตั้งค่า › เปิด/ปิดฟีเจอร์
  const feature = t.kind === "stay" ? "stayInfo" : "groomInfo";
  if (!isFeatureOn(cfg, feature)) {
    return NextResponse.json({ error: "feature_disabled", feature }, { status: 403 });
  }
  // นัดที่ร้านลงให้ แต่น้องตัวนี้ยังไม่มีในบัญชีลูกค้า (ลูกค้าสมัครไว้แค่บางตัว / ร้านพิมพ์ชื่อใหม่ตอนจอง)
  // → เพิ่มน้องเข้าบัญชีให้เลย ไม่งั้นคำตอบที่ลูกค้าตั้งใจกรอกไม่มีที่เก็บ แล้วขึ้น "บันทึกไม่สำเร็จบางตัว"
  if (t.booking && t.me && !t.cat) {
    const added = await addCat(t.me.id, { name: t.catName }, { source: "customer" }).catch(() => null);
    const fresh = added ? await findCustomerByLine(session.lineUserId) : undefined;
    if (fresh) t.me = fresh;
    t.cat = findCatByName(fresh?.cats, t.catName);
  }
  const fields = t.kind === "stay" ? resolveStayForm(cfg.stayForm) : resolveGroomForm(cfg.groomForm);
  const payload = sanitizeIntakeInfo(fields, info);
  // อาบครั้งแรก → ไม่เก็บคำตอบวิธีเป่าขน (ข้อนี้ถูกซ่อนในฟอร์ม อาจมีค่าเก่าค้าง)
  if (t.kind !== "stay") for (const f of fields) if (groomFieldHidden(f.key, payload)) delete payload[f.key];
  // ทำหมันแล้ว / ยังไม่ตอบเรื่องทำหมัน → ไม่เก็บคำตอบ "ติดสัดไหม" (ข้อนี้ไม่ได้ถาม)
  if (t.kind === "stay") for (const f of fields) if (stayFieldHidden(f.key, t.cat)) delete payload[f.key];
  // ฟอร์มรวม เข้าพัก + อาบก่อนกลับ — ส่วนอาบน้ำเก็บเป็นประวัติอาบน้ำของน้องด้วย
  const groomFields = resolveGroomForm(cfg.groomForm);
  const groomPayload =
    t.kind === "stay" && body.groomInfo && typeof body.groomInfo === "object" && (await needsBathPart(t, session.lineUserId))
      ? sanitizeIntakeInfo(
          groomFields,
          combinedBathToGroom(body.groomInfo as Record<string, unknown>, info as Record<string, unknown>, {
            medical: t.cat?.medical,
            allergy: t.cat?.allergy,
          })
        )
      : null;

  let res: { ok: boolean; error?: string };
  if (t.kind === "stay") {
    // ฟอร์มก่อนเข้าพักเก็บที่ตัวน้องในบัญชีลูกค้า — ต้องมีน้องตัวนี้ในบัญชีจริง
    // เก็บข้อมูลยาเห็บหมัด (การ์ดอัปเดตยาเห็บหมัด / รูปหลักฐานจากหน้ากดยอมรับ) ไว้ต่อ ไม่ให้หายตอนกรอกฟอร์มนี้
    const keepFlea = (() => {
      try {
        const prev = t.cat?.stayInfo ? (JSON.parse(t.cat.stayInfo) as Record<string, unknown>) : {};
        return Object.fromEntries(Object.entries(prev).filter(([k]) => k.startsWith("flea") && !(k in payload)));
      } catch {
        return {};
      }
    })();
    res = t.me && t.cat ? await setCatStayInfo(t.me.id, t.cat.id, JSON.stringify({ ...keepFlea, ...payload })) : { ok: false, error: "not_found" };
  } else {
    res = await setCatGroomInfo(session.lineUserId, t.catName, JSON.stringify(payload));
  }
  if (!res.ok && res.error === "not_found") {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (res.ok && groomPayload) {
    res = await setCatGroomInfo(t.booking?.lineUserId || session.lineUserId, t.catName, JSON.stringify(groomPayload));
  }

  // กรอกข้อมูลแล้ว = ยืนยันนัดแล้ว ทั้งบ้าน
  if (res.ok && t.booking) await confirmHouseholdFrom(t.booking.id);

  const customerName = t.booking?.customerName || (t.me as CustomerRecord | undefined)?.name || "-";
  sendTelegramLater(
    formatBookingTelegram(
      groomPayload
        ? "🏠🛁 ข้อมูลน้องก่อนเข้าพัก + อาบน้ำ (ลูกค้ากรอก)"
        : t.kind === "stay"
          ? "🏠 ข้อมูลน้องก่อนเข้าพัก (ลูกค้ากรอก)"
          : "🩺 ประวัติน้องก่อนอาบน้ำ (ลูกค้ากรอก)",
      {
        น้อง: t.catName,
        ลูกค้า: customerName,
        // บอกว่าเป็นของนัดไหน — ลูกค้ากรอกล่วงหน้าได้ (คิวของฉัน › ทำต่อเลย) ร้านจะได้ไม่งงว่านัดอะไร
        ...whenLine(t.booking),
        ...groomInfoSummary(payload, t.kind === "stay" ? fields.filter((f) => !stayFieldHidden(f.key, t.cat)) : fields),
        // ข้อที่ถามครั้งเดียวขึ้นแล้วด้านบน — ไม่ซ้ำ
        ...(groomPayload
          ? groomInfoSummary(groomPayload, groomFields.filter((f) => !(f.key in BATH_SHARED_WITH_STAY) && !COMBINED_BATH_DERIVED.includes(f.key)))
          : {}),
      }
    )
  );

  return NextResponse.json({ ok: res.ok, needSql: !res.ok && res.error === "need_sql" });
}

/** บรรทัดวันนัดในแจ้งเตือน Telegram — ไม่มีนัด (ลิงก์จากหน้าลูกค้า) ก็บอกตรง ๆ */
function whenLine(b?: { service?: string; date?: string; time?: string; checkin?: string; checkout?: string }): Record<string, string> {
  if (!b) return { นัด: "ยังไม่ผูกกับนัด (กรอกจากลิงก์ข้อมูลน้อง)" };
  if (b.service === "groom") {
    return { นัดอาบน้ำ: `${formatThaiDateShort(b.date || "") || "-"}${b.time ? ` ${b.time}` : ""}` };
  }
  const from = formatThaiDateShort(b.checkin || b.date || "") || "-";
  return { เข้าพัก: `${from}${b.checkout ? ` → ${formatThaiDateShort(b.checkout)}` : ""}` };
}

export function GET(req: NextRequest) {
  return getHandler(req);
}
export function POST(req: NextRequest) {
  return postHandler(req);
}
