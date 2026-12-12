"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Icon } from "@/components/Icon";
import { EmptyState, MoreMenu, Segmented } from "@/components/ui";
import { toast } from "@/components/Toast";
import { BuyerSheet } from "@/components/BuyerSheet";
import {
  DocPdfButton,
  InvoiceDocument,
  docDatesOf,
  docNumberOf,
  dmy,
  money,
  type DocDates,
  type Data,
  type Kind,
} from "@/components/InvoiceDocument";

/**
 * เอกสารทางการจากบิล — ใบเสนอราคา / ใบแจ้งหนี้ / ใบเสร็จรับเงิน (ใบกำกับภาษีถ้าร้านจด VAT)
 * ออกในนามบริษัทได้ (ชื่อ ที่อยู่ เลขผู้เสียภาษี สาขาของผู้ซื้อ) · ส่งทาง LINE · บันทึก PDF · พิมพ์
 * เลขที่เอกสารออกตอนส่ง/บันทึก/พิมพ์ครั้งแรก แล้วคงที่ (ออกซ้ำได้เลขเดิม)
 */


export default function InvoiceDocPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const search = useSearchParams();
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [kind, setKind] = useState<Kind>((search.get("type") as Kind) || "receipt");
  const [withCopy, setWithCopy] = useState(true);
  const [editBuyer, setEditBuyer] = useState(false);
  const [editDates, setEditDates] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = () =>
    fetch(`/api/invoice-docs?invoiceId=${encodeURIComponent(id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Data | null) => {
        setData(d);
        // ยังไม่จ่ายเงิน → เปิดเป็นใบแจ้งหนี้แทนใบเสร็จ
        if (d && d.invoice.status !== "paid" && !search.get("type")) setKind("invoice");
      })
      .finally(() => setLoading(false));

  useEffect(() => {
    load();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const inv = data?.invoice;
  const seller = data?.seller;
  const doc = data?.doc;
  const vat = !!seller?.vatRegistered;
  const docNo = docNumberOf(doc, kind);
  const backHref = search.get("from") === "docs" ? "/admin/billing/docs" : "/admin/billing";

  /** ออกเลขที่ก่อน (ครั้งแรก) — ส่ง/บันทึก/พิมพ์ทุกทางต้องมีเลขที่บนเอกสาร */
  const ensureNumber = async (): Promise<Data | null> => {
    if (!data || !inv) return null;
    if (docNo) return data;
    const res = await fetch("/api/invoice-docs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoiceId: inv.id, issue: kind }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(d.error === "not_paid" ? "ออกใบเสร็จได้หลังรับเงินแล้วเท่านั้น" : "ออกเลขที่เอกสารไม่สำเร็จ", "error");
      return null;
    }
    const next = { ...data, doc: d.doc };
    setData(next);
    return next;
  };

  const saveBuyer = async (payload: Record<string, unknown>) => {
    if (!inv) return;
    const res = await fetch("/api/invoice-docs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoiceId: inv.id, ...payload }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast("บันทึกไม่สำเร็จ", "error");
      return;
    }
    setData((cur) => (cur ? { ...cur, doc: d.doc || cur.doc, fromProfile: false } : cur));
    setEditBuyer(false);
    toast(payload.remember ? "บันทึกแล้ว และจำไว้ใช้กับบิลถัดไป" : "บันทึกข้อมูลผู้ซื้อแล้ว", "success");
  };

  /** แก้วันที่ / ครบกำหนด บนเอกสาร — ช่องว่าง = กลับไปคิดอัตโนมัติ */
  const saveDates = async (next: DocDates) => {
    if (!inv) return;
    setBusy(true);
    const res = await fetch("/api/invoice-docs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoiceId: inv.id, dates: next }),
    });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      toast("บันทึกวันที่ไม่สำเร็จ", "error");
      return;
    }
    setData((cur) => (cur ? { ...cur, doc: { ...cur.doc, dates: d.dates || next } } : cur));
    setEditDates(false);
    toast("บันทึกวันที่บนเอกสารแล้ว", "success");
  };

  const print = async () => {
    setBusy(true);
    const ok = await ensureNumber();
    setBusy(false);
    // รอให้เลขที่ขึ้นบนหน้าก่อนเปิดหน้าต่างพิมพ์
    if (ok) setTimeout(() => window.print(), 150);
  };

  const sendLine = async () => {
    if (!inv) return;
    setBusy(true);
    const res = await fetch("/api/invoice-docs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoiceId: inv.id, send: kind }),
    });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (d.doc) setData((cur) => (cur ? { ...cur, doc: d.doc } : cur));
    if (res.ok) return toast("ส่งเอกสารให้ลูกค้าทาง LINE แล้ว", "success");
    toast(
      d.error === "no_line"
        ? "ลูกค้ายังไม่ได้ผูก LINE — ใช้ ⋯ › คัดลอกลิงก์ แล้วส่งเองได้"
        : d.error === "not_paid"
          ? "ออกใบเสร็จได้หลังรับเงินแล้วเท่านั้น"
          : d.error === "line_failed"
            ? "ส่ง LINE ไม่สำเร็จ — ลองคัดลอกลิงก์ส่งเองแทน"
            : "ส่งไม่สำเร็จ",
      "error"
    );
  };

  const copyLink = async () => {
    if (!inv) return;
    setBusy(true);
    const res = await fetch("/api/invoice-docs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoiceId: inv.id, link: kind }),
    });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok || !d.url) {
      toast(d.error === "not_paid" ? "ออกใบเสร็จได้หลังรับเงินแล้วเท่านั้น" : "สร้างลิงก์ไม่สำเร็จ", "error");
      return;
    }
    setData((cur) => (cur ? { ...cur, doc: d.doc } : cur));
    try {
      await navigator.clipboard.writeText(d.url);
      toast("คัดลอกลิงก์เอกสารแล้ว ส่งให้ลูกค้าได้เลย", "success");
    } catch {
      window.prompt("คัดลอกลิงก์นี้ไปส่งให้ลูกค้า", d.url);
    }
  };

  if (loading) return <p className="py-10 text-center text-sm text-brown-soft">กำลังโหลด…</p>;
  if (!data || !inv || !seller || !doc) {
    return (
      <div className="rounded-catcha bg-card pb-6 text-center shadow-catcha-sm">
        <EmptyState icon="receipt" title="ไม่พบบิลนี้" sub="อาจถูกลบไปแล้ว" />
        <Link href="/admin/billing" className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-paper px-4 text-xs font-bold text-brown">
          <Icon name="back" size={15} />
          กลับหน้าบิล
        </Link>
      </div>
    );
  }

  const copies = kind === "receipt" && withCopy ? (["ต้นฉบับ", "สำเนา"] as const) : (["ต้นฉบับ"] as const);
  const btn = "flex min-h-[48px] items-center justify-center gap-1.5 rounded-full text-sm font-extrabold disabled:opacity-50";

  return (
    <div>
      {/* แถบเครื่องมือ (ไม่พิมพ์) */}
      <div className="mb-4 space-y-3 print:hidden">
        <div className="flex items-center gap-2">
          <Link href={backHref} aria-label="กลับ" className="flex h-10 w-10 items-center justify-center rounded-full bg-paper text-brown">
            <Icon name="back" size={18} />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brown-soft">Documents</p>
            <p className="truncate text-sm font-extrabold text-catcha-chocolate">
              {inv.customerName} · {money(inv.total)} ฿
            </p>
          </div>
          <MoreMenu
            items={[
              { label: "พิมพ์", icon: "receipt", onClick: print, disabled: busy },
              { label: "คัดลอกลิงก์ให้ลูกค้า", icon: "link", onClick: copyLink, disabled: busy },
              { label: "เอกสารที่ออกแล้วทั้งหมด", icon: "inbox", onClick: () => window.open("/admin/billing/docs", "_self") },
            ]}
          />
        </div>
        <Segmented
          value={kind}
          onChange={(k) => {
            if (k === "receipt" && inv.status !== "paid") {
              toast("บิลนี้ยังไม่ได้รับเงิน — ออกใบเสร็จได้หลังรับชำระ", "error");
              return;
            }
            setKind(k);
          }}
          options={[
            { id: "quote", label: "ใบเสนอราคา" },
            { id: "invoice", label: "ใบแจ้งหนี้" },
            { id: "receipt", label: vat ? "ใบกำกับภาษี" : "ใบเสร็จ" },
          ]}
        />
        <button
          type="button"
          onClick={() => setEditBuyer(true)}
          className="flex min-h-[56px] w-full items-center gap-3 rounded-catcha-sm border border-catcha-line bg-card px-3 text-left shadow-catcha-sm"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-honey/35 text-catcha-chocolate">
            <Icon name="team" size={18} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-extrabold text-catcha-chocolate">
              {doc.buyer ? doc.buyer.name : "ออกในนามบริษัท / นิติบุคคล"}
            </span>
            <span className="block truncate text-[11px] text-brown-soft">
              {doc.buyer
                ? [data.fromProfile && "ข้อมูลที่จำไว้ของลูกค้า", doc.buyer.taxId && `เลขผู้เสียภาษี ${doc.buyer.taxId}`, doc.buyer.branch]
                    .filter(Boolean)
                    .join(" · ") || "แตะเพื่อแก้ไข"
                : data.suggestedBuyer
                  ? `ใช้ข้อมูลครั้งก่อนได้: ${data.suggestedBuyer.name}`
                  : "ใส่ชื่อบริษัท ที่อยู่ เลขผู้เสียภาษี — ไม่ใส่ = ออกในชื่อลูกค้า"}
            </span>
          </span>
          <Icon name="chevron" size={16} className="text-brown-faint" />
        </button>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setEditDates(true)}
            className="flex min-h-[48px] items-center gap-2 rounded-catcha-sm border border-catcha-line bg-card px-3 text-left shadow-catcha-sm"
          >
            <Icon name="calendar" size={17} className="shrink-0 text-catcha-chocolate" />
            <span className="min-w-0 flex-1">
              <span className="block text-[12px] font-extrabold text-catcha-chocolate">แก้วันที่</span>
              <span className="block truncate text-[10px] text-brown-soft">
                {(() => {
                  const dd = docDatesOf(data, kind);
                  return dd.until
                    ? `${dmy(dd.date)} · ${kind === "quote" ? "ถึง" : "ครบ"} ${dmy(dd.until)}`
                    : dmy(dd.date);
                })()}
              </span>
            </span>
          </button>
          {inv.status === "paid" ? (
            <span className="flex min-h-[48px] items-center rounded-catcha-sm bg-paper px-3 text-[10px] leading-snug text-brown-soft">
              บิลรับเงินแล้ว แก้รายการ/ราคาไม่ได้
            </span>
          ) : (
            <Link
              href={`/admin/billing?edit=${encodeURIComponent(inv.id)}`}
              className="flex min-h-[48px] items-center gap-2 rounded-catcha-sm border border-catcha-line bg-card px-3 shadow-catcha-sm"
            >
              <Icon name="edit" size={17} className="shrink-0 text-catcha-chocolate" />
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] font-extrabold text-catcha-chocolate">แก้รายการ / ราคา</span>
                <span className="block truncate text-[10px] text-brown-soft">เปิดแก้บิลนี้</span>
              </span>
            </Link>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-brown-soft">
          <span>
            เลขที่: <b className="text-brown">{docNo || "ออกให้อัตโนมัติเมื่อส่ง / บันทึก / พิมพ์"}</b>
          </span>
          {kind === "receipt" && (
            <label className="flex min-h-[36px] items-center gap-1.5 font-bold">
              <input type="checkbox" checked={withCopy} onChange={(e) => setWithCopy(e.target.checked)} className="h-4 w-4 accent-latte-deep" />
              พิมพ์สำเนาด้วย
            </label>
          )}
        </div>
        {vat && kind === "receipt" && !doc.buyer?.taxId && (
          <p className="flex gap-2 rounded-catcha-sm bg-honey/20 px-3 py-2 text-[11px] font-bold text-catcha-chocolate">
            <Icon name="alert" size={15} className="mt-px shrink-0" />
            ลูกค้าบริษัทที่จะใช้ใบกำกับภาษีเต็มรูป ต้องมีชื่อ ที่อยู่ และเลขผู้เสียภาษีของผู้ซื้อ
          </p>
        )}
        {!seller.taxId && (
          <p className="flex gap-2 rounded-catcha-sm bg-paper px-3 py-2 text-[11px] text-brown-soft">
            <Icon name="settings" size={15} className="mt-px shrink-0" />
            ยังไม่ได้ใส่เลขผู้เสียภาษีของร้าน — ตั้งได้ที่ ตั้งค่า › ร้าน
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={sendLine}
            disabled={busy}
            className={`${btn} ${data.hasLine ? "bg-catcha-chocolate text-card" : "bg-paper text-brown-soft"}`}
          >
            <Icon name="send" size={16} />
            ส่งทาง LINE
          </button>
          <DocPdfButton
            data={data}
            kind={kind}
            copies={copies}
            prepare={ensureNumber}
            className={`${btn} border border-catcha-line bg-card text-catcha-chocolate`}
          />
        </div>
        {!data.hasLine && (
          <p className="text-center text-[11px] text-brown-soft">ลูกค้ายังไม่ผูก LINE — บันทึก PDF แล้วส่งเอง หรือใช้ ⋯ › คัดลอกลิงก์</p>
        )}
      </div>

      <InvoiceDocument data={data} kind={kind} copies={copies} />

      {editDates && (
        <DocDatesSheet
          kind={kind}
          data={data}
          busy={busy}
          onClose={() => setEditDates(false)}
          onSave={saveDates}
        />
      )}

      {editBuyer && (
        <BuyerSheet
          initial={doc.buyer || data.suggestedBuyer}
          note={doc.note || ""}
          fallbackName={inv.customerName}
          onClose={() => setEditBuyer(false)}
          onSave={(b, note, remember) => saveBuyer({ buyer: b, note, remember })}
          onUseCustomer={doc.buyer ? (remember) => saveBuyer({ useCustomer: true, note: doc.note || "", remember }) : undefined}
        />
      )}
    </div>
  );
}

/** ISO → "YYYY-MM-DD" ตามเวลาไทย (ค่าใน <input type="date">) */
const ymd = (iso?: string) => {
  if (!iso) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
};

/** แผ่นแก้วันที่บนเอกสาร: วันที่ + ครบกำหนด (ใบแจ้งหนี้) / ยืนราคาถึง (ใบเสนอราคา) */
function DocDatesSheet({
  kind,
  data,
  busy,
  onClose,
  onSave,
}: {
  kind: Kind;
  data: Data;
  busy: boolean;
  onClose: () => void;
  onSave: (d: DocDates) => void;
}) {
  const cur = data.doc.dates || {};
  const shown = docDatesOf(data, kind);
  const dateKey = kind === "quote" ? "quoteDate" : kind === "invoice" ? "invoiceDate" : "receiptDate";
  const untilKey = kind === "quote" ? "quoteUntil" : kind === "invoice" ? "invoiceDue" : undefined;
  const [date, setDate] = useState(ymd(shown.date));
  const [until, setUntil] = useState(ymd(shown.until));
  const days = kind === "quote" ? (data.seller.quoteValidDays ?? 30) : (data.seller.invoiceDueDays ?? 7);
  const field = "mt-1 min-h-[44px] w-full rounded-xl border border-catcha-line bg-paper px-3 py-2 text-sm";
  const save = () => {
    const next: DocDates = { ...cur };
    // ตรงกับค่าอัตโนมัติ = ไม่ต้องเก็บ (ปล่อยให้คิดเอง)
    next[dateKey] = date && date !== ymd(shown.autoDate) ? date : undefined;
    if (untilKey) {
      const autoUntil = date
        ? new Date(new Date(`${date}T00:00:00+07:00`).getTime() + days * 86400000).toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" })
        : "";
      next[untilKey] = until && until !== autoUntil ? until : undefined;
    }
    onSave(next);
  };
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center sm:p-4 print:hidden" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-catcha bg-card p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-catcha sm:rounded-catcha"
      >
        <div className="mb-3 flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brown-soft">Dates</p>
            <p className="text-base font-extrabold text-catcha-chocolate">แก้วันที่บนเอกสาร</p>
          </div>
          <button type="button" aria-label="ปิด" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-paper text-brown">
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="space-y-2.5">
          <label className="block text-xs font-bold text-brown-soft">
            วันที่
            <input
              type="date"
              value={date}
              onChange={(e) => {
                const v = e.target.value;
                // ยังไม่เคยตั้งครบกำหนดเอง → เลื่อนตามวันที่ให้อัตโนมัติ
                if (untilKey && !cur[untilKey] && v) {
                  setUntil(
                    new Date(new Date(`${v}T00:00:00+07:00`).getTime() + days * 86400000).toLocaleDateString("en-CA", {
                      timeZone: "Asia/Bangkok",
                    })
                  );
                }
                setDate(v);
              }}
              className={field}
            />
          </label>
          {untilKey && (
            <label className="block text-xs font-bold text-brown-soft">
              {kind === "quote" ? "ยืนราคาถึง" : "ครบกำหนด"}
              <input type="date" value={until} min={date || undefined} onChange={(e) => setUntil(e.target.value)} className={field} />
              <span className="mt-1 block text-[10px] font-normal text-brown-faint">
                ค่าเริ่มต้น {days} วันหลังวันที่เอกสาร — เปลี่ยนจำนวนวันได้ที่ ตั้งค่า › ร้าน
              </span>
            </label>
          )}
          <p className="text-[10px] text-brown-faint">แก้เฉพาะเอกสารใบนี้ · เลขที่เอกสารคงเดิม</p>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onSave({ ...cur, [dateKey]: undefined, ...(untilKey ? { [untilKey]: undefined } : {}) })}
            className="min-h-[48px] rounded-full bg-paper text-sm font-bold text-brown disabled:opacity-50"
          >
            ใช้วันที่อัตโนมัติ
          </button>
          <button
            type="button"
            disabled={busy || !date}
            onClick={save}
            className="min-h-[48px] rounded-full bg-catcha-chocolate text-sm font-extrabold text-card disabled:opacity-50"
          >
            บันทึก
          </button>
        </div>
      </div>
    </div>
  );
}
