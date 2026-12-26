export const DEFAULT_CHECKOUT_LABEL = "06:30 PM";
export const DEFAULT_CHECKOUT_MINUTES = 18 * 60 + 30; // 6:30 PM IST

export function getIstDateTimeParts(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (isNaN(d.getTime())) {
    return { dateString: "", minutesSinceMidnight: 0 };
  }

  const dateParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);

  const timeParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);

  const hourPart = timeParts.find((p) => p.type === "hour")?.value || "0";
  const minPart = timeParts.find((p) => p.type === "minute")?.value || "0";
  const hour = parseInt(hourPart, 10) % 24;
  const minute = parseInt(minPart, 10);

  return {
    dateString: dateParts,
    minutesSinceMidnight: hour * 60 + minute,
  };
}

export function parseEntryTimeMinutes(entryTime) {
  if (!entryTime || typeof entryTime !== "string") return null;
  const trimmed = entryTime.trim();
  const m12 = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (m12) {
    let hour = parseInt(m12[1], 10);
    const minute = parseInt(m12[2], 10);
    const mer = m12[3].toUpperCase();
    if (mer === "AM" && hour === 12) hour = 0;
    if (mer === "PM" && hour !== 12) hour += 12;
    return hour * 60 + minute;
  }
  const m24 = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (m24) {
    const hour = parseInt(m24[1], 10) % 24;
    const minute = parseInt(m24[2], 10);
    return hour * 60 + minute;
  }
  return null;
}

export function formatMinutes12h(totalMinutes) {
  const minsNorm = ((Math.round(Number(totalMinutes) || 0) % 1440) + 1440) % 1440;
  const hour24 = Math.floor(minsNorm / 60);
  const minute = minsNorm % 60;
  const mer = hour24 >= 12 ? "PM" : "AM";
  let hour12 = hour24 % 12;
  if (hour12 === 0) hour12 = 12;
  return `${String(hour12).padStart(2, "0")}:${String(minute).padStart(2, "0")} ${mer}`;
}

export function computeSlotCutoffLabel(startTime, graceMinutes = 15) {
  const startMins = parseEntryTimeMinutes(startTime);
  if (startMins === null) return startTime || "";
  return formatMinutes12h(startMins + (Number(graceMinutes) || 0));
}

export function isWeeklyOffForRule(dateString, offRule = "SUNDAY") {
  if (!dateString || typeof dateString !== "string") return false;
  const parts = dateString.split("T")[0].split("-");
  if (parts.length !== 3) return false;
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  const d = parseInt(parts[2], 10);
  if (!y || !m || !d) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayOfWeek = dt.getUTCDay(); // 0 = Sun, 6 = Sat

  if (offRule === "SATURDAY_SUNDAY") {
    return dayOfWeek === 0 || dayOfWeek === 6;
  }
  if (offRule === "SUNDAY_ALT_SATURDAY") {
    const satOcc = Math.ceil(d / 7);
    return dayOfWeek === 0 || (dayOfWeek === 6 && (satOcc === 2 || satOcc === 4));
  }
  return dayOfWeek === 0;
}

/**
 * Resolves displayable attendance fields for a given date.
 * If an employee checked in (eSSL punch exists) but forgot to check out,
 * applies default checkout at 06:30 PM on past dates (or today once 6:30 PM IST passes).
 */
export function resolveAttendanceDisplay(attendance, dateString, nowInput = new Date()) {
  if (!attendance) return null;

  const entryTime = attendance.entryTime || "Checked In";
  const rawExit = typeof attendance.exitTime === "string" ? attendance.exitTime.trim() : "";

  if (rawExit) {
    return {
      ...attendance,
      entryTime,
      exitTime: rawExit,
      hoursWorked: Number(attendance.hoursWorked || 0),
      isDefaultCheckout: false,
      effectiveStatus: attendance.status || "PRESENT",
    };
  }

  const nowIst = getIstDateTimeParts(nowInput);
  const isPastDate = Boolean(dateString && nowIst.dateString && dateString < nowIst.dateString);
  const isTodayAfterDefaultCheckout =
    Boolean(dateString && nowIst.dateString && dateString === nowIst.dateString) &&
    nowIst.minutesSinceMidnight >= DEFAULT_CHECKOUT_MINUTES;

  if (isPastDate || isTodayAfterDefaultCheckout) {
    let entryMinutes = null;
    if (attendance.firstPunchAt) {
      entryMinutes = getIstDateTimeParts(attendance.firstPunchAt).minutesSinceMidnight;
    }
    if (entryMinutes === null) {
      entryMinutes = parseEntryTimeMinutes(entryTime);
    }

    const workedMinutes =
      entryMinutes !== null ? Math.max(0, DEFAULT_CHECKOUT_MINUTES - entryMinutes) : 0;
    const hoursWorked = parseFloat((workedMinutes / 60).toFixed(2));

    return {
      ...attendance,
      entryTime,
      exitTime: DEFAULT_CHECKOUT_LABEL,
      hoursWorked,
      isDefaultCheckout: true,
      effectiveStatus: hoursWorked > 0 && hoursWorked < 4.5 ? "HALF_DAY" : "PRESENT",
    };
  }

  return {
    ...attendance,
    entryTime,
    exitTime: null,
    hoursWorked: 0,
    isDefaultCheckout: false,
    effectiveStatus: attendance.status || "ACTIVE",
  };
}

export function formatDurationLabel(hoursWorked) {
  const totalMins = Math.max(0, Math.round((Number(hoursWorked) || 0) * 60));
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return `${h}h ${m}m`;
}
