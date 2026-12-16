import { NextResponse } from "next/server";
import { dataStore } from "@/lib/dataStore";

export async function GET() {
  try {
    const locations = await dataStore.getLocations();
    return NextResponse.json({ success: true, data: locations });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    if (!body.name || !body.name.trim()) {
      return NextResponse.json(
        { success: false, error: "Office location name is required." },
        { status: 400 }
      );
    }
    const created = await dataStore.createLocation(body);
    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
