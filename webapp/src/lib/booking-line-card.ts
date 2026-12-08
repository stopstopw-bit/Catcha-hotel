import { BUSINESS } from "./business";
import { getSiteConfig } from "./config-store";
import { bookingConfirmUrl as buildConfirmUrl, bookingTransportUrl } from "./line-config";
import { hasTransport, type BookingTransport } from "./transport";
import { getLineCredentials } from "./line-config";
import { buildAppointmentConfirmFlex } from "./line";
import { BOOKED_CARD_DEFAULTS } from "./line-card-defaults";
import { groomProgramName, resolveGroomPrograms } from "./grooming-prices";
import { roomText } from "./booking-reminders";
import type { RoomSegment } from "./room-segments";
import type { CardStyleConfig } from "./config-types";

export async function bookingConfirmUrl(bookingId: string) {
  const creds = await getLineCredentials();
  return buildConfirmUrl(bookingId, creds?.liffId);
}

/**
 * การ์ดยืนยันคิวยืมสี/ป้าย/ส่วนที่ซ่อนจากการ์ดกำหนดการนัด (ร้านไม่ต้องตั้งซ้ำ)
 * ยกเว้นหัวการ์ด บรรทัดเปิด และข้อความแจ้งเตือน ที่เป็นของการ์ดยืนยันคิวเอง · ตั้งในการ์ดยืนยันคิว = ทับ
 */
function bookedStyle(
  confirm: CardStyleConfig | undefined,
  booked: CardStyleConfig | undefined
): CardStyleConfig {
  const { headerTitle: _h, introLine: _i, altText: _a, ...sharedTexts } = confirm?.texts || {};
  void _h;
  void _i;
  void _a;
  return {
    ...(confirm || {}),
    ...(booked || {}),
    show: { ...(confirm?.show || {}), ...(booked?.show || {}) },
    texts: { ...sharedTexts, ...(booked?.texts || {}) },
  };
}

export async function buildBookingConfirmFlex(
  booking: {
    id: string;
    catName: string;
    customerName: string;
    service: string;
    date?: string;
    time?: string;
    checkin?: string;
    checkout?: string;
    room?: string;
    roomSegments?: RoomSegment[];
    notes?: string;
    groomProgram?: string;
    transport?: BookingTransport;
    /** ปุ่มเลือกเวลาส่งน้องในการ์ดนี้ (แทนการ์ดเลือกเวลาเช็คอินแยกอีกใบ) */
    timeUrl?: string;
    /** อาบน้ำก่อนกลับบ้านของการเข้าพักนี้ */
    bathText?: string;
  },
  /** น้องทุกตัวในบ้านที่จองมาด้วยกัน (นัดละตัว) — อาบคนละโปรแกรม จะแยกบอกรายตัวในการ์ด */
  pets?: { catName: string; groomProgram?: string }[],
  /** "booked" = การ์ดยืนยันคิว (หลังร้านลงนัด) ใช้ข้อความของ cards.bookingBooked */
  kind: "reminder" | "booked" = "reminder"
) {
  const config = await getSiteConfig();
  const location =
    config.business.location.th || BUSINESS.location.th;
  const mapsUrl = config.business.maps || BUSINESS.maps;

  // ชื่อโปรแกรมจากตั้งค่าร้าน (รวมโปรแกรมที่ร้านเพิ่มเอง) · หลายตัวคนละโปรแกรม → บอกรายตัว
  const programs = resolveGroomPrograms(config.groomPricePrograms);
  const group = booking.service === "groom" && pets && pets.length > 1 ? pets : [];
  const mixed = new Set(group.map((x) => x.groomProgram || "")).size > 1;
  const programText = mixed
    ? group
        .map((x) => `${x.catName} · ${groomProgramName(x.groomProgram, programs) || "ยังไม่ระบุ"}`)
        .join("\n")
    : groomProgramName(group[0]?.groomProgram ?? booking.groomProgram, programs) || undefined;

  const creds = await getLineCredentials();
  return buildAppointmentConfirmFlex({
    ...booking,
    room: roomText(booking, config) || undefined,
    programText,
    confirmUrl: await bookingConfirmUrl(booking.id),
    transportUrl: hasTransport(booking.transport)
      ? bookingTransportUrl(booking.id, creds?.liffId)
      : undefined,
    mapsUrl,
    location: [config.business.name, location].filter(Boolean).join(" · "),
    businessName: config.business.name,
  },
    kind === "booked"
      ? bookedStyle(config.cards?.bookingConfirm, config.cards?.bookingBooked)
      : config.cards?.bookingConfirm,
    kind === "booked" ? BOOKED_CARD_DEFAULTS : undefined
  );
}
