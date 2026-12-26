import { NextResponse } from "next/server";
import { dataStore } from "@/lib/dataStore";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");
    const status = searchParams.get("status");
    const requests = await dataStore.getOfficeWorkRequests({ userId, status });
    return NextResponse.json({ success: true, data: requests });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to load office work requests." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const updated = await dataStore.submitOfficeWorkRequest(body);
    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to submit office work request." },
      { status: 400 }
    );
  }
}

export async function PUT(request) {
  try {
    const body = await request.json();
    const { id, status, actionNotes, actionBy } = body;
    if (!id || !status) {
      return NextResponse.json(
        { success: false, error: "Attendance record id and status are required." },
        { status: 400 }
      );
    }
    const updated = await dataStore.reviewOfficeWorkRequest(id, {
      status,
      actionNotes,
      actionBy,
    });
    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to review office work request." },
      { status: 400 }
    );
  }
}
