import { NextResponse } from "next/server";
import { dataStore } from "@/lib/dataStore";

export async function DELETE(request, { params }) {
  try {
    const { id } = await params;
    await dataStore.deleteLocation(id);
    return NextResponse.json({ success: true, message: "Office location deleted." });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
