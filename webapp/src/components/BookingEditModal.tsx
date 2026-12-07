"use client";

import { useEffect, useMemo, useState } from "react";
import type { Booking } from "@/lib/business";
import { relevantAutoMessageTopics } from "@/lib/auto-messages";
import { savedPopup } from "@/components/Toast";
import { Icon } from "@/components/Icon";
import { GroomClashNote, confirmClashes, useGroomClashes } from "@/components/GroomClashNote";
import { Segmented } from "@/components/ui";
import { TransportPicker } from "@/components/TransportPicker";
import type { BookingTransport } from "@/lib/transport";
import { isUnknownCat, pickableCatNames } from "@/lib/unknown-cat";
import { GROOM_PROGRAMS, type GroomProgram } from "@/lib/grooming-prices";
import { assignStays, freeUnitsForRange, linkedUnitChoices, turnoverUnitsForRange, turnoverLabel, roomCapacity, compositionOf, type BoardBooking, type RoomClosure } from "@/lib/room-board";
import { RoomMovesEditor } from "@/components/RoomMovesEditor";
import type { RoomSegment } from "@/lib/room-segments";
import { useConfig } from "@/components/ConfigProvider";
import { cardOn } from "@/lib/features";

export type EditableBooking = Booking & {
  lineUserId?: string;
  customerId?: string;
  room?: string;
  checkin?: string;
  notes?: string;
  /** หัวข้อข้อความอัตโนมัติที่นัดนี้ปิดไว้ */
  autoOff?: string[];
  /** โปรแกรมอาบน้ำที่เลือกไว้ (id ของ GROOM_PROGRAMS) */
  groomProgram?: string;
  /** ห้องจริงที่ปักหมุดไว้ (เลข 1..จำนวนห้องของ room ประเภทนี้) */
  roomUnit?: number;
  /** ลูกค้ากดยอมรับข้อตกลงก่อนเข้าพักเมื่อไหร่ */
  consentAcceptedAt?: string;
  /** โน้ตดูแลเพิ่มเติมที่ลูกค้าพิมพ์มาตอนเซ็นยอมรับ */
  careNote?: string;
  /** ลายเซ็นที่เซ็นไว้ (URL รูป) */
  consentSignature?: string;
  /** ภาพสมุดวัคซีนที่แนบตอนยอมรับข้อตกลง */
  vaccinePhotoUrl?: string;
  /** ลูกค้าติ๊กยืนยันว่าหยดยาเห็บหมัดมาแล้ว — หลักฐานถ้าพบเห็บหมัดตอนเข้าพัก */
  fleaTickTreated?: boolean;
  /** เวลาที่เจ้าของแจ้งว่าจะมาส่งน้อง */
  arrivalTime?: string;
  /** เวลาที่เจ้าของแจ้งว่าจะมารับน้อง */
  pickupTime?: string;
  /** บริการรับ-ส่ง (ดู transport.ts) */
  transport?: BookingTransport;
  /** ย้ายห้องกลางทาง (ดู room-segments.ts) */
  roomSegments?: RoomSegment[];
};

function EditField({
  label,
  name,
  type = "text",
  defaultValue,
  required,
  textarea,
  onChange,
}: {
  label: string;
  name: string;
  type?: string;
  defaultValue?: string;
  required?: boolean;
  textarea?: boolean;
  onChange?: (v: string) => void;
}) {
  const cls =
    "mt-1 min-h-[44px] w-full rounded-catcha-sm border border-catcha-line bg-paper px-3 py-2.5 text-sm text-brown";
  return (
    <label className="block text-xs font-bold text-brown-soft">
      {label}
      {textarea ? (
        <textarea
          name={name}
          defaultValue={defaultValue}
          className={cls}
          rows={2}
          onChange={onChange ? (e) => onChange(e.target.value) : undefined}
        />
      ) : (
        <input
          name={name}
          type={type}
          defaultValue={defaultValue}
          required={required}
          className={cls}
          onChange={onChange ? (e) => onChange(e.target.value) : undefined}
        />
      )}
    </label>
  );
}

export function BookingEditModal({
  booking,
  siblings = [],
  rooms,
  groomSlots,
  groomPrograms = GROOM_PROGRAMS,
  roomBookings = [],
  customerId,
  customerCats,
  takenCatNames,
  onClose,
  onSaved,
}: {
  booking: EditableBooking;
  /** นัดอื่นในบ้านเดียวกัน นัดเดียวกัน (ไม่รวมตัวที่กำลังแก้) — ไว้เสนอเลื่อนวันให้ทั้งหมดทีเดียว */
  siblings?: { id: string; catName: string }[];
  rooms: { id: string; name: string; size: string; price: number; count?: number; cats?: { th: string }; extra?: { th: string }; closures?: RoomClosure[] }[];
  groomSlots: string[];
  groomPrograms?: GroomProgram[];
  /** นัดห้องพักทั้งหมดที่ยังไม่ยกเลิก — ไว้คำนวณว่าห้องไหนว่างจริงตอนเลือกเลขห้อง */
  roomBookings?: BoardBooking[];
  /** ลูกค้าเจ้าของนัด — ไว้ดึงรายชื่อแมวที่บันทึกไว้มาให้เลือก (ถ้าไม่ส่ง customerCats มา) */
  customerId?: string;
  /** ชื่อแมวที่ลูกค้าบันทึกไว้ — แตะเลือกแทนการพิมพ์ชื่อใหม่ */
  customerCats?: string[];
  /** ชื่อแมวที่อยู่ในนัดเดียวกันแล้ว (ค่าเริ่มต้น = siblings) — ไม่ให้เลือกซ้ำ */
  takenCatNames?: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { config: siteConfig } = useConfig();
  const [service, setService] = useState<"groom" | "room">(
    booking.service || (booking.roomType || booking.checkin ? "room" : "groom")
  );
  const [saving, setSaving] = useState(false);
  const [catName, setCatName] = useState(booking.catName);
  const [savedCats, setSavedCats] = useState<string[]>(customerCats || []);
  useEffect(() => {
    if (customerCats || !customerId) return;
    let alive = true;
    fetch(`/api/customers?id=${encodeURIComponent(customerId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const cats = d?.customer?.cats as { name?: string }[] | undefined;
        if (alive && cats) setSavedCats(cats.map((c) => String(c.name || "")).filter(Boolean));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [customerId, customerCats]);
  const catChoices = pickableCatNames(savedCats, takenCatNames ?? siblings.map((s) => s.catName));
  const placeholderCat = isUnknownCat(booking.catName);
  const [roomSel, setRoomSel] = useState(booking.room || booking.roomType || "");
  const [checkinSel, setCheckinSel] = useState(booking.checkin || booking.date || "");
  const [checkoutSel, setCheckoutSel] = useState(booking.checkout || "");
  // เวลามาส่ง/มารับ — ใช้เช็คว่าลงคิวต่อกับนัดอื่นในห้องเดียวกันวันเดียวกันได้ไหม
  const [arrivalSel, setArrivalSel] = useState(booking.arrivalTime || "");
  const [pickupSel, setPickupSel] = useState(booking.pickupTime || "");
  const [roomUnit, setRoomUnit] = useState<number | null>(booking.roomUnit ?? null);
  // ย้ายห้องกลางทาง — ส่งไปบันทึกเฉพาะตอนแก้จริง (ไม่งั้นเลื่อนวันแล้ววันย้ายเดิมจะทับที่ระบบขยับให้)
  const [roomMoves, setRoomMoves] = useState<RoomSegment[]>(booking.roomSegments || []);
  const [movesTouched, setMovesTouched] = useState(false);
  const firstOut = roomMoves.find((m) => m.from > checkinSel && (!checkoutSel || m.from < checkoutSel))?.from;
  /** นัดอื่นของร้าน ไม่รวมตัวนี้และน้องในบ้านเดียวกัน — ไว้คิดห้องว่างของช่วงย้ายห้อง */
  const otherStays = useMemo(() => {
    const own = new Set([booking.id, ...siblings.map((s) => s.id)]);
    return roomBookings.filter((b) => !own.has(b.id));
  }, [roomBookings, siblings, booking.id]);
  // เช็กคิวอาบน้ำชนเฉพาะตอนย้ายวัน/เวลา — นัดเดิมไม่ต้องเตือนซ้ำทุกครั้งที่แก้อย่างอื่น
  const [groomDate, setGroomDate] = useState(booking.date || "");
  const [groomTime, setGroomTime] = useState(booking.time || "12:30");
  const timeChanged = groomDate !== (booking.date || "") || groomTime !== (booking.time || "12:30");
  const clashes = useGroomClashes(service === "groom" && timeChanged ? groomDate : "", groomTime, [booking.id]);

  const boardRooms = useMemo(
    () => rooms.map((r) => ({ id: r.id, name: r.name, count: r.count || 0, maxCats: roomCapacity(r), closures: r.closures })),
    [rooms]
  );
  const freeUnits = useMemo(() => {
    if (!roomSel || !checkinSel || compositionOf(roomSel)) return [];
    return freeUnitsForRange(
      boardRooms,
      roomBookings,
      roomSel,
      checkinSel,
      firstOut || checkoutSel || checkinSel,
      booking.id,
      { inTime: arrivalSel, outTime: firstOut ? undefined : pickupSel }
    );
  }, [boardRooms, roomBookings, roomSel, checkinSel, checkoutSel, firstOut, booking.id, arrivalSel, pickupSel]);
  // ห้องเชื่อม (Duo/Cat Tower) — ร้านเลือกชุดห้องเองได้ ไม่เลือก = ระบบจัดให้
  const linkedChoices = useMemo(() => {
    if (!roomSel || !checkinSel || !compositionOf(roomSel)) return [];
    return linkedUnitChoices(boardRooms, roomBookings, roomSel, checkinSel, firstOut || checkoutSel || checkinSel, [
      booking.id,
      ...siblings.map((s) => s.id),
    ]);
  }, [boardRooms, roomBookings, roomSel, checkinSel, checkoutSel, firstOut, booking.id, siblings]);
  // ห้องที่มีบ้านอื่นออกวันที่เข้า / เข้าวันที่ออก — เลือกได้ แต่ต้องรับต่อวันเดียวกัน
  const turn = useMemo(() => {
    if (!roomSel || !checkinSel || compositionOf(roomSel)) return new Map<number, string>();
    return turnoverUnitsForRange(boardRooms, roomBookings, roomSel, checkinSel, firstOut || checkoutSel || checkinSel, booking.id, {
      inTime: arrivalSel,
      outTime: firstOut ? undefined : pickupSel,
    });
  }, [boardRooms, roomBookings, roomSel, checkinSel, checkoutSel, firstOut, booking.id, arrivalSel, pickupSel]);

  // เปลี่ยนห้อง/วัน แล้วเลขที่เคยเลือกไว้ไม่ว่างแล้ว → หาเลขห้องว่างอื่นให้แทน
  // ห้ามปล่อยว่าง: นัดที่ปักเลขห้องไว้คือนัดที่ "จองแยกห้อง" ถ้าถอนหมุด ผังห้องจะจับไปรวมกับแมวบ้านเดียวกัน
  // (เจ้าของเจอ 2026-12-02: จอง 2 ห้อง เลื่อนวันไปมาแล้วโดนรวมเป็นห้องเดียว)
  // ไม่มีห้องว่างอื่นเลย → คงเลขเดิมไว้ ให้ผังห้องเตือนชนเห็นๆ ดีกว่าแอบรวมห้อง
  const siblingUnits = useMemo(() => {
    const ids = new Set(siblings.map((s) => s.id));
    return new Set(
      roomBookings
        .filter((b) => ids.has(b.id) && (b.room || "") === roomSel && b.roomUnit)
        .map((b) => b.roomUnit as number)
    );
  }, [roomBookings, siblings, roomSel]);
  const roomsLoaded = boardRooms.some((r) => r.id === roomSel);
  useEffect(() => {
    // ห้องที่น้องในบ้านอยู่ด้วยกัน (จองห้องเดียวกัน) ไม่นับว่าไม่ว่าง — ห้ามแยกออกเอง
    if (roomUnit == null || !roomsLoaded || freeUnits.includes(roomUnit) || siblingUnits.has(roomUnit)) return;
    const alt = freeUnits.find((u) => !siblingUnits.has(u));
    if (alt != null) setRoomUnit(alt);
  }, [freeUnits, roomUnit, roomsLoaded, siblingUnits]);
  // ค่าเริ่มต้นติ๊กไว้เลย — ปกติเจ้าของเลื่อนนัด ก็อยากเลื่อนให้ครบทุกตัวในบ้านอยู่แล้ว
  const [applyToSiblings, setApplyToSiblings] = useState(true);
  // ปิดข้อความอัตโนมัติเฉพาะนัดนี้ (คนละเรื่องกับปิดทั้งร้านในหน้าตั้งค่า)
  const [autoOff, setAutoOff] = useState<string[]>(booking.autoOff || []);
  const toggleAuto = (id: string) =>
    setAutoOff((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  // รับ/ส่งเอง แยกกัน — บางคนให้ร้านรับอย่างเดียว หรือส่งอย่างเดียวก็ได้
  // รับ = ร้านไปรับน้องจากบ้าน ไม่ต้องถามเวลาเช็คอิน, ส่ง = ร้านไปส่งน้องกลับบ้าน ไม่ต้องถามเวลาเช็คเอาท์
  // นัดเก่าที่ติ๊ก "ร้านไปรับ/ส่ง" ไว้ก่อนมีช่องรับ-ส่ง เก็บเป็นการปิดข้อความถามเวลา — อ่านมาเป็นค่าเริ่มต้น
  const [transport, setTransport] = useState<BookingTransport>(
    booking.transport || {
      pickup: booking.service === "room" && (booking.autoOff || []).includes("checkin"),
      dropoff: booking.service === "room" && (booking.autoOff || []).includes("checkout"),
    }
  );
  const changeTransport = (t: BookingTransport) => {
    // ฝากพัก: ร้านไปรับ = ไม่ต้องถามเวลาเช็คอิน, ร้านไปส่ง = ไม่ต้องถามเวลาเช็คเอาท์
    if (service === "room") {
      const sync = (prev: string[], topic: string, on: boolean) =>
        on ? Array.from(new Set([...prev, topic])) : prev.filter((x) => x !== topic);
      if (!!t.pickup !== !!transport.pickup) setAutoOff((p) => sync(p, "checkin", !!t.pickup));
      if (!!t.dropoff !== !!transport.dropoff) setAutoOff((p) => sync(p, "checkout", !!t.dropoff));
    }
    setTransport(t);
  };
  const transportPayload = transport.pickup || transport.dropoff ? transport : null;

  // เพิ่มอาบน้ำทีหลัง (ห้องพักที่จองไว้แล้ว) — สร้างนัดอาบน้ำในช่วงพัก = รวมเป็นนัดเดียว บิลเดียวกับการเข้าพัก
  // นัดอาบน้ำที่กดเปลี่ยนกลับเป็นห้องพัก ก็ให้กล่องอาบน้ำขึ้นเลย ไม่ต้องบันทึกสองรอบ
  const isStay = service === "room";
  const stayCats = useMemo(
    () => [booking.catName, ...siblings.map((s) => s.catName)].filter((n, i, a) => n && a.indexOf(n) === i),
    [booking.catName, siblings]
  );
  /** นัดอาบน้ำที่มีอยู่แล้วในช่วงพัก (ตัวไหนมีแล้ว ไม่ต้องสร้างซ้ำ) */
  const bathsInStay = useMemo(() => {
    const who = booking.customerId || customerId || booking.customerName;
    // ช่วงพักเดิม + ช่วงที่กำลังเลือก — เลื่อนวันพักแล้วอาบน้ำเดิมยังโผล่ให้แก้วันตามได้
    const origIn = (booking.checkin || booking.date || "").slice(0, 10);
    const origOut = (booking.checkout || booking.checkin || booking.date || "").slice(0, 10);
    const selIn = (checkinSel || "").slice(0, 10);
    const selOut = (checkoutSel || checkinSel || "").slice(0, 10);
    const from = [origIn, selIn].filter(Boolean).sort()[0] || "";
    const to = [origOut, selOut].filter(Boolean).sort().pop() || "";
    return (roomBookings as (BoardBooking & { date?: string; time?: string })[]).filter((b) => {
      const d = (b.date || "").slice(0, 10);
      return (
        b.service === "groom" &&
        b.id !== booking.id &&
        b.status !== "cancelled" &&
        (b.customerId || b.customerName) === who &&
        stayCats.includes(b.catName) &&
        !!d && d >= from && d <= to
      );
    });
  }, [roomBookings, booking.id, booking.customerId, booking.customerName, customerId, booking.checkin, booking.checkout, booking.date, checkinSel, checkoutSel, stayCats]);
  /** แก้วัน/เวลาอาบน้ำที่จองไว้แล้วในช่วงพัก (id → ค่าใหม่) · ยังไม่แตะ = วันอาบตามวันเข้า/ออกที่เลื่อน */
  const [bathEdits, setBathEdits] = useState<Record<string, { date: string; time: string }>>({});
  const bathValue = (b: { id: string; date?: string; time?: string }) => {
    const e = bathEdits[b.id];
    if (e) return e;
    const d = (b.date || "").slice(0, 10);
    const origIn = (booking.checkin || booking.date || "").slice(0, 10);
    const origOut = (booking.checkout || "").slice(0, 10);
    // อาบวันออกเดิม → เลื่อนวันออกแล้วตามไปด้วย · อาบวันเข้าเดิม → ตามวันเข้า
    const date =
      origOut && d === origOut && checkoutSel ? checkoutSel.slice(0, 10)
      : origIn && d === origIn && checkinSel ? checkinSel.slice(0, 10)
      : d;
    return { date, time: b.time || "" };
  };
  const editBath = (b: { id: string; date?: string; time?: string }, patch: Partial<{ date: string; time: string }>) =>
    setBathEdits((p) => ({ ...p, [b.id]: { ...bathValue(b), ...patch } }));
  const bathChanges = bathsInStay
    .map((b) => ({ b, v: bathValue(b) }))
    .filter(({ b, v }) => v.date && (v.date !== (b.date || "").slice(0, 10) || v.time !== (b.time || "")));
  const catsNeedBath = stayCats.filter((n) => !bathsInStay.some((b) => b.catName === n));
  const [addBath, setAddBath] = useState(false);
  const [bathCats, setBathCats] = useState<string[]>([]);
  // ตัวที่ยังไม่มีอาบน้ำเลือกไว้ก่อน · ทุกตัวมีแล้ว (อยากอาบอีกรอบ) → เลือกทุกตัวไว้ให้ กดเอาออกได้
  useEffect(
    () => setBathCats(catsNeedBath.length ? catsNeedBath : stayCats),
    [catsNeedBath.join("|"), stayCats.join("|")] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const [bathDate, setBathDate] = useState(booking.checkout || "");
  const [bathDateTouched, setBathDateTouched] = useState(false);
  // วันอาบตั้งต้น = วันออก (อาบก่อนกลับบ้าน) — เลื่อนวันออกแล้วตามไปด้วยจนกว่าจะแก้เอง
  useEffect(() => {
    if (!bathDateTouched) setBathDate(checkoutSel || checkinSel);
  }, [checkoutSel, checkinSel, bathDateTouched]);
  const [bathTime, setBathTime] = useState("12:30");
  const [bathProgram, setBathProgram] = useState("");
  const withBath = isStay && addBath && bathCats.length > 0;
  const bathClashes = useGroomClashes(withBath ? bathDate : "", bathTime);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (service === "groom" && !confirmClashes(clashes)) return;
    if (withBath) {
      if (!bathDate || !bathTime) {
        alert("ใส่วันและเวลาอาบน้ำด้วยนะ (หรือปิด “เพิ่มอาบน้ำ”)");
        return;
      }
      const inStay = bathDate >= checkinSel && bathDate <= (checkoutSel || checkinSel);
      if (!inStay && !confirm("วันอาบน้ำอยู่นอกช่วงเข้าพัก — จะกลายเป็นนัดอาบน้ำแยก ไม่รวมบิลเดียวกับห้องพัก บันทึกต่อไหม?")) return;
      if (!confirmClashes(bathClashes)) return;
    }
    if (isStay && bathChanges.length) {
      const outside = bathChanges.some(
        ({ v }) => v.date < checkinSel.slice(0, 10) || v.date > (checkoutSel || checkinSel).slice(0, 10)
      );
      if (outside && !confirm("วันอาบน้ำอยู่นอกช่วงเข้าพัก — จะกลายเป็นนัดอาบน้ำแยก ไม่รวมบิลเดียวกับห้องพัก บันทึกต่อไหม?")) return;
    }
    setSaving(true);
    const payload =
      service === "groom"
        ? {
            action: "update",
            customerName: String(fd.get("customer") || ""),
            catName: String(fd.get("cat") || ""),
            service: "groom" as const,
            date: String(fd.get("date") || ""),
            time: String(fd.get("time") || "") || undefined,
            groomProgram: String(fd.get("groomProgram") || "") || undefined,
            notes: String(fd.get("notes") || "") || undefined,
            arrivalTime: String(fd.get("arrivalTime") || "") || undefined,
            transport: transportPayload,
            autoOff,
          }
        : {
            action: "update",
            customerName: String(fd.get("customer") || ""),
            catName: String(fd.get("cat") || ""),
            service: "room" as const,
            room: String(fd.get("room") || "") || undefined,
            // ส่ง 0 เสมอเวลาไม่ได้ปักหมุด (ไม่ใช่ปล่อยว่าง) กันเคสอยากถอนหมุดที่เคยตั้งไว้ไม่ได้ผล
            roomUnit: fd.get("roomUnit") ? Number(fd.get("roomUnit")) || 0 : 0,
            checkin: String(fd.get("checkin") || ""),
            checkout: String(fd.get("checkout") || ""),
            date: String(fd.get("checkin") || ""),
            notes: String(fd.get("notes") || "") || undefined,
            arrivalTime: String(fd.get("arrivalTime") || "") || undefined,
            pickupTime: String(fd.get("pickupTime") || "") || undefined,
            transport: transportPayload,
            autoOff,
          };

    // 1) เลื่อนวัน/ต่อคืนก่อน — ทำฝั่งเซิร์ฟเวอร์ทีเดียวทั้งบ้าน และปรับบิลให้ตรงจำนวนคืน
    //    (ต้องทำก่อนแก้ข้อมูลอื่น เพราะเซิร์ฟเวอร์หาน้องตัวอื่นในบ้านจากวันที่เดิม)
    const datePatch =
      service === "groom"
        ? { date: String(fd.get("date") || ""), time: String(fd.get("time") || "") }
        : {
            checkin: String(fd.get("checkin") || ""),
            checkout: String(fd.get("checkout") || ""),
            date: String(fd.get("checkin") || ""),
          };
    const moved = await fetch("/api/bookings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: booking.id,
        action: "reschedule",
        applyToGroup: applyToSiblings,
        ...datePatch,
      }),
    });
    const movedData = await moved.json().catch(() => ({}));
    if (!moved.ok) {
      setSaving(false);
      alert(
        movedData.error === "checkout_before_checkin"
          ? "วันออกต้องหลังวันเข้าพักนะ"
          : "เลื่อนวันไม่สำเร็จ"
      );
      return;
    }

    // 2) ข้อมูลอื่นของตัวนี้ (ชื่อ ห้อง โน้ต เวลา ฯลฯ)
    const res = await fetch("/api/bookings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: booking.id, ...payload }),
    });

    if (!res.ok) {
      setSaving(false);
      alert("บันทึกไม่สำเร็จ");
      return;
    }

    // 2.5) แยกห้อง — ตัวนี้ปักเลขห้องไว้ แต่น้องในบ้านที่ห้องแบบเดียวกันยังให้ระบบจัดเอง
    //      ผังห้องจะจับน้องตัวนั้นมาอยู่ห้องเดียวกับตัวนี้ → ปักหมุดน้องไว้ที่ห้องเดิมของมันด้วย ถึงจะแยกกันจริง
    const datesSame =
      String(fd.get("checkin") || "") === (booking.checkin || booking.date || "") &&
      String(fd.get("checkout") || "") === (booking.checkout || "");
    if (service === "room" && roomUnit != null && datesSame && payload.room && !compositionOf(payload.room)) {
      const { assign } = assignStays(boardRooms, roomBookings);
      const sibIds = new Set(siblings.map((x) => x.id));
      for (const sb of roomBookings) {
        if (!sibIds.has(sb.id) || sb.roomUnit || (sb.room || "") !== payload.room || sb.roomSegments?.length) continue;
        const cur = assign.get(sb.id)?.units[0]?.unit;
        if (!cur || cur === roomUnit) continue;
        await fetch("/api/bookings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: sb.id, action: "update", roomUnit: cur }),
        });
      }
    }

    // 2.6) ห้องเชื่อม — เลือกชุดห้องแล้ว น้องในบ้านที่จองห้องเชื่อมเดียวกันต้องอยู่ชุดเดียวกันด้วย
    if (service === "room" && payload.room && compositionOf(payload.room)) {
      const unit = Number(payload.roomUnit) || 0;
      const sibIds = new Set(siblings.map((x) => x.id));
      for (const sb of roomBookings) {
        if (!sibIds.has(sb.id) || (sb.room || "") !== payload.room || (sb.roomUnit || 0) === unit) continue;
        await fetch("/api/bookings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: sb.id, action: "update", roomUnit: unit }),
        });
      }
    }

    // 3) ย้ายห้องกลางทาง — น้องในบ้านที่อยู่ห้องเดียวกัน (ช่วงห้องเดิมเหมือนกัน) ย้ายไปด้วยกัน
    if (service === "room" && movesTouched) {
      const sameRoom = (b?: { room?: string; roomSegments?: RoomSegment[] }) =>
        !!b &&
        (b.room || "") === (booking.room || booking.roomType || "") &&
        JSON.stringify(b.roomSegments || []) === JSON.stringify(booking.roomSegments || []);
      const mates = applyToSiblings
        ? siblings.filter((s) => sameRoom(roomBookings.find((b) => b.id === s.id)))
        : [];
      for (const id of [booking.id, ...mates.map((m) => m.id)]) {
        await fetch("/api/bookings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id,
            action: "update",
            roomSegments: roomMoves,
            ...(id === booking.id ? {} : { room: payload.room }),
          }),
        });
      }
    }

    // 3.5) แก้วัน/เวลาอาบน้ำที่จองไว้แล้ว — เลื่อนทีละนัด (นัดอาบน้ำยังอยู่ในช่วงพัก = นัดเดียว บิลเดียวเหมือนเดิม)
    let bathMoved = 0;
    if (isStay) {
      for (const { b, v } of bathChanges) {
        const r = await fetch("/api/bookings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: b.id, action: "reschedule", applyToGroup: false, date: v.date, time: v.time }),
        });
        if (r.ok) bathMoved += 1;
      }
    }

    // 4) เพิ่มอาบน้ำทีหลัง — นัดอาบน้ำในช่วงพัก ระบบนับเป็นนัดเดียว บิลเดียวกับการเข้าพัก
    let bathAdded = 0;
    if (withBath) {
      for (const cat of bathCats) {
        const r = await fetch("/api/bookings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            customerId: booking.customerId || customerId || undefined,
            customerName: String(fd.get("customer") || booking.customerName),
            lineUserId: booking.lineUserId || undefined,
            service: "groom",
            date: bathDate,
            time: bathTime,
            groomProgram: bathProgram || undefined,
            // ตัวที่กำลังแก้อาจเพิ่งเปลี่ยนชื่อในฟอร์มนี้ — ใช้ชื่อใหม่
            catName: cat === booking.catName ? String(fd.get("cat") || cat) : cat,
          }),
        });
        if (r.ok) bathAdded += 1;
      }
    }

    const count = Number(movedData.movedCount) || 1;
    const inv = movedData.invoice as
      | { kind: "none" }
      | { kind: "updated" | "created_extra"; nights: number; total: number }
      | { kind: "warn"; message: string }
      | undefined;
    // ปุ่มบันทึกอยู่ท้ายฟอร์มยาว — แจ้งผลเป็นป๊อปอัปกลางจอ รวมรายละเอียดไว้ในใบเดียว
    const lines: string[] = [];
    if (count > 1) lines.push(`เลื่อนให้ทั้งบ้านแล้ว (${count} ตัว)`);
    if (inv?.kind === "updated") {
      lines.push(`แก้บิลเดิมเป็น ${inv.nights} คืน · ${inv.total.toLocaleString()} บาท`);
    } else if (inv?.kind === "created_extra") {
      lines.push(`บิลเดิมปิดไปแล้ว — ออกบิลพักต่อ ${inv.nights} คืน · ${inv.total.toLocaleString()} บาท ไว้ในหน้าบิล`);
    }
    if (bathChanges.length) {
      lines.push(
        bathMoved === bathChanges.length
          ? `แก้วัน/เวลาอาบน้ำแล้ว ${bathMoved} ตัว`
          : `แก้วันอาบน้ำได้ ${bathMoved}/${bathChanges.length} ตัว — ลองอีกครั้ง`
      );
    }
    if (withBath) {
      lines.push(
        bathAdded === bathCats.length
          ? `เพิ่มอาบน้ำ ${bathAdded} ตัว · ${bathDate} ${bathTime}`
          : `เพิ่มอาบน้ำได้ ${bathAdded}/${bathCats.length} ตัว — ลองเพิ่มตัวที่เหลืออีกครั้ง`
      );
      if (bathAdded > 0)
        lines.push(
          "บิลห้องพักยังไม่ปิด → เพิ่มค่าอาบน้ำในบิลนั้น · ปิดบิลไปแล้ว → กด \"ออกบิล\" ที่การ์ดอาบน้ำ ได้บิลอาบน้ำแยก"
        );
    }
    if (inv?.kind === "warn") {
      alert(`⚠️ ${inv.message}`);
    } else {
      savedPopup("บันทึกการแก้ไขแล้ว", lines);
    }

    setSaving(false);
    onSaved();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-catcha-chocolate/40 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="booking-edit-title"
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-card px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shadow-catcha sm:rounded-catcha sm:p-5"
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-catcha-line sm:hidden" />
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brown-soft">Edit booking</p>
            <h2 id="booking-edit-title" className="truncate text-lg font-extrabold text-catcha-chocolate">
              แก้ไขนัด · {booking.catName}
            </h2>
          </div>
          <button
            type="button"
            aria-label="ปิด"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-paper text-brown"
          >
            <Icon name="x" size={18} />
          </button>
        </div>
        <Segmented
          value={service}
          onChange={(v) => {
            // นัดห้องพักที่จองไว้แล้ว กด "อาบน้ำ" = เปลี่ยนทั้งนัดเป็นนัดอาบน้ำ (ห้องหาย การ์ดขึ้นเป็นอาบน้ำ)
            // คนมักกดเพราะอยากแก้วันอาบน้ำก่อนกลับ → ถามก่อน และบอกให้ไปแก้ที่ช่องอาบน้ำในห้องพักแทน
            if (
              v === "groom" &&
              booking.service === "room" &&
              !confirm(
                "กด \"อาบน้ำ\" = เปลี่ยนนัดห้องพักนี้ทั้งนัดให้เป็นนัดอาบน้ำ (ไม่มีห้องพักแล้ว)\n\nถ้าแค่อยากแก้วัน/เวลาอาบน้ำก่อนกลับ ให้กด \"ยกเลิก\" แล้วแก้ที่กล่องอาบน้ำในหน้านี้แทน\n\nจะเปลี่ยนเป็นนัดอาบน้ำจริงไหม?"
              )
            )
              return;
            setService(v);
          }}
          className="mb-4"
          options={[
            { id: "groom", label: "อาบน้ำ", icon: "bath" },
            { id: "room", label: "ห้องพัก", icon: "bed" },
          ]}
        />
        <form onSubmit={submit} className="space-y-3">
          <EditField label="ชื่อลูกค้า" name="customer" defaultValue={booking.customerName} required />
          <div>
            <label className="block text-xs font-bold text-brown-soft">
              ชื่อน้องแมว
              <input
                name="cat"
                value={catName}
                required
                onChange={(e) => setCatName(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-catcha-sm border border-catcha-line bg-paper px-3 py-2.5 text-sm text-brown"
              />
            </label>
            {catChoices.length > 0 && (
              <div
                className={`mt-2 rounded-catcha-sm p-2.5 ${
                  placeholderCat ? "border border-latte-deep/40 bg-latte/15" : "bg-paper/60"
                }`}
              >
                <p className="mb-2 text-[11px] font-bold text-brown-soft">
                  {placeholderCat ? "ลูกค้าบันทึกแมวไว้แล้ว · แตะเลือกตัวที่ใช่" : "แมวของลูกค้า · แตะเพื่อเลือก"}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {catChoices.map((n) => {
                    const on = catName.trim() === n.trim();
                    return (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setCatName(on ? booking.catName : n)}
                        className={`inline-flex min-h-[36px] items-center gap-1 rounded-full border px-3 text-xs font-bold transition ${
                          on
                            ? "border-catcha-chocolate bg-catcha-chocolate text-white"
                            : "border-catcha-line bg-card text-brown"
                        }`}
                      >
                        {on && <Icon name="check" size={14} />}
                        {n}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          {service === "groom" ? (
            <>
              <EditField label="วันที่นัด" name="date" type="date" defaultValue={booking.date} required onChange={setGroomDate} />
              <label className="block text-xs font-bold text-brown-soft">
                รอบเวลา
                <input
                  name="time"
                  type="time"
                  list="edit-groom-slots"
                  defaultValue={booking.time || "12:30"}
                  onChange={(e) => setGroomTime(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-catcha-sm border border-catcha-line bg-paper px-3 py-2.5 text-sm text-brown"
                />
                <datalist id="edit-groom-slots">
                  {groomSlots.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
                <GroomClashNote clashes={clashes} />
              </label>
              <label className="block text-xs font-bold text-brown-soft">
                โปรแกรมอาบน้ำ
                <select
                  name="groomProgram"
                  defaultValue={booking.groomProgram || ""}
                  className="mt-1 min-h-[44px] w-full rounded-catcha-sm border border-catcha-line bg-paper px-3 py-2.5 text-sm text-brown"
                >
                  <option value="">— ยังไม่ระบุ (เลือกตอนคิดเงิน) —</option>
                  {groomPrograms.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <EditField
                label="เวลาที่ลูกค้าแจ้งจะมาส่งน้อง (ถ้ามี)"
                name="arrivalTime"
                type="time"
                defaultValue={booking.arrivalTime || ""}
              />
            </>
          ) : (
            <>
              <label className="block text-xs font-bold text-brown-soft">
                ห้อง
                <select
                  name="room"
                  defaultValue={booking.room || booking.roomType || ""}
                  onChange={(e) => setRoomSel(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-catcha-sm border border-catcha-line bg-paper px-3 py-2.5 text-sm text-brown"
                >
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.size})
                    </option>
                  ))}
                </select>
              </label>
              {roomSel && !compositionOf(roomSel) && (
                <div className="rounded-catcha-sm border border-catcha-line bg-paper/50 p-3">
                  <input type="hidden" name="roomUnit" value={roomUnit ?? ""} />
                  <p className="flex items-center gap-1.5 text-xs font-bold text-brown-soft">
                    <Icon name="grid" size={14} />
                    เลือกห้องจริง (ไม่บังคับ)
                  </p>
                  <p className="mb-2 text-[10px] text-brown-faint">
                    ไม่เลือก = ให้ระบบจัดห้องให้อัตโนมัติ (แมวบ้านเดียวกันอยู่ห้องเดียวกัน)
                    {siblings.length > 0 && " · เลือกเลขห้องให้ตัวนี้ = แยกห้องจากน้องตัวอื่นในบ้าน"}
                  </p>
                  {freeUnits.length === 0 ? (
                    <p className="text-[10px] text-brown-faint">ไม่มีห้องว่างให้เลือกช่วงนี้</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {freeUnits.map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() => setRoomUnit(roomUnit === u ? null : u)}
                          aria-pressed={roomUnit === u}
                          className={`flex min-h-[40px] items-center gap-1 rounded-full px-3.5 text-xs font-bold transition ${
                            roomUnit === u
                              ? "bg-catcha-chocolate text-card"
                              : "bg-card text-brown-soft ring-1 ring-catcha-line hover:bg-honey/20"
                          }`}
                        >
                          {roomUnit === u && <Icon name="check" size={14} strokeWidth={2.4} />}
                          ห้อง {u}
                          {turnoverLabel(turn, u) && <span className="font-normal text-wait"> · {turnoverLabel(turn, u)}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {roomSel && compositionOf(roomSel) && linkedChoices.length > 0 && (
                <div className="rounded-catcha-sm border border-catcha-line bg-paper/50 p-3">
                  <input type="hidden" name="roomUnit" value={roomUnit ?? ""} />
                  <p className="flex items-center gap-1.5 text-xs font-bold text-brown-soft">
                    <Icon name="grid" size={14} />
                    เลือกชุดห้องจริง (ไม่บังคับ)
                  </p>
                  <p className="mb-2 text-[10px] text-brown-faint">
                    ไม่เลือก = ให้ระบบจัดให้อัตโนมัติ · เลือกแล้วน้องทุกตัวในบ้านที่จองห้องนี้อยู่ชุดเดียวกัน
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {linkedChoices.map((c) => (
                      <button
                        key={c.start}
                        type="button"
                        onClick={() => setRoomUnit(roomUnit === c.start ? null : c.start)}
                        aria-pressed={roomUnit === c.start}
                        className={`flex min-h-[40px] items-center gap-1 rounded-full px-3.5 text-xs font-bold transition ${
                          roomUnit === c.start
                            ? "bg-catcha-chocolate text-card"
                            : c.free
                              ? "bg-card text-brown-soft ring-1 ring-catcha-line hover:bg-honey/20"
                              : "bg-card text-brown-faint ring-1 ring-catcha-line hover:bg-honey/20"
                        }`}
                      >
                        {roomUnit === c.start && <Icon name="check" size={14} strokeWidth={2.4} />}
                        ห้อง {c.label}
                        {!c.free && <span className="font-normal text-wait"> · มีแมวอื่นอยู่</span>}
                      </button>
                    ))}
                  </div>
                  {roomUnit != null && linkedChoices.some((c) => c.start === roomUnit && !c.free) && (
                    <p className="mt-2 text-[10px] font-bold text-wait">
                      ชุดนี้มีแมวบ้านอื่นอยู่บางคืน ผังห้องจะเตือนห้องชน ย้ายแมวตัวนั้นไปห้องอื่นด้วยนะ
                    </p>
                  )}
                </div>
              )}
              <EditField
                label="เช็คอิน"
                name="checkin"
                type="date"
                defaultValue={booking.checkin || booking.date}
                onChange={setCheckinSel}
                required
              />
              <EditField
                label="เช็คเอาท์"
                name="checkout"
                type="date"
                defaultValue={booking.checkout || ""}
                onChange={setCheckoutSel}
                required
              />
              {roomSel && (
                <RoomMovesEditor
                  rooms={rooms}
                  boardRooms={boardRooms}
                  existing={otherStays}
                  checkin={checkinSel}
                  checkout={checkoutSel}
                  firstRoom={roomSel}
                  firstUnit={roomUnit}
                  moves={roomMoves}
                  onChange={(m) => {
                    setRoomMoves(m);
                    setMovesTouched(true);
                  }}
                />
              )}
              {isStay && (
                <div className="rounded-catcha-sm border border-catcha-line bg-paper/50 p-3">
                  <datalist id="edit-bath-slots">
                    {groomSlots.map((t) => (
                      <option key={t} value={t} />
                    ))}
                  </datalist>
                  {bathsInStay.length > 0 && (
                    <div className="mb-3 space-y-2">
                      <p className="flex items-center gap-1.5 text-[11px] font-bold text-brown-soft">
                        <Icon name="bath" size={14} />
                        อาบน้ำที่จองไว้ · แก้วัน/เวลาได้เลย
                      </p>
                      {bathsInStay.map((b) => {
                        const v = bathValue(b);
                        const changed = v.date !== (b.date || "").slice(0, 10) || v.time !== (b.time || "");
                        return (
                          <div key={b.id} className="rounded-catcha-sm bg-card p-2.5 ring-1 ring-catcha-line">
                            <p className="mb-1.5 flex items-center justify-between gap-2 text-xs font-extrabold text-catcha-chocolate">
                              <span className="truncate">{b.catName}</span>
                              {changed && <span className="shrink-0 text-[11px] font-bold text-latte-deep">เดิม {(b.date || "").slice(0, 10)}{b.time ? ` ${b.time}` : ""}</span>}
                            </p>
                            <div className="grid grid-cols-[1fr_auto] gap-2">
                              <input
                                type="date"
                                aria-label={`วันอาบน้ำ ${b.catName}`}
                                value={v.date}
                                onChange={(e) => editBath(b, { date: e.target.value })}
                                className="min-h-[44px] w-full min-w-0 rounded-catcha-sm border border-catcha-line bg-paper px-3 py-2 text-sm text-brown"
                              />
                              <input
                                type="time"
                                list="edit-bath-slots"
                                aria-label={`เวลาอาบน้ำ ${b.catName}`}
                                value={v.time}
                                onChange={(e) => editBath(b, { time: e.target.value })}
                                className="min-h-[44px] w-28 rounded-catcha-sm border border-catcha-line bg-paper px-2 py-2 text-sm text-brown"
                              />
                            </div>
                            {checkinSel && checkoutSel && (
                              <div className="mt-1.5 flex gap-2">
                                {[
                                  { d: checkinSel.slice(0, 10), label: "วันเข้า" },
                                  { d: checkoutSel.slice(0, 10), label: "วันออก" },
                                ].map((o) => (
                                  <button
                                    key={o.label}
                                    type="button"
                                    onClick={() => editBath(b, { date: o.d })}
                                    className={`min-h-[32px] rounded-full px-3 text-[11px] font-bold ${
                                      v.date === o.d ? "bg-catcha-chocolate text-card" : "bg-paper text-brown-soft ring-1 ring-catcha-line"
                                    }`}
                                  >
                                    {o.label}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {/* มีอาบน้ำในช่วงพักแล้วก็เพิ่มอีกรอบได้ (เช่น อาบกลางทาง + อาบก่อนกลับ)
                      เมื่อก่อนปุ่มนี้หายไปเลยถ้าทุกตัวมีอาบแล้ว → เพิ่มอาบน้ำให้ลูกค้าที่พักอยู่ไม่ได้ */}
                  {stayCats.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setAddBath((v) => !v)}
                      aria-pressed={addBath}
                      className="flex w-full items-center justify-between gap-2 text-left"
                    >
                      <span className="flex items-center gap-1.5 text-xs font-extrabold text-catcha-chocolate">
                        <Icon name="bath" size={15} />
                        {catsNeedBath.length > 0 ? "เพิ่มอาบน้ำ (นัดเดียว บิลเดียว)" : "เพิ่มอาบน้ำอีกรอบ"}
                      </span>
                      <span
                        className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition ${
                          addBath ? "justify-end bg-catcha-chocolate" : "justify-start bg-catcha-line"
                        }`}
                      >
                        <span className="h-5 w-5 rounded-full bg-card shadow" />
                      </span>
                    </button>
                  )}
                  {addBath && stayCats.length > 0 && (
                    <div className="mt-3 space-y-3">
                      {stayCats.length > 1 && (
                        <div className="flex flex-wrap gap-1.5">
                          {stayCats.map((n) => {
                            const on = bathCats.includes(n);
                            return (
                              <button
                                key={n}
                                type="button"
                                aria-pressed={on}
                                onClick={() => setBathCats((p) => (on ? p.filter((x) => x !== n) : [...p, n]))}
                                className={`inline-flex min-h-[36px] items-center gap-1 rounded-full px-3 text-xs font-bold ${
                                  on ? "bg-catcha-chocolate text-card" : "bg-card text-brown-soft ring-1 ring-catcha-line"
                                }`}
                              >
                                {on && <Icon name="check" size={14} />}
                                {n}
                                {!catsNeedBath.includes(n) && <span className="font-normal opacity-70">(มีอาบแล้ว)</span>}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <div>
                        <label className="block text-xs font-bold text-brown-soft">
                          วันอาบน้ำ
                          <input
                            type="date"
                            value={bathDate}
                            onChange={(e) => {
                              setBathDateTouched(true);
                              setBathDate(e.target.value);
                            }}
                            className="mt-1 min-h-[44px] w-full rounded-catcha-sm border border-catcha-line bg-card px-3 py-2.5 text-sm text-brown"
                          />
                        </label>
                        {checkinSel && checkoutSel && (
                          <div className="mt-1.5 flex gap-2">
                            {[
                              { d: checkinSel, label: "วันเข้า" },
                              { d: checkoutSel, label: "วันออก" },
                            ].map((o) => (
                              <button
                                key={o.label}
                                type="button"
                                onClick={() => {
                                  setBathDateTouched(true);
                                  setBathDate(o.d);
                                }}
                                className={`min-h-[32px] rounded-full px-3 text-[11px] font-bold ${
                                  bathDate === o.d
                                    ? "bg-catcha-chocolate text-card"
                                    : "bg-card text-brown-soft ring-1 ring-catcha-line"
                                }`}
                              >
                                {o.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <label className="block text-xs font-bold text-brown-soft">
                        เวลาอาบน้ำ
                        <input
                          type="time"
                          list="edit-bath-slots"
                          value={bathTime}
                          onChange={(e) => setBathTime(e.target.value)}
                          className="mt-1 min-h-[44px] w-full rounded-catcha-sm border border-catcha-line bg-card px-3 py-2.5 text-sm text-brown"
                        />
                        <GroomClashNote clashes={bathClashes} />
                      </label>
                      <label className="block text-xs font-bold text-brown-soft">
                        โปรแกรมอาบน้ำ (ถ้าเลือกแล้ว)
                        <select
                          value={bathProgram}
                          onChange={(e) => setBathProgram(e.target.value)}
                          className="mt-1 min-h-[44px] w-full rounded-catcha-sm border border-catcha-line bg-card px-3 py-2.5 text-sm text-brown"
                        >
                          <option value="">— ยังไม่ระบุ (เลือกตอนคิดเงิน) —</option>
                          {groomPrograms.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <div className="min-w-0">
                  <EditField
                    label="เวลาส่งน้อง (ถ้ามี)"
                    name="arrivalTime"
                    type="time"
                    defaultValue={booking.arrivalTime || ""}
                    onChange={setArrivalSel}
                  />
                </div>
                <div className="min-w-0">
                  <EditField
                    label="เวลารับน้อง (ถ้ามี)"
                    name="pickupTime"
                    type="time"
                    defaultValue={booking.pickupTime || ""}
                    onChange={setPickupSel}
                  />
                </div>
              </div>
            </>
          )}
            <label className="flex items-start gap-2.5 rounded-catcha-sm border border-honey-deep/40 bg-honey/15 p-3 text-xs font-bold text-catcha-chocolate">
              <input
                type="checkbox"
                checked={applyToSiblings}
                onChange={(e) => setApplyToSiblings(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-latte-deep"
              />
              <span>
                เลื่อนวัน{service === "groom" ? "/เวลา" : "เข้า-ออก"}ให้ทั้งบ้านด้วย
                <span className="block font-normal text-brown-faint">
                  {siblings.length > 0
                    ? `${siblings.map((s) => s.catName).join(", ")} (${siblings.length} ตัว)`
                    : "ทุกตัวในบ้านที่มานัดเดียวกัน (ถ้ามี)"}{" "}
                  — เปลี่ยนแค่วันที่/เวลา ชื่อและโน้ตของแต่ละตัวไม่ถูกแตะ
                  {service === "room" && " · บิลห้องพักจะปรับจำนวนคืนให้เอง"}
                </span>
              </span>
            </label>
          <TransportPicker value={transport} onChange={changeTransport} />
          <EditField label="โน้ต" name="notes" defaultValue={booking.notes || ""} textarea />

          {/* ปิดข้อความอัตโนมัติเฉพาะเคสนี้ — เช่น ลูกค้าประจำที่คุยกันทางแชทอยู่แล้ว */}
          <div className="rounded-catcha-sm border border-catcha-line bg-paper/50 p-3">
            <p className="flex items-center gap-1.5 text-xs font-extrabold text-catcha-chocolate">
              <Icon name="message" size={14} />
              ไม่ต้องส่งอัตโนมัติ (เฉพาะนัดนี้)
            </p>
            <p className="mb-2 mt-0.5 text-[10px] text-brown-faint">
              ติ๊กหัวข้อที่ไม่อยากให้ระบบส่งหาลูกค้ารายนี้ · ไม่กระทบนัดอื่น
            </p>
            <div>
              {relevantAutoMessageTopics(service).filter((t) => cardOn(siteConfig, t.id)).map((t) => (
                <label key={t.id} className="flex min-h-[40px] items-center gap-2.5 text-xs font-bold text-brown-soft">
                  <input
                    type="checkbox"
                    checked={autoOff.includes(t.id)}
                    onChange={() => toggleAuto(t.id)}
                    className="h-4 w-4 shrink-0 accent-latte-deep"
                  />
                  {t.label}
                </label>
              ))}
            </div>
            {autoOff.length > 0 && (
              <p className="mt-2 rounded bg-honey/20 px-2 py-1 text-[10px] font-bold text-catcha-chocolate">
                ปิดอยู่ {autoOff.length} หัวข้อ — ส่งเองด้วยปุ่มส่งการ์ดได้ตามปกติ
              </p>
            )}
          </div>
          <div className="sticky bottom-0 -mx-4 bg-card px-4 pb-1 pt-2 sm:-mx-5 sm:px-5">
            <button
              type="submit"
              disabled={saving}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-catcha-chocolate text-sm font-extrabold text-card shadow-catcha-sm disabled:opacity-50"
            >
              <Icon name="check" size={18} strokeWidth={2.2} />
              {saving ? "กำลังบันทึก…" : "บันทึกการแก้ไข"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
