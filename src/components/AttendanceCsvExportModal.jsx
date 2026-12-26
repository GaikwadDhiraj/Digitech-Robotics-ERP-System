"use client";

import React, { useState, useMemo } from "react";
import { Download, X, CalendarDays, FileSpreadsheet, CheckCircle, AlertCircle } from "lucide-react";
import { DEFAULT_LOCATION_NAME, normalizeLocationName, isSuperAdminRole } from "@/lib/permissions";
import { resolveAttendanceDisplay, isWeeklyOffForRule } from "@/lib/attendanceUtils";

const MONTHS = [
  { value: 0, label: "January", short: "Jan" },
  { value: 1, label: "February", short: "Feb" },
  { value: 2, label: "March", short: "Mar" },
  { value: 3, label: "April", short: "Apr" },
  { value: 4, label: "May", short: "May" },
  { value: 5, label: "June", short: "Jun" },
  { value: 6, label: "July", short: "Jul" },
  { value: 7, label: "August", short: "Aug" },
  { value: 8, label: "September", short: "Sep" },
  { value: 9, label: "October", short: "Oct" },
  { value: 10, label: "November", short: "Nov" },
  { value: 11, label: "December", short: "Dec" },
];

function csvEscape(value) {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function AttendanceCsvExportModal({
  isOpen,
  onClose,
  employees = [],
  departments = [],
  locations = [],
}) {
  const now = new Date();
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  const [selectedLocation, setSelectedLocation] = useState("ALL");
  const [selectedDept, setSelectedDept] = useState("ALL");
  const [includeInactive, setIncludeInactive] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [statusMsg, setStatusMsg] = useState({ type: "", text: "" });

  const years = useMemo(() => {
    const curY = now.getFullYear();
    let minY = curY - 1;
    for (const emp of employees) {
      if (emp.joinDate) {
        const y = new Date(emp.joinDate).getFullYear();
        if (!isNaN(y) && y < minY && y >= 2000) minY = y;
      }
    }
    const list = [];
    for (let y = minY; y <= curY + 1; y++) list.push(y);
    return list;
  }, [employees]);

  const locationOptions = useMemo(() => {
    const names = new Set([DEFAULT_LOCATION_NAME]);
    locations.forEach((l) => l?.name && names.add(normalizeLocationName(l.name)));
    departments.forEach((d) => d?.location && names.add(normalizeLocationName(d.location)));
    employees.forEach((e) => e?.location && names.add(normalizeLocationName(e.location)));
    return Array.from(names).sort();
  }, [locations, departments, employees]);

  const deptOptions = useMemo(() => {
    const names = new Set();
    departments.forEach((d) => d?.name && names.add(d.name));
    employees.forEach((e) => e?.department && names.add(e.department));
    return Array.from(names).sort();
  }, [departments, employees]);

  const targetEmployees = useMemo(() => {
    return employees.filter((emp) => {
      if (isSuperAdminRole(emp.role)) return false;
      if (!includeInactive && emp.status !== "ACTIVE") return false;
      if (selectedLocation !== "ALL") {
        if (normalizeLocationName(emp.location).toLowerCase() !== selectedLocation.trim().toLowerCase()) {
          return false;
        }
      }
      if (selectedDept !== "ALL") {
        return (emp.department || "").trim().toLowerCase() === selectedDept.trim().toLowerCase();
      }
      return true;
    });
  }, [employees, selectedLocation, selectedDept, includeInactive]);

  const handleExport = async () => {
    if (targetEmployees.length === 0) {
      setStatusMsg({ type: "error", text: "No employees match the selected filters." });
      return;
    }

    setExporting(true);
    setStatusMsg({ type: "", text: "" });

    try {
      const [attRes, leavesRes, holidaysRes, settingsRes] = await Promise.all([
        fetch(`/api/attendance?year=${selectedYear}&month=${selectedMonth + 1}`),
        fetch("/api/leaves"),
        fetch(`/api/holidays?year=${selectedYear}`),
        fetch("/api/calendar-settings"),
      ]);

      const [attData, leavesData, holidaysData, settingsData] = await Promise.all([
        attRes.json(),
        leavesRes.json(),
        holidaysRes.json(),
        settingsRes.json(),
      ]);

      const attendanceRecords = attData.success && Array.isArray(attData.data) ? attData.data : [];
      const allLeaves = leavesData.success && Array.isArray(leavesData.data) ? leavesData.data : [];
      const holidays = holidaysData.success && Array.isArray(holidaysData.data) ? holidaysData.data : [];
      const calendarSetting = settingsData.success ? settingsData.data : null;

      const offRule = calendarSetting?.weeklyOffDay || "SUNDAY";
      const daysInMonth = new Date(selectedYear, selectedMonth + 1, 0).getDate();
      const monthLabel = `${MONTHS[selectedMonth].label} ${selectedYear}`;
      const monthShort = MONTHS[selectedMonth].short;

      const today = new Date();
      const todayString = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
      const isCurrentMonthSelected =
        selectedYear === today.getFullYear() && selectedMonth === today.getMonth();

      // Index attendance & leaves by userId for O(1) lookup
      const attendanceByUser = {};
      for (const rec of attendanceRecords) {
        if (!attendanceByUser[rec.userId]) attendanceByUser[rec.userId] = {};
        const ds = (rec.date || "").split("T")[0];
        if (ds) attendanceByUser[rec.userId][ds] = rec;
      }

      const leavesByUser = {};
      for (const lv of allLeaves) {
        if (lv.status === "REJECTED") continue;
        if (!leavesByUser[lv.userId]) leavesByUser[lv.userId] = [];
        leavesByUser[lv.userId].push(lv);
      }

      // Build day columns
      const dayHeaders = [];
      for (let d = 1; d <= daysInMonth; d++) {
        dayHeaders.push(`${String(d).padStart(2, "0")}-${monthShort}`);
      }

      const headers = [
        "Employee ID",
        "eTimeTrack ID",
        "Employee Name",
        "Office Location",
        "Department",
        "Designation",
        "Account Status",
        "Month",
        "Total Working Days",
        "Present Days",
        "Absent Days",
        "Biometric Punched Days",
        "Total Biometric Hours",
        "Approved Leaves",
        "Pending Leaves",
        "Holidays",
        "Weekly Offs",
        "Attendance %",
        ...dayHeaders,
      ];

      const rows = [headers.map(csvEscape).join(",")];

      for (const emp of targetEmployees) {
        let joinDateStr = null;
        if (emp.joinDate) {
          const parsedJoin = new Date(emp.joinDate);
          if (!isNaN(parsedJoin.getTime())) {
            joinDateStr = parsedJoin.toISOString().split("T")[0];
          }
        }

        const empAttMap = attendanceByUser[emp.id] || {};
        const empLeaves = leavesByUser[emp.id] || [];

        let weekendCount = 0;
        let holidayCount = 0;
        let leaveApprovedCount = 0;
        let leavePendingCount = 0;
        let remainingWorkingDays = 0;
        let elapsedWorkingDays = 0;
        let presentDays = 0;
        let absentDays = 0;
        let biometricPunchedDays = 0;
        let totalBiometricHours = 0;

        const dayCells = [];

        for (let day = 1; day <= daysInMonth; day++) {
          const dateString = `${selectedYear}-${String(selectedMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
          const empOffRule = emp.weeklyOffDay || offRule;
          const isWeeklyOff = isWeeklyOffForRule(dateString, empOffRule);

          const isPreJoining = joinDateStr ? dateString < joinDateStr : false;
          const isFuture = dateString > todayString;

          const holiday = holidays.find((h) => h.date === dateString);
          const isWorkingDayOverride = Boolean(holiday && holiday.isWorkingDay);
          const isWeekend = !isPreJoining && isWeeklyOff && !isWorkingDayOverride;
          const activeHoliday = !isWorkingDayOverride && !isPreJoining ? holiday : null;

          const leave = !isPreJoining
            ? empLeaves.find((l) => {
                const start = (l.startDate || "").split("T")[0];
                const end = (l.endDate || "").split("T")[0];
                return dateString >= start && dateString <= end;
              })
            : null;

          const rawAtt = !isPreJoining ? empAttMap[dateString] : null;
          const att = rawAtt ? resolveAttendanceDisplay(rawAtt, dateString) : null;
          if (att) {
            biometricPunchedDays++;
            if (typeof att.hoursWorked === "number" && !isNaN(att.hoursWorked)) {
              totalBiometricHours += att.hoursWorked;
            }
          }

          const punchLabel = att
            ? att.exitTime
              ? `${att.entryTime || ""}-${att.exitTime}${att.isDefaultCheckout ? "*" : ""} (${Number(att.hoursWorked || 0).toFixed(1)}h)`
              : `${att.entryTime || "Punch"} (Active)`
            : "";

          if (isPreJoining) {
            dayCells.push("Pre-Joining");
          } else if (activeHoliday) {
            holidayCount++;
            dayCells.push(
              att ? `P [Holiday Duty: ${punchLabel}]` : `Holiday (${activeHoliday.name})`
            );
          } else if (isWeekend) {
            weekendCount++;
            dayCells.push(att ? `P [WO Duty: ${punchLabel}]` : "WO");
          } else if (leave) {
            const weight = leave.isHalfDay ? 0.5 : 1;
            if (leave.status === "APPROVED") {
              leaveApprovedCount += weight;
              dayCells.push(
                leave.isHalfDay
                  ? `Half Leave (${leave.leaveType})${att ? ` + ${punchLabel}` : ""}`
                  : `Leave (${leave.leaveType})`
              );
            } else {
              leavePendingCount += weight;
              dayCells.push(`Pending Leave (${leave.leaveType})`);
            }
          } else if (isCurrentMonthSelected && isFuture) {
            remainingWorkingDays++;
            dayCells.push("Scheduled");
          } else if (att) {
            elapsedWorkingDays++;
            const isLateAbsent =
              Boolean(att.isLateAbsent) && att.officeWorkStatus !== "APPROVED";
            if (isLateAbsent) {
              absentDays++;
              dayCells.push(`A (3rd Late Punch: ${punchLabel})`);
            } else {
              presentDays++;
              const lateTag = att.isLate
                ? ` [Late #${att.lateCountInMonth || 1}]`
                : att.officeWorkStatus === "APPROVED"
                ? " [Office Work]"
                : "";
              dayCells.push(`P (${punchLabel}${lateTag})`);
            }
          } else {
            elapsedWorkingDays++;
            absentDays++;
            dayCells.push("A (Absent - No Check-In)");
          }
        }

        const totalWorkingDays = elapsedWorkingDays + remainingWorkingDays;
        const denom = isCurrentMonthSelected ? elapsedWorkingDays : totalWorkingDays;
        const presentPct = denom > 0 ? `${((presentDays / denom) * 100).toFixed(1)}%` : "0%";

        const rowValues = [
          emp.employeeId || "",
          emp.biometricId || "",
          emp.name || "",
          normalizeLocationName(emp.location),
          emp.department || "",
          emp.designation || "",
          emp.status || "ACTIVE",
          monthLabel,
          totalWorkingDays,
          presentDays,
          absentDays,
          biometricPunchedDays,
          totalBiometricHours.toFixed(2),
          leaveApprovedCount,
          leavePendingCount,
          holidayCount,
          weekendCount,
          presentPct,
          ...dayCells,
        ];

        rows.push(rowValues.map(csvEscape).join(","));
      }

      // Include UTF-8 BOM for proper Excel rendering
      const csvContent = "\uFEFF" + rows.join("\r\n");
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const safeLoc =
        selectedLocation === "ALL" ? "All_Locations" : selectedLocation.replace(/[^a-zA-Z0-9]+/g, "_");
      const safeDept =
        selectedDept === "ALL" ? "All_Depts" : selectedDept.replace(/[^a-zA-Z0-9]+/g, "_");
      link.href = url;
      link.setAttribute(
        "download",
        `Digitech_Attendance_${MONTHS[selectedMonth].short}_${selectedYear}_${safeLoc}_${safeDept}.csv`
      );
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setStatusMsg({
        type: "success",
        text: `Downloaded monthly attendance CSV for ${targetEmployees.length} employee(s) (${monthLabel}).`,
      });
    } catch (err) {
      console.error("Failed to export attendance CSV:", err);
      setStatusMsg({
        type: "error",
        text: "Failed to generate CSV report. Please try again.",
      });
    } finally {
      setExporting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Modal Header */}
        <div className="p-5 sm:p-6 bg-linear-to-r from-slate-900 via-slate-800 to-emerald-950 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5 text-emerald-300" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                Monthly Payroll &amp; HR Export
              </div>
              <h2 className="text-base sm:text-lg font-extrabold">
                Export Attendance CSV
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white/80 hover:text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-5">
          {statusMsg.text && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                statusMsg.type === "success"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : "bg-rose-50 border-rose-200 text-rose-900"
              }`}
            >
              {statusMsg.type === "success" ? (
                <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span className="font-medium">{statusMsg.text}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Month
              </label>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-800 focus:outline-none focus:border-emerald-600"
              >
                {MONTHS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Year
              </label>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-800 focus:outline-none focus:border-emerald-600"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Office Location / City
              </label>
              <select
                value={selectedLocation}
                onChange={(e) => setSelectedLocation(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-800 focus:outline-none focus:border-emerald-600"
              >
                <option value="ALL">All Locations ({locationOptions.length})</option>
                {locationOptions.map((locName) => (
                  <option key={locName} value={locName}>
                    {locName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Department Filter
              </label>
              <select
                value={selectedDept}
                onChange={(e) => setSelectedDept(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-800 focus:outline-none focus:border-emerald-600"
              >
                <option value="ALL">All Accessible Employees ({employees.length})</option>
                {deptOptions.map((deptName) => (
                  <option key={deptName} value={deptName}>
                    {deptName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => setIncludeInactive(e.target.checked)}
              className="accent-emerald-700 rounded"
            />
            <div>
              <div className="text-xs font-bold text-slate-800">
                Include Inactive / Deactivated Employees
              </div>
              <div className="text-[11px] text-slate-500">
                Include former or deactivated accounts in the exported sheet.
              </div>
            </div>
          </label>

          <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 flex items-start gap-2.5">
            <CalendarDays className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div className="text-xs text-emerald-950 leading-relaxed">
              Export includes <strong>{targetEmployees.length}</strong> employee(s) for{" "}
              <strong>
                {MONTHS[selectedMonth].label} {selectedYear}
              </strong>{" "}
              with summary counts (Present, Leaves, Holidays, Weekly Offs, Biometric Hours, Attendance %) and day-by-day In/Out logs.
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-xl transition cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={exporting || targetEmployees.length === 0}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-md shadow-emerald-950/15 transition cursor-pointer disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            {exporting ? "Generating CSV..." : "Download CSV Report"}
          </button>
        </div>
      </div>
    </div>
  );
}
