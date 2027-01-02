import type { SiteConfig } from "./config-types";

/**
 * เปิด/ปิดฟีเจอร์รายร้าน — เก็บใน site_config.features ({ key: false } = ปิด)
 * ไม่มี key = เปิด → ร้านเดิมทุกร้านใช้งานได้เหมือนเดิมโดยไม่ต้องตั้งอะไร
 *
 * ปิดแล้ว: ซ่อนเมนูหลังร้าน (adminHrefs) + หน้าในแอปลูกค้า (appPaths) + API ฝั่งลูกค้า (ดู features-server.ts)
 * ฟีเจอร์ที่มี requires = ใช้ได้เมื่อฟีเจอร์แม่เปิดด้วย (เช่น ปิดรับฝาก → ฟอร์มก่อนเข้าพักก็ปิดตาม)
 */
export type FeatureKey =
  | "hotel"
  | "bookedCard"
  | "stayInfo"
  | "sameCare"
  | "idCard"
  | "prestay"
  | "fleaUpdate"
  | "intakeDaySummary"
  | "checkinTime"
  | "grooming"
  | "groomInfo"
  | "vaccine"
  | "consent"
  | "transport"
  | "points"
  | "pointsRedeem"
  | "memberCredit"
  | "promos"
  | "coupons"
  | "referral"
  | "games"
  | "packages"
  | "pos"
  | "finance"
  | "customerSpend"
  | "customerAddress"
  | "tax"
  | "insights"
  | "birthdays"
  | "followUp"
  | "lineCards"
  | "articles"
  | "exportSheets"
  | "bathBillCheck"
  | "bookingTimeline"
  | "billBundle"
  | "catHealthTags"
  | "belongings";

export type FeatureDef = {
  key: FeatureKey;
  label: string;
  hint: string;
  group: string;
  requires?: FeatureKey;
  /** เมนูหลังร้านที่ซ่อนเมื่อปิด */
  adminHrefs?: string[];
  /** หน้าในแอปลูกค้าที่เข้าไม่ได้เมื่อปิด */
  appPaths?: string[];
  /**
   * หน้าที่ใช้ร่วมกันหลายเรื่อง แยกด้วยพารามิเตอร์ในลิงก์ (เช่น /app/pet-docs?need=idcard)
   * ตรงกับลิงก์ = ใช้ฟีเจอร์นี้ตัดสินแทน appPaths ของหน้านั้น
   */
  appQueries?: { path: string; param: string; value: string }[];
};

export const FEATURE_GROUPS = [
  "บริการของร้าน",
  "ข้อมูลก่อนรับน้อง",
  "ลูกค้าในแอป",
  "ขายและการเงิน",
  "การตลาด",
  "หลังร้าน",
] as const;

/**
 * ลำดับในรายการ = ลำดับที่โชว์ในหน้าตั้งค่า — ฟีเจอร์ย่อย (requires) วางถัดจากฟีเจอร์แม่ หรือในกลุ่มของเรื่องนั้น
 */
export const FEATURES: FeatureDef[] = [
  // ── บริการของร้าน ──
  {
    key: "hotel",
    label: "รับฝาก / ห้องพัก",
    hint: "หน้าห้องพักและกฎการฝากในแอปลูกค้า",
    group: "บริการของร้าน",
    appPaths: ["/app/rooms", "/app/boarding-rules"],
  },
  {
    key: "checkinTime",
    label: "ให้ลูกค้าเลือกเวลาส่ง-รับน้อง",
    hint: "การ์ดเลือกเวลาเช็คอิน/เช็คเอาท์ ทั้งกดส่งเองและส่งอัตโนมัติ",
    group: "บริการของร้าน",
    requires: "hotel",
    appPaths: ["/app/booking-time"],
  },
  {
    key: "grooming",
    label: "อาบน้ำตัดขน",
    hint: "หน้าอาบน้ำในแอปลูกค้า",
    group: "บริการของร้าน",
    appPaths: ["/app/grooming"],
  },
  {
    key: "transport",
    label: "รับส่งน้อง",
    hint: "ลูกค้าเลือกให้ร้านไปรับ-ส่งน้องได้",
    group: "บริการของร้าน",
    appPaths: ["/app/booking-transport"],
  },
  // ── ข้อมูลก่อนรับน้อง (การ์ด LINE ที่ร้านขอจากลูกค้า) ──
  {
    key: "bookedCard",
    label: "การ์ดยืนยันคิว หลังร้านลงนัด",
    hint: "บันทึกจองให้ลูกค้าแล้ว ติ๊กส่งการ์ดยืนยันคิวทาง LINE ได้ทันที (วัน เวลา ห้อง/โปรแกรม สถานที่) · แก้ข้อความได้ที่ การ์ด LINE › ยืนยันคิว · ตั้งว่าจะติ๊กไว้ให้หรือไม่ที่ ตั้งค่า › อัตโนมัติ",
    group: "ข้อมูลก่อนรับน้อง",
  },
  {
    key: "stayInfo",
    label: "ฟอร์มข้อมูลน้องก่อนเข้าพัก",
    hint: "การ์ดขอข้อมูลก่อนเข้าพัก (ใช้เมื่อเปิดรับฝาก)",
    group: "ข้อมูลก่อนรับน้อง",
    requires: "hotel",
    appQueries: [{ path: "/app/groom-info", param: "kind", value: "stay" }],
  },
  {
    key: "sameCare",
    label: "ติ๊ก \"การดูแลเหมือนน้องอีกตัว\" ในฟอร์มก่อนเข้าพัก",
    hint: "บ้านที่มีหลายตัว ลูกค้าแตะชื่อน้องอีกตัวแล้วคำตอบเรื่องการดูแลคัดลอกให้ ไม่ต้องกรอกซ้ำ (แก้รายตัวได้) · เลือกข้อที่คัดลอกได้ที่ การ์ด LINE › ฟอร์มก่อนเข้าพัก",
    group: "ข้อมูลก่อนรับน้อง",
    requires: "stayInfo",
  },
  {
    key: "groomInfo",
    label: "ฟอร์มประวัติน้องก่อนอาบน้ำ",
    hint: "การ์ดขอประวัติก่อนอาบน้ำ (ใช้เมื่อเปิดอาบน้ำ)",
    group: "ข้อมูลก่อนรับน้อง",
    requires: "grooming",
    appPaths: ["/app/groom-info"],
  },
  {
    key: "vaccine",
    label: "ขอสมุดวัคซีน",
    hint: "การ์ดขอสมุดวัคซีน และช่องแนบสมุดวัคซีนในแอปลูกค้า",
    group: "ข้อมูลก่อนรับน้อง",
    appPaths: ["/app/pet-docs"],
  },
  {
    key: "idCard",
    label: "ขอบัตรประชาชนผู้ปกครอง",
    hint: "การ์ดขอบัตรประชาชน และช่องแนบบัตรตอนกดยอมรับกฎ (ใช้เมื่อเปิดรับฝาก)",
    group: "ข้อมูลก่อนรับน้อง",
    requires: "hotel",
    appQueries: [{ path: "/app/pet-docs", param: "need", value: "idcard" }],
  },
  {
    key: "consent",
    label: "กฎ + กดยินยอม (เซ็นชื่อ)",
    hint: "การ์ดกฎของร้านให้ลูกค้ากดยอมรับและเซ็นชื่อ",
    group: "ข้อมูลก่อนรับน้อง",
    appPaths: ["/app/consent"],
  },
  {
    key: "prestay",
    label: "การ์ดแจ้งเตรียมตัวก่อนเข้าพัก",
    hint: "การ์ดบอกของที่ต้องเตรียมมา (ใช้เมื่อเปิดรับฝาก)",
    group: "ข้อมูลก่อนรับน้อง",
    requires: "hotel",
  },
  {
    key: "fleaUpdate",
    label: "การ์ดอัปเดตยากำจัดเห็บหมัด",
    hint: "ร้านส่งให้ลูกค้าอัปเดต หยด/ทาน/ฉีด + วันที่ให้ยา + รูปหลักฐาน · ติ๊กพร้อมเรื่องอื่นได้การ์ดใบเดียว · ลูกค้ากดอัปเดตเองได้ในหน้าแก้ไขข้อมูล (ใช้เมื่อเปิดรับฝาก)",
    group: "ข้อมูลก่อนรับน้อง",
    requires: "hotel",
    appPaths: ["/app/flea"],
  },
  {
    key: "intakeDaySummary",
    label: "สรุปคำตอบลูกค้าเข้า Telegram เช้าวันนัด",
    hint: "ทุกเช้า 08:00 ส่งคำตอบทุกข้อของฟอร์มก่อนอาบน้ำ/ก่อนเข้าพัก แยกข้อความละ 1 นัด (นัดอาบน้ำวันนี้ + เข้าพักวันนี้)",
    group: "ข้อมูลก่อนรับน้อง",
  },
  // ── ลูกค้าในแอป ──
  {
    key: "points",
    label: "แต้มสะสม",
    hint: "เมนูแต้มในแอปลูกค้า",
    group: "ลูกค้าในแอป",
    appPaths: ["/app/points"],
  },
  {
    key: "pointsRedeem",
    label: "แลกแต้มเป็นรางวัล",
    hint: "ปิดแล้วลูกค้ายังเห็นแต้ม แต่กดแลกเองในแอปไม่ได้",
    group: "ลูกค้าในแอป",
    requires: "points",
  },
  {
    key: "memberCredit",
    label: "เครดิต Member (เติมเงินล่วงหน้า)",
    hint: "ปิดแล้วเติมเครดิตใหม่ไม่ได้ ยอดเดิมที่ลูกค้ามีอยู่ยังหักจ่ายได้",
    group: "ลูกค้าในแอป",
  },
  // ── ขายและการเงิน ──
  {
    key: "pos",
    label: "ขายสินค้าหน้าร้าน",
    hint: "แท็บขายหน้าร้านในหน้าคิดเงิน และรายการสินค้า",
    group: "ขายและการเงิน",
    adminHrefs: ["/admin/pos", "/admin/products"],
  },
  {
    key: "packages",
    label: "ขายคอร์ส / เครดิตในแอป",
    hint: "ลูกค้าซื้อคอร์สหรือเติมเครดิตเองในแอป",
    group: "ขายและการเงิน",
    adminHrefs: ["/admin/packages"],
  },
  {
    key: "finance",
    label: "รายรับ-รายจ่าย",
    hint: "เมนูบันทึกรายรับรายจ่ายของร้าน",
    group: "ขายและการเงิน",
    adminHrefs: ["/admin/finance"],
  },
  {
    key: "customerSpend",
    label: "สรุปยอดจ่าย / ส่วนลด ในหน้าลูกค้า",
    hint: "การ์ดบอกว่าลูกค้าแต่ละคนจ่ายเข้าร้านไปทั้งหมดเท่าไหร่ ได้ส่วนลดไปเท่าไหร่ และใช้บริการอะไรไปบ้าง",
    group: "ขายและการเงิน",
  },
  {
    key: "customerAddress",
    label: "ที่อยู่ / Google Maps ในหน้าลูกค้า",
    hint: "รวมที่อยู่ลูกค้า จุดรับ-ส่งของแต่ละนัด และที่อยู่ออกบิล ไว้ใต้เบอร์โทร พร้อมปุ่มเปิด Google Maps และก๊อป ร้านเพิ่ม/แก้ที่อยู่เองได้",
    group: "หลังร้าน",
  },
  {
    key: "tax",
    label: "เอกสารรายได้ / ภาษี",
    hint: "เมนูเอกสารรายได้และภาษี",
    group: "ขายและการเงิน",
    adminHrefs: ["/admin/tax"],
  },
  // ── การตลาด ──
  {
    key: "promos",
    label: "โปรโมชั่น",
    hint: "เมนูโปรในหลังร้านและในแอปลูกค้า",
    group: "การตลาด",
    adminHrefs: ["/admin/promos"],
    appPaths: ["/app/promos"],
  },
  {
    key: "coupons",
    label: "คูปอง",
    hint: "คูปองส่วนลด กระเป๋าคูปองในแอป และคูปองวันเกิด",
    group: "การตลาด",
    adminHrefs: ["/admin/coupons"],
    appPaths: ["/app/coupons", "/app/claim-coupon"],
  },
  {
    key: "referral",
    label: "ชวนเพื่อนรับคูปอง",
    hint: "ลิงก์/โค้ดชวนเพื่อนในกระเป๋าคูปอง — เพื่อนสมัครด้วยโค้ด ได้คูปองทั้งคู่ทันที",
    group: "การตลาด",
    requires: "coupons",
  },
  {
    key: "games",
    label: "เกมลุ้นรางวัล (วงล้อ / ขูดบัตร)",
    hint: "ลูกค้าสมัครสมาชิกแล้วเล่นเกมใน LINE ได้คูปองหรือแต้ม — ใช้ QR หน้าร้านหรือส่งการ์ดชวนเล่น",
    group: "การตลาด",
    requires: "coupons",
    adminHrefs: ["/admin/games"],
    appPaths: ["/app/game"],
  },
  {
    key: "birthdays",
    label: "อวยพรวันเกิดลูกค้า",
    hint: "เมนูวันเกิดลูกค้า และการคัดรายชื่อวันเกิดอัตโนมัติ",
    group: "การตลาด",
    adminHrefs: ["/admin/birthdays"],
  },
  {
    key: "followUp",
    label: "ทักลูกค้าที่หายไปทาง LINE",
    hint: "ปุ่มการ์ด \"คิดถึงน้อง\" ในหน้าลูกค้า และการส่งอัตโนมัติ",
    group: "การตลาด",
  },
  {
    key: "articles",
    label: "บทความหน้าเว็บ",
    hint: "เมนูเขียนบทความ",
    group: "การตลาด",
    adminHrefs: ["/admin/articles"],
  },
  // ── หลังร้าน ──
  {
    key: "insights",
    label: "สรุปข้อมูล",
    hint: "เมนูสรุปยอดขายและกลุ่มลูกค้า",
    group: "หลังร้าน",
    adminHrefs: ["/admin/insights"],
  },
  {
    key: "lineCards",
    label: "ปรับแต่งการ์ด LINE",
    hint: "เมนูแต่งสีและข้อความการ์ด LINE",
    group: "หลังร้าน",
    adminHrefs: ["/admin/cards"],
  },
  {
    key: "exportSheets",
    label: "ส่งออกไป Google Sheets",
    hint: "ปุ่มส่งออกข้อมูลในหน้าลูกค้า รายรับ-รายจ่าย และภาษี",
    group: "หลังร้าน",
  },
  {
    key: "bathBillCheck",
    label: "เตือนลืมใส่ค่าอาบน้ำในบิลห้องพัก",
    hint: "มีอาบระหว่างพักแต่บิลค่าห้องยังไม่มีค่าอาบ → ป้ายเตือนบนการ์ดนัด + ถามก่อนรับเงิน/ปิดบิล",
    group: "ขายและการเงิน",
    requires: "grooming",
  },
  {
    key: "bookingTimeline",
    label: "ไทม์ไลน์สถานะบนการ์ดนัด",
    hint: "แถบบอกว่านัดอยู่ขั้นไหน: จองแล้ว › ยืนยัน › รับน้อง › พร้อมกลับ › ชำระเงิน (รอชำระ/มัดจำ/จ่ายแล้ว) › ปิดงาน",
    group: "หลังร้าน",
  },
  {
    key: "billBundle",
    label: "ส่งการ์ดเป็นชุดจากหน้าบิล",
    hint: "บิลที่ไม่ได้ผูกนัดก็ติ๊กหลายใบ (แจ้งเก็บเงิน/สรุปการจอง/มัดจำ/ใบเสร็จ/ขอรีวิว) ส่งใน LINE ข้อความเดียว และก๊อปข้อความรวมทุกใบได้ครั้งเดียว",
    group: "หลังร้าน",
  },
  {
    key: "catHealthTags",
    label: "ข้อมูลสุขภาพจากหน้าสมัครบนนัด",
    hint: "โรคประจำตัว ประวัติชัก/ช็อค และการแพ้ที่ลูกค้ากรอกตอนสมัคร ขึ้นเป็นป้ายบนการ์ดนัด และเติมในคำตอบก่อนเข้าพัก/ก่อนอาบน้ำ (ไม่ขึ้นว่า \"ยังไม่ได้ตอบ\")",
    group: "หลังร้าน",
  },
  {
    key: "belongings",
    label: "ของฝากลูกค้า (ถ่ายรูป + เช็กคืนของ)",
    hint: "วันรับน้องถ่ายรูปของที่ลูกค้าฝากมา (หวี ของเล่น ผ้าห่ม …) บนการ์ดนัด · วันกลับกด \"คืนครบแล้ว\" · ยังไม่คืนขึ้นป้ายส้ม และส่งรูปเข้า Telegram · ตั้งปุ่มลัดชื่อของ/การแจ้งเตือนที่ ตั้งค่า › รายการ",
    group: "หลังร้าน",
  },
];

/**
 * การ์ดถามข้อมูล / หัวข้อข้อความอัตโนมัติ → ฟีเจอร์ที่คุม
 * (ชื่อ part เดียวกับ INTAKE_CARDS / AUTO_MESSAGE_TOPICS / ชุดการ์ด)
 */
export const CARD_FEATURE: Record<string, FeatureKey> = {
  booked: "bookedCard",
  stayInfo: "stayInfo",
  groomInfo: "groomInfo",
  vaccine: "vaccine",
  idcard: "idCard",
  consent: "consent",
  prestay: "prestay",
  fleaUpdate: "fleaUpdate",
  checkin: "checkinTime",
  checkout: "checkinTime",
};

const BY_KEY = Object.fromEntries(FEATURES.map((f) => [f.key, f])) as Record<FeatureKey, FeatureDef>;

type WithFeatures = Pick<SiteConfig, "features"> | null | undefined;

/** ฟีเจอร์นี้เปิดอยู่ไหม — ไม่ได้ตั้ง = เปิด · ฟีเจอร์แม่ปิด = ปิดตาม */
export function isFeatureOn(config: WithFeatures, key: FeatureKey): boolean {
  if (config?.features?.[key] === false) return false;
  const parent = BY_KEY[key]?.requires;
  return parent ? isFeatureOn(config, parent) : true;
}

function matches(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** ฟีเจอร์ที่ปิดอยู่ซึ่งคุมหน้านี้ (หลังร้าน) — null = เปิดได้ */
export function disabledFeatureForAdminPath(config: WithFeatures, pathname: string): FeatureKey | null {
  const f = FEATURES.find((x) => x.adminHrefs?.some((h) => matches(pathname, h)));
  return f && !isFeatureOn(config, f.key) ? f.key : null;
}

/**
 * ฟีเจอร์ที่ปิดอยู่ซึ่งคุมหน้านี้ (แอปลูกค้า) — null = เปิดได้
 * search = ส่วน ?a=b ของลิงก์ (ไม่ใส่ = ดูแค่ path)
 */
export function disabledFeatureForAppPath(
  config: WithFeatures,
  pathname: string,
  search = ""
): FeatureKey | null {
  const params = new URLSearchParams(search);
  const byQuery = FEATURES.find((x) =>
    x.appQueries?.some((q) => matches(pathname, q.path) && params.get(q.param) === q.value)
  );
  const f = byQuery || FEATURES.find((x) => x.appPaths?.some((h) => matches(pathname, h)));
  return f && !isFeatureOn(config, f.key) ? f.key : null;
}

/** การ์ด/หัวข้อนี้ส่งได้ไหม — part ที่ไม่ได้ผูกฟีเจอร์ (เช่น แจ้งเตือนนัด ใบเสร็จ) = ได้เสมอ */
export function cardOn(config: WithFeatures, part: string): boolean {
  const key = CARD_FEATURE[part];
  return key ? isFeatureOn(config, key) : true;
}

/** หัวข้อการ์ดที่ร้านปิดอยู่ทั้งหมด */
export function cardsOff(config: WithFeatures): string[] {
  return Object.keys(CARD_FEATURE).filter((p) => !cardOn(config, p));
}

export function featureLabel(key: FeatureKey) {
  return BY_KEY[key]?.label || key;
}
