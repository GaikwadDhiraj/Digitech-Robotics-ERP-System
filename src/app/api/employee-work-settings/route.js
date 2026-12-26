import { NextResponse } from "next/server";
import { dataStore } from "@/lib/dataStore";

export async function PUT(request) {
  try {
    const body = await request.json();
    const { userIds, weeklyOffDay, shiftSlotId } = body;
    const updated = await dataStore.updateEmployeeWorkSettings({
      userIds,
      weeklyOffDay,
      shiftSlotId,
    });
    return NextResponse.json({
      success: true,
      message: "Employee work settings updated cleanly.",
      data: updated,
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to update employee work settings." },
      { status: 400 }
    );
  }
}
