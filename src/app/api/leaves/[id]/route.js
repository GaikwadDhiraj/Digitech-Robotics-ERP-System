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

export async function PATCH(request, { params }) {
  try {
    const { id } = await params;
    const body = await request.json();
    const { status, actionNotes, actionBy } = body;

    if (!status || !["APPROVED", "REJECTED", "PENDING"].includes(status)) {
      return NextResponse.json(
        { success: false, error: "Invalid status provided. Must be APPROVED, REJECTED, or PENDING." },
        { status: 400 }
      );
    }

    const updatedLeave = await dataStore.updateLeaveStatus(id, {
      status,
      actionNotes,
      actionBy: actionBy || "Admin",
    });

    if (!updatedLeave) {
      return NextResponse.json({ success: false, error: "Leave request not found." }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: updatedLeave });
  } catch (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PUT(request, { params }) {
  try {
    const { id } = await params;
    const body = await request.json();

    for (const [val, label] of [
      [body.documentUrl, "Supporting document"],
      [body.onDutyLoginPhotoUrl, "On Duty Login geo-tag image"],
      [body.onDutyLogoutPhotoUrl, "On Duty Logout geo-tag image"],
    ]) {
      if (val && getDataUrlByteLength(val) > MAX_DOC_SIZE_BYTES) {
        return NextResponse.json(
          { success: false, error: `${label} exceeds the 512 KB maximum file size limit.` },
          { status: 400 }
        );
      }
    }

    const updatedLeave = await dataStore.updateLeaveDocuments(id, body);
    if (!updatedLeave) {
      return NextResponse.json({ success: false, error: "Leave request not found." }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: updatedLeave });
  } catch (error) {
    const status = error.message?.includes("only be edited while") ? 400 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}
