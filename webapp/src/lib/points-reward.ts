import type { PointsRewardConfig } from "./config-types";

/** อ่านจำนวนเงินส่วนลดจากชื่อรางวัล เช่น "คูปองส่วนลด 50 บาท" → 50 (ไม่เจอ = 0) */
export function parseDiscountBaht(label: string): number {
  const m = (label || "").replace(/,/g, "").match(/(\d+)\s*บาท/);
  return m ? Number(m[1]) : 0;
}

/**
 * มูลค่าส่วนลด (บาท) ของรางวัลแลกแต้ม — ใช้ช่อง "มูลค่าส่วนลด" ที่ตั้งไว้ก่อน
 * ถ้าไม่ได้ตั้ง ลองอ่านเลข "X บาท" จากชื่อรางวัล · 0 = รางวัลนี้ไม่ใช่ส่วนลดเงิน
 * (ใช้ได้ทั้งฝั่งเซิร์ฟเวอร์และหน้าเว็บ — ไฟล์นี้ไม่ดึงอะไรฝั่งเซิร์ฟเวอร์)
 */
export function rewardDiscountBaht(tier: Pick<PointsRewardConfig, "discount" | "reward">): number {
  return tier.discount && tier.discount > 0 ? tier.discount : parseDiscountBaht(tier.reward?.th || "");
}

/**
 * รูปของรางวัลแลกแต้มชุดใหม่ของร้าน (public/rewards/points-<แต้ม>.jpg) — จับคู่ตามจำนวนแต้มของรางวัล
 * ใช้แทนรูปเก่าทุกที่: หน้าแต้มของลูกค้า, ตั้งค่า › แต้ม, หน้าออกบิล/แลกแต้มเข้าบิล
 */
export const BUILT_IN_REWARD_IMAGES: Record<number, string> = {
  5: "/rewards/points-5.jpg",
  10: "/rewards/points-10.jpg",
  20: "/rewards/points-20.jpg",
  30: "/rewards/points-30.jpg",
  40: "/rewards/points-40.jpg",
  50: "/rewards/points-50.jpg",
};

/**
 * รูปที่จะโชว์ของรางวัลนี้ — ถ้าร้านอัปโหลดรูปเองในตั้งค่า (imageCustom) ใช้รูปนั้น
 * ไม่งั้นใช้รูปชุดใหม่ตามจำนวนแต้ม · ไม่มีทั้งคู่ค่อยใช้รูปเก่าที่เคยตั้งไว้
 */
export function rewardImageUrl(
  tier: Pick<PointsRewardConfig, "points" | "imageUrl" | "imageCustom">
): string | undefined {
  if (tier.imageCustom && tier.imageUrl) return tier.imageUrl;
  return BUILT_IN_REWARD_IMAGES[tier.points] || tier.imageUrl || undefined;
}
