import { NextResponse } from "next/server";
import {
  getOrCreateVapidKeys,
  savePushSubscription,
  removePushSubscription,
} from "@/lib/notifications";

export async function GET() {
  try {
    const keys = await getOrCreateVapidKeys();
    return NextResponse.json({
      success: true,
      publicKey: keys.publicKey,
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to retrieve VAPID public key." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const { userId, subscription } = body;
    if (!userId || !subscription) {
      return NextResponse.json(
        { success: false, error: "userId and subscription are required." },
        { status: 400 }
      );
    }

    await savePushSubscription(userId, subscription);
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to save push subscription." },
      { status: 500 }
    );
  }
}

export async function DELETE(request) {
  try {
    const body = await request.json();
    if (body?.endpoint) {
      await removePushSubscription(body.endpoint);
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to remove push subscription." },
      { status: 500 }
    );
  }
}
