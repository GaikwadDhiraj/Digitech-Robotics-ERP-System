import { NextResponse } from "next/server";
import { dataStore } from "@/lib/dataStore";

const MAX_DOC_SIZE_BYTES = 512 * 1024;

function getDataUrlByteLength(value) {
  if (typeof value !== "string" || !value.startsWith("data:")) return 0;
  const commaIdx = value.indexOf(",");
  if (commaIdx === -1) return 0;
  const meta = value.slice(0, commaIdx);
  const payload = value.slice(commaIdx + 1);
  if (meta.includes(";base64")) {
    const padding = payload.endsWith("==") ? 2 : payload.endsWith("=") ? 1 : 0;
    return Math.floor((payload.length * 3) / 4) - padding;
  }
  return Buffer.byteLength(decodeURIComponent(payload), "utf8");
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");
    const status = searchParams.get("status");

    const leaves = await dataStore.getLeaves({ userId, status });
    return NextResponse.json({ success: true, data: leaves });
  } catch (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const {
      userId,
      leaveType,
      startDate,
      endDate,
      daysCount,
      isHalfDay,
      halfDayType,
      reason,
      inchargePerson,
      contactDuringLeave,
      documentUrl,
      documentName,
      onDutyLoginPhotoUrl,
      onDutyLoginPhotoName,
      onDutyLogoutPhotoUrl,
      onDutyLogoutPhotoName,
    } = body;

    if (!userId || !leaveType || !startDate || !endDate || !reason) {
      return NextResponse.json(
        { success: false, error: "Please provide all required fields." },
        { status: 400 }
      );
    }

    for (const [val, label] of [
      [documentUrl, "Supporting document"],
      [onDutyLoginPhotoUrl, "On Duty Login geo-tag image"],
      [onDutyLogoutPhotoUrl, "On Duty Logout geo-tag image"],
    ]) {
      if (val && getDataUrlByteLength(val) > MAX_DOC_SIZE_BYTES) {
        return NextResponse.json(
          { success: false, error: `${label} exceeds the 512 KB maximum file size limit.` },
          { status: 400 }
        );
      }
    }

    const newLeave = await dataStore.createLeave({
      userId,
      leaveType,
      startDate,
      endDate,
      daysCount: isHalfDay ? 0.5 : (daysCount || 1),
      isHalfDay: !!isHalfDay,
      halfDayType: halfDayType || null,
      reason,
      inchargePerson: inchargePerson || null,
      contactDuringLeave: contactDuringLeave || null,
      documentUrl: documentUrl || null,
      documentName: documentName || null,
      onDutyLoginPhotoUrl: onDutyLoginPhotoUrl || null,
      onDutyLoginPhotoName: onDutyLoginPhotoName || null,
      onDutyLogoutPhotoUrl: onDutyLogoutPhotoUrl || null,
      onDutyLogoutPhotoName: onDutyLogoutPhotoName || null,
    });

    return NextResponse.json({ success: true, data: newLeave }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
