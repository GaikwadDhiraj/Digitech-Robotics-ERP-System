"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { useBackHandler } from "@/lib/mobileBackHistory";
import {
  Bell,
  BellRing,
  CheckCheck,
  Calendar,
  CalendarCheck,
  Award,
  XCircle,
  CheckCircle,
  Clock,
  Sparkles,
  ExternalLink,
  Cake,
  AlertTriangle,
} from "lucide-react";

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function formatRelativeTime(isoStr) {
  if (!isoStr) return "";
  const diffSec = Math.floor((Date.now() - new Date(isoStr).getTime()) / 1000);
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(isoStr).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export default function NotificationBell() {
  const { currentUser } = useAuth();
  const router = useRouter();
  const dropdownRef = useRef(null);

  const [isOpen, setIsOpen] = useState(false);
  useBackHandler(isOpen, () => setIsOpen(false));
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [permission, setPermission] = useState("default");
  const [enablingPush, setEnablingPush] = useState(false);
  const [dismissedPushBanner, setDismissedPushBanner] = useState(true);

  // Sync unread badge onto installed PWA logo / taskbar icon & window title
  const syncAppBadge = useCallback((count) => {
    if (typeof window === "undefined") return;

    // 1. Update Document Title counter
    const baseTitle = "Digitech ERP System";
    document.title = count > 0 ? `(${count}) ${baseTitle}` : baseTitle;

    // 2. Update OS App Logo Badge via Badging API (Windows, macOS, Android, iOS PWA)
    try {
      if ("setAppBadge" in navigator) {
        if (count > 0) {
          navigator.setAppBadge(count).catch(() => {});
        } else if ("clearAppBadge" in navigator) {
          navigator.clearAppBadge().catch(() => {});
        }
      }
      if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({
          type: count > 0 ? "SET_BADGE" : "CLEAR_BADGE",
          count,
        });
      }
    } catch (e) {
      // Badging API not supported on this browser
    }
  }, []);

  // Show native OS / installed-app notification for newly received alerts
  const showDeviceNotification = useCallback(async (notif) => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;

    const options = {
      body: notif.message,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: notif.dedupeKey || notif.id,
      renotify: true,
      data: { url: notif.link || "/" },
    };

    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.ready;
        if (reg?.showNotification) {
          await reg.showNotification(notif.title, options);
          return;
        }
      }
      new Notification(notif.title, options);
    } catch (e) {
      // Ignore if blocked by OS focus assist
    }
  }, []);

  // Register PushSubscription with backend VAPID key
  const registerPushSubscription = useCallback(async (userId) => {
    if (
      typeof window === "undefined" ||
      !userId ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      Notification.permission !== "granted"
    ) {
      return false;
    }

    try {
      const reg = await navigator.serviceWorker.ready;
      const keyRes = await fetch("/api/notifications/subscribe");
      const keyData = await keyRes.json();
      if (!keyData?.success || !keyData?.publicKey) return false;

      const appServerKey = urlBase64ToUint8Array(keyData.publicKey);
      let sub = await reg.pushManager.getSubscription();

      // Re-subscribe cleanly if VAPID key changed since this device last subscribed
      if (sub?.options?.applicationServerKey) {
        const existingKey = new Uint8Array(sub.options.applicationServerKey);
        const keyMismatch =
          existingKey.length !== appServerKey.length ||
          existingKey.some((byte, idx) => byte !== appServerKey[idx]);
        if (keyMismatch) {
          await sub.unsubscribe().catch(() => {});
          sub = null;
        }
      }

      if (!sub) {
        try {
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: appServerKey,
          });
        } catch (subErr) {
          if (subErr?.name === "InvalidStateError") {
            const stale = await reg.pushManager.getSubscription().catch(() => null);
            if (stale) await stale.unsubscribe().catch(() => {});
            sub = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: appServerKey,
            });
          } else {
            throw subErr;
          }
        }
      }

      await fetch("/api/notifications/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId,
          subscription: sub.toJSON(),
        }),
      });
      return true;
    } catch (err) {
      console.warn("Push subscription setup skipped:", err.message);
      return false;
    }
  }, []);

  // Fetch notifications from server
  const fetchNotifications = useCallback(async () => {
    if (!currentUser?.id) return;
    try {
      const res = await fetch(`/api/notifications?userId=${encodeURIComponent(currentUser.id)}`);
      const result = await res.json();
      if (!result?.success || !result?.data) return;

      const list = result.data.notifications || [];
      const count = result.data.unreadCount || 0;
      setNotifications(list);
      setUnreadCount(count);
      syncAppBadge(count);

      // Fire native OS notifications only for unseen unread alerts
      const storageKey = `digitech_last_notif_seen_${currentUser.id}`;
      const lastSeenIso = localStorage.getItem(storageKey);

      if (!lastSeenIso) {
        // First initialization: alert on today's holiday reminder if unread, otherwise record baseline
        const latestHoliday = list.find(
          (n) => !n.isRead && n.type === "HOLIDAY_REMINDER"
        );
        if (latestHoliday) {
          showDeviceNotification(latestHoliday);
        }
        const newestTime = list[0]?.createdAt || new Date().toISOString();
        localStorage.setItem(storageKey, newestTime);
      } else {
        const freshUnread = list.filter(
          (n) => !n.isRead && new Date(n.createdAt).getTime() > new Date(lastSeenIso).getTime()
        );
        if (freshUnread.length > 0) {
          for (const item of freshUnread.slice(0, 3)) {
            showDeviceNotification(item);
          }
          localStorage.setItem(storageKey, freshUnread[0].createdAt);
        }
      }
    } catch (err) {
      // Silent retry on next poll
    }
  }, [currentUser?.id, syncAppBadge, showDeviceNotification]);

  // Check notification permission & ensure push subscription when already granted
  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    setPermission(Notification.permission);
    const dismissed = localStorage.getItem("digitech_push_prompt_dismissed") === "1";
    setDismissedPushBanner(dismissed);
    if (Notification.permission === "granted" && currentUser?.id) {
      registerPushSubscription(currentUser.id);
    }
  }, [currentUser?.id, registerPushSubscription]);

  // Poll notifications & listen for focus / visibility changes
  useEffect(() => {
    if (!currentUser?.id) return;
    fetchNotifications();

    const interval = setInterval(fetchNotifications, 20000);
    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        fetchNotifications();
      }
    };

    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [currentUser?.id, fetchNotifications]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleEnableDeviceAlerts = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      alert("Notifications are not supported in this browser.");
      return;
    }

    setEnablingPush(true);
    try {
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== "default") {
        setDismissedPushBanner(true);
      }
      if (perm === "granted" && currentUser?.id) {
        await registerPushSubscription(currentUser.id);
        await showDeviceNotification({
          id: "test-enabled",
          title: "Digitech ERP Alerts Enabled",
          message: "You will now receive Leave, Comp Off, and Holiday reminders on this device.",
          link: "/",
        });
      }
    } finally {
      setEnablingPush(false);
    }
  };

  const handleNotificationClick = async (notif) => {
    if (!notif.isRead && currentUser?.id) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n))
      );
      const nextCount = Math.max(0, unreadCount - 1);
      setUnreadCount(nextCount);
      syncAppBadge(nextCount);

      fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: notif.id, userId: currentUser.id }),
      }).catch(() => {});
    }

    setIsOpen(false);
    if (notif.link) {
      window.dispatchEvent(new CustomEvent("digitech-navigate", { detail: notif.link }));
      router.push(notif.link);
    }
  };

  const handleMarkAllRead = async () => {
    if (!currentUser?.id || unreadCount === 0) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
    syncAppBadge(0);

    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAll: true, userId: currentUser.id }),
    }).catch(() => {});
  };

  const getTypeVisual = (type) => {
    switch (type) {
      case "LEAVE_APPROVED":
        return {
          icon: <CheckCircle className="w-4 h-4 text-emerald-600" />,
          bg: "bg-emerald-50 border-emerald-200",
        };
      case "LEAVE_REJECTED":
        return {
          icon: <XCircle className="w-4 h-4 text-rose-600" />,
          bg: "bg-rose-50 border-rose-200",
        };
      case "LEAVE_SUBMITTED":
        return {
          icon: <CalendarCheck className="w-4 h-4 text-amber-600" />,
          bg: "bg-amber-50 border-amber-200",
        };
      case "COMPOFF_APPROVED":
        return {
          icon: <Award className="w-4 h-4 text-teal-600" />,
          bg: "bg-teal-50 border-teal-200",
        };
      case "COMPOFF_REJECTED":
        return {
          icon: <XCircle className="w-4 h-4 text-rose-600" />,
          bg: "bg-rose-50 border-rose-200",
        };
      case "COMPOFF_SUBMITTED":
        return {
          icon: <Clock className="w-4 h-4 text-indigo-600" />,
          bg: "bg-indigo-50 border-indigo-200",
        };
      case "HOLIDAY_REMINDER":
        return {
          icon: <Sparkles className="w-4 h-4 text-rose-700" />,
          bg: "bg-rose-50 border-rose-200",
        };
      case "BIRTHDAY_REMINDER":
        return {
          icon: <Cake className="w-4 h-4 text-pink-600" />,
          bg: "bg-pink-50 border-pink-200",
        };
      case "LATE_WARNING":
        return {
          icon: <AlertTriangle className="w-4 h-4 text-amber-600" />,
          bg: "bg-amber-50 border-amber-200",
        };
      case "LATE_ABSENT":
        return {
          icon: <XCircle className="w-4 h-4 text-rose-700" />,
          bg: "bg-rose-50 border-rose-300",
        };
      case "OFFICE_WORK_SUBMITTED":
        return {
          icon: <Clock className="w-4 h-4 text-indigo-600" />,
          bg: "bg-indigo-50 border-indigo-200",
        };
      case "OFFICE_WORK_APPROVED":
        return {
          icon: <CheckCircle className="w-4 h-4 text-emerald-600" />,
          bg: "bg-emerald-50 border-emerald-200",
        };
      case "OFFICE_WORK_REJECTED":
        return {
          icon: <XCircle className="w-4 h-4 text-rose-600" />,
          bg: "bg-rose-50 border-rose-200",
        };
      default:
        return {
          icon: <Calendar className="w-4 h-4 text-slate-600" />,
          bg: "bg-slate-50 border-slate-200",
        };
    }
  };

  if (!currentUser?.id) return null;

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Notification Bell Button with Unread Counter */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="relative p-2 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-800 border border-slate-200/80 transition cursor-pointer"
        aria-label={`Notifications (${unreadCount} unread)`}
        title="Notifications"
      >
        {unreadCount > 0 ? (
          <BellRing className="w-4 h-4 sm:w-5 sm:h-5 text-rose-700 animate-pulse" />
        ) : (
          <Bell className="w-4 h-4 sm:w-5 sm:h-5" />
        )}

        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-md ring-2 ring-white">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown Notification Center */}
      {isOpen && (
        <div className="fixed inset-x-3 top-16 sm:inset-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96 bg-white rounded-2xl border border-slate-200 shadow-2xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
          {/* Header */}
          <div className="px-4 py-3 bg-gradient-to-r from-[#7a1228] to-[#991b36] text-white flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-rose-200" />
              <span className="font-bold text-sm">Notifications</span>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-white/20 text-[10px] font-bold">
                  {unreadCount} new
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="flex items-center gap-1 text-[11px] font-semibold text-rose-100 hover:text-white bg-white/10 hover:bg-white/20 px-2.5 py-1 rounded-lg transition cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          {/* Push Notification Permission Banner */}
          {permission === "default" && (
            <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200/80 flex items-center justify-between gap-2">
              <div className="text-[11px] text-amber-900 leading-snug">
                <strong className="block">Get mobile &amp; desktop alerts</strong>
                Receive Leave, Comp Off &amp; Holiday alerts on this device.
              </div>
              <button
                type="button"
                onClick={handleEnableDeviceAlerts}
                disabled={enablingPush}
                className="shrink-0 px-3 py-1.5 rounded-lg bg-[#7a1228] hover:bg-[#650e20] text-white text-[11px] font-bold transition cursor-pointer disabled:opacity-60"
              >
                {enablingPush ? "Enabling..." : "Enable Alerts"}
              </button>
            </div>
          )}

          {permission === "granted" && (
            <div className="px-4 py-1.5 bg-emerald-50/70 border-b border-emerald-100 flex items-center justify-between text-[10px] font-semibold text-emerald-800">
              <span className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                Device &amp; App Icon Badge Alerts Active
              </span>
              {unreadCount > 0 && <span>Badge: {unreadCount}</span>}
            </div>
          )}

          {/* Notification List */}
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {notifications.length === 0 ? (
              <div className="py-10 px-4 text-center text-slate-400">
                <Bell className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                <p className="text-xs font-semibold text-slate-500">No notifications yet</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Leave, Comp Off, and Holiday alerts will appear here.
                </p>
              </div>
            ) : (
              notifications.map((notif) => {
                const visual = getTypeVisual(notif.type);
                return (
                  <button
                    key={notif.id}
                    type="button"
                    onClick={() => handleNotificationClick(notif)}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 transition cursor-pointer ${
                      notif.isRead
                        ? "bg-white hover:bg-slate-50"
                        : "bg-rose-50/40 hover:bg-rose-50/80"
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${visual.bg}`}
                    >
                      {visual.icon}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs truncate ${
                            notif.isRead ? "font-semibold text-slate-800" : "font-extrabold text-slate-950"
                          }`}
                        >
                          {notif.title}
                        </span>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {formatRelativeTime(notif.createdAt)}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed line-clamp-2">
                        {notif.message}
                      </p>
                      <div className="flex items-center justify-between mt-1">
                        {!notif.isRead ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-600"></span>
                            Unread
                          </span>
                        ) : (
                          <span />
                        )}
                        {notif.link && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-slate-400">
                            View <ExternalLink className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* 1-Tap Floating Mobile / Desktop Push Prompt (when permission is not yet decided) */}
      {permission === "default" && !dismissedPushBanner && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:max-w-sm z-40 bg-slate-950 text-white rounded-2xl border border-rose-500/30 shadow-2xl p-3.5 flex items-center gap-3 animate-in fade-in slide-in-from-bottom-4">
          <div className="w-9 h-9 rounded-xl bg-rose-700/30 border border-rose-500/40 text-rose-300 flex items-center justify-center shrink-0">
            <BellRing className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-bold">Enable App Notifications</div>
            <p className="text-[11px] text-slate-300 leading-snug">
              Get Leave, Comp Off &amp; Holiday alerts directly on your phone.
            </p>
          </div>
          <button
            type="button"
            onClick={handleEnableDeviceAlerts}
            disabled={enablingPush}
            className="px-3 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-600 text-white text-[11px] font-bold shrink-0 transition cursor-pointer disabled:opacity-60"
          >
            {enablingPush ? "..." : "Allow"}
          </button>
          <button
            type="button"
            onClick={() => {
              setDismissedPushBanner(true);
              if (typeof window !== "undefined") {
                localStorage.setItem("digitech_push_prompt_dismissed", "1");
              }
            }}
            aria-label="Dismiss notification prompt"
            className="p-1 text-slate-400 hover:text-white transition cursor-pointer shrink-0"
          >
            <XCircle className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
