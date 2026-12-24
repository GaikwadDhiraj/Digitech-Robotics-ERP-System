import { NextResponse } from "next/server";
import { dataStore } from "@/lib/dataStore";
import {
  ensureTomorrowHolidayNotifications,
  ensureTomorrowBirthdayNotifications,
  getUserNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from "@/lib/notifications";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");

    if (!userId) {
      return NextResponse.json(
        { success: false, error: "userId is required." },
        { status: 400 }
      );
    }

    // Automatically check & generate tomorrow's holiday & birthday reminders (1 day prior)
    await Promise.all([
      ensureTomorrowHolidayNotifications(dataStore.getHolidays.bind(dataStore)),
      ensureTomorrowBirthdayNotifications(),
    ]);

    const data = await getUserNotifications(userId);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to load notifications." },
      { status: 500 }
    );
  }
}

export async function PATCH(request) {
  try {
    const body = await request.json();
    const { id, userId, markAll } = body;

    if (!userId) {
      return NextResponse.json(
        { success: false, error: "userId is required." },
        { status: 400 }
      );
    }

    let unreadCount = 0;
    if (markAll) {
      unreadCount = await markAllNotificationsRead(userId);
    } else if (id) {
      unreadCount = await markNotificationRead(id, userId);
    } else {
      return NextResponse.json(
        { success: false, error: "Provide id or markAll: true." },
        { status: 400 }
      );
    }

    return NextResponse.json({ success: true, unreadCount });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to update notifications." },
      { status: 500 }
    );
  }
}
