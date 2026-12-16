"use client";

import React, { useState, useMemo } from "react";
import {
  ShieldCheck,
  X,
  Check,
  Users,
  Lock,
  Search,
  CheckSquare,
  Square,
  Building2,
  Globe,
} from "lucide-react";
import {
  ADMIN_EMAIL,
  ALL_LOCATIONS_VALUE,
  DEFAULT_LOCATION_NAME,
  PERMISSION_GROUPS,
  ALL_PERMISSION_KEYS,
  normalizeDeptPermissions,
  normalizeLocationName,
  isAllLocationsValue,
} from "@/lib/permissions";

export default function DepartmentPermissionsModal({
  department,
  employees = [],
  locations = [],
  onClose,
  onSaved,
}) {
  const [config, setConfig] = useState(() =>
    normalizeDeptPermissions(department?.permissions)
  );
  const [empSearch, setEmpSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const enabledCount = useMemo(
    () => ALL_PERMISSION_KEYS.filter((k) => config.tasks[k]).length,
    [config.tasks]
  );

  // Include all employees except the Main Super Admin (including Sub-Admins & Managers)
  const sortedEmployees = useMemo(() => {
    const deptLower = (department?.name || "").trim().toLowerCase();
    const deptIsCommon = isAllLocationsValue(department?.location);
    const deptLocLower = normalizeLocationName(department?.location).toLowerCase();
    const list = employees.filter(
      (e) => e.email?.toLowerCase() !== ADMIN_EMAIL.toLowerCase()
    );
    const matchesSearch = (e) => {
      if (!empSearch.trim()) return true;
      const q = empSearch.toLowerCase();
      return (
        e.name?.toLowerCase().includes(q) ||
        e.employeeId?.toLowerCase().includes(q) ||
        e.designation?.toLowerCase().includes(q) ||
        e.department?.toLowerCase().includes(q) ||
        normalizeLocationName(e.location).toLowerCase().includes(q)
      );
    };

    return list
      .filter(matchesSearch)
      .sort((a, b) => {
        const aInDept =
          (a.department || "").trim().toLowerCase() === deptLower &&
          (deptIsCommon || normalizeLocationName(a.location).toLowerCase() === deptLocLower)
            ? 0
            : 1;
        const bInDept =
          (b.department || "").trim().toLowerCase() === deptLower &&
          (deptIsCommon || normalizeLocationName(b.location).toLowerCase() === deptLocLower)
            ? 0
            : 1;
        if (aInDept !== bInDept) return aInDept - bInDept;
        return (a.name || "").localeCompare(b.name || "");
      });
  }, [employees, department?.name, department?.location, empSearch]);

  const specificLocationOptions = useMemo(() => {
    const set = new Set([DEFAULT_LOCATION_NAME]);
    locations.forEach((l) => {
      if (l?.name && !isAllLocationsValue(l.name)) set.add(normalizeLocationName(l.name));
    });
    employees.forEach((e) => {
      if (e?.location && !isAllLocationsValue(e.location)) {
        set.add(normalizeLocationName(e.location));
      }
    });
    return Array.from(set).sort();
  }, [locations, employees]);

  const toggleAllowedLocation = (loc) => {
    setConfig((prev) => {
      const list = prev.allowedLocations || [];
      const exists = list.some((x) => x.toLowerCase() === loc.toLowerCase());
      return {
        ...prev,
        allowedLocations: exists
          ? list.filter((x) => x.toLowerCase() !== loc.toLowerCase())
          : [...list, loc],
      };
    });
  };

  const toggleTask = (key) => {
    setConfig((prev) => ({
      ...prev,
      tasks: {
        ...prev.tasks,
        [key]: !prev.tasks[key],
      },
    }));
  };

  const setGroupTasks = (group, value) => {
    setConfig((prev) => {
      const nextTasks = { ...prev.tasks };
      for (const perm of group.permissions) {
        nextTasks[perm.key] = value;
      }
      return { ...prev, tasks: nextTasks };
    });
  };

  const setAllTasks = (value) => {
    const nextTasks = {};
    for (const key of ALL_PERMISSION_KEYS) {
      nextTasks[key] = value;
    }
    setConfig((prev) => ({
      ...prev,
      enabled: value ? true : prev.enabled,
      tasks: nextTasks,
    }));
  };

  const toggleManagerUser = (userId) => {
    setConfig((prev) => {
      const exists = prev.managerUserIds.includes(userId);
      return {
        ...prev,
        managerUserIds: exists
          ? prev.managerUserIds.filter((id) => id !== userId)
          : [...prev.managerUserIds, userId],
      };
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/departments/${department.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          permissions: config,
        }),
      });
      const result = await res.json();
      if (result.success) {
        onSaved(result.data);
      } else {
        setError(result.error || "Failed to save department permissions.");
      }
    } catch (err) {
      setError(err.message || "Unexpected error while saving permissions.");
    } finally {
      setSaving(false);
    }
  };

  if (!department) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-3xl w-full shadow-2xl border border-slate-200 overflow-hidden my-4 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-5 sm:p-6 bg-linear-to-r from-slate-900 via-slate-800 to-rose-950 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-rose-300" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-rose-300">
                Department Access Control
              </div>
              <h2 className="text-base sm:text-lg font-extrabold truncate">
                {department.name} ({department.code}) — {normalizeLocationName(department.location)}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white/80 hover:text-white transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          {/* Enable Toggle Card */}
          <div
            className={`p-4 rounded-2xl border transition flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
              config.enabled
                ? "bg-emerald-50/60 border-emerald-200"
                : "bg-slate-50 border-slate-200"
            }`}
          >
            <div className="flex items-start gap-3">
              <div
                className={`p-2.5 rounded-xl shrink-0 ${
                  config.enabled ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-600"
                }`}
              >
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <div className="font-bold text-sm text-slate-900">
                  Enable Delegated Department Permissions
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Allow selected managers or members of <strong>{department.name}</strong> to access chosen administrative features.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setConfig((prev) => ({ ...prev, enabled: !prev.enabled }))}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 ${
                config.enabled
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
                  : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-100"
              }`}
            >
              {config.enabled ? "Access Enabled" : "Enable Access"}
            </button>
          </div>

          {/* Scope & Recipient Settings */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Who Receives Access */}
            <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-2.5">
              <div className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-rose-700" />
                Who Gets Access
              </div>
              {[
                {
                  id: "MANAGERS_ONLY",
                  label: "Selected Managers / Staff Only",
                  desc: "Only employees checked in the list below.",
                },
                {
                  id: "HEAD_AND_MANAGERS",
                  label: "Department Lead + Selected Managers",
                  desc: `Includes HoD (${department.headName || "Not set"}) and selected users.`,
                },
                {
                  id: "ALL_MEMBERS",
                  label: "All Department Members",
                  desc: `Every staff member in ${department.name}.`,
                },
              ].map((opt) => (
                <label
                  key={opt.id}
                  className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                    config.applyTo === opt.id
                      ? "bg-rose-50/60 border-rose-300"
                      : "bg-slate-50/50 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="radio"
                    name="applyTo"
                    checked={config.applyTo === opt.id}
                    onChange={() => setConfig((prev) => ({ ...prev, applyTo: opt.id }))}
                    className="mt-0.5 accent-rose-700"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900">{opt.label}</div>
                    <div className="text-[11px] text-slate-500">{opt.desc}</div>
                  </div>
                </label>
              ))}
            </div>

            {/* Visibility Scope: Department & Office Location */}
            <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3">
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-rose-700" />
                  Department Scope
                </div>
                <label
                  className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                    config.scope === "OWN_DEPARTMENT"
                      ? "bg-indigo-50/60 border-indigo-300"
                      : "bg-slate-50/50 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="radio"
                    name="scope"
                    checked={config.scope === "OWN_DEPARTMENT"}
                    onChange={() => setConfig((prev) => ({ ...prev, scope: "OWN_DEPARTMENT" }))}
                    className="mt-0.5 accent-indigo-700"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Only {department.name}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Restricted to employees in this department.
                    </div>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                    config.scope === "ALL_DEPARTMENTS"
                      ? "bg-indigo-50/60 border-indigo-300"
                      : "bg-slate-50/50 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="radio"
                    name="scope"
                    checked={config.scope === "ALL_DEPARTMENTS"}
                    onChange={() => setConfig((prev) => ({ ...prev, scope: "ALL_DEPARTMENTS" }))}
                    className="mt-0.5 accent-indigo-700"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-indigo-600" />
                      All Organization Departments
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Covers staff across every department.
                    </div>
                  </div>
                </label>
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-2">
                <div className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-emerald-700" />
                  Office Location / Branch Scope
                </div>
                <label
                  className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                    config.locationScope === "OWN_LOCATION"
                      ? "bg-emerald-50/60 border-emerald-300"
                      : "bg-slate-50/50 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="radio"
                    name="locationScope"
                    checked={config.locationScope === "OWN_LOCATION"}
                    onChange={() => setConfig((prev) => ({ ...prev, locationScope: "OWN_LOCATION" }))}
                    className="mt-0.5 accent-emerald-700"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      {isAllLocationsValue(department.location)
                        ? "Manager's Assigned Office Only"
                        : `Only ${normalizeLocationName(department.location)}`}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Manage staff only at the {isAllLocationsValue(department.location) ? "manager's" : "this"} office location.
                    </div>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                    config.locationScope === "SPECIFIC_LOCATIONS"
                      ? "bg-emerald-50/60 border-emerald-300"
                      : "bg-slate-50/50 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="radio"
                    name="locationScope"
                    checked={config.locationScope === "SPECIFIC_LOCATIONS"}
                    onChange={() => setConfig((prev) => ({ ...prev, locationScope: "SPECIFIC_LOCATIONS" }))}
                    className="mt-0.5 accent-emerald-700"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Specific Selected Locations
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Pick exact branch offices allowed below.
                    </div>
                  </div>
                </label>

                {config.locationScope === "SPECIFIC_LOCATIONS" && (
                  <div className="pl-3 space-y-1.5 max-h-32 overflow-y-auto">
                    {specificLocationOptions.map((loc) => {
                      const checked = (config.allowedLocations || []).some(
                        (x) => x.toLowerCase() === loc.toLowerCase()
                      );
                      return (
                        <label
                          key={loc}
                          className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-emerald-50/60 border border-slate-200 cursor-pointer text-xs font-semibold text-slate-800"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAllowedLocation(loc)}
                            className="accent-emerald-700"
                          />
                          <span>{loc}</span>
                        </label>
                      );
                    })}
                  </div>
                )}

                <label
                  className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                    config.locationScope === "ALL_LOCATIONS"
                      ? "bg-emerald-50/60 border-emerald-300"
                      : "bg-slate-50/50 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="radio"
                    name="locationScope"
                    checked={config.locationScope === "ALL_LOCATIONS"}
                    onChange={() => setConfig((prev) => ({ ...prev, locationScope: "ALL_LOCATIONS" }))}
                    className="mt-0.5 accent-emerald-700"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      All Office Locations / Branches
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Same manager / lead can manage across all office branches.
                    </div>
                  </div>
                </label>
              </div>
            </div>
          </div>

          {/* Assigned Managers Selector (when not ALL_MEMBERS, or always available to designate managers) */}
          {config.applyTo !== "ALL_MEMBERS" && (
            <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    Assign Department Managers ({config.managerUserIds.length} selected)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Check employees who should receive the task permissions configured below.
                  </p>
                </div>
                <div className="relative w-full sm:w-56">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Filter staff..."
                    value={empSearch}
                    onChange={(e) => setEmpSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-rose-500"
                  />
                </div>
              </div>

              <div className="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 pr-1">
                {sortedEmployees.length === 0 ? (
                  <div className="col-span-full py-4 text-center text-xs text-slate-400">
                    No matching employees found.
                  </div>
                ) : (
                  sortedEmployees.map((emp) => {
                    const checked = config.managerUserIds.includes(emp.id);
                    const isSameDept =
                      (emp.department || "").trim().toLowerCase() ===
                        (department.name || "").trim().toLowerCase() &&
                      normalizeLocationName(emp.location).toLowerCase() ===
                        normalizeLocationName(department.location).toLowerCase();
                    return (
                      <label
                        key={emp.id}
                        className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer transition text-left ${
                          checked
                            ? "bg-white border-rose-400 shadow-2xs ring-1 ring-rose-500/20"
                            : "bg-white/80 border-slate-200 hover:bg-white"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleManagerUser(emp.id)}
                          className="accent-rose-700 rounded"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-slate-900 truncate">
                              {emp.name}
                            </span>
                            {isSameDept && (
                              <span className="px-1.5 py-0.5 text-[9px] font-bold rounded-full bg-rose-50 text-rose-700 border border-rose-200 shrink-0">
                                Member
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {emp.employeeId} • {emp.designation || emp.department} • {normalizeLocationName(emp.location)}
                          </div>
                        </div>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* Granular Task Permissions Checkboxes */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Task &amp; Action Permissions ({enabledCount}/{ALL_PERMISSION_KEYS.length} selected)
                </h3>
                <p className="text-xs text-slate-500">
                  Check each action this department is allowed to view, edit, delete, or approve.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAllTasks(true)}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-[11px] flex items-center gap-1 transition cursor-pointer"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => setAllTasks(false)}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 font-semibold text-[11px] flex items-center gap-1 transition cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" />
                  Clear All
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {PERMISSION_GROUPS.map((group) => {
                const groupAllChecked = group.permissions.every(
                  (p) => config.tasks[p.key]
                );
                return (
                  <div
                    key={group.id}
                    className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
                      <div>
                        <h4 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
                          {group.label}
                        </h4>
                        <p className="text-[11px] text-slate-500 mt-0.5">{group.description}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setGroupTasks(group, !groupAllChecked)}
                        className="text-[10px] font-bold text-rose-700 hover:text-rose-800 shrink-0 cursor-pointer"
                      >
                        {groupAllChecked ? "Uncheck All" : "Check All"}
                      </button>
                    </div>

                    <div className="space-y-2">
                      {group.permissions.map((perm) => {
                        const checked = Boolean(config.tasks[perm.key]);
                        return (
                          <label
                            key={perm.key}
                            className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                              checked
                                ? "bg-emerald-50/60 border-emerald-200"
                                : "bg-slate-50/50 border-slate-100 hover:bg-slate-50"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleTask(perm.key)}
                              className="mt-0.5 accent-emerald-600 rounded"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-slate-900">
                                {perm.label}
                              </div>
                              <div className="text-[11px] text-slate-500 leading-snug">
                                {perm.description}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Sticky Footer */}
          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 rounded-xl transition cursor-pointer disabled:opacity-50 shadow-md shadow-rose-950/20"
            >
              <Check className="w-4 h-4" />
              {saving ? "Saving Permissions..." : "Save Department Access"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
