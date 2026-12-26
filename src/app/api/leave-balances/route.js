import { NextResponse } from "next/server";
import { dataStore, getCurrentIstYear } from "@/lib/dataStore";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");
    const yearParam = searchParams.get("year");
    const year = yearParam ? parseInt(yearParam, 10) || getCurrentIstYear() : getCurrentIstYear();

    if (!userId) {
      return NextResponse.json({ success: false, error: "userId is required" }, { status: 400 });
    }

    const balances = await dataStore.getEmployeeBalances(userId, year);
    return NextResponse.json({ success: true, data: balances });
  } catch (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
