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

    const [leaves, balances, holidays, compOffs, calendarSetting, attendanceRecords, employee, slots] =
      await Promise.all([
        dataStore.getLeaves({ userId }),
        dataStore.getEmployeeBalances(userId, year),
        dataStore.getHolidays(year),
        dataStore.getCompOffRequests(userId),
        dataStore.getCalendarSetting(),
        dataStore.getAttendanceRecords({ userId, year }),
        dataStore.getEmployeeById(userId),
        dataStore.getBiometricSlots(),
      ]);

    const defaultSlot = slots.find((s) => s.isDefault) || slots[0] || null;
    const assignedSlot = employee?.shiftSlot || defaultSlot;
    const effectiveWeeklyOff = employee?.weeklyOffDay || calendarSetting?.weeklyOffDay || "SUNDAY";

    return NextResponse.json({
      success: true,
      data: {
        leaves,
        balances,
        holidays,
        compOffs,
        calendarSetting: {
          ...(calendarSetting || {}),
          weeklyOffDay: effectiveWeeklyOff,
          orgWeeklyOffDay: calendarSetting?.weeklyOffDay || "SUNDAY",
          employeeWeeklyOffDay: employee?.weeklyOffDay || null,
          shiftSlot: assignedSlot,
        },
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
