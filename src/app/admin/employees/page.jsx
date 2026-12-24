"use client";

import React, { useState, useEffect } from "react";
import DashboardShell from "@/components/DashboardShell";
import Pagination from "@/components/Pagination";
import MonthlyAttendanceCalendar from "@/components/MonthlyAttendanceCalendar";
import AttendanceCsvExportModal from "@/components/AttendanceCsvExportModal";
import UserPermissionsModal from "@/components/UserPermissionsModal";
import DocumentViewerModal from "@/components/DocumentViewerModal";
import { useBackHandler } from "@/lib/mobileBackHistory";
import {
  isSuperAdminRole,
  isAdminRole,
  DEFAULT_LOCATION_NAME,
  normalizeLocationName,
  isAllLocationsValue,
  countEnabledUserPermissions,
} from "@/lib/permissions";
import { useAuth } from "@/context/AuthContext";
import {
  User,
  Users,
  UserPlus,
  Search,
  Filter,
  Briefcase,
  Mail,
  Phone,
  Building,
  CheckCircle,
  AlertCircle,
  Edit2,
  Trash2,
  X,
  Shield,
  ShieldCheck,
  IndianRupee,
  Calendar,
  Sparkles,
  ChevronRight,
  Eye,
  CalendarDays,
  FileBadge,
  MapPin,
  Landmark,
  Power,
  ToggleLeft,
  ToggleRight,
  UserCheck,
  UserX,
  Lock,
  Unlock,
  Download,
  ExternalLink,
  FileText,
  KeyRound,
} from "lucide-react";

export default function AdminEmployeesPage() {
  const { employees, refreshUsers, refreshDepartments, isSuperAdmin, isRealAdmin, can, canAccessEmployee } = useAuth();
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [permissionsUser, setPermissionsUser] = useState(null);
  const [employeeList, setEmployeeList] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedLocation, setSelectedLocation] = useState("ALL");
  const [selectedDept, setSelectedDept] = useState("ALL");
  const [selectedDesignation, setSelectedDesignation] = useState("ALL");
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 15;

  // Modals
  const [isAddEditModalOpen, setIsAddEditModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [viewingProfile, setViewingProfile] = useState(null);
  const [viewingDocument, setViewingDocument] = useState(null);
  const [viewingCalendarEmployee, setViewingCalendarEmployee] = useState(null);
  const [viewingLeaveHistory, setViewingLeaveHistory] = useState(null);
  const [leaveHistoryRecords, setLeaveHistoryRecords] = useState([]);
  const [loadingLeaves, setLoadingLeaves] = useState(false);

  useBackHandler(isAddEditModalOpen, () => setIsAddEditModalOpen(false));
  useBackHandler(Boolean(viewingProfile), () => setViewingProfile(null));
  useBackHandler(Boolean(viewingCalendarEmployee), () => setViewingCalendarEmployee(null));
  useBackHandler(Boolean(viewingLeaveHistory), () => setViewingLeaveHistory(null));
  useBackHandler(isExportModalOpen, () => setIsExportModalOpen(false));
  useBackHandler(Boolean(permissionsUser), () => setPermissionsUser(null));

  const [notification, setNotification] = useState({ type: "", message: "" });
  const [modalError, setModalError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Form State with all profile fields
  const [formData, setFormData] = useState({
    name: "",
    email: "", // Official Email
    personalEmail: "",
    phone: "",
    employeeId: "",
    biometricId: "",
    location: DEFAULT_LOCATION_NAME,
    department: "Engineering",
    designation: "",
    role: "EMPLOYEE",
    status: "ACTIVE", // Activate / Deactivate
    salary: "", // Annual CTC
    joinDate: "",
    dob: "",
    gender: "Male",
    maritalStatus: "Single",
    bloodGroup: "O+",
    aadharNumber: "",
    panNumber: "",
    residentialAddress: "",
    communicationAddress: "",
    bankAccountName: "",
    bankAccountNumber: "",
    bankIfscCode: "",
    bankName: "",
    emergencyContact: "",
    bio: "",
  });

  const [departmentsList, setDepartmentsList] = useState([]);
  const [locationsList, setLocationsList] = useState([]);

  useEffect(() => {
    setEmployeeList((employees || []).filter((e) => canAccessEmployee(e)));
  }, [employees, canAccessEmployee]);

  useEffect(() => {
    Promise.all([
      fetch("/api/departments").then((res) => res.json()),
      fetch("/api/locations").then((res) => res.json()),
    ])
      .then(([deptData, locData]) => {
        if (deptData.success && Array.isArray(deptData.data)) {
          setDepartmentsList(deptData.data);
        }
        if (locData.success && Array.isArray(locData.data)) {
          setLocationsList(locData.data);
        }
      })
      .catch((err) => console.error("Error loading departments/locations:", err));
  }, []);

  // Unique designations & locations for filter dropdowns (exclude meta "All Locations" from concrete branch list)
  const uniqueLocations = Array.from(
    new Set([
      DEFAULT_LOCATION_NAME,
      ...locationsList
        .map((l) => normalizeLocationName(l.name))
        .filter((n) => !isAllLocationsValue(n)),
      ...departmentsList
        .map((d) => normalizeLocationName(d.location))
        .filter((n) => !isAllLocationsValue(n)),
      ...employeeList
        .map((e) => normalizeLocationName(e.location))
        .filter((n) => !isAllLocationsValue(n)),
    ])
  );

  const uniqueDesignations = Array.from(
    new Set(employeeList.map((e) => e.designation).filter(Boolean))
  );

  const locationScopedDeptNames = Array.from(
    new Set(
      (selectedLocation === "ALL"
        ? departmentsList
        : departmentsList.filter(
            (d) =>
              normalizeLocationName(d.location).toLowerCase() ===
                selectedLocation.trim().toLowerCase() ||
              isAllLocationsValue(d.location)
          )
      ).map((d) => d.name)
    )
  );

  const departments = [
    "ALL",
    ...(locationScopedDeptNames.length > 0
      ? locationScopedDeptNames
      : departmentsList.length > 0
      ? Array.from(new Set(departmentsList.map((d) => d.name)))
      : ["Admin Department", "Robotics Engineering", "Industrial Automation", "Software Development", "Operations & HR", "Research & Development"]),
  ];
  if (!departments.includes("Admin Department")) {
    departments.splice(1, 0, "Admin Department");
  }

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    const nextValue =
      name === "panNumber" || name === "bankIfscCode"
        ? value.toUpperCase()
        : value;
    setFormData((prev) => ({ ...prev, [name]: nextValue }));
  };

  // Real-time Employee ID uniqueness check across entire company while typing
  const normalizedTypedEmpId = (formData.employeeId || "").trim().toLowerCase();
  const conflictingEmployee = normalizedTypedEmpId
    ? (employees || []).find(
        (e) =>
          e.id !== editingEmployee?.id &&
          (e.employeeId || "").trim().toLowerCase() === normalizedTypedEmpId
      )
    : null;

  const openViewProfile = async (emp) => {
    setViewingProfile(emp);
    try {
      const res = await fetch(`/api/employees/${emp.id}`);
      const data = await res.json();
      if (data.success && data.data) {
        setViewingProfile(data.data);
      }
    } catch {
      // Keep fallback cached emp if offline
    }
  };

  const openAddModal = () => {
    setEditingEmployee(null);
    setModalError("");
    const joinToday = new Date().toISOString().substring(0, 10);
    const yearShort = (new Date(joinToday).getFullYear() % 100).toString().padStart(2, "0");
    let maxSeq = (employees || []).length;
    for (const e of employees || []) {
      const m = (e.employeeId || "").match(/(\d+)$/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxSeq) maxSeq = n;
      }
    }
    const generatedId = `DG-${yearShort}-${String(maxSeq + 1).padStart(4, "0")}`;
    const defaultDept = departmentsList.find((d) => d.name !== "Admin Department")?.name || "Robotics Engineering";
    setFormData({
      name: "",
      email: "",
      personalEmail: "",
      phone: "",
      employeeId: generatedId,
      biometricId: "",
      location: selectedLocation !== "ALL" ? selectedLocation : DEFAULT_LOCATION_NAME,
      department: defaultDept,
      designation: "",
      role: "EMPLOYEE",
      status: "ACTIVE",
      salary: "",
      joinDate: joinToday,
      dob: "",
      gender: "Male",
      maritalStatus: "Single",
      bloodGroup: "O+",
      aadharNumber: "",
      panNumber: "",
      residentialAddress: "",
      communicationAddress: "",
      bankAccountName: "",
      bankAccountNumber: "",
      bankIfscCode: "",
      bankName: "",
      emergencyContact: "",
      bio: "",
    });
    setIsAddEditModalOpen(true);
  };

  const handleUnlockBank = async (id, name) => {
    try {
      const res = await fetch(`/api/employees/${id}/unlock-bank`, { method: "POST" });
      const data = await res.json();
      if (data.success) {
        setNotification({
          type: "success",
          message: `Bank account details successfully unlocked for ${name}! Employee can now edit details.`,
        });
        if (viewingProfile && viewingProfile.id === id) {
          setViewingProfile((prev) => ({
            ...prev,
            bankDetailsLocked: false,
            bankEditRequested: false,
          }));
        }
        refreshUsers();
      } else {
        setNotification({ type: "error", message: data.error || "Failed to unlock bank details." });
      }
    } catch (e) {
      setNotification({ type: "error", message: "Failed to unlock bank details." });
    }
  };

  const openEditModal = (emp) => {
    setEditingEmployee(emp);
    setModalError("");
    setFormData({
      name: emp.name || "",
      email: emp.email || "",
      personalEmail: emp.personalEmail || "",
      phone: emp.phone || "",
      employeeId: emp.employeeId || "",
      biometricId: emp.biometricId || "",
      location: normalizeLocationName(emp.location),
      department: emp.department || "Engineering",
      designation: emp.designation || "",
      role: emp.role || "EMPLOYEE",
      status: emp.status || "ACTIVE",
      salary: emp.salary ? String(emp.salary) : "",
      joinDate: emp.joinDate ? emp.joinDate.substring(0, 10) : "",
      dob: emp.dob ? emp.dob.substring(0, 10) : "",
      gender: emp.gender || "Male",
      maritalStatus: emp.maritalStatus || "Single",
      bloodGroup: emp.bloodGroup || "O+",
      aadharNumber: emp.aadharNumber || "",
      panNumber: (emp.panNumber || "").toUpperCase(),
      residentialAddress: emp.residentialAddress || "",
      communicationAddress: emp.communicationAddress || "",
      bankAccountName: emp.bankAccountName || emp.name || "",
      bankAccountNumber: emp.bankAccountNumber || "",
      bankIfscCode: (emp.bankIfscCode || "").toUpperCase(),
      bankName: emp.bankName || "",
      emergencyContact: emp.emergencyContact || "",
      bio: emp.bio || "",
    });
    setIsAddEditModalOpen(true);
  };

  const handleSaveEmployee = async (e) => {
    e.preventDefault();
    setModalError("");
    if (!formData.name || !formData.email || !formData.designation) {
      setModalError("Please fill Name, Official Email, and Designation.");
      return;
    }
    if (conflictingEmployee) {
      setModalError(
        `Employee ID "${formData.employeeId}" is already taken by ${conflictingEmployee.name}. Please enter a unique Employee ID.`
      );
      return;
    }

    setSubmitting(true);
    setNotification({ type: "", message: "" });

    try {
      if (editingEmployee) {
        const updateBody = { ...formData };
        if (!can("employees_view_salary")) delete updateBody.salary;
        if (!can("employees_view_bank")) {
          delete updateBody.bankAccountName;
          delete updateBody.bankAccountNumber;
          delete updateBody.bankIfscCode;
          delete updateBody.bankName;
        }
        if (!can("employees_view_kyc")) {
          delete updateBody.aadharNumber;
          delete updateBody.panNumber;
          delete updateBody.residentialAddress;
          delete updateBody.communicationAddress;
        }
        // Update employee
        const res = await fetch(`/api/employees/${editingEmployee.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(updateBody),
        });
        const result = await res.json();
        if (result.success) {
          setNotification({ type: "success", message: `Updated details and designation for ${formData.name}.` });
          setIsAddEditModalOpen(false);
          refreshUsers();
        } else {
          setModalError(result.error || "Failed to update employee.");
        }
      } else {
        // Add new employee
        const res = await fetch("/api/employees", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(formData),
        });
        const result = await res.json();
        if (result.success) {
          const successMsg = isAdminRole(formData.role)
            ? `${isSuperAdminRole(formData.role) ? "Super Administrator" : "Administrator"} ${formData.name} added successfully with Admin access!`
            : `New employee ${formData.name} added successfully! Login instructions mailed to ${formData.email}.`;
          setNotification({ type: "success", message: successMsg });
          setIsAddEditModalOpen(false);
          refreshUsers();
        } else {
          setModalError(result.error || "Failed to add employee.");
        }
      }
    } catch (err) {
      setModalError("An unexpected error occurred while saving.");
    } finally {
      setSubmitting(false);
    }
  };

  // Toggle Activate / Deactivate Employee
  const handleToggleStatus = async (emp) => {
    if (!can("employees_edit")) return;
    try {
      const res = await fetch(`/api/employees/${emp.id}/toggle-status`, { method: "POST" });
      const result = await res.json();
      if (result.success) {
        setNotification({
          type: "success",
          message: `Employee ${emp.name} is now marked as ${result.data.status}.`,
        });
        refreshUsers();
      }
    } catch (err) {
      setNotification({ type: "error", message: "Failed to toggle status." });
    }
  };

  const handleDeleteEmployee = async (id, name) => {
    if (!can("employees_delete")) return;
    if (!window.confirm(`Are you sure you want to permanently delete employee ${name}?`)) return;
    try {
      const res = await fetch(`/api/employees/${id}`, { method: "DELETE" });
      const result = await res.json();
      if (result.success) {
        setNotification({ type: "success", message: `Employee ${name} permanently deleted.` });
        refreshUsers();
      }
    } catch (err) {
      setNotification({ type: "error", message: "Failed to delete employee." });
    }
  };

  // Open Leave History Modal for specific employee
  const openLeaveHistoryModal = async (emp) => {
    setViewingLeaveHistory(emp);
    setLoadingLeaves(true);
    try {
      const res = await fetch(`/api/leaves?userId=${emp.id}`);
      const data = await res.json();
      if (data.success) {
        setLeaveHistoryRecords(data.data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingLeaves(false);
    }
  };

  // Filter employees by Search, Department, and Designation
  const filteredEmployees = employeeList.filter((emp) => {
    const matchesSearch =
      emp.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      emp.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      emp.personalEmail?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      emp.designation?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      emp.employeeId?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      normalizeLocationName(emp.location).toLowerCase().includes(searchTerm.toLowerCase()) ||
      emp.phone?.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesLocation =
      selectedLocation === "ALL" ||
      normalizeLocationName(emp.location).toLowerCase() === selectedLocation.trim().toLowerCase();
    const matchesDept = selectedDept === "ALL" || emp.department === selectedDept;
    const matchesDesignation = selectedDesignation === "ALL" || emp.designation === selectedDesignation;

    return matchesSearch && matchesLocation && matchesDept && matchesDesignation;
  });

  // Reset to page 1 whenever search or filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedLocation, selectedDept, selectedDesignation]);

  const paginatedEmployees = filteredEmployees.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  return (
    <DashboardShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-100 text-purple-700">
                {isRealAdmin ? "Admin Console" : "Manager Console"}
              </span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight mt-1">
              Employee Management
            </h1>
            <p className="text-sm text-slate-500">
              Add employees, assign designation & CTC, activate/deactivate accounts, export monthly attendance CSVs, and inspect full profiles &amp; calendars.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
            {can("attendance_export") && (
              <button
                type="button"
                onClick={() => setIsExportModalOpen(true)}
                className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-xl shadow-xs shadow-emerald-300 transition-all cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Export Attendance CSV
              </button>
            )}
            {can("employees_create") && (
              <button
                onClick={openAddModal}
                className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs rounded-xl shadow-xs shadow-indigo-300 transition-all cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                Add New Employee
              </button>
            )}
          </div>
        </div>

        {/* Notifications */}
        {notification.message && (
          <div
            className={`p-4 rounded-xl border text-sm flex items-center justify-between gap-2.5 animate-in fade-in ${
              notification.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-800"
            }`}
          >
            <div className="flex items-center gap-2.5">
              {notification.type === "success" ? (
                <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
              )}
              <span className="font-medium">{notification.message}</span>
            </div>
            <button onClick={() => setNotification({ type: "", message: "" })} className="text-slate-400 hover:text-slate-600">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Filters, Search & Designation Dropdown */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-4">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            {/* Search Input */}
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search by name, ID, email, phone..."
                className="w-full pl-10 pr-4 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-indigo-500 focus:bg-white transition"
              />
            </div>

            {/* Filter by Location & Designation */}
            <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-500 shrink-0 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-rose-600" /> Location:
                </span>
                <select
                  value={selectedLocation}
                  onChange={(e) => {
                    setSelectedLocation(e.target.value);
                    setSelectedDept("ALL");
                  }}
                  className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 font-semibold focus:outline-hidden focus:ring-2 focus:ring-rose-500"
                >
                  <option value="ALL">All Locations ({uniqueLocations.length})</option>
                  {uniqueLocations.map((loc) => (
                    <option key={loc} value={loc}>{loc}</option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-500 shrink-0 flex items-center gap-1">
                  <Briefcase className="w-3.5 h-3.5" /> Designation:
                </span>
                <select
                  value={selectedDesignation}
                  onChange={(e) => setSelectedDesignation(e.target.value)}
                  className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="ALL">All Designations ({uniqueDesignations.length})</option>
                  {uniqueDesignations.map((desig) => (
                    <option key={desig} value={desig}>{desig}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Department Filter Buttons */}
          <div className="flex items-center gap-2 overflow-x-auto pt-2 border-t border-slate-100">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider shrink-0 flex items-center gap-1">
              <Filter className="w-3.5 h-3.5" /> Department:
            </span>
            {departments.map((dept) => (
              <button
                key={dept}
                onClick={() => setSelectedDept(dept)}
                className={`px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition cursor-pointer ${
                  selectedDept === dept
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {dept}
              </button>
            ))}
          </div>
        </div>

        {/* Employees Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-slate-900 text-base">Workforce Directory</h3>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                {filteredEmployees.length} active records
              </span>
            </div>
            <div className="text-xs text-slate-400">Manage designations, activate profiles, or view leave logs</div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/75 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3.5 px-6">Employee</th>
                  <th className="py-3.5 px-4">Designation</th>
                  <th className="py-3.5 px-4">Department</th>
                  <th className="py-3.5 px-4">Annual CTC</th>
                  <th className="py-3.5 px-4">Status / Activation</th>
                  <th className="py-3.5 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {filteredEmployees.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="py-12 text-center text-slate-400">
                      No employees match your search or filter criteria.
                    </td>
                  </tr>
                ) : (
                  paginatedEmployees.map((emp) => {
                    const isActive = emp.status === "ACTIVE";
                    return (
                      <tr key={emp.id} className="hover:bg-slate-50/60 transition group">
                        {/* Name & Avatar */}
                        <td className="py-4 px-6">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full overflow-hidden bg-slate-100 ring-2 ring-indigo-500/10 shrink-0 flex items-center justify-center">
                              {emp.avatarUrl ? (
                                <img src={emp.avatarUrl} alt={emp.name} className="w-full h-full object-cover" />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-slate-500 bg-slate-100">
                                  <User className="w-5 h-5 text-slate-500" />
                                </div>
                              )}
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-slate-900 text-sm group-hover:text-indigo-600 transition">
                                  {emp.name}
                                </span>
                                {isAdminRole(emp.role) && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-850 border border-rose-300 flex items-center gap-1 shadow-2xs">
                                    <ShieldCheck className="w-3 h-3 text-rose-700" />
                                    {isSuperAdminRole(emp.role) ? "Super Admin" : "Admin"}
                                  </span>
                                )}
                                {!isSuperAdminRole(emp.role) &&
                                  countEnabledUserPermissions(emp.customPermissions) > 0 && (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center gap-1">
                                      <KeyRound className="w-2.5 h-2.5" />
                                      Custom Access ({countEnabledUserPermissions(emp.customPermissions)})
                                    </span>
                                  )}
                              </div>
                              <div className="text-[11px] font-mono text-slate-400 flex items-center flex-wrap gap-1.5 mt-0.5">
                                <span className="bg-slate-100 px-1.5 py-0.2 rounded font-medium">{emp.employeeId}</span>
                                {emp.biometricId && (
                                  <span
                                    title="Mapped eTimeTrackLite / eSSL Machine ID"
                                    className="bg-teal-50 text-teal-800 border border-teal-200 px-1.5 py-0.2 rounded font-semibold"
                                  >
                                    eTimeTrack: {emp.biometricId}
                                  </span>
                                )}
                                <span>•</span>
                                <span>{emp.email}</span>
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Designation */}
                        <td className="py-4 px-4">
                          <span className="font-semibold text-slate-900 bg-indigo-50/70 text-indigo-900 px-2.5 py-1 rounded-lg border border-indigo-100">
                            {emp.designation || "Not Assigned"}
                          </span>
                        </td>

                        {/* Department & Office Location */}
                        <td className="py-4 px-4 font-medium text-slate-600">
                          <div>{emp.department}</div>
                          <div className="text-[10px] font-bold text-purple-700 inline-flex items-center gap-1 mt-0.5 bg-purple-50 border border-purple-200 px-1.5 py-0.2 rounded">
                            <MapPin className="w-2.5 h-2.5 shrink-0" />
                            <span>{normalizeLocationName(emp.location)}</span>
                          </div>
                        </td>

                        {/* Annual CTC */}
                        <td className="py-4 px-4 font-mono font-semibold text-slate-800">
                          {can("employees_view_salary") ? (
                            `₹${Number(emp.salary || 0).toLocaleString("en-IN")}`
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-sans font-semibold text-slate-400">
                              <Lock className="w-3 h-3" /> Restricted
                            </span>
                          )}
                        </td>

                        {/* Status & Activation Toggle */}
                        <td className="py-4 px-4">
                          {can("employees_edit") ? (
                            <button
                              onClick={() => handleToggleStatus(emp)}
                              title={isActive ? "Click to Deactivate profile" : "Click to Activate profile"}
                              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold transition cursor-pointer ${
                                isActive
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                                  : "bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                              }`}
                            >
                              {isActive ? <UserCheck className="w-3.5 h-3.5" /> : <UserX className="w-3.5 h-3.5" />}
                              <span>{isActive ? "Active" : "Inactive"}</span>
                            </button>
                          ) : (
                            <span
                              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                                isActive
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  : "bg-rose-50 text-rose-700 border border-rose-200"
                              }`}
                            >
                              {isActive ? <UserCheck className="w-3.5 h-3.5" /> : <UserX className="w-3.5 h-3.5" />}
                              <span>{isActive ? "Active" : "Inactive"}</span>
                            </span>
                          )}
                        </td>

                        {/* Actions */}
                        <td className="py-4 px-6 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* View Full Profile */}
                            {(can("employees_view") ||
                              can("employees_view_bank") ||
                              can("employees_view_salary") ||
                              can("employees_view_kyc")) && (
                              <button
                                onClick={() => openViewProfile(emp)}
                                title="View Full Profile Details"
                                className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                            )}

                            {/* View Employee Monthly Calendar */}
                            {can("calendar_view") && (
                              <button
                                onClick={() => setViewingCalendarEmployee(emp)}
                                title="View Monthly Attendance Calendar"
                                className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition cursor-pointer"
                              >
                                <Calendar className="w-4 h-4" />
                              </button>
                            )}

                            {/* View Leave History */}
                            {(can("leaves_view") || can("leaves_approve")) && (
                              <button
                                onClick={() => openLeaveHistoryModal(emp)}
                                title="View Employee Leave History"
                                className="p-1.5 text-slate-500 hover:text-purple-600 hover:bg-purple-50 rounded-lg transition cursor-pointer"
                              >
                                <CalendarDays className="w-4 h-4" />
                              </button>
                            )}

                            {/* Grant Custom Location / Task Access (Super Admin Only) */}
                            {isSuperAdmin && !isSuperAdminRole(emp.role) && (
                              <button
                                onClick={() => setPermissionsUser(emp)}
                                title="Configure Individual Access & Location Permissions"
                                className="p-1.5 text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 rounded-lg transition cursor-pointer"
                              >
                                <KeyRound className="w-4 h-4" />
                              </button>
                            )}

                            {/* Edit Employee & Designation */}
                            {can("employees_edit") && (
                              <button
                                onClick={() => openEditModal(emp)}
                                title="Edit Designation & Info"
                                className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition cursor-pointer"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                            )}

                            {/* Delete Employee / Admin (Protect Super Admin) */}
                            {can("employees_delete") && !isSuperAdminRole(emp.role) && (
                              <button
                                onClick={() => handleDeleteEmployee(emp.id, emp.name)}
                                title={isAdminRole(emp.role) ? "Delete Admin Account" : "Delete Employee"}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <Pagination
            currentPage={currentPage}
            totalItems={filteredEmployees.length}
            itemsPerPage={ITEMS_PER_PAGE}
            onPageChange={setCurrentPage}
            itemLabel="employees"
          />
        </div>

        {/* MODAL 1: Add or Edit Employee (All Requested Fields) */}
        {isAddEditModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in">
            <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto">
              <div className="p-6 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white/95 backdrop-blur-md z-10">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-indigo-50 text-indigo-700 rounded-xl">
                    <UserPlus className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-lg text-slate-900">
                      {editingEmployee ? "Edit Employee & Designation" : "Add New Employee"}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Complete official credentials, assign designation, annual CTC, and activate profile.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setIsAddEditModalOpen(false)}
                  className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveEmployee} className="p-6 space-y-6">
                {/* 1. Official & Organization Info */}
                <div className="space-y-4">
                  <h4 className="text-xs font-bold text-indigo-700 uppercase tracking-wider flex items-center gap-1.5 pb-2 border-b border-indigo-100">
                    <Briefcase className="w-4 h-4" /> Role, Organization & Designation Setup
                  </h4>

                  {/* Role Selector: Employee vs Administrator */}
                  <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                    <label className="block text-xs font-bold text-slate-800 mb-2 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <Shield className="w-4 h-4 text-rose-700" />
                        System Role (Admin Access Privilege) <span className="text-rose-500">*</span>
                      </span>
                      <span className="text-[11px] text-slate-500 font-normal">
                        Assign Employee, Admin, or Super Admin portal access
                      </span>
                    </label>
                    <div className={`grid grid-cols-1 ${isSuperAdmin ? "sm:grid-cols-3" : "sm:grid-cols-2"} gap-3`}>
                      <button
                        type="button"
                        onClick={() => {
                          setFormData((prev) => ({
                            ...prev,
                            role: "EMPLOYEE",
                            department: prev.department === "Admin Department" ? (departmentsList.find((d) => d.name !== "Admin Department")?.name || "Robotics Engineering") : prev.department,
                          }));
                        }}
                        className={`flex items-center gap-2.5 p-3 rounded-xl border text-left transition cursor-pointer ${
                          !isAdminRole(formData.role)
                            ? "bg-white border-indigo-500 text-indigo-950 shadow-xs ring-2 ring-indigo-500/20"
                            : "bg-white/60 border-slate-200 text-slate-600 hover:bg-white"
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          !isAdminRole(formData.role) ? "bg-indigo-100 text-indigo-700 font-bold" : "bg-slate-100 text-slate-400"
                        }`}>
                          <User className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="font-bold text-xs">Standard Employee</div>
                          <div className="text-[10px] text-slate-500">Employee Portal, profile, leaves &amp; calendar</div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setFormData((prev) => ({
                            ...prev,
                            role: "ADMIN",
                            department: "Admin Department",
                            designation: prev.designation && prev.designation !== "Associate" ? prev.designation : "System Administrator",
                          }));
                        }}
                        className={`flex items-center gap-2.5 p-3 rounded-xl border text-left transition cursor-pointer ${
                          formData.role === "ADMIN"
                            ? "bg-rose-50 border-rose-600 text-rose-950 shadow-xs ring-2 ring-rose-500/20"
                            : "bg-white/60 border-slate-200 text-slate-600 hover:bg-white"
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          formData.role === "ADMIN" ? "bg-rose-100 text-rose-800 font-bold" : "bg-slate-100 text-slate-400"
                        }`}>
                          <ShieldCheck className="w-4 h-4 text-rose-700" />
                        </div>
                        <div>
                          <div className="font-bold text-xs text-rose-900">Administrator</div>
                          <div className="text-[10px] text-rose-700">Admin Console access &amp; workforce management</div>
                        </div>
                      </button>

                      {isSuperAdmin && (
                        <button
                          type="button"
                          onClick={() => {
                            setFormData((prev) => ({
                              ...prev,
                              role: "SUPER_ADMIN",
                              department: "Admin Department",
                              designation: prev.designation && prev.designation !== "Associate" ? prev.designation : "Super Administrator",
                            }));
                          }}
                          className={`flex items-center gap-2.5 p-3 rounded-xl border text-left transition cursor-pointer ${
                            isSuperAdminRole(formData.role)
                              ? "bg-amber-50 border-amber-600 text-amber-950 shadow-xs ring-2 ring-amber-500/20"
                              : "bg-white/60 border-slate-200 text-slate-600 hover:bg-white"
                          }`}
                        >
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isSuperAdminRole(formData.role) ? "bg-amber-100 text-amber-800 font-bold" : "bg-slate-100 text-slate-400"
                          }`}>
                            <Shield className="w-4 h-4 text-amber-700" />
                          </div>
                          <div>
                            <div className="font-bold text-xs text-amber-950">Super Admin</div>
                            <div className="text-[10px] text-amber-800">Unrestricted master access &amp; permission control</div>
                          </div>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Employee ID <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        name="employeeId"
                        value={formData.employeeId}
                        onChange={handleInputChange}
                        required
                        className={`w-full text-xs font-mono bg-white border rounded-xl px-3 py-2 text-slate-900 focus:ring-2 ${
                          conflictingEmployee
                            ? "border-rose-500 ring-2 ring-rose-500/20 focus:ring-rose-500"
                            : "border-slate-200 focus:ring-indigo-500"
                        }`}
                      />
                      {conflictingEmployee ? (
                        <p className="text-[11px] font-bold text-rose-600 mt-1 flex items-center gap-1">
                          <AlertCircle className="w-3 h-3 shrink-0" />
                          <span>Already taken by {conflictingEmployee.name}</span>
                        </p>
                      ) : normalizedTypedEmpId ? (
                        <p className="text-[10px] font-semibold text-emerald-700 mt-1">
                          Unique Employee ID available
                        </p>
                      ) : null}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center justify-between gap-1">
                        <span>eTimeTrack / Biometric ID</span>
                        <span className="text-[10px] text-teal-700 font-bold">eSSL Sync</span>
                      </label>
                      <input
                        type="text"
                        name="biometricId"
                        value={formData.biometricId}
                        onChange={handleInputChange}
                        placeholder="e.g. 1, 101 (from eTimeTrack)"
                        className="w-full text-xs font-mono bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:ring-2 focus:ring-teal-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Designation (Admin Assigns) <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        name="designation"
                        value={formData.designation}
                        onChange={handleInputChange}
                        placeholder={isAdminRole(formData.role) ? "e.g. System Administrator, Director" : "e.g. Lead Full Stack Engineer"}
                        required
                        className="w-full text-xs font-bold bg-white border border-slate-200 rounded-xl px-3 py-2 text-indigo-900 focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center justify-between">
                        <span>Office Location / City</span>
                        <span className="text-[10px] text-purple-700 font-bold">Branch</span>
                      </label>
                      <select
                        name="location"
                        value={formData.location}
                        onChange={handleInputChange}
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:ring-2 focus:ring-purple-500 font-semibold"
                      >
                        {uniqueLocations.map((loc) => (
                          <option key={loc} value={loc}>
                            {loc}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center justify-between">
                        <span>Department</span>
                        <span className="text-[10px] text-rose-700 font-bold">From Organization</span>
                      </label>
                      <select
                        name="department"
                        value={formData.department}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormData((prev) => ({
                            ...prev,
                            department: val,
                            role: val === "Admin Department" || val === "Administration" ? "ADMIN" : prev.role,
                          }));
                        }}
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:ring-2 focus:ring-rose-500 font-medium"
                      >
                        <option value="Admin Department">Admin Department (ADM)</option>
                        {(() => {
                          const locDepts = departmentsList.filter(
                            (d) =>
                              d.name !== "Admin Department" &&
                              d.name !== "Administration" &&
                              (normalizeLocationName(d.location).toLowerCase() ===
                                normalizeLocationName(formData.location).toLowerCase() ||
                                isAllLocationsValue(d.location))
                          );
                          const uniqueLocDepts = Array.from(
                            new Map(locDepts.map((d) => [d.name, d])).values()
                          );
                          const displayDepts =
                            uniqueLocDepts.length > 0
                              ? uniqueLocDepts
                              : Array.from(
                                  new Map(
                                    departmentsList
                                      .filter((d) => d.name !== "Admin Department" && d.name !== "Administration")
                                      .map((d) => [d.name, d])
                                  ).values()
                                );
                          return displayDepts.map((d) => (
                            <option key={d.id} value={d.name}>
                              {d.name} ({d.code}){isAllLocationsValue(d.location) ? " • Common" : ""}
                            </option>
                          ));
                        })()}
                        {departmentsList.length === 0 && (
                          <>
                            <option value="Robotics Engineering">Robotics Engineering (ROB-ENG)</option>
                            <option value="Industrial Automation">Industrial Automation (IND-AUTO)</option>
                            <option value="Software Development">Software Development (SFT-DEV)</option>
                            <option value="Operations & HR">Operations & HR (OPS-HR)</option>
                            <option value="Research & Development">Research & Development (RND-DEPT)</option>
                          </>
                        )}
                      </select>
                    </div>

                    {can("employees_view_salary") && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                          <IndianRupee className="w-3 h-3 text-emerald-600" />
                          <span>Annual Salary (CTC in ₹ INR)</span>
                        </label>
                        <input
                          type="number"
                          name="salary"
                          value={formData.salary}
                          onChange={handleInputChange}
                          placeholder="e.g. 1200000 (₹12 LPA)"
                          className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:ring-2 focus:ring-rose-500 font-mono"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Account Status (Activate Profile)
                      </label>
                      <select
                        name="status"
                        value={formData.status}
                        onChange={handleInputChange}
                        className="w-full text-xs font-bold bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:ring-2 focus:ring-indigo-500"
                      >
                        <option value="ACTIVE">ACTIVE (Profile Activated)</option>
                        <option value="INACTIVE">INACTIVE (Deactivated)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Date of Joining
                      </label>
                      <input
                        type="date"
                        name="joinDate"
                        value={formData.joinDate}
                        onChange={handleInputChange}
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>
                </div>

                {/* 2. Personal Information */}
                <div className="space-y-3">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5 pb-2 border-b border-slate-100">
                    <Users className="w-4 h-4 text-indigo-600" /> Personal Details
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Full Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        name="name"
                        value={formData.name}
                        onChange={handleInputChange}
                        placeholder="e.g. John Doe"
                        required
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Official Email Address <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="email"
                        name="email"
                        value={formData.email}
                        onChange={handleInputChange}
                        placeholder="john.doe@digitech.com"
                        required
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Personal Email Address
                      </label>
                      <input
                        type="email"
                        name="personalEmail"
                        value={formData.personalEmail}
                        onChange={handleInputChange}
                        placeholder="john.personal@gmail.com"
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Phone / Contact Number
                      </label>
                      <input
                        type="tel"
                        name="phone"
                        value={formData.phone}
                        onChange={handleInputChange}
                        placeholder="+91 98765 43210"
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:ring-2 focus:ring-rose-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Date of Birth (DOB)
                      </label>
                      <input
                        type="date"
                        name="dob"
                        value={formData.dob}
                        onChange={handleInputChange}
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Gender
                      </label>
                      <select
                        name="gender"
                        value={formData.gender}
                        onChange={handleInputChange}
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900"
                      >
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Marital Status
                      </label>
                      <select
                        name="maritalStatus"
                        value={formData.maritalStatus}
                        onChange={handleInputChange}
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900"
                      >
                        <option value="Single">Single</option>
                        <option value="Married">Married</option>
                        <option value="Divorced">Divorced</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Blood Group
                      </label>
                      <select
                        name="bloodGroup"
                        value={formData.bloodGroup}
                        onChange={handleInputChange}
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900"
                      >
                        {["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"].map((bg) => (
                          <option key={bg} value={bg}>{bg}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Emergency Contact
                      </label>
                      <input
                        type="text"
                        name="emergencyContact"
                        value={formData.emergencyContact}
                        onChange={handleInputChange}
                        placeholder="e.g. Ramesh Gaikwad (+91 98765 43210)"
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900"
                      />
                    </div>
                  </div>
                </div>

                {/* 3. Statutory KYC */}
                {can("employees_view_kyc") && (
                <div className="space-y-3">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5 pb-2 border-b border-slate-100">
                    <FileBadge className="w-4 h-4 text-rose-600" /> Statutory KYC (Aadhaar &amp; PAN)
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        12-Digit Aadhaar Number
                      </label>
                      <input
                        type="text"
                        name="aadharNumber"
                        value={formData.aadharNumber}
                        onChange={handleInputChange}
                        placeholder="5432 1098 7654 (12 digits)"
                        className="w-full text-xs font-mono bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        10-Character PAN Number
                      </label>
                      <input
                        type="text"
                        name="panNumber"
                        value={(formData.panNumber || "").toUpperCase()}
                        onChange={handleInputChange}
                        maxLength={10}
                        placeholder="ABCDE1234F (10 characters)"
                        className="w-full text-xs font-mono uppercase bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900"
                      />
                    </div>
                  </div>
                </div>
                )}

                {/* 4. Residential & Communication Addresses */}
                {can("employees_view_kyc") && (
                <div className="space-y-3">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5 pb-2 border-b border-slate-100">
                    <MapPin className="w-4 h-4 text-rose-600" /> Addresses
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Residential Address (Permanent)
                      </label>
                      <textarea
                        name="residentialAddress"
                        rows="2"
                        value={formData.residentialAddress}
                        onChange={handleInputChange}
                        placeholder="e.g. Flat 402, Shivajinagar, Pune, Maharashtra 411005"
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 text-slate-900"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Communication Address (Present)
                      </label>
                      <textarea
                        name="communicationAddress"
                        rows="2"
                        value={formData.communicationAddress}
                        onChange={handleInputChange}
                        placeholder="e.g. Flat 402, Shivajinagar, Pune, Maharashtra 411005"
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 text-slate-900"
                      />
                    </div>
                  </div>
                </div>
                )}

                {/* 5. Bank Account Details */}
                {can("employees_view_bank") && (
                <div className="space-y-3">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5 pb-2 border-b border-slate-100">
                    <Landmark className="w-4 h-4 text-emerald-600" /> Bank Account Details (Disbursements)
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Account Holder Name
                      </label>
                      <input
                        type="text"
                        name="bankAccountName"
                        value={formData.bankAccountName}
                        onChange={handleInputChange}
                        placeholder="Name as per passbook"
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Bank Name
                      </label>
                      <input
                        type="text"
                        name="bankName"
                        value={formData.bankName}
                        onChange={handleInputChange}
                        placeholder="e.g. State Bank of India / HDFC Bank"
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Account Number
                      </label>
                      <input
                        type="text"
                        name="bankAccountNumber"
                        value={formData.bankAccountNumber}
                        onChange={handleInputChange}
                        placeholder="e.g. 123456789012"
                        className="w-full text-xs font-mono bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        IFSC Code
                      </label>
                      <input
                        type="text"
                        name="bankIfscCode"
                        value={formData.bankIfscCode}
                        onChange={handleInputChange}
                        placeholder="e.g. SBIN0001234 / HDFC0004567"
                        className="w-full text-xs font-mono uppercase bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-900"
                      />
                    </div>
                  </div>
                </div>
                )}

                {modalError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{modalError}</span>
                  </div>
                )}

                <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3 sticky bottom-0 bg-white py-3">
                  <button
                    type="button"
                    onClick={() => setIsAddEditModalOpen(false)}
                    className="px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || Boolean(conflictingEmployee)}
                    className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs rounded-xl shadow-xs shadow-indigo-300 transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {submitting ? "Saving..." : editingEmployee ? "Update Employee" : "Create Employee"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL 2: View Full Employee Profile */}
        {viewingProfile && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in">
            <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
              <div className="p-6 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white/95 backdrop-blur-md z-10">
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-full overflow-hidden bg-slate-100 ring-2 ring-indigo-500/20 shrink-0 shadow-xs flex items-center justify-center">
                    {viewingProfile.avatarUrl ? (
                      <img src={viewingProfile.avatarUrl} alt={viewingProfile.name} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-500 bg-slate-100">
                        <User className="w-7 h-7 text-slate-500" />
                      </div>
                    )}
                  </div>
                  <div>
                    <h3 className="font-bold text-base text-slate-900">{viewingProfile.name}</h3>
                    <p className="text-xs text-indigo-600 font-semibold">{viewingProfile.designation}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {can("calendar_view") && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = viewingProfile;
                        setViewingProfile(null);
                        setViewingCalendarEmployee(target);
                      }}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold transition cursor-pointer"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Monthly Calendar</span>
                    </button>
                  )}
                  <button
                    onClick={() => setViewingProfile(null)}
                    className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 transition cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="p-6 space-y-5 text-xs">
                {/* Employment & CTC Summary */}
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase">Employee ID</span>
                    <div className="font-mono font-bold text-slate-800">{viewingProfile.employeeId}</div>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase">eTimeTrack / Biometric ID</span>
                    <div className="font-mono font-bold text-teal-800">
                      {viewingProfile.biometricId || "Not Mapped"}
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase">Office Location</span>
                    <div className="font-bold text-purple-800">{normalizeLocationName(viewingProfile.location)}</div>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase">Department</span>
                    <div className="font-bold text-slate-800">{viewingProfile.department}</div>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase">Annual CTC</span>
                    {can("employees_view_salary") ? (
                      <div className="font-bold text-emerald-700">₹{Number(viewingProfile.salary || 0).toLocaleString("en-IN")}</div>
                    ) : (
                      <div className="text-[11px] font-semibold text-slate-400 flex items-center gap-1 mt-0.5">
                        <Lock className="w-3 h-3" /> Restricted by Admin
                      </div>
                    )}
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase">Status</span>
                    <div className={`font-bold ${viewingProfile.status === "ACTIVE" ? "text-emerald-700" : "text-rose-700"}`}>
                      {viewingProfile.status}
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase">Official Email</span>
                    <div className="text-slate-800 truncate">{viewingProfile.email}</div>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase">Role & Access</span>
                    <div className="font-bold">
                      {isSuperAdminRole(viewingProfile.role) ? (
                        <span className="text-amber-800 flex items-center gap-1 font-bold">
                          <Shield className="w-3.5 h-3.5 text-amber-700" /> Super Administrator
                        </span>
                      ) : viewingProfile.role === "ADMIN" ? (
                        <span className="text-rose-700 flex items-center gap-1 font-bold">
                          <ShieldCheck className="w-3.5 h-3.5 text-rose-700" /> Administrator
                        </span>
                      ) : (
                        <span className="text-slate-700 font-medium">Standard Employee</span>
                      )}
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase">Personal Email</span>
                    <div className="text-slate-800 truncate">{viewingProfile.personalEmail || "—"}</div>
                  </div>
                </div>

                {/* Personal & Demographics */}
                <div className="p-4 bg-white rounded-2xl border border-slate-200/80 space-y-2">
                  <div className="font-bold text-slate-900 border-b border-slate-100 pb-1.5 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-indigo-600" /> Personal Details
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase">DOB</span>
                      <div className="font-medium text-slate-700">{viewingProfile.dob ? new Date(viewingProfile.dob).toLocaleDateString() : "—"}</div>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase">Gender</span>
                      <div className="font-medium text-slate-700">{viewingProfile.gender || "—"}</div>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase">Marital Status</span>
                      <div className="font-medium text-slate-700">{viewingProfile.maritalStatus || "—"}</div>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase">Blood Group</span>
                      <div className="font-bold text-rose-600">{viewingProfile.bloodGroup || "—"}</div>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase">Phone / Contact</span>
                      <div className="font-medium text-slate-700">{viewingProfile.phone || "—"}</div>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase">Emergency Contact</span>
                      <div className="font-medium text-slate-700">{viewingProfile.emergencyContact || "—"}</div>
                    </div>
                  </div>
                </div>

                {/* Statutory KYC */}
                <div className="p-4 bg-white rounded-2xl border border-slate-200/80 space-y-2">
                  <div className="font-bold text-slate-900 border-b border-slate-100 pb-1.5 flex items-center gap-1.5">
                    <FileBadge className="w-3.5 h-3.5 text-purple-600" /> Statutory KYC Credentials
                  </div>
                  {can("employees_view_kyc") ? (
                    <div className="grid grid-cols-2 gap-4 pt-1">
                      <div>
                        <span className="text-[10px] text-slate-400 uppercase">Aadhaar Card Number</span>
                        <div className="font-mono font-bold text-slate-800">{viewingProfile.aadharNumber || "Not Provided"}</div>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 uppercase">PAN Card Number</span>
                        <div className="font-mono font-bold text-slate-800 uppercase">
                          {viewingProfile.panNumber ? String(viewingProfile.panNumber).toUpperCase() : "Not Provided"}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="py-2 text-xs text-slate-400 flex items-center gap-1.5 font-medium">
                      <Lock className="w-3.5 h-3.5" /> KYC credentials restricted — enable &quot;View KYC &amp; Uploaded Documents&quot; in Access settings.
                    </div>
                  )}
                </div>

                {/* Addresses */}
                <div className="p-4 bg-white rounded-2xl border border-slate-200/80 space-y-2">
                  <div className="font-bold text-slate-900 border-b border-slate-100 pb-1.5 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-indigo-600" /> Address Records
                  </div>
                  {can("employees_view_kyc") ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <span className="text-[10px] text-slate-400 uppercase">Residential Address</span>
                        <div className="text-slate-700 mt-0.5">{viewingProfile.residentialAddress || "—"}</div>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 uppercase">Communication Address</span>
                        <div className="text-slate-700 mt-0.5">{viewingProfile.communicationAddress || "—"}</div>
                      </div>
                    </div>
                  ) : (
                    <div className="py-2 text-xs text-slate-400 flex items-center gap-1.5 font-medium">
                      <Lock className="w-3.5 h-3.5" /> Address records restricted by Admin access settings.
                    </div>
                  )}
                </div>

                {/* Bank Account Details & Lock Management */}
                <div className="p-4 bg-white rounded-2xl border border-slate-200/80 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <div className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Landmark className="w-3.5 h-3.5 text-emerald-600" /> Bank Account Details
                    </div>
                    {can("employees_view_bank") && (
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1 ${
                            viewingProfile.bankDetailsLocked
                              ? "bg-amber-100 text-amber-900 border border-amber-300"
                              : "bg-emerald-100 text-emerald-900 border border-emerald-300"
                          }`}
                        >
                          {viewingProfile.bankDetailsLocked ? (
                            <>
                              <Lock className="w-2.5 h-2.5" /> Locked
                            </>
                          ) : (
                            <>
                              <Unlock className="w-2.5 h-2.5" /> Unlocked
                            </>
                          )}
                        </span>
                      </div>
                    )}
                  </div>

                  {can("employees_view_bank") ? (
                    <>
                      {viewingProfile.bankEditRequested && (
                        <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2 animate-in fade-in">
                          <div className="flex items-start gap-2">
                            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                            <div>
                              <div className="font-bold text-xs">Unlock Request Pending</div>
                              <div className="text-[11px] text-amber-800">
                                Employee requested permission to update their bank account details.
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleUnlockBank(viewingProfile.id, viewingProfile.name)}
                            className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <Unlock className="w-3 h-3" />
                            Grant Unlock Access
                          </button>
                        </div>
                      )}

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                        <div>
                          <span className="text-[10px] text-slate-400 uppercase">Account Holder</span>
                          <div className="font-medium text-slate-800">{viewingProfile.bankAccountName || viewingProfile.name}</div>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 uppercase">Bank Name</span>
                          <div className="font-medium text-slate-800">{viewingProfile.bankName || "—"}</div>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 uppercase">Account Number</span>
                          <div className="font-mono font-bold text-slate-800">{viewingProfile.bankAccountNumber || "—"}</div>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 uppercase">IFSC Code</span>
                          <div className="font-mono font-bold text-slate-800 uppercase">{viewingProfile.bankIfscCode || "—"}</div>
                        </div>
                      </div>

                      {viewingProfile.bankDetailsLocked && !viewingProfile.bankEditRequested && (
                        <div className="pt-2 flex justify-end">
                          <button
                            type="button"
                            onClick={() => handleUnlockBank(viewingProfile.id, viewingProfile.name)}
                            className="text-[11px] font-bold text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-lg transition flex items-center gap-1 cursor-pointer"
                          >
                            <Unlock className="w-3 h-3" />
                            Unlock for Employee Modification
                          </button>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="py-2 text-xs text-slate-400 flex items-center gap-1.5 font-medium">
                      <Lock className="w-3.5 h-3.5" /> Bank details restricted — enable &quot;View Bank Account Details&quot; in Access settings.
                    </div>
                  )}
                </div>

                {/* 6. Employee Uploaded Documents */}
                <div className="p-4 bg-white rounded-2xl border border-slate-200/80 space-y-3">
                  <div className="font-bold text-slate-900 border-b border-slate-100 pb-1.5 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-rose-600" /> Employee Uploaded Documents
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    {/* Resume */}
                    <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 overflow-hidden">
                        <FileText className="w-4 h-4 text-rose-700 shrink-0" />
                        <div className="truncate">
                          <div className="font-bold text-[11px] text-slate-900">Curriculum Vitae (Resume)</div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {can("employees_view_kyc")
                              ? viewingProfile.resumeName || (viewingProfile.resumeUrl ? "Resume.pdf" : "Not uploaded yet")
                              : "Restricted"}
                          </div>
                        </div>
                      </div>
                      {!can("employees_view_kyc") ? (
                        <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      ) : viewingProfile.resumeUrl ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setViewingDocument({
                                title: "Curriculum Vitae (Resume)",
                                name: viewingProfile.resumeName || "Resume.pdf",
                                url: viewingProfile.resumeUrl,
                              })
                            }
                            title="View Document"
                            className="p-1.5 text-rose-800 bg-white border border-rose-200 hover:bg-rose-50 rounded-lg transition cursor-pointer shadow-2xs"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <a
                            href={viewingProfile.resumeUrl}
                            download={viewingProfile.resumeName || "Resume.pdf"}
                            title="Download Document"
                            className="p-1.5 text-white bg-rose-800 hover:bg-rose-900 rounded-lg transition shadow-2xs"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-400 font-medium">Pending</span>
                      )}
                    </div>

                    {/* Aadhaar Document */}
                    <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 overflow-hidden">
                        <FileBadge className="w-4 h-4 text-purple-700 shrink-0" />
                        <div className="truncate">
                          <div className="font-bold text-[11px] text-slate-900">Aadhaar Card Document</div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {can("employees_view_kyc")
                              ? viewingProfile.aadharDocName || (viewingProfile.aadharDocUrl ? "Aadhaar.pdf" : "Not uploaded yet")
                              : "Restricted"}
                          </div>
                        </div>
                      </div>
                      {!can("employees_view_kyc") ? (
                        <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      ) : viewingProfile.aadharDocUrl ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setViewingDocument({
                                title: "Aadhaar Card Document",
                                name: viewingProfile.aadharDocName || "Aadhaar_Document.pdf",
                                url: viewingProfile.aadharDocUrl,
                              })
                            }
                            title="View Document"
                            className="p-1.5 text-purple-800 bg-white border border-purple-200 hover:bg-purple-50 rounded-lg transition cursor-pointer shadow-2xs"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <a
                            href={viewingProfile.aadharDocUrl}
                            download={viewingProfile.aadharDocName || "Aadhaar_Document"}
                            title="Download Document"
                            className="p-1.5 text-white bg-purple-700 hover:bg-purple-800 rounded-lg transition shadow-2xs"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-400 font-medium">Pending</span>
                      )}
                    </div>

                    {/* PAN Card Document */}
                    <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 overflow-hidden">
                        <FileBadge className="w-4 h-4 text-indigo-700 shrink-0" />
                        <div className="truncate">
                          <div className="font-bold text-[11px] text-slate-900">PAN Card Document</div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {can("employees_view_kyc")
                              ? viewingProfile.panDocName || (viewingProfile.panDocUrl ? "PAN.pdf" : "Not uploaded yet")
                              : "Restricted"}
                          </div>
                        </div>
                      </div>
                      {!can("employees_view_kyc") ? (
                        <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      ) : viewingProfile.panDocUrl ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setViewingDocument({
                                title: "PAN Card Document",
                                name: viewingProfile.panDocName || "PAN_Document.pdf",
                                url: viewingProfile.panDocUrl,
                              })
                            }
                            title="View Document"
                            className="p-1.5 text-indigo-800 bg-white border border-indigo-200 hover:bg-indigo-50 rounded-lg transition cursor-pointer shadow-2xs"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <a
                            href={viewingProfile.panDocUrl}
                            download={viewingProfile.panDocName || "PAN_Document"}
                            title="Download Document"
                            className="p-1.5 text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition shadow-2xs"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-400 font-medium">Pending</span>
                      )}
                    </div>

                    {/* Bank Passbook / Cheque Document */}
                    <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 overflow-hidden">
                        <Landmark className="w-4 h-4 text-emerald-700 shrink-0" />
                        <div className="truncate">
                          <div className="font-bold text-[11px] text-slate-900">Cancelled Cheque / Passbook</div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {can("employees_view_bank")
                              ? viewingProfile.bankDocName || (viewingProfile.bankDocUrl ? "BankDoc.pdf" : "Not uploaded yet")
                              : "Restricted"}
                          </div>
                        </div>
                      </div>
                      {!can("employees_view_bank") ? (
                        <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      ) : viewingProfile.bankDocUrl ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setViewingDocument({
                                title: "Cancelled Cheque / Passbook",
                                name: viewingProfile.bankDocName || "Bank_Document.pdf",
                                url: viewingProfile.bankDocUrl,
                              })
                            }
                            title="View Document"
                            className="p-1.5 text-emerald-800 bg-white border border-emerald-200 hover:bg-emerald-50 rounded-lg transition cursor-pointer shadow-2xs"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <a
                            href={viewingProfile.bankDocUrl}
                            download={viewingProfile.bankDocName || "Bank_Document"}
                            title="Download Document"
                            className="p-1.5 text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition shadow-2xs"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-400 font-medium">Pending</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* MODAL 3: View Employee Leave History */}
        {viewingLeaveHistory && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in">
            <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto">
              <div className="p-6 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white/95 backdrop-blur-md z-10">
                <div>
                  <h3 className="font-bold text-base text-slate-900">
                    Leave History: {viewingLeaveHistory.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {viewingLeaveHistory.designation} • {viewingLeaveHistory.employeeId}
                  </p>
                </div>
                <button
                  onClick={() => setViewingLeaveHistory(null)}
                  className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6">
                {loadingLeaves ? (
                  <div className="py-8 text-center text-xs text-slate-400">Loading leave records...</div>
                ) : leaveHistoryRecords.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">
                    No leave requests on record for this employee.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {leaveHistoryRecords.map((l) => (
                      <div key={l.id} className="p-3.5 bg-slate-50 rounded-xl border border-slate-100 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-900">{l.leaveType}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            l.status === "APPROVED"
                              ? "bg-emerald-100 text-emerald-800"
                              : l.status === "REJECTED"
                              ? "bg-rose-100 text-rose-800"
                              : "bg-amber-100 text-amber-800"
                          }`}>
                            {l.status}
                          </span>
                        </div>
                        <div className="text-slate-500 flex items-center gap-2">
                          <span>{l.daysCount} {l.daysCount === 1 ? "day" : "days"}</span>
                          <span>•</span>
                          <span>{new Date(l.startDate).toLocaleDateString()} to {new Date(l.endDate).toLocaleDateString()}</span>
                        </div>
                        <div className="text-slate-600 bg-white p-2 rounded-lg border border-slate-200/60">
                          <strong>Reason:</strong> {l.reason}
                        </div>
                        {l.actionNotes && (
                          <div className="text-slate-500 text-[11px]">
                            <strong>Remarks:</strong> {l.actionNotes} ({l.actionBy})
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* MODAL 4: View Employee Monthly Attendance Calendar */}
        {viewingCalendarEmployee && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in">
            <div className="bg-slate-50 rounded-3xl border border-slate-200 shadow-2xl max-w-7xl w-full max-h-[92vh] overflow-y-auto p-4 sm:p-6">
              <MonthlyAttendanceCalendar
                targetUser={viewingCalendarEmployee}
                isAdminView={true}
                onClose={() => setViewingCalendarEmployee(null)}
              />
            </div>
          </div>
        )}

        {/* MODAL 5: Export Monthly Attendance CSV */}
        <AttendanceCsvExportModal
          isOpen={isExportModalOpen}
          onClose={() => setIsExportModalOpen(false)}
          employees={employeeList}
          departments={departmentsList}
          locations={locationsList}
        />

        {/* MODAL 6: Individual Admin / Manager Access Permissions (Super Admin Only) */}
        {permissionsUser && (
          <UserPermissionsModal
            employee={permissionsUser}
            departments={departmentsList}
            locations={locationsList}
            onClose={() => setPermissionsUser(null)}
            onSaved={(updatedEmp) => {
              setNotification({
                type: "success",
                message: `Custom location & task permissions saved for ${updatedEmp.name}.`,
              });
              setPermissionsUser(null);
              refreshUsers();
              refreshDepartments?.();
            }}
          />
        )}

        {/* MODAL 7: Inline Document Preview Modal */}
        <DocumentViewerModal
          doc={viewingDocument}
          onClose={() => setViewingDocument(null)}
        />
      </div>
    </DashboardShell>
  );
}
