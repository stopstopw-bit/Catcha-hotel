import type { FormCardImagesConfig, FormPostersConfig } from "./form-posters";
import type { CareSheetConfig } from "./care-sheet";
import type { BelongingsConfig } from "./belongings-shared";
import type { RoomType } from "./business";
import type { GroomFormConfig } from "./groom-form";
import type { RegisterFormConfig } from "./register-form";
import type { SameCareConfig } from "./same-care";
import type { GroomProgram } from "./grooming-prices";
import type { RoomClosure } from "./room-board";
import type { LinePromo } from "./line-discount";

/** บล็อกเนื้อหาหน้ากฎระเบียบการฝาก — ใส่ได้ทั้งรูปและ/หรือข้อความ เรียงตามลำดับที่ตั้งไว้ */
export type BoardingRuleBlock = {
  id: string;
  /** URL รูป หรือ data: URL ที่อัปโหลดไว้ — ไม่ใส่ก็ได้ถ้าบล็อกนี้มีแต่ข้อความ */
  image?: string;
  text?: string;
  /** ฉบับภาษาอังกฤษ — ลูกค้าที่ใช้ภาษาอังกฤษเห็นแทน (ว่าง = ใช้รูป/ข้อความไทย) */
  imageEn?: string;
  textEn?: string;
};

export type LocalizedLines = { th: string[]; en: string[] };

export type PointsRewardConfig = {
  id: string;
  points: number;
  reward: { th: string; en: string };
  imageUrl?: string;
  /** true = รูปที่ร้านอัปโหลดเองในตั้งค่า (ชนะรูปชุดมาตรฐานใน lib/points-reward.ts) */
  imageCustom?: boolean;
  /** มูลค่าส่วนลด (บาท) — ถ้าตั้งไว้ พอแลกแต้มจะได้เป็นคูปองส่วนลดเก็บในกระเป๋าลูกค้าเลย */
  discount?: number;
};

export type GroomingConfig = {
  menus: Record<string, unknown>;
  specials: { th: { name: string; price: string }[]; en: { name: string; price: string }[] };
  notes: LocalizedLines;
  sizeLabels: { th: Record<string, string>; en: Record<string, string> };
};

export type CrmConfig = {
  /** จำนวนวันที่ไม่มาใช้บริการ = ถือว่าหายไป */
  inactiveDays: number;
  /** ไม่ส่งตามซ้ำภายในกี่วัน */
  followUpCooldownDays: number;
  /** ข้อความตามลูกค้า — ใช้ {name} {days} {cats} */
  followUpMessage: string;
  /** tier ที่ตั้งเองได้ในโปรไฟล์ลูกค้า */
  tierPresets: string[];
  /** เงื่อนไขอัปเกรดระดับลูกค้าอัตโนมัติ (ตั้งเองได้) */
  tierRules: TierRulesConfig;
};

/** เงื่อนไขเลื่อนระดับลูกค้า — ถึงระดับเมื่อ "ครบครั้ง" หรือ "ยอดถึง" (อย่างใดอย่างหนึ่ง) */
export type TierRulesConfig = {
  /** มาใช้บริการกี่ครั้งขึ้นไป = ลูกค้าประจำ */
  regularMinVisits: number;
  /** มาใช้บริการกี่ครั้งขึ้นไป = VIP */
  vipMinVisits: number;
  /** ยอดสะสมรวมกี่บาทขึ้นไป = VIP (0 = ปิด ไม่ใช้เงื่อนไขยอด) */
  vipMinSpend: number;
};

/** ข้อความ (plain text) ที่ส่งหาลูกค้า — แก้ได้ในหน้าตั้งค่า > ข้อความ */
export type MessagesConfig = {
  /** เตือนยอดคงเหลือ 7 วันก่อนเข้าพัก — {shop} {cat} {checkin} {deposit} {remaining} {bank} {accountNumber} {accountName} */
  depositReminder: string;
  /** รายละเอียด 3 วันก่อนเข้าพัก — {shop} {cat} {checkin} {checkout} {room} (เก่า/สำรอง) */
  prestayReminder: string;
  /** การ์ดเข้าพัก — ประโยคทักทายเปิด — {shop} {cat} */
  prestayIntro: string;
  /** การ์ดเข้าพัก — ประโยคเกริ่นก่อนลิสต์ของที่ต้องเตรียม */
  prestayPrepIntro: string;
  /** การ์ดเข้าพัก — รายการของที่ต้องเตรียม (บรรทัดละ 1 ข้อ) */
  prestayPrepItems: string[];
  /** การ์ดเข้าพัก — ประโยคปิดชวนแจ้งการดูแลพิเศษ — {cat} */
  prestayCareNote: string;
  /** การ์ดเข้าพัก — ข้อความเตือนให้เตรียมทราย (เข้าพักสั้นกว่าเกณฑ์แถมฟรี) — {min} */
  prestayLitterNote: string;
  /** เตือนเช็คอิน ก่อนเข้าพัก — {shop} {cat} {checkin} {room} */
  checkinReminder: string;
  /** เตือนเช็คเอาท์ ก่อนออก — {shop} {cat} {checkout} */
  checkoutReminder: string;
  /** ขอรีวิวหลังเช็คเอาท์ — {shop} {cat} */
  reviewRequest: string;
  /** ขอรีวิว ฉบับอังกฤษ (ลูกค้าที่ร้านตั้งภาษาอังกฤษ) — {shop} {cat} · ใช้แทนข้อความไทยด้านบนทั้งก้อน */
  reviewRequestEn?: string;
  /** สอบถามประวัติน้องก่อนอาบน้ำ — {shop} {cat} */
  groomInfoIntro: string;
  /** ข้อความชวนกดยอมรับข้อตกลงก่อนเข้าพัก (แนบลิงก์) — {shop} {cat} {url} */
  consentInvite: string;
  /** หัวเรื่องหน้ายอมรับข้อตกลงก่อนเข้าพัก */
  consentTitle: string;
  /** ข้อตกลงก่อนเข้าพัก — บรรทัดละ 1 ข้อ */
  consentTerms: string[];
  /** หัวเรื่องข้อตกลงก่อนอาบน้ำ (นัดอาบน้ำ) */
  groomConsentTitle: string;
  /** ข้อตกลงก่อนอาบน้ำ — บรรทัดละ 1 ข้อ ("หัวข้อ — เนื้อหา" ได้) */
  groomConsentTerms: string[];
  /** การ์ดเรียกเก็บมัดจำ (ส่งก่อนลูกค้าโอน) — หัวเรื่อง */
  depositRequestTitle: string;
  /** การ์ดเรียกเก็บมัดจำ — ข้อความ ({name} {cat} {amount}) */
  depositRequestBody: string;
  /** การ์ดขอบคุณตอนรับมัดจำ — หัวเรื่อง */
  depositThanksTitle: string;
  /** การ์ดขอบคุณตอนรับมัดจำ — ข้อความ ({name} {cat} {amount}) */
  depositThanksBody: string;
  /** เงื่อนไขมัดจำในการ์ด — บรรทัดละ 1 ข้อ */
  depositTerms: string[];
  /** อวยพรวันเกิดแมวอัตโนมัติ — {shop} {name} {cat} */
  birthdayGreeting: string;
  /** วันเกิดเจ้าของ — คนละข้อความกับวันเกิดน้องแมว */
  birthdayGreetingOwner: string;
};

/** ตั้งค่าระบบส่งอัตโนมัติ — เปิด/ปิด + กี่วันก่อน (แก้ได้ในหน้าตั้งค่า > อัตโนมัติ) */
export type AutomationConfig = {
  /** ส่งการ์ดยืนยันนัดอัตโนมัติ */
  confirmTomorrowEnabled: boolean;
  /** ส่งการ์ดยืนยันนัด ล่วงหน้ากี่วัน (1 = พรุ่งนี้) */
  confirmDaysBefore: number;
  /** เตือนยอดคงเหลือก่อนเข้าพัก */
  depositReminderEnabled: boolean;
  /** กี่วันก่อนเข้าพัก ที่จะเตือนยอดคงเหลือ */
  depositReminderDays: number;
  /** แจ้งรายละเอียดเข้าพัก + เงื่อนไข ก่อนเข้าพัก */
  prestayReminderEnabled: boolean;
  /** กี่วันก่อนเข้าพัก ที่จะแจ้งรายละเอียด+เงื่อนไข */
  prestayReminderDays: number;
  /** เตือนเช็คอิน ก่อนวันเข้าพัก */
  checkinReminderEnabled: boolean;
  /** กี่วันก่อนเข้าพัก ที่จะเตือนเช็คอิน (0 = วันเข้าพักเลย) */
  checkinReminderDays: number;
  /** เวลาที่จะส่ง (ตามรอบ cron ที่มี: "08:00" | "12:00" | "18:00") */
  checkinReminderTime?: string;
  /** เตือนเช็คเอาท์ ก่อนวันออก */
  checkoutReminderEnabled: boolean;
  /** กี่วันก่อนเช็คเอาท์ ที่จะเตือน (0 = วันเช็คเอาท์เลย) */
  checkoutReminderDays: number;
  /** เวลาที่จะส่ง (ตามรอบ cron ที่มี: "08:00" | "12:00" | "18:00") */
  checkoutReminderTime?: string;
  /** ขอรีวิวอัตโนมัติ หลังลูกค้าเช็คเอาท์ (ห้องพัก) */
  reviewRequestEnabled: boolean;
  /** ส่งขอรีวิวหลังเช็คเอาท์ (วัน) */
  reviewRequestDaysAfter: number;
  /** ตอนกดรับชำระเงิน ถามร้านว่าจะส่งใบเสร็จ (การ์ด LINE) ให้ลูกค้าเลยไหม — ไม่มีค่า = ถาม */
  receiptOnPaidEnabled?: boolean;
  /** บันทึกจองให้ลูกค้า → ติ๊ก "ส่งการ์ดยืนยันคิวทาง LINE" ไว้ให้เลย (ร้านเอาติ๊กออกได้ทุกครั้ง) — ไม่มีค่า = ติ๊กไว้ */
  bookedCardOnSave?: boolean;
  /** ลูกค้าส่งสลิปในแชท LINE → ตรวจกับธนาคาร (EasySlip) ลงบิล + ส่งใบเสร็จเอง — ไม่มีค่า = เปิด (ทำงานเมื่อใส่คีย์ EasySlip แล้ว) ดู src/lib/slip-auto.ts */
  slipAutoEnabled?: boolean;
  /** อ่าน QR ในรูปเองก่อน — รูปไม่มี QR สลิป (รูปแมว ฯลฯ) ไม่ส่ง EasySlip ไม่เสียโควต้า · ไม่มีค่า = เปิด */
  slipQrPrecheck?: boolean;
  /** ส่งการ์ดสอบถามประวัติน้องก่อนอาบน้ำ (พ่วงกับยืนยันนัด) */
  groomInfoEnabled: boolean;
  /**
   * ถามข้อมูลก่อนรับน้องอัตโนมัติ (ข้อมูลก่อนเข้าพัก / สมุดวัคซีน / บัตรประชาชน / กฎ + กดยินยอม)
   * ส่งเฉพาะใบที่ลูกค้ายังไม่ได้ส่ง — ไม่มีค่า = เปิด
   */
  intakeAutoEnabled?: boolean;
  /** เข้าพักกี่คืนขึ้นไป ถึงแถมทรายฟรี (ถ้าน้อยกว่านี้ ให้ลูกค้าเตรียมทรายมาเอง) */
  freeLitterMinNights: number;
  /** อวยพรวันเกิดแมวอัตโนมัติ */
  birthdayEnabled: boolean;
  /** แจกคูปองวันเกิดอัตโนมัติ (แมว/เจ้าของ) */
  birthdayCouponEnabled: boolean;
  /** มูลค่าคูปองวันเกิด (บาท) */
  birthdayCouponAmount: number;
};

/**
 * สไตล์การ์ด LINE ต่อใบ — ตั้งค่าจากหน้า "ปรับแต่งการ์ด LINE" (มีพรีวิวสด)
 * ทุกฟิลด์ optional: ไม่ตั้ง = ใช้หน้าตาเดิมของระบบ
 */
export type CardStyleConfig = {
  /** สีแถบหัวการ์ด */
  headerColor?: string;
  /** สีตัวหนังสือบนแถบหัว */
  headerTextColor?: string;
  /** สีปุ่มกดในการ์ด */
  buttonColor?: string;
  /** สีไฮไลท์ (ยอดเงิน/ตัวเลขเด่น) */
  accentColor?: string;
  /** ข้อความปิดท้ายการ์ด (แทนของเดิม) */
  closing?: string;
  /** ขนาดตัวอักษรหัวข้อการ์ด */
  titleSize?: "sm" | "md" | "lg" | "xl";
  /** เปิด/ปิดส่วนประกอบในการ์ด — key ตามการ์ดแต่ละใบ, ไม่ตั้ง = แสดง */
  show?: Record<string, boolean>;
  /** ข้อความในการ์ดที่แก้เองได้ — key ตามการ์ดแต่ละใบ, ไม่ตั้ง = ใช้ข้อความเดิม */
  texts?: Record<string, string>;
};

export type SiteConfig = {
  version: number;
  updatedAt: string;
  /**
   * เปิด/ปิดฟีเจอร์รายร้าน (key ตาม FeatureKey ใน src/lib/features.ts)
   * false = ปิด · ไม่มี key = เปิด (ร้านเดิมใช้งานได้เหมือนเดิม)
   */
  features?: Partial<Record<string, boolean>>;
  /** ชวนเพื่อนรับคูปอง — มูลค่าคูปองต่อคน/อายุคูปอง (ไม่ตั้ง = 100 บาท · 60 วัน) ดู src/lib/referral.ts */
  referral?: { amount?: number; expiresInDays?: number };
  /** ไทม์ไลน์สถานะบนการ์ดนัด — ชื่อขั้น/ขั้นที่ซ่อน ดู src/lib/booking-timeline.ts */
  bookingTimeline?: import("./booking-timeline").BookingTimelineConfig;
  /** เกมลุ้นรางวัลใน LINE (วงล้อ / ขูดบัตร) ดู src/lib/game-types.ts · ประวัติการเล่นอยู่ในตาราง game_plays */
  games?: import("./game-types").GameCampaign[];
  /** นัดอาบน้ำขอการ์ดเข้าพักอะไรบ้าง (สมุดวัคซีน/กฎ/บัตร) ดู src/lib/intake-rules.ts */
  intakeRules?: import("./intake-rules").IntakeRules;
  /** การ์ด LINE ที่ร้านสร้างเอง (ส่งเอง/ส่งหลายคน/ส่งอัตโนมัติก่อน-หลังนัด) ดู src/lib/custom-cards.ts */
  customCards?: import("./custom-cards").CustomCard[];
  /** AI ตอบแชท LINE ลูกค้า (ChatGPT) — ดู src/lib/ai-chat.ts */
  aiChat?: import("./ai-chat-defaults").AiChatConfig;
  crm: CrmConfig;
  messages: MessagesConfig;
  automation: AutomationConfig;
  business: {
    name: string;
    tagline: { th: string; en: string };
    lineOa: string;
    phones: string[];
    maps: string;
    facebook: string;
    /** ลิงก์ให้ลูกค้ารีวิว (แยกจากลิงก์แผนที่) */
    reviewUrl: string;
    /** คำในปุ่มรีวิว */
    reviewButtonText: string;
    location: { th: string; en: string };
    pointsRate: number;
    /**
     * จ่ายด้วยเครดิต Member แล้วไม่ต้องให้แต้ม — ลูกค้าได้ส่วนลดตอนซื้อเครดิตไปแล้ว
     * ถ้าให้แต้มอีกจะเท่ากับได้ประโยชน์ซ้ำสองรอบจากเงินก้อนเดียว
     */
    noPointsOnMemberCredit?: boolean;
    /**
     * ให้แต้มตอนลูกค้าเติมเครดิต Member — คิดจากยอดเงินที่จ่ายจริง ไม่รวมเครดิตแถม
     * ใช้คู่กับ noPointsOnMemberCredit เพื่อให้แต้มรอบเดียวตอนเติม ไม่ให้ซ้ำตอนใช้
     */
    pointsOnMemberTopup?: boolean;
    /** เลขประจำตัวผู้เสียภาษี — โชว์บนเอกสารรายได้/ใบสำคัญจ่าย (ไม่บังคับ) */
    taxId?: string;
    /** ชื่อนิติบุคคล/ชื่อตามทะเบียนที่โชว์บนเอกสารทางการ (ไม่ตั้ง = ใช้ชื่อร้าน) */
    legalName?: string;
    /** สาขาตามทะเบียนภาษี เช่น "สำนักงานใหญ่" หรือ "สาขา 00001" */
    taxBranch?: string;
    /** จดทะเบียนภาษีมูลค่าเพิ่มแล้ว — เปิดแล้วใบเสร็จจะเป็น "ใบเสร็จรับเงิน/ใบกำกับภาษี" และแยก VAT */
    vatRegistered?: boolean;
    /** อัตรา VAT (%) — ไม่ตั้ง = 7 · ราคาที่ร้านตั้งถือว่ารวม VAT แล้ว */
    vatRate?: number;
    /** โลโก้บนใบเสร็จ/ใบเสนอราคา (data URL ย่อแล้ว) — ไม่ตั้ง = ใช้โลโก้ร้าน /logo.jpg */
    docLogo?: string;
    /** ใบแจ้งหนี้: ครบกำหนดชำระกี่วันหลังวันที่เอกสาร — ไม่ตั้ง = 7 (แก้รายใบได้ที่หน้าเอกสาร) */
    invoiceDueDays?: number;
    /** ใบเสนอราคา: ยืนราคากี่วัน — ไม่ตั้ง = 30 (แก้รายใบได้ที่หน้าเอกสาร) */
    quoteValidDays?: number;
    /** แพ็กห้องรายเดือน: ส่วนลดจากราคาเต็ม (%) — ไม่ตั้ง = 30 */
    roomPlanDiscountPct?: number;
    /** แพ็กห้องรายเดือน: รวมกี่คืนขึ้นไปถึงได้ส่วนลด — ไม่ตั้ง = 30 */
    roomPlanMinNights?: number;
  };
  payment: {
    bankName: string;
    accountNumber: string;
    accountName: string;
    /** พร้อมเพย์ (เบอร์มือถือ 10 หลัก หรือเลขผู้เสียภาษี/บัตร 13 หลัก) — ใช้สร้าง QR ที่หน้าขาย POS */
    promptpayId?: string;
  };
  /** โปรลดเฉพาะรายการ (เช่น ลด 5% เฉพาะห้องพัก/อาบน้ำ ไม่ลดค่ารับ-ส่ง) — เลือกตอนออกบิล */
  linePromos?: LinePromo[];
  /** ข้อความหัวเรื่อง/ปิดท้าย ของสรุปที่ก๊อป/ส่งให้ลูกค้า (แก้ได้ในตั้งค่า) */
  billing: {
    summaryBookingTitle: string;
    summaryDepositTitle: string;
    summaryFullTitle: string;
    summaryClosing: string;
  };
  roomInventory: {
    total: number;
    miniMeow: number;
    midCozy: number;
    catflix: number;
  };
  rooms: RoomType[];
  /** ปิดห้องรายห้อง (ซ่อม/ใช้งานไม่ได้) — ตั้งจากผังห้องในตารางนัด */
  roomClosures?: RoomClosure[];
  /**
   * ตารางราคาโปรแกรมอาบน้ำ — ไม่ตั้ง/ว่าง = ใช้ค่าเริ่มต้นของระบบ (GROOM_PROGRAMS)
   * ร้านเพิ่ม/ลบ/แก้โปรแกรมเองได้ในหลังบ้าน แทนที่การฝังในโค้ด
   */
  groomPricePrograms?: GroomProgram[];
  /** รุ่นเมนูอาบน้ำที่ค่าที่บันทึกไว้อัปเกรดแล้ว (เช่น "2026-12") — กันอัปเกรดซ้ำทับราคาที่ร้านตั้งเอง */
  groomMenuVersion?: string;
  /** ราคาเดิมที่ยังใช้กับคิวที่จองถึงวันที่ until (เปลี่ยนราคาแล้วคิวเก่ายังได้ราคาเดิม) */
  groomPriceChange?: import("./grooming-prices").GroomPriceChange;
  /** ฟอนต์ / ขนาด / สีตัวหนังสือหน้าลูกค้า — ร้านตั้งเองใน ตั้งค่า › ร้าน (ไม่ตั้ง = ค่าเดิม) */
  customerText?: import("./customer-fonts").CustomerTextConfig;
  /** เนื้อหาหน้ากฎระเบียบการฝาก (ฝั่งลูกค้า) — ไม่ตั้ง = ยังไม่มีหน้านี้ */
  boardingRules?: BoardingRuleBlock[];
  /** เนื้อหาเสริมท้ายหน้าห้องพัก — ทั้งหน้า SEO (/cat-hotel) และหน้าห้องพักในแอปลูกค้า */
  roomsPageBlocks?: BoardingRuleBlock[];
  /** เนื้อหาเสริมท้ายหน้าอาบน้ำ — ทั้งหน้า SEO (/cat-bath) และหน้าอาบน้ำในแอปลูกค้า */
  groomingPageBlocks?: BoardingRuleBlock[];
  groomSlots: string[];
  /** วันหยุดประจำสัปดาห์ (0=อาทิตย์ … 6=เสาร์) */
  closedWeekdays?: number[];
  /** วันหยุดเฉพาะวัน (ปีใหม่, ปิดพักร้อน ฯลฯ) — กดปิด/เปิดได้จากตารางนัดโดยตรง */
  closedDates?: { date: string; note?: string }[];
  transport: LocalizedLines;
  pointsRewards: PointsRewardConfig[];
  /**
   * ป้ายบอกในบิล/การ์ด LINE/เอกสาร เมื่อส่วนลดมาจากการแลกแต้ม — {points} = จำนวนแต้ม, {baht} = ยอดลด
   * ไม่ตั้ง = "แลกแต้ม {points} แต้ม" · ตั้งเป็นค่าว่าง = ไม่ต้องบอก
   */
  pointsDiscountLabel?: string;
  grooming: GroomingConfig;
  /** ตัวเลือก/รายการที่แก้ได้ในหลังบ้าน (แทนที่การฝังในโค้ด) */
  options: {
    /** บริการเสริมในหน้าคิดเงิน (ชื่อ + ราคา) */
    servicePresets: { label: string; amount: number }[];
    /** ของแถม (ฟรี) — ชื่ออย่างเดียว */
    freebies: string[];
    /** สายพันธุ์แมว (หน้าลงทะเบียน + ตัวกรอง broadcast) */
    catBreeds: string[];
    /** รู้จักร้านจากไหน (referral) — หน้าลงทะเบียน */
    referralOptions: string[];
  };
  /** สไตล์การ์ด LINE รายใบ — key: bookingConfirm | billSummary | depositRequest | receipt | review | groomInfo */
  cards?: Record<string, CardStyleConfig>;
  /** คำถาม/ตัวเลือกในฟอร์มประวัติน้องก่อนอาบน้ำ — แก้เองได้ในหลังบ้าน */
  groomForm?: GroomFormConfig;
  /** คำถามในฟอร์มข้อมูลน้องก่อนเข้าพัก — แก้เองได้ในหลังบ้าน */
  stayForm?: GroomFormConfig;
  /** "การดูแลเหมือนน้องอีกตัว" — ข้อที่คัดลอกได้ (ไม่ตั้ง = ค่าเริ่มต้น, ดู src/lib/same-care.ts) */
  sameCare?: SameCareConfig;
  /**
   * ชื่อ/รายละเอียดภาษาอังกฤษของข้อความที่ร้านพิมพ์เอง (โปร คอร์ส แพ็กเกจ) — key = ข้อความไทย
   * ระบบแปลให้อัตโนมัติแล้วจำไว้ · ร้านแก้เองได้ในหน้าโปรโมชั่น (ตัวที่แก้เอง manual=true จะไม่ถูกแปลทับ)
   */
  textEn?: Record<string, { en: string; manual?: boolean }>;
  /** ช่องในฟอร์มสมัครสมาชิก — เปิด/ปิด บังคับ แก้ชื่อช่องได้ในหลังบ้าน */
  registerForm?: RegisterFormConfig;
  /** รูปโปสเตอร์ของฟอร์มลูกค้า (หน้าแรกก่อนอาบน้ำ/ก่อนเข้าพัก, ด้านบนฟอร์มสมัคร) — ไม่ตั้ง = รูปเริ่มต้น */
  formPosters?: FormPostersConfig;
  /** ส่งรูปก่อนการ์ดขอข้อมูลทุกครั้ง หรือเฉพาะตอนขอแบบสอบถาม — ตั้งในหลังบ้าน › การ์ด & ฟอร์ม */
  formCardImages?: FormCardImagesConfig;
  /** ใบเช็กลิสต์ดูแลน้องรายวัน (พิมพ์ติดหน้าห้อง) — มื้อ รอบขับถ่าย ช่องเพิ่ม ตั้งเองได้ในหน้าพิมพ์เช็กลิสต์ */
  careSheet?: CareSheetConfig;
  /** ของฝากลูกค้า — ปุ่มลัดชื่อของ + การแจ้งเตือน ตั้งเองได้ที่ ตั้งค่า › รายการ */
  belongings?: BelongingsConfig;
};
