"use client";

import { useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { assignStays, freeUnitsForRange, type BoardBooking, type BoardRoomType } from "@/lib/room-board";

/**
 * ย้ายห้องเองจากผังห้อง — แตะห้องที่มีแมว แล้วเลือกเลขห้องใหม่ (ห้องแบบเดียวกันที่ว่างตลอดช่วงพัก)
 * เลือกเฉพาะบางตัว = แยกห้อง (ตัวที่เหลือปักหมุดห้องเดิมไว้ ไม่ให้ระบบจับกลับมารวม)
 * บันทึก = ปักเลขห้องให้นัด (roomUnit) ระบบไม่ย้ายเองทีหลัง
 */
export function RoomMoveSheet({
  typeId,
  typeName,
  unit,
  cats,
  rooms,
  bookings,
  onClose,
  onEdit,
  onSaved,
  others = [],
}: {
  typeId: string;
  typeName: string;
  unit: number;
  /** แมวที่อยู่ห้องนี้วันนั้น */
  cats: BoardBooking[];
  rooms: BoardRoomType[];
  /** นัดห้องพักทั้งหมดที่ยังไม่ยกเลิก */
  bookings: BoardBooking[];
  onClose: () => void;
  onEdit: () => void;
  onSaved: () => void;
  /** ห้องอื่นแบบเดียวกันที่มีแมวอยู่วันนั้น — แตะเพื่อสลับห้องกันได้ทันที แม้ห้องเต็ม */
  others?: { unit: number; cats: BoardBooking[] }[];
}) {
  // นัดที่ย้ายห้องกลางทางอยู่แล้ว ย้ายจากตรงนี้ไม่ได้ (ต้องแก้ในหน้าแก้ไขนัด)
  const movable = cats.filter((c) => !c.roomSegments?.length);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(movable.map((c) => c.id)));
  const [saving, setSaving] = useState(false);
  const chosen = movable.filter((c) => picked.has(c.id));

  const free = useMemo(() => {
    if (chosen.length === 0) return [];
    const ci = chosen.map((c) => c.checkin || "").filter(Boolean).sort()[0];
    const co = chosen.map((c) => c.checkout || c.checkin || "").sort().pop() || ci;
    if (!ci) return [];
    const ids = new Set(chosen.map((c) => c.id));
    return freeUnitsForRange(rooms, bookings.filter((b) => !ids.has(b.id)), typeId, ci, co).filter((u) => u !== unit);
  }, [chosen, rooms, bookings, typeId, unit]);

  // ── สลับห้อง: แมวที่เลือก ↔ แมวในห้องปลายทาง ──
  const [swapWith, setSwapWith] = useState<number | null>(null);
  const swapTarget = others.find((o) => o.unit === swapWith);
  const swapCats = (swapTarget?.cats || []).filter((c) => !c.roomSegments?.length);
  const swapBlocked = (swapTarget?.cats || []).some((c) => c.roomSegments?.length);
  // หลังสลับ มีห้องชนกับนัดอื่นไหม (เช่น อีกฝั่งพักยาวกว่า ไปทับคนที่จองห้องนั้นไว้ทีหลัง)
  const swapClashes = useMemo(() => {
    if (!swapTarget || chosen.length === 0) return [] as string[];
    const toB = new Set(chosen.map((c) => c.id));
    const toA = new Set(swapCats.map((c) => c.id));
    const next = bookings.map((b) =>
      toB.has(b.id) ? { ...b, roomUnit: swapTarget.unit } : toA.has(b.id) ? { ...b, roomUnit: unit } : b
    );
    const { assign, overflow } = assignStays(rooms, next);
    const out = new Set<string>();
    const check = (group: BoardBooking[], to: number) => {
      const ids = new Set(group.map((g) => g.id));
      for (const g of group) {
        for (const c of next) {
          if (ids.has(c.id) || toA.has(c.id) || toB.has(c.id)) continue;
          if (!(c.checkin || "") || !(g.checkin || "")) continue;
          const overlap = (c.checkin || "") < (g.checkout || g.checkin || "") && (g.checkin || "") < (c.checkout || c.checkin || "");
          if (!overlap) continue;
          const units = assign.get(c.id)?.units || [];
          if (units.some((x) => x.typeId === typeId && x.unit === to)) out.add(`${c.catName} (#${to} ${c.checkin}→${c.checkout})`);
        }
      }
    };
    check(chosen, swapTarget.unit);
    check(swapCats, unit);
    const before = assignStays(rooms, bookings).overflow;
    for (const k of overflow) if (!before.has(k)) out.add(`${next.find((b) => k.startsWith(b.id))?.catName || k} ไม่มีห้อง`);
    return Array.from(out);
  }, [swapTarget, chosen, swapCats, bookings, rooms, unit, typeId]);

  const swap = async () => {
    if (saving || !swapTarget) return;
    setSaving(true);
    try {
      const calls: { id: string; roomUnit: number }[] = [
        ...chosen.map((c) => ({ id: c.id, roomUnit: swapTarget.unit })),
        ...swapCats.map((c) => ({ id: c.id, roomUnit: unit })),
      ];
      // ตัวที่ไม่ได้เลือกในห้องนี้ ปักหมุดห้องเดิมไว้
      const { assign } = assignStays(rooms, bookings);
      for (const c of cats.filter((c) => !picked.has(c.id) && !c.roomUnit && !c.roomSegments?.length)) {
        const cur = assign.get(c.id)?.units[0];
        if (cur && cur.typeId === typeId) calls.push({ id: c.id, roomUnit: cur.unit });
      }
      const ok = await Promise.all(
        calls.map((x) =>
          fetch("/api/bookings", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: x.id, action: "update", roomUnit: x.roomUnit }),
          }).then((r) => r.ok)
        )
      );
      if (ok.every(Boolean)) onSaved();
      else alert("สลับห้องบางตัวไม่สำเร็จ ลองอีกครั้ง");
    } finally {
      setSaving(false);
    }
  };

  const move = async (to: number) => {
    if (saving) return;
    setSaving(true);
    try {
      const calls: { id: string; roomUnit: number }[] = chosen.map((c) => ({ id: c.id, roomUnit: to }));
      // ตัวที่ไม่ได้ย้าย ปักหมุดห้องเดิมไว้ ไม่งั้นผังห้องจะจับไปอยู่กับตัวที่ย้ายไป
      const stay = cats.filter((c) => !picked.has(c.id) && !c.roomUnit && !c.roomSegments?.length);
      if (stay.length > 0) {
        const { assign } = assignStays(rooms, bookings);
        for (const c of stay) {
          const cur = assign.get(c.id)?.units[0];
          if (cur && cur.typeId === typeId) calls.push({ id: c.id, roomUnit: cur.unit });
        }
      }
      const ok = await Promise.all(
        calls.map((x) =>
          fetch("/api/bookings", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: x.id, action: "update", roomUnit: x.roomUnit }),
          }).then((r) => r.ok)
        )
      );
      if (ok.every(Boolean)) onSaved();
      else alert("ย้ายห้องบางตัวไม่สำเร็จ ลองอีกครั้ง");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-catcha-chocolate/40 backdrop-blur-[2px] sm:items-center sm:p-4" onClick={onClose}>
      <div
        className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-card p-5 pb-8 shadow-xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <p className="text-base font-extrabold text-catcha-chocolate">
            ย้ายห้อง · {typeName} #{unit}
          </p>
          <button type="button" onClick={onClose} aria-label="ปิด" className="rounded-full p-2 text-brown-soft hover:bg-paper">
            <Icon name="x" size={18} />
          </button>
        </div>

        {movable.length > 1 && <p className="mb-1.5 text-xs font-bold text-brown-soft">ย้ายตัวไหน (เลือกบางตัว = แยกห้อง)</p>}
        <div className="mb-3 flex flex-wrap gap-1.5">
          {movable.map((c) => {
            const on = picked.has(c.id);
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={on}
                disabled={movable.length === 1}
                onClick={() =>
                  setPicked((s) => {
                    const n = new Set(s);
                    if (n.has(c.id)) n.delete(c.id);
                    else n.add(c.id);
                    return n;
                  })
                }
                className={`flex min-h-[40px] items-center gap-1 rounded-full px-3.5 text-xs font-bold ${
                  on ? "bg-catcha-chocolate text-card" : "bg-card text-brown-soft ring-1 ring-catcha-line"
                }`}
              >
                {on && <Icon name="check" size={14} />}
                {c.catName}
                <span className="font-normal opacity-70">· ถึง {c.checkout || "-"}</span>
              </button>
            );
          })}
        </div>
        {cats.length > movable.length && (
          <p className="mb-3 text-[11px] text-brown-faint">
            {cats.filter((c) => c.roomSegments?.length).map((c) => c.catName).join(", ")} ย้ายห้องกลางทางอยู่ แก้ได้ในหน้าแก้ไขนัด
          </p>
        )}

        <p className="mb-1.5 text-xs font-bold text-brown-soft">ไปห้อง (ว่างตลอดช่วงพัก)</p>
        {chosen.length === 0 ? (
          <p className="text-xs text-brown-faint">เลือกแมวที่จะย้ายก่อน</p>
        ) : free.length === 0 ? (
          <p className="rounded-xl bg-paper px-3 py-2 text-xs text-brown-soft">ไม่มี {typeName} ห้องอื่นที่ว่างตลอดช่วงนี้ ลองย้ายแมวตัวอื่นออกก่อน หรือเปลี่ยนประเภทห้องในหน้าแก้ไขนัด</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {free.map((u) => (
              <button
                key={u}
                type="button"
                disabled={saving}
                onClick={() => move(u)}
                className="min-h-[44px] min-w-[64px] rounded-full bg-honey/30 px-4 text-sm font-extrabold text-catcha-chocolate ring-1 ring-honey hover:bg-honey/50 disabled:opacity-50"
              >
                #{u}
              </button>
            ))}
          </div>
        )}

        {others.length > 0 && chosen.length > 0 && (
          <div className="mt-4">
            <p className="mb-1.5 text-xs font-bold text-brown-soft">หรือสลับกับห้องที่มีแมวอยู่ (ห้องเต็มก็สลับได้)</p>
            <div className="flex flex-wrap gap-1.5">
              {others.map((o) => (
                <button
                  key={o.unit}
                  type="button"
                  disabled={saving}
                  aria-pressed={swapWith === o.unit}
                  onClick={() => setSwapWith(swapWith === o.unit ? null : o.unit)}
                  className={`flex min-h-[44px] items-center gap-1 rounded-full px-3.5 text-xs font-bold ${
                    swapWith === o.unit
                      ? "bg-catcha-chocolate text-card"
                      : "bg-card text-brown-soft ring-1 ring-catcha-line hover:bg-honey/20"
                  }`}
                >
                  <Icon name="bed" size={14} />#{o.unit} · {o.cats.map((c) => c.catName).join(", ")}
                </button>
              ))}
            </div>
            {swapTarget && (
              <div className="mt-3 rounded-xl bg-paper p-3 text-xs text-brown">
                {swapBlocked ? (
                  <p className="text-brown-soft">แมวในห้อง #{swapTarget.unit} ย้ายห้องกลางทางอยู่ สลับจากตรงนี้ไม่ได้ แก้ในหน้าแก้ไขนัด</p>
                ) : (
                  <>
                    <p>
                      <b>{chosen.map((c) => c.catName).join(", ")}</b> → #{swapTarget.unit}
                    </p>
                    <p>
                      <b>{swapCats.map((c) => c.catName).join(", ")}</b> → #{unit}
                    </p>
                    <p className="mt-1 text-[11px] text-brown-faint">ย้ายทั้งช่วงพักของแต่ละบ้าน</p>
                    {swapClashes.length > 0 && (
                      <p className="mt-2 rounded-lg bg-red-50 px-2 py-1.5 font-bold text-red-700">
                        สลับแล้วจะชนกับ: {swapClashes.join(" · ")} — สลับได้ แต่ต้องย้ายตัวที่ชนต่อ
                      </p>
                    )}
                    <button
                      type="button"
                      disabled={saving}
                      onClick={swap}
                      className="mt-2 h-11 w-full rounded-full bg-catcha-chocolate text-sm font-extrabold text-card disabled:opacity-50"
                    >
                      {saving ? "กำลังสลับ..." : `สลับ #${unit} ↔ #${swapTarget.unit}`}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={onEdit}
          className="mt-5 flex h-11 w-full items-center justify-center gap-1.5 rounded-full text-sm font-bold text-brown-soft ring-1 ring-catcha-line hover:bg-paper"
        >
          <Icon name="edit" size={15} />
          เปิดหน้าแก้ไขนัด
        </button>
      </div>
    </div>
  );
}
