# Digitech Robotics ERP - eSSL Biometric Attendance Sync Agent

This folder contains the complete, ready-to-run Windows background sync agent to automatically sync live employee biometric punches from your office **eSSL device + eTimeTrackLite software** into your **Digitech ERP System**.

No Python or extra software installation is required — it runs directly using built-in **Windows PowerShell**.

---

## 📁 Files Included

| File | Purpose |
| :--- | :--- |
| **`config.json`** | Settings file (ERP URL, API Key, Database connection details) |
| **`run-sync.bat`** | **1-Click Windows Launcher** — Double-click to start automatic syncing |
| **`sync-agent.ps1`** | Built-in Windows PowerShell sync service (reads eTimeTrackLite database & posts to ERP) |
| **`sync-agent.py`** | Optional Python version (if preferred) |
| **`test-punch.js`** | Test simulator to verify ERP connection without waiting for punches |

---

## 🚀 Quick Setup Guide (Takes ~2 minutes)

### Step 1: Copy this folder to the PC where eTimeTrackLite is running
Copy the entire `essl-sync-agent` folder to any folder on the office PC where eTimeTrackLite is installed (e.g., `C:\Digitech-eSSL-Sync\`).

---

### Step 2: Check `config.json`
It is already pre-configured with your live ERP URL:
```json
{
  "erpUrl": "https://digitech-robotics-erp-system.vercel.app/api/biometric/sync",
  "apiKey": "digitech-essl-secret-key-2026",
  "syncIntervalSeconds": 60,
  "database": {
    "type": "mssql",
    "server": ".\\SQLEXPRESS",
    "databaseName": "etimetracklite1",
    "user": "",
    "password": "",
    "accessMdbPath": "C:\\Program Files (x86)\\eTimeTrackLite\\eTimeTrackLite.mdb"
  }
}
```

* **`erpUrl`**: Pre-configured to `https://digitech-robotics-erp-system.vercel.app/api/biometric/sync`.
* **`apiKey`**: Security token (`digitech-essl-secret-key-2026`).
* **`syncIntervalSeconds`**: How often to check for new punches (default: `60` seconds).
* **`database.type`**:
  * `"mssql"` (default): Uses Windows Authentication automatically when `"user"` and `"password"` are blank. If your SQL Server uses an `sa` password, fill it in.
  * `"access"`: Use if eTimeTrackLite uses the `.mdb` file inside `C:\Program Files (x86)\eTimeTrackLite\`.

---

### Step 3: Run the Sync Agent
Simply double-click **`run-sync.bat`**!

1. It launches immediately using built-in Windows PowerShell (no Python needed).
2. It connects to the eTimeTrackLite database (`DeviceLogs` or monthly `DeviceLogs_MM_YYYY`).
3. Every 60 seconds, it fetches new punches and sends them securely to Digitech ERP.
4. Keep the window minimized.

---

## 🔄 Run Automatically on Windows Startup (Optional)
To ensure the sync agent runs automatically whenever the office PC turns on or reboots:
1. Press `Win + R`, type `shell:startup`, and press **Enter**.
2. Right-click `run-sync.bat` &rarr; **Create shortcut**, and paste the shortcut into that Startup folder.
3. Done! The agent will now start automatically whenever Windows boots.

---

## ⚡ What Happens Automatically in Digitech ERP:
- **First punch of the day** &rarr; Recorded as **Check-In / Login Time**.
- **Last punch of the day** &rarr; Recorded as **Check-Out / Logout Time**.
- **Late Arrivals** &rarr; Compares punch-in time with organization standard start time (`09:15 AM`) to automatically record on-time vs late arrival.
- **Sunday or Holiday Punches** &rarr; Automatically creates a Compensatory Off request with total hours worked for Admin sanction!
