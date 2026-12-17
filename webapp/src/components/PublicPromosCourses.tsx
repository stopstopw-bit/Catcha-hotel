import { getActivePromos } from "@/lib/promos-store";
import { listPackageOffers, type PackageOffer } from "@/lib/package-shop-store";
import { getCatalogEn } from "@/lib/catalog-en";
import { addNameVariants, withEnNames } from "@/lib/names-en";
import PublicOfferCards, {
  type PublicOfferItem,
} from "@/components/PublicOfferCards";

/**
 * โปรโมชั่น + คอร์สบนหน้าเว็บ — ดึงจากที่ร้านตั้งในหลังบ้าน (โปรแบบ display + คอร์สที่เปิดขาย)
 * โปรเฉพาะลูกค้า (kind "customer") ไม่โชว์ เพราะเป็นโปรเจาะกลุ่มในแอป
 * การ์ดสั้นเท่ากัน กดดูรายละเอียดเต็มในแผ่นที่เด้งขึ้นมา (PublicOfferCards)
 * ไม่มีโปร/คอร์สเลย หรือดึงข้อมูลไม่ได้ → ซ่อนทั้งส่วน
 */

const LINE_URL = "https://line.me/R/ti/p/@catchahotel";

function offerDetail(o: PackageOffer, en = false): string[] {
  if (o.itemLabels?.length) return o.itemLabels;
  if (en) return offerDetailEn(o);
  if (o.kind === "credit") {
    return [
      `รวมเครดิต ${(o.price + o.creditBonus).toLocaleString()} บาท` +
        (o.creditBonus > 0
          ? ` (รับเพิ่มฟรี ${o.creditBonus.toLocaleString()})`
          : ""),
    ];
  }
  if (o.kind === "nights") {
    const per =
      o.totalUses > 0
        ? ` · ตกคืนละ ${Math.round(o.price / o.totalUses).toLocaleString()}฿`
        : "";
    return [
      `เข้าพักได้ ${o.totalUses} คืน${o.roomLabel ? ` ${o.roomLabel}` : ""}${per}`,
    ];
  }
  const per =
    o.totalUses > 0
      ? ` · ตกครั้งละ ${Math.round(o.price / o.totalUses).toLocaleString()}฿`
      : "";
  return [`ใช้ได้ ${o.totalUses} ครั้ง${per}`];
}

/** ป้ายคอร์สภาษาอังกฤษ (หน้า /en) */
function offerDetailEn(o: PackageOffer): string[] {
  if (o.kind === "credit") {
    return [
      `Credit ${(o.price + o.creditBonus).toLocaleString()} THB` +
        (o.creditBonus > 0 ? ` (+${o.creditBonus.toLocaleString()} free)` : ""),
    ];
  }
  const per = (unit: string) =>
    o.totalUses > 0 ? ` · ${Math.round(o.price / o.totalUses).toLocaleString()}฿/${unit}` : "";
  if (o.kind === "nights") {
    const room = roomName(o);
    return [`${o.totalUses} nights${room ? ` · ${room}` : ""}${per("night")}`];
  }
  return [`${o.totalUses} uses${per("use")}`];
}

/** ชื่อห้องสั้น ๆ จาก roomLabel ("ห้อง Mini Duo" → "Mini Duo") */
function roomName(o: PackageOffer) {
  return (o.roomLabel || "").replace(/^ห้อง\s*/, "").trim();
}

/** ชื่อคอร์สที่ตัดชื่อห้องออก — ใช้จับคอร์สเดียวกันคนละห้อง */
function baseName(o: PackageOffer) {
  let n = o.name;
  const r = roomName(o);
  if (r) n = n.split(r).join("");
  return n
    .replace(/\(\s*\)/g, "")
    .replace(/\(([^)]*)\)\s*$/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * คอร์สเข้าพักแบบเดียวกันที่ต่างกันแค่ห้อง (ทำจาก "ทำคอร์สนี้ให้ทุกห้อง") → การ์ดใบเดียว
 * ราคาบนการ์ด = ห้องถูกสุด, ข้างในเป็นตารางราคาแต่ละห้อง
 */
function offerCards(offers: PackageOffer[], en = false, T: (s?: string) => string = (s) => s || ""): PublicOfferItem[] {
  const groups = new Map<string, PackageOffer[]>();
  const order: string[] = [];
  for (const o of offers) {
    const key =
      o.kind === "nights" && o.roomType && !(o.items && o.items.length > 1)
        ? `n|${o.totalUses}|${baseName(o)}`
        : `id|${o.id}`;
    if (!groups.has(key)) {
      groups.set(key, []);
      order.push(key);
    }
    groups.get(key)!.push(o);
  }
  return order.map((key) => {
    const list = groups.get(key)!;
    const o = list[0];
    if (list.length < 2) {
      return {
        id: o.id,
        title: T(o.name),
        imageUrl: o.imageUrl,
        chips: offerDetail(o, en).map((c) => T(c)),
        body: T(o.description) || undefined,
        price: o.price,
      };
    }
    const sorted = [...list].sort((a, b) => a.price - b.price);
    return {
      id: `group-${o.id}`,
      title: T(baseName(o)),
      imageUrl: o.imageUrl || sorted.find((x) => x.imageUrl)?.imageUrl,
      chips: [
        en
          ? `${o.totalUses} nights · ${list.length} room types`
          : `เข้าพักได้ ${o.totalUses} คืน · เลือกได้ ${list.length} แบบห้อง`,
      ],
      body: T(o.description) || undefined,
      price: sorted[0].price,
      options: sorted.map((x) => ({
        label: roomName(x) || T(x.name),
        sub:
          x.totalUses > 0
            ? en
              ? `${Math.round(x.price / x.totalUses).toLocaleString()}฿ / night`
              : `ตกคืนละ ${Math.round(x.price / x.totalUses).toLocaleString()}฿`
            : undefined,
        price: x.price,
      })),
    };
  });
}

function thaiDate(iso: string) {
  const d = new Date(`${iso}T00:00:00+07:00`);
  return d.toLocaleDateString("th-TH", {
    day: "numeric",
    month: "short",
    year: "2-digit",
  });
}

function enDate(iso: string) {
  const d = new Date(`${iso}T00:00:00+07:00`);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/**
 * en = หน้าเว็บภาษาอังกฤษ (/en): ชื่อ/รายละเอียดโปรและคอร์สใช้ชื่ออังกฤษที่ร้านตั้ง
 * (หลังบ้าน › โปรโมชั่น / ชื่อภาษาอังกฤษ) ไม่ได้ตั้ง = ระบบแปลให้, แปลไม่ได้ = ไทยเหมือนเดิม
 */
export default async function PublicPromosCourses({ en = false }: { en?: boolean } = {}) {
  const [promos, offers] = await Promise.all([
    getActivePromos(new Date(), "display").catch(() => []),
    listPackageOffers(true).catch(() => []),
  ]);
  if (promos.length === 0 && offers.length === 0) return null;
  const names = en ? addNameVariants(await getCatalogEn().catch(() => ({}))) : {};
  const T = (s?: string) => (en ? withEnNames(s, names) : s || "");

  return (
    <section id="promos" className="mt-14">
      <h2 className="text-center text-xl font-extrabold text-catcha-chocolate">
        {en ? "🎁 Promotions & packages" : "🎁 โปรโมชั่น & คอร์สสุดคุ้ม"}
      </h2>
      <p className="mt-2 text-center text-sm text-brown-soft">
        {en
          ? "Latest deals from the shop · buy a package or claim a promo on LINE @catchahotel"
          : "โปรล่าสุดจากร้าน · ซื้อคอร์สหรือรับโปรผ่าน LINE @catchahotel"}
      </p>

      <div className="mt-6">
        {/* โปร + คอร์สอยู่แถวเดียวกัน — มือถือเลื่อนต่อกันได้เลย ไม่ต้องแยกหัวข้อ */}
        <PublicOfferCards
          lineUrl={LINE_URL}
          en={en}
          items={[
            ...promos.map(
              (p): PublicOfferItem => ({
                id: `promo-${p.id}`,
                title: T(p.title.th),
                imageUrl: p.imageUrl || undefined,
                chips: [],
                body: T(p.body.th) || undefined,
                note: p.until ? (en ? `Until ${enDate(p.until)}` : `ถึง ${thaiDate(p.until)}`) : undefined,
                badge: p.discountPercent
                  ? en
                    ? `${p.discountPercent}% off`
                    : `ลด ${p.discountPercent}%`
                  : undefined,
              }),
            ),
            ...offerCards(offers, en, T),
          ]}
        />
      </div>

      <div className="mt-5 text-center">
        <a
          href={LINE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block rounded-catcha-sm bg-latte-deep px-6 py-3 text-sm font-extrabold text-card shadow-catcha-sm"
        >
          {en ? "💬 Message us on LINE" : "💬 ทัก LINE ซื้อคอร์ส / รับโปร"}
        </a>
      </div>
    </section>
  );
}
