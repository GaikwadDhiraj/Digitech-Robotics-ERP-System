export const DEFAULT_LOCATION_NAME = "SB Road Office";
export const ALL_LOCATIONS_VALUE = "All Locations";

export function isSuperAdminRole(role) {
  return String(role || "").toUpperCase() === "SUPER_ADMIN";
}

export function isAdminRole(role) {
  const r = String(role || "").toUpperCase();
  return r === "SUPER_ADMIN" || r === "ADMIN";
}

export function isAllLocationsValue(loc) {
  return String(loc || "").trim().toLowerCase() === ALL_LOCATIONS_VALUE.toLowerCase();
}

export function normalizeLocationName(loc) {
  const trimmed = String(loc || "").trim();
  if (!trimmed) return DEFAULT_LOCATION_NAME;
  if (trimmed.toLowerCase() === ALL_LOCATIONS_VALUE.toLowerCase()) {
    return ALL_LOCATIONS_VALUE;
  }
  return trimmed;
}

export const PERMISSION_GROUPS = [
  {
    id: "employees",
    label: "Employee Data & Directory",
    description: "Control access to staff profiles, directory creation, editing, and removal.",
    permissions: [
      {
        key: "employees_view",
        label: "View Employee Data",
        description: "View staff directory, basic employee profiles, designations, and contact info.",
      },
      {
        key: "employees_view_bank",
        label: "View Bank Account Details",
        description: "View employee bank account holder, bank name, account number, IFSC, and bank verification documents.",
      },
      {
        key: "employees_view_salary",
        label: "View Employment & CTC (Salary)",
        description: "View employee annual salary / CTC figures and payroll compensation data.",
      },
      {
        key: "employees_view_kyc",
        label: "View KYC & Uploaded Documents",
        description: "View Aadhaar, PAN card numbers, addresses, and uploaded Resume / KYC documents.",
      },
      {
        key: "employees_create",
        label: "Add Employees",
        description: "Create new employee accounts and assign biometric / eTimeTrack IDs.",
      },
      {
        key: "employees_edit",
        label: "Edit Employee Data & Status",
        description: "Edit employee details, roles, biometric IDs, CTC, and activate/deactivate staff.",
      },
      {
        key: "employees_delete",
        label: "Delete Employees",
        description: "Permanently remove employee accounts from the directory.",
      },
    ],
  },
  {
    id: "calendar",
    label: "Calendar & Biometric Attendance",
    description: "Control visibility of employee attendance calendars and monthly CSV reporting.",
    permissions: [
      {
        key: "calendar_view",
        label: "View Employee Monthly Calendars",
        description: "Inspect day-by-day attendance calendars, check-in/out timings, and work logs.",
      },
      {
        key: "attendance_export",
        label: "Export Monthly Attendance CSV",
        description: "Download consolidated monthly biometric & leave CSV reports for employees.",
      },
    ],
  },
  {
    id: "leaves",
    label: "Leave & Comp-Off Management",
    description: "Control access to leave histories, approval actions, and leave policies.",
    permissions: [
      {
        key: "leaves_view",
        label: "View Leave & Comp-Off Requests",
        description: "View employee leave applications, comp-off claims, and leave balances.",
      },
      {
        key: "leaves_approve",
        label: "Approve / Reject Leaves & Comp-Offs",
        description: "Sanction pending leave applications and approve or reject comp-off claims.",
      },
      {
        key: "policies_manage",
        label: "Manage Leave Policies & Holidays",
        description: "Add/edit annual leave policies, holiday calendar, and weekend/working day rules.",
      },
    ],
  },
  {
    id: "organization",
    label: "Organization & Departments",
    description: "Control access to department structure and delegated permission settings.",
    permissions: [
      {
        key: "org_view",
        label: "View Departments & Staff",
        description: "Browse organization structure, department heads, and team rosters.",
      },
      {
        key: "org_manage",
        label: "Manage Departments & Locations",
        description: "Create, edit, or remove departments and office locations.",
      },
    ],
  },
];

export const ALL_PERMISSION_KEYS = PERMISSION_GROUPS.flatMap((g) =>
  g.permissions.map((p) => p.key)
);

function buildNormalizedTasks(rawTasks) {
  const tasks = {};
  for (const key of ALL_PERMISSION_KEYS) {
    tasks[key] = Boolean(rawTasks && rawTasks[key]);
  }
  return tasks;
}

export function createDefaultDeptPermissions() {
  return {
    enabled: false,
    applyTo: "MANAGERS_ONLY", // "MANAGERS_ONLY" | "HEAD_AND_MANAGERS" | "ALL_MEMBERS"
    scope: "OWN_DEPARTMENT", // "OWN_DEPARTMENT" | "ALL_DEPARTMENTS"
    locationScope: "OWN_LOCATION", // "OWN_LOCATION" | "SPECIFIC_LOCATIONS" | "ALL_LOCATIONS"
    allowedLocations: [],
    managerUserIds: [],
    tasks: buildNormalizedTasks(null),
  };
}

export function normalizeDeptPermissions(raw) {
  const base = createDefaultDeptPermissions();
  if (!raw) return base;

  let parsed = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return base;
    }
  }
  if (typeof parsed !== "object" || parsed === null) return base;

  return {
    enabled: Boolean(parsed.enabled),
    applyTo: ["MANAGERS_ONLY", "HEAD_AND_MANAGERS", "ALL_MEMBERS"].includes(parsed.applyTo)
      ? parsed.applyTo
      : base.applyTo,
    scope: ["OWN_DEPARTMENT", "ALL_DEPARTMENTS"].includes(parsed.scope)
      ? parsed.scope
      : base.scope,
    locationScope: ["OWN_LOCATION", "SPECIFIC_LOCATIONS", "ALL_LOCATIONS"].includes(
      parsed.locationScope
    )
      ? parsed.locationScope
      : base.locationScope,
    allowedLocations: Array.isArray(parsed.allowedLocations)
      ? parsed.allowedLocations.filter((l) => typeof l === "string" && l.trim().length > 0)
      : [],
    managerUserIds: Array.isArray(parsed.managerUserIds)
      ? parsed.managerUserIds.filter((id) => typeof id === "string" && id.trim().length > 0)
      : [],
    tasks: buildNormalizedTasks(parsed.tasks),
  };
}

export function createDefaultUserPermissions() {
  return {
    enabled: false,
    deptScope: "OWN_DEPARTMENT", // "OWN_DEPARTMENT" | "SPECIFIC_DEPARTMENTS" | "ALL_DEPARTMENTS"
    locScope: "OWN_LOCATION", // "OWN_LOCATION" | "SPECIFIC_LOCATIONS" | "ALL_LOCATIONS"
    allowedDepartments: [],
    allowedLocations: [],
    tasks: buildNormalizedTasks(null),
  };
}

export function normalizeUserPermissions(raw) {
  const base = createDefaultUserPermissions();
  if (!raw) return base;

  let parsed = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return base;
    }
  }
  if (typeof parsed !== "object" || parsed === null) return base;

  return {
    enabled: Boolean(parsed.enabled),
    deptScope: ["OWN_DEPARTMENT", "SPECIFIC_DEPARTMENTS", "ALL_DEPARTMENTS"].includes(
      parsed.deptScope
    )
      ? parsed.deptScope
      : base.deptScope,
    locScope: ["OWN_LOCATION", "SPECIFIC_LOCATIONS", "ALL_LOCATIONS"].includes(parsed.locScope)
      ? parsed.locScope
      : base.locScope,
    allowedDepartments: Array.isArray(parsed.allowedDepartments)
      ? parsed.allowedDepartments.filter((d) => typeof d === "string" && d.trim().length > 0)
      : [],
    allowedLocations: Array.isArray(parsed.allowedLocations)
      ? parsed.allowedLocations.filter((l) => typeof l === "string" && l.trim().length > 0)
      : [],
    tasks: buildNormalizedTasks(parsed.tasks),
  };
}

export function countEnabledPermissions(raw) {
  const perms = normalizeDeptPermissions(raw);
  if (!perms.enabled) return 0;
  return ALL_PERMISSION_KEYS.filter((k) => perms.tasks[k]).length;
}

export function countEnabledUserPermissions(raw) {
  const perms = normalizeUserPermissions(raw);
  if (!perms.enabled) return 0;
  return ALL_PERMISSION_KEYS.filter((k) => perms.tasks[k]).length;
}

/**
 * Resolves effective RBAC permissions solely from database Role & granted permissions:
 * - role === "SUPER_ADMIN": Full unrestricted Super Admin access across everything.
 * - role === "ADMIN": Full operational Admin Console access automatically at login
 *   (or scoped if Super Admin explicitly enabled customPermissions for that Admin).
 * - role === "EMPLOYEE": Standard Employee Portal; gets Manager View only if granted
 *   per-user customPermissions or department permissions.
 */
export function computeUserPermissions(user, departments = []) {
  const isSuperAdmin = isSuperAdminRole(user?.role);
  const isDbAdmin = isAdminRole(user?.role);

  if (isSuperAdmin) {
    const allTasks = {};
    for (const key of ALL_PERMISSION_KEYS) allTasks[key] = true;
    return {
      isSuperAdmin: true,
      isFullAdmin: true,
      isAdminAccessRole: true,
      hasAnyDelegatedAccess: true,
      allowedDepartments: [],
      allowedLocations: [],
      allDepartmentsAccess: true,
      allLocationsAccess: true,
      scope: "ALL_DEPARTMENTS",
      locationScope: "ALL_LOCATIONS",
      tasks: allTasks,
      can: () => true,
      canAccessRoute: () => true,
      canAccessEmployee: () => true,
    };
  }

  const effectiveTasks = {};
  for (const key of ALL_PERMISSION_KEYS) effectiveTasks[key] = false;
  const allowedDeptSet = new Set();
  const allowedLocSet = new Set();
  const accessRules = [];
  let allDepartmentsAccess = false;
  let allLocationsAccess = false;
  let hasExplicitCustomRestriction = false;

  if (user) {
    const userDeptLower = (user.department || "").trim().toLowerCase();
    const userLoc = normalizeLocationName(user.location);
    const userLocLower = userLoc.toLowerCase();
    const userNameLower = (user.name || "").trim().toLowerCase();

    // 1. Apply individual custom permissions assigned by Super Admin to this specific Admin/Manager
    const customCfg = normalizeUserPermissions(user.customPermissions);
    if (customCfg.enabled) {
      hasExplicitCustomRestriction = true;
      const enabledKeys = ALL_PERMISSION_KEYS.filter((k) => customCfg.tasks[k]);
      if (enabledKeys.length > 0) {
        for (const k of enabledKeys) effectiveTasks[k] = true;

        const deptNames =
          customCfg.deptScope === "SPECIFIC_DEPARTMENTS"
            ? customCfg.allowedDepartments.map((d) => d.trim().toLowerCase())
            : customCfg.deptScope === "OWN_DEPARTMENT" && userDeptLower
            ? [userDeptLower]
            : [];
        if (customCfg.deptScope === "ALL_DEPARTMENTS") allDepartmentsAccess = true;
        else deptNames.forEach((d) => allowedDeptSet.add(d));

        const locNames =
          customCfg.locScope === "SPECIFIC_LOCATIONS"
            ? customCfg.allowedLocations.map((l) => normalizeLocationName(l).toLowerCase())
            : customCfg.locScope === "OWN_LOCATION"
            ? [userLocLower]
            : [];
        if (customCfg.locScope === "ALL_LOCATIONS") allLocationsAccess = true;
        else locNames.forEach((l) => allowedLocSet.add(l));

        accessRules.push({
          deptScope: customCfg.deptScope,
          deptNames,
          locScope: customCfg.locScope,
          locNames,
        });
      }
    }

    // 2. Apply department-level delegated permissions
    if (Array.isArray(departments)) {
      for (const dept of departments) {
        const cfg = normalizeDeptPermissions(dept.permissions);
        if (!cfg.enabled) continue;

        const enabledKeys = ALL_PERMISSION_KEYS.filter((k) => cfg.tasks[k]);
        if (enabledKeys.length === 0) continue;

        const deptNameLower = (dept.name || "").trim().toLowerCase();
        const deptIsCommon = isAllLocationsValue(dept.location);
        const deptLoc = normalizeLocationName(dept.location);
        const deptLocLower = deptLoc.toLowerCase();
        const headNameLower = (dept.headName || "").trim().toLowerCase();

        const isListedManager = cfg.managerUserIds.includes(user.id);
        const isInLoc = deptIsCommon || deptLocLower === userLocLower;
        const isDeptHead = Boolean(
          headNameLower && userNameLower && headNameLower === userNameLower && isInLoc
        );
        const isInDept = Boolean(
          deptNameLower && userDeptLower && deptNameLower === userDeptLower && isInLoc
        );

        let matchesUser = false;
        if (cfg.applyTo === "ALL_MEMBERS") {
          matchesUser = isInDept || isListedManager || isDeptHead;
        } else if (cfg.applyTo === "HEAD_AND_MANAGERS") {
          matchesUser = isListedManager || isDeptHead;
        } else {
          // MANAGERS_ONLY
          matchesUser = isListedManager;
        }

        if (!matchesUser) continue;

        for (const k of enabledKeys) {
          effectiveTasks[k] = true;
        }

        const deptNames = deptNameLower ? [deptNameLower] : [];
        if (cfg.scope === "ALL_DEPARTMENTS") {
          allDepartmentsAccess = true;
        } else if (dept.name) {
          allowedDeptSet.add(dept.name);
        }

        // For common ("All Locations") departments, OWN_LOCATION resolves to the manager's own location
        const effectiveOwnLocLower = deptIsCommon ? userLocLower : deptLocLower;
        const locNames =
          cfg.locationScope === "SPECIFIC_LOCATIONS"
            ? cfg.allowedLocations.map((l) => normalizeLocationName(l).toLowerCase())
            : cfg.locationScope === "OWN_LOCATION"
            ? [effectiveOwnLocLower]
            : [];

        if (cfg.locationScope === "ALL_LOCATIONS") {
          allLocationsAccess = true;
        } else {
          locNames.forEach((l) => allowedLocSet.add(l));
        }

        accessRules.push({
          deptScope: cfg.scope,
          deptNames,
          locScope: cfg.locationScope,
          locNames,
        });
      }
    }
  }

  // If user has role === "ADMIN" without explicit Super-Admin custom restrictions, grant full operational Admin access
  if (user?.role === "ADMIN" && !hasExplicitCustomRestriction && accessRules.length === 0) {
    const allTasks = {};
    for (const key of ALL_PERMISSION_KEYS) allTasks[key] = true;
    return {
      isSuperAdmin: false,
      isFullAdmin: true,
      isAdminAccessRole: true,
      hasAnyDelegatedAccess: true,
      allowedDepartments: [],
      allowedLocations: [],
      allDepartmentsAccess: true,
      allLocationsAccess: true,
      scope: "ALL_DEPARTMENTS",
      locationScope: "ALL_LOCATIONS",
      tasks: allTasks,
      can: () => true,
      canAccessRoute: () => true,
      canAccessEmployee: () => true,
    };
  }

  const hasAnyDelegatedAccess = ALL_PERMISSION_KEYS.some((k) => effectiveTasks[k]) || isDbAdmin;
  const allowedDepartments = Array.from(allowedDeptSet);
  const allowedLocations = Array.from(allowedLocSet);

  const can = (permKey) => Boolean(effectiveTasks[permKey]);

  const canAccessRoute = (pathname) => {
    if (!pathname || !pathname.startsWith("/admin")) return true;
    if (!hasAnyDelegatedAccess) return false;
    if (pathname === "/admin" || pathname === "/admin/") return true;
    if (pathname.startsWith("/admin/employees")) {
      return (
        can("employees_view") ||
        can("employees_view_bank") ||
        can("employees_view_salary") ||
        can("employees_view_kyc") ||
        can("employees_create") ||
        can("employees_edit") ||
        can("employees_delete") ||
        can("calendar_view") ||
        can("attendance_export")
      );
    }
    if (pathname.startsWith("/admin/leaves")) {
      return can("leaves_view") || can("leaves_approve") || can("policies_manage");
    }
    if (pathname.startsWith("/admin/organization")) {
      return can("org_view") || can("org_manage");
    }
    return false;
  };

  const canAccessEmployee = (emp) => {
    if (!emp || accessRules.length === 0) return false;
    const empDept = (emp.department || "").trim().toLowerCase();
    const empLoc = normalizeLocationName(emp.location).toLowerCase();

    return accessRules.some((rule) => {
      const deptMatch =
        rule.deptScope === "ALL_DEPARTMENTS" || rule.deptNames.includes(empDept);
      const locMatch =
        rule.locScope === "ALL_LOCATIONS" || rule.locNames.includes(empLoc);
      return deptMatch && locMatch;
    });
  };

  return {
    isSuperAdmin: false,
    isFullAdmin: false,
    isAdminAccessRole: isDbAdmin,
    hasAnyDelegatedAccess,
    allowedDepartments,
    allowedLocations,
    allDepartmentsAccess,
    allLocationsAccess,
    scope: allDepartmentsAccess ? "ALL_DEPARTMENTS" : "OWN_DEPARTMENT",
    locationScope: allLocationsAccess ? "ALL_LOCATIONS" : "OWN_LOCATION",
    tasks: effectiveTasks,
    can,
    canAccessRoute,
    canAccessEmployee,
  };
}
