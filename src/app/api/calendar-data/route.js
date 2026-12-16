import { NextResponse } from "next/server";
import { dataStore } from "@/lib/dataStore";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");
    const yearParam = searchParams.get("year");
    const year = yearParam ? parseInt(yearParam, 10) : new Date().getFullYear();

    if (!userId) {
      return NextResponse.json(
        { success: false, error: "userId is required." },
        { status: 400 }
      );
    }

    const [leaves, balances, holidays, compOffs, calendarSetting, attendanceRecords] =
      await Promise.all([
        dataStore.getLeaves({ userId }),
        dataStore.getEmployeeBalances(userId, year),
        dataStore.getHolidays(year),
        dataStore.getCompOffRequests(userId),
        dataStore.getCalendarSetting(),
        dataStore.getAttendanceRecords({ userId, year }),
      ]);

    return NextResponse.json({
      success: true,
      data: {
        leaves,
        balances,
        holidays,
        compOffs,
        calendarSetting,
        attendanceRecords,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to load calendar data." },
      { status: 500 }
    );
  }
}
