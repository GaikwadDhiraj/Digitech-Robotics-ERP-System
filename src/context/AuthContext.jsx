"use client";

import React, { createContext, useContext, useState, useEffect, useMemo } from "react";
import { useUser } from "@clerk/nextjs";
import { isAdminRole, computeUserPermissions } from "@/lib/permissions";

const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [locations, setLocations] = useState([]);
  const [role, setRole] = useState("EMPLOYEE"); // "ADMIN" or "EMPLOYEE"
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [isAuthorized, setIsAuthorized] = useState(false);

  // Clerk User hook
  const { isLoaded: isClerkLoaded, isSignedIn: isClerkSignedIn, user: clerkUser } = useUser();

  const refreshLocations = async () => {
    try {
      const res = await fetch("/api/locations");
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        setLocations(result.data);
        return result.data;
      }
    } catch (err) {
      console.error("Failed to load locations:", err);
    }
    return [];
  };

  const refreshDepartments = async () => {
    try {
      const res = await fetch("/api/departments");
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        setDepartments(result.data);
        return result.data;
      }
    } catch (err) {
      console.error("Failed to load departments:", err);
    }
    return [];
  };

  // Fetch employees list from DB (accessible to authenticated users)
  const refreshUsers = async () => {
    try {
      const res = await fetch("/api/employees");
      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        setEmployees(result.data);
        return result.data;
      }
    } catch (err) {
      console.error("Failed to load users:", err);
    }
    return [];
  };

  // Sync Clerk authenticated user to DB immediately upon login
  useEffect(() => {
    if (!isClerkLoaded) return;

    if (!isClerkSignedIn) {
      setCurrentUser(null);
      setDepartments([]);
      setIsAuthorized(false);
      setAuthError(null);
      setIsLoading(false);
      return;
    }

    if (isClerkSignedIn && clerkUser) {
      const email = clerkUser.primaryEmailAddress?.emailAddress;
      const name =
        clerkUser.fullName ||
        [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ") ||
        email?.split("@")[0] ||
        "Employee User";
      const avatarUrl = clerkUser.imageUrl;
      const clerkId = clerkUser.id;

      if (email) {
        setIsLoading(true);
        fetch("/api/auth/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ clerkId, email, name, avatarUrl }),
        })
          .then(async (res) => {
            const resData = await res.json();
            if (res.ok && resData.success && resData.user) {
              setCurrentUser(resData.user);
              setIsAuthorized(true);
              setAuthError(null);

              // Load departments & locations immediately so delegated manager permissions resolve before render
              const [loadedDepts] = await Promise.all([
                refreshDepartments(),
                refreshLocations(),
              ]);
              const resolvedPerms = computeUserPermissions(resData.user, loadedDepts);

              const savedRole = localStorage.getItem("digitech_erp_role");
              const isDbAdmin = isAdminRole(resData.user.role);
              const hasDelegated = resolvedPerms.hasAnyDelegatedAccess;

              let initialRole = isDbAdmin ? "ADMIN" : "EMPLOYEE";
              if (isDbAdmin) {
                initialRole = savedRole === "EMPLOYEE" ? "EMPLOYEE" : "ADMIN";
              } else if (hasDelegated) {
                initialRole = savedRole === "ADMIN" ? "ADMIN" : "EMPLOYEE";
              } else {
                initialRole = "EMPLOYEE";
              }

              setRole(initialRole);
              localStorage.setItem("digitech_erp_role", initialRole);
              localStorage.setItem("digitech_erp_user_id", resData.user.id);

              // Refresh employee directory in background
              refreshUsers();
            } else {
              // Access denied (user email not registered by admin)
              setIsAuthorized(false);
              setAuthError(resData.message || "Your official email is not registered in the system.");
              setCurrentUser(null);
            }
          })
          .catch((err) => {
            console.error("Failed to sync logged-in email to database:", err);
            setAuthError("Failed to communicate with authentication server.");
            setIsAuthorized(false);
          })
          .finally(() => {
            setIsLoading(false);
          });
      }
    }
  }, [isClerkLoaded, isClerkSignedIn, clerkUser?.id]);

  const permissions = useMemo(
    () => computeUserPermissions(currentUser, departments),
    [currentUser, departments]
  );

  const isSuperAdmin = permissions.isSuperAdmin;
  const isRealAdmin = isSuperAdmin || permissions.isAdminAccessRole;
  const hasManagerAccess = !isRealAdmin && permissions.hasAnyDelegatedAccess;
  const hasAdminAccess = isRealAdmin || hasManagerAccess;

  const switchRole = (newRole) => {
    if (newRole === "ADMIN" && !hasAdminAccess) {
      alert("Access Denied: Only administrators or authorized department managers can access this view.");
      return;
    }

    setRole(newRole);
    localStorage.setItem("digitech_erp_role", newRole);
  };

  const switchEmployeeUser = (employeeId) => {
    // Admin / Super Admin can preview specific employees
    if (isAdminRole(currentUser?.role)) {
      const selected = employees.find((e) => e.id === employeeId);
      if (selected) {
        setCurrentUser(selected);
      }
    }
  };

  const updateUserProfile = (updatedData) => {
    setCurrentUser((prev) => ({ ...prev, ...updatedData }));
    setEmployees((prev) =>
      prev.map((emp) => (emp.id === currentUser?.id ? { ...emp, ...updatedData } : emp))
    );
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        setCurrentUser,
        employees,
        departments,
        locations,
        refreshUsers,
        refreshDepartments,
        refreshLocations,
        role,
        isAdmin: hasAdminAccess && role === "ADMIN",
        isSuperAdmin,
        isRealAdmin,
        hasManagerAccess,
        hasAdminAccess,
        permissions,
        can: permissions.can,
        canAccessRoute: permissions.canAccessRoute,
        canAccessEmployee: permissions.canAccessEmployee,
        isAuthorized,
        authError,
        switchRole,
        switchEmployeeUser,
        updateUserProfile,
        isLoading,
        clerkUser,
        isClerkSignedIn,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
