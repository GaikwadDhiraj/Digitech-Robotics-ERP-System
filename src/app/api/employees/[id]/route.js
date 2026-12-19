import { NextResponse } from "next/server";
import { dataStore } from "@/lib/dataStore";

const MAX_DOCUMENT_SIZE_BYTES = 512 * 1024; // 512 KB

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

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const employee = await dataStore.getEmployeeById(id);
    if (!employee) {
      return NextResponse.json({ success: false, error: "Employee not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: employee });
  } catch (error) {
    const status =
      error.message?.includes("already taken") || error.message?.includes("already registered")
        ? 400
        : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}

export async function PUT(request, { params }) {
  try {
    const { id } = await params;
    const body = await request.json();

    const docFields = [
      { key: "resumeUrl", label: "Resume / CV" },
      { key: "aadharDocUrl", label: "Aadhaar Card Document" },
      { key: "panDocUrl", label: "PAN Card Document" },
      { key: "bankDocUrl", label: "Bank Verification Document" },
    ];
    for (const { key, label } of docFields) {
      if (body[key] && getDataUrlByteLength(body[key]) > MAX_DOCUMENT_SIZE_BYTES) {
        return NextResponse.json(
          { success: false, error: `${label} exceeds the 512 KB maximum file size limit.` },
          { status: 400 }
        );
      }
    }

    const isEmployeeSelfEdit = body.isEmployeeSelfEdit === true;
    const updated = await dataStore.updateEmployee(id, body, { isEmployeeSelfEdit });
    if (!updated) {
      return NextResponse.json({ success: false, error: "Employee not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    const status =
      error.message?.includes("already taken") || error.message?.includes("already registered")
        ? 400
        : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}

export async function DELETE(request, { params }) {
  try {
    const { id } = await params;
    await dataStore.deleteEmployee(id);
    return NextResponse.json({ success: true, message: "Employee removed" });
  } catch (error) {
    const status =
      error.message?.includes("already taken") || error.message?.includes("already registered")
        ? 400
        : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}
