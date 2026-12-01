import { NextResponse } from "next/server";
import { dataStore } from "@/lib/dataStore.js";

// Secret API Key for securing communication between eTimeTrackLite PC and Digitech ERP
const BIOMETRIC_API_KEY = process.env.BIOMETRIC_API_KEY || "digitech-essl-secret-key-2026";

export async function POST(request) {
  try {
    // 1. Verify Authentication Header
    const apiKey =
      request.headers.get("x-api-key") ||
      request.headers.get("authorization")?.replace("Bearer ", "");

    if (apiKey !== BIOMETRIC_API_KEY) {
      return NextResponse.json(
        { success: false, error: "Unauthorized. Invalid or missing x-api-key header." },
        { status: 401 }
      );
    }

    // 2. Parse Incoming Punches Payload
    const body = await request.json();
    const rawPunches = Array.isArray(body) ? body : body.punches;
    const punches = Array.isArray(rawPunches) ? rawPunches : rawPunches ? [rawPunches] : [];

    if (punches.length === 0) {
      return NextResponse.json(
        { success: false, error: "No punches provided. Payload must contain an array of punch records." },
        { status: 400 }
      );
    }

    // 3. Process Punches in dataStore
    const result = await dataStore.processBiometricPunches(punches);

    return NextResponse.json({
      success: true,
      message: `Successfully synchronized ${result.processedCount} biometric punches.`,
      summary: result,
    });
  } catch (error) {
    console.error("Biometric sync error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to process biometric sync." },
      { status: 500 }
    );
  }
}

export async function GET(request) {
  // Health check endpoint for testing connection from eTimeTrackLite PC
  const apiKey = request.headers.get("x-api-key") || request.nextUrl.searchParams.get("key");
  const isAuthorized = apiKey === BIOMETRIC_API_KEY;

  return NextResponse.json({
    status: "online",
    system: "Digitech ERP - eSSL Biometric Integration Gateway",
    authorized: isAuthorized,
    timestamp: new Date().toISOString(),
    instructions: "Send POST requests with x-api-key header and punch records array.",
  });
}
