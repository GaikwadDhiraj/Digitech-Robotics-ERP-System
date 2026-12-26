"use client";

import React, { useState, useEffect } from "react";
import Header from "./Header";
import Sidebar from "./Sidebar";
import AccessDenied from "./AccessDenied";
import { useAuth } from "@/context/AuthContext";
import { useBackHandler } from "@/lib/mobileBackHistory";
import { usePathname } from "next/navigation";
import { Loader2 } from "lucide-react";

export default function DashboardShell({ children }) {
  const { isLoading, isAuthorized, authError, isSuperAdmin, canAccessRoute } = useAuth();
  const pathname = usePathname();
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);

  useBackHandler(isMobileNavOpen, () => setIsMobileNavOpen(false));

  useEffect(() => {
    setIsMobileNavOpen(false);
  }, [pathname]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 text-slate-300 gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-rose-500" />
        <div className="text-sm font-medium tracking-wide">
          Verifying Digitech ERP Authorization...
        </div>
      </div>
    );
  }

  // If user is not authorized in DB (i.e. email not registered by Admin)
  if (authError || !isAuthorized) {
    return <AccessDenied message={authError} />;
  }

  // If a user without permission tries to access an /admin route directly
  if (pathname?.startsWith("/admin") && !isSuperAdmin && !canAccessRoute(pathname)) {
    return (
      <AccessDenied message="Access Denied: You do not have permission to access this administrative console. Contact your Administrator to grant department permissions if needed." />
    );
  }

  return (
    <div className="h-dvh w-full max-w-full flex flex-col bg-slate-50 text-slate-900 font-sans antialiased overflow-hidden overflow-x-hidden">
      <Header onToggleMobileMenu={() => setIsMobileNavOpen((prev) => !prev)} />
      <div className="flex-1 flex min-w-0 w-full overflow-hidden relative">
        <Sidebar
          isMobileOpen={isMobileNavOpen}
          onCloseMobile={() => setIsMobileNavOpen(false)}
        />
        <main className="flex-1 min-w-0 w-full h-full overflow-y-auto overflow-x-hidden p-3.5 sm:p-5 md:p-6 lg:p-8">
          <div className="max-w-7xl mx-auto w-full min-w-0 pb-10">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
