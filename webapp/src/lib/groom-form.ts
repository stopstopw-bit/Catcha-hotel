/**
 * โครงคำถามฟอร์ม "ประวัติน้องก่อนอาบน้ำ" — ค่าเริ่มต้น + ตัวรวมกับที่ร้านแก้เองในหลังบ้าน
 * ใช้ร่วมกันทั้งหน้าฟอร์มของลูกค้า และหน้าแก้ไขฟอร์มในหลังบ้าน
 */

export type GroomFieldType = "single" | "multi" | "text" | "textarea";

export type GroomFormOption = { key: string; label: string };

/** ค่าที่ร้านแก้เองได้ต่อคำถาม — ไม่ตั้ง = ใช้ค่าเริ่มต้น */
export type GroomFieldConfig = {
  enabled?: boolean;
  required?: boolean;
  label?: string;
  /** ข้อความช่วยใต้ช่องพิมพ์ (เฉพาะ text/textarea) */
  placeholder?: string;
  options?: GroomFormOption[];
};

export type GroomFormConfig = Record<string, GroomFieldConfig>;

export type GroomField = {
  key: string;
  type: GroomFieldType;
  label: string;
  placeholder?: string;
  required: boolean;
  enabled: boolean;
  options: GroomFormOption[];
  /** คำถามนี้มีปุ่ม "ไม่ทราบ" ให้ติ๊ก (เฉพาะน้ำหนัก) */
  hasUnknownToggle?: boolean;
  /** โน้ตสั้นให้ร้านเห็นในหน้าแก้ฟอร์ม (เช่น ถามเฉพาะบางตัว) — ลูกค้าไม่เห็น */
  adminNote?: string;
};

/** ค่าเริ่มต้นของระบบ — key ห้ามเปลี่ยน (ข้อมูลเก่าอ้างอิงอยู่) */
export const GROOM_FORM_DEFAULTS: GroomField[] = [
  {
    key: "bathedBefore",
    type: "single",
    label: "เคยอาบน้ำที่อื่นมาก่อนไหมคะ หรือว่าครั้งแรก",
    required: true,
    enabled: true,
    options: [
      { key: "yes", label: "✅ เคยอาบที่อื่นแล้ว" },
      { key: "no", label: "🆕 ครั้งแรก" },
    ],
  },
  {
    key: "temperament",
    type: "multi",
    label: "นิสัยตอนถูกจับ/อาบน้ำ (เลือกได้หลายข้อ)",
    required: true,
    enabled: true,
    options: [
      { key: "normal", label: "🙂 ปกติ" },
      { key: "playful", label: "😸 ขี้เล่น" },
      { key: "clingy", label: "🥰 ขี้อ้อน" },
      { key: "stressed", label: "😿 เครียดง่าย" },
      { key: "gentle", label: "😌 ใจดี ให้จับง่าย" },
      { key: "fearful", label: "🙀 ขี้กลัว/ตกใจง่าย" },
      { key: "struggle", label: "🌀 ดิ้น" },
      { key: "aggressive", label: "😾 ดุ/กัด/ข่วน" },
      { key: "strangerShy", label: "🙈 ไม่ชอบคนแปลกหน้า" },
      { key: "other", label: "➕ อื่นๆ" },
    ],
  },
  {
    key: "health",
    type: "multi",
    label: "สุขภาพ (เลือกได้หลายข้อ)",
    required: true,
    enabled: true,
    options: [
      { key: "healthy", label: "💪 แข็งแรงดี" },
      { key: "skin", label: "🩹 โรคผิวหนัง" },
      { key: "seizure", label: "⚡ ลมชัก/ชัก" },
      { key: "senior", label: "👵 สูงอายุ" },
      { key: "other", label: "➕ อื่นๆ" },
    ],
  },
  {
    // แยกออกมาเป็นข้อของตัวเอง — โรคหัวใจมีผลกับการอาบน้ำ/เป่าขนมากที่สุด ต้องไม่พลาด
    key: "heartDisease",
    type: "single",
    label: "น้องเป็นโรคหัวใจไหมคะ",
    required: true,
    enabled: true,
    options: [
      { key: "no", label: "✅ ไม่เป็น" },
      { key: "yes", label: "❤️ เป็นโรคหัวใจ" },
      { key: "unknown", label: "❓ ไม่เคยตรวจ" },
    ],
  },
  {
    key: "vaccinated",
    type: "single",
    label: "ได้รับวัคซีนครบหรือยังคะ",
    required: true,
    enabled: true,
    options: [
      { key: "yes", label: "✅ ครบแล้ว" },
      { key: "no", label: "❌ ยังไม่ครบ" },
    ],
  },
  {
    key: "weight",
    type: "text",
    label: "น้ำหนักตัวน้อง (กก.) — บอกคร่าวๆ ได้",
    placeholder: "เช่น 4.5",
    required: false,
    // ปิดไว้เป็นค่าเริ่มต้น (ถามแล้วตอนสมัครสมาชิก) — ร้านเปิดกลับได้ในหลังบ้าน
    enabled: false,
    options: [],
    hasUnknownToggle: true,
  },
  {
    key: "dryMethod",
    type: "multi",
    label: "เคยใช้วิธีเป่าขนแบบไหนคะ (เลือกได้หลายข้อ)",
    required: true,
    enabled: true,
    options: [
      { key: "dryer", label: "💨 ไดร์เป่าขน" },
      { key: "cabinet", label: "📦 ตู้เป่าขน" },
    ],
  },
  {
    key: "shaveButt",
    type: "single",
    label: "ให้ไถขนก้นไหมคะ",
    required: true,
    enabled: true,
    options: [
      { key: "yes", label: "✅ ไถให้" },
      { key: "no", label: "❌ ไม่ไถ" },
    ],
  },
  {
    key: "shavePaws",
    type: "single",
    label: "ให้ไถขนอุ้งเท้าไหมคะ",
    required: true,
    enabled: true,
    options: [
      { key: "yes", label: "✅ ไถให้" },
      { key: "no", label: "❌ ไม่ไถ" },
    ],
  },
  {
    key: "allergy",
    type: "text",
    label: "แพ้อะไรไหมคะ (แชมพู/ยา) — ถ้าไม่มีเว้นว่างได้",
    placeholder: "เช่น แพ้แชมพูบางชนิด",
    required: false,
    enabled: true,
    options: [],
  },
  {
    key: "note",
    type: "textarea",
    label: "อยากให้เราดูแล/ระวังเป็นพิเศษเรื่องอะไรไหมคะ",
    placeholder: "เช่น ไม่ชอบเป่าขนแรง, กลัวเสียงดัง",
    required: false,
    enabled: true,
    options: [],
  },
];

/**
 * ข้อที่ซ่อนตามคำตอบข้ออื่น — ลูกค้าตอบว่าอาบครั้งแรก ไม่ต้องถามว่าเคยเป่าขนแบบไหน (เจ้าของขอ 2026-12-13)
 * ใช้ทั้งฟอร์มก่อนอาบน้ำปกติ และส่วนอาบน้ำของฟอร์มรวม เข้าพัก + อาบก่อนกลับ
 */
export function groomFieldHidden(key: string, answers: Record<string, unknown>): boolean {
  return key === "dryMethod" && answers.bathedBefore === "no";
}

/** รวมค่าเริ่มต้นกับที่ร้านแก้เอง — คืนรายการคำถามที่ใช้แสดงจริง */
export function resolveGroomForm(config?: GroomFormConfig): GroomField[] {
  return GROOM_FORM_DEFAULTS.map((def) => {
    const c = config?.[def.key];
    if (!c) return def;
    return {
      ...def,
      enabled: c.enabled ?? def.enabled,
      required: c.required ?? def.required,
      label: c.label?.trim() || def.label,
      placeholder: c.placeholder ?? def.placeholder,
      options:
        c.options && c.options.length > 0
          ? c.options.filter((o) => o.key && o.label)
          : def.options,
    };
  }).filter((f) => f.enabled);
}

/**
 * ตัวเลือก "อื่นๆ" — เลือกแล้วต้องมีช่องให้ลูกค้าพิมพ์เอง (เจ้าของขอ 2026-11-15)
 * นับทั้ง key "other" ของระบบ และตัวเลือกที่ร้านเพิ่มเองที่ชื่อ "ขึ้นต้น" ด้วยคำว่า "อื่น"/other (เช่น "➕ อื่นๆ (ระบุ)")
 * ห้ามนับคำว่า "อื่น" กลางประโยค — "✅ เคยอาบที่อื่นแล้ว" / "เข้ากับตัวอื่นได้" ไม่ใช่ช่องอื่นๆ
 * (เคยนับ → ลูกค้าเลือกแล้วโดนบังคับพิมพ์ช่องอื่นๆ บันทึกฟอร์มไม่ได้ 2026-12-12)
 */
export function isOtherOption(o: { key: string; label: string }): boolean {
  if (o.key === "other") return true;
  const text = String(o.label || "").replace(/^[^\p{L}\p{N}]+/u, "");
  return /^อื่น/.test(text) || /^others?\b/i.test(text);
}

/** key ที่เก็บข้อความที่ลูกค้าพิมพ์ในช่อง "อื่นๆ" ของคำถามนั้น เช่น temperamentOther */
export function otherTextKey(fieldKey: string): string {
  return `${fieldKey}Other`;
}

/** คำถามนี้ลูกค้าเลือกตัวเลือก "อื่นๆ" อยู่ไหม */
export function pickedOther(
  field: { type: string; options: { key: string; label: string }[] },
  value: unknown
): boolean {
  if (field.type !== "single" && field.type !== "multi") return false;
  const picked = Array.isArray(value) ? (value as string[]) : value ? [String(value)] : [];
  return field.options.some((o) => isOtherOption(o) && picked.includes(o.key));
}
