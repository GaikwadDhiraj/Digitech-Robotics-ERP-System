import { NextResponse } from "next/server";
import { dataStore } from "@/lib/dataStore";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");
    const year = searchParams.get("year");
    const month = searchParams.get("month");

    const records = await dataStore.getAttendanceRecords({ userId, year, month });
    return NextResponse.json({ success: true, data: records });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to load attendance records." },
      { status: 500 }
    );
  }
}
