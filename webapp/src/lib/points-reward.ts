import type { PointsRewardConfig } from "./config-types";
import { POINTS_REWARDS } from "./business";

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

/** ชุดภาษาอังกฤษ (เจ้าของส่งมา 2026-12-06) — ลูกค้าที่ใช้ภาษาอังกฤษเห็นรูปนี้แทน */
export const BUILT_IN_REWARD_IMAGES_EN: Record<number, string> = {
  5: "/rewards/en/points-5.jpg",
  10: "/rewards/en/points-10.jpg",
  20: "/rewards/en/points-20.jpg",
  30: "/rewards/en/points-30.jpg",
  40: "/rewards/en/points-40.jpg",
  50: "/rewards/en/points-50.jpg",
};

/**
 * รูปที่จะโชว์ของรางวัลนี้ — ถ้าร้านอัปโหลดรูปเองในตั้งค่า (imageCustom) ใช้รูปนั้น
 * ไม่งั้นใช้รูปชุดใหม่ตามจำนวนแต้ม · ไม่มีทั้งคู่ค่อยใช้รูปเก่าที่เคยตั้งไว้
 */
export function rewardImageUrl(
  tier: Pick<PointsRewardConfig, "points" | "imageUrl" | "imageCustom">,
  locale: "th" | "en" = "th"
): string | undefined {
  if (tier.imageCustom && tier.imageUrl) return tier.imageUrl;
  return (
    (locale === "en" ? BUILT_IN_REWARD_IMAGES_EN[tier.points] : undefined) ||
    BUILT_IN_REWARD_IMAGES[tier.points] ||
    tier.imageUrl ||
    undefined
  );
}

/** ชุดรางวัลเดิม (ก่อน 2026-12-06): แต้ม → ส่วนลด (บาท) */
const LEGACY_COUPONS: Record<string, [number, number]> = {
  coupon50: [10, 50],
  coupon100: [20, 100],
  coupon200: [30, 200],
  coupon500: [40, 500],
};

/**
 * ร้านยังใช้ชุดรางวัลเดิมแบบไม่ได้แก้อะไร (treat + ส่วนลด 50/100/200/500) → เปลี่ยนเป็นชุดใหม่
 * ตามรูป Meow Points (10=30 20=60 30=100 40=150 50=200) · ถ้าร้านแก้รางวัลเองไปแล้ว ไม่แตะ
 * ทำตอนอ่าน config — กดบันทึกในตั้งค่าเมื่อไหร่ ชุดใหม่ก็ถูกเก็บถาวร
 */
export function upgradeLegacyPointsRewards(
  rewards: PointsRewardConfig[] | undefined
): PointsRewardConfig[] | undefined {
  if (!Array.isArray(rewards) || rewards.length !== 5) return rewards;
  const ids = rewards.map((r) => r.id).sort().join(",");
  if (ids !== "coupon100,coupon200,coupon50,coupon500,treat") return rewards;
  const legacy = rewards.every((r) => {
    if (r.id === "treat") return r.points === 5;
    const [pts, baht] = LEGACY_COUPONS[r.id] || [];
    return r.points === pts && rewardDiscountBaht(r) === baht;
  });
  if (!legacy) return rewards;
  const treat = rewards.find((r) => r.id === "treat")!;
  return POINTS_REWARDS.map((d) =>
    d.id === "treat"
      ? treat
      : {
          id: d.id,
          points: d.points,
          reward: { ...d.reward },
          ...("discount" in d ? { discount: d.discount } : {}),
        }
  );
}

/** ป้ายส่วนลดในบิลเมื่อส่วนลดมาจากการแลกแต้ม — ร้านแก้ได้ที่ ตั้งค่า › แต้ม ({points}, {baht}, {left}) */
export const DEFAULT_POINTS_DISCOUNT_LABEL = "แลกแต้ม {points} แต้ม · เหลือ {left} แต้ม";
