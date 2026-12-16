"use client";

import { useConfig } from "@/components/ConfigProvider";
import {
  clampCustomerSize,
  customerFontHref,
  validCustomerColor,
} from "@/lib/customer-fonts";

/**
 * ใช้ฟอนต์ / ขนาด / สีตัวหนังสือที่ร้านตั้งไว้ (config.customerText) กับหน้าลูกค้าทั้งหมด
 * ไม่ตั้งอะไร = ไม่ใส่อะไรเลย หน้าเหมือนเดิม
 */
export function CustomerTextStyle() {
  const { config } = useConfig();
  const t = config.customerText;
  if (!t) return null;
  const href = customerFontHref(t.font);
  const size = clampCustomerSize(t.size);
  const color = validCustomerColor(t.color);
  const rules: string[] = [];
  if (href && t.font) rules.push(`.customer-app{font-family:"${t.font}","Sukhumvit Set",-apple-system,"Leelawadee UI","Noto Sans Thai",sans-serif}`);
  if (size !== 100) rules.push(`.customer-app .customer-zoom{zoom:${size / 100}}`);
  if (color) rules.push(`.customer-app,.customer-app .text-brown{color:${color}}`);
  if (!href && !rules.length) return null;
  return (
    <>
      {href && (
        <>
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
          <link rel="stylesheet" href={href} />
        </>
      )}
      {rules.length > 0 && <style>{rules.join("\n")}</style>}
    </>
  );
}
