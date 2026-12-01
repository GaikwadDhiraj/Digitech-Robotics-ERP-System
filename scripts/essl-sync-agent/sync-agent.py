"""
Digitech Robotics ERP - eSSL Biometric Attendance Sync Agent
Syncs live punch logs from eTimeTrackLite (MS SQL or MS Access) to Digitech ERP Cloud API.
"""

import os
import sys
import json
import time
import datetime
import urllib.request
import urllib.error

# Load Configuration
CONFIG_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "config.json")
STATE_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "last_sync.txt")

def load_config():
    if not os.path.exists(CONFIG_FILE):
        print(f"[ERROR] Configuration file not found at: {CONFIG_FILE}")
        sys.exit(1)
    with open(CONFIG_FILE, "r") as f:
        return json.load(f)

def get_last_sync_time():
    if os.path.exists(STATE_FILE):
        try:
            with open(STATE_FILE, "r") as f:
                val = f.read().strip()
                if val:
                    return val
        except Exception:
            pass
    # Default to beginning of today
    return datetime.datetime.now().strftime("%Y-%m-%d 00:00:00")

def set_last_sync_time(timestamp_str):
    with open(STATE_FILE, "w") as f:
        f.write(timestamp_str)

def send_punches_to_erp(erp_url, api_key, punches):
    if not punches:
        return True

    payload = json.dumps({"punches": punches}).encode("utf-8")
    headers = {
        "Content-Type": "application/json",
        "x-api-key": api_key,
        "User-Agent": "Digitech-eSSL-Agent/1.0",
    }

    req = urllib.request.Request(erp_url, data=payload, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=15) as response:
            resp_body = response.read().decode("utf-8")
            data = json.loads(resp_body)
            print(f"[{datetime.datetime.now().strftime('%H:%M:%S')}] [SUCCESS] Synced {len(punches)} punch(es) to Digitech ERP.")
            return True
    except urllib.error.HTTPError as e:
        err_msg = e.read().decode("utf-8")
        print(f"[ERROR] ERP Server returned HTTP {e.code}: {err_msg}")
        return False
    except Exception as e:
        print(f"[ERROR] Could not connect to Digitech ERP ({erp_url}): {e}")
        return False

def fetch_punches_from_db(config, last_sync_time):
    db_cfg = config.get("database", {})
    db_type = db_cfg.get("type", "mssql").lower()

    try:
        import pyodbc
    except ImportError:
        print("\n[NOTE] 'pyodbc' is not installed.")
        print("To read directly from eTimeTrackLite database, run in CMD:")
        print("   pip install pyodbc\n")
        return []

    # Connection string
    conn_str = ""
    if db_type == "mssql":
        server = db_cfg.get("server", ".\\SQLEXPRESS")
        dbname = db_cfg.get("databaseName", "etimetracklite1")
        user = db_cfg.get("user")
        pwd = db_cfg.get("password")
        if user and pwd and user != "sa":
            conn_str = f"DRIVER={{SQL Server}};SERVER={server};DATABASE={dbname};UID={user};PWD={pwd};"
        else:
            conn_str = f"DRIVER={{SQL Server}};SERVER={server};DATABASE={dbname};Trusted_Connection=yes;"
    else:
        mdb_path = db_cfg.get("accessMdbPath", "C:\\Program Files (x86)\\eTimeTrackLite\\eTimeTrackLite.mdb")
        conn_str = f"DRIVER={{Microsoft Access Driver (*.mdb, *.accdb)}};DBQ={mdb_path};"

    punches = []
    max_time_found = last_sync_time

    try:
        conn = pyodbc.connect(conn_str, timeout=10)
        cursor = conn.cursor()

        # Query eTimeTrackLite DeviceLogs table
        query = f"""
            SELECT TOP 200 UserId, LogDate, Direction
            FROM DeviceLogs
            WHERE LogDate > '{last_sync_time}'
            ORDER BY LogDate ASC
        """
        cursor.execute(query)
        rows = cursor.fetchall()

        for row in rows:
            emp_id = str(row[0]).strip()
            log_date = row[1]
            direction = str(row[2]).strip() if len(row) > 2 and row[2] else "IN"

            date_str = log_date.strftime("%Y-%m-%d %H:%M:%S") if isinstance(log_date, (datetime.datetime, datetime.date)) else str(log_date)
            punches.append({
                "employeeId": emp_id,
                "punchTime": date_str,
                "direction": direction,
            })
            if date_str > max_time_found:
                max_time_found = date_str

        cursor.close()
        conn.close()
    except Exception as e:
        print(f"[WARNING] Database query error: {e}")

    return punches, max_time_found

def main():
    print("==================================================================")
    print("      Digitech Robotics ERP - eSSL Biometric Sync Agent           ")
    print("==================================================================")
    config = load_config()
    print(f"• ERP Target Endpoint : {config.get('erpUrl')}")
    print(f"• Sync Interval       : {config.get('syncIntervalSeconds', 60)} seconds")
    print(f"• Database Engine     : {config.get('database', {}).get('type', 'mssql').upper()}")
    print("------------------------------------------------------------------")
    print("Agent is running. Press Ctrl+C to stop.\n")

    while True:
        last_sync = get_last_sync_time()
        punches, newest_time = fetch_punches_from_db(config, last_sync)

        if punches:
            print(f"[{datetime.datetime.now().strftime('%H:%M:%S')}] Found {len(punches)} new punch(es) since {last_sync}...")
            ok = send_punches_to_erp(config["erpUrl"], config["apiKey"], punches)
            if ok:
                set_last_sync_time(newest_time)
        else:
            print(f"[{datetime.datetime.now().strftime('%H:%M:%S')}] Checked. No new punches. Sleeping...", end="\r")

        time.sleep(config.get("syncIntervalSeconds", 60))

if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nSync Agent stopped by user.")
