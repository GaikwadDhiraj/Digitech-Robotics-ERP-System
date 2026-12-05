"use client";

import React from "react";
import DashboardShell from "@/components/DashboardShell";
import MonthlyAttendanceCalendar from "@/components/MonthlyAttendanceCalendar";
import { useAuth } from "@/context/AuthContext";

export default function EmployeeCalendarPage() {
  const { currentUser } = useAuth();

  return (
    <DashboardShell>
      <MonthlyAttendanceCalendar targetUser={currentUser} isAdminView={false} />
    </DashboardShell>
  );
}
