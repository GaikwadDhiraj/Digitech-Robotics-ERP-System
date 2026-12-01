// Quick test simulator to verify ERP receives punches
const fs = require("fs");
const path = require("path");

const configPath = path.join(__dirname, "config.json");
const config = JSON.parse(fs.readFileSync(configPath, "utf-8"));

async function testSync() {
  console.log("------------------------------------------------------------------");
  console.log("  Testing Digitech ERP Biometric Attendance Sync Connection");
  console.log("------------------------------------------------------------------");
  console.log("Target URL:", config.erpUrl);

  const now = new Date();
  const samplePunches = [
    {
      employeeId: "EMP-001",
      punchTime: new Date(now.getTime() - 8 * 3600 * 1000).toISOString(),
      direction: "IN",
    },
    {
      employeeId: "EMP-001",
      punchTime: now.toISOString(),
      direction: "OUT",
    },
  ];

  console.log("Sending 2 test punches for EMP-001...");

  try {
    const res = await fetch(config.erpUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": config.apiKey,
      },
      body: JSON.stringify({ punches: samplePunches }),
    });

    const data = await res.json();
    console.log("Status Code:", res.status);
    console.log("Response Body:", JSON.stringify(data, null, 2));

    if (data.success) {
      console.log("\n[SUCCESS] The Digitech ERP Biometric API is connected and working perfectly!");
    } else {
      console.log("\n[FAILED]", data.error);
    }
  } catch (err) {
    console.error("\n[ERROR] Could not connect to ERP:", err.message);
  }
}

testSync();
