import * as webpushPkg from "web-push";
import { prisma } from "./prisma.js";
import { sendNotificationEmail } from "./mailer.js";
import { isAdminRole } from "./permissions.js";

const webpush = webpushPkg.default?.setVapidDetails ? webpushPkg.default : webpushPkg;

const globalMemory = globalThis;
if (!globalMemory.__ERP_NOTIFICATIONS__) {
  globalMemory.__ERP_NOTIFICATIONS__ = [];
}
if (!globalMemory.__ERP_PUSH_SUBS__) {
  globalMemory.__ERP_PUSH_SUBS__ = [];
}

let vapidConfigured = false;
let cachedVapidKeys = null;
let lastHolidayCheckIstDate = null;
let lastBirthdayCheckIstDate = null;

function isDbConfigured() {
  const url = process.env.DATABASE_URL;
  return Boolean(url && !url.includes("YOUR_PASSWORD") && !url.includes("ep-sample-pooler"));
}

async function isPrismaReady() {
  if (!isDbConfigured()) return false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

export function getIstDateStrings() {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const todayStr = fmt.format(now);
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const tomorrowStr = fmt.format(tomorrow);
  return { todayStr, tomorrowStr, tomorrowDateObj: tomorrow };
}

function getVapidContactEmail() {
  const smtpUser = String(process.env.SMTP_USER || "").trim();
  if (smtpUser && smtpUser.includes("@") && !smtpUser.toLowerCase().includes("your-")) {
    return `mailto:${smtpUser}`;
  }
  return "mailto:notifications@digitechrobotics.com";
}

export async function getOrCreateVapidKeys() {
  if (cachedVapidKeys) {
    if (!vapidConfigured) {
      webpush.setVapidDetails(
        getVapidContactEmail(),
        cachedVapidKeys.publicKey,
        cachedVapidKeys.privateKey
      );
      vapidConfigured = true;
    }
    return cachedVapidKeys;
  }

  // 1. Check environment variables first
  if (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    cachedVapidKeys = {
      publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
      privateKey: process.env.VAPID_PRIVATE_KEY,
    };
    webpush.setVapidDetails(
      getVapidContactEmail(),
      cachedVapidKeys.publicKey,
      cachedVapidKeys.privateKey
    );
    vapidConfigured = true;
    return cachedVapidKeys;
  }

  // 2. Load or generate and persist in Neon DB (AppSetting)
  if (await isPrismaReady()) {
    try {
      const existing = await prisma.appSetting.findUnique({
        where: { key: "VAPID_KEYS" },
      });
      if (existing?.value) {
        const parsed = JSON.parse(existing.value);
        if (parsed.publicKey && parsed.privateKey) {
          cachedVapidKeys = parsed;
          webpush.setVapidDetails(
            getVapidContactEmail(),
            cachedVapidKeys.publicKey,
            cachedVapidKeys.privateKey
          );
          vapidConfigured = true;
          return cachedVapidKeys;
        }
      }

      const generated = webpush.generateVAPIDKeys();
      await prisma.appSetting.upsert({
        where: { key: "VAPID_KEYS" },
        update: { value: JSON.stringify(generated) },
        create: { key: "VAPID_KEYS", value: JSON.stringify(generated) },
      });
      cachedVapidKeys = generated;
      webpush.setVapidDetails(
        getVapidContactEmail(),
        cachedVapidKeys.publicKey,
        cachedVapidKeys.privateKey
      );
      vapidConfigured = true;
      return cachedVapidKeys;
    } catch (err) {
      console.warn("VAPID DB setup fallback:", err.message);
    }
  }

  // 3. In-memory fallback
  if (!globalMemory.__ERP_VAPID_KEYS__) {
    globalMemory.__ERP_VAPID_KEYS__ = webpush.generateVAPIDKeys();
  }
  cachedVapidKeys = globalMemory.__ERP_VAPID_KEYS__;
  webpush.setVapidDetails(
    getVapidContactEmail(),
    cachedVapidKeys.publicKey,
    cachedVapidKeys.privateKey
  );
  vapidConfigured = true;
  return cachedVapidKeys;
}

export async function getUnreadCount(userId) {
  if (!userId) return 0;
  if (await isPrismaReady()) {
    try {
      return await prisma.notification.count({
        where: { userId, isRead: false },
      });
    } catch (err) {
      console.warn("getUnreadCount fallback:", err.message);
    }
  }
  return (globalMemory.__ERP_NOTIFICATIONS__ || []).filter(
    (n) => n.userId === userId && !n.isRead
  ).length;
}

export async function sendPushToUser(userId, payload) {
  try {
    await getOrCreateVapidKeys();
    const unreadCount = await getUnreadCount(userId);
    const fullPayload = JSON.stringify({
      ...payload,
      unreadCount,
    });

    let subs = [];
    if (await isPrismaReady()) {
      subs = await prisma.pushSubscription.findMany({ where: { userId } });
    } else {
      subs = (globalMemory.__ERP_PUSH_SUBS__ || []).filter((s) => s.userId === userId);
    }

    if (!subs.length) return;

    await Promise.allSettled(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            fullPayload,
            {
              TTL: 86400,
              headers: {
                Urgency: "high",
              },
            }
          );
        } catch (err) {
          // Remove expired/unsubscribed endpoints (404 / 410)
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            if (await isPrismaReady()) {
              await prisma.pushSubscription
                .delete({ where: { endpoint: sub.endpoint } })
                .catch(() => {});
            } else {
              globalMemory.__ERP_PUSH_SUBS__ = (globalMemory.__ERP_PUSH_SUBS__ || []).filter(
                (s) => s.endpoint !== sub.endpoint
              );
            }
          }
        }
      })
    );
  } catch (err) {
    console.warn("sendPushToUser warning:", err.message);
  }
}

export async function notifyUser({
  userId,
  title,
  message,
  type = "INFO",
  link = "/",
  dedupeKey = null,
  skipEmail = false,
  recipientEmail = null,
  recipientName = "",
}) {
  if (!userId || !title || !message) return null;

  if (await isPrismaReady()) {
    try {
      if (dedupeKey) {
        const existing = await prisma.notification.findUnique({
          where: {
            userId_dedupeKey: { userId, dedupeKey },
          },
        });
        if (existing) {
          return { ...existing, _deduped: true };
        }
      }

      const created = await prisma.notification.create({
        data: {
          userId,
          title,
          message,
          type,
          link,
          dedupeKey,
          isRead: false,
        },
      });

      const resolveOfficialRecipient = async () => {
        if (skipEmail) return;
        let officialEmail = recipientEmail;
        let targetName = recipientName;
        if (!officialEmail) {
          const recipient = await prisma.user
            .findUnique({
              where: { id: userId },
              select: { email: true, name: true },
            })
            .catch(() => null);
          officialEmail = recipient?.email || "";
          if (!targetName) targetName = recipient?.name || "";
        }
        if (officialEmail && officialEmail.includes("@")) {
          await sendNotificationEmail({
            to: officialEmail,
            recipientName: targetName,
            title,
            message,
            type,
            link,
          }).catch(() => {});
        }
      };

      // Dispatch push notification and compulsory official email at the same time
      await Promise.allSettled([
        sendPushToUser(userId, {
          id: created.id,
          title: created.title,
          body: created.message,
          type: created.type,
          link: created.link || "/",
          tag: dedupeKey || created.id,
        }),
        resolveOfficialRecipient(),
      ]);

      return {
        ...created,
        createdAt: created.createdAt.toISOString(),
      };
    } catch (err) {
      // Handle race condition on unique dedupeKey gracefully
      if (err?.code === "P2002" && dedupeKey) {
        return null;
      }
      console.warn("Prisma notifyUser fallback:", err.message);
    }
  }

  // In-memory fallback
  if (dedupeKey) {
    const exists = globalMemory.__ERP_NOTIFICATIONS__.find(
      (n) => n.userId === userId && n.dedupeKey === dedupeKey
    );
    if (exists) return { ...exists, _deduped: true };
  }

  const item = {
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    userId,
    title,
    message,
    type,
    link,
    dedupeKey,
    isRead: false,
    createdAt: new Date().toISOString(),
  };
  globalMemory.__ERP_NOTIFICATIONS__.unshift(item);

  if (!skipEmail) {
    const memUser = (globalMemory.__ERP_EMPLOYEES__ || []).find((e) => e.id === userId);
    const officialEmail = recipientEmail || memUser?.email;
    const targetName = recipientName || memUser?.name || "";
    if (officialEmail && officialEmail.includes("@")) {
      await sendNotificationEmail({
        to: officialEmail,
        recipientName: targetName,
        title,
        message,
        type,
        link,
      }).catch(() => {});
    }
  }

  return item;
}

export async function notifyAdmins({
  title,
  message,
  type = "INFO",
  link = "/admin/leaves",
  dedupeKey = null,
  skipEmail = false,
}) {
  let admins = [];
  if (await isPrismaReady()) {
    try {
      admins = await prisma.user.findMany({
        where: { role: { in: ["ADMIN", "SUPER_ADMIN"] }, status: "ACTIVE" },
        select: { id: true, email: true, name: true },
      });
    } catch (err) {
      console.warn("notifyAdmins query fallback:", err.message);
    }
  } else {
    admins = (globalMemory.__ERP_EMPLOYEES__ || []).filter(
      (e) => isAdminRole(e.role) && e.status === "ACTIVE"
    );
  }

  const results = await Promise.allSettled(
    admins.map((admin) =>
      notifyUser({
        userId: admin.id,
        title,
        message,
        type,
        link,
        dedupeKey,
        skipEmail: true,
      })
    )
  );

  const hasNewNotification = results.some(
    (r) => r.status === "fulfilled" && r.value && !r.value._deduped
  );

  if (!skipEmail && hasNewNotification) {
    const recipientSet = new Set(
      admins
        .map((a) => String(a.email || "").trim().toLowerCase())
        .filter((e) => e.includes("@"))
    );
    const recipients = Array.from(recipientSet);
    if (recipients.length > 0) {
      await sendNotificationEmail({
        to: recipients,
        recipientName: "Administrator",
        title,
        message,
        type,
        link,
      }).catch(() => {});
    }
  }

  return results.length;
}

export async function ensureTomorrowHolidayNotifications(getHolidaysFn, force = false) {
  const { todayStr, tomorrowStr } = getIstDateStrings();
  if (!force && lastHolidayCheckIstDate === todayStr) {
    return;
  }
  lastHolidayCheckIstDate = todayStr;

  try {
    const tomorrowYear = parseInt(tomorrowStr.slice(0, 4), 10);
    const holidays = await getHolidaysFn(tomorrowYear);
    const tomorrowHolidays = (holidays || []).filter(
      (h) => h.date === tomorrowStr && !h.isWorkingDay
    );

    if (tomorrowHolidays.length === 0) return;

    // Fetch all active users (Employees & Admins) including official emails
    let users = [];
    if (await isPrismaReady()) {
      users = await prisma.user.findMany({
        where: { status: "ACTIVE" },
        select: { id: true, role: true, email: true, name: true },
      });
    } else {
      users = (globalMemory.__ERP_EMPLOYEES__ || []).filter((e) => e.status === "ACTIVE");
    }

    const formattedTomorrow = new Date(`${tomorrowStr}T00:00:00+05:30`).toLocaleDateString("en-IN", {
      weekday: "long",
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    });

    for (const h of tomorrowHolidays) {
      const dedupeKey = `HOLIDAY_${tomorrowStr}_${(h.name || "HOLIDAY").slice(0, 30)}`;
      const title = `Holiday Tomorrow: ${h.name}`;
      const message = `Reminder: Tomorrow (${formattedTomorrow}) is a declared ${String(h.type || "PUBLIC").toLowerCase()} holiday for ${h.name}.`;

      await Promise.allSettled(
        users.map((u) =>
          notifyUser({
            userId: u.id,
            recipientEmail: u.email,
            recipientName: u.name,
            title,
            message,
            type: "HOLIDAY_REMINDER",
            link: isAdminRole(u.role) ? "/admin/leaves?tab=calendar" : "/employee/calendar",
            dedupeKey,
          })
        )
      );
    }
  } catch (err) {
    console.warn("ensureTomorrowHolidayNotifications warning:", err.message);
  }
}

export function getBirthdayMmDd(dobValue) {
  if (!dobValue) return null;
  if (typeof dobValue === "string") {
    const trimmed = dobValue.trim();
    const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) return `${isoMatch[2]}-${isoMatch[3]}`;
  }
  const dt = new Date(dobValue);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString().slice(5, 10);
}

export function findTomorrowBirthdayCelebrants(users, tomorrowStr) {
  if (!Array.isArray(users) || !tomorrowStr) return [];
  const tomorrowMmDd = tomorrowStr.slice(5, 10);
  const tomorrowYear = parseInt(tomorrowStr.slice(0, 4), 10);
  const isLeapYear =
    (tomorrowYear % 4 === 0 && tomorrowYear % 100 !== 0) || tomorrowYear % 400 === 0;

  return users.filter((u) => {
    const mmDd = getBirthdayMmDd(u.dob);
    if (!mmDd) return false;
    if (mmDd === tomorrowMmDd) return true;
    if (!isLeapYear && tomorrowMmDd === "03-01" && mmDd === "02-29") return true;
    return false;
  });
}

export async function ensureTomorrowBirthdayNotifications(force = false) {
  const { todayStr, tomorrowStr } = getIstDateStrings();
  if (!force && lastBirthdayCheckIstDate === todayStr) {
    return;
  }
  lastBirthdayCheckIstDate = todayStr;

  try {
    let users = [];
    if (await isPrismaReady()) {
      users = await prisma.user.findMany({
        where: { status: "ACTIVE" },
        select: {
          id: true,
          role: true,
          email: true,
          name: true,
          employeeId: true,
          department: true,
          dob: true,
        },
      });
    } else {
      users = (globalMemory.__ERP_EMPLOYEES__ || []).filter((e) => e.status === "ACTIVE");
    }

    if (!users || users.length <= 1) return;

    const birthdayUsers = findTomorrowBirthdayCelebrants(users, tomorrowStr);

    if (birthdayUsers.length === 0) return;

    const formattedTomorrow = new Date(`${tomorrowStr}T00:00:00+05:30`).toLocaleDateString("en-IN", {
      weekday: "long",
      day: "numeric",
      month: "short",
      timeZone: "Asia/Kolkata",
    });

    for (const bUser of birthdayUsers) {
      const dedupeKey = `BDAY_${tomorrowStr}_${bUser.id}`;
      const deptSuffix = bUser.department ? ` (${bUser.department})` : "";
      const title = `Birthday Tomorrow: ${bUser.name}`;
      const message = `Reminder: Tomorrow (${formattedTomorrow}) is ${bUser.name}${deptSuffix}'s birthday! Don't forget to send your wishes.`;

      const recipients = users.filter((u) => u.id !== bUser.id);
      await Promise.allSettled(
        recipients.map((u) =>
          notifyUser({
            userId: u.id,
            recipientEmail: u.email,
            recipientName: u.name,
            title,
            message,
            type: "BIRTHDAY_REMINDER",
            link: isAdminRole(u.role) ? "/admin/employees" : "/employee/dashboard",
            dedupeKey,
          })
        )
      );
    }
  } catch (err) {
    console.warn("ensureTomorrowBirthdayNotifications warning:", err.message);
  }
}

export async function getUserNotifications(userId, limit = 40) {
  if (!userId) return { notifications: [], unreadCount: 0 };

  if (await isPrismaReady()) {
    try {
      const [rows, unreadCount] = await Promise.all([
        prisma.notification.findMany({
          where: { userId },
          orderBy: { createdAt: "desc" },
          take: limit,
        }),
        prisma.notification.count({
          where: { userId, isRead: false },
        }),
      ]);

      return {
        notifications: rows.map((r) => ({
          ...r,
          createdAt: r.createdAt.toISOString(),
        })),
        unreadCount,
      };
    } catch (err) {
      console.warn("getUserNotifications fallback:", err.message);
    }
  }

  const all = (globalMemory.__ERP_NOTIFICATIONS__ || []).filter((n) => n.userId === userId);
  return {
    notifications: all.slice(0, limit),
    unreadCount: all.filter((n) => !n.isRead).length,
  };
}

export async function markNotificationRead(id, userId) {
  if (await isPrismaReady()) {
    try {
      await prisma.notification.updateMany({
        where: { id, userId },
        data: { isRead: true },
      });
      return await getUnreadCount(userId);
    } catch (err) {
      console.warn("markNotificationRead fallback:", err.message);
    }
  }

  (globalMemory.__ERP_NOTIFICATIONS__ || []).forEach((n) => {
    if (n.id === id && n.userId === userId) n.isRead = true;
  });
  return await getUnreadCount(userId);
}

export async function markAllNotificationsRead(userId) {
  if (await isPrismaReady()) {
    try {
      await prisma.notification.updateMany({
        where: { userId, isRead: false },
        data: { isRead: true },
      });
      return 0;
    } catch (err) {
      console.warn("markAllNotificationsRead fallback:", err.message);
    }
  }

  (globalMemory.__ERP_NOTIFICATIONS__ || []).forEach((n) => {
    if (n.userId === userId) n.isRead = true;
  });
  return 0;
}

export async function savePushSubscription(userId, subscription) {
  if (!userId || !subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
    throw new Error("Invalid push subscription payload.");
  }

  if (await isPrismaReady()) {
    return await prisma.pushSubscription.upsert({
      where: { endpoint: subscription.endpoint },
      update: {
        userId,
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
      },
      create: {
        userId,
        endpoint: subscription.endpoint,
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
      },
    });
  }

  const idx = globalMemory.__ERP_PUSH_SUBS__.findIndex(
    (s) => s.endpoint === subscription.endpoint
  );
  const entry = {
    id: `sub-${Date.now()}`,
    userId,
    endpoint: subscription.endpoint,
    p256dh: subscription.keys.p256dh,
    auth: subscription.keys.auth,
  };
  if (idx !== -1) globalMemory.__ERP_PUSH_SUBS__[idx] = entry;
  else globalMemory.__ERP_PUSH_SUBS__.push(entry);
  return entry;
}

export async function removePushSubscription(endpoint) {
  if (!endpoint) return;
  if (await isPrismaReady()) {
    await prisma.pushSubscription.deleteMany({ where: { endpoint } }).catch(() => {});
  } else {
    globalMemory.__ERP_PUSH_SUBS__ = (globalMemory.__ERP_PUSH_SUBS__ || []).filter(
      (s) => s.endpoint !== endpoint
    );
  }
}
