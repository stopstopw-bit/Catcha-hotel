"use client";

import {
  CUSTOMER_FONTS,
  DEFAULT_CUSTOMER_FONT,
  clampCustomerSize,
  customerFontHref,
  validCustomerColor,
  type CustomerTextConfig,
} from "@/lib/customer-fonts";
import { FLEA_PROOF_OPTIONS, fleaFreshDays, fleaInFlow, fleaProofMode } from "@/lib/flea-update";
import type { IntakeRules } from "@/lib/intake-rules";

import { savedPopup } from "@/components/Toast";
import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import type { SiteConfig, BoardingRuleBlock } from "@/lib/config-types";
import type { RoomType } from "@/lib/business";
import { programSizeKg, programSizes, resolveGroomPrograms, type GroomProgram, type GroomSize } from "@/lib/grooming-prices";
import { adminJson } from "@/lib/admin-fetch";
import { toJpegDataUrl } from "@/lib/image-convert";
import { ExportSheetsButton } from "@/components/ExportSheetsButton";
import { Icon } from "@/components/Icon";
import { useConfig } from "@/components/ConfigProvider";
import { FEATURES, FEATURE_GROUPS, isFeatureOn, type FeatureKey } from "@/lib/features";
import {
  TIMELINE_LABEL_DEFAULTS,
  TIMELINE_LABEL_FIELDS,
  type BookingTimelineConfig,
  type TimelineLabelKey,
  type TimelineStepKey,
} from "@/lib/booking-timeline";
import { GROOM_EXTRA_CARDS, groomCardsOf, groomVaccineOnce } from "@/lib/intake-rules";
import { REFERRAL_DEFAULT, referralReward } from "@/lib/referral";
import { NumInput } from "@/components/NumInput";
import { resolveBelongings } from "@/lib/belongings-shared";
import { defaultEnPoster, ROOM_EN_POSTERS } from "@/lib/en-posters";
import { AI_CHAT_FACTS_DEFAULT } from "@/lib/ai-chat-defaults";
import { BUILT_IN_REWARD_IMAGES, DEFAULT_POINTS_DISCOUNT_LABEL, rewardImageUrl } from "@/lib/points-reward";

type Tab =
  | "features"
  | "shop"
  | "payment"
  | "linePromos"
  | "messages"
  | "automation"
  | "aiChat"
  | "lists"
  | "rooms"
  | "groomPrograms"
  | "boardingRules"
  | "roomsPageBlocks"
  | "groomingPageBlocks"
  | "grooming"
  | "points"
  | "crm"
  | "advanced";

/** หน้าตั้งค่าแบบแอป: เปิดมาเป็นรายการหมวด แตะเข้าไปทีละหมวด (แทนแท็บ 14 อันที่ต้องเลื่อนข้าง) */
const TAB_GROUPS: { title: string; items: { id: Tab; icon: string; hint?: string }[] }[] = [
  {
    title: "Features",
    items: [{ id: "features", icon: "grid", hint: "เลือกว่าร้านใช้เมนูไหนบ้าง ปิดแล้วซ่อนทั้งหลังร้านและในแอปลูกค้า" }],
  },
  {
    title: "Shop",
    items: [
      { id: "shop", icon: "home", hint: "ชื่อร้าน ช่องทางติดต่อ ที่อยู่" },
      { id: "payment", icon: "wallet", hint: "บัญชีรับโอน" },
      { id: "lists", icon: "doc" },
      { id: "points", icon: "star", hint: "อัตราแต้มสะสม" },
      { id: "crm", icon: "users" },
    ],
  },
  {
    title: "Hotel",
    items: [
      { id: "rooms", icon: "bed", hint: "ประเภทห้องและราคา" },
      { id: "boardingRules", icon: "receipt", hint: "หน้ากฎการฝากของลูกค้า" },
      { id: "roomsPageBlocks", icon: "grid", hint: "เนื้อหาท้ายหน้าห้องพัก" },
    ],
  },
  {
    title: "Grooming",
    items: [
      { id: "grooming", icon: "bath" },
      { id: "groomPrograms", icon: "sparkle", hint: "โปรแกรมและราคาอาบน้ำ" },
      { id: "groomingPageBlocks", icon: "grid", hint: "เนื้อหาท้ายหน้าอาบน้ำ" },
    ],
  },
  {
    title: "Messages",
    items: [
      { id: "messages", icon: "message" },
      { id: "automation", icon: "clock" },
      { id: "aiChat", icon: "message", hint: "ให้ ChatGPT ช่วยตอบแชท LINE ลูกค้า" },
    ],
  },
  { title: "System", items: [{ id: "advanced", icon: "settings", hint: "แก้ค่าทั้งหมดแบบ JSON" }] },
];

const TABS: { id: Tab; label: string }[] = [
  { id: "features", label: "เปิด/ปิดฟีเจอร์" },
  { id: "shop", label: "ร้าน" },
  { id: "payment", label: "บัญชี" },
  { id: "linePromos", label: "โปรลดเฉพาะรายการ" },
  { id: "messages", label: "ข้อความ" },
  { id: "automation", label: "อัตโนมัติ" },
  { id: "aiChat", label: "AI ตอบแชท" },
  { id: "lists", label: "รายการ" },
  { id: "rooms", label: "ห้อง" },
  { id: "groomPrograms", label: "โปรแกรมอาบน้ำ" },
  { id: "boardingRules", label: "กฎระเบียบ" },
  { id: "roomsPageBlocks", label: "เนื้อหาห้องพัก" },
  { id: "groomingPageBlocks", label: "เนื้อหาอาบน้ำ" },
  { id: "grooming", label: "อาบน้ำ" },
  { id: "points", label: "แต้ม" },
  { id: "crm", label: "ลูกค้า" },
  { id: "advanced", label: "ขั้นสูง" },
];

export default function SettingsPage() {
  const [config, setConfig] = useState<SiteConfig | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [jsonText, setJsonText] = useState("");
  // เมนูหลังร้านอ่านค่าจาก ConfigProvider — บันทึกแล้วต้องรีเฟรชให้เมนูที่ปิด/เปิดอัปเดตทันที
  const { refresh: refreshShared } = useConfig();

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const result = await adminJson<{ config: SiteConfig }>("/api/config");
    if (result.ok && result.data.config) {
      setConfig(result.data.config);
      setJsonText(JSON.stringify(result.data.config, null, 2));
    } else {
      setConfig(null);
      setError(result.ok ? "โหลดข้อมูลไม่สำเร็จ" : result.error);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // เปิดหมวดตรงจากลิงก์ เช่น /admin/settings?tab=linePromos (ปุ่ม "ตั้งโปร" ในหน้าออกบิล)
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t && TABS.some((x) => x.id === t)) setTab(t as Tab);
  }, []);

  const save = async (patch: Partial<SiteConfig>) => {
    setSaving(true);
    setMsg("");
    const res = await fetch("/api/config", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ patch }),
    });
    const data = await res.json();
    if (res.ok) {
      setConfig(data.config);
      setJsonText(JSON.stringify(data.config, null, 2));
      setMsg("บันทึกแล้ว — หน้าลูกค้าอัปเดตทันที");
      savedPopup("บันทึกการตั้งค่าแล้ว", ["หน้าลูกค้าอัปเดตทันที"]);
      void refreshShared();
    } else {
      setMsg("บันทึกไม่สำเร็จ");
    }
    setSaving(false);
    setTimeout(() => setMsg(""), 3000);
  };

  const saveJson = async () => {
    try {
      const parsed = JSON.parse(jsonText) as SiteConfig;
      setSaving(true);
      const res = await fetch("/api/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "replace", config: parsed }),
      });
      const data = await res.json();
      if (res.ok) {
        setConfig(data.config);
        setMsg("นำเข้า config สำเร็จ");
      }
    } catch {
      setMsg("JSON ไม่ถูกต้อง");
    }
    setSaving(false);
  };

  if (loading) {
    return <p className="text-center text-sm text-brown-soft py-10">กำลังโหลด…</p>;
  }

  if (!config) {
    return (
      <div className="py-10 text-center">
        <p className="text-sm font-bold text-wait">{error || "โหลดไม่สำเร็จ"}</p>
        <button
          type="button"
          onClick={load}
          className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-full bg-catcha-chocolate px-5 text-xs font-bold text-card"
        >
          ลองใหม่
        </button>
      </div>
    );
  }

  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brown-soft">Settings</p>
      <h1 className="text-xl font-extrabold text-catcha-chocolate">ตั้งค่าระบบ</h1>
      <p className="mb-4 mt-0.5 text-xs text-brown-soft">
        แก้รูป ราคา โปร ข้อมูลร้าน — ไม่ต้องแก้โค้ด · v{config.version}
      </p>

      {msg && (
        <p className="sticky top-2 z-20 mb-3 flex items-center gap-2 rounded-full bg-catcha-chocolate px-4 py-2.5 text-xs font-bold text-card shadow-catcha">
          <Icon name={msg.includes("ไม่") ? "alert" : "check"} size={16} />
          {msg}
        </p>
      )}

      {tab === null ? (
        <div className="space-y-4">
          {TAB_GROUPS.map((g) => (
            <section key={g.title}>
              <p className="mb-1.5 px-1 text-[11px] font-bold uppercase tracking-[0.12em] text-brown-soft">
                {g.title}
              </p>
              <ul className="divide-y divide-catcha-line overflow-hidden rounded-catcha bg-card shadow-catcha-sm">
                {g.items.map((it) => (
                  <li key={it.id}>
                    <button
                      type="button"
                      onClick={() => setTab(it.id)}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-honey/30 text-catcha-chocolate">
                        <Icon name={it.icon} size={18} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-catcha-chocolate">
                          {TABS.find((t) => t.id === it.id)?.label}
                        </span>
                        {it.hint ? (
                          <span className="block truncate text-[11px] text-brown-soft">{it.hint}</span>
                        ) : null}
                      </span>
                      <Icon name="chevron" size={16} className="text-brown-faint" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <Link
            href="/admin/promos"
            className="flex items-center gap-3 rounded-catcha bg-card px-4 py-3 shadow-catcha-sm"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-latte/30 text-catcha-chocolate">
              <Icon name="sparkle" size={18} />
            </span>
            <span className="flex-1 text-sm font-bold text-catcha-chocolate">จัดการโปรโมชั่น</span>
            <Icon name="chevron" size={16} className="text-brown-faint" />
          </Link>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setTab(null)}
          className="mb-4 inline-flex items-center gap-1.5 rounded-full bg-card px-3.5 py-2 text-xs font-bold text-catcha-chocolate shadow-catcha-sm"
        >
          <Icon name="back" size={16} />
          ตั้งค่าทั้งหมด
          <span className="text-brown-faint">· {TABS.find((t) => t.id === tab)?.label}</span>
        </button>
      )}

      {tab === "features" && (
        <FeaturesTab config={config} saving={saving} onSave={save} />
      )}
      {tab === "shop" && (
        <>
          <ShopTab config={config} saving={saving} onSave={save} />
          <CustomerTextCard config={config} saving={saving} onSave={save} />
        </>
      )}
      {tab === "payment" && (
        <PaymentTab config={config} saving={saving} onSave={save} />
      )}
      {tab === "linePromos" && (
        // ย้ายไปรวมที่หน้าโปรโมชั่นแล้ว — ลิงก์เก่ายังพาไปถูกที่
        <Link
          href="/admin/promos"
          className="block rounded-catcha bg-card p-4 text-sm font-bold text-catcha-chocolate shadow-catcha-sm"
        >
          โปรลดเฉพาะรายการ / แถมคืนฟรี ย้ายไปอยู่หน้าโปรโมชั่นแล้ว →
        </Link>
      )}
      {tab === "messages" && (
        <MessagesTab config={config} saving={saving} onSave={save} />
      )}
      {tab === "automation" && (
        <AutomationTab config={config} saving={saving} onSave={save} />
      )}
      {tab === "aiChat" && (
        <AiChatTab config={config} saving={saving} onSave={save} />
      )}
      {tab === "lists" && (
        <div className="space-y-4">
          <ListsTab config={config} saving={saving} onSave={save} />
          <BelongingsSettings config={config} saving={saving} onSave={save} />
        </div>
      )}
      {tab === "rooms" && (
        <RoomsTab config={config} saving={saving} onSave={save} />
      )}
      {tab === "groomPrograms" && (
        <GroomProgramsTab config={config} saving={saving} onSave={save} />
      )}
      {tab === "boardingRules" && (
        <ContentBlocksTab
          config={config}
          saving={saving}
          onSave={save}
          field="boardingRules"
          hint="เนื้อหาหน้ากฎระเบียบการฝาก (ฝั่งลูกค้า ในหน้าบริการ) — ใส่ได้ทั้งรูปและ/หรือข้อความต่อบล็อก เรียงลำดับได้ตามต้องการ"
          saveLabel="บันทึกกฎระเบียบ"
        />
      )}
      {tab === "roomsPageBlocks" && (
        <ContentBlocksTab
          config={config}
          saving={saving}
          onSave={save}
          field="roomsPageBlocks"
          hint="เนื้อหาเสริมท้ายหน้าห้องพัก (ทั้งหน้า SEO /cat-hotel และหน้าห้องพักในแอปลูกค้า) — จะเพิ่มแค่รูป แค่ข้อความ หรือทั้งคู่ต่อบล็อกก็ได้"
          saveLabel="บันทึกเนื้อหาห้องพัก"
        />
      )}
      {tab === "groomingPageBlocks" && (
        <ContentBlocksTab
          config={config}
          saving={saving}
          onSave={save}
          field="groomingPageBlocks"
          hint="เนื้อหาเสริมท้ายหน้าอาบน้ำ (ทั้งหน้า SEO /cat-bath และหน้าอาบน้ำในแอปลูกค้า) — จะเพิ่มแค่รูป แค่ข้อความ หรือทั้งคู่ต่อบล็อกก็ได้"
          saveLabel="บันทึกเนื้อหาอาบน้ำ"
        />
      )}
      {tab === "grooming" && (
        <GroomingTab config={config} saving={saving} onSave={save} />
      )}
      {tab === "points" && (
        <PointsTab config={config} saving={saving} onSave={save} />
      )}
      {tab === "crm" && (
        <CrmTab config={config} saving={saving} onSave={save} />
      )}
      {tab === "advanced" && (
        <AdvancedTab
          jsonText={jsonText}
          setJsonText={setJsonText}
          saving={saving}
          onSaveJson={saveJson}
          onExport={() => navigator.clipboard.writeText(jsonText)}
        />
      )}
    </div>
  );
}

function ShopTab({
  config,
  saving,
  onSave,
}: {
  config: SiteConfig;
  saving: boolean;
  onSave: (p: Partial<SiteConfig>) => void;
}) {
  const [form, setForm] = useState(config.business);

  useEffect(() => {
    setForm(config.business);
  }, [config.business]);

  return (
    <form
      className="space-y-3 rounded-catcha bg-card p-4 shadow-catcha-sm"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ business: form });
      }}
    >
      <Field label="ชื่อร้าน" value={form.name} onChange={(v) => setForm({ ...form, name: v })} />
      <Field label="LINE OA" value={form.lineOa} onChange={(v) => setForm({ ...form, lineOa: v })} />
      <Field
        label="เบอร์โทร (คั่นด้วย ,)"
        value={form.phones.join(", ")}
        onChange={(v) => setForm({ ...form, phones: v.split(",").map((s) => s.trim()) })}
      />
      <Field label="Google Maps URL" value={form.maps} onChange={(v) => setForm({ ...form, maps: v })} />
      <Field label="Facebook" value={form.facebook} onChange={(v) => setForm({ ...form, facebook: v })} />
      <Field
        label="ลิงก์รีวิว (Google) — ส่งให้ลูกค้ารีวิว"
        value={form.reviewUrl || ""}
        onChange={(v) => setForm({ ...form, reviewUrl: v })}
      />
      <Field
        label="คำในปุ่มรีวิว"
        value={form.reviewButtonText || ""}
        onChange={(v) => setForm({ ...form, reviewButtonText: v })}
      />
      <Field label="ที่อยู่ (ไทย)" value={form.location.th} onChange={(v) => setForm({ ...form, location: { ...form.location, th: v } })} />
      <Field label="ที่อยู่ (EN)" value={form.location.en} onChange={(v) => setForm({ ...form, location: { ...form.location, en: v } })} />
      <div className="rounded-catcha-sm border border-catcha-line bg-paper px-3 py-3">
        <p className="mb-1 text-xs font-extrabold text-catcha-chocolate">เอกสารภาษี · ใบเสร็จ / ใบเสนอราคา</p>
        <p className="mb-2 text-[10px] text-brown-faint">
          ข้อมูลผู้ขายที่โชว์บนใบเสนอราคา ใบแจ้งหนี้ และใบเสร็จรับเงิน (ออกได้จากเมนู ⋯ ของแต่ละบิล)
        </p>
        <div className="space-y-2">
          <DocLogoField value={form.docLogo || ""} onChange={(v) => setForm({ ...form, docLogo: v || undefined })} />
          <Field
            label="ชื่อตามทะเบียน (ไม่ใส่ = ใช้ชื่อร้าน)"
            value={form.legalName || ""}
            onChange={(v) => setForm({ ...form, legalName: v })}
          />
          <Field
            label="เลขประจำตัวผู้เสียภาษี (13 หลัก)"
            value={form.taxId || ""}
            onChange={(v) => setForm({ ...form, taxId: v })}
          />
          <Field
            label="สาขา (เช่น สำนักงานใหญ่)"
            value={form.taxBranch || ""}
            onChange={(v) => setForm({ ...form, taxBranch: v })}
          />
          <Toggle
            label="จดทะเบียน VAT แล้ว (ใบเสร็จเป็นใบกำกับภาษี แยก VAT)"
            checked={!!form.vatRegistered}
            onChange={(v) => setForm({ ...form, vatRegistered: v })}
          />
          {form.vatRegistered && (
            <Field
              label="อัตรา VAT (%) — ราคาในร้านถือว่ารวม VAT แล้ว"
              type="number"
              value={String(form.vatRate ?? 7)}
              onChange={(v) => setForm({ ...form, vatRate: Math.min(30, Math.max(0, Number(v) || 0)) })}
            />
          )}
          <div className="grid grid-cols-2 gap-2">
            <Field
              label="ใบแจ้งหนี้ครบกำหนด (วัน)"
              type="number"
              value={String(form.invoiceDueDays ?? 7)}
              onChange={(v) => setForm({ ...form, invoiceDueDays: Math.min(365, Math.max(0, Math.round(Number(v) || 0))) })}
            />
            <Field
              label="ใบเสนอราคายืนราคา (วัน)"
              type="number"
              value={String(form.quoteValidDays ?? 30)}
              onChange={(v) => setForm({ ...form, quoteValidDays: Math.min(365, Math.max(0, Math.round(Number(v) || 0))) })}
            />
          </div>
          <p className="text-[10px] text-brown-faint">แก้วันที่ / ครบกำหนดรายใบได้ที่หน้าเอกสารของบิลนั้น</p>
        </div>
      </div>
      <Field
        label="อัตราแต้ม (บาท = 1 แต้ม)"
        type="number"
        value={String(form.pointsRate)}
        onChange={(v) => setForm({ ...form, pointsRate: Number(v) || 100 })}
      />
      <div className="rounded-catcha-sm border border-catcha-line bg-paper px-3 py-3">
        <p className="mb-1 text-xs font-extrabold text-catcha-chocolate">แพ็กห้องรายเดือน</p>
        <p className="mb-2 text-[10px] text-brown-faint">
          ลูกค้าเลือกห้องแต่ละแบบกี่คืน ราคาคิดจากราคาเต็มแล้วลดตาม % นี้ (ปรับเป็นรายเคสตอนขายได้)
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Field
            label="ส่วนลด (%)"
            type="number"
            value={String(form.roomPlanDiscountPct ?? 30)}
            onChange={(v) =>
              setForm({ ...form, roomPlanDiscountPct: Math.min(100, Math.max(0, Number(v) || 0)) })
            }
          />
          <Field
            label="รวมกี่คืนขึ้นไปถึงลด"
            type="number"
            value={String(form.roomPlanMinNights ?? 30)}
            onChange={(v) => setForm({ ...form, roomPlanMinNights: Math.max(1, Number(v) || 30) })}
          />
        </div>
      </div>
      <div className="rounded-catcha-sm border border-catcha-line bg-paper px-3 py-3">
        <p className="mb-2 text-xs font-extrabold text-catcha-chocolate">
          แต้มของลูกค้า Member
        </p>
        <p className="mb-2.5 text-[10px] text-brown-faint">
          ให้แต้มรอบเดียวพอ — ถ้าให้ทั้งตอนเติมและตอนใช้ ลูกค้าจะได้แต้มสองรอบจากเงินก้อนเดียว
        </p>
        <label className="flex items-start gap-2 border-t border-catcha-line pt-2.5">
          <input
            type="checkbox"
            checked={form.pointsOnMemberTopup === true}
            onChange={(e) => setForm({ ...form, pointsOnMemberTopup: e.target.checked })}
            className="mt-0.5 h-4 w-4 accent-latte-deep"
          />
          <span className="text-xs font-bold text-brown-soft">
            ให้แต้มตอน<span className="text-ok">เติมเครดิต</span>
            <span className="mt-0.5 block text-[10px] font-normal text-brown-faint">
              คิดจากยอดที่จ่ายจริง ไม่รวมเครดิตแถม — เช่น จ่าย 10,000 รับเพิ่ม 2,000
              จะได้แต้มจาก 10,000
            </span>
          </span>
        </label>
        <label className="mt-2 flex items-start gap-2 border-t border-catcha-line pt-2.5">
          <input
            type="checkbox"
            checked={form.noPointsOnMemberCredit !== false}
            onChange={(e) => setForm({ ...form, noPointsOnMemberCredit: e.target.checked })}
            className="mt-0.5 h-4 w-4 accent-latte-deep"
          />
          <span className="text-xs font-bold text-brown-soft">
            จ่ายด้วยเครดิต Member <span className="text-wait">ไม่ให้แต้ม</span>
            <span className="mt-0.5 block text-[10px] font-normal text-brown-faint">
              ตอนตัดเครดิตใช้บริการจะไม่ได้แต้มอีก เพราะได้ไปแล้วตอนเติม
            </span>
          </span>
        </label>
      </div>
      <SaveBtn saving={saving} />
    </form>
  );
}

/** ฟอนต์ / ขนาด / สีตัวหนังสือหน้าลูกค้า — ไม่ตั้ง = เหมือนเดิม */
function CustomerTextCard({
  config,
  saving,
  onSave,
}: {
  config: SiteConfig;
  saving: boolean;
  onSave: (p: Partial<SiteConfig>) => void;
}) {
  const [t, setT] = useState<CustomerTextConfig>(config.customerText || {});
  useEffect(() => {
    setT(config.customerText || {});
  }, [config.customerText]);
  const font = t.font || DEFAULT_CUSTOMER_FONT;
  const size = clampCustomerSize(t.size);
  const color = validCustomerColor(t.color) || "#3d2f25";
  const href = customerFontHref(font);
  return (
    <form
      className="mt-3 space-y-3 rounded-catcha bg-card p-4 shadow-catcha-sm"
      onSubmit={(e) => {
        e.preventDefault();
        // บันทึกครบทุกช่องเสมอ (ค่าว่าง = ค่าเดิม) เพราะการบันทึกรวมค่าแบบทับทีละช่อง
        onSave({
          customerText: {
            font: t.font && t.font !== DEFAULT_CUSTOMER_FONT ? t.font : "",
            size: clampCustomerSize(t.size),
            color: validCustomerColor(t.color) || "",
          },
        });
      }}
    >
      {href && <link rel="stylesheet" href={href} />}
      <div>
        <p className="text-sm font-extrabold text-catcha-chocolate">🔤 ตัวอักษรหน้าลูกค้า</p>
        <p className="text-[11px] text-brown-faint">
          ฟอนต์ ขนาด และสีตัวหนังสือในหน้าที่ลูกค้าเปิดจาก LINE (หลังบ้านไม่เปลี่ยน)
        </p>
      </div>
      <label className="block text-xs font-bold text-brown-soft">
        ฟอนต์
        <select
          value={font}
          onChange={(e) => setT({ ...t, font: e.target.value })}
          className="mt-1 w-full rounded-catcha-sm border border-catcha-line bg-paper px-3 py-2.5 text-sm"
        >
          {CUSTOMER_FONTS.map((f) => (
            <option key={f.name} value={f.name}>
              {f.name} — {f.note}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-xs font-bold text-brown-soft">
        ขนาดตัวหนังสือ {size}%
        <input
          type="range"
          min={90}
          max={130}
          step={5}
          value={size}
          onChange={(e) => setT({ ...t, size: Number(e.target.value) })}
          className="mt-2 w-full accent-[#8a5a33]"
        />
      </label>
      <label className="flex items-center gap-3 text-xs font-bold text-brown-soft">
        สีตัวหนังสือหลัก
        <input
          type="color"
          value={color}
          onChange={(e) => setT({ ...t, color: e.target.value })}
          className="h-9 w-14 cursor-pointer rounded border border-catcha-line bg-paper"
        />
        <button
          type="button"
          onClick={() => setT({ ...t, color: undefined })}
          className="text-[11px] font-bold text-brown-faint underline"
        >
          ใช้สีเดิม
        </button>
      </label>
      <div
        className="rounded-catcha-sm border border-catcha-line bg-paper p-3"
        style={{ fontFamily: `"${font}", sans-serif`, color, zoom: size / 100 }}
      >
        <p className="text-base font-semibold">ตัวอย่าง: สวัสดีค่ะ คุณลูกค้า 🐾</p>
        <p className="text-sm">น้องมะลิ อาบน้ำ + เป่าขน วันเสาร์ 10:00 น. ราคา 600 บาท</p>
        <p className="text-xs">กรอกข้อมูลก่อนเข้าพักได้ที่ปุ่มด้านล่าง</p>
      </div>
      <SaveBtn saving={saving} />
      <div className="text-center">
        <button
          type="button"
          onClick={() => {
            setT({});
            onSave({ customerText: { font: "", size: 100, color: "" } });
          }}
          className="text-xs font-bold text-brown-faint underline"
        >
          กลับเป็นค่าเริ่มต้น
        </button>
      </div>
    </form>
  );
}

function PaymentTab({
  config,
  saving,
  onSave,
}: {
  config: SiteConfig;
  saving: boolean;
  onSave: (p: Partial<SiteConfig>) => void;
}) {
  const [form, setForm] = useState(config.payment);
  useEffect(() => setForm(config.payment), [config.payment]);

  return (
    <form
      className="space-y-3 rounded-catcha bg-card p-4 shadow-catcha-sm"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ payment: form });
      }}
    >
      <Field label="ธนาคาร" value={form.bankName} onChange={(v) => setForm({ ...form, bankName: v })} />
      <Field label="เลขบัญชี" value={form.accountNumber} onChange={(v) => setForm({ ...form, accountNumber: v })} />
      <Field label="ชื่อบัญชี" value={form.accountName} onChange={(v) => setForm({ ...form, accountName: v })} />
      <Field
        label="พร้อมเพย์ (เบอร์มือถือ หรือเลข 13 หลัก) — ใช้ทำ QR ที่หน้าขาย POS"
        value={form.promptpayId || ""}
        onChange={(v) => setForm({ ...form, promptpayId: v.replace(/[^0-9]/g, "") })}
      />
      <p className="rounded-catcha-sm bg-paper px-3 py-2 text-[11px] text-brown-faint">
        ข้อความสรุป/แจ้งมัดจำ/เก็บเงิน และข้อความอื่นๆ ที่ส่งให้ลูกค้า
        ย้ายไปแก้ที่แท็บ <b>ข้อความ</b> แล้ว
      </p>
      <SaveBtn saving={saving} />
    </form>
  );
}

function MessagesTab({
  config,
  saving,
  onSave,
}: {
  config: SiteConfig;
  saving: boolean;
  onSave: (p: Partial<SiteConfig>) => void;
}) {
  const [bill, setBill] = useState(config.billing);
  const [msgs, setMsgs] = useState(config.messages);
  const [crm, setCrm] = useState(config.crm);
  useEffect(() => setBill(config.billing), [config.billing]);
  useEffect(() => setMsgs(config.messages), [config.messages]);
  useEffect(() => setCrm(config.crm), [config.crm]);

  return (
    <form
      className="space-y-3 rounded-catcha bg-card p-4 shadow-catcha-sm"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ billing: bill, messages: msgs, crm });
      }}
    >
      <p className="text-xs font-extrabold text-catcha-chocolate">
        สรุปยอด / แจ้งมัดจำ / เก็บเงิน (ตอนกดคิดเงิน)
      </p>
      <Field
        label="หัวเรื่อง — สรุปการจอง"
        value={bill?.summaryBookingTitle || ""}
        onChange={(v) => setBill({ ...bill, summaryBookingTitle: v })}
      />
      <Field
        label="หัวเรื่อง — แจ้งมัดจำ"
        value={bill?.summaryDepositTitle || ""}
        onChange={(v) => setBill({ ...bill, summaryDepositTitle: v })}
      />
      <Field
        label="หัวเรื่อง — แจ้งยอดเต็ม (เก็บเงิน)"
        value={bill?.summaryFullTitle || ""}
        onChange={(v) => setBill({ ...bill, summaryFullTitle: v })}
      />
      <Field
        label="ข้อความปิดท้าย (ทุกแบบ)"
        value={bill?.summaryClosing || ""}
        onChange={(v) => setBill({ ...bill, summaryClosing: v })}
      />

      <hr className="border-catcha-line" />
      <p className="text-xs font-extrabold text-catcha-chocolate">
        ⏰ เตือนอัตโนมัติก่อนเข้าพัก
      </p>
      <p className="text-[11px] font-bold text-brown-soft">
        ยอดคงเหลือก่อนเข้าพักอยู่ในการ์ดเตรียมตัวก่อนเข้าพักใบเดียวกัน (ส่งแยกเฉพาะเมื่อปิดการ์ดเตรียมตัว) — แก้ข้อความการ์ดแยกได้ที่{" "}
        <a href="/admin/cards" className="text-catcha-chocolate underline">ปรับแต่งการ์ด › แจ้งยอดก่อนเข้าพัก</a>
      </p>
      <p className="text-[11px] font-bold text-brown-soft">
        การ์ดแจ้งเข้าพัก (จัดรูปแบบสวยงามอัตโนมัติ · ส่ง 3 วันก่อนเข้าพัก)
      </p>
      <TextAreaField
        label="ทักทายเปิดการ์ด"
        hint="ใช้ได้: {shop} {cat}"
        value={msgs?.prestayIntro || ""}
        onChange={(v) => setMsgs({ ...msgs, prestayIntro: v })}
        rows={2}
      />
      <TextAreaField
        label="เกริ่นก่อนลิสต์ของที่ต้องเตรียม"
        value={msgs?.prestayPrepIntro || ""}
        onChange={(v) => setMsgs({ ...msgs, prestayPrepIntro: v })}
        rows={2}
      />
      <TextAreaField
        label="ของที่ต้องเตรียม (1 บรรทัด = 1 ข้อ · ใส่อีโมจิหน้าได้)"
        value={(msgs?.prestayPrepItems || []).join("\n")}
        onChange={(v) =>
          setMsgs({
            ...msgs,
            prestayPrepItems: v.split("\n").map((s) => s.trim()).filter(Boolean),
          })
        }
        rows={4}
      />
      <TextAreaField
        label="ข้อความปิดท้าย (ชวนแจ้งการดูแลพิเศษ)"
        hint="ใช้ได้: {cat}"
        value={msgs?.prestayCareNote || ""}
        onChange={(v) => setMsgs({ ...msgs, prestayCareNote: v })}
        rows={3}
      />
      <TextAreaField
        label="ข้อความเตือนให้เตรียมทราย (เฉพาะเข้าพักสั้นกว่าเกณฑ์แถมฟรี)"
        hint="ใช้ได้: {min} = จำนวนคืนขั้นต่ำที่แถมทรายฟรี (ตั้งในแท็บ ⏰ อัตโนมัติ)"
        value={msgs?.prestayLitterNote || ""}
        onChange={(v) => setMsgs({ ...msgs, prestayLitterNote: v })}
        rows={3}
      />
      <TextAreaField
        label="เตือนเช็คอิน (ก่อนวันเข้าพัก)"
        hint="ใช้ได้: {shop} {cat} {checkin} {room} {litterNote}"
        value={msgs?.checkinReminder || ""}
        onChange={(v) => setMsgs({ ...msgs, checkinReminder: v })}
        rows={8}
      />
      <TextAreaField
        label="เตือนเช็คเอาท์ (ก่อนวันออก)"
        hint="ใช้ได้: {shop} {cat} {checkout}"
        value={msgs?.checkoutReminder || ""}
        onChange={(v) => setMsgs({ ...msgs, checkoutReminder: v })}
        rows={6}
      />
      <TextAreaField
        label="ขอรีวิว (หลังเช็คเอาท์)"
        hint="ใช้ได้: {shop} {cat}"
        value={msgs?.reviewRequest || ""}
        onChange={(v) => setMsgs({ ...msgs, reviewRequest: v })}
        rows={5}
      />
      <TextAreaField
        label="สอบถามประวัติน้องก่อนอาบน้ำ"
        hint="ใช้ได้: {shop} {cat}"
        value={msgs?.groomInfoIntro || ""}
        onChange={(v) => setMsgs({ ...msgs, groomInfoIntro: v })}
        rows={5}
      />

      <hr className="border-catcha-line" />
      <p className="text-xs font-extrabold text-catcha-chocolate">
        ตามลูกค้าที่หายไป
      </p>
      <TextAreaField
        label="ข้อความตามลูกค้า"
        hint="ใช้ได้: {name} {cats} {days}"
        value={crm?.followUpMessage || ""}
        onChange={(v) => setCrm({ ...crm, followUpMessage: v })}
        rows={3}
      />

      <hr className="border-catcha-line" />
      <p className="text-xs font-extrabold text-catcha-chocolate">
        การ์ดเรียกเก็บมัดจำ (ส่งก่อนลูกค้าโอน)
      </p>
      <Field
        label="หัวเรื่อง"
        value={msgs?.depositRequestTitle || ""}
        onChange={(v) => setMsgs({ ...msgs, depositRequestTitle: v })}
      />
      <TextAreaField
        label="ข้อความ"
        hint="ใช้ได้: {name} {cat} {amount} · {pct} = ' 30% ของค่าบริการ' (เว้นว่างถ้าไม่ได้เลือก %)"
        value={msgs?.depositRequestBody || ""}
        onChange={(v) => setMsgs({ ...msgs, depositRequestBody: v })}
        rows={4}
      />

      <hr className="border-catcha-line" />
      <p className="text-xs font-extrabold text-catcha-chocolate">
        การ์ดขอบคุณตอนรับมัดจำ
      </p>
      <Field
        label="หัวเรื่อง"
        value={msgs?.depositThanksTitle || ""}
        onChange={(v) => setMsgs({ ...msgs, depositThanksTitle: v })}
      />
      <TextAreaField
        label="ข้อความขอบคุณ"
        hint="ใช้ได้: {name} {cat} {amount}"
        value={msgs?.depositThanksBody || ""}
        onChange={(v) => setMsgs({ ...msgs, depositThanksBody: v })}
        rows={4}
      />
      <TextAreaField
        label="เงื่อนไขมัดจำ (1 บรรทัด = 1 ข้อ)"
        value={(msgs?.depositTerms || []).join("\n")}
        onChange={(v) =>
          setMsgs({
            ...msgs,
            depositTerms: v.split("\n").map((s) => s.trim()).filter(Boolean),
          })
        }
        rows={5}
      />

      <hr className="border-catcha-line" />
      <p className="text-xs font-extrabold text-catcha-chocolate">
        ข้อตกลงก่อนเข้าพัก (หน้า /app/consent)
      </p>
      <Field
        label="หัวเรื่อง"
        value={msgs?.consentTitle || ""}
        onChange={(v) => setMsgs({ ...msgs, consentTitle: v })}
      />
      <TextAreaField
        label="ข้อตกลง (1 บรรทัด = 1 ข้อ)"
        value={(msgs?.consentTerms || []).join("\n")}
        onChange={(v) =>
          setMsgs({
            ...msgs,
            consentTerms: v.split("\n").map((s) => s.trim()).filter(Boolean),
          })
        }
        rows={6}
      />
      <p className="text-xs font-extrabold text-catcha-chocolate">
        ข้อตกลงก่อนอาบน้ำ (นัดอาบน้ำใช้ชุดนี้แทนกฎเข้าพัก)
      </p>
      <Field
        label="หัวเรื่อง"
        value={msgs?.groomConsentTitle || ""}
        onChange={(v) => setMsgs({ ...msgs, groomConsentTitle: v })}
      />
      <TextAreaField
        label="ข้อตกลงอาบน้ำ (1 บรรทัด = 1 ข้อ · ขึ้นต้นด้วย หัวข้อ — แล้วตามด้วยเนื้อหา หัวข้อจะเป็นตัวหนา)"
        value={(msgs?.groomConsentTerms || []).join("\n")}
        onChange={(v) =>
          setMsgs({
            ...msgs,
            groomConsentTerms: v.split("\n").map((s) => s.trim()).filter(Boolean),
          })
        }
        rows={8}
      />
      <TextAreaField
        label="ข้อความชวนกดยอมรับเงื่อนไข (แนบลิงก์ตอนแจ้งเข้าพัก + ปุ่ม 📋 เงื่อนไข)"
        hint="ใช้ได้: {shop} {cat} {url} — ต้องมี {url} เพื่อแนบลิงก์"
        value={msgs?.consentInvite || ""}
        onChange={(v) => setMsgs({ ...msgs, consentInvite: v })}
        rows={3}
      />

      <hr className="border-catcha-line" />
      <p className="text-xs font-extrabold text-catcha-chocolate">
        อวยพรวันเกิดอัตโนมัติ
      </p>
      <p className="text-[10px] text-brown-soft">
        ส่งอัตโนมัติเที่ยงวันที่ตรงกับวันเกิด (เฉพาะลูกค้าที่ยินยอมรับข่าวสาร) — วันเกิดน้องแมวกับวันเกิดเจ้าของใช้คนละข้อความ ถ้าตรงกันวันเดียวจะส่งแค่ใบของเจ้าของใบเดียว
      </p>
      <TextAreaField
        label="ข้อความอวยพร — วันเกิดน้องแมว"
        hint="ใช้ได้: {shop} {name} {cat}"
        value={msgs?.birthdayGreeting || ""}
        onChange={(v) => setMsgs({ ...msgs, birthdayGreeting: v })}
        rows={5}
      />

      <TextAreaField
        label="ข้อความอวยพร — วันเกิดเจ้าของ"
        hint="ใช้ได้: {shop} {name} · ไม่มี {cat} เพราะอวยพรคน ไม่ใช่แมว"
        value={msgs?.birthdayGreetingOwner || ""}
        onChange={(v) => setMsgs({ ...msgs, birthdayGreetingOwner: v })}
        rows={5}
      />

      <SaveBtn saving={saving} />
    </form>
  );
}

function RoomsTab({
  config,
  saving,
  onSave,
}: {
  config: SiteConfig;
  saving: boolean;
  onSave: (p: Partial<SiteConfig>) => void;
}) {
  const [rooms, setRooms] = useState(config.rooms);
  useEffect(() => setRooms(config.rooms), [config.rooms]);

  const updateRoom = (idx: number, patch: Partial<RoomType>) => {
    const next = [...rooms];
    next[idx] = { ...next[idx], ...patch };
    setRooms(next);
  };

  const onImage = (idx: number, file: File) => {
    const reader = new FileReader();
    reader.onload = () => updateRoom(idx, { image: String(reader.result) });
    reader.readAsDataURL(file);
  };

  // เพิ่มห้อง/แพ็กเกจใหม่ — ห้องจริง (นับเป็นความจุเพิ่ม ตั้ง count) หรือแพ็กเกจรวมห้องเดิม
  // (size แบบ S+S/M+M ไม่เพิ่มความจุ แค่จัดแสดง/คิดราคาเป็นชุด) แล้วแต่ร้านตั้งเอง
  const addRoom = () => {
    const id = `room-${Date.now()}`;
    setRooms((prev) => [
      ...prev,
      {
        id,
        name: "ห้องใหม่",
        size: "S" as RoomType["size"],
        count: 1,
        price: 0,
        cats: { th: "", en: "" },
        extra: { th: "", en: "" },
        note: { th: "", en: "" },
        image: "",
        amenities: { th: [], en: [] },
      },
    ]);
  };

  const removeRoom = (idx: number) => {
    if (!confirm(`ลบ "${rooms[idx].name}" ออกจากรายการห้องเลยไหม?`)) return;
    setRooms((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-4">
      {rooms.map((room, idx) => (
        <div key={room.id} className="rounded-catcha border border-catcha-line bg-card p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <input
              value={room.name}
              onChange={(e) => updateRoom(idx, { name: e.target.value })}
              className="min-w-0 flex-1 rounded-catcha-sm border border-catcha-line bg-paper px-2.5 py-1.5 text-sm font-bold text-brown"
              placeholder="ชื่อห้อง"
            />
            <button
              type="button"
              onClick={() => removeRoom(idx)}
              className="flex h-10 shrink-0 items-center gap-1 rounded-full bg-wait/10 px-3 text-[11px] font-bold text-wait"
            >
              <Icon name="trash" size={14} />
              ลบ
            </button>
          </div>
          <div className="mb-3 flex gap-3">
            {room.image.startsWith("data:") || room.image.startsWith("http") ? (
              <Image
                src={room.image}
                alt=""
                width={80}
                height={100}
                className="h-[100px] w-[80px] rounded-catcha-sm object-contain bg-paper"
                unoptimized
              />
            ) : (
              <div className="flex h-[100px] w-[80px] items-center justify-center rounded-catcha-sm bg-paper text-xs text-brown-faint">
                ไม่มีรูป
              </div>
            )}
            <div className="flex-1 space-y-2">
              <div className="flex gap-2">
                <label className="flex-1 text-[10px] font-bold text-brown-soft">
                  ขนาด/ประเภท
                  <select
                    value={room.size}
                    onChange={(e) => updateRoom(idx, { size: e.target.value as RoomType["size"] })}
                    className="mt-1 w-full rounded-catcha-sm border border-catcha-line bg-paper px-2 py-2 text-xs"
                  >
                    <option value="S">S (ห้องเดี่ยว เล็ก)</option>
                    <option value="M">M (ห้องเดี่ยว ใหญ่)</option>
                    <option value="S+S">S+S (จับคู่ห้องเล็ก 2 ห้อง)</option>
                    <option value="M+M">M+M (จับคู่ห้องใหญ่ 2 ห้อง)</option>
                    <option value="S+M">S+M (จับคู่ห้องเล็ก+ใหญ่)</option>
                  </select>
                </label>
                <label className="w-24 text-[10px] font-bold text-brown-soft">
                  จำนวนยูนิต
                  <NumInput
                    type="number"
                    min={0}
                    value={room.count ?? ""}
                    onChange={(e) => updateRoom(idx, { count: Number(e.target.value) || undefined })}
                    placeholder="เฉพาะห้องเดี่ยว"
                    className="mt-1 w-full rounded-catcha-sm border border-catcha-line bg-paper px-2 py-2 text-xs"
                  />
                </label>
              </div>
              <Field
                label="ราคา/คืน (บาท)"
                type="number"
                value={String(room.price)}
                onChange={(v) => updateRoom(idx, { price: Number(v) })}
              />
              <Field
                label="URL รูปโปสเตอร์"
                value={room.image.startsWith("data:") ? "" : room.image}
                onChange={(v) => updateRoom(idx, { image: v })}
                placeholder="/catalog/rooms/xxx.jpg หรือ https://..."
              />
              <label className="block text-[10px] font-bold text-latte-deep">
                อัปโหลดรูป
                <input
                  type="file"
                  accept="image/*"
                  className="mt-1 block w-full text-[11px] text-brown-soft file:mr-2 file:h-9 file:cursor-pointer file:rounded-full file:border-0 file:bg-honey/30 file:px-3 file:text-xs file:font-bold file:text-catcha-chocolate"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onImage(idx, f);
                  }}
                />
              </label>
            </div>
          </div>
          <Field
            label="รับกี่ตัว (โชว์ในการ์ดห้อง)"
            value={room.cats?.th || ""}
            onChange={(v) => updateRoom(idx, { cats: { th: v, en: room.cats?.en || v } })}
            placeholder="เช่น รับสูงสุด 2 ตัว"
          />
          <Field
            label="สิ่งที่ได้เพิ่ม (โชว์ในการ์ดห้อง)"
            value={room.extra?.th || ""}
            onChange={(v) => updateRoom(idx, { extra: { th: v, en: room.extra?.en || v } })}
            placeholder="เช่น พื้นที่กว้างเป็นพิเศษ"
          />
          <Field
            label="โน้ต (ไทย)"
            value={room.note?.th || ""}
            onChange={(v) =>
              updateRoom(idx, { note: { th: v, en: room.note?.en || v } })
            }
          />
          <EnSection filled={!!room.imageEn}>
            <EnPosterField
              value={room.imageEn || ""}
              thSrc={room.image}
              defaultEn={ROOM_EN_POSTERS[room.id]}
              onChange={(v) => updateRoom(idx, { imageEn: v || undefined })}
            />
            <Field
              label="Cats (e.g. 1–2 cats)"
              value={room.cats?.en || ""}
              onChange={(v) => updateRoom(idx, { cats: { th: room.cats?.th || "", en: v } })}
            />
            <Field
              label="Extra cat (e.g. 3rd cat +50)"
              value={room.extra?.en || ""}
              onChange={(v) => updateRoom(idx, { extra: { th: room.extra?.th || "", en: v } })}
            />
            <Field
              label="Note"
              value={room.note?.en || ""}
              onChange={(v) => updateRoom(idx, { note: { th: room.note?.th || "", en: v } })}
            />
          </EnSection>
        </div>
      ))}
      <button
        type="button"
        onClick={addRoom}
        className="flex h-11 w-full items-center justify-center gap-1.5 rounded-full border border-dashed border-latte-deep/50 bg-card text-xs font-extrabold text-latte-deep"
      >
        <Icon name="plus" size={16} />
        เพิ่มห้อง/แพ็กเกจใหม่
      </button>
      <button
        type="button"
        disabled={saving}
        onClick={() => onSave({ rooms })}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-catcha-chocolate text-sm font-extrabold text-card shadow-catcha-sm disabled:opacity-50"
      >
        <Icon name="check" size={18} strokeWidth={2.2} />
        {saving ? "กำลังบันทึก…" : "บันทึกห้องทั้งหมด"}
      </button>
    </div>
  );
}

function GroomProgramsTab({
  config,
  saving,
  onSave,
}: {
  config: SiteConfig;
  saving: boolean;
  onSave: (p: Partial<SiteConfig>) => void;
}) {
  const [programs, setPrograms] = useState<GroomProgram[]>(
    resolveGroomPrograms(config.groomPricePrograms)
  );
  useEffect(
    () => setPrograms(resolveGroomPrograms(config.groomPricePrograms)),
    [config.groomPricePrograms]
  );

  const updateProgram = (idx: number, patch: Partial<GroomProgram>) =>
    setPrograms((prev) => prev.map((p, i) => (i === idx ? { ...p, ...patch } : p)));

  // ราคาเดิมสำหรับคิวที่ลงไว้ก่อนเปลี่ยนราคา — วันที่ลงคิวถึงวันไหนยังได้ราคาเดิม
  const [oldUntil, setOldUntil] = useState(config.groomPriceChange?.until || "");
  const [keepOldForBooked, setKeepOldForBooked] = useState(false);
  useEffect(() => setOldUntil(config.groomPriceChange?.until || ""), [config.groomPriceChange]);
  const hasOld = !!config.groomPriceChange?.programs?.length;

  const saveAll = () => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
    const groomPriceChange = keepOldForBooked
      ? // เปลี่ยนราคาครั้งนี้: ราคาที่ใช้อยู่ตอนนี้ = ราคาเดิมของคิวที่ลงถึงวันนี้
        { until: today, programs: resolveGroomPrograms(config.groomPricePrograms) }
      : hasOld
        ? { until: oldUntil, programs: config.groomPriceChange!.programs }
        : config.groomPriceChange;
    onSave({ groomPricePrograms: programs, ...(groomPriceChange ? { groomPriceChange } : {}) });
    setKeepOldForBooked(false);
  };

  const addProgram = () => {
    setPrograms((prev) => [
      ...prev,
      {
        id: `program-${Date.now()}`,
        name: "โปรแกรมใหม่",
        breeds: [{ breed: "แมวไทย", prices: { kitten: 0, m: 0, l: 0 } }],
      },
    ]);
  };

  const removeProgram = (idx: number) => {
    if (!confirm(`ลบโปรแกรม "${programs[idx].name}" เลยไหม?`)) return;
    setPrograms((prev) => prev.filter((_, i) => i !== idx));
  };

  const addBreedRow = (progIdx: number) => {
    setPrograms((prev) =>
      prev.map((p, i) =>
        i === progIdx
          ? { ...p, breeds: [...p.breeds, { breed: "", prices: { kitten: 0, m: 0, l: 0 } }] }
          : p
      )
    );
  };

  const updateBreedRow = (
    progIdx: number,
    breedIdx: number,
    patch: Partial<GroomProgram["breeds"][number]>
  ) =>
    setPrograms((prev) =>
      prev.map((p, i) =>
        i === progIdx
          ? {
              ...p,
              breeds: p.breeds.map((b, j) => (j === breedIdx ? { ...b, ...patch } : b)),
            }
          : p
      )
    );

  const removeBreedRow = (progIdx: number, breedIdx: number) =>
    setPrograms((prev) =>
      prev.map((p, i) =>
        i === progIdx ? { ...p, breeds: p.breeds.filter((_, j) => j !== breedIdx) } : p
      )
    );

  return (
    <div className="space-y-4">
      <p className="text-[11px] text-brown-faint">
        ตารางราคาที่ใช้ตอนคิดเงินและตอนลูกค้าเลือกโปรแกรมตอนจอง — เพิ่ม/ลบโปรแกรมหรือแถวพันธุ์ได้เอง
      </p>
      <div className="rounded-catcha border border-catcha-line bg-card p-4">
        <p className="text-sm font-extrabold text-catcha-chocolate">ราคาเดิมสำหรับคิวที่ลงไว้แล้ว</p>
        {hasOld && oldUntil ? (
          <>
            <p className="mt-1 text-[11px] text-brown-soft">
              คิวที่ลงไว้ถึงวันที่นี้ คิดเงินด้วยราคาเดิม (มาอาบทีหลังก็ได้ราคาเดิม) · ลงคิวหลังจากนั้นใช้ราคาในตารางด้านล่าง
              · ตอนออกบิลสลับราคาเดิม/ใหม่เองได้
            </p>
            <label className="mt-2 block text-[11px] font-bold text-brown-soft">
              ลงคิวถึงวันที่
              <input
                type="date"
                value={oldUntil}
                onChange={(e) => setOldUntil(e.target.value)}
                className="mt-1 w-full rounded-catcha-sm border border-catcha-line bg-paper px-2.5 py-2 text-sm"
              />
            </label>
            <button
              type="button"
              onClick={() => setOldUntil("")}
              className="mt-2 text-[11px] font-bold text-wait"
            >
              เลิกใช้ราคาเดิม (ทุกคิวใช้ราคาใหม่)
            </button>
          </>
        ) : (
          <p className="mt-1 text-[11px] text-brown-soft">ตอนนี้ทุกคิวใช้ราคาในตารางด้านล่าง</p>
        )}
        <label className="mt-3 flex items-start gap-2 text-[11px] font-bold text-brown">
          <input
            type="checkbox"
            checked={keepOldForBooked}
            onChange={(e) => setKeepOldForBooked(e.target.checked)}
            className="mt-0.5 h-4 w-4"
          />
          กำลังขึ้นราคา: ให้คิวที่ลงไว้ถึงวันนี้ยังใช้ราคาปัจจุบัน (ก่อนแก้) — ติ๊กแล้วกดบันทึกด้านล่าง
        </label>
      </div>
      {programs.map((prog, progIdx) => (
        <div key={prog.id} className="rounded-catcha border border-catcha-line bg-card p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <input
              value={prog.name}
              onChange={(e) => updateProgram(progIdx, { name: e.target.value })}
              className="min-w-0 flex-1 rounded-catcha-sm border border-catcha-line bg-paper px-2.5 py-1.5 text-sm font-bold text-brown"
              placeholder="ชื่อโปรแกรม"
            />
            <button
              type="button"
              onClick={() => removeProgram(progIdx)}
              className="flex h-10 shrink-0 items-center gap-1 rounded-full bg-wait/10 px-3 text-[11px] font-bold text-wait"
            >
              <Icon name="trash" size={14} />
              ลบโปรแกรม
            </button>
          </div>

          {/* เกณฑ์น้ำหนักของโปรแกรมนี้ — โปรแกรมพิเศษอาจใช้คนละเกณฑ์กับอาบน้ำปกติ */}
          <div className="mb-3 rounded-catcha-sm bg-paper/60 p-2.5">
            <p className="mb-1.5 text-[11px] font-bold text-brown-soft">เกณฑ์น้ำหนัก (กก.)</p>
            <div className="flex gap-2">
              {(
                [
                  ["kitten", "ลูกแมว ไม่เกิน"],
                  ["m", "M ไม่เกิน"],
                  ["l", "L ไม่เกิน (ว่างได้)"],
                ] as const
              ).map(([key, label]) => {
                const kg = prog.sizeKg ?? programSizeKg();
                const val = key === "l" ? kg.l ?? "" : kg[key];
                return (
                  <label key={key} className="flex-1 text-[10px] font-bold text-brown-soft">
                    {label}
                    <NumInput
                      type="number"
                      step="0.5"
                      value={val}
                      onChange={(e) => {
                        const n = Number(e.target.value) || 0;
                        const next = { ...kg, [key]: n } as { kitten: number; m: number; l?: number };
                        if (!next.l) delete next.l;
                        updateProgram(progIdx, { sizeKg: next });
                      }}
                      className="mt-1 w-full rounded-catcha-sm border border-catcha-line bg-card px-2 py-1.5 text-xs"
                    />
                  </label>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            {prog.breeds.map((b, breedIdx) => (
              <div
                key={breedIdx}
                className="rounded-catcha-sm border border-catcha-line bg-paper/50 p-2.5"
              >
                <div className="mb-1.5 flex items-center gap-2">
                  <input
                    value={b.breed}
                    onChange={(e) => updateBreedRow(progIdx, breedIdx, { breed: e.target.value })}
                    placeholder="เช่น แมวไทย, แมวพันธุ์ขนสั้น"
                    className="min-w-0 flex-1 rounded-catcha-sm border border-catcha-line bg-card px-2 py-1.5 text-xs font-bold"
                  />
                  <button
                    type="button"
                    onClick={() => removeBreedRow(progIdx, breedIdx)}
                    className="flex h-9 shrink-0 items-center gap-1 px-2 text-[11px] font-bold text-wait"
                  >
                    <Icon name="x" size={14} />
                    ลบแถว
                  </button>
                </div>
                <div className="flex gap-2">
                  {programSizes(prog).map((sz) => (
                    <label key={sz.id} className="flex-1 text-[10px] font-bold text-brown-soft">
                      {sz.label}
                      <NumInput
                        type="number"
                        value={b.prices[sz.id as GroomSize]}
                        onChange={(e) =>
                          updateBreedRow(progIdx, breedIdx, {
                            prices: { ...b.prices, [sz.id]: Number(e.target.value) || 0 },
                          })
                        }
                        className="mt-1 w-full rounded-catcha-sm border border-catcha-line bg-card px-2 py-1.5 text-xs"
                      />
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => addBreedRow(progIdx)}
            className="mt-2 w-full rounded-catcha-sm border border-dashed border-latte/60 py-1.5 text-[11px] font-bold text-latte-deep"
          >
            <Icon name="plus" size={16} />
            เพิ่มแถวพันธุ์/ราคา
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={addProgram}
        className="flex h-11 w-full items-center justify-center gap-1.5 rounded-full border border-dashed border-latte-deep/50 bg-card text-xs font-extrabold text-latte-deep"
      >
        <Icon name="plus" size={16} />
        เพิ่มโปรแกรมใหม่
      </button>
      <button
        type="button"
        disabled={saving}
        onClick={saveAll}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-catcha-chocolate text-sm font-extrabold text-card shadow-catcha-sm disabled:opacity-50"
      >
        <Icon name="check" size={18} strokeWidth={2.2} />
        {saving ? "กำลังบันทึก…" : "บันทึกโปรแกรมอาบน้ำทั้งหมด"}
      </button>
    </div>
  );
}

/**
 * ตัวแก้ไขบล็อกเนื้อหา (รูป/ข้อความ อย่างใดอย่างหนึ่งหรือทั้งคู่) ใช้ร่วมกัน 3 ที่:
 * กฎระเบียบการฝาก, เนื้อหาเสริมหน้าห้องพัก, เนื้อหาเสริมหน้าอาบน้ำ — ต่างกันแค่ field ที่บันทึกลง config
 */
function ContentBlocksTab({
  config,
  saving,
  onSave,
  field,
  hint,
  saveLabel,
}: {
  config: SiteConfig;
  saving: boolean;
  onSave: (p: Partial<SiteConfig>) => void;
  field: "boardingRules" | "roomsPageBlocks" | "groomingPageBlocks";
  hint: string;
  saveLabel: string;
}) {
  const [blocks, setBlocks] = useState<BoardingRuleBlock[]>(config[field] || []);
  useEffect(() => setBlocks(config[field] || []), [config, field]);

  const updateBlock = (idx: number, patch: Partial<BoardingRuleBlock>) =>
    setBlocks((prev) => prev.map((b, i) => (i === idx ? { ...b, ...patch } : b)));

  const addBlock = () =>
    setBlocks((prev) => [...prev, { id: `rule-${Date.now()}`, text: "" }]);

  const removeBlock = (idx: number) =>
    setBlocks((prev) => prev.filter((_, i) => i !== idx));

  const move = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= blocks.length) return;
    setBlocks((prev) => {
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const onImage = (idx: number, file: File) => {
    const reader = new FileReader();
    reader.onload = () => updateBlock(idx, { image: String(reader.result) });
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-4">
      <p className="text-[11px] text-brown-faint">{hint}</p>
      {blocks.map((b, idx) => (
        <div key={b.id} className="rounded-catcha border border-catcha-line bg-card p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-brown-soft">บล็อกที่ {idx + 1}</p>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => move(idx, -1)}
                disabled={idx === 0}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-paper text-brown-soft disabled:opacity-30"
                aria-label="เลื่อนขึ้น"
              >
                <Icon name="chevron" size={16} className="-rotate-90" />
              </button>
              <button
                type="button"
                onClick={() => move(idx, 1)}
                disabled={idx === blocks.length - 1}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-paper text-brown-soft disabled:opacity-30"
                aria-label="เลื่อนลง"
              >
                <Icon name="chevron" size={16} className="rotate-90" />
              </button>
              <button
                type="button"
                onClick={() => removeBlock(idx)}
                className="rounded-full bg-wait/10 px-2.5 py-1 text-[10px] font-bold text-wait"
              >
                ลบ
              </button>
            </div>
          </div>

          {b.image && (
            <Image
              src={b.image}
              alt=""
              width={200}
              height={140}
              className="mb-2 h-[140px] w-full rounded-catcha-sm object-cover bg-paper"
              unoptimized
            />
          )}
          <label className="block text-[10px] font-bold text-latte-deep">
            {b.image ? "เปลี่ยนรูป" : "แนบรูป (ไม่บังคับ)"}
            <input
              type="file"
              accept="image/*"
              className="mt-1 block w-full text-[11px] text-brown-soft file:mr-2 file:h-9 file:cursor-pointer file:rounded-full file:border-0 file:bg-honey/30 file:px-3 file:text-xs file:font-bold file:text-catcha-chocolate"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImage(idx, f);
              }}
            />
          </label>
          {b.image && (
            <button
              type="button"
              onClick={() => updateBlock(idx, { image: undefined })}
              className="mt-1 text-[10px] font-bold text-wait underline"
            >
              เอารูปออก
            </button>
          )}

          <label className="mt-2 block text-[10px] font-bold text-brown-soft">
            ข้อความ (ไม่บังคับถ้ามีแต่รูป)
            <textarea
              value={b.text || ""}
              onChange={(e) => updateBlock(idx, { text: e.target.value })}
              rows={3}
              placeholder="เช่น กติกาการฝากเลี้ยง วัคซีน อาหาร ฯลฯ"
              className="mt-1 w-full rounded-catcha-sm border border-catcha-line bg-paper px-3 py-2.5 text-sm"
            />
          </label>
          <EnSection filled={!!(b.imageEn || b.textEn)}>
            <EnPosterField
              value={b.imageEn || ""}
              thSrc={b.image}
              onChange={(v) => updateBlock(idx, { imageEn: v || undefined })}
            />
            <label className="block text-[10px] font-bold text-brown-soft">
              English text (ว่าง = ใช้ข้อความไทย)
              <textarea
                value={b.textEn || ""}
                onChange={(e) => updateBlock(idx, { textEn: e.target.value || undefined })}
                rows={3}
                className="mt-1 w-full rounded-catcha-sm border border-catcha-line bg-paper px-3 py-2.5 text-sm"
              />
            </label>
          </EnSection>
        </div>
      ))}
      <button
        type="button"
        onClick={addBlock}
        className="flex h-11 w-full items-center justify-center gap-1.5 rounded-full border border-dashed border-latte-deep/50 bg-card text-xs font-extrabold text-latte-deep"
      >
        <Icon name="plus" size={16} />
        เพิ่มบล็อก
      </button>
      <button
        type="button"
        disabled={saving}
        onClick={() => onSave({ [field]: blocks })}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-catcha-chocolate text-sm font-extrabold text-card shadow-catcha-sm disabled:opacity-50"
      >
        {saving ? "กำลังบันทึก…" : saveLabel}
      </button>
    </div>
  );
}

function GroomingTab({
  config,
  saving,
  onSave,
}: {
  config: SiteConfig;
  saving: boolean;
  onSave: (p: Partial<SiteConfig>) => void;
}) {
  const menus = config.grooming.menus as {
    bath?: { poster?: string; posterEn?: string };
    advance?: { poster?: string; posterEn?: string };
  };
  const [slots, setSlots] = useState(config.groomSlots.join(", "));
  const [closedWeekdays, setClosedWeekdays] = useState<number[]>(
    config.closedWeekdays ?? []
  );
  const [closedDates, setClosedDates] = useState<{ date: string; note?: string }[]>(
    config.closedDates ?? []
  );
  const [bathPoster, setBathPoster] = useState(menus.bath?.poster || "");
  const [advancePoster, setAdvancePoster] = useState(menus.advance?.poster || "");
  const [bathPosterEn, setBathPosterEn] = useState(menus.bath?.posterEn || "");
  const [advancePosterEn, setAdvancePosterEn] = useState(menus.advance?.posterEn || "");
  const [transportTh, setTransportTh] = useState(config.transport.th.join("\n"));
  const [transportEn, setTransportEn] = useState(config.transport.en.join("\n"));

  const onPoster = (which: "bath" | "advance", file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      if (which === "bath") setBathPoster(url);
      else setAdvancePoster(url);
    };
    reader.readAsDataURL(file);
  };

  const submit = () => {
    const grooming = JSON.parse(JSON.stringify(config.grooming)) as SiteConfig["grooming"];
    const m = grooming.menus as {
      bath?: { poster?: string; posterEn?: string };
      advance?: { poster?: string; posterEn?: string };
    };
    if (m.bath) {
      m.bath.poster = bathPoster;
      m.bath.posterEn = bathPosterEn;
    }
    if (m.advance) {
      m.advance.poster = advancePoster;
      m.advance.posterEn = advancePosterEn;
    }
    onSave({
      groomSlots: slots.split(",").map((s) => s.trim()).filter(Boolean),
      closedWeekdays,
      // ทิ้งแถวที่ยังไม่ได้เลือกวัน — แถวว่างจะไปโผล่เป็น "ปิด" ในตารางนัดไม่ได้
      closedDates: closedDates.filter((d) => d.date.trim()),
      transport: {
        th: transportTh.split("\n").filter(Boolean),
        en: transportEn.split("\n").filter(Boolean),
      },
      grooming,
    });
  };

  return (
    <div className="space-y-3 rounded-catcha bg-card p-4 shadow-catcha-sm">
      <Field label="รอบเวลาแนะนำ (คั่นด้วย ,)" value={slots} onChange={setSlots} />

      <div>
        <p className="mb-1 text-xs font-extrabold text-catcha-chocolate">วันที่ร้านปิด</p>
        <p className="mb-2 text-[10px] text-brown-faint">
          วันปิดจะขึ้นในตารางนัดให้เห็นก่อนลงนัด — น้องที่เข้าพักอยู่แล้วไม่กระทบ
          (ปิดเฉพาะวันกดจากตารางนัดได้เลย ไม่ต้องเข้ามาหน้านี้)
        </p>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"].map((label, idx) => {
            const active = closedWeekdays.includes(idx);
            return (
              <button
                key={idx}
                type="button"
                onClick={() =>
                  setClosedWeekdays(
                    active
                      ? closedWeekdays.filter((d) => d !== idx)
                      : [...closedWeekdays, idx]
                  )
                }
                className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                  active
                    ? "border-wait bg-wait/15 text-wait"
                    : "border-catcha-line bg-paper text-brown-soft"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
        <div className="space-y-2">
          {closedDates.map((row, i) => (
            <div key={i} className="flex items-center gap-2">
              <input
                type="date"
                value={row.date}
                onChange={(e) => {
                  const next = [...closedDates];
                  next[i] = { ...next[i], date: e.target.value };
                  setClosedDates(next);
                }}
                className="rounded-catcha-sm border border-catcha-line bg-paper px-2 py-1.5 text-sm"
              />
              <input
                type="text"
                placeholder="หมายเหตุ เช่น ปิดปีใหม่"
                value={row.note || ""}
                onChange={(e) => {
                  const next = [...closedDates];
                  next[i] = { ...next[i], note: e.target.value };
                  setClosedDates(next);
                }}
                className="flex-1 rounded-catcha-sm border border-catcha-line bg-paper px-2 py-1.5 text-sm"
              />
              <button
                type="button"
                onClick={() => setClosedDates(closedDates.filter((_, k) => k !== i))}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-wait"
                aria-label="ลบ"
              >
                <Icon name="x" size={16} />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setClosedDates([...closedDates, { date: "", note: "" }])}
            className="w-full rounded-catcha-sm border border-dashed border-catcha-line py-2 text-xs font-bold text-latte-deep"
          >
            + เพิ่มวันหยุด
          </button>
        </div>
      </div>

      <PosterField
        label="รูปเมนูอาบน้ำ"
        value={bathPoster}
        onChange={setBathPoster}
        onUpload={(f) => onPoster("bath", f)}
      />
      <PosterField
        label="รูปเมนู Advance"
        value={advancePoster}
        onChange={setAdvancePoster}
        onUpload={(f) => onPoster("advance", f)}
      />
      <EnSection filled={!!(bathPosterEn || advancePosterEn)}>
        <p className="text-[10px] text-brown-faint">
          ว่างทั้ง 2 ช่อง = ใช้เมนูภาษาอังกฤษเริ่มต้นของร้าน
        </p>
        <EnPosterField
          value={bathPosterEn}
          thSrc={!bathPoster || bathPoster.startsWith("/catalog/grooming/") ? "/catalog/grooming/grooming-menu.jpg" : bathPoster}
          onChange={setBathPosterEn}
        />
        <p className="text-[10px] font-bold text-brown-soft">รูปที่ 2 (ไม่บังคับ)</p>
        <PosterField label="รูปเมนูภาษาอังกฤษ รูปที่ 2" value={advancePosterEn} onChange={setAdvancePosterEn} onUpload={(f) => readImage(f, setAdvancePosterEn)} />
      </EnSection>

      <label className="block text-xs font-bold text-brown-soft">
        รับส่ง (ไทย) — หนึ่งบรรทัดต่อข้อ
        <textarea value={transportTh} onChange={(e) => setTransportTh(e.target.value)} rows={4} className="mt-1 w-full rounded-catcha-sm border border-catcha-line bg-paper px-3 py-2.5 text-sm" />
      </label>
      <label className="block text-xs font-bold text-brown-soft">
        รับส่ง (EN)
        <textarea value={transportEn} onChange={(e) => setTransportEn(e.target.value)} rows={4} className="mt-1 w-full rounded-catcha-sm border border-catcha-line bg-paper px-3 py-2.5 text-sm" />
      </label>
      <p className="text-[10px] text-brown-faint">
        หน้าลูกค้าจะแสดงรูป 2 รูปนี้เต็มๆ — ไม่มีตารางราคา
      </p>
      <button type="button" disabled={saving} onClick={submit} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-catcha-chocolate text-sm font-extrabold text-card shadow-catcha-sm disabled:opacity-50">
        <Icon name="check" size={18} strokeWidth={2.2} />
        {saving ? "กำลังบันทึก…" : "บันทึกอาบน้ำ/กรูมมิ่ง"}
      </button>
    </div>
  );
}

function PointsTab({
  config,
  saving,
  onSave,
}: {
  config: SiteConfig;
  saving: boolean;
  onSave: (p: Partial<SiteConfig>) => void;
}) {
  const [rewards, setRewards] = useState(config.pointsRewards);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  useEffect(() => setRewards(config.pointsRewards), [config.pointsRewards]);
  const [pointsLabel, setPointsLabel] = useState(config.pointsDiscountLabel ?? DEFAULT_POINTS_DISCOUNT_LABEL);
  useEffect(
    () => setPointsLabel(config.pointsDiscountLabel ?? DEFAULT_POINTS_DISCOUNT_LABEL),
    [config.pointsDiscountLabel]
  );

  const onRewardImage = async (i: number, id: string, file: File) => {
    setUploadingId(id);
    try {
      const dataUrl = await toJpegDataUrl(file);
      setRewards((prev) => {
        const next = [...prev];
        next[i] = { ...next[i], imageUrl: dataUrl, imageCustom: true };
        return next;
      });
    } catch (e) {
      alert(e instanceof Error ? e.message : "อัปโหลดรูปไม่สำเร็จ");
    } finally {
      setUploadingId(null);
    }
  };

  return (
    <div className="space-y-3">
      {rewards.map((r, i) => (
        <div key={r.id} className="rounded-catcha border border-catcha-line bg-card p-3 space-y-2">
          <p className="text-xs font-bold text-brown-faint">{r.id}</p>
          <div className="flex gap-3">
            {rewardImageUrl(r) ? (
              <Image
                src={rewardImageUrl(r) as string}
                alt=""
                width={96}
                height={64}
                className="h-16 w-24 shrink-0 rounded-catcha-sm bg-paper object-contain"
                unoptimized
              />
            ) : (
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-catcha-sm bg-paper text-brown-soft">
                <Icon name="gift" size={24} />
              </div>
            )}
            <label className="flex-1 text-[10px] font-bold text-latte-deep">
              {r.imageCustom && r.imageUrl
                ? "รูปของรางวัล (รูปที่อัปโหลดเอง)"
                : BUILT_IN_REWARD_IMAGES[r.points]
                  ? "รูปของรางวัล (ใช้รูปชุดใหม่ของร้านอยู่ · อัปโหลดเพื่อเปลี่ยนได้)"
                  : "รูปของรางวัล (ไม่บังคับ)"}
              <input
                type="file"
                accept="image/*"
                disabled={uploadingId === r.id}
                className="mt-1 block w-full text-[11px] text-brown-soft file:mr-2 file:h-9 file:cursor-pointer file:rounded-full file:border-0 file:bg-honey/30 file:px-3 file:text-xs file:font-bold file:text-catcha-chocolate"
                onChange={(e) => e.target.files?.[0] && onRewardImage(i, r.id, e.target.files[0])}
              />
              {r.imageCustom && r.imageUrl && (
                <button
                  type="button"
                  onClick={() => {
                    const next = [...rewards];
                    next[i] = { ...next[i], imageUrl: undefined, imageCustom: undefined };
                    setRewards(next);
                  }}
                  className="mt-1 text-wait"
                >
                  {BUILT_IN_REWARD_IMAGES[r.points] ? "กลับไปใช้รูปชุดใหม่" : "ลบรูป"}
                </button>
              )}
            </label>
          </div>
          <Field
            label="แต้มที่ใช้"
            type="number"
            value={String(r.points)}
            onChange={(v) => {
              const next = [...rewards];
              next[i] = { ...r, points: Number(v) };
              setRewards(next);
            }}
          />
          <Field
            label="มูลค่าส่วนลด (บาท) — ตั้งไว้ = แลกแต้มแล้วได้คูปองใช้จริง"
            type="number"
            value={String(r.discount ?? "")}
            onChange={(v) => {
              const next = [...rewards];
              next[i] = { ...r, discount: v ? Number(v) : undefined };
              setRewards(next);
            }}
          />
          <Field
            label="รางวัล (ไทย)"
            value={r.reward.th}
            onChange={(v) => {
              const next = [...rewards];
              next[i] = { ...r, reward: { ...r.reward, th: v } };
              setRewards(next);
            }}
          />
          <Field
            label="รางวัล (EN)"
            value={r.reward.en}
            onChange={(v) => {
              const next = [...rewards];
              next[i] = { ...r, reward: { ...r.reward, en: v } };
              setRewards(next);
            }}
          />
        </div>
      ))}
      <div className="rounded-catcha border border-catcha-line bg-card p-3">
        <Field
          label="ป้ายส่วนลดในบิลเมื่อแลกแต้ม (บิล · การ์ด LINE · ใบเสร็จ)"
          value={pointsLabel}
          placeholder="เช่น แลกแต้ม {points} แต้ม"
          onChange={setPointsLabel}
        />
        <p className="mt-1 text-[11px] text-brown-soft">
          {"{points}"} = จำนวนแต้มที่ใช้ · {"{left}"} = แต้มที่ลูกค้าเหลือ · {"{baht}"} = ยอดที่ลด · ลบให้ว่าง = ไม่ต้องบอกว่าแลกแต้มมา
          <br />
          ตัวอย่างในบิล: ส่วนลด ({(pointsLabel.trim() || "—").replace(/\{points\}/g, "40").replace(/\{left\}/g, "12").replace(/\{baht\}/g, "150")})
        </p>
      </div>
      <button
        type="button"
        disabled={saving}
        onClick={() => onSave({ pointsRewards: rewards, pointsDiscountLabel: pointsLabel.trim() })}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-catcha-chocolate text-sm font-extrabold text-card shadow-catcha-sm disabled:opacity-50"
      >
        <Icon name="check" size={18} strokeWidth={2.2} />
        บันทึกรางวัลแต้ม
      </button>
    </div>
  );
}

function CrmTab({
  config,
  saving,
  onSave,
}: {
  config: SiteConfig;
  saving: boolean;
  onSave: (p: Partial<SiteConfig>) => void;
}) {
  const [form, setForm] = useState(config.crm);
  const [presetsText, setPresetsText] = useState(config.crm.tierPresets.join(", "));
  const [recalcBusy, setRecalcBusy] = useState(false);
  const [recalcMsg, setRecalcMsg] = useState("");

  useEffect(() => {
    setForm(config.crm);
    setPresetsText(config.crm.tierPresets.join(", "));
  }, [config.crm]);

  const rules = form.tierRules || {
    regularMinVisits: 1,
    vipMinVisits: 5,
    vipMinSpend: 0,
  };
  const setRule = (patch: Partial<typeof rules>) =>
    setForm({ ...form, tierRules: { ...rules, ...patch } });

  const recalcAll = async () => {
    setRecalcBusy(true);
    setRecalcMsg("");
    try {
      const res = await fetch("/api/customers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "recalc_all_tiers" }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        setRecalcMsg(`คำนวณใหม่ ${d.total} คน · เปลี่ยนระดับ ${d.updated} คน`);
      } else {
        setRecalcMsg("คำนวณไม่สำเร็จ");
      }
    } finally {
      setRecalcBusy(false);
    }
  };

  return (
    <form
      className="space-y-3 rounded-catcha bg-card p-4 shadow-catcha-sm"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          crm: {
            ...form,
            tierPresets: presetsText
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
          },
        });
      }}
    >
      <p className="text-xs text-brown-soft">
        ตั้งค่าตรวจจับลูกค้าที่หายไป + ข้อความตามทาง LINE · ใช้ใน Admin และ Telegram Bot
      </p>
      <Field
        label="ถือว่าหายไป (วัน)"
        type="number"
        value={String(form.inactiveDays)}
        onChange={(v) => setForm({ ...form, inactiveDays: Math.max(1, Number(v) || 60) })}
      />
      <Field
        label="ไม่ส่งซ้ำภายใน (วัน)"
        type="number"
        value={String(form.followUpCooldownDays)}
        onChange={(v) =>
          setForm({ ...form, followUpCooldownDays: Math.max(1, Number(v) || 30) })
        }
      />
      <label className="block text-xs font-bold text-brown-soft">
        ข้อความตามลูกค้า — ใช้ {"{name}"} {"{days}"} {"{cats}"}
        <textarea
          value={form.followUpMessage}
          onChange={(e) => setForm({ ...form, followUpMessage: e.target.value })}
          rows={5}
          className="mt-1 w-full rounded-catcha-sm border border-catcha-line bg-paper px-3 py-2.5 text-sm"
        />
        <a href="/admin/cards?card=missYou" className="mt-1 block text-[11px] font-bold text-latte-deep underline">
          ดูตัวอย่างการ์ด + แก้หัวข้อ สี และปุ่ม
        </a>
      </label>
      <Field
        label="Tier ที่ตั้งได้ (คั่นด้วย ,)"
        value={presetsText}
        onChange={setPresetsText}
      />

      <hr className="border-catcha-line" />
      <p className="text-xs font-extrabold text-catcha-chocolate">
        เงื่อนไขเลื่อนระดับลูกค้าอัตโนมัติ
      </p>
      <p className="text-[10px] text-brown-faint">
        ระบบจะเลื่อนระดับให้เองเมื่อลูกค้ามาใช้บริการครบ หรือยอดสะสมถึงเกณฑ์
        (Member = ลูกค้าที่เติมเครดิต)
      </p>
      <Field
        label="ลูกค้าประจำ — มาใช้บริการ (ครั้ง) ขึ้นไป"
        type="number"
        value={String(rules.regularMinVisits)}
        onChange={(v) => setRule({ regularMinVisits: Math.max(0, Number(v) || 0) })}
      />
      <Field
        label="VIP — มาใช้บริการ (ครั้ง) ขึ้นไป"
        type="number"
        value={String(rules.vipMinVisits)}
        onChange={(v) => setRule({ vipMinVisits: Math.max(0, Number(v) || 0) })}
      />
      <Field
        label="VIP — หรือยอดสะสมรวม (บาท) ขึ้นไป · 0 = ปิด"
        type="number"
        value={String(rules.vipMinSpend)}
        onChange={(v) => setRule({ vipMinSpend: Math.max(0, Number(v) || 0) })}
      />

      <SaveBtn saving={saving} />

      <hr className="border-catcha-line" />
      <button
        type="button"
        onClick={recalcAll}
        disabled={recalcBusy}
        className="flex h-11 w-full items-center justify-center gap-1.5 rounded-full bg-paper text-xs font-extrabold text-catcha-chocolate disabled:opacity-50"
      >
        {recalcBusy ? "กำลังคำนวณ…" : "คำนวณระดับลูกค้าใหม่ทั้งหมด (หลังแก้เงื่อนไข)"}
      </button>
      {recalcMsg && (
        <p className="text-center text-[11px] font-bold text-ok">{recalcMsg}</p>
      )}
      <p className="text-[10px] text-brown-faint">
        Cron อัตโนมัติ: GET /api/cron/inactive-followup (ตั้งใน Vercel Cron)
      </p>
    </form>
  );
}

function AdvancedTab({
  jsonText,
  setJsonText,
  saving,
  onSaveJson,
  onExport,
}: {
  jsonText: string;
  setJsonText: (s: string) => void;
  saving: boolean;
  onSaveJson: () => void;
  onExport: () => void;
}) {
  return (
    <div className="space-y-3 rounded-catcha bg-card p-4 shadow-catcha-sm">
      <MigrateSection />
      <MigratePhotosSection />
      <CleanupBroadcastSection />
      <ExportSheetsButton />
      <p className="text-[10px] text-brown-faint">
        ส่งออก 5 แท็บ: ลูกค้า+น้องแมว · การจอง · บิล · รายรับรายจ่าย · แต้มสะสม
        ไป Google Sheet เดียว (ต้องตั้ง GOOGLE_SPREADSHEET_ID) · ระบบทำให้อัตโนมัติทุกคืนอยู่แล้ว
      </p>

      {/* สำรองแบบครบทุกฟิลด์ — เอาไว้กู้คืนจริง ต่างจาก Sheets ที่ยุบข้อมูลให้อ่านง่าย */}
      <a
        href="/api/admin/backup"
        download
        className="flex h-11 w-full items-center justify-center gap-1.5 rounded-full bg-paper text-xs font-extrabold text-catcha-chocolate"
      >
        <Icon name="download" size={16} />
        ดาวน์โหลดสำรองข้อมูลทั้งหมด (.json)
      </a>
      <p className="text-[10px] text-brown-faint">
        ไฟล์เดียวครบทุกอย่าง ลูกค้า แมว นัด บิล บัญชี แต้ม โปร คูปอง คอร์ส
        บทความ พนักงาน ประวัติเติมเครดิต ประวัติใช้บริการ และการตั้งค่า —
        เก็บไว้กู้คืนได้จริง — มีข้อมูลส่วนตัวลูกค้าและรหัสพนักงาน เก็บในที่ปลอดภัย
      </p>
      <p className="text-xs text-brown-soft">
        แก้ตารางราคากรูมมิ่ง หรือสำรอง/กู้คืน config ทั้งหมด (สำหรับผู้ดูแลระบบ)
      </p>
      <textarea
        value={jsonText}
        onChange={(e) => setJsonText(e.target.value)}
        rows={16}
        className="w-full rounded-catcha-sm border border-catcha-line bg-paper p-3 font-mono text-[10px]"
      />
      <div className="flex gap-2">
        <button type="button" onClick={onExport} className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-paper text-xs font-bold text-brown">
          <Icon name="copy" size={16} />
          คัดลอก
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={onSaveJson}
          className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-catcha-chocolate text-xs font-bold text-card disabled:opacity-50"
        >
          <Icon name="download" size={16} className="rotate-180" />
          {saving ? "…" : "นำเข้า JSON"}
        </button>
      </div>
    </div>
  );
}


function MigratePhotosSection() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const run = async () => {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/admin/migrate-photos", { method: "POST" });
      const d = await res.json();
      if (!res.ok) {
        setMsg(`${d.error || "ทำไม่สำเร็จ"}`);
      } else {
        const total = d.photos + d.media + d.signatures;
        setMsg(
          total === 0
            ? "ไม่มีรูปเก่าที่ต้องย้ายแล้ว (เก็บเป็นไฟล์หมดแล้ว)"
            : `ย้ายแล้ว — รูปโปรไฟล์ ${d.photos}, อัลบั้ม ${d.media}, ลายเซ็น ${d.signatures}` +
              (d.errors?.length ? ` (พลาด ${d.errors.length} รายการ)` : "")
        );
      }
    } catch {
      setMsg("เชื่อมต่อไม่สำเร็จ");
    }
    setBusy(false);
  };

  return (
    <div className="rounded-catcha-sm border border-sage/40 bg-sage/10 p-3">
      <p className="text-xs font-extrabold text-catcha-chocolate">
        ย้ายรูป/วิดีโอเก่าไป Storage
      </p>
      <p className="mb-2 text-[10px] text-brown-soft">
        รูปโปรไฟล์แมว, อัลบั้มหลังบ้าน, ลายเซ็นยินยอม ที่เคยเก็บเป็น base64 ยัดในฐานข้อมูลตรงๆ
        (กินพื้นที่เปลือง) — ย้ายไปเก็บเป็นไฟล์แทน ประหยัดพื้นที่กว่าเดิม กดซ้ำได้ปลอดภัย
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={run}
        className="flex h-11 w-full items-center justify-center gap-1.5 rounded-full bg-paper text-xs font-extrabold text-catcha-chocolate disabled:opacity-50"
      >
        {busy ? "กำลังย้าย… (อาจใช้เวลาสักครู่)" : "ย้ายรูปเก่าตอนนี้"}
      </button>
      {msg && <p className="mt-2 text-[11px] font-bold text-brown">{msg}</p>}
    </div>
  );
}

function CleanupBroadcastSection() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const run = async () => {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/admin/cleanup-broadcast-images", { method: "POST" });
      const d = await res.json();
      if (!res.ok) {
        setMsg(`${d.error || "ทำไม่สำเร็จ"}`);
      } else {
        setMsg(
          d.removed === 0
            ? "ไม่มีรูปโปรเก่าค้างในฐานข้อมูลแล้ว"
            : `ลบรูปโปรเก่าออกจากฐานข้อมูลแล้ว ${d.removed} รูป`
        );
      }
    } catch {
      setMsg("เชื่อมต่อไม่สำเร็จ");
    }
    setBusy(false);
  };

  return (
    <div className="rounded-catcha-sm border border-sage/40 bg-sage/10 p-3">
      <p className="text-xs font-extrabold text-catcha-chocolate">
        ล้างรูปโปร broadcast เก่า
      </p>
      <p className="mb-2 text-[10px] text-brown-soft">
        รูปโปรที่เคยยิงเข้า LINE แล้วเก็บ base64 ค้างในฐานข้อมูล — ลบเฉพาะที่เก่ากว่า 30 วัน
        (LINE ดึงรูปไป cache ตั้งแต่ตอนส่งแล้ว) รีดพื้นที่ DB คืน · กดซ้ำได้ปลอดภัย
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={run}
        className="flex h-11 w-full items-center justify-center gap-1.5 rounded-full bg-paper text-xs font-extrabold text-catcha-chocolate disabled:opacity-50"
      >
        {busy ? "กำลังล้าง…" : "ล้างรูปโปรเก่าตอนนี้"}
      </button>
      {msg && <p className="mt-2 text-[11px] font-bold text-brown">{msg}</p>}
    </div>
  );
}

type SchemaCheckRow = {
  table: string;
  column: string;
  feature: string;
  ok: boolean;
  error?: string;
};

function MigrateSection() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [bootSql, setBootSql] = useState("");
  const [checkRows, setCheckRows] = useState<SchemaCheckRow[] | null>(null);

  // ตรวจซ้ำจากของจริงใน DB — ปุ่มตอบว่า "สำเร็จ" ไม่ได้แปลว่าคอลัมน์มาจริง
  const verify = async () => {
    try {
      const res = await fetch("/api/admin/migrate?check=1");
      const d = await res.json();
      setCheckRows(d.check?.connected ? d.check.rows : null);
    } catch {
      setCheckRows(null);
    }
  };

  useEffect(() => {
    verify();
  }, []);

  const run = async () => {
    setBusy(true);
    setMsg("");
    setBootSql("");
    try {
      const res = await fetch("/api/admin/migrate", { method: "POST" });
      const d = await res.json();
      if (d.bootstrapNeeded) {
        setBootSql(d.bootstrapSql || "");
        setMsg(
          "ต้องตั้งค่าครั้งแรกก่อน (ครั้งเดียว) — ก๊อป SQL ด้านล่างไปวางใน Supabase → SQL Editor → Run แล้วกดปุ่มนี้อีกครั้ง"
        );
      } else if (d.ok) {
        setMsg(
          d.applied.length > 0
            ? `อัปเดตฐานข้อมูลเรียบร้อย (${d.applied.length} รายการ) — ทุกฟีเจอร์พร้อมใช้แล้ว`
            : "ฐานข้อมูลเป็นเวอร์ชันล่าสุดอยู่แล้ว"
        );
      } else {
        setMsg(
          "บางรายการไม่สำเร็จ: " +
            (d.errors || []).map((e: { name: string }) => e.name).join(", ")
        );
      }
    } catch {
      setMsg("เชื่อมต่อไม่สำเร็จ");
    }
    await verify();
    setBusy(false);
  };

  const missing = (checkRows || []).filter((r) => !r.ok);

  return (
    <div className="rounded-catcha-sm border border-honey/50 bg-honey/10 p-3">
      <p className="text-xs font-extrabold text-catcha-chocolate">
        อัปเดตฐานข้อมูล (อัตโนมัติ)
      </p>
      <p className="mb-2 text-[10px] text-brown-soft">
        เพิ่มคอลัมน์/ตารางที่ฟีเจอร์ใหม่ต้องใช้ให้เอง — ไม่ต้องไปพิมพ์ SQL ใน Supabase อีก
        (ปลอดภัย กดซ้ำได้)
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={run}
        className="flex h-11 w-full items-center justify-center gap-1.5 rounded-full bg-paper text-xs font-extrabold text-catcha-chocolate disabled:opacity-50"
      >
        {busy ? "กำลังอัปเดต…" : "อัปเดตฐานข้อมูลตอนนี้"}
      </button>
      {msg && (
        <p className="mt-2 text-[11px] font-bold text-brown">{msg}</p>
      )}

      {checkRows && (
        <div className="mt-2 rounded-catcha-sm bg-paper px-2.5 py-2">
          {missing.length === 0 ? (
            <p className="text-[11px] font-bold text-brown">
              ตรวจแล้ว: ครบทุกรายการ ({checkRows.length}/{checkRows.length}) — ฟีเจอร์ทั้งหมดใช้ได้จริง
            </p>
          ) : (
            <>
              <p className="text-[11px] font-bold text-brown">
                ยังขาด {missing.length} รายการ — กดปุ่มด้านบนอีกครั้ง ถ้ายังขาดอยู่แปลว่า
                รันไม่ผ่านจริง
              </p>
              <ul className="mt-1 space-y-0.5">
                {missing.map((r) => (
                  <li key={`${r.table}.${r.column}`} className="text-[10px] text-brown-soft">
                    • {r.feature} <span className="font-mono">({r.table}.{r.column})</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      {bootSql && (
        <div className="mt-2">
          <textarea
            readOnly
            value={bootSql}
            rows={10}
            className="w-full rounded-catcha-sm border border-catcha-line bg-paper p-2 font-mono text-[9px]"
          />
          <button
            type="button"
            onClick={() => navigator.clipboard.writeText(bootSql)}
            className="mt-1 flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-paper text-[11px] font-bold text-brown"
          >
            <Icon name="copy" size={14} />
            คัดลอก SQL (วางใน Supabase ครั้งเดียว)
          </button>
        </div>
      )}
    </div>
  );
}

function PosterField({
  label,
  value,
  onChange,
  onUpload,
  fallback,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onUpload: (f: File) => void;
  /** รูปที่ใช้อยู่ตอนช่องนี้ว่าง (โชว์จางๆ แทน "ยังไม่มี") */
  fallback?: string;
}) {
  const hasImage = value.startsWith("data:") || value.startsWith("http") || value.startsWith("/");

  return (
    <div className="rounded-catcha-sm border border-catcha-line bg-paper p-3">
      <p className="mb-2 text-xs font-bold text-brown-soft">{label}</p>
      <div className="flex gap-3">
        {hasImage ? (
          <Image
            src={value}
            alt=""
            width={72}
            height={96}
            className="h-24 w-[72px] shrink-0 rounded-catcha-sm object-cover bg-card"
            unoptimized
          />
        ) : fallback ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={fallback} alt="" className="h-24 w-[72px] shrink-0 rounded-catcha-sm bg-card object-cover opacity-70" />
        ) : (
          <div className="flex h-24 w-[72px] shrink-0 items-center justify-center rounded-catcha-sm bg-card text-[9px] text-brown-faint">
            ยังไม่มี
          </div>
        )}
        <div className="flex flex-1 flex-col gap-2">
          <label className="block text-[10px] font-bold text-latte-deep">
            อัปโหลดรูป
            <input
              type="file"
              accept="image/*"
              className="mt-1 block w-full text-[11px] text-brown-soft file:mr-2 file:h-9 file:cursor-pointer file:rounded-full file:border-0 file:bg-honey/30 file:px-3 file:text-xs file:font-bold file:text-catcha-chocolate"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUpload(f);
              }}
            />
          </label>
          <input
            value={value.startsWith("data:") ? "" : value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="หรือวาง URL"
            className="w-full rounded-catcha-sm border border-catcha-line bg-card px-2 py-1.5 text-xs"
          />
        </div>
      </div>
    </div>
  );
}

/** กล่อง "ฉบับภาษาอังกฤษ" — ของที่ลูกค้าเห็น ตั้งแยกให้ลูกค้าที่ใช้ภาษาอังกฤษได้ (พับไว้ก่อน) */
function EnSection({ children, filled }: { children: React.ReactNode; filled?: boolean }) {
  return (
    <details className="mt-3 rounded-catcha-sm border border-catcha-line bg-paper/60 p-3">
      <summary className="cursor-pointer list-none text-xs font-extrabold text-catcha-chocolate">
        🇬🇧 English — ลูกค้าที่ใช้ภาษาอังกฤษเห็น
        <span className="ml-1 font-bold text-brown-faint">{filled ? "· ตั้งแล้ว" : "· แตะเพื่อตั้ง"}</span>
      </summary>
      <div className="mt-3 space-y-2">{children}</div>
    </details>
  );
}

function readImage(file: File, done: (url: string) => void) {
  const reader = new FileReader();
  reader.onload = () => done(String(reader.result));
  reader.readAsDataURL(file);
}

/** ช่องรูปภาษาอังกฤษ — ว่างไว้ = ใช้รูปอังกฤษเริ่มต้น (ถ้ามี) ไม่งั้นใช้รูปไทย */
function EnPosterField({
  value,
  thSrc,
  defaultEn,
  onChange,
}: {
  value: string;
  thSrc?: string;
  /** รูปอังกฤษเริ่มต้นที่รู้อยู่แล้ว (เช่น ตาม id ห้อง) */
  defaultEn?: string;
  onChange: (v: string) => void;
}) {
  const fallback = defaultEn || defaultEnPoster(thSrc);
  return (
    <div>
      <PosterField
        label="รูปภาษาอังกฤษ"
        value={value || ""}
        onChange={onChange}
        onUpload={(f) => readImage(f, onChange)}
        fallback={fallback}
      />
      <p className="mt-1 text-[10px] text-brown-faint">
        {value
          ? "ลูกค้าภาษาอังกฤษเห็นรูปนี้ · ลบ URL ออก = กลับไปใช้รูปเริ่มต้น"
          : fallback
            ? "ยังไม่ได้ตั้ง — ตอนนี้ใช้รูปภาษาอังกฤษเริ่มต้นของร้าน (รูปจางด้านบน)"
            : "ยังไม่ได้ตั้ง — ลูกค้าภาษาอังกฤษเห็นรูปไทย"}
      </p>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
}) {
  return (
    <label className="block text-xs font-bold text-brown-soft">
      {label}
      {type === "number" ? (
        <NumInput
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          className="mt-1 w-full rounded-catcha-sm border border-catcha-line bg-paper px-3 py-2.5 text-sm"
        />
      ) : (
        <input
          type={type}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          className="mt-1 w-full rounded-catcha-sm border border-catcha-line bg-paper px-3 py-2.5 text-sm"
        />
      )}
    </label>
  );
}

function TextAreaField({
  label,
  value,
  onChange,
  hint,
  rows = 4,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  rows?: number;
  placeholder?: string;
}) {
  return (
    <label className="block text-xs font-bold text-brown-soft">
      {label}
      <textarea
        value={value}
        rows={rows}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-catcha-sm border border-catcha-line bg-paper px-3 py-2 text-sm leading-relaxed"
      />
      {hint && (
        <span className="mt-0.5 block font-normal text-[10px] text-brown-faint">
          {hint}
        </span>
      )}
    </label>
  );
}

/** เวลาที่ส่ง — ตัวเลือกจำกัดตามรอบ cron ที่ตั้งไว้จริง (08:00 / 12:00 / 18:00 ไทย)
 *  เลือกได้เท่านี้เพราะ cron รันเป็นรอบตายตัว ไม่ใช่นาฬิกาที่ตั้งเวลาไหนก็ได้ */
function TimeSlotField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block text-xs font-bold text-brown-soft">
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-catcha-sm border border-catcha-line bg-paper px-3 py-2.5 text-sm"
      >
        <option value="08:00">เช้า (8 โมง)</option>
        <option value="12:00">เที่ยง (12 โมง)</option>
        <option value="18:00">หัวค่ำ (6 โมงเย็น)</option>
        <option value="19:30">ค่ำ (1 ทุ่มครึ่ง)</option>
      </select>
    </label>
  );
}

const AUTOMATION_DEFAULT = {
  confirmTomorrowEnabled: true,
  confirmDaysBefore: 1,
  depositReminderEnabled: true,
  depositReminderDays: 7,
  prestayReminderEnabled: true,
  prestayReminderDays: 3,
  checkinReminderEnabled: true,
  checkinReminderDays: 1,
  checkinReminderTime: "12:00",
  checkoutReminderEnabled: true,
  checkoutReminderDays: 1,
  checkoutReminderTime: "19:30",
  reviewRequestEnabled: true,
  reviewRequestDaysAfter: 1,
  receiptOnPaidEnabled: true,
  bookedCardOnSave: true,
  groomInfoEnabled: true,
  intakeAutoEnabled: true,
  freeLitterMinNights: 3,
  birthdayEnabled: true,
  birthdayCouponEnabled: true,
  birthdayCouponAmount: 100,
};

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex min-h-[44px] w-full items-center justify-between gap-3 py-1 text-left"
    >
      <span className="text-xs font-bold text-brown">{label}</span>
      <span
        className={`flex h-6 w-11 shrink-0 items-center rounded-full px-0.5 transition ${
          checked ? "bg-sage justify-end" : "bg-paper justify-start"
        }`}
      >
        <span className="h-5 w-5 rounded-full bg-card shadow-catcha-sm" />
      </span>
    </button>
  );
}

/** เปิด/ปิดฟีเจอร์รายร้าน — ปิด = ซ่อนเมนูหลังร้าน + ส่วนที่ลูกค้าเห็น + API ฝั่งลูกค้า */
function FeaturesTab({
  config,
  saving,
  onSave,
}: {
  config: SiteConfig;
  saving: boolean;
  onSave: (patch: Partial<SiteConfig>) => void;
}) {
  const [form, setForm] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(FEATURES.map((f) => [f.key, config.features?.[f.key] !== false]))
  );
  const draft = { features: form };
  const parentOff = (key?: FeatureKey) => (key ? !isFeatureOn(draft, key) : false);
  // คูปองชวนเพื่อน — ตั้งมูลค่า/อายุเองได้ (ว่าง = ค่าเริ่มต้น 100 บาท · 60 วัน)
  const [referral, setReferral] = useState(() => {
    const r = referralReward(config);
    return { amount: String(r.amount), expiresInDays: String(r.expiresInDays) };
  });
  // นัดอาบน้ำขอการ์ดเข้าพักอะไรด้วย (ชุดเดียวกับ PetFlow) — ไม่ได้ตั้ง = สมุดวัคซีน + ข้อตกลง
  const [groomCards, setGroomCards] = useState<string[]>(() => groomCardsOf(config));
  // การ์ดอัปเดตยาเห็บหมัด: ขอรูปหลักฐานไหม (เก็บใน intakeRules.fleaProof)
  const [rules, setRules] = useState<IntakeRules>(() => ({ ...config.intakeRules }));
  // ไทม์ไลน์สถานะบนการ์ดนัด: ชื่อแต่ละขั้น (ว่าง = ชื่อมาตรฐาน) + ขั้นที่ซ่อน
  const [timeline, setTimeline] = useState<BookingTimelineConfig>(() => ({
    labels: { ...config.bookingTimeline?.labels },
    hidden: [...(config.bookingTimeline?.hidden || [])],
    unpaidAlert: config.bookingTimeline?.unpaidAlert !== false,
  }));
  const setTimelineLabel = (k: TimelineLabelKey, v: string) =>
    setTimeline((t) => ({ ...t, labels: { ...t.labels, [k]: v } }));
  const toggleTimelineStep = (k: TimelineStepKey, show: boolean) =>
    setTimeline((t) => ({
      ...t,
      hidden: show ? (t.hidden || []).filter((x) => x !== k) : [...(t.hidden || []).filter((x) => x !== k), k],
    }));
  const toggleGroomCard = (key: string, v: boolean) =>
    setGroomCards((cur) => (v ? [...cur.filter((k) => k !== key), key] : cur.filter((k) => k !== key)));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          features: form,
          bookingTimeline: {
            labels: Object.fromEntries(
              Object.entries(timeline.labels || {})
                .map(([k, v]) => [k, (v || "").trim()])
                .filter(([, v]) => v)
            ),
            hidden: timeline.hidden || [],
            unpaidAlert: timeline.unpaidAlert !== false,
          },
          intakeRules: { ...config.intakeRules, ...rules, groomCards },
          referral: {
            amount: Math.max(0, Math.round(Number(referral.amount) || 0)) || REFERRAL_DEFAULT.amount,
            expiresInDays:
              Math.max(0, Math.round(Number(referral.expiresInDays) || 0)) || REFERRAL_DEFAULT.expiresInDays,
          },
        });
      }}
      className="space-y-4"
    >
      <p className="rounded-catcha-sm bg-paper px-3 py-2.5 text-[11px] leading-relaxed text-brown-soft">
        ปิดฟีเจอร์ไหน เมนูนั้นจะหายจากหลังร้าน และลูกค้าจะไม่เห็นในแอป ข้อมูลเดิมไม่หาย เปิดกลับมาเมื่อไหร่ก็ใช้ต่อได้ทันที
      </p>
      {FEATURE_GROUPS.map((g) => (
        <section key={g} className="rounded-catcha bg-card p-4 shadow-catcha-sm">
          <p className="mb-1 text-[11px] font-bold uppercase tracking-[0.12em] text-brown-soft">{g}</p>
          <ul className="divide-y divide-catcha-line">
            {FEATURES.filter((f) => f.group === g).map((f) => {
              const locked = parentOff(f.requires);
              return (
                <li key={f.key} className={`py-1 ${f.requires ? "pl-4" : ""} ${locked ? "opacity-40" : ""}`}>
                  <Toggle
                    label={f.label}
                    checked={!locked && form[f.key]}
                    onChange={(v) => !locked && setForm((prev) => ({ ...prev, [f.key]: v }))}
                  />
                  <p className="-mt-1 pb-1 text-[10px] text-brown-faint">
                    {locked ? `ปิดอยู่เพราะปิด "${FEATURES.find((x) => x.key === f.requires)?.label}"` : f.hint}
                  </p>
                  {f.key === "vaccine" && !locked && form.vaccine && (
                    <div className="pb-2">
                      <Toggle
                        label="นัดอาบน้ำ: ขอสมุดวัคซีนครั้งเดียว (มีในบัญชีน้องแล้วไม่ขอซ้ำ)"
                        checked={groomVaccineOnce({ intakeRules: rules })}
                        onChange={(v) => setRules((r) => ({ ...r, groomVaccineOnce: v }))}
                      />
                      <p className="-mt-1 text-[10px] text-brown-faint">
                        เปิด = น้องที่เคยส่งรูปสมุดวัคซีนแล้ว การ์ดขอข้อมูลและหน้าข้อตกลงอาบน้ำจะไม่ขอแนบอีก · ปิด = ขอทุกนัดอาบน้ำ · นัดเข้าพักขอทุกรอบเสมอ
                      </p>
                    </div>
                  )}
                  {f.key === "fleaUpdate" && !locked && form.fleaUpdate && (
                    <div className="pb-2">
                      <p className="pb-1 text-[11px] font-bold text-brown-soft">รูปหลักฐาน (กล่องยา / ใบเสร็จ / สมุดหมอ)</p>
                      <div className="flex flex-wrap gap-1.5">
                        {FLEA_PROOF_OPTIONS.map((o) => {
                          const on = fleaProofMode({ intakeRules: rules }) === o.key;
                          return (
                            <button
                              key={o.key}
                              type="button"
                              onClick={() => setRules((r) => ({ ...r, fleaProof: o.key }))}
                              className={`min-h-[36px] rounded-full px-3 text-[11px] font-bold ${
                                on ? "bg-latte-deep text-white" : "bg-paper text-brown-soft"
                              }`}
                            >
                              {o.label}
                            </button>
                          );
                        })}
                      </div>
                      <div className="pt-2">
                        <Toggle
                          label='รวมในการ์ด "เตรียมตัวก่อนเข้าพัก" (ปุ่มเดียว ไล่ทีละขั้น)'
                          checked={fleaInFlow({ intakeRules: rules })}
                          onChange={(v) => setRules((r) => ({ ...r, fleaInFlow: v }))}
                        />
                        <p className="-mt-1 text-[10px] text-brown-faint">
                          เปิด = ติ๊กยาเห็บหมัดพร้อมเรื่องอื่นแล้วได้การ์ดใบเดียว (ขั้นต่อจากข้อมูลน้อง) · ปิด = ส่งเป็นการ์ดแยกอีกใบเหมือนเดิม
                        </p>
                      </div>
                      {fleaInFlow({ intakeRules: rules }) && (
                        <label className="flex items-center gap-2 pt-2 text-[11px] font-bold text-brown-soft">
                          ไม่ขอซ้ำถ้าแจ้งมาแล้วภายใน
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            value={fleaFreshDays({ intakeRules: rules })}
                            onChange={(e) =>
                              setRules((r) => ({ ...r, fleaFreshDays: Math.max(0, Math.round(Number(e.target.value) || 0)) }))
                            }
                            className="min-h-[36px] w-16 rounded-catcha-sm border border-catcha-line bg-paper px-2 text-center text-xs text-catcha-chocolate"
                          />
                          วัน <span className="font-normal text-brown-faint">(0 = ขอทุกครั้ง)</span>
                        </label>
                      )}
                    </div>
                  )}
                  {f.key === "bookingTimeline" && !locked && form.bookingTimeline && (
                    <div className="space-y-2 pb-2">
                      <Toggle
                        label='เตือน "ยังไม่ได้เก็บเงิน" บนการ์ด'
                        checked={timeline.unpaidAlert !== false}
                        onChange={(v) => setTimeline((t) => ({ ...t, unpaidAlert: v }))}
                      />
                      <p className="-mt-1 text-[10px] text-brown-faint">
                        น้องมาถึงแล้วแต่ยังไม่ออกบิลหรือยังจ่ายไม่ครบ → ป้ายเหลืองบนการ์ด แตะไปหน้าคิดบิล · เคสที่จ่ายครบก่อนน้องมาถึง ขั้นชำระเงินจะสลับขึ้นไปก่อน &quot;รับน้อง&quot; ให้เอง
                      </p>
                      <p className="text-[11px] font-bold text-brown-soft">
                        ชื่อแต่ละขั้น (เว้นว่าง = ใช้ชื่อเดิม) · ปิดสวิตช์ = ซ่อนขั้นนั้น
                      </p>
                      {TIMELINE_LABEL_FIELDS.map((fd) => {
                        const step = (["booked", "confirmed", "arrived", "ready", "done"] as string[]).includes(fd.key)
                          ? (fd.key as TimelineStepKey)
                          : null;
                        const shown = !step || !(timeline.hidden || []).includes(step);
                        return (
                          <div key={fd.key} className={`flex items-end gap-2 ${shown ? "" : "opacity-50"}`}>
                            <label className="min-w-0 flex-1">
                              <span className="block text-[10px] font-bold text-brown-soft">{fd.label}</span>
                              <input
                                value={timeline.labels?.[fd.key] || ""}
                                placeholder={TIMELINE_LABEL_DEFAULTS[fd.key]}
                                onChange={(e) => setTimelineLabel(fd.key, e.target.value)}
                                className="mt-0.5 min-h-[40px] w-full rounded-catcha-sm border border-catcha-line bg-white px-3 text-sm"
                              />
                              {fd.hint && <span className="block text-[10px] text-brown-faint">{fd.hint}</span>}
                            </label>
                            {step && (
                              <button
                                type="button"
                                onClick={() => toggleTimelineStep(step, !shown)}
                                className={`mb-0.5 min-h-[40px] shrink-0 rounded-full px-3 text-[11px] font-bold ${
                                  shown ? "bg-sage/20 text-ok" : "bg-paper text-brown-soft"
                                }`}
                              >
                                {shown ? "โชว์" : "ซ่อน"}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {f.key === "referral" && !locked && form.referral && (
                    <div className="grid grid-cols-2 gap-2 pb-2">
                      <Field
                        label="คูปองคนละ (บาท)"
                        type="number"
                        value={referral.amount}
                        onChange={(v) => setReferral((r) => ({ ...r, amount: v }))}
                      />
                      <Field
                        label="ใช้ได้กี่วัน"
                        type="number"
                        value={referral.expiresInDays}
                        onChange={(v) => setReferral((r) => ({ ...r, expiresInDays: v }))}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {g === "ข้อมูลก่อนรับน้อง" && (
            <div className="mt-3 border-t border-catcha-line pt-3">
              <p className="text-sm font-extrabold text-catcha-chocolate">นัดอาบน้ำ ขอเพิ่มด้วย</p>
              <p className="pb-2 text-[10px] text-brown-faint">
                การ์ดเรื่องเข้าพักที่จะขึ้นในปุ่มส่ง LINE ของนัด/บิลอาบน้ำ (ปิด = ไม่มีปุ่มนั้นในนัดอาบน้ำ)
              </p>
              <ul className="divide-y divide-catcha-line">
                {GROOM_EXTRA_CARDS.map((c) => (
                  <li key={c.key} className="py-1">
                    <Toggle
                      label={c.label}
                      checked={groomCards.includes(c.key)}
                      onChange={(v) => toggleGroomCard(c.key, v)}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      ))}
      <SaveBtn saving={saving} />
    </form>
  );
}

function AutomationTab({
  config,
  saving,
  onSave,
}: {
  config: SiteConfig;
  saving: boolean;
  onSave: (p: Partial<SiteConfig>) => void;
}) {
  const [form, setForm] = useState({ ...AUTOMATION_DEFAULT, ...config.automation });
  useEffect(
    () => setForm({ ...AUTOMATION_DEFAULT, ...config.automation }),
    [config.automation]
  );
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  return (
    <form
      className="space-y-3 rounded-catcha bg-card p-4 shadow-catcha-sm"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ automation: form });
      }}
    >
      <p className="text-[11px] text-brown-soft">
        ระบบส่งอัตโนมัติ เที่ยงวัน (เวลาไทย) ทุกวัน — เปิด/ปิด และตั้งจำนวนวันได้เอง
        <br />
        การ์ดของเรื่องที่ปิดไว้ในแท็บ “เปิด/ปิดฟีเจอร์” จะไม่ถูกส่ง แม้เปิดไว้ตรงนี้
      </p>

      <div className="rounded-catcha-sm border border-catcha-line p-3">
        <Toggle
          label="ส่งการ์ดยืนยันนัดอัตโนมัติ"
          checked={form.confirmTomorrowEnabled}
          onChange={(v) => set({ confirmTomorrowEnabled: v })}
        />
        {form.confirmTomorrowEnabled && (
          <Field
            label="ส่งล่วงหน้า (วัน) — 1 = พรุ่งนี้"
            type="number"
            value={String(form.confirmDaysBefore)}
            onChange={(v) => set({ confirmDaysBefore: Math.max(1, Number(v) || 1) })}
          />
        )}
      </div>

      <div className="rounded-catcha-sm border border-catcha-line p-3">
        <Toggle
          label="เตือนยอดคงเหลือก่อนเข้าพัก"
          checked={form.depositReminderEnabled}
          onChange={(v) => set({ depositReminderEnabled: v })}
        />
        {form.depositReminderEnabled && (
          <Field
            label="ส่งก่อนเข้าพัก (วัน)"
            type="number"
            value={String(form.depositReminderDays)}
            onChange={(v) => set({ depositReminderDays: Math.max(0, Number(v) || 0) })}
          />
        )}
      </div>

      <div className="rounded-catcha-sm border border-catcha-line p-3">
        <Toggle
          label="แจ้งเข้าพัก + เงื่อนไข ก่อนเข้าพัก"
          checked={form.prestayReminderEnabled}
          onChange={(v) => set({ prestayReminderEnabled: v })}
        />
        {form.prestayReminderEnabled && (
          <Field
            label="ส่งก่อนเข้าพัก (วัน)"
            type="number"
            value={String(form.prestayReminderDays)}
            onChange={(v) => set({ prestayReminderDays: Math.max(0, Number(v) || 0) })}
          />
        )}
      </div>

      <div className="rounded-catcha-sm border border-catcha-line p-3">
        <Toggle
          label="เตือนเช็คอิน ก่อนวันเข้าพัก"
          checked={form.checkinReminderEnabled}
          onChange={(v) => set({ checkinReminderEnabled: v })}
        />
        {form.checkinReminderEnabled && (
          <div className="mt-1 grid grid-cols-2 gap-2">
            <Field
              label="ส่งก่อนเข้าพัก (วัน)"
              type="number"
              value={String(form.checkinReminderDays)}
              onChange={(v) => set({ checkinReminderDays: Math.max(0, Number(v) || 0) })}
            />
            <TimeSlotField
              label="ส่งช่วงไหน"
              value={form.checkinReminderTime || "12:00"}
              onChange={(v) => set({ checkinReminderTime: v })}
            />
          </div>
        )}
        {form.checkinReminderEnabled && (
          <p className="mt-1 text-[10px] text-brown-faint">
            ใส่ 0 = ส่งวันเข้าพักเลย (ไม่ต้องรอวันก่อนหน้า)
          </p>
        )}
      </div>

      <div className="rounded-catcha-sm border border-catcha-line p-3">
        <Toggle
          label="เตือนเช็คเอาท์ ก่อนวันออก"
          checked={form.checkoutReminderEnabled}
          onChange={(v) => set({ checkoutReminderEnabled: v })}
        />
        {form.checkoutReminderEnabled && (
          <div className="mt-1 grid grid-cols-2 gap-2">
            <Field
              label="ส่งก่อนเช็คเอาท์ (วัน)"
              type="number"
              value={String(form.checkoutReminderDays)}
              onChange={(v) => set({ checkoutReminderDays: Math.max(0, Number(v) || 0) })}
            />
            <TimeSlotField
              label="ส่งช่วงไหน"
              value={form.checkoutReminderTime || "19:30"}
              onChange={(v) => set({ checkoutReminderTime: v })}
            />
          </div>
        )}
        {form.checkoutReminderEnabled && (
          <p className="mt-1 text-[10px] text-brown-faint">
            ใส่ 0 = ส่งวันเช็คเอาท์เลย (ไม่ต้องรอวันก่อนหน้า)
          </p>
        )}
      </div>

      <div className="rounded-catcha-sm border border-catcha-line p-3">
        <Toggle
          label="บันทึกจองให้ลูกค้า → ติ๊กส่งการ์ดยืนยันคิวทาง LINE ไว้ให้เลย"
          checked={form.bookedCardOnSave !== false}
          onChange={(v) => set({ bookedCardOnSave: v })}
        />
        <p className="mt-1 text-[10px] text-brown-soft">
          หน้าบันทึกจองมีช่องติ๊ก &quot;ส่งการ์ดยืนยันคิว&quot; เอาติ๊กออกได้ทุกครั้ง · ปิดไว้ = ช่องไม่ติ๊กไว้ให้ ร้านติ๊กเองเมื่ออยากส่ง ·
          ส่งซ้ำได้ที่ปุ่ม ส่ง LINE › ยืนยันคิว · แก้ข้อความที่ การ์ด LINE › ยืนยันคิว
        </p>
      </div>

      <div className="rounded-catcha-sm border border-catcha-line p-3">
        <Toggle
          label="ถามว่าจะส่งใบเสร็จทาง LINE ไหม ตอนกดรับชำระเงิน"
          checked={form.receiptOnPaidEnabled !== false}
          onChange={(v) => set({ receiptOnPaidEnabled: v })}
        />
        <p className="mt-1 text-[10px] text-brown-soft">
          กดตกลง = ส่งการ์ดใบเสร็จ · บิลที่เคยส่งแล้วจะเตือนก่อนส่งซ้ำ · ปิดไว้ = ไม่ถาม ส่งเองที่ปุ่ม ส่ง LINE
        </p>
      </div>

      <div className="rounded-catcha-sm border border-catcha-line p-3">
        <Toggle
          label="ลูกค้าส่งสลิปในแชท → ตรวจกับธนาคาร ลงบิล + ส่งใบเสร็จเอง"
          checked={form.slipAutoEnabled !== false}
          onChange={(v) => set({ slipAutoEnabled: v })}
        />
        <p className="mt-1 text-[10px] text-brown-soft">
          ทำเองเฉพาะสลิปจริงที่เข้าบัญชีร้าน และยอดตรงกับบิลค้างของลูกค้าคนนั้นพอดี (ยอดคงเหลือ = ปิดบิล + ใบเสร็จ ·
          ยอดมัดจำ = รับมัดจำ + การ์ดขอบคุณ) · ยอดไม่ตรง/สลิปซ้ำ/ตรวจไม่ผ่าน → แจ้ง Telegram ไม่ลงอะไร
          <br />
          ต้องใส่ EASYSLIP_API_KEY ใน Vercel ก่อน และเพิ่มบัญชีรับเงินของร้านไว้ใน EasySlip (ใช้เช็กว่าโอนเข้าบัญชีร้านจริง)
        </p>
        {form.slipAutoEnabled !== false && (
          <div className="mt-2">
            <Toggle
              label="ส่งให้ EasySlip ตรวจเฉพาะรูปที่มี QR สลิป"
              checked={form.slipQrPrecheck !== false}
              onChange={(v) => set({ slipQrPrecheck: v })}
            />
            <p className="mt-1 text-[10px] text-brown-soft">
              ระบบอ่าน QR ในรูปเองก่อน (ฟรี) รูปแมว/รูปทั่วไปที่ไม่มี QR สลิปจะไม่ถูกส่งไปตรวจ ไม่เสียโควต้า · ปิด = ส่งทุกรูปของลูกค้าที่มีบิลค้าง
            </p>
          </div>
        )}
        {form.slipAutoEnabled !== false && <EasySlipQuotaLine />}
      </div>

      <div className="rounded-catcha-sm border border-catcha-line p-3">
        <Toggle
          label="ขอรีวิวอัตโนมัติ หลังเช็คเอาท์ (ห้องพัก)"
          checked={form.reviewRequestEnabled}
          onChange={(v) => set({ reviewRequestEnabled: v })}
        />
        {form.reviewRequestEnabled && (
          <Field
            label="ส่งหลังเช็คเอาท์ (วัน)"
            type="number"
            value={String(form.reviewRequestDaysAfter)}
            onChange={(v) => set({ reviewRequestDaysAfter: Math.max(0, Number(v) || 0) })}
          />
        )}
        <p className="mt-1 text-[10px] text-brown-soft">
          แยกคำขอรีวิวออกจากใบเสร็จ — ลูกค้าที่จ่ายล่วงหน้าก่อนเข้าพักจะไม่ถูกขอรีวิวตอนจ่ายเงิน
        </p>
      </div>

      <div className="rounded-catcha-sm border border-catcha-line p-3">
        <Field
          label="แถมทรายฟรีเมื่อเข้าพัก (คืน) ขึ้นไป"
          type="number"
          value={String(form.freeLitterMinNights)}
          onChange={(v) => set({ freeLitterMinNights: Math.max(1, Number(v) || 1) })}
        />
        <p className="mt-1 text-[10px] text-brown-soft">
          ถ้าเข้าพักน้อยกว่านี้ การ์ดเตือนเตรียมตัวจะบอกให้ลูกค้าเตรียมทรายมาเอง
          (ใส่ {"{litterNote}"} ในข้อความ)
        </p>
      </div>

      <div className="rounded-catcha-sm border border-catcha-line p-3">
        <Toggle
          label="สอบถามประวัติน้องก่อนอาบน้ำ (พ่วงกับยืนยันนัด)"
          checked={form.groomInfoEnabled}
          onChange={(v) => set({ groomInfoEnabled: v })}
        />
        <p className="mt-1 text-[10px] text-brown-soft">
          นัดอาบน้ำ: หลังส่งการ์ดยืนยันนัด จะส่งการ์ดให้ลูกค้ากรอกประวัติน้อง (โรค/นิสัย/แพ้) ต่อทันที
        </p>
      </div>

      <div className="rounded-catcha-sm border border-catcha-line p-3">
        <Toggle
          label="ถามข้อมูลก่อนรับน้องอัตโนมัติ"
          checked={form.intakeAutoEnabled !== false}
          onChange={(v) => set({ intakeAutoEnabled: v })}
        />
        <p className="mt-1 text-[10px] text-brown-soft">
          ส่งเฉพาะใบที่ลูกค้ายังไม่ได้ส่ง — นัดเข้าพัก: ข้อมูลน้องก่อนเข้าพัก สมุดวัคซีน บัตรประชาชน และกฎ + กดยินยอม
          พ่วงไปกับชุดแจ้งเตรียมตัวก่อนเข้าพัก · นัดอาบน้ำ: สมุดวัคซีน และกฎ + กดยินยอม พ่วงไปกับการ์ดยืนยันนัด
        </p>
      </div>

      <Toggle
        label="คัดกรองวันเกิดเข้าคิวรอตรวจ"
        checked={form.birthdayEnabled}
        onChange={(v) => set({ birthdayEnabled: v })}
      />
      <p className="-mt-1 text-[10px] text-brown-faint">
        ไม่ส่งอัตโนมัติแล้ว — ระบบแค่คัดวันเกิดของวันนี้ไว้ให้ที่{" "}
        <a href="/admin/birthdays" className="underline">
          วันเกิดลูกค้า
        </a>{" "}
        ต้องเข้าไปตรวจข้อความแล้วกดส่งเอง (คูปองก็แจกตอนกดส่งเท่านั้น)
      </p>

      <div className="rounded-catcha-sm border border-catcha-line p-3">
        <Toggle
          label="แจกคูปองวันเกิดตอนกดส่ง (แมว/เจ้าของ)"
          checked={form.birthdayCouponEnabled}
          onChange={(v) => set({ birthdayCouponEnabled: v })}
        />
        {form.birthdayCouponEnabled && (
          <Field
            label="มูลค่าคูปองวันเกิด (บาท)"
            type="number"
            value={String(form.birthdayCouponAmount)}
            onChange={(v) => set({ birthdayCouponAmount: Math.max(0, Number(v) || 0) })}
          />
        )}
        <p className="mt-1 text-[10px] text-brown-soft">
          วันเกิดน้อง/เจ้าของ ระบบจะแถมคูปองเข้ากระเป๋าให้เอง (ครั้งเดียวต่อปี · ใช้ได้ 30 วัน) พร้อมข้อความอวยพร
        </p>
      </div>

      <SaveBtn saving={saving} />
    </form>
  );
}

const OPTIONS_DEFAULT = {
  servicePresets: [] as { label: string; amount: number }[],
  freebies: [] as string[],
  catBreeds: [] as string[],
  referralOptions: [] as string[],
};

function ListsTab({
  config,
  saving,
  onSave,
}: {
  config: SiteConfig;
  saving: boolean;
  onSave: (p: Partial<SiteConfig>) => void;
}) {
  const [form, setForm] = useState({ ...OPTIONS_DEFAULT, ...config.options });
  useEffect(() => setForm({ ...OPTIONS_DEFAULT, ...config.options }), [config.options]);
  const presets = form.servicePresets;

  const setPreset = (i: number, patch: Partial<{ label: string; amount: number }>) =>
    setForm((f) => ({
      ...f,
      servicePresets: f.servicePresets.map((p, k) => (k === i ? { ...p, ...patch } : p)),
    }));

  return (
    <form
      className="space-y-3 rounded-catcha bg-card p-4 shadow-catcha-sm"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          options: {
            ...form,
            servicePresets: form.servicePresets.filter((p) => p.label.trim()),
          },
        });
      }}
    >
      <p className="text-xs font-extrabold text-catcha-chocolate">
        บริการเสริม (หน้าคิดเงิน) — ชื่อ + ราคา
      </p>
      <div className="space-y-2">
        {presets.map((p, i) => (
          <div key={i} className="flex gap-2">
            <input
              value={p.label}
              onChange={(e) => setPreset(i, { label: e.target.value })}
              placeholder="ชื่อบริการ"
              className="min-w-0 flex-1 rounded-catcha-sm border border-catcha-line bg-paper px-3 py-2 text-sm"
            />
            <NumInput
              type="number"
              value={String(p.amount)}
              onChange={(e) => setPreset(i, { amount: Number(e.target.value) || 0 })}
              className="w-20 rounded-catcha-sm border border-catcha-line bg-paper px-2 py-2 text-right text-sm"
            />
            <button
              type="button"
              onClick={() =>
                setForm((f) => ({
                  ...f,
                  servicePresets: f.servicePresets.filter((_, k) => k !== i),
                }))
              }
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-wait"
              aria-label="ลบ"
            >
              <Icon name="x" size={16} />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() =>
            setForm((f) => ({
              ...f,
              servicePresets: [...f.servicePresets, { label: "", amount: 0 }],
            }))
          }
          className="w-full rounded-catcha-sm border border-dashed border-catcha-line py-2 text-xs font-bold text-latte-deep"
        >
          + เพิ่มบริการ
        </button>
      </div>

      <hr className="border-catcha-line" />
      <TextAreaField
        label="ของแถม (ฟรี) — 1 บรรทัด = 1 อย่าง"
        value={form.freebies.join("\n")}
        onChange={(v) =>
          setForm((f) => ({ ...f, freebies: v.split("\n").map((s) => s.trim()).filter(Boolean) }))
        }
        rows={4}
      />
      <TextAreaField
        label="สายพันธุ์แมว (หน้าลงทะเบียน) — 1 บรรทัด = 1 พันธุ์"
        value={form.catBreeds.join("\n")}
        onChange={(v) =>
          setForm((f) => ({ ...f, catBreeds: v.split("\n").map((s) => s.trim()).filter(Boolean) }))
        }
        rows={8}
      />
      <TextAreaField
        label="รู้จักร้านจากไหน (referral) — 1 บรรทัด = 1 ตัวเลือก"
        value={form.referralOptions.join("\n")}
        onChange={(v) =>
          setForm((f) => ({
            ...f,
            referralOptions: v.split("\n").map((s) => s.trim()).filter(Boolean),
          }))
        }
        rows={5}
      />

      <SaveBtn saving={saving} />
    </form>
  );
}

/** ของฝากลูกค้า — ปุ่มลัดชื่อของ + การแจ้งเตือน (เปิด/ปิดทั้งเรื่องที่ เปิด/ปิดฟีเจอร์) */
function BelongingsSettings({
  config,
  saving,
  onSave,
}: {
  config: SiteConfig;
  saving: boolean;
  onSave: (p: Partial<SiteConfig>) => void;
}) {
  const init = () => {
    const r = resolveBelongings(config.belongings);
    return { ...r, chipsText: r.chips.join("\n") };
  };
  const [form, setForm] = useState(init);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setForm(init()), [config.belongings]);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const on = isFeatureOn(config, "belongings");

  return (
    <form
      className="space-y-2 rounded-catcha bg-card p-4 shadow-catcha-sm"
      onSubmit={(e) => {
        e.preventDefault();
        const { chipsText, ...rest } = form;
        onSave({
          belongings: {
            ...rest,
            chips: chipsText.split("\n").map((s) => s.trim()).filter(Boolean),
          },
        });
      }}
    >
      <p className="text-xs font-extrabold text-catcha-chocolate">🎒 ของฝากลูกค้า (ถ่ายรูป + เช็กคืนของ)</p>
      {!on && (
        <p className="rounded-catcha-sm bg-wait/10 px-3 py-2 text-[11px] font-bold text-wait">
          ตอนนี้ปิดอยู่ — เปิดได้ที่ ตั้งค่า › เปิด/ปิดฟีเจอร์ › ของฝากลูกค้า
        </p>
      )}
      <TextAreaField
        label="ปุ่มลัดชื่อของ — 1 บรรทัด = 1 อย่าง (แตะเลือกบนการ์ดนัด ไม่ต้องพิมพ์)"
        value={form.chipsText}
        onChange={(v) => set({ chipsText: v })}
        rows={6}
        hint="ลบหมด = ไม่มีปุ่มลัด ถ่ายรูปอย่างเดียวก็ได้"
      />
      <Toggle label="ใช้กับนัดอาบน้ำด้วย (ปกติใช้แค่เข้าพัก)" checked={form.groom} onChange={(v) => set({ groom: v })} />
      <Toggle
        label="ส่งรูปของฝากเข้า Telegram ทันทีที่ถ่าย"
        checked={form.telegramOnSave}
        onChange={(v) => set({ telegramOnSave: v })}
      />
      <Toggle
        label="แจ้ง Telegram ตอนกด &quot;คืนครบแล้ว&quot;"
        checked={form.telegramOnReturn}
        onChange={(v) => set({ telegramOnReturn: v })}
      />
      <Toggle
        label="สรุปเช้า Telegram: บ้านที่ต้องคืนของวันนี้ (พร้อมรูป) + บ้านที่กลับแล้วแต่ยังไม่กดคืน"
        checked={form.morningReminder}
        onChange={(v) => set({ morningReminder: v })}
      />
      <Toggle
        label="ลูกค้าวันนี้: เตือนให้ถ่ายรูปของตอนรับน้อง"
        checked={form.checkinTodo}
        onChange={(v) => set({ checkinTodo: v })}
      />
      <SaveBtn saving={saving} />
    </form>
  );
}

/** AI ตอบแชท LINE (ChatGPT) — เปิด/ปิด, ตอบตลอดหรือนอกเวลา, ข้อมูลร้านที่ให้ AI ใช้, ลองถาม */
function AiChatTab({
  config,
  saving,
  onSave,
}: {
  config: SiteConfig;
  saving: boolean;
  onSave: (p: Partial<SiteConfig>) => void;
}) {
  const init = () => {
    const c = config.aiChat || {};
    return {
      enabled: c.enabled ?? true,
      mode: c.mode === "afterHours" ? ("afterHours" as const) : ("always" as const),
      facts: c.facts?.trim() || AI_CHAT_FACTS_DEFAULT,
      pauseHours: c.pauseHours ?? 3,
      notifyEachReply: !!c.notifyEachReply,
      openTime: c.openTime || "09:00",
      closeTime: c.closeTime || "19:00",
    };
  };
  const [form, setForm] = useState(init);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setForm(init()), [config.aiChat]);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const [ready, setReady] = useState<boolean | null>(null);
  useEffect(() => {
    adminJson<{ ready: boolean }>("/api/ai-chat").then((r) => setReady(r.ok ? r.data.ready : null));
  }, []);

  const [chat, setChat] = useState<{ role: "customer" | "shop"; text: string; handoff?: boolean }[]>([]);
  const [ask, setAsk] = useState("");
  const [asking, setAsking] = useState(false);
  const [askErr, setAskErr] = useState("");
  const send = async () => {
    const text = ask.trim();
    if (!text || asking) return;
    setAsking(true);
    setAskErr("");
    const r = await adminJson<{ reply: string; handoff: boolean }>("/api/ai-chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, history: chat, aiChat: { facts: form.facts } }),
    });
    setAsking(false);
    if (!r.ok) return setAskErr(r.error);
    setChat((c) => [...c, { role: "customer", text }, { role: "shop", text: r.data.reply, handoff: r.data.handoff }]);
    setAsk("");
  };

  return (
    <form
      className="space-y-3 rounded-catcha bg-card p-4 shadow-catcha-sm"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          aiChat: {
            ...form,
            facts: form.facts.trim() === AI_CHAT_FACTS_DEFAULT ? "" : form.facts.trim(),
            pauseHours: Math.max(0.5, Number(form.pauseHours) || 3),
          },
        });
      }}
    >
      <p className="text-[11px] text-brown-soft">
        ลูกค้าพิมพ์มาในแชท LINE → ChatGPT ตอบเป็นข้อความธรรมดาให้ทันที โดยตอบจากข้อมูลร้านด้านล่างเท่านั้น
        ไม่แน่ใจ / ลูกค้าขอคุยกับพนักงาน / จะจองจริง → แจ้งเข้า Telegram ให้พนักงานตอบต่อ
        <br />
        การส่งอัตโนมัติอื่น ๆ (เตือนนัด บิล ฯลฯ) ยังเป็นการ์ดเหมือนเดิม
      </p>

      {ready === false && (
        <p className="rounded-catcha-sm bg-paper p-3 text-[11px] font-bold text-red-700">
          ยังไม่ได้ใส่คีย์ ChatGPT — ใส่ OPENAI_API_KEY ใน Vercel (Settings › Environment Variables) แล้ว Redeploy ก่อน AI ถึงจะเริ่มตอบ
        </p>
      )}

      <div className="rounded-catcha-sm border border-catcha-line p-3">
        <Toggle label="ให้ AI ตอบแชทลูกค้า" checked={form.enabled} onChange={(v) => set({ enabled: v })} />
        {form.enabled && (
          <div className="mt-2 space-y-2">
            <label className="block text-xs font-bold text-brown-soft">
              ตอบเมื่อไหร่
              <select
                value={form.mode}
                onChange={(e) => set({ mode: e.target.value === "afterHours" ? "afterHours" : "always" })}
                className="mt-1 w-full rounded-catcha-sm border border-catcha-line bg-paper px-3 py-2.5 text-sm"
              >
                <option value="always">ตอบตลอดเวลา</option>
                <option value="afterHours">เฉพาะนอกเวลาร้าน + วันหยุด</option>
              </select>
            </label>
            {form.mode === "afterHours" && (
              <div className="grid grid-cols-2 gap-2">
                <Field label="ร้านเปิด" type="time" value={form.openTime} onChange={(v) => set({ openTime: v })} />
                <Field label="ร้านปิด" type="time" value={form.closeTime} onChange={(v) => set({ closeTime: v })} />
              </div>
            )}
            <Field
              label="ส่งต่อพนักงานแล้ว ให้ AI เงียบกับลูกค้าคนนั้นกี่ชั่วโมง"
              type="number"
              value={String(form.pauseHours)}
              onChange={(v) => set({ pauseHours: Number(v) || 0 })}
            />
            <Toggle
              label="แจ้ง Telegram ทุกครั้งที่ AI ตอบ"
              checked={form.notifyEachReply}
              onChange={(v) => set({ notifyEachReply: v })}
            />
          </div>
        )}
      </div>

      <TextAreaField
        label="ข้อมูลร้านที่ให้ AI ใช้ตอบ"
        rows={10}
        value={form.facts}
        onChange={(v) => set({ facts: v })}
        hint="บรรทัดละ 1 เรื่อง · AI ตอบได้เฉพาะเรื่องที่อยู่ตรงนี้ (+ ห้องพักและราคาอาบน้ำจากหน้าตั้งค่า) เรื่องอื่นจะส่งต่อพนักงาน"
      />
      <button
        type="button"
        onClick={() => set({ facts: AI_CHAT_FACTS_DEFAULT })}
        className="text-[11px] font-bold text-brown-soft underline"
      >
        ใช้ข้อความตั้งต้น
      </button>

      <div className="space-y-2 rounded-catcha-sm border border-catcha-line p-3">
        <p className="text-xs font-bold text-brown">ลองถามเหมือนเป็นลูกค้า (ไม่ส่งหาใคร)</p>
        {chat.map((m, i) => (
          <div
            key={i}
            className={`whitespace-pre-wrap rounded-catcha-sm px-3 py-2 text-sm ${
              m.role === "customer" ? "ml-8 bg-paper" : "mr-8 bg-sage/20"
            }`}
          >
            {m.text}
            {m.handoff && <span className="mt-1 block text-[10px] font-bold text-brown-soft">→ ส่งต่อพนักงานทาง Telegram</span>}
          </div>
        ))}
        <div className="flex gap-2">
          <input
            value={ask}
            onChange={(e) => setAsk(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                send();
              }
            }}
            placeholder="เช่น อาบน้ำแมวเปอร์เซียเท่าไหร่คะ"
            className="min-w-0 flex-1 rounded-catcha-sm border border-catcha-line bg-paper px-3 py-2.5 text-sm"
          />
          <button
            type="button"
            onClick={send}
            disabled={asking}
            className="shrink-0 rounded-full bg-catcha-chocolate px-4 text-sm font-bold text-card disabled:opacity-50"
          >
            {asking ? "…" : "ถาม"}
          </button>
        </div>
        {askErr && <p className="text-[11px] font-bold text-red-700">{askErr}</p>}
        {chat.length > 0 && (
          <button type="button" onClick={() => setChat([])} className="text-[11px] text-brown-soft underline">
            เริ่มใหม่
          </button>
        )}
      </div>

      <SaveBtn saving={saving} />
    </form>
  );
}

function SaveBtn({ saving }: { saving: boolean }) {
  return (
    <button
      type="submit"
      disabled={saving}
      className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-catcha-chocolate text-sm font-extrabold text-card shadow-catcha-sm disabled:opacity-50"
    >
      <Icon name="check" size={18} strokeWidth={2.2} />
      {saving ? "กำลังบันทึก…" : "บันทึก"}
    </button>
  );
}

/** โลโก้บนเอกสาร — ย่อเหลือไม่เกิน 400px แล้วเก็บในตั้งค่า (ไม่ตั้ง = ใช้โลโก้ร้าน) */
function DocLogoField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex items-center gap-3">
      <span className="flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-catcha-sm border border-catcha-line bg-white p-1">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={value || "/logo.jpg"} alt="โลโก้บนเอกสาร" className="max-h-full max-w-full object-contain" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold text-brown-soft">โลโก้บนเอกสาร</p>
        <div className="mt-1 flex flex-wrap gap-2">
          <label className="flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full bg-catcha-chocolate px-3.5 text-xs font-extrabold text-card">
            <Icon name="image" size={14} />
            {busy ? "กำลังอัป…" : value ? "เปลี่ยนโลโก้" : "อัปโหลดโลโก้"}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                setBusy(true);
                try {
                  onChange(await toJpegDataUrl(f, 400));
                } catch (err) {
                  alert(err instanceof Error ? err.message : "อัปโหลดไม่สำเร็จ");
                } finally {
                  setBusy(false);
                }
              }}
            />
          </label>
          {value && (
            <button type="button" onClick={() => onChange("")} className="min-h-[40px] rounded-full bg-card px-3.5 text-xs font-bold text-brown">
              ใช้โลโก้ร้าน
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** โควต้า EasySlip จริงตอนนี้ (ดูอย่างเดียว ไม่กินโควต้า) */
function EasySlipQuotaLine() {
  type Q = { remaining: number | null; max: number | null; used: number; expiresAt?: string; expired: boolean; plan?: string };
  const [state, setState] = useState<{ quota?: Q; error?: string } | null>(null);
  useEffect(() => {
    adminJson<{ ok: boolean; quota?: Q; error?: string }>("/api/easyslip").then((r) =>
      setState(r.ok ? (r.data.ok ? { quota: r.data.quota } : { error: r.data.error }) : { error: r.error })
    );
  }, []);
  if (!state) return <p className="mt-2 text-[11px] text-brown-soft">กำลังดูโควต้า EasySlip…</p>;
  if (state.error) {
    const msg =
      state.error === "no_key"
        ? "ยังไม่ได้ใส่ EASYSLIP_API_KEY ใน Vercel"
        : /401|INVALID_API_KEY/.test(state.error)
          ? "คีย์ EasySlip ใช้ไม่ได้ — เช็ก EASYSLIP_API_KEY ใน Vercel"
          : `ดูโควต้าไม่ได้ (${state.error})`;
    return <p className="mt-2 text-[11px] font-semibold text-red-600">EasySlip: {msg}</p>;
  }
  const q = state.quota!;
  const exp = q.expiresAt ? new Date(q.expiresAt).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" }) : "";
  const out = q.expired || q.remaining === 0;
  return (
    <p className={`mt-2 text-[11px] font-semibold ${out ? "text-red-600" : "text-brown"}`}>
      EasySlip{q.plan ? ` (${q.plan})` : ""}: ใช้ไป {q.used.toLocaleString()} ครั้ง ·{" "}
      {q.max == null ? "ไม่จำกัดครั้ง" : `เหลือ ${(q.remaining ?? 0).toLocaleString()} จาก ${q.max.toLocaleString()} ครั้ง`}
      {exp ? ` · ${q.expired ? "หมดอายุแล้ว" : "หมดอายุ"} ${exp}` : ""}
    </p>
  );
}
