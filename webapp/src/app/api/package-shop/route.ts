import { NextRequest, NextResponse } from "next/server";
import { resolveCustomerLineId } from "@/lib/customer-session";
import { featureOff } from "@/lib/features-server";
import {
  listPackageOffers,
  createPackageOffer,
  updatePackageOffer,
  deletePackageOrder,
  setPackageOfferActive,
  setPackageOfferImage,
  deletePackageOffer,
  listPackageOrders,
  createPackageOrder,
  attachOrderSlip,
  confirmPackageOrder,
  cancelPackageOrder,
  normalizeOfferItems,
  copyNightsOfferToRooms,
  toOfferKind,
} from "@/lib/package-shop-store";
import { findCustomerByLine, getCustomer } from "@/lib/customers-store";
import { getPaymentConfig } from "@/lib/payment-config";
import { getSiteConfig } from "@/lib/config-store";
import { formatBookingTelegram } from "@/lib/telegram";
import { sendTelegramLater } from "@/lib/after-response";
import { pushLineMessage, buildPackageFlex, buildMemberBalanceFlex } from "@/lib/line";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** ล็อกอินหลังบ้านอยู่ไหม — route นี้ใช้ร่วมกันทั้งแอปลูกค้าและหลังบ้าน */
async function isAdmin(req: NextRequest) {
  return !!(await verifySession(req.cookies.get(SESSION_COOKIE)?.value));
}

/**
 * GET — แอปลูกค้า: ?lineUserId=... ได้รายการที่เปิดขาย + บัญชีโอน + ออร์เดอร์ของตัวเอง
 *       หลังบ้าน: ไม่ต้องส่ง lineUserId ได้ทุกออร์เดอร์ + รายการขายทั้งหมด (รวมที่ปิดอยู่)
 */
export async function GET(req: NextRequest) {
  const admin = await isAdmin(req);
  // พนักงานที่เป็นลูกค้าด้วย อาจมีคุกกี้ลูกค้าค้างในเบราว์เซอร์เดียวกัน — ตอนเปิดหลังบ้าน
  // ต้องไม่เอาคุกกี้นั้นมาใช้ ไม่งั้นจะเห็นแค่ออร์เดอร์ตัวเองแทนทั้งร้าน
  const claimed = req.nextUrl.searchParams.get("lineUserId");
  const lineUserId = admin
    ? (claimed || "").trim()
    : (await resolveCustomerLineId(req, claimed)) || "";

  if (!lineUserId && !admin) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  if (lineUserId) {
    // ลูกค้า — เห็นเฉพาะที่เปิดขาย และเห็นเฉพาะออร์เดอร์ของตัวเอง
    const customer = await findCustomerByLine(lineUserId);
    const [allOffers, payment, off, creditOff] = await Promise.all([
      listPackageOffers(true),
      getPaymentConfig(),
      featureOff("packages"),
      featureOff("memberCredit"),
    ]);
    // ร้านปิด "ขายคอร์สในแอป" — ไม่โชว์อะไรให้ซื้อ (ออร์เดอร์เดิมของลูกค้ายังเห็น)
    // ปิดเครดิต Member — ไม่โชว์ชุดเติมเครดิต
    const offers = off ? [] : allOffers.filter((o) => !(creditOff && o.kind === "credit"));
    const orders = customer
      ? await listPackageOrders({ customerId: customer.id })
      : [];
    return NextResponse.json({ offers, orders, payment });
  }

  const [offers, orders] = await Promise.all([
    listPackageOffers(),
    listPackageOrders(),
  ]);
  return NextResponse.json({ offers, orders });
}

export async function POST(req: NextRequest) {
  if (!(await isAdmin(req))) {
    const blocked = await featureOff("packages");
    if (blocked) return blocked;
  }
  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "");

  /* ── ลูกค้ากดซื้อ ── */
  if (action === "order") {
    const lineUserId = String(body.lineUserId || "").trim();
    if (!lineUserId) {
      return NextResponse.json({ error: "lineUserId required" }, { status: 400 });
    }
    const customer = await findCustomerByLine(lineUserId);
    if (!customer) {
      return NextResponse.json({ error: "not_registered" }, { status: 400 });
    }
    const offers = await listPackageOffers(true);
    const offer = offers.find((o) => o.id === String(body.offerId || ""));
    if (!offer) {
      return NextResponse.json({ error: "offer_not_found" }, { status: 404 });
    }
    if (offer.kind === "credit") {
      const blocked = await featureOff("memberCredit");
      if (blocked) return blocked;
    }

    const order = await createPackageOrder({
      customerId: customer.id,
      customerName: customer.name,
      lineUserId,
      offer,
    });

    sendTelegramLater(
      formatBookingTelegram(
        offer.kind === "credit" ? "🛒 ลูกค้าสั่งซื้อเครดิต Member (รอโอน)" : "🛒 ลูกค้าสั่งซื้อคอร์ส (รอโอน)",
        {
          ลูกค้า: customer.name,
          ...(offer.kind === "credit"
            ? {
                แพ็กเกจ: offer.name,
                ได้เพิ่ม: `${offer.creditBonus.toLocaleString()} บาท`,
                รวมเครดิตที่จะได้: `${(offer.price + offer.creditBonus).toLocaleString()} บาท`,
              }
            : { คอร์ส: `${offer.name} (${offer.totalUses} ครั้ง)` }),
          ยอดที่ต้องโอน: `${offer.price.toLocaleString()} บาท`,
          หมายเหตุ: "รอลูกค้าโอน + ร้านกดยืนยันรับเงิน",
        }
      )
    );

    return NextResponse.json({ ok: true, order, payment: await getPaymentConfig() });
  }

  /* ── ลูกค้าแนบสลิป ── */
  if (action === "slip") {
    const lineUserId = String(body.lineUserId || "").trim();
    const orderId = String(body.orderId || "").trim();
    const slip = String(body.slip || "");
    if (!lineUserId || !orderId || !slip) {
      return NextResponse.json({ error: "missing fields" }, { status: 400 });
    }
    // ต้องเป็นออร์เดอร์ของตัวเองเท่านั้น กันแนบสลิปทับออร์เดอร์คนอื่น
    const customer = await findCustomerByLine(lineUserId);
    const orders = customer ? await listPackageOrders({ customerId: customer.id }) : [];
    if (!orders.some((o) => o.id === orderId)) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    const res = await attachOrderSlip(orderId, slip);
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: 400 });
    }
    const order = orders.find((o) => o.id === orderId)!;
    sendTelegramLater(
      formatBookingTelegram("🧾 ลูกค้าแจ้งสลิปคอร์สแล้ว", {
        ลูกค้า: order.customerName,
        คอร์ส: `${order.name} (${order.totalUses} ครั้ง)`,
        ยอด: `${order.price.toLocaleString()} บาท`,
        ต่อไป: "เช็คสลิปแล้วกดยืนยันรับเงินในหลังบ้าน",
      })
    );
    return NextResponse.json({ ok: true });
  }

  /* ── หลังบ้าน: เพิ่มแพ็กเกจที่จะขาย ── */
  if (action === "create_offer") {
    if (!(await isAdmin(req))) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const offer = await createPackageOffer({
      name: String(body.name || ""),
      // "nights" เคยถูกแปลงเป็น "uses" ตรงนี้ — คอร์สวันพักเลยกลายเป็นนับครั้ง (1 ครั้งคลุมทั้งบิล)
      kind: toOfferKind(body.kind),
      totalUses: Number(body.totalUses) || 0,
      price: Number(body.price) || 0,
      creditBonus: Number(body.creditBonus) || 0,
      description: body.description ? String(body.description) : undefined,
      groomProgram: body.groomProgram ? String(body.groomProgram) : undefined,
      roomType: body.roomType ? String(body.roomType) : undefined,
      items: Array.isArray(body.items) ? normalizeOfferItems(body.items) : undefined,
      image: body.image ? String(body.image) : undefined,
    });
    if (!offer) {
      return NextResponse.json({ error: "name + totalUses required" }, { status: 400 });
    }
    // โปรลับ — ซ่อนจากลูกค้าตั้งแต่สร้าง ขายผ่านบิลหลังบ้านเท่านั้น
    if (body.secret === true) {
      await setPackageOfferActive(offer.id, false);
      offer.active = false;
    }
    return NextResponse.json({ ok: true, offer });
  }

  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}

/** หลังบ้านทั้งหมด — ยืนยันรับเงิน / ยกเลิกออร์เดอร์ / เปิด-ปิด-ลบรายการขาย */
export async function PATCH(req: NextRequest) {
  if (!(await isAdmin(req))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "");

  if (action === "confirm_order") {
    const res = await confirmPackageOrder(String(body.orderId || ""), {
      isLegacy: Boolean(body.isLegacy),
    });
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: 400 });
    }

    const customer = await getCustomer(res.order.customerId);
    const isCredit = res.kind === "credit";
    sendTelegramLater(
      formatBookingTelegram(
        isCredit ? "✅ ยืนยันรับเงิน + เติมเครดิต Member แล้ว" : "✅ ยืนยันรับเงินค่าคอร์สแล้ว",
        {
          ลูกค้า: res.order.customerName,
          ...(isCredit
            ? {
                แพ็กเกจ: res.order.name,
                จ่าย: `${res.order.price.toLocaleString()} บาท`,
                ได้เพิ่ม: `${res.order.creditBonus.toLocaleString()} บาท`,
                รวมเครดิตที่เติม: `${res.credit!.creditAdded.toLocaleString()} บาท`,
                ยอดคงเหลือ: `${res.credit!.balanceAfter.toLocaleString()} บาท`,
              }
            : {
                คอร์ส: `${res.order.name} (${res.order.totalUses} ครั้ง)`,
                ยอด: `${res.order.price.toLocaleString()} บาท`,
              }),
          ...(body.isLegacy ? { หมายเหตุ: "ยอดยกมา — ไม่นับรายรับเดือนนี้" } : {}),
        }
      )
    );

    // แจ้งลูกค้าว่าคอร์ส/เครดิตพร้อมใช้แล้ว — ส่งเสมอ เพราะลูกค้าเป็นคนจ่ายเงินและกำลังรออยู่
    let notifyError: string | undefined;
    if (customer?.lineUserId) {
      const cfg = await getSiteConfig();
      try {
        const flex = isCredit
          ? buildMemberBalanceFlex({
              customerName: res.order.customerName,
              memberCredit: res.credit!.balanceAfter,
            }, cfg.cards?.memberBalance)
          : buildPackageFlex({
              customerName: res.order.customerName,
              packageName: res.pkg!.name,
              totalUses: res.pkg!.totalUses,
              usedUses: res.pkg!.usedUses,
              price: res.pkg!.price,
              shopName: cfg.business?.name,
            }, cfg.cards?.packageCard);
        await pushLineMessage(customer.lineUserId, [flex]);
      } catch (e) {
        notifyError = e instanceof Error ? e.message : String(e);
      }
    }
    return NextResponse.json({
      ok: true,
      package: res.kind === "uses" ? res.pkg : undefined,
      credit: res.kind === "credit" ? res.credit : undefined,
      notifyError,
    });
  }

  if (action === "cancel_order") {
    const res = await cancelPackageOrder(String(body.orderId || ""));
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  }

  if (action === "set_offer_active") {
    await setPackageOfferActive(String(body.offerId || ""), body.active !== false);
    return NextResponse.json({ ok: true });
  }

  if (action === "delete_order") {
    const res = await deletePackageOrder(String(body.orderId || ""));
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  }

  if (action === "update_offer") {
    const res = await updatePackageOffer(String(body.offerId || ""), {
      name: body.name !== undefined ? String(body.name) : undefined,
      kind: body.kind !== undefined ? toOfferKind(body.kind) : undefined,
      totalUses: body.totalUses !== undefined ? Number(body.totalUses) : undefined,
      price: body.price !== undefined ? Number(body.price) : undefined,
      creditBonus: body.creditBonus !== undefined ? Number(body.creditBonus) : undefined,
      description: body.description !== undefined ? String(body.description) : undefined,
      groomProgram: body.groomProgram !== undefined ? String(body.groomProgram) : undefined,
      roomType: body.roomType !== undefined ? String(body.roomType) : undefined,
      items: Array.isArray(body.items) ? normalizeOfferItems(body.items) : undefined,
    });
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: 400 });
    }
    // โปรลับ = ซ่อนจากลูกค้า (active=false) · ไม่ส่งมา = ไม่เปลี่ยน
    if (typeof body.secret === "boolean") {
      await setPackageOfferActive(String(body.offerId || ""), !body.secret);
    }
    // ฟอร์มแก้ไขส่งรูปมาด้วยเมื่อเปลี่ยน/เอาออก ("" = เอาออก) — บันทึกทีเดียวจบ
    if (body.image !== undefined) {
      const img = await setPackageOfferImage(String(body.offerId || ""), body.image ? String(body.image) : "");
      if (!img.ok) return NextResponse.json({ error: img.error }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  }

  if (action === "set_offer_image") {
    const res = await setPackageOfferImage(
      String(body.offerId || ""),
      body.image ? String(body.image) : ""
    );
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  }

  if (action === "copy_to_rooms") {
    const res = await copyNightsOfferToRooms(String(body.offerId || ""));
    return NextResponse.json(res, { status: res.ok ? 200 : 400 });
  }

  if (action === "delete_offer") {
    await deletePackageOffer(String(body.offerId || ""));
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
