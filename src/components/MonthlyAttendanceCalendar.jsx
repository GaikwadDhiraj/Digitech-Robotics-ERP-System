"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  PieChart,
  CheckCircle,
  Clock,
  Briefcase,
  Flag,
  ArrowRight,
  CheckCircle2,
  CalendarDays,
  Plus,
  X,
  XCircle,
  AlertCircle,
  LogIn,
  LogOut,
  Award,
  Loader2,
  AlertTriangle,
} from "lucide-react";
import {
  resolveAttendanceDisplay,
  formatDurationLabel,
  computeSlotCutoffLabel,
  isWeeklyOffForRule,
} from "@/lib/attendanceUtils";
import { useBackHandler } from "@/lib/mobileBackHistory";

const MONTHS = [
  { value: 0, label: "January" },
  { value: 1, label: "February" },
  { value: 2, label: "March" },
  { value: 3, label: "April" },
  { value: 4, label: "May" },
  { value: 5, label: "June" },
  { value: 6, label: "July" },
  { value: 7, label: "August" },
  { value: 8, label: "September" },
  { value: 9, label: "October" },
  { value: 10, label: "November" },
  { value: 11, label: "December" },
];

export default function MonthlyAttendanceCalendar({ targetUser, isAdminView = false, onClose }) {
  const [leaves, setLeaves] = useState([]);
  const [balances, setBalances] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [compOffs, setCompOffs] = useState([]);
  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [calendarSetting, setCalendarSetting] = useState({ weeklyOffDay: "SUNDAY" });
  const [loading, setLoading] = useState(true);

  // Extract joining date information for the target employee
  const joinDateStr = useMemo(() => {
    if (!targetUser?.joinDate) return null;
    try {
      const d = new Date(targetUser.joinDate);
      if (isNaN(d.getTime())) return null;
      return d.toISOString().split("T")[0];
    } catch {
      return null;
    }
  }, [targetUser?.joinDate]);

  const joinYear = useMemo(() => {
    if (!joinDateStr) return 2026;
    return parseInt(joinDateStr.split("-")[0], 10);
  }, [joinDateStr]);

  const joinMonth = useMemo(() => {
    if (!joinDateStr) return 0;
    return parseInt(joinDateStr.split("-")[1], 10) - 1; // 0-indexed month
  }, [joinDateStr]);

  const formattedJoinDate = useMemo(() => {
    if (!targetUser?.joinDate) return null;
    try {
      return new Date(targetUser.joinDate).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    } catch {
      return null;
    }
  }, [targetUser?.joinDate]);

  // Month & Year state (primary default is always the current real-world month)
  const [selectedYear, setSelectedYear] = useState(2026);
  const [selectedMonth, setSelectedMonth] = useState(11);

  // Current real-world reference date (initialized with stable default, hydrated in useEffect)
  const [systemToday, setSystemToday] = useState({
    year: 2026,
    month: 11,
    day: 1,
    dateString: "2026-12-01",
  });

  useEffect(() => {
    const now = new Date();
    const curY = now.getFullYear();
    const curM = now.getMonth();
    const curD = now.getDate();
    const ds = `${curY}-${String(curM + 1).padStart(2, "0")}-${String(curD).padStart(2, "0")}`;
    setSystemToday({ year: curY, month: curM, day: curD, dateString: ds });

    // Primary view: always open on the current real-world month & year
    setSelectedYear(curY);
    setSelectedMonth(curM);
  }, [targetUser?.id]);

  // Ensure calendar never shows months prior to employee's joining date
  useEffect(() => {
    if (joinDateStr) {
      if (selectedYear < joinYear || (selectedYear === joinYear && selectedMonth < joinMonth)) {
        setSelectedYear(joinYear);
        setSelectedMonth(joinMonth);
      }
    }
  }, [joinDateStr, joinYear, joinMonth, selectedYear, selectedMonth]);

  // Hover state for Circular Analysis
  const [hoveredSegment, setHoveredSegment] = useState(null);

  // Comp Off Claim Modal State (Employee view only)
  const [isCompOffModalOpen, setIsCompOffModalOpen] = useState(false);
  const [officeWorkModal, setOfficeWorkModal] = useState(null); // { date, entryTime, lateMinutes, lateCountInMonth }
  const [officeWorkReason, setOfficeWorkReason] = useState("");
  const [submittingOfficeWork, setSubmittingOfficeWork] = useState(false);
  useBackHandler(Boolean(isAdminView && onClose && targetUser), () => onClose?.());
  useBackHandler(isCompOffModalOpen, () => setIsCompOffModalOpen(false));
  useBackHandler(Boolean(officeWorkModal), () => setOfficeWorkModal(null));
  const [compOffForm, setCompOffForm] = useState({
    date: "",
    entryTime: "09:30 AM",
    exitTime: "06:30 PM",
    hoursWorked: 8.0,
    reason: "",
  });
  const [submittingCompOff, setSubmittingCompOff] = useState(false);
  const [notification, setNotification] = useState({ type: "", message: "" });

  // Dynamic years list: starts from employee's joining year and capped at current year
  const years = useMemo(() => {
    const list = [];
    const endYear = Math.max(joinYear, systemToday.year);
    for (let y = joinYear; y <= endYear; y++) {
      list.push(y);
    }
    return list;
  }, [joinYear, systemToday.year]);

  // Months available for selected year
  const availableMonths = useMemo(() => {
    return MONTHS.filter((m) => {
      if (selectedYear === joinYear && m.value < joinMonth) return false;
      if (selectedYear === systemToday.year && m.value > systemToday.month) return false;
      return true;
    });
  }, [selectedYear, joinYear, joinMonth, systemToday.year, systemToday.month]);

  const loadData = async () => {
    if (!targetUser?.id) return;
    try {
      setLoading(true);
      const res = await fetch(
        `/api/calendar-data?userId=${encodeURIComponent(targetUser.id)}&year=${selectedYear}`
      );
      const payload = await res.json();

      if (payload.success && payload.data) {
        const d = payload.data;
        if (Array.isArray(d.leaves)) setLeaves(d.leaves);
        if (Array.isArray(d.balances)) setBalances(d.balances);
        if (Array.isArray(d.holidays)) setHolidays(d.holidays);
        if (Array.isArray(d.compOffs)) setCompOffs(d.compOffs);
        if (d.calendarSetting) setCalendarSetting(d.calendarSetting);
        if (Array.isArray(d.attendanceRecords)) {
          setAttendanceRecords(d.attendanceRecords);
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [targetUser?.id, selectedYear]);

  const canGoPrev = useMemo(() => {
    if (!joinDateStr) return true;
    if (selectedYear < joinYear) return false;
    if (selectedYear === joinYear && selectedMonth <= joinMonth) return false;
    return true;
  }, [selectedYear, selectedMonth, joinYear, joinMonth, joinDateStr]);

  const canGoNext = useMemo(() => {
    if (selectedYear > systemToday.year) return false;
    if (selectedYear === systemToday.year && selectedMonth >= systemToday.month) return false;
    return true;
  }, [selectedYear, selectedMonth, systemToday.year, systemToday.month]);

  const prevMonth = () => {
    if (!canGoPrev) return;
    if (selectedMonth === 0) {
      if (selectedYear - 1 >= joinYear) {
        setSelectedMonth(11);
        setSelectedYear((y) => y - 1);
      }
    } else {
      if (!(selectedYear === joinYear && selectedMonth - 1 < joinMonth)) {
        setSelectedMonth((m) => m - 1);
      }
    }
  };

  const nextMonth = () => {
    if (!canGoNext) return;
    if (selectedMonth === 11) {
      if (selectedYear + 1 <= systemToday.year) {
        setSelectedMonth(0);
        setSelectedYear((y) => y + 1);
      }
    } else {
      if (!(selectedYear === systemToday.year && selectedMonth + 1 > systemToday.month)) {
        setSelectedMonth((m) => m + 1);
      }
    }
  };

  const currentMonth = () => {
    setSelectedYear(systemToday.year);
    setSelectedMonth(systemToday.month);
  };

  const handleYearChange = (newYear) => {
    setSelectedYear(newYear);
    if (newYear === joinYear && selectedMonth < joinMonth) {
      setSelectedMonth(joinMonth);
    }
    if (newYear === systemToday.year && selectedMonth > systemToday.month) {
      setSelectedMonth(systemToday.month);
    }
  };

  const monthName = `${MONTHS[selectedMonth].label} ${selectedYear}`;

  const calendarDays = useMemo(() => {
    const firstDayIndex = new Date(selectedYear, selectedMonth, 1).getDay();
    const daysInMonth = new Date(selectedYear, selectedMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(selectedYear, selectedMonth, 0).getDate();

    const days = [];

    for (let i = firstDayIndex - 1; i >= 0; i--) {
      days.push({
        dayNumber: daysInPrevMonth - i,
        dateString: new Date(selectedYear, selectedMonth - 1, daysInPrevMonth - i).toISOString().split("T")[0],
        isCurrentMonth: false,
        isWeekend: false,
      });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const dateString = `${selectedYear}-${String(selectedMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const offRule = calendarSetting?.weeklyOffDay || "SUNDAY";
      const isWeeklyOff = isWeeklyOffForRule(dateString, offRule);
      const isPreJoining = joinDateStr ? dateString < joinDateStr : false;
      const isJoiningDay = joinDateStr ? dateString === joinDateStr : false;

      const isToday = dateString === systemToday.dateString;
      const isFuture = dateString > systemToday.dateString;
      const isPast = dateString < systemToday.dateString;

      const holiday = holidays.find((h) => h.date === dateString);
      const isWorkingDayOverride = holiday && holiday.isWorkingDay;
      const isWeekend = !isPreJoining && isWeeklyOff && !isWorkingDayOverride;
      const requiredHours =
        holiday?.requiredHours && Number(holiday.requiredHours) > 0
          ? Number(holiday.requiredHours)
          : 8;

      const leave = !isPreJoining
        ? leaves.find((l) => {
            if (l.status === "REJECTED") return false;
            const start = l.startDate.split("T")[0];
            const end = l.endDate.split("T")[0];
            return dateString >= start && dateString <= end;
          })
        : null;

      const compOff = !isPreJoining
        ? compOffs.find((c) => {
            const cDate = (c.date || "").split("T")[0];
            return cDate === dateString;
          })
        : null;

      const rawAttendance = !isPreJoining
        ? attendanceRecords.find((a) => (a.date || "").split("T")[0] === dateString)
        : null;
      const attendance = rawAttendance
        ? resolveAttendanceDisplay(rawAttendance, dateString)
        : null;

      days.push({
        dayNumber: day,
        dateString,
        isCurrentMonth: true,
        isWeekend,
        isWorkingDayOverride,
        isPreJoining,
        isJoiningDay,
        isToday,
        isFuture,
        isPast,
        holiday: isWorkingDayOverride || isPreJoining ? null : holiday,
        holidayOverride: holiday,
        requiredHours,
        leave,
        compOff,
        attendance,
      });
    }

    const totalSlots = days.length > 35 ? 42 : 35;
    const remainingSlots = totalSlots - days.length;
    for (let i = 1; i <= remainingSlots; i++) {
      days.push({
        dayNumber: i,
        dateString: new Date(selectedYear, selectedMonth + 1, i).toISOString().split("T")[0],
        isCurrentMonth: false,
        isWeekend: false,
        isToday: false,
        isFuture: true,
        isPast: false,
      });
    }

    return days;
  }, [selectedYear, selectedMonth, holidays, leaves, compOffs, attendanceRecords, calendarSetting, joinDateStr, systemToday]);

  const openOfficeWorkModal = (att, dateStr) => {
    if (isAdminView) return;
    setOfficeWorkModal({
      date: dateStr,
      entryTime: att?.entryTime || "",
      lateMinutes: att?.lateMinutes || 0,
      lateCountInMonth: att?.lateCountInMonth || 1,
      expectedStartTime: att?.expectedStartTime || calendarSetting?.shiftSlot?.startTime || "09:15 AM",
    });
    setOfficeWorkReason("");
  };

  const handleSubmitOfficeWork = async (e) => {
    e.preventDefault();
    if (!officeWorkModal?.date || !officeWorkReason.trim()) return;
    setSubmittingOfficeWork(true);
    setNotification({ type: "", message: "" });
    try {
      const res = await fetch("/api/attendance/office-work", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: targetUser.id,
          date: officeWorkModal.date,
          reason: officeWorkReason.trim(),
        }),
      });
      const data = await res.json();
      if (data.success) {
        setNotification({
          type: "success",
          message: "Office Work request submitted! Once Admin approves it, this late punch will be excused.",
        });
        setOfficeWorkModal(null);
        loadData();
      } else {
        alert(data.error || "Failed to submit Office Work request.");
      }
    } catch {
      alert("Error submitting Office Work request.");
    } finally {
      setSubmittingOfficeWork(false);
    }
  };

  const openCompOffModal = (dateStr) => {
    if (isAdminView) return;
    setCompOffForm({
      date: dateStr,
      entryTime: "09:30 AM",
      exitTime: "06:30 PM",
      hoursWorked: 8.0,
      reason: "",
    });
    setIsCompOffModalOpen(true);
  };

  const handleClaimCompOff = async (e) => {
    e.preventDefault();
    if (!compOffForm.date || !compOffForm.reason) {
      alert("Please provide the reason / work description for working on this off-day.");
      return;
    }
    setSubmittingCompOff(true);
    setNotification({ type: "", message: "" });
    try {
      const res = await fetch("/api/comp-offs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: targetUser.id,
          date: compOffForm.date,
          entryTime: compOffForm.entryTime,
          exitTime: compOffForm.exitTime,
          hoursWorked: parseFloat(compOffForm.hoursWorked) || 8.0,
          reason: compOffForm.reason,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setNotification({
          type: "success",
          message: "Comp Off claim submitted successfully! Admin will review and credit +1 complementary leave to your profile.",
        });
        setIsCompOffModalOpen(false);
        loadData();
      } else {
        alert(data.error || "Failed to submit Comp Off claim.");
      }
    } catch {
      alert("Error submitting Comp Off claim.");
    } finally {
      setSubmittingCompOff(false);
    }
  };

  const analysis = useMemo(() => {
    const currentMonthDays = calendarDays.filter((d) => d.isCurrentMonth);
    const activeServiceDays = currentMonthDays.filter((d) => !d.isPreJoining);
    const preJoiningDays = currentMonthDays.filter((d) => d.isPreJoining).length;
    const totalDays = activeServiceDays.length;

    const isCurrentMonthSelected =
      selectedYear === systemToday.year && selectedMonth === systemToday.month;

    let weekendCount = 0;
    let holidayCount = 0;
    let leaveApprovedCount = 0;
    let leavePendingCount = 0;
    let remainingWorkingDays = 0;
    let elapsedWorkingDays = 0;
    let presentDays = 0;
    let fullHoursDays = 0;
    let under8HoursDays = 0;
    let absentDays = 0;
    const typeWiseLeaves = {};

    activeServiceDays.forEach((d) => {
      if (d.holiday) {
        holidayCount++;
      } else if (d.isWeekend) {
        weekendCount++;
      } else if (d.leave) {
        const weight = d.leave.isHalfDay ? 0.5 : 1;
        if (d.leave.status === "APPROVED") {
          leaveApprovedCount += weight;
        } else {
          leavePendingCount += weight;
        }
        typeWiseLeaves[d.leave.leaveType] = (typeWiseLeaves[d.leave.leaveType] || 0) + weight;
      } else {
        if (isCurrentMonthSelected && d.isFuture) {
          remainingWorkingDays++;
        } else if (d.attendance) {
          elapsedWorkingDays++;
          const isExcusedLateAbsent =
            d.attendance.isLateAbsent && d.attendance.officeWorkStatus !== "APPROVED";
          if (isExcusedLateAbsent) {
            absentDays++;
          } else {
            presentDays++;
            const minReq = d.requiredHours || 8;
            const isUnderTarget =
              Boolean(d.attendance.exitTime) && Number(d.attendance.hoursWorked || 0) < minReq;
            if (isUnderTarget) {
              under8HoursDays++;
            } else {
              fullHoursDays++;
            }
          }
        } else {
          elapsedWorkingDays++;
          absentDays++;
        }
      }
    });

    const totalWorkingDays = elapsedWorkingDays + remainingWorkingDays;
    const denom = isCurrentMonthSelected ? elapsedWorkingDays : totalWorkingDays;
    const presentPercentage = denom > 0 ? ((presentDays / denom) * 100).toFixed(1) : "0.0";
    const totalLeaves = leaveApprovedCount + leavePendingCount;

    return {
      totalDays,
      preJoiningDays,
      weekendCount,
      holidayCount,
      totalWorkingDays,
      elapsedWorkingDays,
      remainingWorkingDays,
      presentDays,
      fullHoursDays,
      under8HoursDays,
      absentDays,
      presentPercentage,
      leaveApprovedCount,
      leavePendingCount,
      totalLeaves,
      typeWiseLeaves,
      isCurrentMonthSelected,
    };
  }, [calendarDays, selectedYear, selectedMonth, systemToday]);

  const totalAllocated = balances.reduce((sum, b) => sum + b.allocatedDays, 0);
  const totalRemaining = balances.reduce((sum, b) => sum + b.remainingDays, 0);

  const circumference = 2 * Math.PI * 38;
  const totalDays = Math.max(1, analysis.totalDays);
  const fullHoursStroke = (analysis.fullHoursDays / totalDays) * circumference;
  const under8Stroke = (analysis.under8HoursDays / totalDays) * circumference;
  const absentStroke = (analysis.absentDays / totalDays) * circumference;
  const remainingWorkingDaysStroke = (analysis.remainingWorkingDays / totalDays) * circumference;
  const leaveApprovedStroke = (analysis.leaveApprovedCount / totalDays) * circumference;
  const leavePendingStroke = (analysis.leavePendingCount / totalDays) * circumference;
  const holidayStroke = (analysis.holidayCount / totalDays) * circumference;
  const weekendStroke = (analysis.weekendCount / totalDays) * circumference;

  let currentOffset = 0;
  currentOffset += fullHoursStroke;
  const under8Offset = currentOffset;
  currentOffset += under8Stroke;
  const absentOffset = currentOffset;
  currentOffset += absentStroke;
  const remainingWorkingDaysOffset = currentOffset;
  currentOffset += remainingWorkingDaysStroke;
  const leaveApprovedOffset = currentOffset;
  currentOffset += leaveApprovedStroke;
  const leavePendingOffset = currentOffset;
  currentOffset += leavePendingStroke;
  const holidayOffset = currentOffset;
  currentOffset += holidayStroke;
  const weekendOffset = currentOffset;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-50 text-rose-900 border border-rose-200">
              {isAdminView ? "Admin Employee Inspection" : "Attendance & Roster"}
            </span>
            {isAdminView && targetUser?.employeeId && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-slate-100 text-slate-800 border border-slate-200">
                {targetUser.employeeId}
              </span>
            )}
            {isAdminView && targetUser?.biometricId && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-teal-50 text-teal-800 border border-teal-200">
                eTimeTrack: {targetUser.biometricId}
              </span>
            )}
            {calendarSetting?.shiftSlot && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                Shift: {calendarSetting.shiftSlot.startTime} - {calendarSetting.shiftSlot.endTime} (Grace till{" "}
                {computeSlotCutoffLabel(calendarSetting.shiftSlot.startTime, calendarSetting.shiftSlot.graceMinutes ?? 15)})
              </span>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight mt-1">
            {isAdminView
              ? `${targetUser?.name || "Employee"} — Monthly Attendance Calendar`
              : "Monthly Attendance & Circular Analysis"}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            {isAdminView
              ? `${targetUser?.designation || "Staff"} • ${targetUser?.department || "Organization"} — Attendance, biometric timings, leaves & annual quota.`
              : "Interactive monthly calendar with direct month dropdown selector, hoverable circular analysis, and working days tracker."}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!isAdminView && (
            <Link
              href="/employee/leaves"
              className="flex items-center gap-2 px-4 py-2 bg-linear-to-r from-rose-800 to-rose-900 hover:from-rose-700 hover:to-rose-800 text-white font-bold text-xs rounded-xl shadow-md shadow-rose-950/20 transition cursor-pointer"
            >
              <span>Apply for Leave</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span>Close Calendar</span>
            </button>
          )}
        </div>
      </div>

      {loading && (
        <div className="flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin text-rose-700" />
          <span>Loading {monthName} attendance &amp; leave records...</span>
        </div>
      )}

      {/* Action Notification */}
      {notification.message && (
        <div
          className={`p-4 rounded-2xl border text-sm flex items-center justify-between gap-3 animate-in fade-in ${
            notification.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          <div className="flex items-center gap-2">
            {notification.type === "success" ? (
              <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
            )}
            <span className="font-semibold">{notification.message}</span>
          </div>
          <button
            onClick={() => setNotification({ type: "", message: "" })}
            className="text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Section 1: Interactive Circular Attendance Analysis */}
      <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 bg-rose-50 text-rose-800 border border-rose-200 rounded-xl">
              <PieChart className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-base text-slate-900">
                Circular Attendance Breakdown ({monthName})
              </h3>
              <p className="text-xs text-slate-500">
                Hover on any circular ring segment or card below to highlight metrics.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-xl flex items-center gap-1.5">
              <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
              {analysis.presentPercentage}% Attendance {analysis.isCurrentMonthSelected ? "(Up to Today)" : "Rate"}
            </span>
          </div>
        </div>

        {analysis.preJoiningDays > 0 && formattedJoinDate && (
          <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900 animate-in fade-in">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Employee joined on <strong>{formattedJoinDate}</strong>. Calendar and working days are active from this date ({analysis.totalDays} active service days this month).
              </span>
            </div>
            <span className="font-bold text-amber-950 bg-amber-100 px-2.5 py-0.5 rounded-lg text-[11px] self-start sm:self-auto shrink-0">
              {analysis.preJoiningDays} Pre-joining days excluded
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center pt-2">
          {/* Interactive SVG Circular Donut */}
          <div className="lg:col-span-4 flex flex-col items-center justify-center p-6 bg-linear-to-b from-slate-50/80 to-white rounded-3xl border border-slate-200/80 relative">
            <div className="relative w-52 h-52 flex items-center justify-center">
              <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                <circle cx="50" cy="50" r="38" fill="transparent" stroke="#f1f5f9" strokeWidth="11" />
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="transparent"
                  stroke="#10b981"
                  strokeWidth={hoveredSegment === "present" ? "14" : "11"}
                  strokeDasharray={`${fullHoursStroke} ${circumference}`}
                  strokeDashoffset="0"
                  className="cursor-pointer transition-all duration-300 hover:opacity-100"
                  style={{
                    opacity: hoveredSegment && hoveredSegment !== "present" ? 0.35 : 1,
                    filter: hoveredSegment === "present" ? "drop-shadow(0 0 6px rgba(16, 185, 129, 0.6))" : "none",
                  }}
                  onMouseEnter={() => setHoveredSegment("present")}
                  onMouseLeave={() => setHoveredSegment(null)}
                />
                {analysis.under8HoursDays > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    fill="transparent"
                    stroke="#f97316"
                    strokeWidth={hoveredSegment === "under8" ? "14" : "11"}
                    strokeDasharray={`${under8Stroke} ${circumference}`}
                    strokeDashoffset={`-${under8Offset}`}
                    className="cursor-pointer transition-all duration-300"
                    style={{
                      opacity: hoveredSegment && hoveredSegment !== "under8" ? 0.35 : 1,
                      filter: hoveredSegment === "under8" ? "drop-shadow(0 0 6px rgba(249, 115, 22, 0.6))" : "none",
                    }}
                    onMouseEnter={() => setHoveredSegment("under8")}
                    onMouseLeave={() => setHoveredSegment(null)}
                  />
                )}
                {analysis.absentDays > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    fill="transparent"
                    stroke="#ef4444"
                    strokeWidth={hoveredSegment === "absent" ? "14" : "11"}
                    strokeDasharray={`${absentStroke} ${circumference}`}
                    strokeDashoffset={`-${absentOffset}`}
                    className="cursor-pointer transition-all duration-300"
                    style={{
                      opacity: hoveredSegment && hoveredSegment !== "absent" ? 0.35 : 1,
                      filter: hoveredSegment === "absent" ? "drop-shadow(0 0 6px rgba(239, 68, 68, 0.6))" : "none",
                    }}
                    onMouseEnter={() => setHoveredSegment("absent")}
                    onMouseLeave={() => setHoveredSegment(null)}
                  />
                )}
                {analysis.remainingWorkingDays > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    fill="transparent"
                    stroke="#0ea5e9"
                    strokeWidth={hoveredSegment === "remaining" ? "14" : "11"}
                    strokeDasharray={`${remainingWorkingDaysStroke} ${circumference}`}
                    strokeDashoffset={`-${remainingWorkingDaysOffset}`}
                    className="cursor-pointer transition-all duration-300"
                    style={{
                      opacity: hoveredSegment && hoveredSegment !== "remaining" ? 0.35 : 1,
                      filter: hoveredSegment === "remaining" ? "drop-shadow(0 0 6px rgba(14, 165, 233, 0.6))" : "none",
                    }}
                    onMouseEnter={() => setHoveredSegment("remaining")}
                    onMouseLeave={() => setHoveredSegment(null)}
                  />
                )}
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="transparent"
                  stroke="#f59e0b"
                  strokeWidth={hoveredSegment === "approved_leave" ? "14" : "11"}
                  strokeDasharray={`${leaveApprovedStroke} ${circumference}`}
                  strokeDashoffset={`-${leaveApprovedOffset}`}
                  className="cursor-pointer transition-all duration-300"
                  style={{
                    opacity: hoveredSegment && hoveredSegment !== "approved_leave" ? 0.35 : 1,
                    filter: hoveredSegment === "approved_leave" ? "drop-shadow(0 0 6px rgba(245, 158, 11, 0.6))" : "none",
                  }}
                  onMouseEnter={() => setHoveredSegment("approved_leave")}
                  onMouseLeave={() => setHoveredSegment(null)}
                />
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="transparent"
                  stroke="#fb923c"
                  strokeWidth={hoveredSegment === "pending_leave" ? "14" : "11"}
                  strokeDasharray={`${leavePendingStroke} ${circumference}`}
                  strokeDashoffset={`-${leavePendingOffset}`}
                  className="cursor-pointer transition-all duration-300"
                  style={{
                    opacity: hoveredSegment && hoveredSegment !== "pending_leave" ? 0.35 : 1,
                    filter: hoveredSegment === "pending_leave" ? "drop-shadow(0 0 6px rgba(251, 146, 60, 0.6))" : "none",
                  }}
                  onMouseEnter={() => setHoveredSegment("pending_leave")}
                  onMouseLeave={() => setHoveredSegment(null)}
                />
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="transparent"
                  stroke="#e11d48"
                  strokeWidth={hoveredSegment === "holiday" ? "14" : "11"}
                  strokeDasharray={`${holidayStroke} ${circumference}`}
                  strokeDashoffset={`-${holidayOffset}`}
                  className="cursor-pointer transition-all duration-300"
                  style={{
                    opacity: hoveredSegment && hoveredSegment !== "holiday" ? 0.35 : 1,
                    filter: hoveredSegment === "holiday" ? "drop-shadow(0 0 6px rgba(225, 29, 72, 0.6))" : "none",
                  }}
                  onMouseEnter={() => setHoveredSegment("holiday")}
                  onMouseLeave={() => setHoveredSegment(null)}
                />
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="transparent"
                  stroke="#6366f1"
                  strokeWidth={hoveredSegment === "weekend" ? "14" : "11"}
                  strokeDasharray={`${weekendStroke} ${circumference}`}
                  strokeDashoffset={`-${weekendOffset}`}
                  className="cursor-pointer transition-all duration-300"
                  style={{
                    opacity: hoveredSegment && hoveredSegment !== "weekend" ? 0.35 : 1,
                    filter: hoveredSegment === "weekend" ? "drop-shadow(0 0 6px rgba(99, 102, 241, 0.6))" : "none",
                  }}
                  onMouseEnter={() => setHoveredSegment("weekend")}
                  onMouseLeave={() => setHoveredSegment(null)}
                />
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none p-3 animate-in fade-in duration-200">
                {hoveredSegment === "present" && (
                  <>
                    <span className="text-3xl font-black text-emerald-600">{analysis.fullHoursDays}</span>
                    <span className="text-[10px] font-black uppercase text-emerald-800 tracking-wider">
                      Full Duty (&ge;8 Hrs)
                    </span>
                    <span className="text-[10px] text-emerald-600 font-bold">{analysis.presentDays} total present ({analysis.presentPercentage}%)</span>
                  </>
                )}
                {hoveredSegment === "under8" && (
                  <>
                    <span className="text-3xl font-black text-orange-600">{analysis.under8HoursDays}</span>
                    <span className="text-[10px] font-black uppercase text-orange-800 tracking-wider">
                      Under 8 Hours
                    </span>
                    <span className="text-[10px] text-orange-600 font-bold">&lt; 8h Worked</span>
                  </>
                )}
                {hoveredSegment === "absent" && (
                  <>
                    <span className="text-3xl font-black text-red-600">{analysis.absentDays}</span>
                    <span className="text-[10px] font-black uppercase text-red-800 tracking-wider">Absent Days</span>
                    <span className="text-[10px] text-red-600 font-bold">No eSSL Check-In</span>
                  </>
                )}
                {hoveredSegment === "remaining" && (
                  <>
                    <span className="text-3xl font-black text-sky-600">{analysis.remainingWorkingDays}</span>
                    <span className="text-[10px] font-black uppercase text-sky-800 tracking-wider">Remaining Days</span>
                    <span className="text-[10px] text-sky-600 font-bold">Upcoming in {MONTHS[selectedMonth].label}</span>
                  </>
                )}
                {hoveredSegment === "approved_leave" && (
                  <>
                    <span className="text-3xl font-black text-amber-600">{analysis.leaveApprovedCount}</span>
                    <span className="text-[10px] font-black uppercase text-amber-800 tracking-wider">Approved Leave</span>
                    <span className="text-[10px] text-amber-600 font-bold">{((analysis.leaveApprovedCount / totalDays) * 100).toFixed(1)}% of month</span>
                  </>
                )}
                {hoveredSegment === "pending_leave" && (
                  <>
                    <span className="text-3xl font-black text-orange-600">{analysis.leavePendingCount}</span>
                    <span className="text-[10px] font-black uppercase text-orange-800 tracking-wider">Pending Leave</span>
                    <span className="text-[10px] text-orange-600 font-bold">{((analysis.leavePendingCount / totalDays) * 100).toFixed(1)}% of month</span>
                  </>
                )}
                {hoveredSegment === "holiday" && (
                  <>
                    <span className="text-3xl font-black text-rose-600">{analysis.holidayCount}</span>
                    <span className="text-[10px] font-black uppercase text-rose-800 tracking-wider">Holidays</span>
                    <span className="text-[10px] text-rose-600 font-bold">{((analysis.holidayCount / totalDays) * 100).toFixed(1)}% of month</span>
                  </>
                )}
                {hoveredSegment === "weekend" && (
                  <>
                    <span className="text-3xl font-black text-indigo-600">{analysis.weekendCount}</span>
                    <span className="text-[10px] font-black uppercase text-indigo-800 tracking-wider">Weekly Offs</span>
                    <span className="text-[10px] text-indigo-600 font-bold">
                      {calendarSetting?.weeklyOffDay === "SATURDAY_SUNDAY"
                        ? "Sat & Sun"
                        : calendarSetting?.weeklyOffDay === "SUNDAY_ALT_SATURDAY"
                        ? "Sun + Alt Sat"
                        : "Every Sunday"}
                    </span>
                  </>
                )}
                {!hoveredSegment && (
                  <>
                    <span className="text-3xl font-black text-slate-900">{analysis.presentDays}</span>
                    <span className="text-[10px] font-black uppercase text-slate-500 tracking-wider">
                      Days Present {analysis.isCurrentMonthSelected ? "(Up to Today)" : ""}
                    </span>
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full mt-0.5">
                      {analysis.presentPercentage}% Rate {analysis.isCurrentMonthSelected && analysis.remainingWorkingDays > 0 ? `• ${analysis.remainingWorkingDays} Days Left` : ""}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="mt-3 text-[11px] text-slate-400 font-medium text-center">
              Hover over colored arcs for details
            </div>
          </div>

          {/* Interactive Cards */}
          <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-3 gap-3.5">
            <div
              onMouseEnter={() => setHoveredSegment("present")}
              onMouseLeave={() => setHoveredSegment(null)}
              className={`p-4 rounded-2xl border transition-all duration-200 cursor-pointer ${
                hoveredSegment === "present"
                  ? "bg-emerald-50 border-emerald-400 ring-2 ring-emerald-500/30 scale-102 shadow-md"
                  : "bg-emerald-50/50 border-emerald-100 hover:border-emerald-300"
              }`}
            >
              <div className="flex items-center justify-between text-emerald-800">
                <span className="text-xs font-bold uppercase tracking-wider">
                  {analysis.isCurrentMonthSelected ? "Present (Up to Today)" : "Present on Duty"}
                </span>
                <div className="w-7 h-7 rounded-lg bg-emerald-500 text-white flex items-center justify-center shadow-xs">
                  <CheckCircle className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-black text-emerald-950">{analysis.presentDays} Days</div>
                <div className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                  {analysis.under8HoursDays > 0
                    ? `${analysis.fullHoursDays} full (≥8h) • ${analysis.under8HoursDays} under 8h`
                    : analysis.isCurrentMonthSelected
                    ? `${analysis.presentPercentage}% rate on ${analysis.elapsedWorkingDays} duty days so far`
                    : `${analysis.presentPercentage}% working efficiency`}
                </div>
              </div>
            </div>

            <div
              onMouseEnter={() => setHoveredSegment("absent")}
              onMouseLeave={() => setHoveredSegment(null)}
              className={`p-4 rounded-2xl border transition-all duration-200 cursor-pointer ${
                hoveredSegment === "absent"
                  ? "bg-red-50 border-red-400 ring-2 ring-red-500/30 scale-102 shadow-md"
                  : "bg-red-50/50 border-red-100 hover:border-red-300"
              }`}
            >
              <div className="flex items-center justify-between text-red-800">
                <span className="text-xs font-bold uppercase tracking-wider">Absent Days</span>
                <div className="w-7 h-7 rounded-lg bg-red-500 text-white flex items-center justify-center shadow-xs">
                  <XCircle className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-black text-red-950">{analysis.absentDays} Days</div>
                <div className="text-[11px] text-red-700 font-semibold mt-0.5">
                  No eSSL check-in recorded
                </div>
              </div>
            </div>

            {analysis.isCurrentMonthSelected && analysis.remainingWorkingDays > 0 ? (
              <div
                onMouseEnter={() => setHoveredSegment("remaining")}
                onMouseLeave={() => setHoveredSegment(null)}
                className={`p-4 rounded-2xl border transition-all duration-200 cursor-pointer ${
                  hoveredSegment === "remaining"
                    ? "bg-sky-50 border-sky-400 ring-2 ring-sky-500/30 scale-102 shadow-md"
                    : "bg-sky-50/50 border-sky-200 hover:border-sky-300"
                }`}
              >
                <div className="flex items-center justify-between text-sky-800">
                  <span className="text-xs font-bold uppercase tracking-wider">Remaining Days</span>
                  <div className="w-7 h-7 rounded-lg bg-sky-500 text-white flex items-center justify-center shadow-xs">
                    <Clock className="w-4 h-4" />
                  </div>
                </div>
                <div className="mt-3">
                  <div className="text-2xl font-black text-sky-950">{analysis.remainingWorkingDays} Days</div>
                  <div className="text-[11px] text-sky-700 font-semibold mt-0.5">
                    Upcoming shifts in {MONTHS[selectedMonth].label}
                  </div>
                </div>
              </div>
            ) : (
              <div
                onMouseEnter={() => setHoveredSegment("approved_leave")}
                onMouseLeave={() => setHoveredSegment(null)}
                className={`p-4 rounded-2xl border transition-all duration-200 cursor-pointer ${
                  hoveredSegment === "approved_leave"
                    ? "bg-amber-50 border-amber-400 ring-2 ring-amber-500/30 scale-102 shadow-md"
                    : "bg-amber-50/50 border-amber-100 hover:border-amber-300"
                }`}
              >
                <div className="flex items-center justify-between text-amber-800">
                  <span className="text-xs font-bold uppercase tracking-wider">Approved Leave</span>
                  <div className="w-7 h-7 rounded-lg bg-amber-500 text-white flex items-center justify-center shadow-xs">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                </div>
                <div className="mt-3">
                  <div className="text-2xl font-black text-amber-950">{analysis.leaveApprovedCount} Days</div>
                  <div className="text-[11px] text-amber-700 font-semibold mt-0.5">Sanctioned by Admin</div>
                </div>
              </div>
            )}

            {analysis.isCurrentMonthSelected && analysis.remainingWorkingDays > 0 ? (
              <div
                onMouseEnter={() => setHoveredSegment("approved_leave")}
                onMouseLeave={() => setHoveredSegment(null)}
                className={`p-4 rounded-2xl border transition-all duration-200 cursor-pointer ${
                  hoveredSegment === "approved_leave"
                    ? "bg-amber-50 border-amber-400 ring-2 ring-amber-500/30 scale-102 shadow-md"
                    : "bg-amber-50/50 border-amber-100 hover:border-amber-300"
                }`}
              >
                <div className="flex items-center justify-between text-amber-800">
                  <span className="text-xs font-bold uppercase tracking-wider">Approved Leave</span>
                  <div className="w-7 h-7 rounded-lg bg-amber-500 text-white flex items-center justify-center shadow-xs">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                </div>
                <div className="mt-3">
                  <div className="text-2xl font-black text-amber-950">{analysis.leaveApprovedCount} Days</div>
                  <div className="text-[11px] text-amber-700 font-semibold mt-0.5">Sanctioned by Admin</div>
                </div>
              </div>
            ) : (
              <div
                onMouseEnter={() => setHoveredSegment("pending_leave")}
                onMouseLeave={() => setHoveredSegment(null)}
                className={`p-4 rounded-2xl border transition-all duration-200 cursor-pointer ${
                  hoveredSegment === "pending_leave"
                    ? "bg-orange-50 border-orange-400 ring-2 ring-orange-500/30 scale-102 shadow-md"
                    : "bg-orange-50/50 border-orange-100 hover:border-orange-300"
                }`}
              >
                <div className="flex items-center justify-between text-orange-800">
                  <span className="text-xs font-bold uppercase tracking-wider">Pending Leave</span>
                  <div className="w-7 h-7 rounded-lg bg-orange-500 text-white flex items-center justify-center shadow-xs">
                    <Clock className="w-4 h-4" />
                  </div>
                </div>
                <div className="mt-3">
                  <div className="text-2xl font-black text-orange-950">{analysis.leavePendingCount} Days</div>
                  <div className="text-[11px] text-orange-700 font-semibold mt-0.5">Awaiting admin review</div>
                </div>
              </div>
            )}

            <div
              onMouseEnter={() => setHoveredSegment("holiday")}
              onMouseLeave={() => setHoveredSegment(null)}
              className={`p-4 rounded-2xl border transition-all duration-200 cursor-pointer ${
                hoveredSegment === "holiday"
                  ? "bg-rose-50 border-rose-400 ring-2 ring-rose-500/30 scale-102 shadow-md"
                  : "bg-rose-50/50 border-rose-100 hover:border-rose-300"
              }`}
            >
              <div className="flex items-center justify-between text-rose-800">
                <span className="text-xs font-bold uppercase tracking-wider">Holidays</span>
                <div className="w-7 h-7 rounded-lg bg-rose-600 text-white flex items-center justify-center shadow-xs">
                  <Flag className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-black text-rose-950">{analysis.holidayCount} Days</div>
                <div className="text-[11px] text-rose-700 font-semibold mt-0.5">Official company holidays</div>
              </div>
            </div>

            <div
              onMouseEnter={() => setHoveredSegment("weekend")}
              onMouseLeave={() => setHoveredSegment(null)}
              className={`p-4 rounded-2xl border transition-all duration-200 cursor-pointer ${
                hoveredSegment === "weekend"
                  ? "bg-indigo-50 border-indigo-400 ring-2 ring-indigo-500/30 scale-102 shadow-md"
                  : "bg-indigo-50/50 border-indigo-100 hover:border-indigo-300"
              }`}
            >
              <div className="flex items-center justify-between text-indigo-800">
                <span className="text-xs font-bold uppercase tracking-wider">Weekly Offs</span>
                <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                  <CalendarDays className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-black text-indigo-950">{analysis.weekendCount} Days</div>
                <div className="text-[11px] text-indigo-700 font-semibold mt-0.5">
                  {calendarSetting?.weeklyOffDay === "SATURDAY_SUNDAY"
                    ? "Sat & Sun"
                    : calendarSetting?.weeklyOffDay === "SUNDAY_ALT_SATURDAY"
                    ? "Sun + Alt Sat"
                    : "Every Sunday"}
                </div>
              </div>
            </div>

            <div className="col-span-2 sm:col-span-3 p-4 rounded-2xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-slate-700 text-white flex items-center justify-center shadow-xs shrink-0">
                  <Briefcase className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Total Working Days ({MONTHS[selectedMonth].label})
                  </span>
                  <div className="text-[11px] text-slate-500 font-semibold">
                    {analysis.isCurrentMonthSelected
                      ? `${analysis.elapsedWorkingDays} duty days elapsed (${analysis.presentDays} present, ${analysis.absentDays} absent) • ${analysis.remainingWorkingDays} upcoming`
                      : `Excluding weekends & holidays (${analysis.presentDays} present, ${analysis.absentDays} absent)`}
                  </div>
                </div>
              </div>
              <div className="text-2xl font-black text-slate-900 shrink-0">
                {analysis.totalWorkingDays} Days
              </div>
            </div>
          </div>
        </div>

        {/* Type-wise Leaves Breakdown */}
        <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-3">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
            Type-wise Leaves in {monthName}:
          </span>
          {Object.keys(analysis.typeWiseLeaves).length === 0 ? (
            <span className="text-xs text-slate-500 italic">No leaves taken in this month.</span>
          ) : (
            Object.entries(analysis.typeWiseLeaves).map(([type, count]) => (
              <span
                key={type}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-900 border border-amber-200"
              >
                <span>{type}:</span>
                <strong className="text-amber-950 font-black">{count} {count === 1 ? "day" : "days"}</strong>
              </span>
            ))
          )}
        </div>
      </div>

      {/* Section 2: Remaining Annual Leaves Analysis */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-rose-700" />
            <h3 className="font-bold text-base text-slate-900">
              Annual Leave Balances Analysis (1 Jan - 31 Dec {selectedYear})
            </h3>
          </div>
          <div className="text-xs text-slate-500 font-medium">
            Overall Balance: <strong className="text-rose-800 font-bold">{totalRemaining} days</strong> remaining out of {totalAllocated} allocated
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {balances.map((b) => {
            const isUnlimited =
              b.isUnlimited || b.leaveType === "On Duty Leave" || b.leaveType === "In Duty Leave";
            const pct = b.allocatedDays > 0 ? (b.remainingDays / b.allocatedDays) * 100 : 0;
            return (
              <div key={b.id} className="p-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 space-y-3 hover:border-rose-300 transition">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 truncate">{b.leaveType}</span>
                  <span className="text-xs font-black text-rose-800 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-lg shrink-0">
                    {isUnlimited ? "No Limit" : `${b.remainingDays} Left`}
                  </span>
                </div>

                <div>
                  <div className="flex justify-between text-xs text-slate-500 mb-1">
                    <span>Used: <strong className="text-slate-800">{b.usedDays}</strong></span>
                    <span>{isUnlimited ? "Unlimited" : <>Allocated: <strong className="text-slate-800">{b.allocatedDays}</strong></>}</span>
                  </div>
                  {!isUnlimited && (
                    <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-rose-700 h-full rounded-full transition-all"
                        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                      />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 3: Monthly Interactive Calendar Grid */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-linear-to-r from-rose-950 via-slate-900 to-rose-950 text-white">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-rose-500/20 border border-rose-500/30 text-rose-200 rounded-xl shadow-xs">
              <CalendarIcon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-lg text-white">{monthName}</h3>
              <p className="text-xs text-slate-300">
                {formattedJoinDate ? `Attendance tracked from joining date: ${formattedJoinDate}` : "Select any month to inspect attendance records"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {formattedJoinDate && (
              <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 border border-white/20 text-xs font-semibold text-rose-200 mr-1">
                <Sparkles className="w-3.5 h-3.5 text-rose-300" />
                <span>Joined: <strong className="text-white">{formattedJoinDate}</strong></span>
              </div>
            )}

            <div className="relative">
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(parseInt(e.target.value, 10))}
                className="bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-xs rounded-xl px-3 py-2 focus:ring-2 focus:ring-rose-500 focus:outline-hidden cursor-pointer"
              >
                {availableMonths.map((m) => (
                  <option key={m.value} value={m.value} className="text-slate-900 bg-white">
                    {m.label}
                    {selectedYear === systemToday.year && m.value === systemToday.month ? " (Current)" : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative">
              <select
                value={selectedYear}
                onChange={(e) => handleYearChange(parseInt(e.target.value, 10))}
                className="bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-xs rounded-xl px-3 py-2 focus:ring-2 focus:ring-rose-500 focus:outline-hidden cursor-pointer"
              >
                {years.map((y) => (
                  <option key={y} value={y} className="text-slate-900 bg-white">
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <button
              onClick={currentMonth}
              disabled={selectedYear === systemToday.year && selectedMonth === systemToday.month}
              className={`px-3 py-2 text-xs font-bold rounded-xl transition ${
                selectedYear === systemToday.year && selectedMonth === systemToday.month
                  ? "text-emerald-200 bg-emerald-900/40 border border-emerald-600/40 cursor-default"
                  : "text-white bg-rose-600 hover:bg-rose-500 border border-rose-400/60 shadow-sm cursor-pointer"
              }`}
            >
              {selectedYear === systemToday.year && selectedMonth === systemToday.month
                ? "Current Month"
                : "Back to Current Month"}
            </button>

            <div className="flex items-center bg-white/10 border border-white/20 rounded-xl p-0.5">
              <button
                onClick={prevMonth}
                disabled={!canGoPrev}
                className={`p-1.5 text-white rounded-lg transition ${
                  !canGoPrev ? "opacity-30 cursor-not-allowed" : "hover:bg-white/20 cursor-pointer"
                }`}
                title={!canGoPrev ? "Cannot view months prior to employee joining date" : "Previous Month"}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={nextMonth}
                disabled={!canGoNext}
                className={`p-1.5 text-white rounded-lg transition ${
                  !canGoNext ? "opacity-30 cursor-not-allowed" : "hover:bg-white/20 cursor-pointer"
                }`}
                title={!canGoNext ? "Cannot view future months beyond current month" : "Next Month"}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Responsive Calendar Body */}
        <div className="overflow-x-auto">
          <div className="min-w-[680px] md:min-w-0">
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-100/70 text-center text-xs font-bold text-slate-500 py-2.5">
              <span className="text-rose-600">Sun</span>
              <span>Mon</span>
              <span>Tue</span>
              <span>Wed</span>
              <span>Thu</span>
              <span>Fri</span>
              <span className="text-indigo-600">Sat</span>
            </div>

            <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 bg-slate-50/20">
              {calendarDays.map((cell, idx) => {
                const isLeave = !!cell.leave;
                const isHoliday = !!cell.holiday;
                const isOff = cell.isWeekend;
                const isPre = cell.isCurrentMonth && cell.isPreJoining;
                const isFutureWorking = cell.isCurrentMonth && !isPre && !isHoliday && !isLeave && !isOff && cell.isFuture;
                const isTodayDuty = cell.isCurrentMonth && !isPre && !isHoliday && !isLeave && !isOff && cell.isToday;
                const isPastDuty = cell.isCurrentMonth && !isPre && !isHoliday && !isLeave && !isOff && cell.isPast;
                const isAbsentDuty =
                  (isPastDuty || isTodayDuty) &&
                  (!cell.attendance ||
                    (cell.attendance.isLateAbsent && cell.attendance.officeWorkStatus !== "APPROVED"));
                const targetDailyHours = cell.requiredHours || 8;
                const isUnder8Hours = Boolean(
                  cell.attendance &&
                  cell.attendance.exitTime &&
                  !(cell.attendance.isLateAbsent && cell.attendance.officeWorkStatus !== "APPROVED") &&
                  Number(cell.attendance.hoursWorked || 0) < targetDailyHours
                );
                const isLateEntry = Boolean(
                  cell.attendance?.isLate && cell.attendance?.officeWorkStatus !== "APPROVED"
                );
                const isLateThirdAbsent = Boolean(
                  cell.attendance?.isLateAbsent && cell.attendance?.officeWorkStatus !== "APPROVED"
                );

                return (
                  <div
                    key={idx}
                    className={`min-h-[110px] p-2 flex flex-col justify-between transition ${
                      !cell.isCurrentMonth
                        ? "bg-slate-50/80 text-slate-300"
                        : isPre
                        ? "bg-slate-100/50 text-slate-400 border-dashed"
                        : cell.isToday
                        ? cell.attendance && !isLateThirdAbsent
                          ? isUnder8Hours
                            ? "bg-orange-50/60 ring-1 ring-inset ring-orange-400"
                            : "bg-emerald-50/40 ring-1 ring-inset ring-emerald-400"
                          : "bg-rose-50/40 ring-1 ring-inset ring-rose-300"
                        : isHoliday
                        ? "bg-rose-50/40"
                        : isLeave
                        ? "bg-amber-50/40"
                        : isOff
                        ? "bg-slate-100/40"
                        : isFutureWorking
                        ? "bg-slate-50/50 text-slate-600"
                        : isAbsentDuty
                        ? "bg-red-50/35 hover:bg-red-50/60"
                        : isUnder8Hours
                        ? "bg-orange-50/45 hover:bg-orange-50/75"
                        : "bg-white hover:bg-emerald-50/20"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`text-xs font-bold ${
                          !cell.isCurrentMonth
                            ? "text-slate-300"
                            : isPre
                            ? "text-slate-400"
                            : cell.isToday
                            ? "text-emerald-700 font-black"
                            : cell.isWeekend
                            ? "text-indigo-600 font-extrabold"
                            : "text-slate-800"
                        }`}
                      >
                        {cell.dayNumber}
                      </span>

                      {cell.isCurrentMonth && !isPre && !isHoliday && !isOff && targetDailyHours < 8 && (
                        <span
                          className="text-[8px] font-bold text-teal-800 bg-teal-50 border border-teal-200 px-1 py-0.2 rounded"
                          title={`Admin reduced daily requirement to ${targetDailyHours}h`}
                        >
                          Min {targetDailyHours}h
                        </span>
                      )}

                      {cell.isCurrentMonth && isPre && (
                        <span className="text-[8px] font-bold text-slate-400 bg-slate-200/70 px-1.5 py-0.2 rounded">
                          Pre-Joining
                        </span>
                      )}

                      {cell.isCurrentMonth && cell.isToday && (
                        <span className="text-[8px] font-black text-emerald-800 bg-emerald-100 border border-emerald-300 px-1.5 py-0.2 rounded flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse"></span>
                          Today
                        </span>
                      )}

                      {cell.isCurrentMonth && isFutureWorking && (
                        <span className="text-[8px] font-bold text-sky-700 bg-sky-50 border border-sky-200 px-1.5 py-0.2 rounded">
                          Remaining
                        </span>
                      )}

                      {cell.isCurrentMonth && !isPre && isOff && !isHoliday && (
                        <span className="text-[9px] font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.2 rounded border border-indigo-100">
                          Off
                        </span>
                      )}
                    </div>

                    <div className="mt-1 flex-1 flex flex-col justify-center">
                      {isPre && (
                        <div className="p-1.5 rounded-lg bg-slate-100/80 border border-slate-200/70 text-slate-400 text-[9px] font-semibold text-center space-y-0.5">
                          <span className="block text-[8px] uppercase tracking-wider font-bold text-slate-400">Prior to Joining</span>
                          <span className="block text-[9px] text-slate-400">Not Employed Yet</span>
                        </div>
                      )}

                      {cell.isCurrentMonth && cell.isJoiningDay && (
                        <div className="mb-1 p-1 rounded-lg bg-rose-100 border border-rose-300 text-rose-900 text-[9px] font-black flex items-center justify-center gap-1 shadow-2xs">
                          <Sparkles className="w-2.5 h-2.5 text-rose-600 shrink-0" />
                          <span>Date of Joining</span>
                        </div>
                      )}

                      {cell.isCurrentMonth && !isPre && isHoliday && (
                        <div className="p-1 rounded-lg bg-rose-100 border border-rose-200 text-rose-900 text-[10px] font-bold leading-tight">
                          <span className="flex items-center gap-1">
                            <Flag className="w-2.5 h-2.5 text-rose-600 shrink-0" />
                            <span className="truncate">{cell.holiday.name}</span>
                          </span>
                        </div>
                      )}

                      {cell.isCurrentMonth && !isPre && isLeave && (
                        <div
                          className={`p-1 rounded-lg border text-[10px] font-bold leading-tight ${
                            cell.leave.status === "APPROVED"
                              ? "bg-emerald-100 border-emerald-300 text-emerald-900"
                              : "bg-amber-100 border-amber-300 text-amber-900"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate">{cell.leave.leaveType}</span>
                            <span className="text-[8px] uppercase">{cell.leave.isHalfDay ? "Half" : "Full"}</span>
                          </div>
                          <div className="text-[9px] font-medium opacity-80">
                            {cell.leave.status === "APPROVED" ? "Approved" : "Pending"}
                          </div>
                        </div>
                      )}

                      {isFutureWorking && (
                        <div className="bg-slate-50/90 border border-slate-200 rounded-lg p-1.5 text-[10px] space-y-1 shadow-2xs">
                          <div className="flex items-center justify-between font-bold text-slate-700">
                            <span className="flex items-center gap-1 text-[9px] text-slate-500 uppercase tracking-wider">
                              <Clock className="w-2.5 h-2.5 text-sky-500" />
                              Remaining
                            </span>
                            <span className="text-[9px] text-sky-700 font-extrabold bg-sky-50 border border-sky-200 px-1 py-0.2 rounded">
                              Scheduled
                            </span>
                          </div>
                          <div className="text-[9px] text-slate-400 font-medium pt-0.5 border-t border-slate-200/60 flex items-center justify-between">
                            <span>Shift: 9h 15m</span>
                            <span>Upcoming</span>
                          </div>
                        </div>
                      )}

                      {isTodayDuty && (
                        cell.attendance ? (
                          <div
                            className={`rounded-lg p-1.5 text-[10px] space-y-1 shadow-2xs ring-2 border ${
                              isLateThirdAbsent
                                ? "bg-red-50 border-red-300 ring-red-500/20"
                                : isUnder8Hours
                                ? "bg-orange-50 border-orange-300 ring-orange-500/20"
                                : "bg-emerald-50 border-emerald-300 ring-emerald-500/20"
                            }`}
                          >
                            <div
                              className={`flex items-center justify-between font-black ${
                                isLateThirdAbsent
                                  ? "text-red-900"
                                  : isUnder8Hours
                                  ? "text-orange-900"
                                  : "text-emerald-900"
                              }`}
                            >
                              <span className="flex items-center gap-1">
                                <span
                                  className={`w-1.5 h-1.5 rounded-full animate-pulse ${
                                    isLateThirdAbsent
                                      ? "bg-red-600"
                                      : isUnder8Hours
                                      ? "bg-orange-500"
                                      : "bg-emerald-600"
                                  }`}
                                ></span>
                                {isLateThirdAbsent
                                  ? "Absent (3rd Late)"
                                  : isUnder8Hours
                                  ? `<${targetDailyHours}h Today`
                                  : "Present (Today)"}
                              </span>
                              <span
                                className={`text-[9px] font-extrabold px-1 py-0.2 rounded ${
                                  isLateThirdAbsent
                                    ? "text-red-800 bg-red-100"
                                    : isUnder8Hours
                                    ? "text-orange-800 bg-orange-100"
                                    : "text-emerald-700 bg-emerald-100"
                                }`}
                              >
                                {cell.attendance.exitTime
                                  ? formatDurationLabel(cell.attendance.hoursWorked)
                                  : "eSSL Live"}
                              </span>
                            </div>
                            <div
                              className={`flex items-center justify-between text-[9px] font-semibold pt-1 border-t ${
                                isLateThirdAbsent
                                  ? "text-red-950 border-red-200/70"
                                  : isUnder8Hours
                                  ? "text-orange-950 border-orange-200/60"
                                  : "text-emerald-950 border-emerald-200/60"
                              }`}
                            >
                              <span className="flex items-center gap-0.5" title="eSSL Check-In Time">
                                <LogIn className={`w-2.5 h-2.5 shrink-0 ${isLateThirdAbsent ? "text-red-700" : isUnder8Hours ? "text-orange-700" : "text-emerald-700"}`} />
                                <strong>{cell.attendance.entryTime || "Checked In"}</strong>
                              </span>
                              <span
                                className="flex items-center gap-0.5"
                                title={
                                  cell.attendance.isDefaultCheckout
                                    ? "Default 06:30 PM check-out applied (no eSSL out-punch)"
                                    : "eSSL Check-Out Time"
                                }
                              >
                                <LogOut className={`w-2.5 h-2.5 shrink-0 ${isLateThirdAbsent ? "text-red-700" : isUnder8Hours ? "text-orange-700" : "text-emerald-700"}`} />
                                <strong>
                                  {cell.attendance.exitTime
                                    ? cell.attendance.isDefaultCheckout
                                      ? `${cell.attendance.exitTime}*`
                                      : cell.attendance.exitTime
                                    : "Active"}
                                </strong>
                              </span>
                            </div>
                            {(isLateEntry || cell.attendance.officeWorkStatus) && (
                              <div className="pt-1 border-t border-black/10 space-y-1">
                                {isLateEntry && (
                                  <div className="flex items-center justify-between text-[8px] font-black text-amber-900 bg-amber-100 px-1 py-0.5 rounded">
                                    <span>Late +{cell.attendance.lateMinutes}m</span>
                                    <span>({cell.attendance.lateCountInMonth || 1}/3)</span>
                                  </div>
                                )}
                                {cell.attendance.officeWorkStatus === "PENDING" ? (
                                  <div className="text-[8px] font-bold text-indigo-800 bg-indigo-100 px-1 py-0.5 rounded text-center">
                                    Office Work Pending
                                  </div>
                                ) : cell.attendance.officeWorkStatus === "APPROVED" ? (
                                  <div className="text-[8px] font-bold text-emerald-800 bg-emerald-100 px-1 py-0.5 rounded text-center">
                                    Office Work Approved
                                  </div>
                                ) : isLateEntry && !isAdminView ? (
                                  <button
                                    type="button"
                                    onClick={() => openOfficeWorkModal(cell.attendance, cell.dateString)}
                                    className="w-full py-0.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-[8px] font-bold cursor-pointer transition"
                                  >
                                    Request Office Work
                                  </button>
                                ) : null}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="bg-red-50/90 border border-red-200 rounded-lg p-1.5 text-[10px] space-y-1 shadow-2xs">
                            <div className="flex items-center justify-between font-black text-red-900">
                              <span className="flex items-center gap-1">
                                <XCircle className="w-2.5 h-2.5 text-red-600 shrink-0" />
                                Absent
                              </span>
                              <span className="text-[8px] text-red-700 font-extrabold bg-red-100 px-1 py-0.2 rounded">
                                No Check-In
                              </span>
                            </div>
                            <div className="text-[9px] text-red-700/90 font-medium pt-0.5 border-t border-red-200/60">
                              No eSSL punch yet
                            </div>
                          </div>
                        )
                      )}

                      {isPastDuty && (
                        cell.attendance ? (
                          <div
                            className={`rounded-lg p-1.5 text-[10px] space-y-1 shadow-2xs border ${
                              isLateThirdAbsent
                                ? "bg-red-50/95 border-red-300"
                                : isUnder8Hours
                                ? "bg-orange-50/95 border-orange-300"
                                : "bg-emerald-50/90 border-emerald-200/90"
                            }`}
                          >
                            <div
                              className={`flex items-center justify-between font-black ${
                                isLateThirdAbsent
                                  ? "text-red-900"
                                  : isUnder8Hours
                                  ? "text-orange-900"
                                  : "text-emerald-900"
                              }`}
                            >
                              <span className="flex items-center gap-1 truncate">
                                {isLateThirdAbsent ? (
                                  <XCircle className="w-2.5 h-2.5 shrink-0 text-red-600" />
                                ) : (
                                  <CheckCircle className={`w-2.5 h-2.5 shrink-0 ${isUnder8Hours ? "text-orange-600" : "text-emerald-600"}`} />
                                )}
                                {isLateThirdAbsent
                                  ? "Absent (3rd Late)"
                                  : cell.attendance.effectiveStatus === "HALF_DAY" && targetDailyHours >= 8
                                  ? `Half Day (<${targetDailyHours}h)`
                                  : isUnder8Hours
                                  ? `< ${targetDailyHours}h Work`
                                  : "Present"}
                              </span>
                              <span
                                title={
                                  cell.attendance.isDefaultCheckout
                                    ? "Calculated using default 06:30 PM checkout"
                                    : "Total hours worked"
                                }
                                className={`text-[9px] font-extrabold px-1 py-0.2 rounded shrink-0 ${
                                  isLateThirdAbsent
                                    ? "text-red-800 bg-red-100"
                                    : isUnder8Hours
                                    ? "text-orange-800 bg-orange-100"
                                    : "text-emerald-700 bg-emerald-100/90"
                                }`}
                              >
                                {formatDurationLabel(cell.attendance.hoursWorked)}
                              </span>
                            </div>
                            <div
                              className={`flex items-center justify-between text-[9px] font-semibold pt-1 border-t ${
                                isLateThirdAbsent
                                  ? "text-red-950 border-red-200/70"
                                  : isUnder8Hours
                                  ? "text-orange-950 border-orange-200/70"
                                  : "text-emerald-950 border-emerald-200/60"
                              }`}
                            >
                              <span className="flex items-center gap-0.5" title="eSSL Check-In Time">
                                <LogIn className={`w-2.5 h-2.5 shrink-0 ${isLateThirdAbsent ? "text-red-700" : isUnder8Hours ? "text-orange-700" : "text-emerald-700"}`} />
                                <strong>{cell.attendance.entryTime || "N/A"}</strong>
                              </span>
                              <span
                                className="flex items-center gap-0.5"
                                title={
                                  cell.attendance.isDefaultCheckout
                                    ? "Default 06:30 PM check-out (forgot to check out)"
                                    : "eSSL Check-Out Time"
                                }
                              >
                                <LogOut className={`w-2.5 h-2.5 shrink-0 ${isLateThirdAbsent ? "text-red-700" : isUnder8Hours ? "text-orange-700" : "text-emerald-700"}`} />
                                <strong>
                                  {cell.attendance.isDefaultCheckout
                                    ? `${cell.attendance.exitTime}*`
                                    : cell.attendance.exitTime || "06:30 PM*"}
                                </strong>
                              </span>
                            </div>
                            {(isLateEntry || cell.attendance.officeWorkStatus) && (
                              <div className="pt-1 border-t border-black/10 space-y-1">
                                {isLateEntry && (
                                  <div className="flex items-center justify-between text-[8px] font-black text-amber-900 bg-amber-100 px-1 py-0.5 rounded">
                                    <span>Late +{cell.attendance.lateMinutes}m</span>
                                    <span>({cell.attendance.lateCountInMonth || 1}/3)</span>
                                  </div>
                                )}
                                {cell.attendance.officeWorkStatus === "PENDING" ? (
                                  <div className="text-[8px] font-bold text-indigo-800 bg-indigo-100 px-1 py-0.5 rounded text-center">
                                    Office Work Pending
                                  </div>
                                ) : cell.attendance.officeWorkStatus === "APPROVED" ? (
                                  <div className="text-[8px] font-bold text-emerald-800 bg-emerald-100 px-1 py-0.5 rounded text-center">
                                    Office Work Approved
                                  </div>
                                ) : isLateEntry && !isAdminView ? (
                                  <button
                                    type="button"
                                    onClick={() => openOfficeWorkModal(cell.attendance, cell.dateString)}
                                    className="w-full py-0.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-[8px] font-bold cursor-pointer transition"
                                  >
                                    Request Office Work
                                  </button>
                                ) : null}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="bg-red-50/95 border border-red-200 rounded-lg p-1.5 text-[10px] space-y-1 shadow-2xs">
                            <div className="flex items-center justify-between font-black text-red-900">
                              <span className="flex items-center gap-1">
                                <XCircle className="w-2.5 h-2.5 text-red-600 shrink-0" />
                                Absent
                              </span>
                              <span className="text-[9px] text-red-700 font-extrabold bg-red-100 px-1 py-0.2 rounded">
                                0h 0m
                              </span>
                            </div>
                            <div className="text-[9px] text-red-700 font-semibold pt-1 border-t border-red-200/60 truncate">
                              No Biometric Check-In
                            </div>
                          </div>
                        )
                      )}

                      {cell.isCurrentMonth && !isPre && (isOff || isHoliday) && !isLeave && (
                        <div className="mt-1 space-y-1">
                          {cell.attendance && !cell.compOff && !cell.isFuture && (
                            <div className="bg-emerald-50/90 border border-emerald-200 rounded-lg px-1.5 py-1 text-[9px] font-semibold text-emerald-900 flex items-center justify-between">
                              <span>In: {cell.attendance.entryTime || "--"}</span>
                              <span>Out: {cell.attendance.exitTime || "Active"}</span>
                            </div>
                          )}
                          {cell.isFuture ? (
                            <div className="p-1 rounded-lg bg-slate-100/70 border border-slate-200/60 text-slate-400 text-[9px] font-semibold text-center">
                              Scheduled Off
                            </div>
                          ) : cell.compOff ? (
                            <div
                              className={`p-1.5 rounded-lg border text-[10px] space-y-1 shadow-2xs ${
                                cell.compOff.status === "APPROVED"
                                  ? "bg-emerald-50 border-emerald-300 text-emerald-950"
                                  : cell.compOff.status === "REJECTED"
                                  ? "bg-rose-50 border-rose-300 text-rose-950"
                                  : "bg-amber-50 border-amber-300 text-amber-950"
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-extrabold flex items-center gap-1 truncate">
                                  {cell.compOff.status === "APPROVED" ? (
                                    <>
                                      <Award className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
                                      <span>
                                        {cell.compOff.isExpired ? "Comp Off (Expired)" : "Comp Off (Valid 60D)"}
                                      </span>
                                    </>
                                  ) : cell.compOff.status === "REJECTED" ? (
                                    <span>Comp Off: Rejected</span>
                                  ) : (
                                    <>
                                      <Clock className="w-2.5 h-2.5 text-amber-600 shrink-0" />
                                      <span>Comp Off Claim</span>
                                    </>
                                  )}
                                </span>
                                <span
                                  className={`text-[8px] font-black uppercase px-1 py-0.2 rounded ${
                                    cell.compOff.status === "APPROVED"
                                      ? cell.compOff.isExpired
                                        ? "bg-rose-100 text-rose-800"
                                        : "bg-emerald-200 text-emerald-900"
                                      : cell.compOff.status === "REJECTED"
                                      ? "bg-rose-200 text-rose-900"
                                      : "bg-amber-200 text-amber-900"
                                  }`}
                                >
                                  {cell.compOff.status === "APPROVED"
                                    ? cell.compOff.isExpired
                                      ? "EXPIRED"
                                      : "+1 DAY"
                                    : cell.compOff.status}
                                </span>
                              </div>
                              <div className="text-[9px] font-semibold opacity-90 flex items-center justify-between pt-0.5 border-t border-black/5">
                                <span>In: {cell.compOff.entryTime}</span>
                                <span>Out: {cell.compOff.exitTime}</span>
                              </div>
                            </div>
                          ) : !isAdminView ? (
                            <button
                              type="button"
                              onClick={() => openCompOffModal(cell.dateString)}
                              className="w-full text-center py-1 px-1.5 rounded-lg border border-dashed border-rose-300/90 bg-rose-50/70 hover:bg-rose-100 text-rose-900 font-bold text-[9px] transition cursor-pointer flex items-center justify-center gap-1 shadow-2xs group"
                              title="Worked on this off-day? Click to claim +1 Complementary Leave"
                            >
                              <Plus className="w-2.5 h-2.5 text-rose-600 group-hover:scale-115 transition" />
                              <span>Claim Comp Off</span>
                            </button>
                          ) : (
                            <div className="p-1 rounded-lg bg-slate-100/70 border border-slate-200/60 text-slate-400 text-[9px] font-semibold text-center">
                              Off Day
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Calendar Legend */}
        <div className="p-4 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between text-xs text-slate-600 gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-semibold text-slate-800">Status Legend:</span>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-emerald-500" />
              <span className="font-semibold text-emerald-800">Present (&ge;8 Hrs • 6:30 PM* Default Out if missed)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-orange-500" />
              <span className="font-semibold text-orange-800">Less Than 8 Hours Worked (&lt;8h)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-red-500" />
              <span className="font-semibold text-red-800">Absent (No Biometric Check-In)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-sky-500" />
              <span className="font-semibold text-sky-800">Remaining Working Day (Upcoming)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-amber-500" />
              <span>Approved Leave</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-orange-400" />
              <span>Pending Leave</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-emerald-600" />
              <span className="font-bold text-emerald-800">Comp Off (+1 Credited)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-rose-600" />
              <span>Company / National Holiday</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-indigo-500" />
              <span>Weekly Off</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-slate-300 border border-slate-400" />
              <span className="text-slate-500">Prior to Joining (Inactive)</span>
            </div>
          </div>

          <div className="text-slate-400 text-[11px] font-medium">
            Annual Period: 1 Jan - 31 Dec {selectedYear}
          </div>
        </div>
      </div>

      {/* COMP OFF CLAIM MODAL (Employee View Only) */}
      {!isAdminView && isCompOffModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-linear-to-r from-rose-950 via-slate-900 to-rose-950 text-white">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-rose-500/20 border border-rose-500/30 text-rose-200 rounded-xl">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-white">Claim Compensatory Off</h3>
                  <p className="text-xs text-rose-200">Weekend / Holiday Office Duty</p>
                </div>
              </div>
              <button
                onClick={() => setIsCompOffModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleClaimCompOff} className="p-6 space-y-4">
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span className="leading-relaxed">
                  If you worked at the office on this off-day, submit your entry (login) and exit (logout) times. Once approved by Admin, <strong>+1 Complementary Leave</strong> will be added to your profile leave balance for year {selectedYear}.
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Off-Day Date <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={compOffForm.date}
                  readOnly
                  className="w-full text-xs font-bold bg-slate-100 border border-slate-200 rounded-xl px-3 py-2 text-slate-700 cursor-not-allowed"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Login (Entry Time) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={compOffForm.entryTime}
                    onChange={(e) => setCompOffForm((p) => ({ ...p, entryTime: e.target.value }))}
                    placeholder="09:30 AM"
                    required
                    className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:ring-2 focus:ring-rose-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Logout (Exit Time) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={compOffForm.exitTime}
                    onChange={(e) => setCompOffForm((p) => ({ ...p, exitTime: e.target.value }))}
                    placeholder="06:30 PM"
                    required
                    className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:ring-2 focus:ring-rose-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Hours Worked
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  max="16"
                  value={compOffForm.hoursWorked}
                  onChange={(e) => setCompOffForm((p) => ({ ...p, hoursWorked: e.target.value }))}
                  className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Work / Project Description <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows="3"
                  value={compOffForm.reason}
                  onChange={(e) => setCompOffForm((p) => ({ ...p, reason: e.target.value }))}
                  placeholder="e.g. Factory robotics cell calibration, urgency testing, on-site commissioning..."
                  required
                  className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3 text-slate-900 focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsCompOffModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingCompOff}
                  className="px-5 py-2.5 bg-linear-to-r from-rose-800 to-rose-900 hover:from-rose-700 hover:to-rose-800 text-white font-bold text-xs rounded-xl shadow-xs transition disabled:opacity-60 cursor-pointer"
                >
                  {submittingCompOff ? "Submitting..." : "Submit Claim for Sanction"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Request Office Work Waiver for Late Check-In */}
      {officeWorkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-linear-to-r from-indigo-950 via-slate-900 to-indigo-950 text-white">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 rounded-xl">
                  <Briefcase className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-white">Request Office Work Exception</h3>
                  <p className="text-xs text-indigo-200">
                    Excuse late biometric check-in ({officeWorkModal.date})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOfficeWorkModal(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitOfficeWork} className="p-6 space-y-4">
              <div className="p-3.5 rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-950 text-xs space-y-1">
                <div>
                  <strong>Punch-In:</strong> {officeWorkModal.entryTime} (Expected:{" "}
                  {officeWorkModal.expectedStartTime}, Late #{officeWorkModal.lateCountInMonth}/3)
                </div>
                <p className="text-[11px] text-indigo-700">
                  Once approved by Admin, this late check-in will be removed from your monthly late count (and any 3rd-late Absent penalty will be lifted).
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Official / Office Work Reason <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows="3"
                  required
                  value={officeWorkReason}
                  onChange={(e) => setOfficeWorkReason(e.target.value)}
                  placeholder="e.g. Morning client site visit, vendor pickup before reaching office..."
                  className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3 text-slate-900 focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setOfficeWorkModal(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingOfficeWork}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-xs transition disabled:opacity-60 cursor-pointer"
                >
                  {submittingOfficeWork ? "Submitting..." : "Submit Office Work Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
