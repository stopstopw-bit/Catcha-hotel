import { type GroomField, type GroomFormConfig } from "./groom-form";

/**
 * โครงคำถามฟอร์ม "ข้อมูลน้องก่อนเข้าพัก" — คนละชุดกับฟอร์มก่อนอาบน้ำ (เน้นการกิน การดูแล นิสัยตอนอยู่ห้อง)
 * ใช้ชนิดคำถามเดียวกับ groom-form (หน้าฟอร์มลูกค้าตัวเดียวกันแสดงได้ทั้งสองชุด)
 * key ห้ามเปลี่ยน (ข้อมูลเก่าอ้างอิงอยู่) · "medical" ข้ามให้ถ้าลูกค้าตอบไว้แล้วตอนสมัครสมาชิก
 */
export const STAY_FORM_DEFAULTS: GroomField[] = [
  {
    key: "food",
    type: "text",
    label: "ปกติน้องกินอาหารอะไรคะ (ยี่ห้อ / เม็ด / เปียก) — รบกวนเตรียมอาหารมาเองนะคะ",
    placeholder: "เช่น Royal Canin เม็ด + อาหารเปียกมื้อเย็น",
    required: true,
    enabled: true,
    options: [],
  },
  {
    key: "meals",
    type: "text",
    label: "กินวันละกี่มื้อ มื้อละประมาณเท่าไหร่คะ",
    placeholder: "เช่น 2 มื้อ เช้า-เย็น มื้อละ 1/4 ถ้วย",
    required: true,
    enabled: true,
    options: [],
  },
  {
    key: "snacks",
    type: "text",
    label: "ขนมที่ให้ได้ / ห้ามให้ (ถ้ามี)",
    placeholder: "เช่น ให้ขนมได้วันละ 1 ชิ้น",
    required: false,
    enabled: true,
    options: [],
  },
  {
    key: "likes",
    type: "text",
    label: "น้องชอบอะไรคะ (ของเล่น / ให้อุ้ม / ที่นอนแบบไหน)",
    placeholder: "เช่น ชอบเล่นลูกบอล ชอบนอนในที่มืดๆ",
    required: false,
    enabled: true,
    options: [],
  },
  {
    key: "dislikes",
    type: "text",
    label: "น้องไม่ชอบหรือกลัวอะไรคะ",
    placeholder: "เช่น ไม่ชอบให้จับท้อง กลัวเสียงดัง",
    required: false,
    enabled: true,
    options: [],
  },
  {
    key: "withOthers",
    type: "single",
    label: "อยู่กับน้องตัวอื่นได้ไหมคะ",
    required: true,
    // ปิดไว้เป็นค่าเริ่มต้น — ร้านเปิดกลับได้ในหลังบ้าน
    enabled: false,
    options: [
      { key: "ok", label: "😺 เข้ากับตัวอื่นได้" },
      { key: "alone", label: "🙀 ชอบอยู่ตัวเดียว" },
      { key: "unknown", label: "❓ ไม่แน่ใจ" },
    ],
  },
  {
    key: "litter",
    type: "text",
    label: "ทรายที่ใช้ / การขับถ่ายที่ควรรู้",
    placeholder: "เช่น ทรายเต้าหู้ ขับถ่ายปกติ",
    required: false,
    enabled: false,
    options: [],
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
    key: "medical",
    type: "textarea",
    label: "โรคประจำตัว / ยาที่ต้องกิน (ถ้าไม่มีเว้นว่างได้)",
    placeholder: "เช่น กินยาโรคไต เช้า-เย็น หลังอาหาร",
    required: false,
    enabled: true,
    options: [],
  },
  {
    key: "note",
    type: "textarea",
    label: "อยากให้ดูแลอะไรเป็นพิเศษไหมคะ",
    placeholder: "เช่น ขอรูปอัปเดตทุกเย็น ช่วยแปรงขนให้หน่อย",
    required: false,
    enabled: true,
    options: [],
  },
];

/**
 * เข้าพัก + อาบก่อนกลับ = ฟอร์มเดียว: คำถามอาบน้ำที่ซ้ำกับฟอร์มเข้าพักไม่ถามซ้ำ
 * key ฝั่งอาบน้ำ → key ฝั่งเข้าพักที่ใช้คำตอบแทน
 */
export const BATH_SHARED_WITH_STAY: Record<string, string> = {
  note: "note",
  vaccinated: "vaccinated",
};

/**
 * ฟอร์มรวม เข้าพัก + อาบก่อนกลับ — ย่อให้สั้นที่สุด (เจ้าของขอ 2026-12-06)
 * - "สุขภาพ" (อาบน้ำ) ไม่ถาม: ใช้คำตอบ "โรคประจำตัว / ยา" ของฝั่งเข้าพัก (หรือที่ตอบไว้ตอนสมัคร) แทน
 * - "แพ้อะไรไหม" (อาบน้ำ) ไม่ถาม ถ้าตอบประวัติการแพ้ไว้แล้วตอนสมัครสมาชิก
 * - "ไถขนก้น" + "ไถขนอุ้งเท้า" รวมเป็นข้อเดียว "ให้ไถขนตรงไหนไหมคะ"
 * - "เคยเป่าขนแบบไหน" ข้ามให้ ถ้าตอบว่าอาบครั้งแรก
 * ฟอร์มอาบน้ำอย่างเดียว / เข้าพักอย่างเดียว ไม่เปลี่ยน
 */
export const COMBINED_SHAVE_KEY = "shave";
const SHAVE_PARTS = [
  { field: "shaveButt", key: "butt", th: "🍑 ก้น", en: "🍑 Bottom" },
  { field: "shavePaws", key: "paws", th: "🐾 อุ้งเท้า", en: "🐾 Paw pads" },
] as const;
const SHAVE_NONE = "none";

function isNoneText(v: unknown): boolean {
  const s = String(v ?? "").trim().toLowerCase();
  return !s || ["-", "ไม่มี", "ไม่เคย", "no", "none", "ไม่", "ปกติ", "ไม่มีค่ะ", "ไม่มีครับ"].includes(s);
}

/** คำถามส่วนอาบน้ำของฟอร์มรวม (ยังไม่ใส่ prefix) — รับคำถามอาบน้ำที่ร้านตั้งไว้ (แปลภาษาแล้ว) */
export function combinedBathFields(
  groomFields: GroomField[],
  opts: { knownAllergy?: boolean; en?: boolean } = {}
): GroomField[] {
  const shaveOn = SHAVE_PARTS.map((p) => groomFields.find((f) => f.key === p.field)).filter(Boolean) as GroomField[];
  const out: GroomField[] = [];
  for (const fd of groomFields) {
    if (fd.key in BATH_SHARED_WITH_STAY) continue;
    if (fd.key === "health") continue;
    if (fd.key === "allergy" && opts.knownAllergy) continue;
    if (SHAVE_PARTS.some((p) => p.field === fd.key)) {
      // ใส่ข้อรวมไว้ตรงตำแหน่งข้อไถขนข้อแรก
      if (fd.key !== shaveOn[0]?.key) continue;
      out.push({
        key: COMBINED_SHAVE_KEY,
        type: "multi",
        label: opts.en ? "Shave any area? (pick any)" : "ให้ไถขนตรงไหนไหมคะ (เลือกได้หลายข้อ)",
        required: shaveOn.some((f) => f.required),
        enabled: true,
        options: [
          ...SHAVE_PARTS.filter((p) => shaveOn.some((f) => f.key === p.field)).map((p) => ({
            key: p.key,
            label: opts.en ? p.en : p.th,
          })),
          { key: SHAVE_NONE, label: opts.en ? "❌ No shaving" : "❌ ไม่ไถ" },
        ],
      });
      continue;
    }
    out.push(fd);
  }
  return out;
}

/** ข้อที่ซ่อนตามคำตอบข้ออื่น — อาบครั้งแรก ไม่ต้องถามว่าเคยเป่าขนแบบไหน */
export function combinedBathHidden(key: string, bathAnswers: Record<string, unknown>): boolean {
  return key === "dryMethod" && bathAnswers.bathedBefore === "no";
}

/**
 * แปลงคำตอบส่วนอาบน้ำของฟอร์มรวม → ประวัติอาบน้ำเต็มชุด (key ตามฟอร์มอาบน้ำเดิม)
 * เติมข้อที่ไม่ได้ถามจากคำตอบฝั่งเข้าพัก / ข้อมูลตอนสมัคร
 */
export function combinedBathToGroom(
  bath: Record<string, unknown>,
  stayInfo: Record<string, unknown>,
  cat: { medical?: string; allergy?: string } = {}
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...bath };
  for (const [g, st] of Object.entries(BATH_SHARED_WITH_STAY)) out[g] = stayInfo[st];
  // สุขภาพ ← โรคประจำตัว / ยา
  const medical = String(stayInfo.medical ?? "").trim() || String(cat.medical ?? "").trim();
  if (isNoneText(medical)) out.health = ["healthy"];
  else {
    out.health = ["other"];
    out.healthOther = medical;
  }
  // แพ้ ← ประวัติการแพ้ตอนสมัคร (ถ้าไม่ได้ถามในฟอร์ม)
  if (!String(out.allergy ?? "").trim() && cat.allergy?.trim()) out.allergy = cat.allergy.trim();
  // ไถขนข้อเดียว → ไถก้น / ไถอุ้งเท้า
  const shave = Array.isArray(bath[COMBINED_SHAVE_KEY]) ? (bath[COMBINED_SHAVE_KEY] as string[]) : [];
  if (shave.length > 0) {
    for (const p of SHAVE_PARTS) out[p.field] = shave.includes(p.key) ? "yes" : "no";
  }
  delete out[COMBINED_SHAVE_KEY];
  if (combinedBathHidden("dryMethod", bath)) delete out.dryMethod;
  return out;
}

/** ข้อที่ไม่ได้ถามในฟอร์มรวม (เติมเอง) — ไม่ต้องโชว์ซ้ำในสรุป Telegram */
export const COMBINED_BATH_DERIVED = ["health"];

/** รวมค่าเริ่มต้นกับที่ร้านแก้เอง (หลังบ้าน › การ์ด › ฟอร์มก่อนเข้าพัก) — คืนรายการคำถามที่ใช้แสดงจริง */
export function resolveStayForm(config?: GroomFormConfig): GroomField[] {
  return STAY_FORM_DEFAULTS.map((def) => {
    const c = config?.[def.key];
    if (!c) return def;
    return {
      ...def,
      enabled: c.enabled ?? def.enabled,
      required: c.required ?? def.required,
      label: c.label?.trim() || def.label,
      placeholder: c.placeholder ?? def.placeholder,
      options: c.options && c.options.length > 0 ? c.options.filter((o) => o.key && o.label) : def.options,
    };
  }).filter((f) => f.enabled);
}
