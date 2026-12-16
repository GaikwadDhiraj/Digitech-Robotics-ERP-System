"use client";

import React, { useState, useMemo } from "react";
import {
  ShieldCheck,
  X,
  Check,
  Lock,
  CheckSquare,
  Square,
  Building2,
  Globe,
  MapPin,
} from "lucide-react";
import {
  PERMISSION_GROUPS,
  ALL_PERMISSION_KEYS,
  DEFAULT_LOCATION_NAME,
  normalizeLocationName,
  normalizeUserPermissions,
  isAllLocationsValue,
} from "@/lib/permissions";

export default function UserPermissionsModal({
  employee,
  departments = [],
  locations = [],
  onClose,
  onSaved,
}) {
  const [config, setConfig] = useState(() =>
    normalizeUserPermissions(employee?.customPermissions)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const enabledCount = useMemo(
    () => ALL_PERMISSION_KEYS.filter((k) => config.tasks[k]).length,
    [config.tasks]
  );

  const locationOptions = useMemo(() => {
    const set = new Set([DEFAULT_LOCATION_NAME]);
    locations.forEach((l) => {
      if (l?.name && !isAllLocationsValue(l.name)) set.add(normalizeLocationName(l.name));
    });
    departments.forEach((d) => {
      if (d?.location && !isAllLocationsValue(d.location)) {
        set.add(normalizeLocationName(d.location));
      }
    });
    if (employee?.location && !isAllLocationsValue(employee.location)) {
      set.add(normalizeLocationName(employee.location));
    }
    return Array.from(set).sort();
  }, [locations, departments, employee?.location]);

  const deptOptions = useMemo(() => {
    const set = new Set();
    departments.forEach((d) => d?.name && set.add(d.name));
    if (employee?.department) set.add(employee.department);
    return Array.from(set).sort();
  }, [departments, employee?.department]);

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

  const toggleAllowedItem = (field, value) => {
    setConfig((prev) => {
      const list = prev[field] || [];
      const exists = list.some((x) => x.toLowerCase() === value.toLowerCase());
      return {
        ...prev,
        [field]: exists
          ? list.filter((x) => x.toLowerCase() !== value.toLowerCase())
          : [...list, value],
      };
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/employees/${employee.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customPermissions: config,
        }),
      });
      const result = await res.json();
      if (result.success) {
        onSaved(result.data);
      } else {
        setError(result.error || "Failed to update user access permissions.");
      }
    } catch (err) {
      setError(err.message || "Unexpected error while saving access.");
    } finally {
      setSaving(false);
    }
  };

  if (!employee) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-3xl w-full shadow-2xl border border-slate-200 overflow-hidden my-4 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-5 sm:p-6 bg-linear-to-r from-slate-900 via-indigo-950 to-rose-950 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-rose-300">
                Individual Admin / Manager Access Control
              </div>
              <h2 className="text-base sm:text-lg font-extrabold truncate">
                {employee.name} ({employee.employeeId})
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                {employee.designation || employee.role} • {employee.department} •{" "}
                {normalizeLocationName(employee.location)}
              </p>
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

          {/* Enable Toggle */}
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
                  Enable Custom Access for {employee.name}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Assign specific location(s), department(s), and checkboxes controlled by the Main Super Admin.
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
              {config.enabled ? "Custom Access Enabled" : "Enable Access"}
            </button>
          </div>

          {/* Scope Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Office Location Scope */}
            <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-2.5">
              <div className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-rose-700" />
                Location / Branch Access
              </div>
              {[
                {
                  id: "OWN_LOCATION",
                  label: `Assigned Location Only (${normalizeLocationName(employee.location)})`,
                  desc: "Restricted to this user's own branch.",
                },
                {
                  id: "SPECIFIC_LOCATIONS",
                  label: "Selected Specific Locations",
                  desc: "Pick exact office locations below.",
                },
                {
                  id: "ALL_LOCATIONS",
                  label: "All Office Locations (Every Branch)",
                  desc: "Access data across all current & future branches.",
                },
              ].map((opt) => (
                <label
                  key={opt.id}
                  className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                    config.locScope === opt.id
                      ? "bg-emerald-50/60 border-emerald-300"
                      : "bg-slate-50/50 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="radio"
                    name="locScope"
                    checked={config.locScope === opt.id}
                    onChange={() => setConfig((prev) => ({ ...prev, locScope: opt.id }))}
                    className="mt-0.5 accent-emerald-700"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900">{opt.label}</div>
                    <div className="text-[11px] text-slate-500">{opt.desc}</div>
                  </div>
                </label>
              ))}

              {config.locScope === "SPECIFIC_LOCATIONS" && (
                <div className="pt-2 border-t border-slate-100 space-y-1.5 max-h-36 overflow-y-auto">
                  {locationOptions.map((loc) => {
                    const checked = config.allowedLocations.some(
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
                          onChange={() => toggleAllowedItem("allowedLocations", loc)}
                          className="accent-emerald-700"
                        />
                        <span>{loc}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Department Scope */}
            <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-2.5">
              <div className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-indigo-700" />
                Department Access
              </div>
              {[
                {
                  id: "OWN_DEPARTMENT",
                  label: `Own Department (${employee.department})`,
                  desc: "Can manage staff belonging to this department.",
                },
                {
                  id: "SPECIFIC_DEPARTMENTS",
                  label: "Selected Specific Departments",
                  desc: "Pick one or more departments below.",
                },
                {
                  id: "ALL_DEPARTMENTS",
                  label: "All Organization Departments",
                  desc: "Full cross-department visibility within allowed locations.",
                },
              ].map((opt) => (
                <label
                  key={opt.id}
                  className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                    config.deptScope === opt.id
                      ? "bg-indigo-50/60 border-indigo-300"
                      : "bg-slate-50/50 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="radio"
                    name="deptScope"
                    checked={config.deptScope === opt.id}
                    onChange={() => setConfig((prev) => ({ ...prev, deptScope: opt.id }))}
                    className="mt-0.5 accent-indigo-700"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900 flex items-center gap-1">
                      {opt.id === "ALL_DEPARTMENTS" && <Globe className="w-3 h-3 text-indigo-600" />}
                      <span>{opt.label}</span>
                    </div>
                    <div className="text-[11px] text-slate-500">{opt.desc}</div>
                  </div>
                </label>
              ))}

              {config.deptScope === "SPECIFIC_DEPARTMENTS" && (
                <div className="pt-2 border-t border-slate-100 space-y-1.5 max-h-36 overflow-y-auto">
                  {deptOptions.map((dName) => {
                    const checked = config.allowedDepartments.some(
                      (x) => x.toLowerCase() === dName.toLowerCase()
                    );
                    return (
                      <label
                        key={dName}
                        className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-indigo-50/60 border border-slate-200 cursor-pointer text-xs font-semibold text-slate-800"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAllowedItem("allowedDepartments", dName)}
                          className="accent-indigo-700"
                        />
                        <span>{dName}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Granular Task Permissions Checkboxes */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Permitted Actions ({enabledCount}/{ALL_PERMISSION_KEYS.length} selected)
                </h3>
                <p className="text-xs text-slate-500">
                  Select exactly what {employee.name} can view, create, edit, delete, or approve.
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
                const groupAllChecked = group.permissions.every((p) => config.tasks[p.key]);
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
              {saving ? "Saving Access..." : "Save User Access"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
