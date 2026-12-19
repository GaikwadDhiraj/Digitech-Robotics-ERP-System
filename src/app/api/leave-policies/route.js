import { NextResponse } from "next/server";
import { dataStore } from "@/lib/dataStore";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const activeOnly = searchParams.get("activeOnly") === "true";
    const policies = await dataStore.getLeavePolicies({ activeOnly });
    return NextResponse.json({ success: true, data: policies });
  } catch (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    if (!body.name || (body.defaultDaysPerYear === undefined && !body.isUnlimited)) {
      return NextResponse.json(
        { success: false, error: "Policy name and default days per year are required." },
        { status: 400 }
      );
    }
    const newPolicy = await dataStore.addLeavePolicy(body);
    return NextResponse.json({ success: true, data: newPolicy }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
