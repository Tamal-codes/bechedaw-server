import { ApiError } from "../../utils/ApiError.js";

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const TIMEOUT_MS = 40000;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function callGemini(url, apiKey, body) {
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

// system: বটের নির্দেশনা, messages: [{ role: "user" | "assistant", content }]
// json: true হলে Gemini শুধু JSON ফেরত দেবে
export async function generate({ system, messages, json = false }) {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || "gemini-4-helium";
  if (!apiKey) throw new ApiError(500, "The assistant is not configured yet");

  const url = `${BASE}/${model}:generateContent`;
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: messages.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    })),
    generationConfig: json ? { responseMimeType: "application/json" } : {},
  };

  let response;
  let lastError = null;

  // ধীর বা ব্যস্ত হলে একবার আবার চেষ্টা
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      response = await callGemini(url, apiKey, body);
      if (response.status !== 503 || attempt === 2) break;
      console.warn("Gemini busy (503), retrying once...");
      await wait(1500);
    } catch (error) {
      lastError = error;
      response = null;
      console.warn(`Gemini request failed (attempt ${attempt}):`, error.name);
      if (attempt === 2) break;
      await wait(1000);
    }
  }

  if (!response) {
    console.error("Gemini unreachable:", lastError?.name, lastError?.message);
    throw new ApiError(503, "The assistant is taking too long. Please try again.");
  }
  if (response.status === 429) {
    throw new ApiError(429, "The assistant is busy right now. Please try again in a minute.");
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error("Gemini error:", response.status, detail.slice(0, 300));
    throw new ApiError(502, "The assistant is unavailable right now. Please try again later.");
  }

  const data = await response.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  // "thought" অংশ বাদ দিয়ে শুধু আসল উত্তর নেওয়া হয়
  const text = parts
    .filter((p) => typeof p.text === "string" && !p.thought)
    .map((p) => p.text)
    .join("")
    .trim();

  if (!text) throw new ApiError(502, "The assistant could not answer that. Please rephrase.");
  return text;
}