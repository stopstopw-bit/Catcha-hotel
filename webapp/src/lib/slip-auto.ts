import type { SiteConfig } from "./config-types";
import { findCustomerByLine } from "./customers-store";
import { incomeForInvoice } from "./finance-store";
import {
  getInvoice,
  listInvoices,
  markInvoicePaid,
  receiveInvoiceDeposit,
  type InvoiceRecord,
} from "./invoices-store";
import { buildInvoiceDepositReceiptFlex, buildInvoiceReceiptFlex } from "./receipt-card";
import { buildDepositThanksFlex } from "./line";
import { renderTemplate } from "./messages";
import { logAudit } from "./audit-log";
import { formatBookingTelegram, sendTelegram, sendTelegramPhotos } from "./telegram";
import { rewardReferralOnFirstVisit } from "./referral-first-visit";
import { signPayToken } from "./doc-share";
import { getAppUrl } from "./app-url";
import { slipQrCheck } from "./slip-qr";

/**
 * บอทรับสลิปในแชท LINE → ตรวจกับธนาคาร (EasySlip) → ลงบิล → ส่งการ์ดใบเสร็จ/ขอบคุณมัดจำให้ลูกค้า
 *
 * ทำเองเฉพาะเมื่อ "ชัวร์": สลิปจริง (EasySlip ตรวจกับธนาคาร + เช็กว่าเข้าบัญชีร้าน + ไม่ใช่สลิปซ้ำ)
 * และยอดตรงกับบิลค้างของลูกค้าคนนี้ใบเดียวพอดี (ยอดคงเหลือทั้งบิล หรือยอดมัดจำ)
 * อย่างอื่นทั้งหมด (ยอดไม่ตรง / หลายบิล / สลิปซ้ำ / ตรวจไม่ผ่าน) → ไม่ลงอะไร แจ้ง Telegram ให้พนักงานดู
 *
 * ตั้งค่า: env EASYSLIP_API_KEY (สมัครที่ easyslip.com แล้วเพิ่มบัญชีรับเงินของร้านไว้ที่นั่น — ใช้เช็กว่าเข้าบัญชีร้านจริง)
 * เปิด/ปิด: ตั้งค่า › อัตโนมัติ › "รับสลิปในแชท ลงบิล + ส่งใบเสร็จเอง" (automation.slipAutoEnabled ไม่มีค่า = เปิด)
 */

export function slipAutoReady() {
  return !!process.env.EASYSLIP_API_KEY;
}

export function slipAutoOn(config: SiteConfig) {
  return slipAutoReady() && config.automation?.slipAutoEnabled !== false;
}

/** อ่าน QR ในรูปเองก่อนส่ง EasySlip (รูปไม่มี QR สลิป = ไม่ส่ง ไม่เสียโควต้า) — ไม่มีค่า = เปิด */
export function slipQrPrecheckOn(config: SiteConfig) {
  return config.automation?.slipQrPrecheck !== false;
}

/** ตรวจกับ EasySlip เฉพาะรูปที่น่าจะเป็นสลิป — precheck เปิดอยู่ + ไม่เจอ QR สลิป = not_slip (ไม่เรียก EasySlip) */
export async function verifySlipIfQr(config: SiteConfig, image: ArrayBuffer, contentType?: string): Promise<SlipCheck> {
  if (slipQrPrecheckOn(config) && (await slipQrCheck(image)) === "no_slip") return { ok: false, kind: "not_slip" };
  return verifySlipImage(image, contentType);
}

/**
 * ลิงก์หน้าจ่ายเงินของบิล (มีปุ่มแนบสลิป) สำหรับปุ่ม "📎 โอนแล้ว แนบสลิป" บนการ์ด LINE
 * ไม่มีบิล / ปิดบอทตรวจสลิป = ไม่ใส่ปุ่ม · โดเมนจาก getAppUrl() (ไม่ตั้ง env = catchahotel.com)
 */
export function slipPayUrl(invoiceId: string | undefined | null, config: SiteConfig) {
  if (!invoiceId || !slipAutoOn(config)) return undefined;
  return `${getAppUrl()}/app/pay/${invoiceId}?t=${signPayToken(invoiceId)}`;
}

export type SlipData = {
  transRef: string;
  amount: number;
  transDate?: string;
  transTime?: string;
  senderName?: string;
  receiverName?: string;
  sendingBank?: string;
};

export type SlipCheck =
  | { ok: true; slip: SlipData }
  /** รูปไม่มี QR สลิป (รูปแมว/รูปอื่น) — ไม่ต้องทำอะไร */
  | { ok: false; kind: "not_slip" }
  | { ok: false; kind: "rejected"; reason: "duplicate" | "account" | "fake" | "pending"; message: string; slip?: SlipData }
  | { ok: false; kind: "error"; message: string };

function toSlip(d: Record<string, unknown> | undefined | null): SlipData | undefined {
  if (!d || !d.transRef) return undefined;
  type Party = { bank?: { short?: string; name?: string }; account?: { name?: { th?: string; en?: string } } };
  const sender = (d.sender || {}) as Party;
  const receiver = (d.receiver || {}) as Party;
  const amount = (d.amount || {}) as { amount?: number };
  // date = "2024-01-15T14:30:00+07:00"
  const date = typeof d.date === "string" ? d.date : "";
  const m = date.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2}(?::\d{2})?)/);
  return {
    transRef: String(d.transRef),
    amount: Number(amount.amount) || 0,
    transDate: m ? `${m[1]}${m[2]}${m[3]}` : undefined,
    transTime: m ? m[4] : undefined,
    senderName: sender.account?.name?.th || sender.account?.name?.en,
    receiverName: receiver.account?.name?.th || receiver.account?.name?.en,
    sendingBank: sender.bank?.short || sender.bank?.name,
  };
}

/**
 * ส่งรูปให้ EasySlip ตรวจกับธนาคาร (API v2)
 * - checkDuplicate: EasySlip จำสลิปไว้ ส่งสลิปเดิมซ้ำ = isDuplicate
 * - matchAccount: ต้องเข้าบัญชีที่ร้านลงทะเบียนไว้ใน EasySlip (ไม่ตรง = matchedAccount เป็น null)
 */
export async function verifySlipImage(image: ArrayBuffer, contentType = "image/jpeg"): Promise<SlipCheck> {
  const form = new FormData();
  form.append("image", new Blob([image], { type: contentType }), "slip.jpg");
  form.append("checkDuplicate", "true");
  form.append("matchAccount", "true");
  let res: Response;
  try {
    res = await fetch("https://api.easyslip.com/v2/verify/bank", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.EASYSLIP_API_KEY}` },
      body: form,
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    return { ok: false, kind: "error", message: e instanceof Error ? e.message : String(e) };
  }
  const body = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    message?: string;
    error?: { code?: string; message?: string };
    data?: {
      isDuplicate?: boolean;
      matchedAccount?: unknown;
      rawSlip?: Record<string, unknown>;
    };
  };

  if (res.ok && body.success && body.data?.rawSlip) {
    const slip = toSlip(body.data.rawSlip);
    if (!slip) return { ok: false, kind: "error", message: "อ่านข้อมูลสลิปไม่ได้" };
    if (body.data.isDuplicate) return { ok: false, kind: "rejected", reason: "duplicate", message: "สลิปซ้ำ — สลิปนี้เคยส่งเข้ามาแล้ว", slip };
    if (!body.data.matchedAccount) {
      return { ok: false, kind: "rejected", reason: "account", message: "บัญชีผู้รับไม่ตรงกับบัญชีร้านที่ลงทะเบียนไว้ใน EasySlip", slip };
    }
    return { ok: true, slip };
  }

  const code = String(body.error?.code || "");
  const message = String(body.error?.message || body.message || `HTTP ${res.status}`);
  // ไม่มี QR / ไม่ใช่รูป = รูปทั่วไป (รูปแมว ฯลฯ) ไม่ต้องทำอะไร
  if (code === "INVALID_IMAGE_FORMAT" || code === "IMAGE_SIZE_TOO_LARGE") return { ok: false, kind: "not_slip" };
  if (code === "SLIP_NOT_FOUND" && /no qr/i.test(message)) return { ok: false, kind: "not_slip" };
  if (code === "SLIP_NOT_FOUND") return { ok: false, kind: "rejected", reason: "fake", message: "ธนาคารไม่พบรายการนี้ (สลิปไม่ถูกต้อง/อาจปลอม)" };
  if (code === "SLIP_PENDING") {
    return { ok: false, kind: "rejected", reason: "pending", message: "ธนาคารยังไม่ยืนยันรายการ (บางธนาคารต้องรอหลายนาที) ตรวจอีกครั้งภายหลัง" };
  }
  if (res.status === 401) return { ok: false, kind: "error", message: `คีย์ EasySlip ไม่ถูกต้อง (${code || message})` };
  if (code === "QUOTA_EXCEEDED" || /EXPIRED/i.test(code)) {
    return { ok: false, kind: "error", message: `${EASYSLIP_OUT} (${code})` };
  }
  return { ok: false, kind: "error", message: `${code} ${message}`.trim() };
}

const EASYSLIP_OUT = "แพ็กเกจ/โควต้า EasySlip หมด — เติมหรือต่ออายุที่ easyslip.com";

export type EasySlipQuota = {
  /** null = ไม่จำกัด */
  remaining: number | null;
  max: number | null;
  used: number;
  /** วันหมดอายุแพ็กเกจ (ISO) */
  expiresAt?: string;
  expired: boolean;
  plan?: string;
};

/** ดูโควต้า/วันหมดอายุแพ็กเกจ EasySlip (GET /v2/info — ไม่กินโควต้า) */
export async function getEasySlipQuota(apiKey = process.env.EASYSLIP_API_KEY || ""): Promise<EasySlipQuota | { error: string }> {
  if (!apiKey) return { error: "no_key" };
  try {
    const res = await fetch("https://api.easyslip.com/v2/info", {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      error?: { code?: string; message?: string };
      data?: {
        application?: {
          autoRenew?: { expired?: boolean; expiresAt?: string };
          quota?: { used?: number; max?: number | null; remaining?: number | null };
        };
        product?: { name?: string };
      };
    };
    if (!res.ok || !body.success || !body.data) {
      const code = String(body.error?.code || `HTTP ${res.status}`);
      // แพ็กเกจหมดอายุ/โควต้าหมด บางทีตอบเป็น error แทน
      if (code === "QUOTA_EXCEEDED" || /EXPIRED/i.test(code)) {
        return { remaining: 0, max: null, used: 0, expired: /EXPIRED/i.test(code) };
      }
      return { error: code };
    }
    const app = body.data.application || {};
    const q = app.quota || {};
    const expiresAt = app.autoRenew?.expiresAt;
    const max = typeof q.max === "number" ? q.max : null;
    return {
      // max = null คือแพ็กเกจไม่จำกัดครั้ง — remaining ที่ได้มาไม่มีความหมาย (อย่าอ่านเป็น "หมด")
      remaining: max == null ? null : typeof q.remaining === "number" ? q.remaining : Math.max(0, max - (Number(q.used) || 0)),
      max,
      used: Number(q.used) || 0,
      expiresAt,
      // autoRenew.expired ของ EasySlip = "ตั้งให้ต่ออายุอัตโนมัติเมื่อหมดอายุ" (สวิตช์) ไม่ใช่สถานะหมดอายุ
      // ดูวันหมดอายุจริงจาก expiresAt อย่างเดียว
      expired: !!expiresAt && Date.parse(expiresAt) < Date.now(),
      plan: body.data.product?.name,
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * ข้อความเตือนแพ็กเกจ EasySlip (ไม่มีอะไรต้องเตือน = null)
 * หมดแล้ว / หมดอายุแล้ว / เหลือ ≤10% (อย่างน้อย 20 ครั้ง) / จะหมดอายุใน 3 วัน
 */
export function easySlipQuotaWarning(q: EasySlipQuota, now = Date.now()): string | null {
  const exp = q.expiresAt ? Date.parse(q.expiresAt) : NaN;
  const expText = Number.isFinite(exp)
    ? new Date(exp).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" })
    : "";
  const tail = "\n👉 เติม/ต่ออายุที่ easyslip.com — ระหว่างนี้สลิปที่ลูกค้าส่งมาจะเด้งเข้า Telegram ให้ตรวจเอง";
  if (q.expired) return `⛔ <b>แพ็กเกจ EasySlip หมดอายุแล้ว</b>${expText ? ` (${expText})` : ""}\nบอทตรวจสลิปหยุดทำงาน${tail}`;
  if (q.remaining === 0) return `⛔ <b>โควต้า EasySlip หมดแล้ว</b>\nบอทตรวจสลิปหยุดทำงาน${tail}`;
  const lines: string[] = [];
  if (q.remaining != null && q.max && q.remaining <= Math.max(20, q.max * 0.1)) {
    lines.push(`เหลือตรวจได้อีก ${q.remaining.toLocaleString()} ครั้ง (จาก ${q.max.toLocaleString()})`);
  }
  if (Number.isFinite(exp) && exp - now < 3 * 24 * 60 * 60 * 1000) {
    const days = Math.max(0, Math.ceil((exp - now) / (24 * 60 * 60 * 1000)));
    lines.push(`แพ็กเกจจะหมดอายุ ${expText} (อีก ${days} วัน)`);
  }
  if (!lines.length) return null;
  return `⚠️ <b>แพ็กเกจ EasySlip ใกล้หมด</b>${q.plan ? ` (${esc(q.plan)})` : ""}\n${lines.join("\n")}\n👉 เติม/ต่ออายุที่ easyslip.com ก่อนบอทตรวจสลิปหยุดทำงาน`;
}

/** ใช้ในสรุปเช้า: เปิดบอทตรวจสลิปอยู่ + แพ็กเกจใกล้หมด → ข้อความเตือน (ไม่งั้น null) */
export async function easySlipQuotaAlert(config: SiteConfig): Promise<string | null> {
  if (!slipAutoOn(config)) return null;
  const q = await getEasySlipQuota();
  if ("error" in q) {
    return q.error === "INVALID_API_KEY" || q.error === "HTTP 401"
      ? "⚠️ <b>คีย์ EasySlip ใช้ไม่ได้</b>\nบอทตรวจสลิปทำงานไม่ได้ — เช็ก EASYSLIP_API_KEY ใน Vercel"
      : null;
  }
  return easySlipQuotaWarning(q);
}

type Match = { inv: InvoiceRecord; mode: "full" | "deposit"; due: number };

/**
 * หาบิลค้างของลูกค้าที่ยอดตรงกับสลิป — ต้องเจอใบเดียวพอดีเท่านั้น
 * preferInvoiceId = ลูกค้าแนบสลิปจากหน้าจ่ายเงินของบิลไหน → ถ้าบิลนั้นตรง ใช้บิลนั้นเลย
 */
export async function matchSlipToInvoice(customerId: string, amount: number, preferInvoiceId?: string) {
  const open = (await listInvoices(customerId)).filter((i) => i.status === "pending" && !i.creditClosed && i.total > 0);
  const matches: Match[] = [];
  const dues: { inv: InvoiceRecord; due: number; depositDue: number }[] = [];
  for (const inv of open) {
    const already = await incomeForInvoice(inv.id);
    const due = Math.max(0, inv.total - already);
    const depositDue = inv.deposit > 0 && !inv.depositReceivedAt ? Math.max(0, inv.deposit - already) : 0;
    dues.push({ inv, due, depositDue });
    if (due > 0 && Math.abs(due - amount) < 0.01) matches.push({ inv, mode: "full", due });
    else if (depositDue > 0 && depositDue < due && Math.abs(depositDue - amount) < 0.01) {
      matches.push({ inv, mode: "deposit", due: depositDue });
    }
  }
  const preferred = preferInvoiceId ? matches.find((m) => m.inv.id === preferInvoiceId) : undefined;
  return { match: preferred || (matches.length === 1 ? matches[0] : null), matches, dues };
}

/** สลิปเก่าเกินไป (โอนเกิน 7 วันก่อน) = ไม่ลงเอง ให้พนักงานดู */
function slipTooOld(slip: SlipData) {
  if (!slip.transDate || !/^\d{8}$/.test(slip.transDate)) return false;
  const d = Date.parse(`${slip.transDate.slice(0, 4)}-${slip.transDate.slice(4, 6)}-${slip.transDate.slice(6, 8)}T00:00:00+07:00`);
  return Number.isFinite(d) && Date.now() - d > 7 * 24 * 60 * 60 * 1000;
}

/** Telegram ใช้ HTML — ข้อความจากสลิป/ระบบตรวจต้องกันอักษรพิเศษ */
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function slipLine(slip?: SlipData): Record<string, string> {
  if (!slip) return {};
  return {
    ยอดในสลิป: `${slip.amount.toLocaleString()} บาท`,
    ผู้โอน: esc(slip.senderName || "-"),
    เวลาโอน: [slip.transDate, slip.transTime].filter(Boolean).join(" ") || "-",
    เลขอ้างอิง: esc(slip.transRef),
  };
}

async function downloadLineContent(messageId: string, token: string) {
  const res = await fetch(`https://api-data.line.me/v2/bot/message/${encodeURIComponent(messageId)}/content`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`ดึงรูปจาก LINE ไม่ได้ (HTTP ${res.status})`);
  return { data: await res.arrayBuffer(), type: res.headers.get("content-type") || "image/jpeg" };
}

/** ข้อความสั้นตอบลูกค้าตอนพนักงานต้องตรวจเอง (คุยในแชท = ข้อความธรรมดาได้) */
const WAIT_TEXT = "ได้รับสลิปแล้วค่ะ 🙏 เดี๋ยวพนักงานตรวจสอบยอดแล้วแจ้งกลับนะคะ";

export type SlipResult =
  /** ปิดบิลแล้ว / รับมัดจำแล้ว — cards = การ์ดใบเสร็จ/ขอบคุณมัดจำที่ควรส่งลูกค้า */
  | { status: "paid" | "deposit"; invoiceId: string; cards: object[] }
  /** ไม่ได้ลงอะไร — แจ้ง Telegram ให้พนักงานตรวจแล้ว */
  | { status: "review"; reason: string };

/**
 * แกนกลาง: ผลตรวจสลิป 1 ใบ ของลูกค้า 1 คน → ลงบิล (ถ้าชัวร์) หรือส่งให้พนักงานดู
 * ใช้ทั้งรูปที่ลูกค้าส่งในแชท และปุ่มแนบสลิปในหน้าจ่ายเงิน (/app/pay/[id])
 */
export async function applySlipCheck(opts: {
  config: SiteConfig;
  customerId: string;
  who: string;
  check: Exclude<SlipCheck, { ok: false; kind: "not_slip" }>;
  preferInvoiceId?: string;
  /** แนบมาจากไหน — โชว์ใน Telegram */
  source: "chat" | "pay_page";
  /** รูปสลิป (data URL) — ส่งเข้า Telegram ต่อท้ายสรุปทุกครั้ง ให้พนักงานเห็นสลิปจริง */
  slipImage?: string;
}): Promise<SlipResult> {
  const { config, check } = opts;
  const via = opts.source === "chat" ? "แชท LINE" : "หน้าจ่ายเงิน";
  /** สรุป (ข้อความ HTML) แล้วตามด้วยรูปสลิป — รูปส่งไม่ได้ก็ยังได้สรุป */
  const notify = async (text: string) => {
    await sendTelegram(text).catch(() => null);
    if (opts.slipImage) {
      await sendTelegramPhotos([opts.slipImage], `🧾 สลิปจาก ${opts.who} (${via})`).catch(() => null);
    }
  };
  const staff = async (title: string, extra: Record<string, string>) => {
    await notify(
      formatBookingTelegram(title, {
        ลูกค้า: esc(opts.who),
        แนบมาทาง: via,
        ...extra,
        ทำต่อ: "ดูรูปสลิปด้านล่าง แล้วกดรับเงินในหลังร้านเอง",
      })
    );
  };
  const review = async (title: string, extra: Record<string, string>, reason: string): Promise<SlipResult> => {
    await staff(title, extra);
    return { status: "review", reason };
  };

  if (!check.ok) {
    if (check.kind === "error") {
      const out = check.message.startsWith(EASYSLIP_OUT);
      return review(
        out ? "⛔ แพ็กเกจ EasySlip หมด — บอทตรวจสลิปหยุดทำงาน ต้องตรวจสลิปเองจนกว่าจะเติม" : "⚠️ บอทตรวจสลิปไม่ได้ (ระบบตรวจขัดข้อง)",
        { สาเหตุ: esc(check.message.slice(0, 200)) },
        "error"
      );
    }
    return review("🚩 สลิปตรวจไม่ผ่าน — ยังไม่ได้ลงบิล", { สาเหตุ: esc(check.message), ...slipLine(check.slip) }, check.reason);
  }

  const slip = check.slip;
  if (slipTooOld(slip)) return review("🚩 สลิปเก่าเกิน 7 วัน — ยังไม่ได้ลงบิล", slipLine(slip), "old");

  const { match, dues } = await matchSlipToInvoice(opts.customerId, slip.amount, opts.preferInvoiceId);
  if (!match) {
    return review(
      "🧾 ได้สลิปจริง แต่ยอดไม่ตรงบิลไหนพอดี — ยังไม่ได้ลงบิล",
      {
        ...slipLine(slip),
        บิลค้าง:
          dues
            .map((d) => `${d.inv.id} คงเหลือ ${d.due.toLocaleString()}${d.depositDue ? ` (มัดจำ ${d.depositDue.toLocaleString()})` : ""}`)
            .join(" · ") || "-",
      },
      "amount"
    );
  }

  const actor = `บอทตรวจสลิป (${via})`;
  if (match.mode === "deposit") {
    const res = await receiveInvoiceDeposit(match.inv.id);
    if (!res.ok) {
      return review("⚠️ บอทลงมัดจำไม่สำเร็จ", { บิล: match.inv.id, สาเหตุ: res.error, ...slipLine(slip) }, "error");
    }
    await logAudit({
      actor,
      action: "receive_deposit",
      resourceType: "invoice",
      resourceId: match.inv.id,
      detail: { ลูกค้า: match.inv.customerName, มัดจำ: res.deposit, คงเหลือ: res.remaining, สลิป: slip.transRef, ส่งการ์ดขอบคุณ: "ส่ง (บอท)" },
    });
    await notify(
      formatBookingTelegram("💰 รับมัดจำแล้ว (บอทตรวจสลิป) — ส่งใบเสร็จมัดจำให้ลูกค้าแล้ว", {
        ลูกค้า: match.inv.customerName,
        น้องแมว: match.inv.catName,
        มัดจำ: `${res.deposit} บาท`,
        คงเหลือ: `${res.remaining} บาท`,
        บิล: match.inv.id,
        แนบมาทาง: via,
        ...slipLine(slip),
      })
    );
    const msgs = config.messages;
    const fresh = (await getInvoice(match.inv.id)) || match.inv;
    return {
      status: "deposit",
      invoiceId: match.inv.id,
      cards: [
        buildInvoiceDepositReceiptFlex(fresh, config, { paid: res.deposit, remaining: res.remaining }),
        buildDepositThanksFlex(
          {
            title: msgs.depositThanksTitle,
            body: renderTemplate(msgs.depositThanksBody, {
              name: match.inv.customerName,
              cat: match.inv.catName,
              amount: res.deposit.toLocaleString(),
            }),
            terms: msgs.depositTerms || [],
            amount: res.deposit,
          },
          config.cards?.depositThanks
        ),
      ],
    };
  }

  const result = await markInvoicePaid(match.inv.id, "transfer");
  if (!result.ok) {
    return review("⚠️ บอทปิดบิลไม่สำเร็จ", { บิล: match.inv.id, สาเหตุ: String(result.error), ...slipLine(slip) }, "error");
  }
  const paid = result.invoice!;
  await logAudit({
    actor,
    action: "mark_paid",
    resourceType: "invoice",
    resourceId: paid.id,
    detail: { ลูกค้า: paid.customerName, ยอด: paid.total, เก็บรอบนี้: result.settleAmount, วิธีจ่าย: "transfer", สลิป: slip.transRef },
  });
  await logAudit({
    actor,
    action: "send_receipt",
    resourceType: "invoice",
    resourceId: paid.id,
    detail: { ลูกค้า: paid.customerName, ยอด: paid.total, วิธีส่ง: "บอทตรวจสลิป" },
  });
  const gotDeposit = (result.alreadyReceived || 0) > 0;
  await notify(
    formatBookingTelegram(
      gotDeposit ? "💰 รับยอดคงเหลือแล้ว (บอทตรวจสลิป ปิดบิล) — ส่งใบเสร็จให้ลูกค้าแล้ว" : "💰 รับชำระเงินแล้ว (บอทตรวจสลิป) — ส่งใบเสร็จให้ลูกค้าแล้ว",
      {
      ลูกค้า: paid.customerName,
      น้องแมว: paid.catName,
      ยอดรอบนี้: `${result.settleAmount} บาท`,
      รวมทั้งบิล: `${paid.total} บาท`,
      แต้ม: String(paid.pointsEarned || 0),
      บิล: paid.id,
      แนบมาทาง: via,
      ...slipLine(slip),
      }
    )
  );
  await rewardReferralOnFirstVisit(result.customer);
  return { status: "paid", invoiceId: paid.id, cards: [await buildInvoiceReceiptFlex(paid, config)] };
}

let lastSlipErrorAlert = 0;
/** บอทตรวจสลิปในแชทใช้ไม่ได้ → แจ้ง Telegram ไม่เกิน 6 ชม. ครั้ง (ไม่งั้นลูกค้าส่งรูปแมวทีไรก็เด้ง) */
async function alertSlipCheckError(message: string, who: string) {
  if (Date.now() - lastSlipErrorAlert < 6 * 60 * 60 * 1000) return;
  lastSlipErrorAlert = Date.now();
  const out = message.startsWith(EASYSLIP_OUT);
  await sendTelegram(
    `${out ? "⛔ <b>EasySlip ตอบว่าโควต้า/แพ็กเกจหมด</b>" : "⚠️ <b>บอทตรวจสลิปในแชทใช้ไม่ได้ตอนนี้</b>"}\n` +
      `ตอนตรวจรูปที่ ${esc(who)} ส่งมาในแชท (รูปนี้อาจไม่ใช่สลิป)\n` +
      `สาเหตุ: ${esc(message.slice(0, 200))}\n` +
      `👉 ถ้ามีลูกค้าส่งสลิป ให้ตรวจเองในแชท LINE · ดูโควต้าจริงได้ที่ ตั้งค่า › อัตโนมัติ · แจ้งซ้ำไม่เกิน 6 ชม. ครั้ง`
  ).catch(() => null);
}

export type SlipOutcome =
  | { handled: false }
  /** ตอบลูกค้าแล้ว — messages = การ์ดใบเสร็จ/ขอบคุณ หรือข้อความ "พนักงานจะตรวจ" */
  | { handled: true; messages: object[] };

/**
 * รับรูปจากลูกค้าในแชท 1 รูป · handled:false = ไม่ใช่สลิป/ปิดอยู่ ให้ webhook ทำตามเดิม (แจ้งรอเกิน 10 นาที)
 */
export async function handleSlipImage(opts: {
  config: SiteConfig;
  lineUserId: string;
  messageId: string;
  token: string;
}): Promise<SlipOutcome> {
  if (!slipAutoOn(opts.config) || !opts.token) return { handled: false };

  const customer = await findCustomerByLine(opts.lineUserId).catch(() => undefined);
  // ลูกค้ายังไม่สมัคร = ไม่มีบิลให้จับคู่ ไม่เสียโควต้าตรวจสลิป
  if (!customer) return { handled: false };
  const open = (await listInvoices(customer.id)).filter((i) => i.status === "pending" && !i.creditClosed && i.total > 0);
  // ไม่มีบิลค้าง = รูปนี้น่าจะเป็นรูปทั่วไป (ไม่เสียโควต้าตรวจสลิป)
  if (!open.length) return { handled: false };

  let img: { data: ArrayBuffer; type: string };
  try {
    img = await downloadLineContent(opts.messageId, opts.token);
  } catch {
    return { handled: false };
  }

  const check = await verifySlipIfQr(opts.config, img.data, img.type);
  if (!check.ok && check.kind === "not_slip") return { handled: false };
  // EasySlip ตรวจไม่ได้ (โควต้าหมด/คีย์ผิด/ระบบล่ม) = ไม่รู้ด้วยซ้ำว่ารูปนี้เป็นสลิปไหม (อาจเป็นรูปแมว)
  // → ไม่ตอบลูกค้าว่า "ได้รับสลิปแล้ว" และไม่เด้ง ⛔ ทุกรูป: เตือนร้านไม่เกิน 6 ชม. ครั้ง แล้วให้ webhook ทำตามเดิม
  if (!check.ok && check.kind === "error") {
    await alertSlipCheckError(check.message, customer.name || customer.lineDisplayName || "ลูกค้า");
    return { handled: false };
  }

  const result = await applySlipCheck({
    config: opts.config,
    customerId: customer.id,
    who: customer.name || customer.lineDisplayName || "ลูกค้า",
    check,
    source: "chat",
    slipImage: `data:${img.type.split(";")[0]};base64,${Buffer.from(img.data).toString("base64")}`,
  });
  return { handled: true, messages: result.status === "review" ? [{ type: "text", text: WAIT_TEXT }] : result.cards };
}
