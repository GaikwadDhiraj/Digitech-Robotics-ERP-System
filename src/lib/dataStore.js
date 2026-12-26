import { prisma } from "./prisma.js";
import {
  notifyAdmins,
  notifyUser,
  ensureTomorrowHolidayNotifications,
} from "./notifications.js";
import {
  normalizeDeptPermissions,
  normalizeUserPermissions,
  DEFAULT_LOCATION_NAME,
  ALL_LOCATIONS_VALUE,
  normalizeLocationName,
  isSuperAdminRole,
} from "./permissions.js";
import {
  resolveAttendanceDisplay,
  parseEntryTimeMinutes,
  getIstDateTimeParts,
  isWeeklyOffForRule,
} from "./attendanceUtils.js";
import {
  sendNewEmployeeWelcomeEmail,
  sendLeaveApplicationAdminEmail,
} from "./mailer.js";

export function getCurrentIstYear() {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
  });
  return parseInt(fmt.format(new Date()), 10) || new Date().getFullYear();
}

function isCompOffPolicyOrType(name, code = "") {
  const cleanName = String(name || "").trim().toLowerCase();
  const cleanCode = String(code || "").trim().toUpperCase();
  return cleanCode === "CO" || cleanName === "compensatory off" || cleanName === "comp off";
}

// Default leave policies for the year (1 Jan - 31 Dec)
const defaultLeavePolicies = [
  {
    id: "policy-1",
    name: "Casual Leave",
    code: "CL",
    defaultDaysPerYear: 12,
    description: "Paid leave for personal matters, emergency errands, or short breaks.",
    color: "indigo",
  },
  {
    id: "policy-2",
    name: "Sick Leave",
    code: "SL",
    defaultDaysPerYear: 10,
    description: "Medical leave for illness, medical appointments, and recovery.",
    color: "rose",
  },
  {
    id: "policy-3",
    name: "Annual Leave",
    code: "AL",
    defaultDaysPerYear: 15,
    description: "Earned annual vacation leave for rest and rejuvenation.",
    color: "emerald",
  },
  {
    id: "policy-4",
    name: "Emergency Leave",
    code: "EL",
    defaultDaysPerYear: 5,
    description: "Immediate leave for unforeseen personal or family emergencies.",
    color: "amber",
  },
  {
    id: "policy-comp",
    name: "Compensatory Off",
    code: "CO",
    defaultDaysPerYear: 0,
    description: "Earned complementary leave for approved weekend/holiday duty (+1 per approved claim). Valid for 60 days from worked date.",
    color: "teal",
  },
  {
    id: "policy-duty",
    name: "On Duty Leave",
    code: "OD",
    defaultDaysPerYear: 0,
    isUnlimited: true,
    description: "Official company on-duty assignments, external client visits, conferences, and offsite duty with no quota limit.",
    color: "sky",
  },
];

// Comprehensive Indian National & Gazetted Public Holidays calendar generator
function getStandardNationalHolidays(year = getCurrentIstYear()) {
  const y = parseInt(year, 10) || getCurrentIstYear();

  // Fixed Date National & Gazetted Public Holidays (same date every year across the calendar)
  const fixed = [
    { name: "New Year's Day", date: `${y}-01-01`, type: "NATIONAL" },
    { name: "Makar Sankranti / Pongal", date: `${y}-01-14`, type: "FESTIVAL" },
    { name: "Republic Day", date: `${y}-01-26`, type: "NATIONAL" },
    { name: "Chhatrapati Shivaji Maharaj Jayanti", date: `${y}-02-19`, type: "FESTIVAL" },
    { name: "Dr. B.R. Ambedkar Jayanti", date: `${y}-04-14`, type: "NATIONAL" },
    { name: "Maharashtra Day / Labour Day", date: `${y}-05-01`, type: "NATIONAL" },
    { name: "Independence Day", date: `${y}-08-15`, type: "NATIONAL" },
    { name: "Mahatma Gandhi Jayanti", date: `${y}-10-02`, type: "NATIONAL" },
    { name: "Christmas Day", date: `${y}-12-25`, type: "NATIONAL" },
  ];

  // Lunar / Gazetted festivals specific to each calendar year
  const yearSpecific = {
    2025: [
      { name: "Maha Shivratri", date: "2025-02-26", type: "FESTIVAL" },
      { name: "Holi / Dhulivandan", date: "2025-03-14", type: "FESTIVAL" },
      { name: "Gudi Padwa", date: "2025-03-30", type: "FESTIVAL" },
      { name: "Eid-ul-Fitr (Ramzan Eid)", date: "2025-03-31", type: "FESTIVAL" },
      { name: "Good Friday", date: "2025-04-18", type: "FESTIVAL" },
      { name: "Buddha Purnima", date: "2025-05-12", type: "FESTIVAL" },
      { name: "Eid-ul-Adha (Bakrid)", date: "2025-06-07", type: "FESTIVAL" },
      { name: "Ganesh Chaturthi", date: "2025-08-27", type: "FESTIVAL" },
      { name: "Dussehra (Vijayadashami)", date: "2025-10-02", type: "FESTIVAL" },
      { name: "Diwali (Laxmi Pujan)", date: "2025-10-20", type: "FESTIVAL" },
      { name: "Govardhan Puja / Balipratipada", date: "2025-10-22", type: "FESTIVAL" },
      { name: "Bhai Dooj", date: "2025-10-23", type: "FESTIVAL" },
      { name: "Guru Nanak Jayanti", date: "2025-11-05", type: "FESTIVAL" },
    ],
    2026: [
      { name: "Maha Shivratri", date: "2026-02-15", type: "FESTIVAL" },
      { name: "Holi / Dhulivandan", date: "2026-03-04", type: "FESTIVAL" },
      { name: "Gudi Padwa / Ugadi", date: "2026-03-19", type: "FESTIVAL" },
      { name: "Eid-ul-Fitr (Ramzan Eid)", date: "2026-03-21", type: "FESTIVAL" },
      { name: "Good Friday", date: "2026-04-03", type: "FESTIVAL" },
      { name: "Mahavir Jayanti", date: "2026-04-01", type: "FESTIVAL" },
      { name: "Buddha Purnima", date: "2026-05-31", type: "FESTIVAL" },
      { name: "Eid-ul-Adha (Bakrid)", date: "2026-05-27", type: "FESTIVAL" },
      { name: "Muharram", date: "2026-06-26", type: "FESTIVAL" },
      { name: "Raksha Bandhan", date: "2026-08-28", type: "FESTIVAL" },
      { name: "Janmashtami", date: "2026-09-04", type: "FESTIVAL" },
      { name: "Ganesh Chaturthi", date: "2026-09-14", type: "FESTIVAL" },
      { name: "Eid-e-Milad", date: "2026-08-26", type: "FESTIVAL" },
      { name: "Dussehra (Vijayadashami)", date: "2026-10-20", type: "FESTIVAL" },
      { name: "Diwali (Laxmi Pujan)", date: "2026-11-08", type: "FESTIVAL" },
      { name: "Govardhan Puja / Balipratipada", date: "2026-11-10", type: "FESTIVAL" },
      { name: "Bhai Dooj", date: "2026-11-11", type: "FESTIVAL" },
      { name: "Guru Nanak Jayanti", date: "2026-11-24", type: "FESTIVAL" },
    ],
    2027: [
      { name: "Maha Shivratri", date: "2027-03-07", type: "FESTIVAL" },
      { name: "Holi / Dhulivandan", date: "2027-03-23", type: "FESTIVAL" },
      { name: "Good Friday", date: "2027-03-26", type: "FESTIVAL" },
      { name: "Gudi Padwa", date: "2027-04-07", type: "FESTIVAL" },
      { name: "Eid-ul-Fitr (Ramzan Eid)", date: "2027-04-09", type: "FESTIVAL" },
      { name: "Buddha Purnima", date: "2027-05-20", type: "FESTIVAL" },
      { name: "Eid-ul-Adha (Bakrid)", date: "2027-05-17", type: "FESTIVAL" },
      { name: "Ganesh Chaturthi", date: "2027-09-04", type: "FESTIVAL" },
      { name: "Dussehra (Vijayadashami)", date: "2027-10-10", type: "FESTIVAL" },
      { name: "Diwali (Laxmi Pujan)", date: "2027-10-29", type: "FESTIVAL" },
      { name: "Govardhan Puja / Balipratipada", date: "2027-10-31", type: "FESTIVAL" },
      { name: "Bhai Dooj", date: "2027-11-01", type: "FESTIVAL" },
      { name: "Guru Nanak Jayanti", date: "2027-11-14", type: "FESTIVAL" },
    ],
  };

  const festivals = yearSpecific[y] || [];
  return [...fixed, ...festivals].map((h, i) => ({
    id: `nat-${y}-${i}-${h.date}`,
    name: h.name,
    date: h.date,
    type: h.type,
    isWorkingDay: false,
  }));
}

// Fixed Holidays default seed list for current year
const fixedHolidays = getStandardNationalHolidays(getCurrentIstYear());

// Default Office Locations
const defaultLocations = [
  { id: "loc-sb-road", name: DEFAULT_LOCATION_NAME, city: "Pune", address: "SB Road Office" },
];

// Default Departments for the organization
const defaultDepartments = [
  { id: "dept-admin", name: "Admin Department", code: "ADM", location: ALL_LOCATIONS_VALUE, description: "Executive administration, management, and system governance.", headName: "Dhiraj Gaikwad" },
  { id: "dept-manager", name: "Manager", code: "MGR", location: ALL_LOCATIONS_VALUE, description: "Cross-branch & branch leadership overseeing operations, staff, and attendance.", headName: "" },
  { id: "dept-1", name: "Robotics Engineering", code: "ROB-ENG", location: DEFAULT_LOCATION_NAME, description: "Design, prototyping, and assembly of robotic systems.", headName: "Dhiraj Gaikwad" },
  { id: "dept-2", name: "Industrial Automation", code: "IND-AUTO", location: DEFAULT_LOCATION_NAME, description: "PLC programming, SCADA, and factory automated cells.", headName: "Automation Lead" },
  { id: "dept-3", name: "Software Development", code: "SFT-DEV", location: DEFAULT_LOCATION_NAME, description: "Cloud software, ERP, firmware, and AI algorithms.", headName: "Software Lead" },
  { id: "dept-4", name: "Operations & HR", code: "OPS-HR", location: DEFAULT_LOCATION_NAME, description: "Human resources, workplace administration, and compliance.", headName: "Operations Head" },
  { id: "dept-5", name: "Research & Development", code: "RND-DEPT", location: DEFAULT_LOCATION_NAME, description: "Next-gen autonomous mobile robots and computer vision.", headName: "R&D Lead" },
];

// Initial Admin Account
const initialEmployees = [
  {
    id: "admin-1",
    employeeId: "DG-26-0001",
    name: "Dhiraj Gaikwad",
    email: "dvgaikwad333@gmail.com",
    personalEmail: "dvgaikwad333@gmail.com",
    phone: "+91 98765 43210",
    location: DEFAULT_LOCATION_NAME,
    department: "Administration",
    designation: "Administrator / MD",
    role: "SUPER_ADMIN",
    status: "ACTIVE",
    salary: 1500000,
    joinDate: new Date("2026-01-01").toISOString(),
    bio: "Digitech Robotics Administrator",
    avatarUrl: "",
    bankDetailsLocked: true,
    bankEditRequested: false,
    resumeUrl: null,
    resumeName: null,
    aadharDocUrl: null,
    aadharDocName: null,
    panDocUrl: null,
    panDocName: null,
    bankDocUrl: null,
    bankDocName: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

// Helper to seed annual leave balances for an employee
function generateInitialBalancesForUser(userId, year = getCurrentIstYear()) {
  return defaultLeavePolicies.map((policy) => {
    const initialDays = isCompOffPolicyOrType(policy.name, policy.code) ? 0 : policy.defaultDaysPerYear;
    return {
      id: `bal-${userId}-${policy.code}-${year}`,
      userId,
      year,
      leaveType: policy.name,
      allocatedDays: initialDays,
      usedDays: 0,
      remainingDays: initialDays,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  });
}

// Initial leaves (empty - clean system)
const initialLeaves = [];

// In-memory global store so state persists across API routes during dev
const globalMemory = globalThis;
if (!globalMemory.__ERP_EMPLOYEES__) {
  globalMemory.__ERP_EMPLOYEES__ = [...initialEmployees];
}
if (!globalMemory.__ERP_POLICIES__) {
  globalMemory.__ERP_POLICIES__ = [...defaultLeavePolicies];
}
if (!globalMemory.__ERP_BALANCES__) {
  globalMemory.__ERP_BALANCES__ = [];
  globalMemory.__ERP_EMPLOYEES__.forEach((emp) => {
    globalMemory.__ERP_BALANCES__.push(...generateInitialBalancesForUser(emp.id));
  });
}
if (!globalMemory.__ERP_LEAVES__) {
  globalMemory.__ERP_LEAVES__ = [...initialLeaves];
}
if (!globalMemory.__ERP_HOLIDAYS__) {
  globalMemory.__ERP_HOLIDAYS__ = [...fixedHolidays];
}
if (!globalMemory.__ERP_DEPARTMENTS__) {
  globalMemory.__ERP_DEPARTMENTS__ = [...defaultDepartments];
}
if (!globalMemory.__ERP_LOCATIONS__) {
  globalMemory.__ERP_LOCATIONS__ = [...defaultLocations];
}
if (!globalMemory.__ERP_COMP_OFFS__) {
  globalMemory.__ERP_COMP_OFFS__ = [];
}
if (!globalMemory.__ERP_CALENDAR_SETTING__) {
  globalMemory.__ERP_CALENDAR_SETTING__ = {
    id: "default-org-calendar",
    weeklyOffDay: "SUNDAY",
    defaultStartTime: "09:15 AM",
    defaultEndTime: "06:30 PM",
  };
}

// Helper to check if Prisma has a working database connection (cached 30s to avoid extra SELECT 1 round-trips)
async function isPrismaAvailable() {
  const url = process.env.DATABASE_URL;
  if (!url || url.includes("YOUR_PASSWORD") || url.includes("ep-sample-pooler")) {
    return false;
  }
  const now = Date.now();
  if (globalMemory.__ERP_PRISMA_OK_AT__ && now - globalMemory.__ERP_PRISMA_OK_AT__ < 30000) {
    return true;
  }
  try {
    await prisma.$queryRaw`SELECT 1`;
    globalMemory.__ERP_PRISMA_OK_AT__ = now;
    return true;
  } catch (err) {
    globalMemory.__ERP_PRISMA_OK_AT__ = 0;
    return false;
  }
}

export const dataStore = {
  // EMPLOYEE METHODS
  async getEmployees() {
    if (await isPrismaAvailable()) {
      try {
        return await prisma.user.findMany({
          orderBy: { createdAt: "desc" },
          include: { leaves: true, leaveBalances: true, shiftSlot: true },
        });
      } catch (err) {
        console.warn("Prisma fallback:", err.message);
      }
    }
    return globalMemory.__ERP_EMPLOYEES__.map((emp) => ({
      ...emp,
      leaves: globalMemory.__ERP_LEAVES__.filter((l) => l.userId === emp.id),
      leaveBalances: globalMemory.__ERP_BALANCES__.filter((b) => b.userId === emp.id),
    }));
  },

  async getEmployeeById(id) {
    if (await isPrismaAvailable()) {
      try {
        return await prisma.user.findUnique({
          where: { id },
          include: { leaves: true, leaveBalances: true, shiftSlot: true },
        });
      } catch (err) {
        console.warn("Prisma fallback:", err.message);
      }
    }
    const emp = globalMemory.__ERP_EMPLOYEES__.find((e) => e.id === id);
    if (!emp) return null;
    return {
      ...emp,
      leaves: globalMemory.__ERP_LEAVES__.filter((l) => l.userId === emp.id),
      leaveBalances: globalMemory.__ERP_BALANCES__.filter((b) => b.userId === emp.id),
    };
  },

  async createEmployee(data) {
    let generatedId = data.employeeId;
    if (!generatedId || generatedId.startsWith("Digitech-") || generatedId.startsWith("EMP-")) {
      const joinYear = data.joinDate ? new Date(data.joinDate).getFullYear().toString().slice(-2) : "26";
      let count = 1;
      if (await isPrismaAvailable()) {
        try {
          const empCount = await prisma.user.count();
          count = empCount + 1;
        } catch (e) {
          count = globalMemory.__ERP_EMPLOYEES__.length + 1;
        }
      } else {
        count = globalMemory.__ERP_EMPLOYEES__.length + 1;
      }
      generatedId = `DG-${joinYear}-${String(count).padStart(4, "0")}`;
    }

    const newEmp = {
      id: "emp-" + Date.now(),
      employeeId: generatedId,
      name: data.name,
      email: data.email,
      personalEmail: data.personalEmail || "",
      phone: data.phone || "",
      location: normalizeLocationName(data.location),
      department: data.department || "Robotics Engineering",
      designation: data.designation,
      role: data.role || "EMPLOYEE",
      status: data.status || "ACTIVE",
      salary: data.salary ? parseFloat(data.salary) : 0,
      joinDate: data.joinDate || new Date().toISOString(),
      dob: data.dob || "",
      gender: data.gender || "Other",
      maritalStatus: data.maritalStatus || "Single",
      bloodGroup: data.bloodGroup || "O+",
      aadharNumber: data.aadharNumber || "",
      panNumber: data.panNumber ? String(data.panNumber).trim().toUpperCase() : "",
      residentialAddress: data.residentialAddress || "",
      communicationAddress: data.communicationAddress || data.residentialAddress || "",
      bankAccountName: data.bankAccountName || data.name,
      bankAccountNumber: data.bankAccountNumber || "",
      bankIfscCode: data.bankIfscCode ? String(data.bankIfscCode).trim().toUpperCase() : "",
      bankName: data.bankName || "",
      bankDetailsLocked: data.bankDetailsLocked || false,
      bankEditRequested: data.bankEditRequested || false,
      resumeUrl: data.resumeUrl || null,
      resumeName: data.resumeName || null,
      aadharDocUrl: data.aadharDocUrl || null,
      aadharDocName: data.aadharDocName || null,
      panDocUrl: data.panDocUrl || null,
      panDocName: data.panDocName || null,
      bankDocUrl: data.bankDocUrl || null,
      bankDocName: data.bankDocName || null,
      emergencyContact: data.emergencyContact || "",
      avatarUrl: data.avatarUrl || null,
      bio: data.bio || "",
      biometricId: data.biometricId ? String(data.biometricId).trim() : null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (await isPrismaAvailable()) {
      const cleanEmpId = String(newEmp.employeeId || "").trim();
      const cleanEmail = String(newEmp.email || "").trim();

      const [existingById, existingByEmail] = await Promise.all([
        prisma.user.findFirst({
          where: { employeeId: { equals: cleanEmpId, mode: "insensitive" } },
          select: { id: true, name: true, employeeId: true },
        }),
        prisma.user.findFirst({
          where: { email: { equals: cleanEmail, mode: "insensitive" } },
          select: { id: true, name: true, email: true },
        }),
      ]);

      if (existingById) {
        throw new Error(`Employee ID "${cleanEmpId}" is already taken by ${existingById.name}. Please choose a unique Employee ID.`);
      }
      if (existingByEmail) {
        throw new Error(`Official email "${cleanEmail}" is already registered under ${existingByEmail.name}.`);
      }

      const { id: _unusedId, createdAt: _c, updatedAt: _u, ...createFields } = newEmp;
      const created = await prisma.user.create({
        data: {
          ...createFields,
          employeeId: cleanEmpId,
          email: cleanEmail,
          joinDate: new Date(newEmp.joinDate),
          dob: newEmp.dob ? new Date(newEmp.dob) : null,
        },
      });

      await Promise.allSettled([
        notifyUser({
          userId: created.id,
          recipientEmail: created.email,
          recipientName: created.name,
          title: "Welcome to Digitech Robotics ERP",
          message: `Your official account (${created.employeeId}) is ready. Please complete your personal, KYC, address, and bank details in Employee Profile first.`,
          type: "ACCOUNT_WELCOME",
          link: "/employee/profile",
          skipEmail: true,
        }),
        sendNewEmployeeWelcomeEmail(created).catch((e) =>
          console.warn("Welcome email warning:", e?.message)
        ),
      ]);

      return created;
    }

    globalMemory.__ERP_EMPLOYEES__.unshift(newEmp);

    // Automatically allocate annual leave policies for current calendar year (Comp Off stays 0 unless earned)
    const curYear = getCurrentIstYear();
    globalMemory.__ERP_POLICIES__.forEach((policy) => {
      const initialDays = isCompOffPolicyOrType(policy.name, policy.code) ? 0 : policy.defaultDaysPerYear;
      globalMemory.__ERP_BALANCES__.push({
        id: `bal-${newEmp.id}-${policy.code}-${curYear}`,
        userId: newEmp.id,
        year: curYear,
        leaveType: policy.name,
        allocatedDays: initialDays,
        usedDays: 0,
        remainingDays: initialDays,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    });

    await Promise.allSettled([
      notifyUser({
        userId: newEmp.id,
        recipientEmail: newEmp.email,
        recipientName: newEmp.name,
        title: "Welcome to Digitech Robotics ERP",
        message: `Your official account (${newEmp.employeeId}) is ready. Please complete your personal, KYC, address, and bank details in Employee Profile first.`,
        type: "ACCOUNT_WELCOME",
        link: "/employee/profile",
        skipEmail: true,
      }),
      sendNewEmployeeWelcomeEmail(newEmp).catch(() => {}),
    ]);

    return newEmp;
  },

  async updateEmployee(id, data, options = {}) {
    const ALLOWED_USER_FIELDS = new Set([
      "name",
      "email",
      "personalEmail",
      "phone",
      "location",
      "department",
      "designation",
      "role",
      "status",
      "salary",
      "joinDate",
      "dob",
      "gender",
      "maritalStatus",
      "bloodGroup",
      "aadharNumber",
      "panNumber",
      "residentialAddress",
      "communicationAddress",
      "bankAccountName",
      "bankAccountNumber",
      "bankIfscCode",
      "bankName",
      "bankDetailsLocked",
      "bankEditRequested",
      "resumeUrl",
      "resumeName",
      "aadharDocUrl",
      "aadharDocName",
      "panDocUrl",
      "panDocName",
      "bankDocUrl",
      "bankDocName",
      "emergencyContact",
      "avatarUrl",
      "bio",
      "biometricId",
      "employeeId",
      "customPermissions",
      "weeklyOffDay",
      "shiftSlotId",
    ]);

    const updatePayload = {};
    for (const [k, v] of Object.entries(data || {})) {
      if (ALLOWED_USER_FIELDS.has(k)) {
        updatePayload[k] = v;
      }
    }

    // Employee self-service restrictions
    if (options.isEmployeeSelfEdit) {
      delete updatePayload.name;
      delete updatePayload.email;
      delete updatePayload.salary;
      delete updatePayload.role;
      delete updatePayload.department;
      delete updatePayload.location;
      delete updatePayload.designation;
      delete updatePayload.employeeId;
      delete updatePayload.biometricId;
      delete updatePayload.customPermissions;
      delete updatePayload.status;
      delete updatePayload.weeklyOffDay;
      delete updatePayload.shiftSlotId;

      const existing = await this.getEmployeeById(id);
      if (existing?.bankDetailsLocked) {
        delete updatePayload.bankAccountName;
        delete updatePayload.bankAccountNumber;
        delete updatePayload.bankIfscCode;
        delete updatePayload.bankName;
        delete updatePayload.bankDocUrl;
        delete updatePayload.bankDocName;
      } else if (updatePayload.bankAccountNumber && updatePayload.bankAccountNumber.trim().length > 0) {
        // First-time submission of bank details locks it automatically
        updatePayload.bankDetailsLocked = true;
      }
    } else {
      if (updatePayload.biometricId !== undefined) {
        updatePayload.biometricId = updatePayload.biometricId
          ? String(updatePayload.biometricId).trim()
          : null;
      }
      if (updatePayload.location !== undefined) {
        updatePayload.location = normalizeLocationName(updatePayload.location);
      }
      if (updatePayload.customPermissions !== undefined) {
        updatePayload.customPermissions = normalizeUserPermissions(updatePayload.customPermissions);
      }
      if (updatePayload.weeklyOffDay !== undefined) {
        updatePayload.weeklyOffDay =
          updatePayload.weeklyOffDay && updatePayload.weeklyOffDay !== "INHERIT"
            ? String(updatePayload.weeklyOffDay).trim()
            : null;
      }
      if (updatePayload.shiftSlotId !== undefined) {
        updatePayload.shiftSlotId = updatePayload.shiftSlotId ? String(updatePayload.shiftSlotId).trim() : null;
      }
    }

    // Normalize uppercase PAN & IFSC codes cleanly
    if (updatePayload.panNumber !== undefined) {
      updatePayload.panNumber = updatePayload.panNumber
        ? String(updatePayload.panNumber).trim().toUpperCase()
        : "";
    }
    if (updatePayload.bankIfscCode !== undefined) {
      updatePayload.bankIfscCode = updatePayload.bankIfscCode
        ? String(updatePayload.bankIfscCode).trim().toUpperCase()
        : "";
    }

    // Normalize numeric & date fields cleanly for Prisma
    if (updatePayload.salary !== undefined) {
      const parsedSalary = parseFloat(updatePayload.salary);
      updatePayload.salary = Number.isFinite(parsedSalary) ? parsedSalary : 0;
    }
    if (updatePayload.joinDate !== undefined) {
      if (updatePayload.joinDate) {
        const d = new Date(updatePayload.joinDate);
        if (!isNaN(d.getTime())) updatePayload.joinDate = d;
        else delete updatePayload.joinDate;
      } else {
        delete updatePayload.joinDate;
      }
    }
    if (updatePayload.dob !== undefined) {
      if (updatePayload.dob) {
        const d = new Date(updatePayload.dob);
        if (!isNaN(d.getTime())) updatePayload.dob = d;
        else updatePayload.dob = null;
      } else {
        updatePayload.dob = null;
      }
    }

    if (await isPrismaAvailable()) {
      if (updatePayload.employeeId) {
        const cleanEmpId = String(updatePayload.employeeId).trim();
        const dup = await prisma.user.findFirst({
          where: {
            employeeId: { equals: cleanEmpId, mode: "insensitive" },
            NOT: { id },
          },
          select: { id: true, name: true },
        });
        if (dup) {
          throw new Error(`Employee ID "${cleanEmpId}" is already taken by ${dup.name}.`);
        }
        updatePayload.employeeId = cleanEmpId;
      }

      return await prisma.user.update({
        where: { id },
        data: updatePayload,
        include: { leaves: true, leaveBalances: true },
      });
    }

    const index = globalMemory.__ERP_EMPLOYEES__.findIndex((e) => e.id === id);
    if (index === -1) return null;
    globalMemory.__ERP_EMPLOYEES__[index] = {
      ...globalMemory.__ERP_EMPLOYEES__[index],
      ...updatePayload,
      salary: updatePayload.salary !== undefined ? parseFloat(updatePayload.salary) : globalMemory.__ERP_EMPLOYEES__[index].salary,
      updatedAt: new Date().toISOString(),
    };
    return globalMemory.__ERP_EMPLOYEES__[index];
  },

  async toggleEmployeeStatus(id) {
    if (await isPrismaAvailable()) {
      try {
        const u = await prisma.user.findUnique({ where: { id } });
        if (u) {
          const newStatus = u.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
          const updated = await prisma.user.update({
            where: { id },
            data: { status: newStatus },
          });
          await notifyUser({
            userId: updated.id,
            recipientEmail: updated.email,
            recipientName: updated.name,
            title: newStatus === "ACTIVE" ? "ERP Account Activated" : "ERP Account Deactivated",
            message:
              newStatus === "ACTIVE"
                ? `Your Digitech Robotics ERP profile (${updated.employeeId}) has been activated by Admin. You can now access your portal.`
                : `Your Digitech Robotics ERP profile (${updated.employeeId}) has been deactivated by Admin.`,
            type: newStatus === "ACTIVE" ? "ACCOUNT_ACTIVATED" : "ACCOUNT_DEACTIVATED",
            link: "/employee",
          }).catch(() => {});
          return updated;
        }
      } catch (err) {
        console.warn("Prisma toggleEmployeeStatus fallback:", err.message);
      }
    }
    const index = globalMemory.__ERP_EMPLOYEES__.findIndex((e) => e.id === id);
    if (index === -1) return null;
    const current = globalMemory.__ERP_EMPLOYEES__[index].status;
    const newStatus = current === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    globalMemory.__ERP_EMPLOYEES__[index].status = newStatus;
    globalMemory.__ERP_EMPLOYEES__[index].updatedAt = new Date().toISOString();
    const memUpdated = globalMemory.__ERP_EMPLOYEES__[index];
    await notifyUser({
      userId: memUpdated.id,
      recipientEmail: memUpdated.email,
      recipientName: memUpdated.name,
      title: newStatus === "ACTIVE" ? "ERP Account Activated" : "ERP Account Deactivated",
      message:
        newStatus === "ACTIVE"
          ? `Your Digitech Robotics ERP profile (${memUpdated.employeeId}) has been activated by Admin.`
          : `Your Digitech Robotics ERP profile (${memUpdated.employeeId}) has been deactivated by Admin.`,
      type: newStatus === "ACTIVE" ? "ACCOUNT_ACTIVATED" : "ACCOUNT_DEACTIVATED",
      link: "/employee",
    }).catch(() => {});
    return memUpdated;
  },

  async deleteEmployee(id) {
    if (await isPrismaAvailable()) {
      try {
        await prisma.user.delete({ where: { id } });
        return true;
      } catch (err) {
        console.warn("Prisma fallback:", err.message);
      }
    }
    globalMemory.__ERP_EMPLOYEES__ = globalMemory.__ERP_EMPLOYEES__.filter((e) => e.id !== id);
    globalMemory.__ERP_LEAVES__ = globalMemory.__ERP_LEAVES__.filter((l) => l.userId !== id);
    globalMemory.__ERP_BALANCES__ = globalMemory.__ERP_BALANCES__.filter((b) => b.userId !== id);
    return true;
  },

  // Helper: Calculate Comp Off 60-Day Validity & Available Balance via FIFO (rolling 2-month window, not reset annually)
  async calculateCompOffBalanceForUser(userId, year = getCurrentIstYear()) {
    const SIXTY_DAYS_MS = 60 * 24 * 60 * 60 * 1000;
    const now = new Date();
    const targetYear = parseInt(year, 10) || getCurrentIstYear();

    if (await isPrismaAvailable()) {
      try {
        const [approvedClaims, approvedLeaves] = await Promise.all([
          prisma.compOffRequest.findMany({
            where: { userId, status: "APPROVED" },
            orderBy: { date: "asc" },
          }),
          prisma.leaveRequest.findMany({
            where: {
              userId,
              status: "APPROVED",
              OR: [{ leaveType: "Compensatory Off" }, { leaveType: "Comp Off" }],
            },
          }),
        ]);

        const totalUsedDays = approvedLeaves.reduce((sum, l) => sum + (l.daysCount || 0), 0);
        const usedInTargetYear = approvedLeaves
          .filter((l) => new Date(l.startDate).getUTCFullYear() === targetYear)
          .reduce((sum, l) => sum + (l.daysCount || 0), 0);

        let usedDaysToConsume = totalUsedDays;
        let validAvailableDays = 0;
        let expiredUnusedDays = 0;

        for (const claim of approvedClaims) {
          const claimDate = new Date(claim.date);
          const validUntil = new Date(claimDate.getTime() + SIXTY_DAYS_MS);
          const isExpired = now > validUntil;

          if (usedDaysToConsume >= 1) {
            usedDaysToConsume -= 1;
          } else if (usedDaysToConsume > 0) {
            const fractionRemaining = 1 - usedDaysToConsume;
            usedDaysToConsume = 0;
            if (isExpired) {
              expiredUnusedDays += fractionRemaining;
            } else {
              validAvailableDays += fractionRemaining;
            }
          } else {
            if (isExpired) {
              expiredUnusedDays += 1;
            } else {
              validAvailableDays += 1;
            }
          }
        }

        const totalAllocatedForYear = usedInTargetYear + validAvailableDays;

        await prisma.leaveBalance.upsert({
          where: {
            userId_year_leaveType: {
              userId,
              year: targetYear,
              leaveType: "Compensatory Off",
            },
          },
          update: {
            allocatedDays: totalAllocatedForYear,
            usedDays: usedInTargetYear,
            remainingDays: validAvailableDays,
          },
          create: {
            userId,
            year: targetYear,
            leaveType: "Compensatory Off",
            allocatedDays: totalAllocatedForYear,
            usedDays: usedInTargetYear,
            remainingDays: validAvailableDays,
          },
        }).catch(() => {});

        return {
          validAvailableDays,
          totalUsedDays: usedInTargetYear,
          expiredUnusedDays,
          totalApprovedClaims: approvedClaims.length,
        };
      } catch (err) {
        console.warn("calculateCompOffBalanceForUser error:", err.message);
      }
    }

    // In-memory fallback
    const approvedClaims = (globalMemory.__ERP_COMP_OFFS__ || [])
      .filter((c) => c.userId === userId && c.status === "APPROVED")
      .sort((a, b) => new Date(a.date) - new Date(b.date));

    const approvedLeaves = (globalMemory.__ERP_LEAVES__ || [])
      .filter(
        (l) =>
          l.userId === userId &&
          l.status === "APPROVED" &&
          (l.leaveType === "Compensatory Off" || l.leaveType === "Comp Off")
      );

    const totalUsedDays = approvedLeaves.reduce((sum, l) => sum + (l.daysCount || 0), 0);
    const usedInTargetYear = approvedLeaves
      .filter((l) => new Date(l.startDate).getUTCFullYear() === targetYear)
      .reduce((sum, l) => sum + (l.daysCount || 0), 0);
    let usedDaysToConsume = totalUsedDays;
    let validAvailableDays = 0;
    let expiredUnusedDays = 0;

    for (const claim of approvedClaims) {
      const claimDate = new Date(claim.date);
      const validUntil = new Date(claimDate.getTime() + SIXTY_DAYS_MS);
      const isExpired = now > validUntil;

      if (usedDaysToConsume >= 1) {
        usedDaysToConsume -= 1;
      } else if (usedDaysToConsume > 0) {
        const fractionRemaining = 1 - usedDaysToConsume;
        usedDaysToConsume = 0;
        if (isExpired) {
          expiredUnusedDays += fractionRemaining;
        } else {
          validAvailableDays += fractionRemaining;
        }
      } else {
        if (isExpired) {
          expiredUnusedDays += 1;
        } else {
          validAvailableDays += 1;
        }
      }
    }

    const totalAllocatedForYear = usedInTargetYear + validAvailableDays;
    const balIndex = (globalMemory.__ERP_BALANCES__ || []).findIndex(
      (b) => b.userId === userId && b.year === targetYear && (b.leaveType === "Compensatory Off" || b.leaveType === "Comp Off")
    );
    if (balIndex !== -1) {
      globalMemory.__ERP_BALANCES__[balIndex] = {
        ...globalMemory.__ERP_BALANCES__[balIndex],
        allocatedDays: totalAllocatedForYear,
        usedDays: usedInTargetYear,
        remainingDays: validAvailableDays,
      };
    } else if (globalMemory.__ERP_BALANCES__) {
      globalMemory.__ERP_BALANCES__.push({
        id: `bal-${userId}-CO-${targetYear}-${Date.now()}`,
        userId,
        year: targetYear,
        leaveType: "Compensatory Off",
        allocatedDays: totalAllocatedForYear,
        usedDays: usedInTargetYear,
        remainingDays: validAvailableDays,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }

    return {
      validAvailableDays,
      totalUsedDays: usedInTargetYear,
      expiredUnusedDays,
      totalApprovedClaims: approvedClaims.length,
    };
  },

  // LEAVE POLICIES & BALANCES
  async getLeavePolicies({ activeOnly = false } = {}) {
    if (await isPrismaAvailable()) {
      try {
        const count = await prisma.leaveTypePolicy.count();
        if (count === 0) {
          // Only seed initial default policies when table is empty
          for (const pol of defaultLeavePolicies) {
            await prisma.leaveTypePolicy.create({
              data: {
                name: pol.name,
                code: pol.code,
                defaultDaysPerYear: pol.defaultDaysPerYear,
                description: pol.description,
                color: pol.color,
                isActive: true,
              },
            }).catch(() => {});
          }
        } else {
          // Ensure "On Duty Leave" is seeded once if not already present
          const hasOnDuty = await prisma.leaveTypePolicy.findFirst({
            where: { OR: [{ code: "OD" }, { name: "On Duty Leave" }, { name: "In Duty Leave" }] },
          });
          if (!hasOnDuty) {
            await prisma.leaveTypePolicy.create({
              data: {
                name: "On Duty Leave",
                code: "OD",
                defaultDaysPerYear: 0,
                description: "Official company on-duty work, external client visits, conferences, or offsite assignments with no quota limit.",
                color: "sky",
                isActive: true,
              },
            }).catch(() => {});
          }
        }

        const dbPolicies = await prisma.leaveTypePolicy.findMany({
          ...(activeOnly ? { where: { isActive: true } } : {}),
          orderBy: { createdAt: "asc" },
        });
        if (dbPolicies && dbPolicies.length > 0) {
          return dbPolicies.map((p) => ({
            ...p,
            isActive: p.isActive !== false,
            isUnlimited: p.code === "OD" || p.name === "On Duty Leave" || p.name === "In Duty Leave" || (p.defaultDaysPerYear === 0 && p.code !== "CO"),
          }));
        }
      } catch (err) {
        console.warn("Prisma getLeavePolicies fallback:", err.message);
      }
    }
    return (globalMemory.__ERP_POLICIES__ || [])
      .filter((p) => (activeOnly ? p.isActive !== false : true))
      .map((p) => ({
        ...p,
        isActive: p.isActive !== false,
        isUnlimited: p.code === "OD" || p.name === "On Duty Leave" || p.name === "In Duty Leave" || (p.defaultDaysPerYear === 0 && p.code !== "CO"),
      }));
  },

  async addLeavePolicy(data) {
    const isUnlimited = !!data.isUnlimited || data.code === "OD" || data.name === "On Duty Leave";
    const defaultDays = isUnlimited ? 0 : data.defaultDaysPerYear !== undefined ? parseFloat(data.defaultDaysPerYear) : 10;
    const isActive = data.isActive !== undefined ? Boolean(data.isActive) : true;
    const newPolicy = {
      id: "policy-" + Date.now(),
      name: data.name.trim(),
      code: (data.code || data.name.substring(0, 4)).toUpperCase().trim(),
      defaultDaysPerYear: isNaN(defaultDays) ? 0 : defaultDays,
      description: data.description || "",
      color: data.color || "indigo",
      isActive,
      isUnlimited,
    };

    if (await isPrismaAvailable()) {
      try {
        const created = await prisma.leaveTypePolicy.create({
          data: {
            name: newPolicy.name,
            code: newPolicy.code,
            defaultDaysPerYear: newPolicy.defaultDaysPerYear,
            description: newPolicy.description,
            color: newPolicy.color,
            isActive: newPolicy.isActive,
          },
        });

        // Automatically allocate this new annual leave type to all existing employees for current year (skip Comp Off)
        const curYear = getCurrentIstYear();
        if (!isCompOffPolicyOrType(created.name, created.code)) {
          const allUsers = await prisma.user.findMany({ select: { id: true } });
          for (const u of allUsers) {
            await prisma.leaveBalance.upsert({
              where: {
                userId_year_leaveType: {
                  userId: u.id,
                  year: curYear,
                  leaveType: created.name,
                },
              },
              update: {},
              create: {
                userId: u.id,
                year: curYear,
                leaveType: created.name,
                allocatedDays: created.defaultDaysPerYear,
                usedDays: 0,
                remainingDays: created.defaultDaysPerYear,
              },
            }).catch(() => {});
          }
        }

        return { ...created, isUnlimited };
      } catch (err) {
        console.error("Prisma addLeavePolicy error:", err);
        throw new Error(err.message || "Failed to add leave policy in database.");
      }
    }

    globalMemory.__ERP_POLICIES__.push(newPolicy);

    // Automatically allocate this new annual leave type to all employees for current year (skip Comp Off)
    const curYear = getCurrentIstYear();
    if (!isCompOffPolicyOrType(newPolicy.name, newPolicy.code)) {
      globalMemory.__ERP_EMPLOYEES__.forEach((emp) => {
        const exists = globalMemory.__ERP_BALANCES__.find(
          (b) => b.userId === emp.id && b.year === curYear && b.leaveType === newPolicy.name
        );
        if (!exists) {
          globalMemory.__ERP_BALANCES__.push({
            id: `bal-${emp.id}-${newPolicy.code}-${curYear}-${Date.now()}`,
            userId: emp.id,
            year: curYear,
            leaveType: newPolicy.name,
            allocatedDays: newPolicy.defaultDaysPerYear,
            usedDays: 0,
            remainingDays: newPolicy.defaultDaysPerYear,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
        }
      });
    }

    return newPolicy;
  },

  async updateLeavePolicy(id, data) {
    if (await isPrismaAvailable()) {
      try {
        const existing = await prisma.leaveTypePolicy.findUnique({ where: { id } });
        if (existing) {
          const newName = (data.name || existing.name).trim();
          const newCode = (data.code || existing.code).trim().toUpperCase();
          const isUnlimited = !!data.isUnlimited || newCode === "OD" || newName === "On Duty Leave";
          const newDays = isUnlimited
            ? 0
            : data.defaultDaysPerYear !== undefined
            ? parseFloat(data.defaultDaysPerYear)
            : existing.defaultDaysPerYear;

          const updated = await prisma.leaveTypePolicy.update({
            where: { id },
            data: {
              name: newName,
              code: newCode,
              defaultDaysPerYear: isNaN(newDays) ? 0 : newDays,
              description: data.description !== undefined ? data.description : existing.description,
              color: data.color || existing.color,
              isActive: data.isActive !== undefined ? Boolean(data.isActive) : existing.isActive !== false,
            },
          });

          // Cascade name change to LeaveBalance and LeaveRequest
          if (newName !== existing.name) {
            await prisma.leaveBalance.updateMany({
              where: { leaveType: existing.name },
              data: { leaveType: newName },
            });
            await prisma.leaveRequest.updateMany({
              where: { leaveType: existing.name },
              data: { leaveType: newName },
            });
          }

          // Cascade quota changes to all employees for current year (never overwrite Comp Off 60-day balance)
          const curYear = getCurrentIstYear();
          if (
            newDays !== existing.defaultDaysPerYear &&
            !isNaN(newDays) &&
            !isUnlimited &&
            !isCompOffPolicyOrType(newName, newCode)
          ) {
            const allBalances = await prisma.leaveBalance.findMany({
              where: { leaveType: newName, year: curYear },
            });
            for (const bal of allBalances) {
              const newRemaining = Math.max(0, newDays - bal.usedDays);
              await prisma.leaveBalance.update({
                where: { id: bal.id },
                data: {
                  allocatedDays: newDays,
                  remainingDays: newRemaining,
                },
              });
            }
          }

          return { ...updated, isUnlimited };
        }
      } catch (err) {
        console.error("Prisma updateLeavePolicy error:", err);
        throw new Error(err.message || "Failed to update leave policy in database.");
      }
    }

    const index = (globalMemory.__ERP_POLICIES__ || []).findIndex((p) => p.id === id);
    if (index === -1) return null;

    const oldPolicy = globalMemory.__ERP_POLICIES__[index];
    const isUnlimited = !!data.isUnlimited || data.code === "OD" || (data.name && data.name.includes("On Duty"));
    const newDays = isUnlimited ? 0 : data.defaultDaysPerYear !== undefined ? parseFloat(data.defaultDaysPerYear) : oldPolicy.defaultDaysPerYear;
    const newName = (data.name || oldPolicy.name).trim();

    globalMemory.__ERP_POLICIES__[index] = {
      ...oldPolicy,
      name: newName,
      code: (data.code || oldPolicy.code).toUpperCase().trim(),
      defaultDaysPerYear: isNaN(newDays) ? 0 : newDays,
      description: data.description !== undefined ? data.description : oldPolicy.description,
      color: data.color || oldPolicy.color,
      isActive: data.isActive !== undefined ? Boolean(data.isActive) : oldPolicy.isActive !== false,
      isUnlimited,
    };

    // Update corresponding employee leave balances in memory for current year (never overwrite Comp Off 60-day balance)
    const curYear = getCurrentIstYear();
    (globalMemory.__ERP_BALANCES__ || []).forEach((bal) => {
      if (bal.leaveType === oldPolicy.name) {
        bal.leaveType = newName;
        if (!isCompOffPolicyOrType(newName, globalMemory.__ERP_POLICIES__[index].code) && bal.year === curYear) {
          bal.allocatedDays = newDays;
          bal.remainingDays = Math.max(0, newDays - bal.usedDays);
        }
        bal.updatedAt = new Date().toISOString();
      }
    });

    if (newName !== oldPolicy.name) {
      (globalMemory.__ERP_LEAVES__ || []).forEach((l) => {
        if (l.leaveType === oldPolicy.name) {
          l.leaveType = newName;
          l.updatedAt = new Date().toISOString();
        }
      });
    }

    return globalMemory.__ERP_POLICIES__[index];
  },

  async deleteLeavePolicy(id) {
    if (await isPrismaAvailable()) {
      try {
        const pol = await prisma.leaveTypePolicy.findUnique({ where: { id } });
        if (pol) {
          await prisma.leaveBalance.deleteMany({ where: { leaveType: pol.name } });
          await prisma.leaveTypePolicy.delete({ where: { id: pol.id } });

          // Also remove from in-memory fallback
          globalMemory.__ERP_POLICIES__ = (globalMemory.__ERP_POLICIES__ || []).filter(
            (p) => p.id !== id && p.code !== pol.code && p.name !== pol.name
          );
          globalMemory.__ERP_BALANCES__ = (globalMemory.__ERP_BALANCES__ || []).filter(
            (b) => b.leaveType !== pol.name
          );
          return true;
        }
      } catch (err) {
        console.error("Prisma deleteLeavePolicy error:", err);
        throw new Error(err.message || "Failed to delete leave policy from database.");
      }
    }

    const policy = (globalMemory.__ERP_POLICIES__ || []).find((p) => p.id === id);
    if (!policy) return false;

    globalMemory.__ERP_POLICIES__ = globalMemory.__ERP_POLICIES__.filter((p) => p.id !== id);
    globalMemory.__ERP_BALANCES__ = globalMemory.__ERP_BALANCES__.filter((b) => b.leaveType !== policy.name);
    return true;
  },

  async reconcileHalfDayAttendanceDeductions(userId, year = getCurrentIstYear()) {
    if (!(await isPrismaAvailable()) || !userId) return;
    try {
      const startOfYear = new Date(Date.UTC(year, 0, 1, 0, 0, 0));
      const endOfYear = new Date(Date.UTC(year, 11, 31, 23, 59, 59));

      const attRows = await prisma.attendanceRecord.findMany({
        where: { userId, date: { gte: startOfYear, lte: endOfYear } },
        orderBy: { date: "asc" },
      });

      const needsCheck = attRows.some(
        (a) => a.status === "HALF_DAY" || !a.exitTime || a.halfDayLeaveDeducted
      );
      if (!needsCheck) return;

      const [targetUser, holidays, calendarSetting, approvedLeaves, balances, activePolicies] = await Promise.all([
        prisma.user.findUnique({
          where: { id: userId },
          select: { id: true, weeklyOffDay: true },
        }),
        this.getHolidays(year),
        this.getCalendarSetting(),
        prisma.leaveRequest.findMany({
          where: { userId, status: "APPROVED" },
        }),
        prisma.leaveBalance.findMany({
          where: { userId, year },
          orderBy: { leaveType: "asc" },
        }),
        prisma.leaveTypePolicy.findMany({ where: { isActive: true } }),
      ]);

      if (!balances || balances.length === 0) return;

      const activePolicyNames = new Set(activePolicies.map((p) => p.name));
      const offRule = targetUser?.weeklyOffDay || calendarSetting?.weeklyOffDay || "SUNDAY";
      const holidayMap = new Map(holidays.map((h) => [h.date, h]));

      const isNonDeductiblePolicy = (name) =>
        (activePolicyNames.size > 0 && !activePolicyNames.has(name)) ||
        name === "On Duty Leave" ||
        name === "In Duty Leave" ||
        name === "Compensatory Off" ||
        name === "Comp Off";

      const priorityOrder = [
        "Casual Leave",
        "Annual Leave",
        "Earned Leave",
        "Privilege Leave",
        "Paid Leave",
      ];

      const pickBalanceForHalfDay = () => {
        const finite = balances.filter((b) => !isNonDeductiblePolicy(b.leaveType));
        if (finite.length === 0) return null;
        for (const pref of priorityOrder) {
          const hit = finite.find((b) => b.leaveType === pref && b.remainingDays >= 0.5);
          if (hit) return hit;
        }
        const anyAvailable = finite.find((b) => b.remainingDays >= 0.5);
        if (anyAvailable) return anyAvailable;
        return finite.find((b) => b.leaveType === "Casual Leave") || finite[0];
      };

      const now = new Date();
      for (const att of attRows) {
        const dateStr = att.date.toISOString().split("T")[0];
        const dayOfWeek = att.date.getUTCDay();
        const dayNum = att.date.getUTCDate();

        let isWeeklyOff = false;
        if (offRule === "SATURDAY_SUNDAY") {
          isWeeklyOff = dayOfWeek === 0 || dayOfWeek === 6;
        } else if (offRule === "SUNDAY_ALT_SATURDAY") {
          const satOcc = Math.ceil(dayNum / 7);
          isWeeklyOff = dayOfWeek === 0 || (dayOfWeek === 6 && (satOcc === 2 || satOcc === 4));
        } else {
          isWeeklyOff = dayOfWeek === 0;
        }

        const holiday = holidayMap.get(dateStr);
        const isWorkingDayOverride = Boolean(holiday && holiday.isWorkingDay);
        const activeHoliday = Boolean(holiday && !isWorkingDayOverride);
        const activeOff = Boolean(isWeeklyOff && !isWorkingDayOverride);

        const hasApprovedLeave = approvedLeaves.some((l) => {
          const s = l.startDate.toISOString().split("T")[0];
          const e = l.endDate.toISOString().split("T")[0];
          return dateStr >= s && dateStr <= e;
        });

        const resolved = resolveAttendanceDisplay(att, dateStr, now);
        const minReqHours =
          holiday?.requiredHours && Number(holiday.requiredHours) > 0
            ? Number(holiday.requiredHours)
            : null;
        const isReducedDayMet =
          minReqHours !== null && Number(resolved?.hoursWorked || 0) >= minReqHours;

        const isHalfDayDueToTime =
          !activeOff &&
          !activeHoliday &&
          !hasApprovedLeave &&
          !att.isLateAbsent &&
          !isReducedDayMet &&
          resolved?.effectiveStatus === "HALF_DAY";

        if (isHalfDayDueToTime && !att.halfDayLeaveDeducted) {
          const targetBal = pickBalanceForHalfDay();
          if (targetBal) {
            const newUsed = parseFloat((targetBal.usedDays + 0.5).toFixed(2));
            const newRemaining = parseFloat(Math.max(0, targetBal.remainingDays - 0.5).toFixed(2));
            targetBal.usedDays = newUsed;
            targetBal.remainingDays = newRemaining;

            await Promise.all([
              prisma.leaveBalance.update({
                where: { id: targetBal.id },
                data: { usedDays: newUsed, remainingDays: newRemaining },
              }),
              prisma.attendanceRecord.update({
                where: { id: att.id },
                data: {
                  halfDayLeaveDeducted: true,
                  halfDayLeaveType: targetBal.leaveType,
                },
              }),
            ]);
          }
        } else if (!isHalfDayDueToTime && att.halfDayLeaveDeducted && att.halfDayLeaveType) {
          const targetBal = balances.find((b) => b.leaveType === att.halfDayLeaveType);
          if (targetBal) {
            const newUsed = parseFloat(Math.max(0, targetBal.usedDays - 0.5).toFixed(2));
            const newRemaining = parseFloat(
              Math.min(targetBal.allocatedDays, targetBal.remainingDays + 0.5).toFixed(2)
            );
            targetBal.usedDays = newUsed;
            targetBal.remainingDays = newRemaining;

            await prisma.leaveBalance.update({
              where: { id: targetBal.id },
              data: { usedDays: newUsed, remainingDays: newRemaining },
            });
          }
          await prisma.attendanceRecord.update({
            where: { id: att.id },
            data: { halfDayLeaveDeducted: false, halfDayLeaveType: null },
          });
        }
      }
    } catch (err) {
      console.warn("reconcileHalfDayAttendanceDeductions error:", err.message);
    }
  },

  async getEmployeeBalances(userId, year = getCurrentIstYear()) {
    const targetYear = parseInt(year, 10) || getCurrentIstYear();

    if (await isPrismaAvailable()) {
      try {
        // 1. Auto-renew all active ANNUAL leave policies for targetYear (excluding Compensatory Off which runs on 60-day validity)
        const [allPolicies, existingBalances] = await Promise.all([
          prisma.leaveTypePolicy.findMany(),
          prisma.leaveBalance.findMany({
            where: { userId, year: targetYear },
            orderBy: { leaveType: "asc" },
          }),
        ]);

        const activePolicies = allPolicies.filter((p) => p.isActive !== false);
        const activePolicyNames = new Set(activePolicies.map((p) => p.name));

        const existingSet = new Set(existingBalances.map((b) => b.leaveType));
        const missingAnnualRows = activePolicies
          .filter(
            (p) =>
              !isCompOffPolicyOrType(p.name, p.code) && !existingSet.has(p.name)
          )
          .map((p) => ({
            userId,
            year: targetYear,
            leaveType: p.name,
            allocatedDays: p.defaultDaysPerYear,
            usedDays: 0,
            remainingDays: p.defaultDaysPerYear,
          }));

        if (missingAnnualRows.length > 0) {
          await prisma.leaveBalance.createMany({
            data: missingAnnualRows,
            skipDuplicates: true,
          }).catch(() => {});
        }

        // 2. Sync Compensatory Off via 60-day (2-month) rolling validity (carries unexpired credits across year boundaries)
        const compOffInfo = await this.calculateCompOffBalanceForUser(userId, targetYear);

        // 3. Reconcile any un-deducted or reversed half-day biometric attendance records in targetYear
        await this.reconcileHalfDayAttendanceDeductions(userId, targetYear);

        const dbBalances = await prisma.leaveBalance.findMany({
          where: { userId, year: targetYear },
          orderBy: { leaveType: "asc" },
        });

        const visibleBalances = (dbBalances || []).filter((b) =>
          activePolicyNames.has(b.leaveType)
        );

        if (visibleBalances.length > 0 || activePolicies.length === 0) {
          return visibleBalances.map((bal) => {
            const isUnlimited = bal.leaveType === "On Duty Leave" || bal.leaveType === "In Duty Leave";
            const isCompOff = isCompOffPolicyOrType(bal.leaveType);
            return {
              ...bal,
              isUnlimited,
              isCompOff,
              validityDays: isCompOff ? 60 : null,
              expiredDays: isCompOff ? compOffInfo?.expiredUnusedDays || 0 : 0,
            };
          });
        }
      } catch (err) {
        console.warn("Prisma getEmployeeBalances fallback:", err.message);
      }
    }

    const activeMemPolicies = (globalMemory.__ERP_POLICIES__ || []).filter(
      (p) => p.isActive !== false
    );
    const activeMemNames = new Set(activeMemPolicies.map((p) => p.name));

    let balances = (globalMemory.__ERP_BALANCES__ || []).filter(
      (b) => b.userId === userId && b.year === targetYear
    );

    activeMemPolicies.forEach((policy) => {
      if (isCompOffPolicyOrType(policy.name, policy.code)) return;
      const b = balances.find((x) => x.leaveType === policy.name);
      if (!b) {
        const newBal = {
          id: `bal-${userId}-${policy.code}-${targetYear}-${Date.now()}`,
          userId,
          year: targetYear,
          leaveType: policy.name,
          allocatedDays: policy.defaultDaysPerYear,
          usedDays: 0,
          remainingDays: policy.defaultDaysPerYear,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        globalMemory.__ERP_BALANCES__.push(newBal);
        balances.push(newBal);
      }
    });

    const compOffInfo = await this.calculateCompOffBalanceForUser(userId, targetYear);
    balances = (globalMemory.__ERP_BALANCES__ || []).filter(
      (b) => b.userId === userId && b.year === targetYear
    );

    return balances
      .filter((b) => activeMemNames.has(b.leaveType))
      .map((bal) => {
        const isUnlimited = bal.leaveType === "On Duty Leave" || bal.leaveType === "In Duty Leave";
        const isCompOff = isCompOffPolicyOrType(bal.leaveType);
        return {
          ...bal,
          isUnlimited,
          isCompOff,
          validityDays: isCompOff ? 60 : null,
          expiredDays: isCompOff ? compOffInfo?.expiredUnusedDays || 0 : 0,
        };
      });
  },

  // LEAVE REQUESTS
  async getLeaves(filters = {}) {
    if (await isPrismaAvailable()) {
      try {
        const where = {};
        if (filters.userId) where.userId = filters.userId;
        if (filters.status && filters.status !== "ALL") where.status = filters.status;

        const dbLeaves = await prisma.leaveRequest.findMany({
          where,
          include: {
            user: {
              select: {
                id: true,
                employeeId: true,
                name: true,
                email: true,
                location: true,
                department: true,
                designation: true,
                avatarUrl: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
        });

        return dbLeaves.map((l) => ({
          ...l,
          startDate: l.startDate.toISOString(),
          endDate: l.endDate.toISOString(),
          createdAt: l.createdAt.toISOString(),
          updatedAt: l.updatedAt.toISOString(),
        }));
      } catch (err) {
        console.warn("Prisma getLeaves fallback:", err.message);
      }
    }

    let result = globalMemory.__ERP_LEAVES__.map((leave) => {
      const user = globalMemory.__ERP_EMPLOYEES__.find((e) => e.id === leave.userId);
      return { ...leave, user };
    });

    if (filters.userId) {
      result = result.filter((l) => l.userId === filters.userId);
    }
    if (filters.status && filters.status !== "ALL") {
      result = result.filter((l) => l.status === filters.status);
    }

    return result.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  },

  async createLeave(data) {
    const daysCount = parseFloat(data.daysCount) || (data.isHalfDay ? 0.5 : 1);

    const newLeave = {
      id: "leave-" + Date.now(),
      userId: data.userId,
      leaveType: data.leaveType,
      startDate: data.startDate,
      endDate: data.endDate,
      isHalfDay: !!data.isHalfDay,
      halfDayType: data.halfDayType || null,
      daysCount,
      reason: data.reason,
      inchargePerson: data.inchargePerson || null,
      contactDuringLeave: data.contactDuringLeave || null,
      documentUrl: data.documentUrl || null,
      documentName: data.documentName || null,
      onDutyLoginPhotoUrl: data.onDutyLoginPhotoUrl || null,
      onDutyLoginPhotoName: data.onDutyLoginPhotoName || null,
      onDutyLogoutPhotoUrl: data.onDutyLogoutPhotoUrl || null,
      onDutyLogoutPhotoName: data.onDutyLogoutPhotoName || null,
      status: "PENDING",
      actionNotes: null,
      actionDate: null,
      actionBy: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (await isPrismaAvailable()) {
      try {
        const created = await prisma.leaveRequest.create({
          data: {
            userId: data.userId,
            leaveType: data.leaveType,
            startDate: new Date(data.startDate),
            endDate: new Date(data.endDate),
            isHalfDay: !!data.isHalfDay,
            halfDayType: data.halfDayType || null,
            daysCount,
            reason: data.reason,
            inchargePerson: data.inchargePerson || null,
            contactDuringLeave: data.contactDuringLeave || null,
            documentUrl: data.documentUrl || null,
            documentName: data.documentName || null,
            onDutyLoginPhotoUrl: data.onDutyLoginPhotoUrl || null,
            onDutyLoginPhotoName: data.onDutyLoginPhotoName || null,
            onDutyLogoutPhotoUrl: data.onDutyLogoutPhotoUrl || null,
            onDutyLogoutPhotoName: data.onDutyLogoutPhotoName || null,
            status: "PENDING",
          },
          include: {
            user: {
              select: {
                id: true,
                employeeId: true,
                name: true,
                email: true,
                location: true,
                department: true,
                designation: true,
                avatarUrl: true,
              },
            },
          },
        });

        const startFmt = new Date(created.startDate).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
        const endFmt = new Date(created.endDate).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
        const adminUsers = await prisma.user.findMany({
          where: { role: { in: ["ADMIN", "SUPER_ADMIN"] }, status: "ACTIVE" },
          select: { email: true },
        }).catch(() => []);

        await Promise.allSettled([
          notifyAdmins({
            title: "New Leave Application",
            message: `${created.user?.name || "An employee"} (${created.user?.employeeId || ""}) applied for ${daysCount} day(s) of ${data.leaveType} (${startFmt}${startFmt !== endFmt ? ` - ${endFmt}` : ""}).`,
            type: "LEAVE_SUBMITTED",
            link: "/admin/leaves",
            skipEmail: true,
          }),
          sendLeaveApplicationAdminEmail({
            leave: created,
            employee: created.user,
            adminEmails: adminUsers.map((a) => a.email),
          }).catch((e) => console.warn("Leave email warning:", e?.message)),
        ]);

        return {
          ...created,
          startDate: created.startDate.toISOString(),
          endDate: created.endDate.toISOString(),
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        };
      } catch (err) {
        console.warn("Prisma createLeave fallback:", err.message);
      }
    }

    globalMemory.__ERP_LEAVES__.unshift(newLeave);

    const user = globalMemory.__ERP_EMPLOYEES__.find((e) => e.id === data.userId);
    await notifyAdmins({
      title: "New Leave Application",
      message: `${user?.name || "An employee"} applied for ${daysCount} day(s) of ${data.leaveType}.`,
      type: "LEAVE_SUBMITTED",
      link: "/admin/leaves",
    }).catch(() => {});
    return { ...newLeave, user };
  },

  async updateLeaveDocuments(id, data) {
    const allowedDocData = {};
    if (data.documentUrl !== undefined) allowedDocData.documentUrl = data.documentUrl || null;
    if (data.documentName !== undefined) allowedDocData.documentName = data.documentName || null;
    if (data.onDutyLoginPhotoUrl !== undefined) {
      allowedDocData.onDutyLoginPhotoUrl = data.onDutyLoginPhotoUrl || null;
    }
    if (data.onDutyLoginPhotoName !== undefined) {
      allowedDocData.onDutyLoginPhotoName = data.onDutyLoginPhotoName || null;
    }
    if (data.onDutyLogoutPhotoUrl !== undefined) {
      allowedDocData.onDutyLogoutPhotoUrl = data.onDutyLogoutPhotoUrl || null;
    }
    if (data.onDutyLogoutPhotoName !== undefined) {
      allowedDocData.onDutyLogoutPhotoName = data.onDutyLogoutPhotoName || null;
    }

    if (await isPrismaAvailable()) {
      const existing = await prisma.leaveRequest.findUnique({ where: { id } });
      if (!existing) return null;
      if (existing.status !== "PENDING") {
        throw new Error(
          "Supporting geo-tag images can only be edited while the leave application is pending Admin approval."
        );
      }

      const updated = await prisma.leaveRequest.update({
        where: { id },
        data: allowedDocData,
        include: { user: true },
      });

      return {
        ...updated,
        startDate: updated.startDate.toISOString(),
        endDate: updated.endDate.toISOString(),
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      };
    }

    const index = globalMemory.__ERP_LEAVES__.findIndex((l) => l.id === id);
    if (index === -1) return null;
    if (globalMemory.__ERP_LEAVES__[index].status !== "PENDING") {
      throw new Error(
        "Supporting geo-tag images can only be edited while the leave application is pending Admin approval."
      );
    }
    globalMemory.__ERP_LEAVES__[index] = {
      ...globalMemory.__ERP_LEAVES__[index],
      ...allowedDocData,
      updatedAt: new Date().toISOString(),
    };
    const user = globalMemory.__ERP_EMPLOYEES__.find(
      (e) => e.id === globalMemory.__ERP_LEAVES__[index].userId
    );
    return { ...globalMemory.__ERP_LEAVES__[index], user };
  },

  async updateLeaveStatus(id, { status, actionNotes, actionBy }) {
    if (await isPrismaAvailable()) {
      try {
        const leave = await prisma.leaveRequest.findUnique({ where: { id } });
        if (leave) {
          const previousStatus = leave.status;
          const updated = await prisma.leaveRequest.update({
            where: { id },
            data: {
              status,
              actionNotes: actionNotes || null,
              actionDate: new Date(),
              actionBy: actionBy || "Admin",
            },
            include: { user: true },
          });

          // If newly approved, update leave balance used days and remaining days
          const leaveYear = new Date(leave.startDate).getUTCFullYear() || getCurrentIstYear();
          if (status === "APPROVED" && previousStatus !== "APPROVED") {
            const isUnlimited =
              leave.leaveType === "On Duty Leave" ||
              leave.leaveType === "In Duty Leave";
            const isCompOff = isCompOffPolicyOrType(leave.leaveType);

            if (isCompOff) {
              await this.calculateCompOffBalanceForUser(leave.userId, leaveYear);
            } else {
              await this.getEmployeeBalances(leave.userId, leaveYear);
              if (isUnlimited) {
                await prisma.leaveBalance.updateMany({
                  where: {
                    userId: leave.userId,
                    year: leaveYear,
                    leaveType: leave.leaveType,
                  },
                  data: {
                    usedDays: { increment: leave.daysCount },
                  },
                });
              } else {
                await prisma.leaveBalance.updateMany({
                  where: {
                    userId: leave.userId,
                    year: leaveYear,
                    leaveType: leave.leaveType,
                  },
                  data: {
                    usedDays: { increment: leave.daysCount },
                    remainingDays: { decrement: leave.daysCount },
                  },
                });
              }
            }
          }

          // If previously approved but now rejected, restore used days
          if (previousStatus === "APPROVED" && status === "REJECTED") {
            const isUnlimited =
              leave.leaveType === "On Duty Leave" ||
              leave.leaveType === "In Duty Leave";
            const isCompOff = isCompOffPolicyOrType(leave.leaveType);

            if (isCompOff) {
              await this.calculateCompOffBalanceForUser(leave.userId, leaveYear);
            } else {
              await this.getEmployeeBalances(leave.userId, leaveYear);
              if (isUnlimited) {
                await prisma.leaveBalance.updateMany({
                  where: {
                    userId: leave.userId,
                    year: leaveYear,
                    leaveType: leave.leaveType,
                  },
                  data: {
                    usedDays: { decrement: leave.daysCount },
                  },
                });
              } else {
                await prisma.leaveBalance.updateMany({
                  where: {
                    userId: leave.userId,
                    year: leaveYear,
                    leaveType: leave.leaveType,
                  },
                  data: {
                    usedDays: { decrement: leave.daysCount },
                    remainingDays: { increment: leave.daysCount },
                  },
                });
              }
            }
          }

          if (status === "APPROVED" || status === "REJECTED") {
            await notifyUser({
              userId: leave.userId,
              recipientEmail: updated.user?.email,
              recipientName: updated.user?.name,
              title: status === "APPROVED" ? "Leave Request Approved" : "Leave Request Rejected",
              message: `Your ${leave.leaveType} request (${leave.daysCount} day(s)) was ${
                status === "APPROVED" ? "approved" : "rejected"
              } by ${actionBy || "Admin"}.${actionNotes ? ` Remarks: ${actionNotes}` : ""}`,
              type: status === "APPROVED" ? "LEAVE_APPROVED" : "LEAVE_REJECTED",
              link: "/employee/leaves",
            }).catch(() => {});
          }

          return {
            ...updated,
            startDate: updated.startDate.toISOString(),
            endDate: updated.endDate.toISOString(),
            createdAt: updated.createdAt.toISOString(),
            updatedAt: updated.updatedAt.toISOString(),
          };
        }
      } catch (err) {
        console.warn("Prisma updateLeaveStatus fallback:", err.message);
      }
    }

    const index = globalMemory.__ERP_LEAVES__.findIndex((l) => l.id === id);
    if (index === -1) return null;

    const previousStatus = globalMemory.__ERP_LEAVES__[index].status;
    const leave = globalMemory.__ERP_LEAVES__[index];

    globalMemory.__ERP_LEAVES__[index] = {
      ...leave,
      status,
      actionNotes: actionNotes || null,
      actionDate: new Date().toISOString(),
      actionBy: actionBy || "Admin",
      updatedAt: new Date().toISOString(),
    };

    const leaveYear = new Date(leave.startDate).getUTCFullYear() || getCurrentIstYear();
    const isCompOffMem = isCompOffPolicyOrType(leave.leaveType);

    // If newly approved, update leave balance used days
    if (status === "APPROVED" && previousStatus !== "APPROVED") {
      if (isCompOffMem) {
        await this.calculateCompOffBalanceForUser(leave.userId, leaveYear);
      } else {
        await this.getEmployeeBalances(leave.userId, leaveYear);
        const balIndex = globalMemory.__ERP_BALANCES__.findIndex(
          (b) => b.userId === leave.userId && b.leaveType === leave.leaveType && b.year === leaveYear
        );
        if (balIndex !== -1) {
          const bal = globalMemory.__ERP_BALANCES__[balIndex];
          const newUsed = bal.usedDays + leave.daysCount;
          globalMemory.__ERP_BALANCES__[balIndex] = {
            ...bal,
            usedDays: newUsed,
            remainingDays: Math.max(0, bal.allocatedDays - newUsed),
            updatedAt: new Date().toISOString(),
          };
        }
      }
    }

    // If previously approved but now rejected, restore used days
    if (previousStatus === "APPROVED" && status === "REJECTED") {
      if (isCompOffMem) {
        await this.calculateCompOffBalanceForUser(leave.userId, leaveYear);
      } else {
        const balIndex = globalMemory.__ERP_BALANCES__.findIndex(
          (b) => b.userId === leave.userId && b.leaveType === leave.leaveType && b.year === leaveYear
        );
        if (balIndex !== -1) {
          const bal = globalMemory.__ERP_BALANCES__[balIndex];
          const newUsed = Math.max(0, bal.usedDays - leave.daysCount);
          globalMemory.__ERP_BALANCES__[balIndex] = {
            ...bal,
            usedDays: newUsed,
            remainingDays: Math.max(0, bal.allocatedDays - newUsed),
            updatedAt: new Date().toISOString(),
          };
        }
      }
    }

    const user = globalMemory.__ERP_EMPLOYEES__.find((e) => e.id === leave.userId);
    if (status === "APPROVED" || status === "REJECTED") {
      notifyUser({
        userId: leave.userId,
        title: status === "APPROVED" ? "Leave Request Approved" : "Leave Request Rejected",
        message: `Your ${leave.leaveType} request (${leave.daysCount} day(s)) was ${
          status === "APPROVED" ? "approved" : "rejected"
        } by ${actionBy || "Admin"}.${actionNotes ? ` Remarks: ${actionNotes}` : ""}`,
        type: status === "APPROVED" ? "LEAVE_APPROVED" : "LEAVE_REJECTED",
        link: "/employee/leaves",
      }).catch(() => {});
    }
    return { ...globalMemory.__ERP_LEAVES__[index], user };
  },

  // HOLIDAYS & WORK ROSTER METHODS
  async getHolidays(targetYear) {
    // Generate automatic national & gazetted public holidays for calendar years (Republic Day, Independence Day, Gandhi Jayanti, Christmas Day, etc.)
    const curYear = getCurrentIstYear();
    const yearsToGenerate = targetYear ? [parseInt(targetYear, 10)] : [curYear - 1, curYear, curYear + 1];
    const nationalHolidays = [];
    yearsToGenerate.forEach((y) => {
      nationalHolidays.push(...getStandardNationalHolidays(y));
    });

    let dbHolidays = [];
    if (await isPrismaAvailable()) {
      try {
        const holidaysInDb = await prisma.holiday.findMany({
          orderBy: { date: "asc" },
        });
        dbHolidays = holidaysInDb.map((h) => ({
          ...h,
          date: h.date.toISOString().split("T")[0],
        }));
      } catch (err) {
        console.warn("Prisma holidays fallback:", err.message);
        dbHolidays = globalMemory.__ERP_HOLIDAYS__ || [];
      }
    } else {
      dbHolidays = globalMemory.__ERP_HOLIDAYS__ || [];
    }

    // Merge: National holidays are automatically included across the annual calendar.
    // Any holiday explicitly added or overridden in the Database (e.g. forced working day) takes precedence!
    const holidayMap = new Map();
    for (const nat of nationalHolidays) {
      holidayMap.set(nat.date, nat);
    }
    for (const dbh of dbHolidays) {
      holidayMap.set(dbh.date, dbh);
    }

    return Array.from(holidayMap.values()).sort((a, b) => a.date.localeCompare(b.date));
  },

  async createHoliday(data) {
    const dateStr = (data.date || "").split("T")[0];
    const parsedReqHours =
      data.requiredHours !== undefined && data.requiredHours !== null && data.requiredHours !== ""
        ? parseFloat(data.requiredHours)
        : null;
    const validReqHours =
      parsedReqHours !== null && Number.isFinite(parsedReqHours) && parsedReqHours > 0
        ? parsedReqHours
        : null;

    const newH = {
      id: "h-" + Date.now(),
      name: data.name,
      date: dateStr,
      type: data.type || (validReqHours !== null ? "REDUCED_HOURS" : "COMPANY"),
      isWorkingDay: data.isWorkingDay === true || validReqHours !== null,
      requiredHours: validReqHours,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (await isPrismaAvailable()) {
      try {
        const utcDate = new Date(`${newH.date}T00:00:00.000Z`);
        const dayEnd = new Date(`${newH.date}T23:59:59.999Z`);
        const existing = await prisma.holiday.findFirst({
          where: { date: { gte: utcDate, lte: dayEnd } },
        });
        const saved = existing
          ? await prisma.holiday.update({
              where: { id: existing.id },
              data: {
                name: newH.name,
                date: utcDate,
                type: newH.type,
                isWorkingDay: newH.isWorkingDay,
                requiredHours: newH.requiredHours,
              },
            })
          : await prisma.holiday.create({
              data: {
                name: newH.name,
                date: utcDate,
                type: newH.type,
                isWorkingDay: newH.isWorkingDay,
                requiredHours: newH.requiredHours,
              },
            });
        const createdHoliday = {
          ...saved,
          date: saved.date.toISOString().split("T")[0],
        };
        if (!createdHoliday.isWorkingDay) {
          ensureTomorrowHolidayNotifications(this.getHolidays.bind(this), true).catch(() => {});
        }
        return createdHoliday;
      } catch (err) {
        console.warn("Prisma create holiday fallback:", err.message);
      }
    }

    const idx = globalMemory.__ERP_HOLIDAYS__.findIndex((h) => h.date === dateStr);
    if (idx !== -1) {
      globalMemory.__ERP_HOLIDAYS__[idx] = newH;
    } else {
      globalMemory.__ERP_HOLIDAYS__.push(newH);
    }
    if (!newH.isWorkingDay) {
      ensureTomorrowHolidayNotifications(this.getHolidays.bind(this), true).catch(() => {});
    }
    return newH;
  },

  async deleteHoliday(id) {
    if (await isPrismaAvailable()) {
      try {
        await prisma.holiday.delete({ where: { id } });
        return true;
      } catch (err) {
        console.warn("Prisma delete holiday fallback:", err.message);
      }
    }
    const idx = globalMemory.__ERP_HOLIDAYS__.findIndex((h) => h.id === id);
    if (idx !== -1) {
      globalMemory.__ERP_HOLIDAYS__.splice(idx, 1);
      return true;
    }
    return false;
  },

  // CALENDAR SETTINGS (WEEKLY OFF & TIMINGS)
  async getCalendarSetting() {
    if (await isPrismaAvailable()) {
      try {
        let setting = await prisma.calendarSetting.findFirst();
        if (!setting) {
          setting = await prisma.calendarSetting.create({
            data: {
              id: "default-org-calendar",
              weeklyOffDay: "SUNDAY",
              defaultStartTime: "09:15 AM",
              defaultEndTime: "06:30 PM",
            },
          });
        }
        return setting;
      } catch (err) {
        console.warn("Prisma calendar setting fallback:", err.message);
      }
    }
    return (
      globalMemory.__ERP_CALENDAR_SETTING__ || {
        id: "default-org-calendar",
        weeklyOffDay: "SUNDAY",
        defaultStartTime: "09:15 AM",
        defaultEndTime: "06:30 PM",
      }
    );
  },

  async updateCalendarSetting(data) {
    if (await isPrismaAvailable()) {
      try {
        return await prisma.calendarSetting.upsert({
          where: { id: "default-org-calendar" },
          update: {
            weeklyOffDay: data.weeklyOffDay || "SUNDAY",
            defaultStartTime: data.defaultStartTime || "09:15 AM",
            defaultEndTime: data.defaultEndTime || "06:30 PM",
          },
          create: {
            id: "default-org-calendar",
            weeklyOffDay: data.weeklyOffDay || "SUNDAY",
            defaultStartTime: data.defaultStartTime || "09:15 AM",
            defaultEndTime: data.defaultEndTime || "06:30 PM",
          },
        });
      } catch (err) {
        console.warn("Prisma calendar update fallback:", err.message);
      }
    }
    globalMemory.__ERP_CALENDAR_SETTING__ = {
      ...(globalMemory.__ERP_CALENDAR_SETTING__ || {}),
      ...data,
    };
    return globalMemory.__ERP_CALENDAR_SETTING__;
  },

  // BIOMETRIC TIME SLOTS & GRACE WINDOWS (Super Admin Configurable)
  async getBiometricSlots() {
    if (await isPrismaAvailable()) {
      try {
        let slots = await prisma.biometricSlot.findMany({
          orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
          include: {
            users: {
              select: {
                id: true,
                employeeId: true,
                name: true,
                department: true,
                location: true,
                role: true,
                status: true,
              },
            },
          },
        });

        if (slots.length === 0) {
          const cal = await this.getCalendarSetting();
          const created = await prisma.biometricSlot.create({
            data: {
              name: "Standard Office Shift",
              startTime: cal?.defaultStartTime || "09:15 AM",
              endTime: cal?.defaultEndTime || "06:30 PM",
              graceMinutes: 15,
              isDefault: true,
            },
            include: {
              users: {
                select: {
                  id: true,
                  employeeId: true,
                  name: true,
                  department: true,
                  location: true,
                  role: true,
                  status: true,
                },
              },
            },
          });
          slots = [created];
        } else if (!slots.some((s) => s.isDefault)) {
          await prisma.biometricSlot.update({
            where: { id: slots[0].id },
            data: { isDefault: true },
          });
          slots[0].isDefault = true;
        }

        return slots;
      } catch (err) {
        console.warn("Prisma getBiometricSlots fallback:", err.message);
      }
    }

    if (!globalMemory.__ERP_BIOMETRIC_SLOTS__) {
      globalMemory.__ERP_BIOMETRIC_SLOTS__ = [
        {
          id: "slot-default-1",
          name: "Standard Office Shift",
          startTime: "09:15 AM",
          endTime: "06:30 PM",
          graceMinutes: 15,
          isDefault: true,
          users: [],
        },
      ];
    }
    return globalMemory.__ERP_BIOMETRIC_SLOTS__;
  },

  async createBiometricSlot(data) {
    const startTime = String(data.startTime || "09:00 AM").trim();
    const endTime = String(data.endTime || "06:00 PM").trim();
    if (parseEntryTimeMinutes(startTime) === null || parseEntryTimeMinutes(endTime) === null) {
      throw new Error("Please enter valid Start Time and End Time (e.g. 09:00 AM, 06:00 PM).");
    }
    const graceMinutes = Math.max(0, parseInt(data.graceMinutes ?? 15, 10) || 15);
    const isDefault = Boolean(data.isDefault);
    const userIds = Array.isArray(data.userIds) ? data.userIds.filter(Boolean) : [];

    if (await isPrismaAvailable()) {
      const existingCount = await prisma.biometricSlot.count();
      const shouldBeDefault = isDefault || existingCount === 0;
      if (shouldBeDefault) {
        await prisma.biometricSlot.updateMany({ data: { isDefault: false } });
      }
      const created = await prisma.biometricSlot.create({
        data: {
          name: String(data.name || `${startTime} - ${endTime}`).trim(),
          startTime,
          endTime,
          graceMinutes,
          isDefault: shouldBeDefault,
        },
      });
      if (userIds.length > 0) {
        await prisma.user.updateMany({
          where: { id: { in: userIds } },
          data: { shiftSlotId: created.id },
        });
      }

      const curYm = getIstDateTimeParts().dateString.slice(0, 7);
      const targets = shouldBeDefault
        ? await prisma.user.findMany({ where: { status: "ACTIVE" }, select: { id: true } })
        : userIds.map((id) => ({ id }));
      await Promise.allSettled(
        targets.map((u) => this.reconcileMonthlyLatePunches(u.id, curYm, { skipNotifications: true }))
      );

      return await prisma.biometricSlot.findUnique({
        where: { id: created.id },
        include: { users: { select: { id: true, employeeId: true, name: true, department: true, location: true } } },
      });
    }

    const newSlot = {
      id: `slot-${Date.now()}`,
      name: String(data.name || `${startTime} - ${endTime}`).trim(),
      startTime,
      endTime,
      graceMinutes,
      isDefault,
      users: [],
    };
    const slots = await this.getBiometricSlots();
    if (isDefault) slots.forEach((s) => (s.isDefault = false));
    slots.push(newSlot);
    return newSlot;
  },

  async updateBiometricSlot(id, data) {
    if (await isPrismaAvailable()) {
      const existing = await prisma.biometricSlot.findUnique({
        where: { id },
        include: { users: { select: { id: true } } },
      });
      if (!existing) throw new Error("Biometric time slot not found.");

      const startTime = data.startTime ? String(data.startTime).trim() : existing.startTime;
      const endTime = data.endTime ? String(data.endTime).trim() : existing.endTime;
      if (parseEntryTimeMinutes(startTime) === null || parseEntryTimeMinutes(endTime) === null) {
        throw new Error("Please enter valid Start Time and End Time (e.g. 10:00 AM, 06:00 PM).");
      }

      const graceMinutes =
        data.graceMinutes !== undefined ? Math.max(0, parseInt(data.graceMinutes, 10) || 0) : existing.graceMinutes;

      if (data.isDefault === true) {
        await prisma.biometricSlot.updateMany({
          where: { id: { not: id } },
          data: { isDefault: false },
        });
      }

      await prisma.biometricSlot.update({
        where: { id },
        data: {
          name: data.name ? String(data.name).trim() : existing.name,
          startTime,
          endTime,
          graceMinutes,
          isDefault: data.isDefault !== undefined ? Boolean(data.isDefault) : existing.isDefault,
        },
      });

      const affectedUserIds = new Set(existing.users.map((u) => u.id));
      if (Array.isArray(data.userIds)) {
        const nextIds = new Set(data.userIds.filter(Boolean));
        const toUnassign = existing.users.filter((u) => !nextIds.has(u.id)).map((u) => u.id);
        if (toUnassign.length > 0) {
          await prisma.user.updateMany({
            where: { id: { in: toUnassign } },
            data: { shiftSlotId: null },
          });
        }
        const toAssign = Array.from(nextIds);
        if (toAssign.length > 0) {
          await prisma.user.updateMany({
            where: { id: { in: toAssign } },
            data: { shiftSlotId: id },
          });
          toAssign.forEach((uid) => affectedUserIds.add(uid));
        }
      }

      const curYm = getIstDateTimeParts().dateString.slice(0, 7);
      const targets =
        data.isDefault === true
          ? (await prisma.user.findMany({ where: { status: "ACTIVE" }, select: { id: true } })).map((u) => u.id)
          : Array.from(affectedUserIds);
      await Promise.allSettled(
        targets.map((uid) => this.reconcileMonthlyLatePunches(uid, curYm, { skipNotifications: true }))
      );

      return await prisma.biometricSlot.findUnique({
        where: { id },
        include: { users: { select: { id: true, employeeId: true, name: true, department: true, location: true } } },
      });
    }

    const slots = await this.getBiometricSlots();
    const idx = slots.findIndex((s) => s.id === id);
    if (idx === -1) return null;
    if (data.isDefault) slots.forEach((s) => (s.isDefault = false));
    slots[idx] = { ...slots[idx], ...data };
    return slots[idx];
  },

  async deleteBiometricSlot(id) {
    if (await isPrismaAvailable()) {
      const all = await prisma.biometricSlot.findMany({ orderBy: { createdAt: "asc" } });
      if (all.length <= 1) {
        throw new Error("At least one default biometric slot must remain active.");
      }
      const target = all.find((s) => s.id === id);
      if (!target) throw new Error("Biometric slot not found.");

      const assignedUsers = await prisma.user.findMany({
        where: { shiftSlotId: id },
        select: { id: true },
      });

      await prisma.user.updateMany({
        where: { shiftSlotId: id },
        data: { shiftSlotId: null },
      });
      await prisma.biometricSlot.delete({ where: { id } });

      if (target.isDefault) {
        const replacement = all.find((s) => s.id !== id);
        if (replacement) {
          await prisma.biometricSlot.update({
            where: { id: replacement.id },
            data: { isDefault: true },
          });
        }
      }

      const curYm = getIstDateTimeParts().dateString.slice(0, 7);
      await Promise.allSettled(
        assignedUsers.map((u) => this.reconcileMonthlyLatePunches(u.id, curYm, { skipNotifications: true }))
      );
      return true;
    }

    const slots = await this.getBiometricSlots();
    if (slots.length <= 1) throw new Error("At least one default biometric slot must remain active.");
    globalMemory.__ERP_BIOMETRIC_SLOTS__ = slots.filter((s) => s.id !== id);
    return true;
  },

  async updateEmployeeWorkSettings({ userIds = [], weeklyOffDay, shiftSlotId }) {
    const cleanIds = Array.isArray(userIds) ? userIds.filter(Boolean) : [];
    if (cleanIds.length === 0) {
      throw new Error("Please select at least one employee.");
    }

    const updateData = {};
    if (weeklyOffDay !== undefined) {
      updateData.weeklyOffDay =
        weeklyOffDay && weeklyOffDay !== "INHERIT" ? String(weeklyOffDay).trim() : null;
    }
    if (shiftSlotId !== undefined) {
      updateData.shiftSlotId =
        shiftSlotId && shiftSlotId !== "DEFAULT" ? String(shiftSlotId).trim() : null;
    }

    if (await isPrismaAvailable()) {
      await prisma.user.updateMany({
        where: { id: { in: cleanIds } },
        data: updateData,
      });

      const curYm = getIstDateTimeParts().dateString.slice(0, 7);
      await Promise.allSettled(
        cleanIds.map((uid) => this.reconcileMonthlyLatePunches(uid, curYm, { skipNotifications: true }))
      );

      return await prisma.user.findMany({
        where: { id: { in: cleanIds } },
        select: {
          id: true,
          name: true,
          employeeId: true,
          weeklyOffDay: true,
          shiftSlotId: true,
          shiftSlot: true,
        },
      });
    }

    cleanIds.forEach((uid) => {
      const emp = (globalMemory.__ERP_EMPLOYEES__ || []).find((e) => e.id === uid);
      if (emp) Object.assign(emp, updateData);
    });
    return cleanIds;
  },

  async reconcileMonthlyLatePunches(userId, yearMonth, { skipNotifications = false } = {}) {
    if (!(await isPrismaAvailable()) || !userId || !yearMonth) return null;
    const [yStr, mStr] = String(yearMonth).split("-");
    const y = parseInt(yStr, 10);
    const m = parseInt(mStr, 10);
    if (!y || !m) return null;

    try {
      const start = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0));
      const end = new Date(Date.UTC(y, m, 0, 23, 59, 59));

      const [user, slots, calSetting, holidays, approvedLeaves, attRecords] = await Promise.all([
        prisma.user.findUnique({
          where: { id: userId },
          include: { shiftSlot: true },
        }),
        this.getBiometricSlots(),
        this.getCalendarSetting(),
        this.getHolidays(y),
        prisma.leaveRequest.findMany({
          where: { userId, status: "APPROVED" },
        }),
        prisma.attendanceRecord.findMany({
          where: { userId, date: { gte: start, lte: end } },
          orderBy: { date: "asc" },
        }),
      ]);

      if (!user || attRecords.length === 0) return null;

      // Resolve active slot for employee (explicit slot -> default slot -> 09:15 AM fallback)
      const defaultSlot = slots.find((s) => s.isDefault) || slots[0];
      const activeSlot = user.shiftSlot || defaultSlot || {
        name: "Standard Shift",
        startTime: calSetting?.defaultStartTime || "09:15 AM",
        endTime: calSetting?.defaultEndTime || "06:30 PM",
        graceMinutes: 15,
      };

      const slotStartMins = parseEntryTimeMinutes(activeSlot.startTime);
      const graceMins =
        typeof activeSlot.graceMinutes === "number" ? activeSlot.graceMinutes : 15;
      const offRule = user.weeklyOffDay || calSetting?.weeklyOffDay || "SUNDAY";
      const holidayMap = new Map(holidays.map((h) => [h.date, h]));
      const skipPenalties = isSuperAdminRole(user.role);

      const monthLabel = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      });

      let runningLateCount = 0;

      for (const rec of attRecords) {
        const dateStr = rec.date.toISOString().split("T")[0];
        const holiday = holidayMap.get(dateStr);
        const isWorkingDayOverride = Boolean(holiday && holiday.isWorkingDay);
        const activeHoliday = Boolean(holiday && !isWorkingDayOverride);
        const activeOff = Boolean(isWeeklyOffForRule(dateStr, offRule) && !isWorkingDayOverride);

        const morningLeaveExempt = approvedLeaves.some((l) => {
          const s = l.startDate.toISOString().split("T")[0];
          const e = l.endDate.toISOString().split("T")[0];
          if (dateStr < s || dateStr > e) return false;
          return !l.isHalfDay || l.halfDayType === "FIRST_HALF";
        });

        let checkInMins = null;
        if (rec.firstPunchAt) {
          checkInMins = getIstDateTimeParts(rec.firstPunchAt).minutesSinceMidnight;
        }
        if (checkInMins === null) {
          checkInMins = parseEntryTimeMinutes(rec.entryTime);
        }

        const exceedsGrace =
          !skipPenalties &&
          !activeOff &&
          !activeHoliday &&
          !morningLeaveExempt &&
          slotStartMins !== null &&
          checkInMins !== null &&
          checkInMins > slotStartMins + graceMins;

        const isExcusedOfficeWork = rec.officeWorkStatus === "APPROVED";

        if (exceedsGrace && !isExcusedOfficeWork) {
          runningLateCount += 1;
          const lateMinutes = Math.max(1, checkInMins - slotStartMins);
          const isLateAbsent = runningLateCount > 0 && runningLateCount % 3 === 0;

          await prisma.attendanceRecord.update({
            where: { id: rec.id },
            data: {
              expectedStartTime: activeSlot.startTime,
              graceMinutes: graceMins,
              isLate: true,
              lateMinutes,
              lateCountInMonth: runningLateCount,
              isLateAbsent,
            },
          });

          if (!skipNotifications) {
            const formattedDate = new Date(`${dateStr}T00:00:00+05:30`).toLocaleDateString("en-IN", {
              day: "numeric",
              month: "short",
              year: "numeric",
              timeZone: "Asia/Kolkata",
            });

            let title = `Late Check-In Warning (${runningLateCount}/3)`;
            let type = "LATE_WARNING";
            let message = `You punched in at ${rec.entryTime} on ${formattedDate} (Assigned shift: ${activeSlot.startTime}, ${graceMins} min grace). This is late check-in #${runningLateCount} of 3 for ${monthLabel}. If you were on official duty, submit an Office Work request from your calendar.`;

            if (isLateAbsent) {
              title = `3rd Late Check-In Warning — Marked Absent`;
              type = "LATE_ABSENT";
              message = `Alert: Late check-in #${runningLateCount} recorded at ${rec.entryTime} on ${formattedDate} (Shift: ${activeSlot.startTime}). As this reaches the 3rd late punch limit in ${monthLabel}, ${formattedDate} is marked as ABSENT. Submit an Office Work request if you were on official work.`;
            } else if (runningLateCount === 2) {
              title = `Late Check-In Warning (2/3)`;
              message = `Warning 2 of 3 for ${monthLabel}: You punched in late at ${rec.entryTime} on ${formattedDate} (Shift starts ${activeSlot.startTime}, ${graceMins} min grace). One more late punch this month will mark that day as ABSENT.`;
            }

            await notifyUser({
              userId: user.id,
              recipientEmail: user.email,
              recipientName: user.name,
              title,
              message,
              type,
              link: "/employee/calendar",
              dedupeKey: `LATE_${user.id}_${dateStr}`,
            }).catch(() => {});
          }
        } else {
          await prisma.attendanceRecord.update({
            where: { id: rec.id },
            data: {
              expectedStartTime: activeSlot.startTime,
              graceMinutes: graceMins,
              isLate: false,
              lateMinutes: 0,
              lateCountInMonth: null,
              isLateAbsent: false,
            },
          });
        }
      }

      return { lateCount: runningLateCount, slotName: activeSlot.name };
    } catch (err) {
      console.warn("reconcileMonthlyLatePunches error:", err.message);
      return null;
    }
  },

  async getOfficeWorkRequests(filters = {}) {
    if (await isPrismaAvailable()) {
      try {
        const where = { officeWorkStatus: { not: null } };
        if (filters.userId) where.userId = filters.userId;
        if (filters.status && filters.status !== "ALL") where.officeWorkStatus = filters.status;

        const rows = await prisma.attendanceRecord.findMany({
          where,
          orderBy: { updatedAt: "desc" },
          include: {
            user: {
              select: {
                id: true,
                employeeId: true,
                name: true,
                email: true,
                location: true,
                department: true,
                designation: true,
                avatarUrl: true,
                role: true,
              },
            },
          },
        });
        return rows.map((r) => ({
          ...r,
          date: r.date.toISOString(),
          firstPunchAt: r.firstPunchAt ? r.firstPunchAt.toISOString() : null,
          lastPunchAt: r.lastPunchAt ? r.lastPunchAt.toISOString() : null,
          officeWorkRequestedAt: r.officeWorkRequestedAt ? r.officeWorkRequestedAt.toISOString() : null,
          officeWorkActionAt: r.officeWorkActionAt ? r.officeWorkActionAt.toISOString() : null,
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
        }));
      } catch (err) {
        console.warn("getOfficeWorkRequests error:", err.message);
      }
    }
    return [];
  },

  async submitOfficeWorkRequest({ userId, date, reason }) {
    const cleanReason = String(reason || "").trim();
    if (!userId || !date || !cleanReason) {
      throw new Error("Employee ID, date, and office work reason are required.");
    }
    const dateStr = String(date).split("T")[0];
    const utcDate = new Date(`${dateStr}T00:00:00.000Z`);

    if (!(await isPrismaAvailable())) {
      throw new Error("Database connection required to submit Office Work request.");
    }

    const existing = await prisma.attendanceRecord.findUnique({
      where: { userId_date: { userId, date: utcDate } },
      include: {
        user: {
          select: { id: true, name: true, employeeId: true, department: true, location: true },
        },
      },
    });
    if (!existing) {
      throw new Error("No biometric punch record found for this date.");
    }

    const updated = await prisma.attendanceRecord.update({
      where: { id: existing.id },
      data: {
        officeWorkStatus: "PENDING",
        officeWorkReason: cleanReason,
        officeWorkRequestedAt: new Date(),
        officeWorkActionNotes: null,
        officeWorkActionBy: null,
        officeWorkActionAt: null,
      },
      include: { user: true },
    });

    await notifyAdmins({
      title: "New Late Punch Office Work Request",
      message: `${updated.user?.name || "An employee"} (${updated.user?.employeeId || ""}) requested to mark late punch on ${dateStr} (${updated.entryTime}) as Office Work: "${cleanReason}".`,
      type: "OFFICE_WORK_SUBMITTED",
      link: "/admin/leaves?tab=officework",
    }).catch(() => {});

    return {
      ...updated,
      date: updated.date.toISOString(),
    };
  },

  async reviewOfficeWorkRequest(id, { status, actionNotes, actionBy }) {
    if (!["APPROVED", "REJECTED"].includes(status)) {
      throw new Error("Invalid status. Must be APPROVED or REJECTED.");
    }
    if (!(await isPrismaAvailable())) {
      throw new Error("Database connection required.");
    }

    const updated = await prisma.attendanceRecord.update({
      where: { id },
      data: {
        officeWorkStatus: status,
        officeWorkActionNotes: actionNotes ? String(actionNotes).trim() : null,
        officeWorkActionBy: actionBy || "Administrator",
        officeWorkActionAt: new Date(),
      },
      include: { user: true },
    });

    const dateStr = updated.date.toISOString().split("T")[0];
    await this.reconcileMonthlyLatePunches(updated.userId, dateStr.slice(0, 7), {
      skipNotifications: true,
    });

    await notifyUser({
      userId: updated.userId,
      recipientEmail: updated.user?.email,
      recipientName: updated.user?.name,
      title:
        status === "APPROVED"
          ? "Office Work Request Approved — Late Punch Excused"
          : "Office Work Request Rejected",
      message:
        status === "APPROVED"
          ? `Your Office Work request for ${dateStr} (${updated.entryTime}) was approved by ${actionBy || "Admin"}. This day is no longer counted as a late punch.`
          : `Your Office Work request for ${dateStr} (${updated.entryTime}) was rejected by ${actionBy || "Admin"}.${actionNotes ? ` Remarks: ${actionNotes}` : ""}`,
      type: status === "APPROVED" ? "OFFICE_WORK_APPROVED" : "OFFICE_WORK_REJECTED",
      link: "/employee/calendar",
    }).catch(() => {});

    return {
      ...updated,
      date: updated.date.toISOString(),
    };
  },

  // DEPARTMENT METHODS
  async getDepartments() {
    if (await isPrismaAvailable()) {
      try {
        let depts = await prisma.department.findMany({
          orderBy: { createdAt: "asc" },
        });

        // Ensure default departments and Admin Department exist in DB
        if (depts.length === 0) {
          for (const d of defaultDepartments) {
            await prisma.department.create({
              data: {
                name: d.name,
                code: d.code,
                location: d.location || DEFAULT_LOCATION_NAME,
                description: d.description,
                headName: d.headName,
              },
            }).catch(() => {});
          }
          depts = await prisma.department.findMany({
            orderBy: { createdAt: "asc" },
          });
        } else {
          let seeded = false;
          if (!depts.some((d) => d.code === "ADM" || d.name === "Admin Department" || d.name === "Administration")) {
            await prisma.department.create({
              data: {
                name: "Admin Department",
                code: "ADM",
                location: ALL_LOCATIONS_VALUE,
                description: "Executive administration, management, and system governance.",
                headName: "Dhiraj Gaikwad",
              },
            }).catch(() => {});
            seeded = true;
          }
          if (!depts.some((d) => d.name === "Manager" || d.code === "MGR")) {
            await prisma.department.create({
              data: {
                name: "Manager",
                code: "MGR",
                location: ALL_LOCATIONS_VALUE,
                description: "Cross-branch & branch leadership overseeing operations, staff, and attendance.",
                headName: "",
              },
            }).catch(() => {});
            seeded = true;
          }
          if (seeded) {
            depts = await prisma.department.findMany({
              orderBy: { createdAt: "asc" },
            });
          }
        }
        return depts.map((d) => ({
          ...d,
          location: normalizeLocationName(d.location),
          permissions: normalizeDeptPermissions(d.permissions),
        }));
      } catch (err) {
        console.warn("Prisma fallback for departments:", err.message);
      }
    }
    return globalMemory.__ERP_DEPARTMENTS__.map((d) => ({
      ...d,
      location: normalizeLocationName(d.location),
      permissions: normalizeDeptPermissions(d.permissions),
    }));
  },

  async getDepartmentById(id) {
    if (await isPrismaAvailable()) {
      try {
        const d = await prisma.department.findUnique({
          where: { id },
        });
        return d
          ? {
              ...d,
              location: normalizeLocationName(d.location),
              permissions: normalizeDeptPermissions(d.permissions),
            }
          : null;
      } catch (err) {
        console.warn("Prisma fallback:", err.message);
      }
    }
    const found = globalMemory.__ERP_DEPARTMENTS__.find((d) => d.id === id);
    return found
      ? {
          ...found,
          location: normalizeLocationName(found.location),
          permissions: normalizeDeptPermissions(found.permissions),
        }
      : null;
  },

  async createDepartment(data) {
    const normalizedPerms = normalizeDeptPermissions(data.permissions);
    const deptLocation = normalizeLocationName(data.location);
    const newDept = {
      id: "dept-" + Date.now(),
      name: data.name,
      code: (data.code || data.name.substring(0, 4)).toUpperCase().trim(),
      location: deptLocation,
      description: data.description || "",
      headName: data.headName || "",
      permissions: normalizedPerms,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (await isPrismaAvailable()) {
      try {
        const created = await prisma.department.create({
          data: {
            name: newDept.name,
            code: newDept.code,
            location: deptLocation,
            description: newDept.description,
            headName: newDept.headName,
            permissions: normalizedPerms,
          },
        });
        return {
          ...created,
          location: normalizeLocationName(created.location),
          permissions: normalizeDeptPermissions(created.permissions),
        };
      } catch (err) {
        console.warn("Prisma create department fallback:", err.message);
      }
    }

    globalMemory.__ERP_DEPARTMENTS__.push(newDept);
    return newDept;
  },

  async updateDepartment(id, data) {
    const updatePayload = {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.code !== undefined ? { code: data.code.toUpperCase().trim() } : {}),
      ...(data.location !== undefined ? { location: normalizeLocationName(data.location) } : {}),
      ...(data.description !== undefined ? { description: data.description } : {}),
      ...(data.headName !== undefined ? { headName: data.headName } : {}),
      ...(data.permissions !== undefined
        ? { permissions: normalizeDeptPermissions(data.permissions) }
        : {}),
    };

    if (await isPrismaAvailable()) {
      try {
        const updated = await prisma.department.update({
          where: { id },
          data: updatePayload,
        });
        return {
          ...updated,
          location: normalizeLocationName(updated.location),
          permissions: normalizeDeptPermissions(updated.permissions),
        };
      } catch (err) {
        console.warn("Prisma update department fallback:", err.message);
      }
    }

    const index = globalMemory.__ERP_DEPARTMENTS__.findIndex((d) => d.id === id);
    if (index === -1) return null;
    globalMemory.__ERP_DEPARTMENTS__[index] = {
      ...globalMemory.__ERP_DEPARTMENTS__[index],
      ...updatePayload,
      updatedAt: new Date().toISOString(),
    };
    return globalMemory.__ERP_DEPARTMENTS__[index];
  },

  async deleteDepartment(id) {
    if (await isPrismaAvailable()) {
      try {
        await prisma.department.delete({ where: { id } });
        return true;
      } catch (err) {
        console.warn("Prisma delete department fallback:", err.message);
      }
    }

    const index = globalMemory.__ERP_DEPARTMENTS__.findIndex((d) => d.id === id);
    if (index === -1) return false;
    globalMemory.__ERP_DEPARTMENTS__.splice(index, 1);
    return true;
  },

  // OFFICE LOCATION METHODS
  async getLocations() {
    if (await isPrismaAvailable()) {
      try {
        let locs = await prisma.officeLocation.findMany({
          orderBy: { createdAt: "asc" },
        });
        if (locs.length === 0) {
          await prisma.officeLocation.create({
            data: {
              name: DEFAULT_LOCATION_NAME,
              city: "Pune",
              address: DEFAULT_LOCATION_NAME,
            },
          }).catch(() => {});
          locs = await prisma.officeLocation.findMany({
            orderBy: { createdAt: "asc" },
          });
        }
        return locs;
      } catch (err) {
        console.warn("Prisma locations fallback:", err.message);
      }
    }
    return globalMemory.__ERP_LOCATIONS__;
  },

  async createLocation(data) {
    const cleanName = normalizeLocationName(data.name);
    const newLoc = {
      id: "loc-" + Date.now(),
      name: cleanName,
      city: (data.city || "").trim(),
      address: (data.address || "").trim(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (await isPrismaAvailable()) {
      try {
        const existing = await prisma.officeLocation.findFirst({
          where: { name: { equals: cleanName, mode: "insensitive" } },
        });
        if (existing) {
          return await prisma.officeLocation.update({
            where: { id: existing.id },
            data: {
              city: newLoc.city || existing.city,
              address: newLoc.address || existing.address,
            },
          });
        }
        return await prisma.officeLocation.create({
          data: {
            name: newLoc.name,
            city: newLoc.city,
            address: newLoc.address,
          },
        });
      } catch (err) {
        console.warn("Prisma create location fallback:", err.message);
      }
    }

    const existingIdx = globalMemory.__ERP_LOCATIONS__.findIndex(
      (l) => l.name.toLowerCase() === cleanName.toLowerCase()
    );
    if (existingIdx === -1) {
      globalMemory.__ERP_LOCATIONS__.push(newLoc);
      return newLoc;
    }
    return globalMemory.__ERP_LOCATIONS__[existingIdx];
  },

  async deleteLocation(id) {
    if (await isPrismaAvailable()) {
      try {
        const loc = await prisma.officeLocation.findUnique({ where: { id } });
        if (loc && loc.name.toLowerCase() === DEFAULT_LOCATION_NAME.toLowerCase()) {
          throw new Error("Default SB Road Office location cannot be deleted.");
        }
        await prisma.officeLocation.delete({ where: { id } });
        return true;
      } catch (err) {
        if (err.message.includes("SB Road Office")) throw err;
        console.warn("Prisma delete location fallback:", err.message);
      }
    }
    const idx = globalMemory.__ERP_LOCATIONS__.findIndex((l) => l.id === id);
    if (idx !== -1) {
      if (globalMemory.__ERP_LOCATIONS__[idx].name.toLowerCase() === DEFAULT_LOCATION_NAME.toLowerCase()) {
        throw new Error("Default SB Road Office location cannot be deleted.");
      }
      globalMemory.__ERP_LOCATIONS__.splice(idx, 1);
      return true;
    }
    return false;
  },

  // COMPENSATORY OFF (COMP OFF) METHODS
  async getCompOffRequests(userId = null) {
    const SIXTY_DAYS_MS = 60 * 24 * 60 * 60 * 1000;
    const now = new Date();

    if (await isPrismaAvailable()) {
      try {
        const where = userId ? { userId } : {};
        const items = await prisma.compOffRequest.findMany({
          where,
          include: {
            user: {
              select: {
                id: true,
                employeeId: true,
                name: true,
                email: true,
                location: true,
                department: true,
                designation: true,
                avatarUrl: true,
              },
            },
          },
          orderBy: { date: "desc" },
        });

        return items.map((claim) => {
          const claimDate = new Date(claim.date);
          const validUntil = new Date(claimDate.getTime() + SIXTY_DAYS_MS);
          const isExpired = claim.status === "APPROVED" && now > validUntil;
          const daysRemaining = Math.max(0, Math.ceil((validUntil.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));

          return {
            ...claim,
            date: claim.date.toISOString(),
            validUntil: validUntil.toISOString(),
            isExpired,
            daysRemaining,
            validityDays: 60,
          };
        });
      } catch (err) {
        console.warn("Prisma compOff get fallback:", err.message);
      }
    }

    let items = globalMemory.__ERP_COMP_OFFS__ || [];
    if (userId) {
      items = items.filter((c) => c.userId === userId);
    }
    return items.map((c) => {
      const user = (globalMemory.__ERP_EMPLOYEES__ || []).find((e) => e.id === c.userId);
      const claimDate = new Date(c.date);
      const validUntil = new Date(claimDate.getTime() + SIXTY_DAYS_MS);
      const isExpired = c.status === "APPROVED" && now > validUntil;
      const daysRemaining = Math.max(0, Math.ceil((validUntil.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));

      return {
        ...c,
        user,
        validUntil: validUntil.toISOString(),
        isExpired,
        daysRemaining,
        validityDays: 60,
      };
    });
  },

  async createCompOffRequest(data) {
    const newClaim = {
      id: "compoff-" + Date.now(),
      userId: data.userId,
      date: new Date(data.date).toISOString(),
      entryTime: data.entryTime || "09:30 AM",
      exitTime: data.exitTime || "06:30 PM",
      hoursWorked: parseFloat(data.hoursWorked) || 8.0,
      reason: data.reason || "Worked on official duties during weekend/holiday.",
      status: "PENDING",
      actionNotes: null,
      actionDate: null,
      actionBy: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (await isPrismaAvailable()) {
      try {
        const created = await prisma.compOffRequest.create({
          data: {
            userId: data.userId,
            date: new Date(data.date),
            entryTime: newClaim.entryTime,
            exitTime: newClaim.exitTime,
            hoursWorked: newClaim.hoursWorked,
            reason: newClaim.reason,
            status: "PENDING",
          },
          include: {
            user: {
              select: {
                id: true,
                employeeId: true,
                name: true,
                email: true,
                department: true,
                designation: true,
              },
            },
          },
        });
        const dateFmt = new Date(created.date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
        await notifyAdmins({
          title: "New Comp Off Claim",
          message: `${created.user?.name || "An employee"} (${created.user?.employeeId || ""}) claimed +1 Comp Off for duty on ${dateFmt} (${newClaim.hoursWorked} hrs).`,
          type: "COMPOFF_SUBMITTED",
          link: "/admin/leaves?tab=compoff",
        }).catch(() => {});
        return created;
      } catch (err) {
        console.warn("Prisma compOff create fallback:", err.message);
      }
    }

    globalMemory.__ERP_COMP_OFFS__.push(newClaim);
    const user = globalMemory.__ERP_EMPLOYEES__.find((e) => e.id === newClaim.userId);
    notifyAdmins({
      title: "New Comp Off Claim",
      message: `${user?.name || "An employee"} claimed +1 Comp Off for duty on ${newClaim.date.slice(0, 10)}.`,
      type: "COMPOFF_SUBMITTED",
      link: "/admin/leaves?tab=compoff",
    }).catch(() => {});
    return { ...newClaim, user };
  },

  async updateCompOffStatus(id, { status, actionNotes, actionBy }) {
    if (await isPrismaAvailable()) {
      try {
        const existing = await prisma.compOffRequest.findUnique({ where: { id } });
        const previousStatus = existing ? existing.status : null;

        const updated = await prisma.compOffRequest.update({
          where: { id },
          data: {
            status,
            actionNotes: actionNotes || null,
            actionBy: actionBy || "Administrator",
            actionDate: new Date(),
          },
          include: {
            user: true,
          },
        });

        // Recalculate Comp-Off balance with 60-day validity window (current year + claim year if spanning boundary)
        const curYear = getCurrentIstYear();
        const claimYear = new Date(updated.date).getUTCFullYear() || curYear;
        await this.calculateCompOffBalanceForUser(updated.userId, curYear);
        if (claimYear !== curYear) {
          await this.calculateCompOffBalanceForUser(updated.userId, claimYear);
        }

        if (status === "APPROVED" || status === "REJECTED") {
          const dateFmt = new Date(updated.date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
          await notifyUser({
            userId: updated.userId,
            recipientEmail: updated.user?.email,
            recipientName: updated.user?.name,
            title: status === "APPROVED" ? "Comp Off Approved (+1 Day)" : "Comp Off Claim Rejected",
            message: `Your Comp Off claim for ${dateFmt} was ${
              status === "APPROVED"
                ? "approved (+1 Compensatory Off credited, valid for 60 days)"
                : "rejected"
            } by ${actionBy || "Admin"}.${actionNotes ? ` Remarks: ${actionNotes}` : ""}`,
            type: status === "APPROVED" ? "COMPOFF_APPROVED" : "COMPOFF_REJECTED",
            link: "/employee/calendar",
          }).catch(() => {});
        }

        return updated;
      } catch (err) {
        console.warn("Prisma compOff update fallback:", err.message);
      }
    }

    const index = globalMemory.__ERP_COMP_OFFS__.findIndex((c) => c.id === id);
    if (index === -1) return null;

    const previousStatus = globalMemory.__ERP_COMP_OFFS__[index].status;
    globalMemory.__ERP_COMP_OFFS__[index] = {
      ...globalMemory.__ERP_COMP_OFFS__[index],
      status,
      actionNotes: actionNotes || null,
      actionBy: actionBy || "Administrator",
      actionDate: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const claim = globalMemory.__ERP_COMP_OFFS__[index];

    const curYear = getCurrentIstYear();
    const claimYear = new Date(claim.date).getUTCFullYear() || curYear;
    await this.calculateCompOffBalanceForUser(claim.userId, curYear);
    if (claimYear !== curYear) {
      await this.calculateCompOffBalanceForUser(claim.userId, claimYear);
    }

    const user = globalMemory.__ERP_EMPLOYEES__.find((e) => e.id === claim.userId);
    if (status === "APPROVED" || status === "REJECTED") {
      notifyUser({
        userId: claim.userId,
        title: status === "APPROVED" ? "Comp Off Approved (+1 Day)" : "Comp Off Claim Rejected",
        message: `Your Comp Off claim for ${String(claim.date).slice(0, 10)} was ${
          status === "APPROVED" ? "approved (+1 Compensatory Off credited, valid for 60 days)" : "rejected"
        } by ${actionBy || "Admin"}.`,
        type: status === "APPROVED" ? "COMPOFF_APPROVED" : "COMPOFF_REJECTED",
        link: "/employee/calendar",
      }).catch(() => {});
    }
    return { ...claim, user };
  },

  // BIOMETRIC PUNCH PROCESSING (eSSL / eTimeTrackLite)
  async getAttendanceRecords({ userId = null, year = null, month = null } = {}) {
    if (await isPrismaAvailable()) {
      try {
        const where = {};
        if (userId) where.userId = userId;
        if (year && month) {
          const y = parseInt(year, 10);
          const m = parseInt(month, 10); // 1-12
          const start = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0));
          const end = new Date(Date.UTC(y, m, 0, 23, 59, 59));
          where.date = { gte: start, lte: end };
        } else if (year) {
          const y = parseInt(year, 10);
          const start = new Date(Date.UTC(y, 0, 1, 0, 0, 0));
          const end = new Date(Date.UTC(y, 11, 31, 23, 59, 59));
          where.date = { gte: start, lte: end };
        }
        const rows = await prisma.attendanceRecord.findMany({
          where,
          orderBy: { date: "asc" },
        });
        return rows.map((r) => ({
          ...r,
          date: r.date.toISOString(),
          firstPunchAt: r.firstPunchAt ? r.firstPunchAt.toISOString() : null,
          lastPunchAt: r.lastPunchAt ? r.lastPunchAt.toISOString() : null,
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
        }));
      } catch (err) {
        console.warn("Prisma getAttendanceRecords fallback:", err.message);
      }
    }

    const items = globalMemory.__ERP_ATTENDANCE__ || [];
    return items.filter((r) => {
      if (userId && r.userId !== userId) return false;
      if (year && month) {
        const d = (r.date || "").slice(0, 7);
        const target = `${year}-${String(month).padStart(2, "0")}`;
        if (d !== target) return false;
      }
      return true;
    });
  },

  async processBiometricPunches(punches = []) {
    let processedCount = 0;
    let skippedCount = 0;
    const results = [];

    // Retrieve all active registered employees
    let employees = [];
    try {
      employees = await this.getEmployees();
    } catch (e) {
      employees = globalMemory.__ERP_EMPLOYEES__ || [];
    }

    // Helper to find employee:
    // Priority 1: Location + Biometric ID (when location provided by branch sync agent)
    // Priority 2: Global Biometric ID (exact, then numeric equivalence)
    // Priority 3: ERP employeeId / internal id / email / trailing sequence digits
    const findEmployee = (rawId, rawLocation = null) => {
      if (rawId === undefined || rawId === null) return null;
      const rawTrimmed = String(rawId).trim();
      if (!rawTrimmed) return null;
      const strId = rawTrimmed.toUpperCase();
      const locLower = rawLocation ? String(rawLocation).trim().toLowerCase() : null;

      // 1a. Exact match on location + biometricId
      if (locLower) {
        let locEmp = employees.find(
          (e) =>
            normalizeLocationName(e.location).toLowerCase() === locLower &&
            e.biometricId &&
            String(e.biometricId).trim().toUpperCase() === strId
        );
        if (locEmp) return locEmp;

        if (/^\d+$/.test(rawTrimmed)) {
          const rawNum = parseInt(rawTrimmed, 10);
          locEmp = employees.find((e) => {
            if (normalizeLocationName(e.location).toLowerCase() !== locLower) return false;
            const bio = e.biometricId ? String(e.biometricId).trim() : "";
            return /^\d+$/.test(bio) && parseInt(bio, 10) === rawNum;
          });
          if (locEmp) return locEmp;
        }
      }

      // 2a. Exact match on Admin-configured biometricId
      let emp = employees.find(
        (e) => e.biometricId && String(e.biometricId).trim().toUpperCase() === strId
      );
      if (emp) return emp;

      // 2b. Numeric equivalence match on biometricId (e.g. "005" === "5")
      if (/^\d+$/.test(rawTrimmed)) {
        const rawNum = parseInt(rawTrimmed, 10);
        emp = employees.find((e) => {
          const bio = e.biometricId ? String(e.biometricId).trim() : "";
          return /^\d+$/.test(bio) && parseInt(bio, 10) === rawNum;
        });
        if (emp) return emp;
      }

      // 3a. Exact match on ERP employeeId, id, or email
      emp = employees.find(
        (e) =>
          e.employeeId?.toUpperCase() === strId ||
          e.id === rawTrimmed ||
          e.email?.toUpperCase() === strId
      );
      if (emp) return emp;

      // 3b. Trailing numeric sequence fallback against ERP employeeId (e.g. "1" -> "DG-26-0001")
      if (/^\d+$/.test(rawTrimmed)) {
        const num = parseInt(rawTrimmed, 10);
        emp = employees.find((e) => {
          const empNumMatch = e.employeeId?.match(/(\d+)$/);
          return empNumMatch && parseInt(empNumMatch[1], 10) === num;
        });
      }
      return emp;
    };

    // Parse timestamp as IST (Asia/Kolkata) if no timezone offset is included
    const parseOfficeTimestamp = (raw) => {
      if (!raw) return null;
      const s = String(raw).trim();
      if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(s)) {
        return new Date(s.replace(" ", "T") + "+05:30");
      }
      return new Date(s);
    };

    const getIstDateStr = (d) =>
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(d);

    const formatIstTime = (d) =>
      d.toLocaleTimeString("en-US", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });

    // Group punches by employee + IST date
    const grouped = {};
    for (const p of punches) {
      const punchLocation = p.location || p.punchLocation || null;
      const emp = findEmployee(p.employeeId || p.userId || p.enrollNo, punchLocation);
      if (!emp) {
        skippedCount++;
        continue;
      }

      const punchDate = parseOfficeTimestamp(p.punchTime || p.logDate || p.timestamp);
      if (!punchDate || isNaN(punchDate.getTime())) {
        skippedCount++;
        continue;
      }

      const istDateStr = getIstDateStr(punchDate);
      const dateKey = `${emp.id}_${istDateStr}`;
      if (!grouped[dateKey]) {
        grouped[dateKey] = {
          user: emp,
          dateStr: istDateStr,
          date: new Date(istDateStr + "T00:00:00.000Z"),
          punchLocation: punchLocation ? String(punchLocation).trim() : normalizeLocationName(emp.location),
          punches: [],
        };
      }
      grouped[dateKey].punches.push(punchDate);
    }

    const dbAvailable = await isPrismaAvailable();
    const calSetting = await this.getCalendarSetting().catch(() => ({ weeklyOffDay: "SUNDAY" }));
    const orgWeeklyOff = calSetting?.weeklyOffDay || "SUNDAY";
    const yearsInBatch = Array.from(
      new Set(Object.values(grouped).map((g) => g.date.getUTCFullYear()))
    );
    const holidaysMapByYear = new Map();
    for (const y of yearsInBatch) {
      const hs = await this.getHolidays(y).catch(() => []);
      holidaysMapByYear.set(y, new Map(hs.map((h) => [h.date, h])));
    }

    // Process each employee-day
    for (const key of Object.values(grouped)) {
      key.punches.sort((a, b) => a - b);
      let firstPunch = key.punches[0];
      let lastPunch = key.punches[key.punches.length - 1];
      let totalPunches = key.punches.length;

      if (dbAvailable) {
        try {
          const existingAtt = await prisma.attendanceRecord.findUnique({
            where: {
              userId_date: {
                userId: key.user.id,
                date: key.date,
              },
            },
          });

          if (existingAtt) {
            if (existingAtt.firstPunchAt && existingAtt.firstPunchAt < firstPunch) {
              firstPunch = existingAtt.firstPunchAt;
            }
            if (existingAtt.lastPunchAt && existingAtt.lastPunchAt > lastPunch) {
              lastPunch = existingAtt.lastPunchAt;
            }
            totalPunches = Math.max(existingAtt.totalPunches + key.punches.length, 2);
          }
        } catch (err) {
          console.warn("Existing attendance check fallback:", err.message);
        }
      }

      const durationMs = Math.max(0, lastPunch.getTime() - firstPunch.getTime());
      const hasDistinctExit = durationMs >= 60 * 1000; // at least 1 min between first and last punch
      const hoursWorked = hasDistinctExit
        ? parseFloat((durationMs / (1000 * 60 * 60)).toFixed(2))
        : 0;

      const entryTime = formatIstTime(firstPunch);
      const exitTime = hasDistinctExit ? formatIstTime(lastPunch) : null;
      const attStatus = !hasDistinctExit ? "ACTIVE" : hoursWorked < 4.5 ? "HALF_DAY" : "PRESENT";

      if (dbAvailable) {
        try {
          await prisma.attendanceRecord.upsert({
            where: {
              userId_date: {
                userId: key.user.id,
                date: key.date,
              },
            },
            update: {
              firstPunchAt: firstPunch,
              lastPunchAt: lastPunch,
              entryTime,
              exitTime,
              hoursWorked,
              totalPunches,
              status: attStatus,
              source: "ESSL_BIOMETRIC",
              punchLocation: key.punchLocation,
            },
            create: {
              userId: key.user.id,
              date: key.date,
              firstPunchAt: firstPunch,
              lastPunchAt: lastPunch,
              entryTime,
              exitTime,
              hoursWorked,
              totalPunches,
              status: attStatus,
              source: "ESSL_BIOMETRIC",
              punchLocation: key.punchLocation,
            },
          });
        } catch (err) {
          console.warn("Attendance upsert error:", err.message);
        }
      } else {
        if (!globalMemory.__ERP_ATTENDANCE__) globalMemory.__ERP_ATTENDANCE__ = [];
        const idx = globalMemory.__ERP_ATTENDANCE__.findIndex(
          (a) => a.userId === key.user.id && a.date.slice(0, 10) === key.dateStr
        );
        const rec = {
          id: `att-${key.user.id}-${key.dateStr}`,
          userId: key.user.id,
          date: key.date.toISOString(),
          firstPunchAt: firstPunch.toISOString(),
          lastPunchAt: lastPunch.toISOString(),
          entryTime,
          exitTime,
          hoursWorked,
          totalPunches,
          status: attStatus,
          source: "ESSL_BIOMETRIC",
          updatedAt: new Date().toISOString(),
        };
        if (idx !== -1) globalMemory.__ERP_ATTENDANCE__[idx] = rec;
        else globalMemory.__ERP_ATTENDANCE__.push(rec);
      }

      // Check if this date was an employee Weekly Off (or non-working holiday)
      const empOffRule = key.user.weeklyOffDay || orgWeeklyOff;
      const yearHolidaysMap = holidaysMapByYear.get(key.date.getUTCFullYear());
      const dayHoliday = yearHolidaysMap ? yearHolidaysMap.get(key.dateStr) : null;
      const isWorkingDayOverride = Boolean(dayHoliday && dayHoliday.isWorkingDay);
      const isEmployeeOffDay =
        !isWorkingDayOverride &&
        (isWeeklyOffForRule(key.dateStr, empOffRule) || Boolean(dayHoliday && !dayHoliday.isWorkingDay));

      // If employee off-day or holiday worked >= 4 hrs, auto-create or update CompOffRequest
      if (isEmployeeOffDay && hoursWorked >= 4.0 && dbAvailable) {
        try {
          const existingClaim = await prisma.compOffRequest.findFirst({
            where: {
              userId: key.user.id,
              date: key.date,
            },
          });

          if (!existingClaim) {
            await prisma.compOffRequest.create({
              data: {
                userId: key.user.id,
                date: key.date,
                entryTime,
                exitTime: exitTime || formatIstTime(lastPunch),
                hoursWorked,
                reason: `eSSL Biometric Attendance: Auto-detected weekend/holiday duty (${hoursWorked} hrs).`,
                status: "PENDING",
              },
            });
          } else {
            await prisma.compOffRequest.update({
              where: { id: existingClaim.id },
              data: {
                entryTime,
                exitTime: exitTime || formatIstTime(lastPunch),
                hoursWorked,
              },
            });
          }
        } catch (err) {
          console.warn("Auto compOff Prisma error:", err.message);
        }
      }

      processedCount += key.punches.length;
      results.push({
        employee: key.user.name,
        employeeId: key.user.employeeId,
        biometricId: key.user.biometricId || null,
        date: key.dateStr,
        entryTime,
        exitTime: exitTime || "Pending",
        hoursWorked,
        totalPunches,
        status: attStatus,
        isSundayDuty: isEmployeeOffDay,
      });
    }

    // Reconcile monthly late punches (15m grace, 1/2/3 alerts & 3rd late Absent) + half-day leave deductions
    if (dbAvailable && results.length > 0) {
      const seenUserMonths = new Set();
      const seenUserYears = new Set();
      for (const key of Object.values(grouped)) {
        const ym = key.dateStr.slice(0, 7);
        const umKey = `${key.user.id}::${ym}`;
        if (!seenUserMonths.has(umKey)) {
          seenUserMonths.add(umKey);
          await this.reconcileMonthlyLatePunches(key.user.id, ym);
        }

        const y = key.date.getUTCFullYear();
        const k = `${key.user.id}_${y}`;
        if (!seenUserYears.has(k)) {
          seenUserYears.add(k);
          await this.reconcileHalfDayAttendanceDeductions(key.user.id, y);
        }
      }
    }

    return {
      processedCount,
      skippedCount,
      daysRecorded: results.length,
      records: results,
    };
  },
};
