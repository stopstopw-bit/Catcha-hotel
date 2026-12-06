import Image from "next/image";
import { getSiteConfig } from "@/lib/config-store";
import { isFeatureOn } from "@/lib/features";
import { rewardDiscountBaht, rewardImageUrl } from "@/lib/points-reward";

/**
 * ของรางวัลแลกแต้มบนหน้าเว็บ (หน้าแรก + /en) — ดึงจากตั้งค่า › แต้ม ตรงๆ
 * ร้านเปลี่ยนรูป/แต้ม/ส่วนลดในหลังบ้านเมื่อไหร่ หน้าเว็บก็เปลี่ยนตาม (หน้าเว็บ revalidate ~5 นาที)
 * ร้านปิดระบบแต้ม หรือดึง config ไม่ได้ → ไม่แสดงอะไร
 */
export async function getPublicRewards(locale: "th" | "en" = "th") {
  try {
    const config = await getSiteConfig();
    if (!isFeatureOn(config, "points")) return [];
    return [...(config.pointsRewards || [])]
      .filter((r) => r.points > 0)
      .sort((a, b) => a.points - b.points)
      .map((r) => ({
        id: r.id,
        points: r.points,
        reward: r.reward,
        image: rewardImageUrl(r, locale),
        discount: rewardDiscountBaht(r),
      }));
  } catch {
    return [];
  }
}

export default async function PublicPointsRewards({ locale = "th" }: { locale?: "th" | "en" }) {
  const rewards = await getPublicRewards(locale);
  if (!rewards.length) return null;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {rewards.map((r) => (
        <div
          key={r.id}
          className="overflow-hidden rounded-catcha border border-catcha-line bg-card shadow-catcha-sm"
        >
          {r.image ? (
            <a href={r.image} target="_blank" rel="noopener noreferrer" className="block">
              <Image
                src={r.image}
                alt={`${r.points} Meow Points ${r.reward[locale] || r.reward.th}`}
                width={600}
                height={400}
                sizes="(max-width: 640px) 50vw, 33vw"
                className="aspect-[3/2] h-auto w-full bg-[#F8EBD6] object-contain"
                unoptimized={!r.image.startsWith("/")}
              />
            </a>
          ) : null}
          <div className="px-2.5 py-2 text-center">
            <p className="text-xs font-extrabold text-latte-deep">
              {r.points} {locale === "en" ? "points" : "แต้ม"}
            </p>
            <p className="mt-0.5 text-[11px] leading-snug text-brown-soft">
              {r.reward[locale] || r.reward.th}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}
