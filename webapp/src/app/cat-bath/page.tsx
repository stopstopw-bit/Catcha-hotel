import { VaccinePoster } from "@/components/VaccinePoster";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isMarketingSite } from "@/lib/site-mode";
import Image from "next/image";
import Link from "next/link";
import { BUSINESS } from "@/lib/business";
import { getSiteConfig } from "@/lib/config-store";
import { resolveGroomPrograms, groomProgram, type GroomProgram } from "@/lib/grooming-prices";
import SiteFooter from "@/components/SiteFooter";
import { ContentBlocks } from "@/components/ContentBlocks";

/** หน้าอาบน้ำแมว — เมนู + ราคาเต็ม (SEO service page) · ร้านไม่มีบริการตัดขน */

import { getAppUrl } from "@/lib/app-url";
import { BUSINESS_ID } from "@/lib/seo-schema";

// ราคาอาบน้ำมาจากหลังบ้านแล้ว — ตั้ง revalidate ให้ดึงค่าล่าสุดทุก 5 นาที
export const revalidate = 300;

const SITE_URL = getAppUrl();
const PHONE_MAIN = BUSINESS.phones[0];
const LINE_URL = "https://line.me/R/ti/p/@catchahotel";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "อาบน้ำแมว ราคาเริ่ม 500.- แชมพูพรีเมียม | CatCha Hotel บางนา เทพารักษ์",
  description:
    "อาบน้ำแมวโดยพี่เลี้ยงใจเย็น จับนุ่มนวล แชมพูเกรดพรีเมียม เกรดแมวประกวด — อาบน้ำ-เป่าขนเริ่ม 500.- ขจัดคราบมัน Catcha Premium ดูแลผิวหนัง (แชมพู Malaseb) รวมตัดเล็บ เช็ดหู บริการแบบ Private รับทีละบ้าน ย่านบางนา เทพารักษ์ สมุทรปราการ",
  keywords: [
    "อาบน้ำแมว บางนา",
    "อาบน้ำแมว เทพารักษ์",
    "อาบน้ำแมว สมุทรปราการ",
    "อาบน้ำแมว ราคา",
    "ร้านอาบน้ำแมว ใกล้ฉัน",
    "กรูมมิ่งแมว บางนา",
  ],
  alternates: { canonical: "/cat-bath" },
  openGraph: {
    type: "website",
    locale: "th_TH",
    url: `${SITE_URL}/cat-bath`,
    siteName: "CatCha Hotel",
    title: "อาบน้ำแมว CatCha Hotel — เมนู + ราคา เริ่ม 500.-",
    description: "แชมพูพรีเมียม พี่เลี้ยงใจเย็น บริการ Private รับน้องแมวทีละบ้าน",
    images: [{ url: "/catalog/grooming/grooming-menu.jpg", width: 1024, height: 1536, alt: "เมนูอาบน้ำแมว CatCha Hotel" }],
  },
  robots: { index: true, follow: true },
};

/** ต่ำสุดของราคาในโปรแกรม — ใช้เป็นราคา "เริ่มต้น" โชว์ใน jsonLd (ถ้าไม่เจอโปรแกรมคืน 0) */
function cheapestPrice(prog?: GroomProgram): number {
  if (!prog) return 0;
  const all = prog.breeds.flatMap((b) => Object.values(b.prices));
  return all.length ? Math.min(...all) : 0;
}

/** แถวราคาต่อสายพันธุ์ เทียบ 2 โปรแกรม (อาบน้ำ-เป่าขน vs ขจัดคราบมัน) — เรียงตามลำดับพันธุ์ของโปรแกรมแรก */
function priceRowsFor(bath?: GroomProgram, degrease?: GroomProgram): [string, string, string][] {
  if (!bath) return [];
  return bath.breeds.map((b) => {
    const bathStr = `${b.prices.kitten.toLocaleString()} / ${b.prices.m.toLocaleString()} / ${b.prices.l.toLocaleString()}`;
    const d = degrease?.breeds.find((x) => x.breed === b.breed);
    const degreaseStr = d
      ? `${d.prices.kitten.toLocaleString()} / ${d.prices.m.toLocaleString()} / ${d.prices.l.toLocaleString()}`
      : "—";
    return [b.breed, bathStr, degreaseStr];
  });
}

function jsonLd(programs: GroomProgram[]) {
  const bath = groomProgram("bath-dry", programs);
  const degrease = groomProgram("bath-degrease", programs);
  const premium = groomProgram("premium", programs);
  const malaseb = groomProgram("malaseb", programs);
  const offers = [
    bath && { "@type": "Offer", name: bath.name, price: String(cheapestPrice(bath)), priceCurrency: "THB" },
    degrease && { "@type": "Offer", name: degrease.name, price: String(cheapestPrice(degrease)), priceCurrency: "THB" },
    premium && { "@type": "Offer", name: premium.name, price: String(cheapestPrice(premium)), priceCurrency: "THB" },
    malaseb && { "@type": "Offer", name: malaseb.name, price: String(cheapestPrice(malaseb)), priceCurrency: "THB" },
  ].filter((o): o is NonNullable<typeof o> => !!o);
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: "อาบน้ำแมว CatCha Hotel",
    serviceType: "Cat bathing & grooming spa",
    description:
      "อาบน้ำแมวแชมพูพรีเมียม เป่าแห้งสนิท รวมตัดเล็บ เช็ดหู-ตา ไถขนก้นและอุ้งเท้า บริการแบบ Private",
    provider: { "@id": BUSINESS_ID },
    areaServed: ["บางนา", "เทพารักษ์", "หนามแดง", "ศรีนครินทร์", "พัฒนาการ", "เมกาบางนา", "สมุทรปราการ"],
    offers,
  };
}

export default async function CatBathPage() {
  if (!isMarketingSite()) redirect("/app");
  const config = await getSiteConfig();
  const programs = resolveGroomPrograms(config.groomPricePrograms);
  const bath = groomProgram("bath-dry", programs);
  const degrease = groomProgram("bath-degrease", programs);
  const premium = groomProgram("premium", programs);
  const malaseb = groomProgram("malaseb", programs);
  const PRICE_ROWS = priceRowsFor(bath, degrease);
  const advancePrices = [premium, malaseb].map(cheapestPrice).filter((n) => n > 0);
  const advanceFrom = advancePrices.length ? Math.min(...advancePrices) : 800;
  return (
    <main className="mx-auto max-w-5xl px-5 pb-16 pt-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(programs)) }}
      />
      <Link href="/" className="text-xs font-bold text-brown-soft">
        ← หน้าแรก CatCha Hotel
      </Link>
      <h1 className="mt-3 text-2xl font-extrabold leading-snug text-catcha-chocolate md:text-3xl">
        🛁 อาบน้ำแมว — เมนู + ราคา
        <span className="block text-lg text-latte-deep md:text-xl">
          แชมพูเกรดพรีเมียม เกรดแมวประกวด เริ่มต้น {(cheapestPrice(bath) || 500).toLocaleString()}.-
        </span>
      </h1>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-brown-soft">
        อาบโดยพี่เลี้ยงที่จับแมวนุ่มนวล ใจเย็นกับน้องขี้กลัวเป็นพิเศษ เป่าแห้งสนิทถึงขนชั้นใน
        ราคารวม<b className="text-catcha-chocolate">ตัดเล็บ เช็ดหู-ตา ไถขนก้นและอุ้งเท้า</b>แล้ว
        เป็นบริการแบบ Private รับน้องแมวทีละบ้าน
        <span className="mt-1 block font-bold">
          หมายเหตุ: ทางร้านไม่มีบริการตัดขนนะคะ 🙏
        </span>
      </p>

      {/* การ์ดราคาต่อสายพันธุ์ — อ่านครบในจอเดียวบนมือถือ */}
      <div className="mt-8 space-y-3 sm:hidden">
        {PRICE_ROWS.map(([breed, bath, degrease]) => {
          const sizes = ["ลูกแมว", "M", "L"];
          const bathPrices = bath.split(" / ");
          const degreasePrices = degrease.split(" / ");
          return (
            <div
              key={breed}
              className="rounded-catcha border border-catcha-line bg-card p-4 shadow-catcha-sm"
            >
              <h3 className="font-extrabold text-catcha-chocolate">{breed}</h3>
              <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1">
                <p className="text-xs font-extrabold text-brown-soft">อาบน้ำ–เป่าขน</p>
                <p className="text-xs font-extrabold text-brown-soft">อาบน้ำ+ขจัดคราบมัน</p>
                {sizes.map((size, i) => (
                  <div key={size} className="contents">
                    <div className="flex items-baseline justify-between border-t border-catcha-line/60 py-1.5 text-sm">
                      <span className="text-brown-soft">{size}</span>
                      <span className="font-bold text-brown">{bathPrices[i]}</span>
                    </div>
                    <div className="flex items-baseline justify-between border-t border-catcha-line/60 py-1.5 text-sm">
                      <span className="text-brown-soft">{size}</span>
                      <span className="font-bold text-brown">{degreasePrices[i]}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* ตารางราคาแบบอ่านง่าย (จอใหญ่ · ให้ Google อ่านได้เป็นข้อความ) */}
      <div className="mt-8 hidden overflow-x-auto rounded-catcha border border-catcha-line bg-card shadow-catcha-sm sm:block">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="bg-honey/25 text-catcha-chocolate">
              <th className="px-4 py-3 font-extrabold">สายพันธุ์</th>
              <th className="px-4 py-3 font-extrabold">
                อาบน้ำ–เป่าขน
                <span className="block text-[10px] font-bold text-brown-soft">
                  ลูกแมว / M / L (บาท)
                </span>
              </th>
              <th className="px-4 py-3 font-extrabold">
                อาบน้ำ+ขจัดคราบมัน
                <span className="block text-[10px] font-bold text-brown-soft">
                  ลูกแมว / M / L (บาท)
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            {PRICE_ROWS.map(([breed, bath, degrease]) => (
              <tr key={breed} className="border-t border-catcha-line">
                <td className="px-4 py-3 font-bold text-brown">{breed}</td>
                <td className="px-4 py-3 text-brown-soft">{bath}</td>
                <td className="px-4 py-3 text-brown-soft">{degrease}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-brown-soft">
        ขนาดตัว: ลูกแมวไม่เกิน 2 กก. · M มากกว่า 2–6 กก. · L มากกว่า 6 กก. · แมวเกิน 8 กก. ประเมินก่อนบริการ
        — โปรแกรมดูแลพิเศษ: Catcha Premium และดูแลผิวหนัง (แชมพู Malaseb) ใช้เกณฑ์ ลูกแมว ≤3 กก. · M 3–5 กก. · L 5–8 กก. เริ่ม{" "}
        {advanceFrom.toLocaleString()}.- (ดูเมนูเต็มด้านล่าง)
      </p>

      {/* เมนูฉบับเต็ม (รูป) */}
      <h2 className="mt-10 text-lg font-extrabold text-catcha-chocolate">
        📋 เมนูฉบับเต็ม — แตะเพื่อขยาย
      </h2>
      <div className="mx-auto mt-4 grid max-w-md gap-4">
        {[
          [
            "/catalog/grooming/grooming-menu.jpg",
            "เมนูอาบน้ำแมว CatCha Grooming: อาบน้ำ-เป่าขน อาบน้ำ+ขจัดคราบมัน Catcha Premium และดูแลผิวหนัง (แชมพู Malaseb) ทุกสายพันธุ์",
          ],
        ].map(([src, alt]) => (
          <a
            key={src}
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            className="block overflow-hidden rounded-catcha border border-catcha-line bg-card shadow-catcha-sm transition hover:-translate-y-0.5 hover:shadow-catcha"
          >
            <Image
              src={src}
              alt={alt}
              width={1024}
              height={1536}
              sizes="(max-width: 640px) 100vw, 448px"
              className="h-auto w-full"
            />
          </a>
        ))}
      </div>

      {/* ก่อนพามาอาบ */}
      <h2 className="mt-10 text-lg font-extrabold text-catcha-chocolate">
        🐾 ก่อนพาน้องมาอาบน้ำ + การจองคิว
      </h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {[
          ["/info/bath-info.jpg", "ข้อมูลก่อนพาน้องแมวมาอาบน้ำ งดอาหาร 2-3 ชั่วโมง แจ้งโรคประจำตัว พามาในกระเป๋าหรือกรง"],
          ["/info/bath-booking.jpg", "เงื่อนไขการจองคิวอาบน้ำแมว มัดจำ 200 บาท นำไปหักค่าอาบน้ำ"],
        ].map(([src, alt]) => (
          <a
            key={src}
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            className="block overflow-hidden rounded-catcha border border-catcha-line bg-card shadow-catcha-sm transition hover:-translate-y-0.5 hover:shadow-catcha"
          >
            <Image
              src={src}
              alt={alt}
              width={900}
              height={900}
              sizes="(max-width: 640px) 100vw, 50vw"
              className="h-auto w-full"
            />
          </a>
        ))}
      </div>

      {/* ก่อนอาบน้ำต้องฉีดวัคซีนให้ครบ */}
      <VaccinePoster className="mx-auto mt-12 max-w-md" />

      {/* CTA */}
      <div className="mt-12 rounded-catcha bg-gradient-to-br from-honey/35 via-card to-latte/15 p-6 text-center shadow-catcha md:p-8">
        <h2 className="text-lg font-extrabold text-catcha-chocolate">จองคิวอาบน้ำเลย 🧡</h2>
        <p className="mt-1 text-xs text-brown-soft">
          แจ้งพันธุ์ + น้ำหนักน้องทางไลน์ เดี๋ยวพี่เลี้ยงแจ้งราคาและคิวว่างให้ทันทีค่ะ (มัดจำ 200.- หักจากค่าอาบน้ำ)
        </p>
        <div className="mt-4 flex flex-col justify-center gap-3 sm:flex-row">
          <a
            href={LINE_URL}
            className="rounded-catcha-sm bg-[#06C755] px-6 py-3.5 text-sm font-extrabold text-white shadow-catcha-sm"
          >
            💬 LINE @catchahotel
          </a>
          <a
            href={`tel:${PHONE_MAIN.replace(/-/g, "")}`}
            className="rounded-catcha-sm bg-latte-deep px-6 py-3.5 text-sm font-extrabold text-white shadow-catcha-sm"
          >
            📞 {PHONE_MAIN}
          </a>
        </div>
        <p className="mt-4 text-[11px]">
          <Link href="/cat-hotel" className="font-bold text-latte-deep underline">
            🏨 ดูห้องพักแมว + ราคา →
          </Link>
          {" · "}
          <Link href="/blog/how-often-bathe-cat" className="font-bold text-latte-deep underline">
            📚 แมวอาบน้ำบ่อยแค่ไหนถึงพอดี? →
          </Link>
        </p>
      </div>

      <ContentBlocks blocks={config.groomingPageBlocks} />

      <SiteFooter />
    </main>
  );
}
