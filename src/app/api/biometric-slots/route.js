import { NextResponse } from "next/server";
import { dataStore } from "@/lib/dataStore";

export async function GET() {
  try {
    const slots = await dataStore.getBiometricSlots();
    return NextResponse.json({ success: true, data: slots });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to load biometric slots." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const created = await dataStore.createBiometricSlot(body);
    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to create biometric slot." },
      { status: 400 }
    );
  }
}

export async function PUT(request) {
  try {
    const body = await request.json();
    const { id, ...rest } = body;
    if (!id) {
      return NextResponse.json(
        { success: false, error: "Slot id is required." },
        { status: 400 }
      );
    }
    const updated = await dataStore.updateBiometricSlot(id, rest);
    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to update biometric slot." },
      { status: 400 }
    );
  }
}

export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json(
        { success: false, error: "Slot id is required." },
        { status: 400 }
      );
    }
    await dataStore.deleteBiometricSlot(id);
    return NextResponse.json({ success: true, message: "Biometric slot deleted." });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to delete biometric slot." },
      { status: 400 }
    );
  }
}
