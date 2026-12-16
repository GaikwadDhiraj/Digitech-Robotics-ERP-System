export const ADMIN_EMAIL = "dvgaikwad333@gmail.com";

export const PERMISSION_GROUPS = [
  {
    id: "employees",
    label: "Employee Data & Directory",
    description: "Control access to staff profiles, directory creation, editing, and removal.",
    permissions: [
      {
        key: "employees_view",
        label: "View Employee Data",
        description: "View staff directory, full employee profiles, designations, and contact info.",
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
        label: "Manage Departments",
        description: "Create, edit, or remove departments inside Organization Management.",
      },
    ],
  },
];

export const ALL_PERMISSION_KEYS = PERMISSION_GROUPS.flatMap((g) =>
  g.permissions.map((p) => p.key)
);

export const DEFAULT_LOCATION_NAME = "SB Road Office";

export function normalizeLocationName(loc) {
  return (loc || DEFAULT_LOCATION_NAME).trim() || DEFAULT_LOCATION_NAME;
}

export function createDefaultDeptPermissions() {
  const tasks = {};
  for (const key of ALL_PERMISSION_KEYS) {
    tasks[key] = false;
  }
  return {
    enabled: false,
    applyTo: "MANAGERS_ONLY", // "MANAGERS_ONLY" | "HEAD_AND_MANAGERS" | "ALL_MEMBERS"
    scope: "OWN_DEPARTMENT", // "OWN_DEPARTMENT" | "ALL_DEPARTMENTS"
    locationScope: "OWN_LOCATION", // "OWN_LOCATION" | "ALL_LOCATIONS"
    managerUserIds: [],
    tasks,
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

  const normalizedTasks = { ...base.tasks };
  if (parsed.tasks && typeof parsed.tasks === "object") {
    for (const key of ALL_PERMISSION_KEYS) {
      normalizedTasks[key] = Boolean(parsed.tasks[key]);
    }
  }

  return {
    enabled: Boolean(parsed.enabled),
    applyTo: ["MANAGERS_ONLY", "HEAD_AND_MANAGERS", "ALL_MEMBERS"].includes(parsed.applyTo)
      ? parsed.applyTo
      : base.applyTo,
    scope: ["OWN_DEPARTMENT", "ALL_DEPARTMENTS"].includes(parsed.scope)
      ? parsed.scope
      : base.scope,
    locationScope: ["OWN_LOCATION", "ALL_LOCATIONS"].includes(parsed.locationScope)
      ? parsed.locationScope
      : base.locationScope,
    managerUserIds: Array.isArray(parsed.managerUserIds)
      ? parsed.managerUserIds.filter((id) => typeof id === "string" && id.trim().length > 0)
      : [],
    tasks: normalizedTasks,
  };
}

export function countEnabledPermissions(raw) {
  const perms = normalizeDeptPermissions(raw);
  if (!perms.enabled) return 0;
  return ALL_PERMISSION_KEYS.filter((k) => perms.tasks[k]).length;
}

/**
 * Resolves effective RBAC permissions for a user across all departments.
 * Super Admins receive full wildcard access across all departments.
 */
export function computeUserPermissions(user, departments = []) {
  const isFullAdmin =
    Boolean(user) &&
    (user.role === "ADMIN" ||
      user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase());

  if (isFullAdmin) {
    const allTasks = {};
    for (const key of ALL_PERMISSION_KEYS) allTasks[key] = true;
    return {
      isFullAdmin: true,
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

  if (user && Array.isArray(departments)) {
    const userDeptLower = (user.department || "").trim().toLowerCase();
    const userLocLower = normalizeLocationName(user.location).toLowerCase();
    const userNameLower = (user.name || "").trim().toLowerCase();

    for (const dept of departments) {
      const cfg = normalizeDeptPermissions(dept.permissions);
      if (!cfg.enabled) continue;

      const enabledKeys = ALL_PERMISSION_KEYS.filter((k) => cfg.tasks[k]);
      if (enabledKeys.length === 0) continue;

      const deptNameLower = (dept.name || "").trim().toLowerCase();
      const deptLoc = normalizeLocationName(dept.location);
      const deptLocLower = deptLoc.toLowerCase();
      const headNameLower = (dept.headName || "").trim().toLowerCase();
      const isListedManager = cfg.managerUserIds.includes(user.id);
      const isInLoc = deptLocLower === userLocLower;
      const isDeptHead = Boolean(headNameLower && userNameLower && headNameLower === userNameLower && isInLoc);
      const isInDept = Boolean(deptNameLower && userDeptLower && deptNameLower === userDeptLower && isInLoc);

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
      if (cfg.scope === "ALL_DEPARTMENTS") {
        allDepartmentsAccess = true;
      } else if (dept.name) {
        allowedDeptSet.add(dept.name);
      }

      if (cfg.locationScope === "ALL_LOCATIONS") {
        allLocationsAccess = true;
      } else {
        allowedLocSet.add(deptLoc);
      }

      accessRules.push({
        deptNameLower,
        deptLocLower,
        deptScope: cfg.scope,
        locScope: cfg.locationScope,
      });
    }
  }

  const hasAnyDelegatedAccess = ALL_PERMISSION_KEYS.some((k) => effectiveTasks[k]);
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
      const deptMatch = rule.deptScope === "ALL_DEPARTMENTS" || rule.deptNameLower === empDept;
      const locMatch = rule.locScope === "ALL_LOCATIONS" || rule.deptLocLower === empLoc;
      return deptMatch && locMatch;
    });
  };

  return {
    isFullAdmin: false,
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
