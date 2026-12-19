import { NextResponse } from "next/server";
import { dataStore } from "@/lib/dataStore";
import { notifyUser } from "@/lib/notifications";

export async function POST(request, { params }) {
  try {
    const { id } = await params;
    const updated = await dataStore.updateEmployee(id, {
      bankDetailsLocked: false,
      bankEditRequested: false,
    });
    if (!updated) {
      return NextResponse.json({ success: false, error: "Employee not found" }, { status: 404 });
    }

    await notifyUser({
      userId: updated.id,
      recipientEmail: updated.email,
      recipientName: updated.name,
      title: "Bank Details Unlock Request Approved",
      message: `Your request to edit bank account details has been approved and unlocked by Admin. Please visit Employee Profile > Salary & Bank Account to update your bank information.`,
      type: "BANK_EDIT_APPROVED",
      link: "/employee/profile",
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: "Bank details unlocked for employee. They can now update their details.",
      data: updated,
    });
  } catch (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
