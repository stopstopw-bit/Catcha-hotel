"use client";

import { useEffect, useState } from "react";
import { isChunkLoadError, reloadOnce } from "@/lib/app-health";
import { useL } from "@/components/LocaleProvider";

/**
 * หน้าที่แสดงแทนจอขาว "Application error" เวลาหน้าพัง — ถ้าเป็นเพราะระบบเพิ่งอัปเดต
 * (ไฟล์โค้ดรุ่นเก่าหาย) โหลดหน้าใหม่ให้เองเลย ไม่งั้นมีปุ่ม "ลองอีกครั้ง" / "โหลดหน้าใหม่"
 */
export function ErrorScreen({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [reloading, setReloading] = useState(false);
  const { L } = useL();
  useEffect(() => {
    console.error(error);
    if (isChunkLoadError(error) && reloadOnce()) setReloading(true);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-lg">
        <p className="text-3xl">🐾</p>
        <p className="mt-2 text-base font-bold text-[#4a3426]">
          {reloading ? L("กำลังโหลดเวอร์ชันล่าสุด…", "Loading the latest version…") : L("หน้านี้สะดุดนิดหน่อย", "Something went wrong")}
        </p>
        {!reloading && (
          <>
            <p className="mt-1 text-sm text-[#7a6455]">{L("ข้อมูลที่บันทึกไปแล้วไม่หาย กดลองอีกครั้งได้เลย", "Nothing you saved is lost. Please try again.")}</p>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => reset()}
                className="rounded-xl bg-[#b07a52] py-2.5 text-sm font-bold text-white"
              >
                {L("ลองอีกครั้ง", "Try again")}
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-xl border border-[#d9c6b5] py-2.5 text-sm font-bold text-[#4a3426]"
              >
                🔄 {L("โหลดหน้าใหม่", "Reload page")}
              </button>
            </div>
            {error.digest && <p className="mt-3 text-[10px] text-[#a8968a]">{L("รหัส", "Code")}: {error.digest}</p>}
            {/* ข้อความ error สั้นๆ — แคปหน้าจอส่งมาแล้วรู้เลยว่าพังตรงไหน ไม่ต้องเดา */}
            {!error.digest && error.message && (
              <p className="mt-3 break-words text-[10px] text-[#a8968a]">{String(error.message).slice(0, 160)}</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
