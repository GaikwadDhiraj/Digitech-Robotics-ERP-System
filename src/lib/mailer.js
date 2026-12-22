import nodemailer from "nodemailer";

const DEFAULT_ERP_URL = process.env.NEXT_PUBLIC_ERP_URL || "https://erp.digitechrobotics.com";

function isPlaceholderCredential(val) {
  const s = String(val || "").trim().toLowerCase();
  return (
    !s ||
    s.startsWith("your-") ||
    s.includes("your-official-email") ||
    s.includes("your-smtp-or-app-password") ||
    s.includes("example.com")
  );
}

function getMailerConfig() {
  const rawUser = process.env.SMTP_USER || process.env.EMAIL_USER || "";
  const rawPass = process.env.SMTP_PASS || process.env.EMAIL_PASS || "";
  const user = isPlaceholderCredential(rawUser) ? "" : rawUser.trim();
  const pass = isPlaceholderCredential(rawPass) ? "" : rawPass;
  const host = process.env.SMTP_HOST || (user ? "smtp.gmail.com" : "");
  const port = parseInt(process.env.SMTP_PORT || "465", 10);
  const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465;
  const rawFrom = process.env.SMTP_FROM || "";
  const from =
    rawFrom && !isPlaceholderCredential(rawFrom)
      ? rawFrom
      : user
      ? `"Digitech Robotics ERP" <${user}>`
      : "noreply@digitechrobotics.com";

  return { user, pass, host, port, secure, from };
}

let cachedPool = null;
let cachedPoolKey = "";

function createTransporter() {
  const cfg = getMailerConfig();
  if (!cfg.host || !cfg.user || !cfg.pass) {
    return null;
  }
  const key = `${cfg.host}:${cfg.port}:${cfg.secure}:${cfg.user}`;
  if (!cachedPool || cachedPoolKey !== key) {
    cachedPool = nodemailer.createTransport({
      pool: true,
      maxConnections: 5,
      maxMessages: 100,
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      auth: {
        user: cfg.user,
        pass: cfg.pass,
      },
    });
    cachedPoolKey = key;
  }
  return {
    cfg,
    transporter: cachedPool,
  };
}

function normalizeEmailList(to) {
  const list = Array.isArray(to) ? to : typeof to === "string" ? to.split(",") : [];
  return Array.from(
    new Set(
      list
        .map((e) => String(e || "").trim().toLowerCase())
        .filter((e) => e.includes("@"))
    )
  );
}

export async function sendErpEmail({ to, subject, html, text }) {
  const recipientList = normalizeEmailList(to);
  if (recipientList.length === 0) {
    return { sent: false, reason: "NO_VALID_RECIPIENT" };
  }
  const recipients = recipientList.join(", ");

  const setup = createTransporter();
  if (!setup) {
    console.warn(
      `[ERP Mailer] Email skipped ("${subject}" -> ${recipients}): Set SMTP_USER and SMTP_PASS in .env / Vercel Environment Variables to enable outgoing emails.`
    );
    return { sent: false, reason: "SMTP_NOT_CONFIGURED" };
  }

  try {
    const info = await setup.transporter.sendMail({
      from: setup.cfg.from,
      to: recipients,
      subject,
      text: text || "",
      html,
    });
    return { sent: true, messageId: info.messageId, recipients: recipientList };
  } catch (err) {
    console.error("[ERP Mailer] Failed to send email:", err.message);
    return { sent: false, reason: err.message };
  }
}

export async function sendNewEmployeeWelcomeEmail(employee) {
  if (!employee?.email) return { sent: false, reason: "NO_EMPLOYEE_EMAIL" };

  const loginUrl = DEFAULT_ERP_URL.replace(/\/+$/, "");
  const profileUrl = `${loginUrl}/employee/profile`;
  const subject = `Welcome to Digitech Robotics ERP — Complete Your Profile (${employee.employeeId})`;

  const text = [
    `Hello ${employee.name},`,
    ``,
    `Your official account on the Digitech Robotics ERP System has been created.`,
    ``,
    `Employee ID: ${employee.employeeId}`,
    `Official Email: ${employee.email}`,
    `Designation: ${employee.designation || "Assigned Staff"}`,
    `Department: ${employee.department || "General"}`,
    `Office Location: ${employee.location || "SB Road Office"}`,
    ``,
    `Please log in using your official email at: ${loginUrl}`,
    `After signing in, please open Employee Profile (${profileUrl}) and complete your personal, KYC, address, and bank details first.`,
    ``,
    `Regards,`,
    `Digitech Robotics India Pvt. Ltd.`,
  ].join("\n");

  const html = `
    <div style="font-family:Segoe UI,Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;background:#ffffff;">
      <div style="background:linear-gradient(135deg,#881337,#0f172a);padding:24px 28px;color:#ffffff;">
        <div style="font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:#fda4af;font-weight:700;">Digitech Robotics India Pvt. Ltd.</div>
        <h2 style="margin:6px 0 0;font-size:20px;font-weight:800;">Welcome to Digitech Robotics ERP</h2>
      </div>
      <div style="padding:24px 28px;color:#1e293b;font-size:14px;line-height:1.6;">
        <p style="margin-top:0;">Hello <strong>${employee.name}</strong>,</p>
        <p>Your official ERP profile has been registered by the Administrator. Please log in with your official email and <strong>complete your employee profile first</strong> (personal contact, KYC documents, address, and bank details).</p>

        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin:18px 0;font-size:13px;">
          <div><strong>Employee ID:</strong> ${employee.employeeId}</div>
          <div><strong>Official Email:</strong> ${employee.email}</div>
          <div><strong>Designation:</strong> ${employee.designation || "Assigned Staff"}</div>
          <div><strong>Department:</strong> ${employee.department || "General"}</div>
          <div><strong>Office Location:</strong> ${employee.location || "SB Road Office"}</div>
        </div>

        <div style="margin:24px 0;">
          <a href="${loginUrl}" style="display:inline-block;background:#9f1239;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px;font-size:13px;">
            Login to erp.digitechrobotics.com
          </a>
        </div>

        <p style="font-size:12px;color:#64748b;margin-bottom:0;">
          Direct portal link: <a href="${loginUrl}" style="color:#9f1239;">${loginUrl}</a>
        </p>
      </div>
    </div>
  `;

  return sendErpEmail({
    to: employee.email,
    subject,
    text,
    html,
  });
}

export async function sendLeaveApplicationAdminEmail({ leave, employee, adminEmails = [] }) {
  const recipients = normalizeEmailList(adminEmails);
  if (recipients.length === 0) {
    return { sent: false, reason: "NO_ACTIVE_ADMIN_EMAIL" };
  }
  const erpUrl = DEFAULT_ERP_URL.replace(/\/+$/, "");
  const reviewUrl = `${erpUrl}/admin/leaves`;

  const startStr = new Date(leave.startDate).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const endStr = new Date(leave.endDate).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  const empName = employee?.name || "Employee";
  const empId = employee?.employeeId || "";
  const subject = `Leave Application: ${empName} (${empId}) — ${leave.leaveType} (${leave.daysCount} day${leave.daysCount === 1 ? "" : "s"})`;

  const text = [
    `New Leave Application Received`,
    ``,
    `Employee: ${empName} (${empId})`,
    `Official Email: ${employee?.email || "N/A"}`,
    `Department: ${employee?.department || "N/A"}`,
    `Office Location: ${employee?.location || "SB Road Office"}`,
    `Leave Type: ${leave.leaveType}`,
    `Duration: ${startStr}${startStr !== endStr ? ` to ${endStr}` : ""} (${leave.daysCount} day(s))`,
    `Reason: ${leave.reason}`,
    leave.inchargePerson ? `Incharge in Absence: ${leave.inchargePerson}` : "",
    ``,
    `Review and approve/reject at: ${reviewUrl}`,
  ]
    .filter(Boolean)
    .join("\n");

  const html = `
    <div style="font-family:Segoe UI,Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;background:#ffffff;">
      <div style="background:linear-gradient(135deg,#0f172a,#881337);padding:22px 26px;color:#ffffff;">
        <div style="font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:#fda4af;font-weight:700;">Leave Approval Action Required</div>
        <h2 style="margin:6px 0 0;font-size:19px;font-weight:800;">New Leave Application — ${empName}</h2>
      </div>
      <div style="padding:24px 26px;color:#1e293b;font-size:14px;line-height:1.6;">
        <p style="margin-top:0;"><strong>${empName}</strong> (${empId}) has submitted a leave application on Digitech Robotics ERP.</p>

        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin:16px 0;font-size:13px;">
          <div><strong>Employee:</strong> ${empName} (${empId})</div>
          <div><strong>Department &amp; Office:</strong> ${employee?.department || "N/A"} • ${employee?.location || "SB Road Office"}</div>
          <div><strong>Leave Type:</strong> ${leave.leaveType}</div>
          <div><strong>Dates:</strong> ${startStr}${startStr !== endStr ? ` to ${endStr}` : ""} (<strong>${leave.daysCount}</strong> day(s))</div>
          ${leave.inchargePerson ? `<div><strong>Incharge During Absence:</strong> ${leave.inchargePerson}</div>` : ""}
          <div style="margin-top:8px;padding-top:8px;border-top:1px solid #e2e8f0;"><strong>Reason:</strong> ${leave.reason}</div>
        </div>

        <div style="margin:22px 0;">
          <a href="${reviewUrl}" style="display:inline-block;background:#9f1239;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px;font-size:13px;">
            Review &amp; Sanction Leave
          </a>
        </div>
      </div>
    </div>
  `;

  return sendErpEmail({
    to: recipients,
    subject,
    text,
    html,
  });
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function sendNotificationEmail({
  to,
  recipientName = "",
  title,
  message,
  type = "INFO",
  link = "/",
}) {
  const recipients = normalizeEmailList(to);
  if (recipients.length === 0 || !title || !message) {
    return { sent: false, reason: "MISSING_FIELDS" };
  }

  const baseUrl = DEFAULT_ERP_URL.replace(/\/+$/, "");
  const cleanLink = link && String(link).startsWith("/") ? link : `/${link || ""}`;
  const actionUrl = `${baseUrl}${cleanLink}`;

  const isPositive = String(type).includes("APPROVED") || String(type).includes("ACTIVATED");
  const isNegative = String(type).includes("REJECTED") || String(type).includes("DEACTIVATED");
  const badgeColor = isPositive ? "#065f46" : isNegative ? "#9f1239" : "#1e293b";
  const badgeLabel = String(type || "NOTIFICATION").replace(/_/g, " ");
  const greeting = recipientName ? `Hello ${recipientName},` : "Hello,";

  const text = [
    greeting,
    ``,
    `${title}`,
    ``,
    `${message}`,
    ``,
    `Sent to Official Email: ${recipients.join(", ")}`,
    `Open ERP Portal: ${actionUrl}`,
    ``,
    `Regards,`,
    `Digitech Robotics India Pvt. Ltd.`,
  ].join("\n");

  const html = `
    <div style="font-family:Segoe UI,Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;background:#ffffff;">
      <div style="background:linear-gradient(135deg,#0f172a,#881337);padding:20px 26px;color:#ffffff;">
        <div style="font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:#fda4af;font-weight:700;">Digitech Robotics ERP Notification</div>
        <h2 style="margin:6px 0 0;font-size:18px;font-weight:800;">${escapeHtml(title)}</h2>
      </div>
      <div style="padding:22px 26px;color:#1e293b;font-size:14px;line-height:1.6;">
        <p style="margin:0 0 10px;font-weight:600;">${escapeHtml(greeting)}</p>
        <div style="display:inline-block;padding:3px 10px;border-radius:999px;background:#f1f5f9;color:${badgeColor};font-size:11px;font-weight:700;margin-bottom:12px;">
          ${escapeHtml(badgeLabel)}
        </div>
        <p style="margin:0 0 18px;white-space:pre-line;">${escapeHtml(message)}</p>
        <div style="margin:20px 0;">
          <a href="${actionUrl}" style="display:inline-block;background:#9f1239;color:#ffffff;text-decoration:none;font-weight:700;padding:11px 20px;border-radius:10px;font-size:13px;">
            Open in ERP Portal
          </a>
        </div>
        <p style="font-size:11px;color:#64748b;margin:0;">
          Official Email Recipient: ${escapeHtml(recipients.join(", "))}<br/>
          Direct link: <a href="${actionUrl}" style="color:#9f1239;">${actionUrl}</a>
        </p>
      </div>
    </div>
  `;

  return sendErpEmail({
    to: recipients,
    subject: `[Digitech ERP] ${title}`,
    text,
    html,
  });
}
