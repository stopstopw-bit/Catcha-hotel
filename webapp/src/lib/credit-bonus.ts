/**
 * แถมเครดิต Member ตามขั้นโปร — ซื้อเครดิตยอดเท่าไหร่ก็ได้ แล้วแถมตามขั้นที่ถึง
 * ขั้นโปร = คอร์สแบบเครดิตที่ร้านตั้งไว้เองในขายคอร์ส (ราคา → แถม) ไม่มีตัวเลขฝังในโค้ด
 * เช่น ร้านตั้ง "จ่าย 10,000 แถม 1,000" → ลูกค้าจ่าย 13,000 ได้แถม 1,000 = เครดิต 14,000
 * ใช้ได้ทั้งฝั่งหน้าจอและเซิร์ฟเวอร์ (ไม่ดึงอะไรจากฐานข้อมูล)
 */
export type CreditTierOffer = {
  id?: string;
  name: string;
  kind: string;
  price: number;
  creditBonus?: number;
  /** false = โปรลับ (ซ่อนจากลูกค้า) — ไม่ใช้เป็นขั้นอัตโนมัติ เลือกเองได้ */
  active: boolean;
};

/** ขั้นโปรเครดิตที่ใช้คิดแถมอัตโนมัติ — เฉพาะที่เปิดให้ลูกค้าเห็น เรียงราคาน้อย → มาก */
export function creditTiers<T extends CreditTierOffer>(offers: T[], includeSecret = false): T[] {
  return offers
    .filter((o) => o.kind === "credit" && o.price > 0 && (includeSecret || o.active))
    .sort((a, b) => a.price - b.price);
}

/** ยอดแถมของเงินที่จ่าย = แถมของขั้นสูงสุดที่ยอดจ่ายถึง (ไม่ถึงขั้นไหน = 0) */
export function creditBonusFor<T extends CreditTierOffer>(
  paid: number,
  offers: T[]
): { bonus: number; tier?: T } {
  const amount = Math.max(0, Number(paid) || 0);
  let tier: T | undefined;
  for (const o of creditTiers(offers)) {
    if (amount >= o.price) tier = o;
  }
  return { bonus: tier ? Math.max(0, Math.round(tier.creditBonus || 0)) : 0, tier };
}
