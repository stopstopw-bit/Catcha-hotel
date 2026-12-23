/**
 * ตารางราคาอาบน้ำ/กรูมมิ่ง — ค่าเริ่มต้นจากเมนู CatCha Hotel Grooming Menu (ธ.ค. 2026)
 * เลือก โปรแกรม → พันธุ์ → ไซส์ แล้วได้ราคาเลย
 */
export type GroomSize = "kitten" | "m" | "l";

export const GROOM_SIZES: { id: GroomSize; label: string }[] = [
  { id: "kitten", label: "ลูกแมว (≤2 กก.)" },
  { id: "m", label: "M (2–6 กก.)" },
  { id: "l", label: "L (6 กก.+)" },
];

export type GroomBreedPrice = {
  breed: string;
  prices: Record<GroomSize, number>;
};

export type GroomProgram = {
  id: string;
  name: string;
  breeds: GroomBreedPrice[];
  /**
   * เกณฑ์น้ำหนักของโปรแกรมนี้ (ไม่ใส่ = ใช้เกณฑ์ปกติ ลูกแมว ≤2 · M ≤6 · L มากกว่านั้น)
   * ทุกโปรแกรมใช้เกณฑ์เดียวกัน (เจ้าของยืนยัน 2026-12-16) — ร้านแก้เองได้ใน ตั้งค่า › โปรแกรมอาบน้ำ
   */
  sizeKg?: { kitten: number; m: number; l?: number };
};

/** เกณฑ์น้ำหนักปกติ (ลูกแมว ≤2 · M ≤6 กก.) */
export const DEFAULT_SIZE_KG = { kitten: 2, m: 6 } as const;

export const GROOM_PROGRAMS: GroomProgram[] = [
  {
    id: "bath-dry",
    name: "อาบน้ำ – เป่าขน",
    breeds: [
      { breed: "แมวไทย", prices: { kitten: 450, m: 550, l: 650 } },
      { breed: "แมวพันธุ์ขนสั้น", prices: { kitten: 550, m: 700, l: 850 } },
      { breed: "แมวพันธุ์ขนยาว", prices: { kitten: 650, m: 800, l: 1000 } },
      {
        breed: "แรคดอล/เมนคูน/ขนหนาฟู",
        prices: { kitten: 750, m: 1000, l: 1200 },
      },
    ],
  },
  {
    id: "bath-degrease",
    name: "อาบน้ำ + ขจัดคราบมัน",
    breeds: [
      { breed: "แมวไทย", prices: { kitten: 550, m: 650, l: 750 } },
      { breed: "แมวพันธุ์ขนสั้น", prices: { kitten: 700, m: 850, l: 1000 } },
      { breed: "แมวพันธุ์ขนยาว", prices: { kitten: 800, m: 950, l: 1150 } },
      {
        breed: "แรคดอล/เมนคูน/ขนหนาฟู",
        prices: { kitten: 900, m: 1150, l: 1350 },
      },
    ],
  },
  {
    id: "premium",
    name: "Catcha Premium",
    breeds: [
      { breed: "แมวพันธุ์ขนสั้น", prices: { kitten: 850, m: 1050, l: 1250 } },
      { breed: "แมวพันธุ์ขนยาว", prices: { kitten: 950, m: 1150, l: 1400 } },
      {
        breed: "แรคดอล/เมนคูน/ขนหนาฟู",
        prices: { kitten: 1050, m: 1350, l: 1600 },
      },
    ],
  },
  {
    id: "malaseb",
    name: "ดูแลผิวหนังและยับยั้งเชื้อรา (Malaseb)",
    breeds: [
      { breed: "แมวพันธุ์ขนสั้น", prices: { kitten: 750, m: 950, l: 1150 } },
      { breed: "แมวพันธุ์ขนยาว", prices: { kitten: 850, m: 1050, l: 1300 } },
      {
        breed: "แรคดอล/เมนคูน/ขนหนาฟู",
        prices: { kitten: 950, m: 1250, l: 1500 },
      },
    ],
  },
];

/** เกณฑ์น้ำหนักของโปรแกรม (ใส่ค่าปกติให้ถ้าร้านไม่ได้ตั้ง) */
export function programSizeKg(prog?: Pick<GroomProgram, "sizeKg">): { kitten: number; m: number; l?: number } {
  const k = prog?.sizeKg;
  if (k && k.kitten > 0 && k.m > k.kitten) return k;
  return { ...DEFAULT_SIZE_KG };
}

function fmtKg(n: number) {
  return String(n).replace(/\.0+$/, "");
}

/** ป้ายไซส์ของโปรแกรมนี้ เช่น "ลูกแมว (≤3 กก.)", "M (3–5 กก.)", "L (5–8 กก.)" */
export function programSizes(prog?: Pick<GroomProgram, "sizeKg">): { id: GroomSize; label: string }[] {
  if (!prog?.sizeKg) return GROOM_SIZES;
  const k = programSizeKg(prog);
  return [
    { id: "kitten", label: `ลูกแมว (≤${fmtKg(k.kitten)} กก.)` },
    { id: "m", label: `M (${fmtKg(k.kitten)}–${fmtKg(k.m)} กก.)` },
    { id: "l", label: k.l && k.l > k.m ? `L (${fmtKg(k.m)}–${fmtKg(k.l)} กก.)` : `L (${fmtKg(k.m)} กก.+)` },
  ];
}

/** ไซส์จากน้ำหนักตามเกณฑ์ของโปรแกรม */
export function sizeFromWeightFor(prog: Pick<GroomProgram, "sizeKg"> | undefined, kg?: number): GroomSize | undefined {
  if (!kg || kg <= 0) return undefined;
  const k = programSizeKg(prog);
  if (kg <= k.kitten) return "kitten";
  if (kg <= k.m) return "m";
  return "l";
}

/**
 * รวม "ค่าเริ่มต้นของระบบ" กับ "ตารางที่ร้านตั้งเองในหลังบ้าน" — ร้านตั้งไว้ (ไม่ว่าง) ใช้ของร้าน
 * ทั้งชุดแทนที่ค่าเริ่มต้นไปเลย (เหมือน rooms) ไม่ตั้งเลย = ใช้ค่าเริ่มต้น GROOM_PROGRAMS
 */
export function resolveGroomPrograms(config?: GroomProgram[]): GroomProgram[] {
  return config && config.length > 0 ? config : GROOM_PROGRAMS;
}

export function groomProgram(id: string, programs: GroomProgram[] = GROOM_PROGRAMS) {
  return programs.find((p) => p.id === id);
}

/** ชื่อโปรแกรมจาก id — "" ถ้าไม่เจอ (ใช้โชว์ในนัด/การ์ด/บิล) */
export function groomProgramName(id?: string, programs: GroomProgram[] = GROOM_PROGRAMS) {
  if (!id) return "";
  return programs.find((p) => p.id === id)?.name || "";
}

export function groomSizeLabel(size: GroomSize, prog?: Pick<GroomProgram, "sizeKg">) {
  return programSizes(prog).find((s) => s.id === size)?.label || "";
}

/** ราคาอาบน้ำจาก โปรแกรม+พันธุ์+ไซส์ (0 ถ้าไม่เจอ) */
export function groomPrice(
  programId: string,
  breed: string,
  size: GroomSize,
  programs: GroomProgram[] = GROOM_PROGRAMS
): number {
  const prog = groomProgram(programId, programs);
  const b = prog?.breeds.find((x) => x.breed === breed);
  return b ? b.prices[size] : 0;
}

/**
 * จับคู่ "พันธุ์จริงของน้อง" (จากโปรไฟล์ลูกค้า เช่น "เปอร์เซีย", "แร็กดอลล์ (Ragdoll)")
 * เข้ากับ "หมวดราคา" ของเมนูอาบน้ำ (แมวไทย / ขนสั้น / ขนยาว / แร็กดอล-เมนคูน-ขนหนาฟู)
 * เพื่อเลือกราคาให้อัตโนมัติตอนออกบิล — ไม่ต้องให้พนักงานเดาเองว่าน้องจัดอยู่หมวดไหน
 *
 * กติกา: แร็กดอล/เมนคูน (ขนหนาฟูเป็นพิเศษ) ตัดสินจากพันธุ์ตรงๆ ก่อนเลย,
 * แมวไทย/แมวบ้านตัดจากพันธุ์เหมือนกัน, พันธุ์อื่นๆ ทั้งหมดถอยไปดูที่ลักษณะขนสั้น/ยาว
 * แทน — คืนค่าว่างถ้าข้อมูลไม่พอตัดสิน (ยังไม่ได้กรอกพันธุ์และไม่ได้กรอกลักษณะขน)
 * เพื่อไม่ให้เดาราคาผิดแบบเงียบๆ (ให้พนักงานเลือกเองแทน)
 */
export function groomBreedCategoryFor(
  breed?: string,
  furLength?: "short" | "long"
): string {
  const b = (breed || "").trim();
  if (/แร็กดอลล์|ragdoll|เมนคูน|maine\s*coon/i.test(b)) {
    return "แรคดอล/เมนคูน/ขนหนาฟู";
  }
  if (/แมวไทย|domestic\s*shorthair/i.test(b)) {
    return "แมวไทย";
  }
  if (furLength === "long") return "แมวพันธุ์ขนยาว";
  if (furLength === "short") return "แมวพันธุ์ขนสั้น";
  return "";
}

/** รุ่นเมนูปัจจุบัน — config ที่บันทึกพร้อมรุ่นนี้แล้วจะไม่ถูกอัปเกรดซ้ำ */
export const GROOM_MENU_VERSION = "2026-12d";

/**
 * ราคาเมนูรุ่นก่อน (ต.ค.–ธ.ค. 2026) — ใช้แค่เทียบตอนอัปเกรดค่าที่ร้านบันทึกไว้
 * ช่องไหนยังเป็นราคาเดิมเป๊ะ (ร้านไม่ได้แก้เอง) → เปลี่ยนเป็นราคาเมนูใหม่ · ช่องที่ร้านแก้เองแล้วคงไว้
 */
const LEGACY_PRICES_2026_10: Record<string, Record<string, Record<GroomSize, number>>> = {
  "bath-dry": {
    แมวไทย: { kitten: 400, m: 450, l: 550 },
    แมวพันธุ์ขนสั้น: { kitten: 450, m: 500, l: 700 },
    แมวพันธุ์ขนยาว: { kitten: 550, m: 650, l: 850 },
    "แรคดอล/เมนคูน/ขนหนาฟู": { kitten: 650, m: 850, l: 1050 },
  },
  "bath-degrease": {
    แมวไทย: { kitten: 500, m: 600, l: 700 },
    แมวพันธุ์ขนสั้น: { kitten: 600, m: 750, l: 900 },
    แมวพันธุ์ขนยาว: { kitten: 700, m: 850, l: 1050 },
    "แรคดอล/เมนคูน/ขนหนาฟู": { kitten: 800, m: 1050, l: 1250 },
  },
  premium: {
    แมวพันธุ์ขนสั้น: { kitten: 700, m: 900, l: 1100 },
    แมวพันธุ์ขนยาว: { kitten: 800, m: 1000, l: 1250 },
    "แรคดอล/เมนคูน/ขนหนาฟู": { kitten: 900, m: 1200, l: 1450 },
  },
  malaseb: {
    แมวพันธุ์ขนสั้น: { kitten: 700, m: 900, l: 1100 },
    แมวพันธุ์ขนยาว: { kitten: 800, m: 1000, l: 1250 },
    "แรคดอล/เมนคูน/ขนหนาฟู": { kitten: 900, m: 1200, l: 1450 },
  },
};
const LEGACY_NAMES: Record<string, string> = { malaseb: "ยับยั้งเชื้อรา (แชมพู Malaseb)" };
/** ชื่อที่ระบบเคยใส่ให้ (ร้านไม่ได้ตั้งเอง) → เปลี่ยนเป็นชื่อปัจจุบันได้ */
const SYSTEM_NAMES: Record<string, string[]> = {
  malaseb: ["ยับยั้งเชื้อรา (แชมพู Malaseb)", "ดูแลผิวหนัง (แชมพู Malaseb)"],
};
/** ราคาขจัดคราบมันรุ่นแรกของเมนู ธ.ค. 2026 (ใช้ไม่ถึงวัน) — ช่องที่ยังเป็นค่านี้ → ราคาสุดท้าย */
const INTERIM_PRICES_2026_12: Record<string, Record<string, Record<GroomSize, number>>> = {
  "bath-degrease": {
    แมวพันธุ์ขนสั้น: { kitten: 700, m: 850, l: 1000 },
    แมวพันธุ์ขนยาว: { kitten: 800, m: 950, l: 1150 },
    "แรคดอล/เมนคูน/ขนหนาฟู": { kitten: 900, m: 1150, l: 1350 },
  },
};

/** เมนู 16 ธ.ค. 2026 (ก่อนลด 50 บาท 23 ธ.ค.) — ช่องที่ยังเป็นค่านี้ → ราคาปัจจุบัน */
const DEC16_PRICES_2026_12: Record<string, Record<string, Record<GroomSize, number>>> = {
  "bath-dry": {
    แมวไทย: { kitten: 500, m: 600, l: 700 },
    แมวพันธุ์ขนสั้น: { kitten: 600, m: 750, l: 900 },
    แมวพันธุ์ขนยาว: { kitten: 700, m: 850, l: 1050 },
    "แรคดอล/เมนคูน/ขนหนาฟู": { kitten: 800, m: 1050, l: 1250 },
  },
  "bath-degrease": {
    แมวไทย: { kitten: 600, m: 700, l: 800 },
    แมวพันธุ์ขนสั้น: { kitten: 750, m: 900, l: 1050 },
    แมวพันธุ์ขนยาว: { kitten: 850, m: 1000, l: 1200 },
    "แรคดอล/เมนคูน/ขนหนาฟู": { kitten: 950, m: 1200, l: 1400 },
  },
  "premium": {
    แมวพันธุ์ขนสั้น: { kitten: 900, m: 1100, l: 1300 },
    แมวพันธุ์ขนยาว: { kitten: 1000, m: 1200, l: 1450 },
    "แรคดอล/เมนคูน/ขนหนาฟู": { kitten: 1100, m: 1400, l: 1650 },
  },
  "malaseb": {
    แมวพันธุ์ขนสั้น: { kitten: 800, m: 1000, l: 1200 },
    แมวพันธุ์ขนยาว: { kitten: 900, m: 1100, l: 1350 },
    "แรคดอล/เมนคูน/ขนหนาฟู": { kitten: 1000, m: 1300, l: 1550 },
  },
};

/**
 * อัปเกรดตารางราคาที่ร้านบันทึกไว้ (site_config.groomPricePrograms) เป็นเมนูใหม่ ธ.ค. 2026 ตอนอ่าน
 * — ไม่เขียนลงฐานข้อมูลเอง ร้านกดบันทึกในตั้งค่าเมื่อไหร่ค่าใหม่ก็ถูกเก็บไปเอง
 * — แตะเฉพาะช่องที่ยังเป็นราคาเดิมของระบบ, ชื่อโปรแกรมที่ยังเป็นชื่อเดิม และเกณฑ์น้ำหนักที่ยังไม่เคยตั้ง
 */
export function upgradeLegacyGroomPrograms(stored?: GroomProgram[]): GroomProgram[] | undefined {
  if (!stored || !Array.isArray(stored) || stored.length === 0) return stored;
  return stored.map((p) => {
    const legacy = LEGACY_PRICES_2026_10[p.id];
    const fresh = GROOM_PROGRAMS.find((x) => x.id === p.id);
    if (!legacy || !fresh) return p;
    const breeds = (p.breeds || []).map((b) => {
      const old = legacy[b.breed];
      const interim = INTERIM_PRICES_2026_12[p.id]?.[b.breed];
      const dec16 = DEC16_PRICES_2026_12[p.id]?.[b.breed];
      const neu = fresh.breeds.find((x) => x.breed === b.breed)?.prices;
      if (!old || !neu || !b.prices) return b;
      const prices = { ...b.prices };
      (["kitten", "m", "l"] as GroomSize[]).forEach((sz) => {
        if (prices[sz] === old[sz] || (interim && prices[sz] === interim[sz]) || (dec16 && prices[sz] === dec16[sz])) prices[sz] = neu[sz];
      });
      return { ...b, prices };
    });
    // รุ่นแรกของเมนูใหม่เคยใส่เกณฑ์ ≤3/5/8 กก. ให้โปรแกรมพิเศษ — เจ้าของให้ใช้เกณฑ์เดียวกันทุกโปรแกรม
    const k = p.sizeKg;
    const dropSize = !!k && k.kitten === 3 && k.m === 5 && k.l === 8;
    const { sizeKg: _drop, ...rest } = p;
    void _drop;
    return {
      ...(dropSize ? rest : p),
      name: SYSTEM_NAMES[p.id]?.includes(p.name) ? fresh.name : p.name,
      breeds,
    };
  });
}

/** ราคาต่ำสุดของโปรแกรม (ใช้เป็น "เริ่ม X.-" บนหน้าเว็บ) — ไม่เจอ/ไม่มีราคา = fallback */
export function programFromPrice(programs: GroomProgram[], id: string, fallback = 0): number {
  const all = (groomProgram(id, programs)?.breeds || [])
    .flatMap((b) => Object.values(b.prices || {}))
    .filter((n): n is number => typeof n === "number" && n > 0);
  return all.length ? Math.min(...all) : fallback;
}

/**
 * ราคาเดิมที่ยังใช้กับคิวที่จองไว้ก่อนเปลี่ยนราคา (ร้านตั้ง/แก้/ยกเลิกเองได้ใน ตั้งค่า › โปรแกรมอาบน้ำ)
 * until = วันที่ (YYYY-MM-DD เวลาไทย) — คิวที่จองถึงวันนี้ใช้ programs ชุดนี้ · จองหลังจากนั้นใช้ราคาปัจจุบัน
 */
export type GroomPriceChange = { until: string; programs: GroomProgram[] };

/** ตารางราคาเมนูรุ่นก่อน (ใช้เป็นราคาเดิมตอนอัปเกรด ถ้าร้านไม่เคยบันทึกตารางเอง) */
export function legacyGroomPrograms(): GroomProgram[] {
  return GROOM_PROGRAMS.map((p) => ({
    id: p.id,
    name: LEGACY_NAMES[p.id] || p.name,
    breeds: p.breeds.map((b) => ({
      breed: b.breed,
      prices: { ...(LEGACY_PRICES_2026_10[p.id]?.[b.breed] || b.prices) },
    })),
  }));
}

/** วันที่ตามเวลาไทยจาก ISO timestamp ("" ถ้าอ่านไม่ได้) */
export function bangkokDateOf(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso.slice(0, 10);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** ตารางราคาที่ใช้คิดเงินคิวที่จองวันที่ bookedDate — ถึงวันตัดใช้ราคาเดิม หลังจากนั้นใช้ราคาปัจจุบัน */
export function groomProgramsForDate(
  current: GroomProgram[],
  change: GroomPriceChange | undefined,
  bookedDate: string
): GroomProgram[] {
  if (!change?.until || !change.programs?.length || !bookedDate) return current;
  if (bookedDate > change.until) return current;
  // โปรแกรมที่ไม่มีในราคาเดิม (เพิ่มใหม่ทีหลัง) ใช้ราคาปัจจุบัน
  return current.map((p) => change.programs.find((o) => o.id === p.id) ? { ...p, breeds: change.programs.find((o) => o.id === p.id)!.breeds } : p);
}
