import Link from "next/link";
import type { SiteConfig } from "@/lib/config-types";
import { resolveGroomPrograms, groomProgram } from "@/lib/grooming-prices";
import { getBlogPost } from "@/lib/blog-posts";
import { BUSINESS } from "@/lib/business";

/**
 * ส่วนเสริมของหน้าโซน (บางนา / เทพารักษ์–สมุทรปราการ / บางพลี)
 * - แถบลิงก์ด่วนบนหัวหน้า (ห้องพัก / อาบน้ำ / LINE)
 * - กล่อง "ฝาก + อาบน้ำก่อนกลับบ้าน" ลิงก์ไปหน้าอาบน้ำของโซน
 * - เสียงลูกค้าจริง (รีวิว Google คำต่อคำ) + ขั้นตอนจอง + บทความที่เกี่ยวกับโซน + ย่านใกล้เคียง
 * ราคาอาบน้ำ/จำนวนห้อง/เกณฑ์ทรายฟรี ดึงจากหลังบ้าน (ร้านแก้ใน ตั้งค่า แล้วหน้านี้ตามเอง)
 */

export type AreaKey = "bangna" | "samutprakan" | "bangphli";

type AreaInfo = {
  label: string;
  bathHref: string;
  bathLabel: string;
  blogSlugs: string[];
  nearby: { href: string; label: string }[];
};

const AREAS: Record<AreaKey, AreaInfo> = {
  bangna: {
    label: "บางนา–เมกาบางนา",
    bathHref: "/cat-bath-bangna",
    bathLabel: "อาบน้ำแมว บางนา",
    blogSlugs: ["cat-boarding-mega-bangna", "cat-bath-price-bangna", "scaredy-cat-first-bath", "cat-boarding-before-flight"],
    nearby: [
      { href: "/cat-hotel-mega-bangna", label: "โรงแรมแมว ใกล้เมกาบางนา" },
      { href: "/cat-hotel-samutprakan", label: "โรงแรมแมว เทพารักษ์–หนามแดง" },
      { href: "/cat-hotel-bangphli", label: "โรงแรมแมว บางพลี" },
      { href: "/cat-bath-samutprakan", label: "อาบน้ำแมว สมุทรปราการ" },
    ],
  },
  samutprakan: {
    label: "เทพารักษ์–หนามแดง",
    bathHref: "/cat-bath-samutprakan",
    bathLabel: "อาบน้ำแมว เทพารักษ์ สมุทรปราการ",
    blogSlugs: ["cat-pickup-dropoff-service", "multi-cat-boarding", "cat-boarding-moving-house", "how-often-bathe-cat"],
    nearby: [
      { href: "/cat-hotel-bangna", label: "โรงแรมแมว บางนา" },
      { href: "/cat-hotel-mega-bangna", label: "โรงแรมแมว ใกล้เมกาบางนา" },
      { href: "/cat-hotel-bangphli", label: "โรงแรมแมว บางพลี" },
      { href: "/cat-bath-bangna", label: "อาบน้ำแมว บางนา" },
    ],
  },
  bangphli: {
    label: "บางพลี",
    bathHref: "/cat-bath-bangphli",
    bathLabel: "อาบน้ำแมว บางพลี",
    blogSlugs: ["cat-boarding-before-flight", "kitten-boarding-bangna", "cat-pickup-dropoff-service", "cat-fungus-bath"],
    nearby: [
      { href: "/cat-hotel-bangna", label: "โรงแรมแมว บางนา" },
      { href: "/cat-hotel-mega-bangna", label: "โรงแรมแมว ใกล้เมกาบางนา" },
      { href: "/cat-hotel-samutprakan", label: "โรงแรมแมว เทพารักษ์–หนามแดง" },
      { href: "/cat-bath-samutprakan", label: "อาบน้ำแมว สมุทรปราการ" },
    ],
  },
};

/** รีวิว Google จริง (ภาษาไทยต้นฉบับ คำต่อคำ, "..." = ตัดช่วงกลาง) — ที่มา brand/voc.md */
const REVIEWS = [
  {
    text: "แมวเราไม่ชอบอาบน้ำ เครียดง่าย แต่ที่นี่ แมวดิ้นน้อยมาก ... น้องไม่ชอบเสียงที่เป่าขน แต่ร้านค่อยๆใจเย็นๆให้น้องรู้สึกไม่กลัวค่ะ ใครอยู่แถวนี้แนะนำเลยค่ะ",
    who: "คุณ Tangmo",
    tag: "อาบน้ำ",
  },
  {
    text: "อัพเดทเช้าเย็นทุกวัน มีการแจ้งว่าเข้าห้องน้ำกี่ครั้ง อึหรือฉี่ กินข้าวหมดถ้วยมั้ย ... ส่งรูป ส่งคลิปให้ดูทุกครั้งที่อัพเดท",
    who: "คุณ Jarusara",
    tag: "ฝากพัก",
  },
  {
    text: "มีรับ-ส่งถึงหน้าบ้าน แม่สบายไม่ต้องขับรถไปเอง ร้านตอบแชทดีมาก ... เด็กๆตัวหอมขนสวยมาเลย",
    who: "คุณ Nittha",
    tag: "รับ-ส่ง + อาบน้ำ",
  },
];

/** ราคาเริ่มต้นอาบน้ำจากหลังบ้าน (ต่ำสุดของโปรแกรมอาบน้ำ-เป่าขน) */
export function bathFromPrice(config: SiteConfig): number {
  const prog = groomProgram("bath-dry", resolveGroomPrograms(config.groomPricePrograms));
  const all = prog ? prog.breeds.flatMap((b) => Object.values(b.prices)) : [];
  return all.length ? Math.min(...all) : 400;
}

/** จำนวนห้องจริงทั้งหมด (รวม count ของห้องเดี่ยว — ห้องเชื่อมใช้ยูนิตเดียวกัน ไม่นับซ้ำ) */
export function roomUnits(config: SiteConfig): number {
  return config.rooms.reduce((n, r) => n + (r.count || 0), 0);
}

/** แถบลิงก์ด่วนใต้หัวข้อ — พาคนไปหน้าห้องพัก/อาบน้ำได้ในแตะเดียว */
export function AreaQuickLinks({ area, config }: { area: AreaKey; config: SiteConfig }) {
  const a = AREAS[area];
  const bathFrom = bathFromPrice(config);
  return (
    <div className="mt-4 flex flex-wrap gap-2 text-xs font-bold">
      <Link href="/cat-hotel" className="rounded-full border border-catcha-line bg-card px-3 py-1.5 text-catcha-chocolate shadow-catcha-sm">
        🏨 ดูห้องพัก {config.rooms.length} แบบ รูปจริง
      </Link>
      <Link href={a.bathHref} className="rounded-full border border-latte-deep bg-honey/30 px-3 py-1.5 text-latte-deep shadow-catcha-sm">
        🛁 อาบน้ำแมว เริ่ม {bathFrom.toLocaleString()}.-
      </Link>
      <a href={BUSINESS.social.line} className="rounded-full bg-[#06C755] px-3 py-1.5 text-white shadow-catcha-sm">
        💬 เช็กห้องว่างทาง LINE
      </a>
    </div>
  );
}

/** เนื้อหาเสริมช่วงกลางหน้า: ฝาก+อาบ, รีวิวจริง, ขั้นตอนจอง */
export function AreaBoost({ area, config }: { area: AreaKey; config: SiteConfig }) {
  const a = AREAS[area];
  const bathFrom = bathFromPrice(config);
  const litterNights = config.automation?.freeLitterMinNights;
  return (
    <>
      {/* ฝาก + อาบน้ำ */}
      <section className="mt-10 rounded-catcha border-2 border-latte-deep/40 bg-card p-5 shadow-catcha-sm">
        <h2 className="text-lg font-extrabold text-catcha-chocolate">🛁 ฝากน้องแล้ว อาบน้ำก่อนกลับบ้านด้วยเลย</h2>
        <p className="mt-2 text-sm leading-relaxed text-brown-soft">
          คุณแม่ย่าน{a.label}หลายบ้านจองแบบนี้ค่ะ ฝากน้องเที่ยวโรงแรมไม่กี่คืน วันกลับบ้านพี่เลี้ยงพาน้องอาบน้ำให้
          น้องกลับไปตัวหอม ขนนุ่ม ไม่ต้องหาคิวร้านอาบน้ำอีกรอบ จองครั้งเดียว บิลเดียวจบ
        </p>
        <ul className="mt-3 space-y-1.5 text-sm leading-relaxed text-brown">
          <li>✓ อาบแบบ Private รับทีละบ้าน น้องไม่ต้องเจอแมวแปลกหน้า เหมาะกับน้องขี้กลัว อาบครั้งแรก</li>
          <li>✓ เป่าแห้งถึงขนชั้นใน ใจเย็นกับน้องที่กลัวเสียงไดร์</li>
          <li>✓ มาอาบอย่างเดียวก็ได้ ไม่ต้องฝากพัก เริ่ม {bathFrom.toLocaleString()} บาท ตามพันธุ์และขนาดตัว</li>
        </ul>
        <p className="mt-2 text-xs text-brown-soft">ทางร้านมีบริการอาบน้ำ-เป่าขน ไม่มีบริการตัดขนนะคะ 🙏</p>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <Link
            href={a.bathHref}
            className="rounded-catcha-sm bg-latte-deep px-5 py-3 text-center text-sm font-extrabold text-white shadow-catcha-sm"
          >
            ดูราคา{a.bathLabel} →
          </Link>
          <Link
            href="/cat-bath"
            className="rounded-catcha-sm border-2 border-latte-deep bg-card px-5 py-3 text-center text-sm font-extrabold text-latte-deep"
          >
            ตารางราคาอาบน้ำทุกสายพันธุ์
          </Link>
        </div>
      </section>

      {/* เสียงลูกค้าจริง */}
      <h2 className="mt-10 text-lg font-extrabold text-catcha-chocolate">💬 ลูกค้าพูดถึงเรายังไง</h2>
      <p className="mt-1 text-xs text-brown-soft">คัดจากรีวิวจริงบน Google Maps ไม่ได้แต่งเพิ่มนะคะ</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {REVIEWS.map((r) => (
          <figure key={r.who} className="rounded-catcha border border-catcha-line bg-card p-4">
            <p className="text-[11px] font-bold text-latte-deep">⭐⭐⭐⭐⭐ · {r.tag}</p>
            <blockquote className="mt-1.5 text-sm leading-relaxed text-brown">“{r.text}”</blockquote>
            <figcaption className="mt-2 text-xs font-bold text-brown-soft">{r.who} · รีวิว Google</figcaption>
          </figure>
        ))}
      </div>
      <p className="mt-3 text-center text-xs">
        <a href={BUSINESS.maps} target="_blank" rel="noopener noreferrer" className="font-bold text-latte-deep underline">
          อ่านรีวิวทั้งหมดบน Google Maps →
        </a>
      </p>

      {/* ขั้นตอนจอง */}
      <h2 className="mt-10 text-lg font-extrabold text-catcha-chocolate">📝 จองยังไง ง่ายนิดเดียว</h2>
      <ol className="mt-3 space-y-2 text-sm leading-relaxed text-brown">
        <li>
          <b>1.</b> ทัก LINE <b>{BUSINESS.lineOa}</b> บอกวันเข้า-ออก จำนวนน้อง และอยากอาบน้ำก่อนกลับไหม
        </li>
        <li>
          <b>2.</b> พี่เลี้ยงเช็กห้องว่าง แจ้งราคา แล้วส่งลิงก์ให้กรอกข้อมูลน้องกับสมุดวัคซีน
        </li>
        <li>
          <b>3.</b> วันเข้าพักพาน้องมาส่งได้ 09:00–18:00 หรือให้ร้านไปรับถึงบ้าน (ค่ารับ-ส่งคิดตามระยะทาง)
        </li>
        <li>
          <b>4.</b> ระหว่างฝาก รอรับรูปและรายงานทาง LINE เช้า-เย็นทุกวัน
          {litterNights ? <> · พัก {litterNights} คืนขึ้นไปทรายแมวฟรี</> : null}
        </li>
      </ol>
    </>
  );
}

/** ท้ายหน้า: บทความที่เกี่ยวกับโซน + ย่านใกล้เคียง (ลิงก์ภายในช่วย Google เข้าใจหน้าโซน) */
export function AreaReadMore({ area }: { area: AreaKey }) {
  const a = AREAS[area];
  const posts = a.blogSlugs
    .map((s) => getBlogPost(s))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));
  return (
    <>
      {posts.length > 0 && (
        <>
          <h2 className="mt-10 text-lg font-extrabold text-catcha-chocolate">📖 อ่านก่อนฝากน้อง</h2>
          <ul className="mt-3 space-y-2">
            {posts.map((p) => (
              <li key={p.slug}>
                <Link
                  href={`/blog/${p.slug}`}
                  className="block rounded-catcha border border-catcha-line bg-card px-4 py-3 text-sm font-bold text-catcha-chocolate shadow-catcha-sm"
                >
                  {p.emoji} {p.title} <span className="text-latte-deep">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      <h2 className="mt-10 text-lg font-extrabold text-catcha-chocolate">📍 ย่านใกล้เคียงที่เราดูแล</h2>
      <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold">
        {a.nearby.map((n) => (
          <Link key={n.href} href={n.href} className="rounded-full border border-catcha-line bg-card px-3 py-1.5 text-latte-deep">
            {n.label}
          </Link>
        ))}
      </div>
    </>
  );
}
