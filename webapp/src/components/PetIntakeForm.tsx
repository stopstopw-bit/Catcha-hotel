"use client";

import { savedPopup } from "@/components/Toast";
import { IntakeFlowBar } from "@/components/IntakeFlowBar";
import { flowProgress } from "@/lib/intake-flow";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useLiff } from "@/components/LiffProvider";
import { useConfig } from "@/components/ConfigProvider";
import { groomFieldHidden, isOtherOption, otherTextKey, pickedOther, resolveGroomForm, type GroomField } from "@/lib/groom-form";
import { combinedBathFields, combinedBathHidden, resolveStayForm, stayFieldHidden } from "@/lib/stay-form";
import { LoadingScreen } from "@/components/LoadingScreen";
import { BTN_PRIMARY, PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { customerFetch } from "@/lib/customer-fetch";
import { ReviewSheet, type ReviewSection } from "@/components/ReviewSheet";
import { FormPosters } from "@/components/FormPosters";
import { resolveFormPostersFor } from "@/lib/form-posters";
import { useLocale } from "@/components/LocaleProvider";
import { useL } from "@/components/LocaleProvider";
import { GROOM_FIELDS_EN, STAY_FIELDS_EN, localizeFormFields } from "@/lib/form-fields-en";
import { isFeatureOn } from "@/lib/features";
import { pickSameCare, sameCareBathKeys, sameCareKeys, type SameCareSibling } from "@/lib/same-care";

type Answers = Record<string, string | string[]>;

type CatForm = {
  id: string;
  catName: string;
  answers: Answers;
  /** ติ๊ก "ไม่ทราบน้ำหนัก" */
  weightUnknown: boolean;
  /** คำถามที่ข้ามให้ตัวนี้ (เช่น โรคประจำตัวที่ตอบไว้แล้วตอนสมัครสมาชิก) */
  skip: string[];
  /** เข้าพัก + อาบก่อนกลับ — ถามเรื่องอาบน้ำต่อท้ายในฟอร์มเดียว (key ขึ้นต้น "g:") */
  bath: boolean;
  /** ตอบประวัติการแพ้ไว้แล้วตอนสมัคร — ส่วนอาบน้ำไม่ถาม "แพ้อะไรไหม" ซ้ำ */
  knownAllergy: boolean;
  /** ตอบตอนสมัครว่ายังไม่ทำหมัน — ฟอร์มก่อนเข้าพักถาม "ติดสัดไหม" (ตัวอื่นไม่ถาม) */
  notNeutered: boolean;
  /** น้องตัวอื่นในบ้านที่เคยกรอกไว้ (จากเซิร์ฟเวอร์) — เลือก "การดูแลเหมือนน้อง…" ได้ */
  siblings: SameCareSibling[];
  /** กด "เหมือนน้อง X" อยู่ — ชื่อน้องต้นแบบ + คำตอบก่อนคัดลอก (กดยกเลิกแล้วคืนค่าเดิม) */
  sameAs?: { name: string; before: Answers };
};

/** คำถามอาบน้ำในฟอร์มรวม — ใส่ "g:" กัน key ชนกับฝั่งเข้าพัก */
const BATH_PREFIX = "g:";

function emptyAnswers(fields: GroomField[]): Answers {
  const a: Answers = {};
  for (const f of fields) {
    a[f.key] = f.type === "multi" ? [] : "";
    if (f.options.some(isOtherOption)) a[otherTextKey(f.key)] = "";
  }
  return a;
}

/** แปลงค่าที่เคยบันทึกไว้ให้ตรงชนิดของคำถาม (รองรับข้อมูลเก่าที่เป็น string เดี่ยว) */
function loadAnswers(fields: GroomField[], info: Record<string, unknown> | null): Answers {
  const a = emptyAnswers(fields);
  if (!info) return a;
  for (const f of fields) {
    const other = info[otherTextKey(f.key)];
    if (typeof other === "string") a[otherTextKey(f.key)] = other;
    const v = info[f.key];
    if (v == null) continue;
    if (f.type === "multi") {
      a[f.key] = Array.isArray(v) ? (v as string[]) : v ? [String(v)] : [];
    } else {
      a[f.key] = Array.isArray(v) ? String(v[0] ?? "") : String(v);
    }
  }
  return a;
}

/** พนักงานกรอกแทนลูกค้าจากหลังบ้าน — ไม่ต้องรอ LINE · ใช้ API หลังร้าน · ไม่มีรูปหน้าแรก/ขั้นต่อไป */
export type StaffFill = { customerId: string; backHref: string };

/**
 * ฟอร์มข้อมูลน้อง (ก่อนเข้าพัก / ก่อนอาบน้ำ) — หน้าลูกค้าใน LINE และหน้าพนักงานกรอกแทน (staff) ใช้ตัวเดียวกัน
 * คำถามจึงตรงกันเสมอ
 */
export function PetIntakeForm({ staff }: { staff?: StaffFill } = {}) {
  const params = useSearchParams();
  // ลิงก์จากนัด (id = bookingId) หรือจากหน้าข้อมูลลูกค้า (cats = ตัวน้อง ยังไม่ต้องมีนัด)
  const catMode = !!params.get("cats");
  const ids = (params.get("cats") || params.get("id") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const { profile } = useLiff();
  const { config, loading: configLoading } = useConfig();
  const { locale: customerLocale } = useLocale();
  const { L: customerL } = useL();
  // หลังร้านเป็นภาษาไทยเสมอ
  const locale: typeof customerLocale = staff ? "th" : customerLocale;
  const L = (th: string, en: string) => (staff ? th : customerL(th, en));

  // คำถามทั้งหมด — ก่อนอาบน้ำ: ตามที่ร้านตั้งไว้ในหลังบ้าน · ก่อนเข้าพัก: ชุดการกิน/การดูแล (stay-form)
  const groomFields = useMemo(
    () => localizeFormFields(resolveGroomForm(config.groomForm), GROOM_FIELDS_EN, locale),
    [config.groomForm, locale]
  );
  const stayFields = useMemo(
    () => localizeFormFields(resolveStayForm(config.stayForm), STAY_FIELDS_EN, locale),
    [config.stayForm, locale]
  );

  const [forms, setForms] = useState<CatForm[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [attempted, setAttempted] = useState(false);
  // ป๊อปอัปสรุปให้ลูกค้าเช็คก่อนส่งจริง
  const [reviewing, setReviewing] = useState(false);
  // ฟอร์มก่อนอาบน้ำ: หน้าแรกเป็นโปสเตอร์ L("ข้อมูลก่อนพาน้องแมวมาอาบน้ำ", "Before bringing your cat for grooming") → กดปุ่มแล้วค่อยเริ่มตอบคำถาม
  const [introDone, setIntroDone] = useState(false);
  // โหลดไม่ขึ้นเพราะอะไร — ยืนยัน LINE ไม่ผ่าน กับ หาน้อง/นัดไม่เจอ ต้องบอกลูกค้าคนละแบบ
  const [loadError, setLoadError] = useState("");
  // นัดเข้าพัก / ลิงก์ kind=stay → ฟอร์มก่อนเข้าพัก (คนละชุดคำถามกับก่อนอาบน้ำ)
  const kindParam = params.get("kind") || "";
  const [isStay, setIsStay] = useState(kindParam === "stay");
  const fields = isStay ? stayFields : groomFields;
  // รูปหน้าแรกของฟอร์ม (ร้านตั้งเองในหลังบ้าน) — ไม่มีรูป = เข้าคำถามเลย
  const posters = staff ? [] : resolveFormPostersFor(config.formPosters, isStay ? "stay" : "groom", locale);
  // ส่วนอาบน้ำของฟอร์มรวม — ตัดข้อที่ซ้ำ/รวมข้อให้สั้นที่สุด (ดู combinedBathFields)
  const bathFieldsFor = useMemo(() => {
    const make = (knownAllergy: boolean) =>
      combinedBathFields(groomFields, { knownAllergy }).map((fd) => ({
        ...fd,
        key: BATH_PREFIX + fd.key,
      }));
    const all = make(false);
    const noAllergy = make(true);
    return (knownAllergy: boolean) => (knownAllergy ? noAllergy : all);
  }, [groomFields]);
  const bathAnswersOf = (f: CatForm) =>
    Object.fromEntries(
      Object.entries(f.answers)
        .filter(([k]) => k.startsWith(BATH_PREFIX))
        .map(([k, v]) => [k.slice(BATH_PREFIX.length), v])
    );
  // ติ๊ก "การดูแลเหมือนน้องอีกตัว" (ฟอร์มก่อนเข้าพัก) — ร้านปิดได้ และเลือกข้อที่คัดลอกได้เองในหลังบ้าน
  const sameCareOn = isStay && isFeatureOn(config, "sameCare");
  const sameKeys = useMemo(() => sameCareKeys(config.sameCare), [config.sameCare]);
  const sameBathKeys = useMemo(() => sameCareBathKeys(config.sameCare), [config.sameCare]);
  const bathPlainFields = useMemo(() => combinedBathFields(groomFields), [groomFields]);
  /** คำตอบที่คัดลอกได้จากน้องอีกตัวในหน้านี้ (ตามที่กรอกอยู่ตอนนี้) */
  const copyableOf = (f: CatForm): Answers => ({
    ...pickSameCare(stayFields, sameKeys, f.answers),
    ...Object.fromEntries(
      Object.entries(pickSameCare(bathPlainFields, sameBathKeys, bathAnswersOf(f))).map(([k, v]) => [BATH_PREFIX + k, v])
    ),
  });
  /** น้องที่เลือกเป็นต้นแบบได้ — ตัวอื่นในหน้านี้ + ตัวที่เคยกรอกไว้แล้ว (ไม่ซ้ำชื่อกับในหน้า) */
  const sameCandidates = (idx: number): { name: string; answers: Answers }[] => {
    const inPage = forms.filter((_, j) => j !== idx).map((o) => ({ name: o.catName, answers: copyableOf(o) }));
    const names = new Set(forms.map((o) => o.catName.trim().toLowerCase()));
    const saved = (forms[idx]?.siblings || [])
      .filter((sb) => !names.has(sb.name.trim().toLowerCase()))
      .map((sb) => ({
        name: sb.name,
        answers: {
          ...sb.answers,
          ...Object.fromEntries(Object.entries(sb.bath).map(([k, v]) => [BATH_PREFIX + k, v])),
        } as Answers,
      }));
    return [...inPage, ...saved];
  };
  const applySameCare = (idx: number, name: string, src: Answers | null) =>
    setForms((prev) =>
      prev.map((f, i) => {
        if (i !== idx) return f;
        // ยกเลิก → คืนคำตอบก่อนคัดลอก
        if (!src) return f.sameAs ? { ...f, answers: f.sameAs.before, sameAs: undefined } : f;
        const before = f.sameAs?.before ?? f.answers;
        const answers: Answers = { ...before };
        for (const [k, v] of Object.entries(src)) {
          // ส่วนอาบน้ำคัดลอกเฉพาะตัวที่อาบก่อนกลับด้วย · ข้อที่ข้ามให้ตัวนี้ไม่ต้องใส่
          if (k.startsWith(BATH_PREFIX) && !f.bath) continue;
          if (f.skip.includes(k)) continue;
          answers[k] = Array.isArray(v) ? [...v] : v;
        }
        return { ...f, answers, sameAs: { name, before } };
      })
    );

  const fieldsFor = (f: CatForm) => {
    // ฟอร์มก่อนเข้าพัก: "ติดสัดไหม" ถามเฉพาะตัวที่ยังไม่ทำหมัน
    const stayOwn = isStay ? fields.filter((fd) => !stayFieldHidden(fd.key, { neutered: f.notNeutered ? false : undefined })) : fields;
    // ฟอร์มก่อนอาบน้ำ: ตอบว่าอาบครั้งแรก → ไม่ถามวิธีเป่าขน
    if (!f.bath) return isStay ? stayOwn : fields.filter((fd) => !groomFieldHidden(fd.key, f.answers));
    const ba = bathAnswersOf(f);
    return [
      ...stayOwn,
      ...bathFieldsFor(f.knownAllergy).filter((fd) => !combinedBathHidden(fd.key.slice(BATH_PREFIX.length), ba)),
    ];
  };

  useEffect(() => {
    if (ids.length === 0) {
      setLoading(false);
      return;
    }
    // รอเชื่อม LINE เสร็จก่อน (ได้คุกกี้เซสชันลูกค้า) — ยิงก่อนจะโดน 401 แล้วขึ้น L("ไม่พบข้อมูลการนัด", "Booking not found")
    if (!staff && !profile?.lineUserId) return;
    Promise.all(
      ids.map((id) =>
        (staff
          ? fetch(
              `/api/admin/intake-fill?customer=${encodeURIComponent(staff.customerId)}&cat=${encodeURIComponent(id)}&kind=${kindParam === "stay" ? "stay" : "groom"}`
            )
          : customerFetch(
              `/api/bookings/groom-info?${catMode ? "cat" : "id"}=${encodeURIComponent(id)}${kindParam ? `&kind=${kindParam}` : ""}`
            )
        )
          .then((r) => r.json())
          .catch(() => null)
      )
    )
      .then((results) => {
        const loaded: CatForm[] = [];
        // เซิร์ฟเวอร์บอกว่าเป็นฟอร์มไหน (นัดเข้าพัก = ก่อนเข้าพัก) — ใช้ชุดคำถามนั้นทั้งหน้า
        // ไม่มีตัวไหนโหลดขึ้น → คงฟอร์มตามลิงก์ไว้ (ไม่งั้นการ์ดก่อนเข้าพักจะโชว์หัว "ก่อนอาบน้ำ")
        const anyFound = results.some((d) => d?.found);
        const stay = anyFound ? results.some((d) => d?.kind === "stay") : kindParam === "stay";
        setIsStay(stay);
        if (!anyFound) {
          const authErr = results.find((d) => d?.code === "no_session");
          setLoadError(authErr?.error || "");
        }
        const fs = stay ? stayFields : groomFields;
        results.forEach((d, i) => {
          if (!d?.found) return;
          const info = d.info || null;
          const bath = stay && !!d.withBath;
          loaded.push({
            id: ids[i],
            catName: d.booking?.catName || "น้อง",
            answers: { ...loadAnswers(fs, info), ...(bath ? emptyAnswers(bathFieldsFor(false)) : {}) },
            weightUnknown: info?.weight === "unknown",
            skip: stay && d.knownMedical ? ["medical"] : [],
            bath,
            knownAllergy: !!d.knownAllergy,
            notNeutered: d.notNeutered === true,
            siblings: Array.isArray(d.siblings) ? d.siblings : [],
          });
        });
        setForms(loaded);
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.toString(), groomFields, stayFields, bathFieldsFor, profile?.lineUserId]);

  const setAnswer = (idx: number, key: string, value: string | string[]) =>
    setForms((prev) =>
      prev.map((f, i) =>
        i === idx ? { ...f, answers: { ...f.answers, [key]: value } } : f
      )
    );

  /**
   * บ้านเดียวกันหลายตัว ส่วนใหญ่กิน/ดูแลเหมือนกัน — แตะเดียวคัดลอกคำตอบจากตัวแรก แล้วแก้เฉพาะข้อที่ต่าง
   * ไม่คัดลอกน้ำหนัก (คนละตัวน้ำหนักไม่เท่ากัน)
   */
  const copyFromFirst = (idx: number) =>
    setForms((prev) =>
      prev.map((f, i) => {
        if (i !== idx || !prev[0]) return f;
        const answers = { ...f.answers };
        for (const fd of fieldsFor(f)) {
          if (fd.hasUnknownToggle || !(fd.key in prev[0].answers)) continue;
          const v = prev[0].answers[fd.key];
          answers[fd.key] = Array.isArray(v) ? [...v] : v;
          const ok = otherTextKey(fd.key);
          if (ok in prev[0].answers) answers[ok] = prev[0].answers[ok];
        }
        return { ...f, answers };
      })
    );

  const toggleOption = (idx: number, key: string, optKey: string) =>
    setForms((prev) =>
      prev.map((f, i) => {
        if (i !== idx) return f;
        const cur = (f.answers[key] as string[]) || [];
        const next = cur.includes(optKey) ? cur.filter((x) => x !== optKey) : [...cur, optKey];
        return { ...f, answers: { ...f.answers, [key]: next } };
      })
    );

  /** คำถามที่บังคับตอบแล้วยังว่างอยู่ */
  // พนักงานกรอกแทน — ลูกค้าอาจตอบไม่ครบทุกข้อ ไม่บังคับ (กรอกเท่าที่รู้ แล้วค่อยเติมทีหลังได้)
  const missingKeys = (f: CatForm): string[] =>
    staff
      ? []
      : fieldsFor(f)
      .filter((fd) => {
        if (!fd.required || f.skip.includes(fd.key)) return false;
        if (fd.hasUnknownToggle && f.weightUnknown) return false;
        const v = f.answers[fd.key];
        if (pickedOther(fd, v) && !String(f.answers[otherTextKey(fd.key)] || "").trim()) return true;
        return Array.isArray(v) ? v.length === 0 : !String(v || "").trim();
      })
      .map((fd) => fd.key);

  const nextStep = staff ? undefined : flowProgress(params)?.next;

  /** กดส่ง → เช็คข้อบังคับ แล้วเปิดป๊อปอัปสรุปให้ดูก่อน (ยังไม่บันทึก) */
  const submit = () => {
    if (forms.length === 0) return;
    setAttempted(true);
    const firstIdx = forms.findIndex((f) => missingKeys(f).length > 0);
    if (firstIdx >= 0) {
      // บอกให้ชัดว่าข้อไหนของน้องตัวไหนยังขาด แล้วเลื่อนไปที่ข้อนั้นเลย (มีหลายตัว ลูกค้ามักไม่เห็นข้อที่ขาด)
      const f = forms[firstIdx];
      const key = missingKeys(f)[0];
      const fd = fieldsFor(f).find((x) => x.key === key);
      const what = fd ? `${forms.length > 1 ? `${f.catName}: ` : ""}${fd.label}` : "";
      setSaveError(
        L(
          `กรุณาตอบให้ครบทุกข้อที่มีเครื่องหมาย * ก่อนส่งข้อมูลนะคะ 🙏${what ? ` (ยังขาด: ${what})` : ""}`,
          `Please answer every question marked * before sending 🙏${what ? ` (missing: ${what})` : ""}`
        )
      );
      requestAnimationFrame(() =>
        document.getElementById(`q-${firstIdx}-${key}`)?.scrollIntoView({ behavior: "smooth", block: "center" })
      );
      return;
    }
    setSaveError("");
    setReviewing(true);
  };

  /** สรุปคำตอบเป็นข้อความอ่านง่าย — ตัวเลือกโชว์ชื่อ ไม่ใช่ key */
  const reviewSections = (): ReviewSection[] =>
    forms.flatMap((f) => {
      const visible = fieldsFor(f).filter((fd) => !f.skip.includes(fd.key));
      const row = (fd: GroomField) => {
        const v = f.answers[fd.key];
        const label = fd.label;
        const other = String(f.answers[otherTextKey(fd.key)] || "").trim();
        const optLabel = (k: string) => {
          const o = fd.options.find((x) => x.key === k);
          if (!o) return k;
          return isOtherOption(o) && other ? `${o.label}: ${other}` : o.label;
        };
        if (fd.type === "single") return { label, value: v ? optLabel(String(v)) : "" };
        if (fd.type === "multi") return { label, value: ((v as string[]) || []).map(optLabel) };
        if (fd.hasUnknownToggle && f.weightUnknown) return { label, value: L("ไม่ทราบ", "Unknown") };
        return { label, value: String(v || "") };
      };
      const own = visible.filter((fd) => !fd.key.startsWith(BATH_PREFIX)).map(row);
      const bath = visible.filter((fd) => fd.key.startsWith(BATH_PREFIX)).map(row);
      return [
        { title: f.catName, icon: "paw", rows: own },
        ...(bath.length ? [{ title: `${f.catName} · ${L("ก่อนอาบน้ำ", "before bath")}`, icon: "bath", rows: bath }] : []),
      ];
    });

  const save = async () => {
    if (forms.length === 0) return;
    setSaving(true);
    setSaveError("");
    try {
      const results = await Promise.all(
        forms.map((f) => {
          const own: Answers = {};
          const bath: Answers = {};
          for (const [k, v] of Object.entries(f.answers)) {
            if (k.startsWith(BATH_PREFIX)) bath[k.slice(BATH_PREFIX.length)] = v;
            else own[k] = v;
          }
          return (staff ? fetch : customerFetch)(staff ? "/api/admin/intake-fill" : "/api/bookings/groom-info", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...(staff ? { customerId: staff.customerId } : {}),
              ...(catMode ? { catId: f.id } : { bookingId: f.id }),
              kind: isStay ? "stay" : "groom",
              lineUserId: profile?.lineUserId,
              info: {
                ...own,
                weight: f.weightUnknown ? "unknown" : own.weight || "",
              },
              ...(f.bath
                ? { groomInfo: { ...bath, weight: f.weightUnknown ? "unknown" : bath.weight || "" } }
                : {}),
            }),
          })
            .then(async (r) => r.ok && (await r.json().catch(() => ({})))?.ok !== false)
            .catch(() => false);
        })
      );
      if (!results.every(Boolean)) {
        // บอกชื่อน้องที่ยังไม่บันทึก — ลูกค้า/ร้านจะได้รู้ว่าตัวไหน (ตัวที่ผ่านแล้วบันทึกไว้แล้ว กดซ้ำไม่เสียหาย)
        const failed = forms.filter((_, i) => !results[i]).map((f) => f.catName).join(", ");
        setSaveError(
          L(
            `บันทึกไม่สำเร็จบางตัว${failed ? ` (${failed})` : ""} — ลองใหม่อีกครั้ง หรือแจ้งพนักงานที่ร้านได้เลยค่ะ`,
            `Some could not be saved${failed ? ` (${failed})` : ""}. Try again, or let our staff know.`
          )
        );
        return;
      }
      if (staff) {
        setReviewing(false);
        setDone(true);
        savedPopup("บันทึกแทนลูกค้าแล้ว");
        return;
      }
      // มาจากการ์ดรวมขอข้อมูล → ไปขั้นต่อไปเลย (สมุดวัคซีน / บัตร / กฎ) ไม่ปิดหน้า
      if (nextStep) {
        savedPopup(L("บันทึกข้อมูลน้องสำเร็จ", "Saved"), [L("ไปขั้นต่อไปกันเลยค่ะ", "On to the next step")], { afterNav: true });
        window.location.href = nextStep.href;
        return;
      }
      try {
        const liff = (await import("@line/liff")).default;
        if (liff.isInClient()) {
          liff.closeWindow();
          return;
        }
      } catch {
        /* เปิดนอก LINE — โชว์หน้าจอเสร็จแทน */
      }
      setReviewing(false);
      setDone(true);
      savedPopup(L("บันทึกข้อมูลน้องสำเร็จ", "Saved"));
    } catch {
      setSaveError(L("บันทึกไม่สำเร็จ — ลองใหม่อีกครั้ง หรือแจ้งพนักงานที่ร้านได้เลยค่ะ", "Could not save. Try again, or let our staff know."));
    } finally {
      setSaving(false);
    }
  };

  const Chip = ({
    active,
    label,
    onClick,
  }: {
    active: boolean;
    label: string;
    onClick: () => void;
  }) => (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-[44px] rounded-full px-4 text-xs font-bold transition ${
        active ? "bg-latte-deep text-card shadow-catcha-sm" : "bg-paper text-brown-soft"
      }`}
    >
      {label}
    </button>
  );

  if (done && staff) {
    return (
      <div className="px-4 pb-6 pt-10">
        <div className="rounded-catcha border border-catcha-line bg-card p-6 text-center shadow-catcha">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-sage/25 text-ok">
            <Icon name="check" size={28} strokeWidth={2.4} />
          </span>
          <h1 className="mt-4 text-lg font-extrabold text-catcha-chocolate">บันทึกข้อมูลแทนลูกค้าแล้ว</h1>
          <p className="mt-2 text-sm leading-relaxed text-brown-soft">
            {forms.map((f) => f.catName).join(", ")} — ดูคำตอบได้ที่หน้าข้อมูลลูกค้า และในใบดูแลน้องเหมือนลูกค้ากรอกเอง
          </p>
          <a href={staff.backHref} className={`${BTN_PRIMARY} mt-5`}>
            <Icon name="back" size={16} />
            กลับหน้าข้อมูลลูกค้า
          </a>
        </div>
      </div>
    );
  }

  if (done) {
    return (
      <div className="px-4 pb-6 pt-10">
        <div className="rounded-catcha border border-catcha-line bg-card p-6 text-center shadow-catcha">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-sage/25 text-ok">
          <Icon name="check" size={28} strokeWidth={2.4} />
        </span>
        <h1 className="mt-4 text-lg font-extrabold text-catcha-chocolate">
          {L("ขอบคุณที่แจ้งประวัติน้องนะคะ!", "Thank you for telling us about your cat!")}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-brown-soft">
          {L(
            `เราจะดูแล${forms.map((f) => f.catName).join(", ") || "น้อง"}อย่างระมัดระวังที่สุด 🐱`,
            `We will take the very best care of ${forms.map((f) => f.catName).join(", ") || "your cat"} 🐱`
          )}
          <br />
          {L("กลับไปที่แชท LINE ได้เลยค่ะ", "You can go back to the LINE chat now")}
        </p>
        </div>
      </div>
    );
  }

  const inputClass =
    "min-h-[44px] w-full rounded-catcha-sm border border-catcha-line bg-paper px-3 py-2.5 text-sm";

  return (
    <div className="px-4 pb-6 pt-5">
      <PageHeader
        eyebrow={isStay ? "Before your stay" : "Before grooming"}
        title={isStay ? (forms.some((f) => f.bath) ? L("ข้อมูลน้องก่อนเข้าพัก + อาบน้ำ", "Before your stay + bath") : L("ข้อมูลน้องก่อนเข้าพัก", "Before your stay")) : L("ประวัติน้องก่อนอาบน้ำ", "Before grooming")}
        back={staff ? staff.backHref : "/app"}
        backLabel={staff ? "กลับหน้าข้อมูลลูกค้า" : L("กลับหน้าแรก", "Back to home")}
        showLang={false}
      />
      {!staff && <IntakeFlowBar mode="progress" />}
      {staff && (
        <p className="mb-3 flex items-start gap-1.5 rounded-catcha-sm bg-honey/20 px-3 py-2 text-xs font-bold text-catcha-chocolate">
          <Icon name="edit" size={14} className="mt-0.5 shrink-0" />
          พนักงานกรอกแทนลูกค้า — ถามลูกค้าทางแชท/โทรศัพท์แล้วกดเลือกตามคำตอบ คำตอบเดิมใส่ไว้ให้แล้ว แก้เฉพาะข้อที่เปลี่ยน · ข้อที่มี * ไม่บังคับสำหรับพนักงาน กรอกเท่าที่รู้ได้
        </p>
      )}

      {loading ? (
        <LoadingScreen />
      ) : forms.length === 0 ? (
        <div className="rounded-catcha border border-catcha-line bg-card shadow-catcha-sm">
          <EmptyState
            icon="calendar"
            title={loadError || (staff ? "ไม่พบน้องตัวนี้ในบัญชีลูกค้า" : catMode ? L("ไม่พบข้อมูลน้องในบัญชี LINE นี้", "No cats found for this LINE account") : L("ไม่พบข้อมูลการนัด", "Booking not found"))}
          />
        </div>
      ) : configLoading ? (
        <LoadingScreen />
      ) : !introDone && posters.length > 0 ? (
        <>
          <FormPosters
            images={posters}
            alt={isStay ? L("เงื่อนไขสำคัญในการเข้าพัก", "Important stay conditions") : L("ข้อมูลก่อนพาน้องแมวมาอาบน้ำ", "Before bringing your cat for grooming")}
          />
          <button
            type="button"
            onClick={() => {
              setIntroDone(true);
              window.scrollTo({ top: 0 });
            }}
            className={`${BTN_PRIMARY} mt-4 w-full`}
          >
            {L("อ่านแล้ว เริ่มกรอกข้อมูลน้อง", "I've read this, start the form")}
            <Icon name="chevron" size={16} />
          </button>
        </>
      ) : (
        <>
          {forms.length > 1 && (
            <p className="flex items-center gap-1.5 rounded-catcha-sm bg-honey/20 px-3 py-2 text-xs font-bold text-catcha-chocolate">
              <Icon name="paw" size={14} />
              {L(`มีน้อง ${forms.length} ตัว — รบกวนกรอกให้ครบทุกตัวนะคะ`, `${forms.length} cats, please fill in each one`)}
            </p>
          )}

          {forms.map((f, idx) => {
            const missing = missingKeys(f);
            return (
              <div
                key={f.id}
                className="mt-4 rounded-catcha border border-catcha-line bg-card p-4 shadow-catcha-sm"
              >
                <p className="flex items-center gap-2 text-sm font-extrabold text-catcha-chocolate">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-honey/25">
                    <Icon name="paw" size={16} />
                  </span>
                  {f.catName}
                </p>
                {sameCareOn && sameCandidates(idx).length > 0 && (
                  <div className="mt-2 rounded-catcha-sm border border-dashed border-latte/60 bg-honey/10 px-3 py-2.5">
                    <p className="flex items-center gap-1.5 text-xs font-bold text-latte-deep">
                      <Icon name="copy" size={15} />
                      {L(
                        `การดูแลเหมือนน้องตัวไหนในบ้าน? แตะชื่อแล้วคัดลอกให้ ไม่ต้องกรอกซ้ำ`,
                        `Same care as another cat at home? Tap a name to copy the answers`
                      )}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {sameCandidates(idx).map((c) => {
                        const empty = Object.keys(c.answers).length === 0;
                        const active = f.sameAs?.name === c.name;
                        return (
                          <button
                            key={c.name}
                            type="button"
                            disabled={empty && !active}
                            aria-pressed={active}
                            onClick={() => applySameCare(idx, c.name, active ? null : c.answers)}
                            className={`min-h-[44px] rounded-full px-4 text-xs font-bold transition disabled:opacity-50 ${
                              active ? "bg-latte-deep text-card shadow-catcha-sm" : "bg-paper text-brown-soft"
                            }`}
                          >
                            {active ? "✓ " : ""}
                            {L(`เหมือน${c.name}`, `Same as ${c.name}`)}
                            {empty && !active ? L(" (ยังไม่ได้กรอก)", " (not filled yet)") : ""}
                          </button>
                        );
                      })}
                    </div>
                    {f.sameAs && (
                      <p className="mt-2 text-[11px] leading-relaxed text-brown-soft">
                        {L(
                          `คัดลอกการดูแลจาก${f.sameAs.name}แล้ว แก้ข้อที่ต่างได้เลย · ข้อที่ยังว่างด้านล่างตอบเฉพาะของ${f.catName}นะคะ (แตะชื่อซ้ำ = ยกเลิก)`,
                          `Copied from ${f.sameAs.name}. Edit anything that differs. Please answer the empty ones for ${f.catName} (tap the name again to undo)`
                        )}
                      </p>
                    )}
                  </div>
                )}
                {!sameCareOn && idx > 0 && (
                  <button
                    type="button"
                    onClick={() => copyFromFirst(idx)}
                    className="mt-2 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-catcha-sm border border-dashed border-latte/60 bg-honey/10 px-3 text-xs font-bold text-latte-deep"
                  >
                    <Icon name="copy" size={15} />
                    {L(`ตอบเหมือน${forms[0].catName} (แก้เฉพาะข้อที่ต่างได้)`, `Same answers as ${forms[0].catName} (edit what differs)`)}
                  </button>
                )}
                {!staff && forms.length === 1 && (
                  <p className="mt-1 text-xs text-brown-soft">
                    {L("เพื่อความปลอดภัยของน้อง 🧡 รบกวนแจ้งข้อมูลสั้นๆ ให้เราเตรียมดูแลน้องได้ถูกวิธีนะคะ", "For your cat's safety 🧡 a few quick details help us care for them the right way.")}
                  </p>
                )}

                {fieldsFor(f).filter((fd) => !f.skip.includes(fd.key)).map((fd) => {
                  const isMissing = attempted && missing.includes(fd.key);
                  const value = f.answers[fd.key];
                  return (
                    <div key={fd.key} id={`q-${idx}-${fd.key}`}>
                      {fd.key === bathFieldsFor(f.knownAllergy)[0]?.key && (
                        <div className="mt-5 border-t border-catcha-line pt-4">
                          <p className="flex items-center gap-1.5 text-sm font-extrabold text-catcha-chocolate">
                            <Icon name="bath" size={16} />
                            {L("ก่อนอาบน้ำ (อาบก่อนกลับบ้าน)", "Before the bath (bath before going home)")}
                          </p>
                          <p className="mt-0.5 text-[11px] text-brown-faint">
                            {L("น้องอาบน้ำก่อนกลับด้วย ขอถามเพิ่มอีกนิด ข้อที่ตอบไปแล้วด้านบนไม่ถามซ้ำค่ะ", "Your cat is also getting a bath before going home. Just a few more questions, we won't repeat the ones above.")}
                          </p>
                        </div>
                      )}
                      <p
                        className={`mt-3 mb-1.5 text-xs font-bold ${
                          isMissing ? "text-wait" : "text-brown-soft"
                        }`}
                      >
                        {fd.label}
                        {fd.required && " *"}
                        {isMissing &&
                          (pickedOther(fd, value)
                            ? L(" — กรุณาพิมพ์รายละเอียดในช่อง อื่นๆ", " — please type details in Other")
                            : fd.type === "multi"
                            ? L(" — กรุณาเลือกอย่างน้อย 1 ข้อ", " — please choose at least one")
                            : fd.type === "single"
                              ? L(" — กรุณาเลือก", " — please choose")
                              : L(" — กรุณากรอก", " — please fill in"))}
                      </p>

                      {fd.type === "single" && (
                        <div className="flex flex-wrap gap-2">
                          {fd.options.map((o) => (
                            <Chip
                              key={o.key}
                              active={value === o.key}
                              label={o.label}
                              onClick={() => setAnswer(idx, fd.key, o.key)}
                            />
                          ))}
                        </div>
                      )}

                      {fd.type === "multi" && (
                        <div className="flex flex-wrap gap-2">
                          {fd.options.map((o) => (
                            <Chip
                              key={o.key}
                              active={((value as string[]) || []).includes(o.key)}
                              label={o.label}
                              onClick={() => toggleOption(idx, fd.key, o.key)}
                            />
                          ))}
                        </div>
                      )}

                      {pickedOther(fd, value) && (
                        <input
                          value={String(f.answers[otherTextKey(fd.key)] || "")}
                          onChange={(e) => setAnswer(idx, otherTextKey(fd.key), e.target.value)}
                          placeholder={L("พิมพ์เพิ่มเติม (อื่นๆ)", "Type details (other)")}
                          maxLength={300}
                          autoFocus
                          className={`${inputClass} mt-2`}
                        />
                      )}

                      {fd.type === "text" && (
                        <>
                          <input
                            value={f.weightUnknown && fd.hasUnknownToggle ? "" : String(value || "")}
                            onChange={(e) => setAnswer(idx, fd.key, e.target.value)}
                            disabled={fd.hasUnknownToggle && f.weightUnknown}
                            placeholder={fd.placeholder}
                            inputMode={fd.hasUnknownToggle ? "decimal" : undefined}
                            className={`${inputClass} disabled:bg-paper/50 disabled:text-brown-faint`}
                          />
                          {fd.hasUnknownToggle && (
                            <label className="mt-1 flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-bold text-brown-soft">
                              <input
                                type="checkbox"
                                checked={f.weightUnknown}
                                onChange={(e) =>
                                  setForms((prev) =>
                                    prev.map((x, i) =>
                                      i === idx
                                        ? { ...x, weightUnknown: e.target.checked }
                                        : x
                                    )
                                  )
                                }
                                className="h-5 w-5 accent-[#4A7348]"
                              />
                              {L("ไม่ทราบน้ำหนัก", "Weight unknown")}
                            </label>
                          )}
                        </>
                      )}

                      {fd.type === "textarea" && (
                        <textarea
                          value={String(value || "")}
                          onChange={(e) => setAnswer(idx, fd.key, e.target.value)}
                          placeholder={fd.placeholder}
                          rows={2}
                          className={inputClass}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}

          {saveError && (
            <p className="mt-4 flex gap-2 rounded-catcha-sm bg-wait/10 px-3 py-2 text-xs font-bold text-wait">
              <Icon name="alert" size={15} className="mt-px" />
              {saveError}
            </p>
          )}
          <button
            type="button"
            onClick={submit}
            disabled={saving}
            className={`mt-5 ${BTN_PRIMARY}`}
          >
            {!saving && <Icon name="send" size={18} />}
            {saving
              ? L("กำลังบันทึก…", "Saving…")
              : nextStep
                ? L(`บันทึก แล้วไปขั้นต่อไป: ${nextStep.label}`, `Save and continue: ${nextStep.labelEn}`)
                : staff
                  ? `บันทึกแทนลูกค้า${forms.length > 1 ? ` (${forms.length} ตัว)` : ""}`
                  : forms.length > 1
                  ? L(`ส่งข้อมูลให้ร้าน (${forms.length} ตัว)`, `Send to the shop (${forms.length} cats)`)
                  : L("ส่งข้อมูลให้ร้าน", "Send to the shop")}
          </button>
          <ReviewSheet
            open={reviewing}
            sections={reviewing ? reviewSections() : []}
            saving={saving}
            error={saveError}
            confirmLabel={
              nextStep
                ? L("ยืนยัน แล้วไปขั้นต่อไป", "Confirm and continue")
                : staff
                  ? "ยืนยัน บันทึกแทนลูกค้า"
                  : forms.length > 1
                  ? L(`ยืนยัน ส่งข้อมูล (${forms.length} ตัว)`, `Confirm and send (${forms.length} cats)`)
                  : L("ยืนยัน ส่งข้อมูล", "Confirm and send")
            }
            onEdit={() => {
              setReviewing(false);
              setSaveError("");
            }}
            onConfirm={save}
          />
        </>
      )}
    </div>
  );
}
