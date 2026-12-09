/**
 * เรียก AI เขียนข้อความ — เลือกเจ้าตามคีย์ที่ใส่ไว้ใน Vercel (ไม่ต้องแก้โค้ดตอนเปลี่ยนเจ้า)
 *   OPENAI_API_KEY     → ChatGPT (รุ่นตั้งได้ที่ OPENAI_MODEL ค่าเริ่มต้น gpt-4o-mini)
 *   ANTHROPIC_API_KEY  → Claude (ANTHROPIC_MODEL)
 *   GEMINI_API_KEY     → Gemini (GEMINI_MODEL)
 * ใส่หลายเจ้า = ใช้ตามลำดับข้างบน · AI_PROVIDER=openai|anthropic|gemini บังคับเจ้าได้
 * ไม่มีคีย์เลย = คืน null ให้ฝั่งที่เรียกใช้ข้อความสำเร็จรูปแทน (ฟีเจอร์ไม่พัง)
 */

export type AiProvider = "openai" | "anthropic" | "gemini";

export function aiProvider(): AiProvider | null {
  const forced = String(process.env.AI_PROVIDER || "").trim().toLowerCase();
  const has = {
    openai: !!process.env.OPENAI_API_KEY,
    anthropic: !!process.env.ANTHROPIC_API_KEY,
    gemini: !!process.env.GEMINI_API_KEY,
  };
  if ((forced === "openai" || forced === "anthropic" || forced === "gemini") && has[forced]) return forced;
  if (has.openai) return "openai";
  if (has.anthropic) return "anthropic";
  if (has.gemini) return "gemini";
  return null;
}

function aiKeyFor(p: AiProvider) {
  if (p === "openai") return !!process.env.OPENAI_API_KEY;
  if (p === "anthropic") return !!process.env.ANTHROPIC_API_KEY;
  return !!process.env.GEMINI_API_KEY;
}

async function postJson(url: string, headers: Record<string, string>, body: unknown, timeoutMs = 25_000) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || data?.error || `HTTP ${res.status}`;
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  return data;
}

type AiOpts = {
  system: string;
  prompt: string;
  maxTokens?: number;
  temperature?: number;
  /** งานแปล/งานที่ต้องเร็ว — Gemini รุ่นใหม่คิดน้อยลง (ตอบเร็วขึ้นมาก) */
  fast?: boolean;
  /** บังคับใช้เจ้านี้เท่านั้น (ไม่มีคีย์เจ้านี้ = null) — เช่น ตอบแชทลูกค้าใช้ ChatGPT ตามที่ร้านเลือก */
  only?: AiProvider;
};

/** เจ้าที่มีคีย์ทั้งหมด เรียงตามลำดับที่ใช้ (AI_PROVIDER ขึ้นก่อน) */
function providerChain(): AiProvider[] {
  const first = aiProvider();
  if (!first) return [];
  const all: AiProvider[] = ["openai", "anthropic", "gemini"];
  return [first, ...all.filter((p) => p !== first && aiKeyFor(p))];
}

/** ข้อความ error → ภาษาไทยสั้นๆ ให้พนักงานเข้าใจ */
export function aiErrorThai(msg: string): string {
  if (/quota|RESOURCE_EXHAUSTED|rate.?limit|429|insufficient_quota/i.test(msg)) return "AI ใช้ครบโควต้าแล้ว";
  if (/high demand|overloaded|UNAVAILABLE|503|529/i.test(msg)) return "AI มีคนใช้เยอะ ระบบไม่ว่าง";
  if (/timeout|aborted/i.test(msg)) return "AI ตอบช้าเกินไป";
  if (/API key|PERMISSION_DENIED|invalid_api_key|401|Incorrect API key/i.test(msg)) return "คีย์ AI ไม่ถูกต้อง";
  return "AI ไม่ตอบ";
}

/**
 * ส่ง system + user prompt ไปให้ AI → ข้อความที่ได้ (ตัดช่องว่างหัวท้ายแล้ว) · ไม่มีคีย์ = null
 * ใส่คีย์ไว้หลายเจ้า → เจ้าแรกล่ม/โควต้าหมด จะลองเจ้าถัดไปให้เอง
 */
export async function generateAiText(opts: AiOpts): Promise<{ text: string; provider: AiProvider } | null> {
  const chain = opts.only ? (aiKeyFor(opts.only) ? [opts.only] : []) : providerChain();
  if (!chain.length) return null;
  const errors: string[] = [];
  for (const provider of chain) {
    try {
      const text = await generateWith(provider, opts);
      if (text) return { text, provider };
      errors.push(`${provider}: ตอบว่าง`);
    } catch (e) {
      errors.push(`${provider}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  throw new Error(errors.join(" || "));
}

/** รุ่น ChatGPT ที่ลองตามลำดับ — รุ่นไหนเลิกให้บริการ จะข้ามไปรุ่นถัดไปเอง */
const OPENAI_FALLBACK_MODELS = ["gpt-4o-mini", "gpt-4.1-mini", "gpt-5-mini"];
let openaiWorking: string | null = null;

async function generateOpenAi(opts: AiOpts, maxTokens: number): Promise<string> {
  const preferred = (opts.only === "openai" && process.env.OPENAI_CHAT_MODEL) || process.env.OPENAI_MODEL;
  const models = [...new Set([preferred, openaiWorking, ...OPENAI_FALLBACK_MODELS].filter((m): m is string => !!m))];
  const errors: string[] = [];
  for (const model of models) {
    const call = (withTemp: boolean) =>
      postJson(
        "https://api.openai.com/v1/chat/completions",
        { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
        {
          model,
          // รุ่นคิดได้ (gpt-5) นับ token ที่ใช้คิดด้วย เลยเผื่อไว้
          max_completion_tokens: /^gpt-5|^o\d/.test(model) ? Math.max(maxTokens, 4000) : maxTokens,
          ...(withTemp ? { temperature: opts.temperature ?? 1 } : {}),
          messages: [
            { role: "system", content: opts.system },
            { role: "user", content: opts.prompt },
          ],
        }
      );
    try {
      let d;
      try {
        d = await call(true);
      } catch (e) {
        // บางรุ่นตั้งอุณหภูมิไม่ได้ → ลองใหม่แบบไม่ส่งค่านั้น
        if (/temperature/i.test(e instanceof Error ? e.message : "")) d = await call(false);
        else throw e;
      }
      const text = String(d?.choices?.[0]?.message?.content || "").trim();
      if (!text) throw new Error("ตอบว่าง");
      openaiWorking = model;
      return text;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      errors.push(`${model}: ${msg.slice(0, 160)}`);
      if (openaiWorking === model) openaiWorking = null;
      // ข้ามไปรุ่นอื่นเฉพาะตอนรุ่นนี้ใช้ไม่ได้ · คีย์ผิด/เงินหมด เปลี่ยนรุ่นก็ไม่ช่วย
      if (!/model|does not exist|not found|deprecated|ตอบว่าง/i.test(msg)) break;
    }
  }
  throw new Error(errors.join(" | "));
}

async function generateWith(provider: AiProvider, opts: AiOpts): Promise<string> {
  const maxTokens = opts.maxTokens ?? 600;

  if (provider === "openai") return generateOpenAi(opts, maxTokens);

  if (provider === "anthropic") {
    const d = await postJson(
      "https://api.anthropic.com/v1/messages",
      { "x-api-key": String(process.env.ANTHROPIC_API_KEY), "anthropic-version": "2023-06-01" },
      {
        model: process.env.ANTHROPIC_MODEL || "claude-haiku-5-5",
        max_tokens: maxTokens,
        system: opts.system,
        messages: [{ role: "user", content: opts.prompt }],
      }
    );
    const text = Array.isArray(d?.content)
      ? d.content.filter((c: { type?: string }) => c.type === "text").map((c: { text?: string }) => c.text || "").join("")
      : "";
    return text.trim();
  }

  return (await generateGemini(opts.system, opts.prompt, maxTokens, opts.temperature ?? 1, opts.fast)).text;
}

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";
/** รุ่นที่ใช้ได้ล่าสุด (จำไว้ในเครื่องเซิร์ฟเวอร์ ไม่ต้องหาใหม่ทุกครั้ง) */
let geminiWorking: string | null = null;

/** ถามรายชื่อรุ่นจาก Google เอง → รุ่น flash ที่เขียนข้อความได้ ใหม่สุดก่อน (Google เลิกรุ่นเก่าบ่อย) */
async function discoverGeminiModels(key: string): Promise<string[]> {
  try {
    const res = await fetch(`${GEMINI_BASE}/models?pageSize=200`, {
      headers: { "x-goog-api-key": key },
      signal: AbortSignal.timeout(10_000),
    });
    const d = await res.json().catch(() => ({}));
    const list: { name?: string; supportedGenerationMethods?: string[] }[] = Array.isArray(d?.models) ? d.models : [];
    const ver = (n: string) => parseFloat(n.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] || "0");
    return list
      .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
      .map((m) => String(m.name || "").replace(/^models\//, ""))
      .filter((n) => /^gemini-[\d.]+-flash/.test(n) && !/image|tts|audio|live|embed|thinking|exp/.test(n))
      .sort((a, b) => {
        // ใหม่สุดก่อน · รุ่นปกติก่อน lite · รุ่นจริงก่อน preview
        const score = (n: string) => ver(n) * 100 - (/lite/.test(n) ? 10 : 0) - (/preview/.test(n) ? 5 : 0);
        return score(b) - score(a);
      })
      .slice(0, 4);
  } catch {
    return [];
  }
}

async function callGemini(
  model: string,
  key: string,
  system: string,
  prompt: string,
  maxTokens: number,
  temperature: number,
  thinkingOff: boolean,
  thinkingLow = false,
  timeoutMs = 25_000
) {
  const d = await postJson(
    `${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent`,
    { "x-goog-api-key": key },
    {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        maxOutputTokens: Math.max(maxTokens, 4096),
        temperature,
        // รุ่น 2.5 ปิดโหมดคิดได้ (ไม่งั้นกิน token จนตอบว่าง) · รุ่นใหม่กว่าไม่ส่งค่านี้ กันโดนปฏิเสธ
        ...(thinkingOff
          ? { thinkingConfig: { thinkingBudget: 0 } }
          : thinkingLow
            ? { thinkingConfig: { thinkingLevel: "low" } }
            : {}),
      },
    },
    timeoutMs
  );
  const parts = d?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts)
    ? parts
        .filter((p: { thought?: boolean }) => !p.thought)
        .map((p: { text?: string }) => p.text || "")
        .join("")
        .trim()
    : "";
  if (!text) {
    throw new Error(`ตอบว่าง (${d?.candidates?.[0]?.finishReason || d?.promptFeedback?.blockReason || "no text"})`);
  }
  return text;
}

/**
 * Gemini — ลองตามลำดับ: GEMINI_MODEL → รุ่นที่ใช้ได้ครั้งก่อน → gemini-flash-latest → รุ่นที่ Google แนะนำในข้อความ error
 * → รุ่น flash ใหม่สุดจากรายชื่อของ Google เอง · Google เลิกรุ่นเก่าเมื่อไหร่ก็ไม่ต้องแก้โค้ด
 */
async function generateGemini(system: string, prompt: string, maxTokens: number, temperature: number, fast = false) {
  const key = String(process.env.GEMINI_API_KEY);
  const tried = new Set<string>();
  const errors: string[] = [];
  const queue = [process.env.GEMINI_MODEL, geminiWorking, "gemini-flash-latest"].filter((m): m is string => !!m);
  let discovered = false;
  // เวลารวมไม่เกิน ~40 วิ (เดิมลอง 5 รุ่น × 25 วิ พนักงานรอนานแล้วยังได้ข้อความสำเร็จรูป)
  const deadline = Date.now() + 40_000;
  let busy = 0;

  while (tried.size < 6) {
    const left = deadline - Date.now();
    if (left < 5_000) {
      errors.push("หมดเวลารอ");
      break;
    }
    let model = queue.shift();
    if (!model && !discovered) {
      discovered = true;
      queue.push(...(await discoverGeminiModels(key)));
      model = queue.shift();
    }
    if (!model) break;
    if (tried.has(model)) continue;
    tried.add(model);
    const thinkingOff = /^gemini-2\.5/.test(model);
    // งานเร็ว (เช่นแปลการ์ด) รุ่นใหม่กว่า 2.5 → ขอคิดน้อย
    const thinkingLow = fast && !thinkingOff;
    try {
      let text: string;
      try {
        text = await callGemini(model, key, system, prompt, maxTokens, temperature, thinkingOff, thinkingLow, Math.min(20_000, left));
      } catch (e) {
        // รุ่นไหนไม่ยอมให้ปิด/ลดโหมดคิด → ลองใหม่แบบไม่ส่งค่านั้น
        if ((thinkingOff || thinkingLow) && /thinking/i.test(e instanceof Error ? e.message : "")) {
          text = await callGemini(model, key, system, prompt, maxTokens, temperature, false, false, Math.min(20_000, deadline - Date.now()));
        } else throw e;
      }
      geminiWorking = model;
      return { text, provider: "gemini" as const };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      errors.push(`${model}: ${msg.slice(0, 160)}`);
      if (geminiWorking === model) geminiWorking = null;
      // คีย์ผิด/โควต้าหมด เปลี่ยนรุ่นก็ไม่ช่วย
      if (/API key|PERMISSION_DENIED|RESOURCE_EXHAUSTED|quota|billing/i.test(msg)) break;
      // Google ไม่ว่างติดกัน 2 รุ่น = ทั้งระบบไม่ว่าง ไม่ต้องรอรุ่นอื่นต่อ
      if (/high demand|overloaded|UNAVAILABLE|timeout|aborted/i.test(msg) && ++busy >= 2) break;
      // Google บอกชื่อรุ่นใหม่มาใน error → ลองรุ่นนั้นถัดไปเลย
      const hint = [...msg.matchAll(/use\s+(?:models\/)?(gemini-[\w.-]*\w)/gi)].map((x) => x[1]).filter((x) => x !== model);
      if (hint.length) queue.unshift(...hint);
    }
  }
  throw new Error(errors.length ? errors.join(" | ") : "Gemini error");
}
