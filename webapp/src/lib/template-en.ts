/**
 * ข้อความหลายบรรทัดที่ร้านพิมพ์เองทั้งฉบับไทยและอังกฤษ (เช่น เนื้อความการ์ดขอรีวิว)
 *
 * การ์ดแยกเนื้อความเป็นหลายบรรทัด (text ละย่อหน้า) และบรรทัดไทยกับอังกฤษไม่จำเป็นต้องเท่ากัน
 * จึงแปลทีละบรรทัดไม่ได้ — หากลุ่มบรรทัดที่ตรงกับแม่แบบไทยทั้งชุด (แทน {shop} {cat} ด้วยค่าจริง)
 * แล้วแทนทั้งกลุ่มด้วยฉบับอังกฤษที่ร้านตั้งไว้ ใส่ชื่อร้าน/ชื่อน้องค่าเดิมกลับเข้าไป
 * ไม่เรียก AI · ไม่ตรง = ไม่แตะ (ปล่อยให้ขั้นแปลปกติทำต่อ)
 */
import { renderTemplate } from "./messages";

export type TemplatePair = { th: string; en: string };

const KEYS = ["shop", "cat"];
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** แยกย่อหน้าแบบเดียวกับการ์ด (ตัดบรรทัดว่าง/ช่องว่างหัวท้าย) */
export function paragraphs(text: string): string[] {
  return text
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

type Compiled = { res: { re: RegExp; keys: string[] }[]; en: string };

function compile(pair: TemplatePair): Compiled | null {
  if (!pair.th?.trim() || !pair.en?.trim()) return null;
  // ทำให้แม่แบบหน้าตาเหมือนข้อความที่ render แล้วจริง (เก็บช่อง {key} ไว้)
  const vars = Object.fromEntries(KEYS.map((k) => [k, `\u0000${k}\u0000`]));
  const paras = paragraphs(renderTemplate(pair.th, vars));
  if (!paras.length) return null;
  const res = paras.map((p) => {
    const keys: string[] = [];
    const src = p
      .split(/\u0000(\w+)\u0000/)
      .map((part, i) => {
        if (i % 2 === 0) return esc(part);
        keys.push(part);
        return "([\\s\\S]*?)";
      })
      .join("");
    return { re: new RegExp(`^${src}$`), keys };
  });
  return { res, en: pair.en };
}

/** ชื่อน้องในข้อความไทยมี "น้อง" นำหน้า — ฉบับอังกฤษใช้ชื่ออย่างเดียว */
function cleanVal(key: string, v: string): string {
  const t = v.trim();
  return key === "cat" ? t.replace(/(^|,\s*)(?:น้อง)(?=\S)/g, "$1") || "your cat" : t;
}

function tryMatch(texts: string[], c: Compiled): Record<string, string> | null {
  if (texts.length < c.res.length) return null;
  const vals: Record<string, string> = {};
  for (let i = 0; i < c.res.length; i++) {
    const m = texts[i].match(c.res[i].re);
    if (!m) return null;
    for (let j = 0; j < c.res[i].keys.length; j++) {
      const k = c.res[i].keys[j];
      const v = m[j + 1];
      if (k in vals && vals[k] !== v) return null;
      vals[k] = v;
    }
  }
  return vals;
}

/** แทนกลุ่มบรรทัดที่ตรงแม่แบบไทย ด้วยฉบับอังกฤษ (แก้ในก้อนที่ส่งมาเลย) — คืนจำนวนกลุ่มที่แทน */
export function applyTemplatePairs(node: unknown, pairs: TemplatePair[]): number {
  const compiled = pairs.map(compile).filter((c): c is Compiled => !!c);
  if (!compiled.length) return 0;
  let n = 0;
  const visit = (x: unknown) => {
    if (Array.isArray(x)) {
      x.forEach(visit);
      return;
    }
    if (!x || typeof x !== "object") return;
    const obj = x as Record<string, unknown>;
    const contents = obj.contents;
    if (
      Array.isArray(contents) &&
      contents.length > 0 &&
      contents.every(
        (it) => it && typeof it === "object" && (it as { type?: unknown }).type === "text" &&
          typeof (it as { text?: unknown }).text === "string"
      )
    ) {
      const items = contents as { type: string; text: string }[];
      for (const c of compiled) {
        const vals = tryMatch(items.map((it) => it.text), c);
        if (!vals) continue;
        const clean = Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, cleanVal(k, v)]));
        const enParas = paragraphs(renderTemplate(c.en, clean));
        if (!enParas.length) continue;
        const repl = enParas.map((text) => ({ ...items[0], text }));
        contents.splice(0, c.res.length, ...repl);
        n++;
        break;
      }
    }
    for (const v of Object.values(obj)) if (v && typeof v === "object") visit(v);
  };
  visit(node);
  return n;
}
