import { NextRequest, NextResponse } from "next/server";
import { getInvoice } from "@/lib/invoices-store";
import { getPaymentConfig } from "@/lib/payment-config";
import { verifyPayToken } from "@/lib/doc-share";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";
import { requireCustomerSession } from "@/lib/customer-session";
import { getSiteConfig } from "@/lib/config-store";
import { applySlipCheck, slipAutoOn, verifySlipImage } from "@/lib/slip-auto";
import { pushLineMessage } from "@/lib/line";
import { rateLimit } from "@/lib/rate-limit";
import { uploadDataUrlToStorage } from "@/lib/supabase/storage";
import { randomUUID } from "crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET ?id=&t= — บิลสำหรับหน้าชำระเงินของลูกค้า (/app/pay/[id])
 *
 * เมื่อก่อนหน้านี้ดึง /api/invoices ซึ่งเปิดเฉพาะหลังบ้าน ลูกค้าที่กดจากการ์ดเลยค้างที่
 * "กำลังโหลดข้อมูลบิล..." (ร้านเปิดจากเครื่องที่ล็อกอินอยู่เลยเห็นปกติ ไม่รู้ตัว)
 * เปิดได้เมื่อ: ลิงก์มีโทเคนที่เซ็นไว้ · หรือเป็นลูกค้าเจ้าของบิล (การ์ดเก่าที่ยังไม่มีโทเคน) · หรือหลังบ้าน
 * คืนเฉพาะช่องที่หน้าจ่ายเงินใช้
 */
/** เปิดบิลได้ไหม: ลิงก์มีโทเคนที่เซ็นไว้ · ลูกค้าเจ้าของบิล · หรือหลังบ้าน */
async function canOpen(req: NextRequest, inv: { id: string; lineUserId?: string }, token: string) {
  if (verifyPayToken(inv.id, token)) return true;
  const customer = await requireCustomerSession(req);
  if (customer && inv.lineUserId && customer.lineUserId === inv.lineUserId) return true;
  return !!(await verifySession(req.cookies.get(SESSION_COOKIE)?.value));
}

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id") || "";
  const token = req.nextUrl.searchParams.get("t") || "";
  const inv = id ? await getInvoice(id) : null;
  if (!inv || inv.deletedAt) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (!(await canOpen(req, inv, token))) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const payment = await getPaymentConfig();
  return NextResponse.json(
    {
      invoice: {
        id: inv.id,
        customerName: inv.customerName,
        catName: inv.catName,
        items: (inv.items || []).map((it) => ({
          label: it.label,
          amount: it.amount,
          kind: it.kind,
          qty: it.qty,
          unitAmount: it.unitAmount,
          discountPercent: it.discountPercent,
          discountName: it.discountName,
        })),
        subtotal: inv.subtotal,
        discount: inv.discount,
        promoLabel: inv.promoLabel,
        total: inv.total,
        deposit: inv.deposit,
        depositReceivedAt: inv.depositReceivedAt,
        status: inv.status,
      },
      /** ร้านเปิดบอทตรวจสลิป → หน้าจ่ายเงินโชว์ปุ่มแนบสลิป */
      slipUpload: inv.status !== "paid" && slipAutoOn(await getSiteConfig()),
      payment: {
        bankName: payment.bankName,
        accountNumber: payment.accountNumber,
        accountName: payment.accountName,
      },
    },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

/**
 * POST { id, t, image: dataURL } — ลูกค้าแนบสลิปจากหน้าจ่ายเงิน
 * ตรวจกับธนาคาร (EasySlip) → ยอดตรง = ลงบิล + ส่งการ์ดใบเสร็จ/ขอบคุณมัดจำทาง LINE · ไม่ตรง = แจ้งพนักงาน
 * คืน { status: "paid" | "deposit" | "review" | "not_slip" }
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const id = String(body.id || "");
  const token = String(body.t || "");
  const image = String(body.image || "");
  const inv = id ? await getInvoice(id) : null;
  if (!inv || inv.deletedAt) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (!(await canOpen(req, inv, token))) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (inv.status === "paid") return NextResponse.json({ status: "paid" });

  const config = await getSiteConfig();
  if (!slipAutoOn(config)) return NextResponse.json({ error: "off" }, { status: 400 });

  // กันกดรัว/ยิงเล่นจนโควต้าตรวจสลิปหมด — บิลละ 6 ครั้ง / 10 นาที
  const rl = rateLimit(`slip:${inv.id}`, 6, 10 * 60 * 1000);
  if (!rl.ok) return NextResponse.json({ error: "rate_limited", retryAfter: rl.retryAfter }, { status: 429 });

  const m = image.match(/^data:(image\/[a-z+.-]+);base64,(.+)$/i);
  if (!m) return NextResponse.json({ error: "bad_image" }, { status: 400 });
  const buf = Buffer.from(m[2], "base64");
  if (buf.length > 4 * 1024 * 1024) return NextResponse.json({ error: "too_large" }, { status: 400 });

  const check = await verifySlipImage(new Uint8Array(buf).buffer, m[1]);
  if (!check.ok && check.kind === "not_slip") return NextResponse.json({ status: "not_slip" });

  const result = await applySlipCheck({
    config,
    customerId: inv.customerId,
    who: inv.customerName,
    check,
    preferInvoiceId: inv.id,
    source: "pay_page",
    // รูปสลิปให้พนักงานดูใน Telegram — อัปเฉพาะตอนที่ต้องตรวจเอง
    slipImageUrl: async () => {
      const url = await uploadDataUrlToStorage(`slips/${inv.id}-${randomUUID().slice(0, 8)}`, image);
      return url.startsWith("http") ? url : undefined;
    },
  });
  if (result.status !== "review" && inv.lineUserId) {
    await pushLineMessage(inv.lineUserId, result.cards).catch(() => null);
  }
  return NextResponse.json({ status: result.status });
}
