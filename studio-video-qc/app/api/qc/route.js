import { NextResponse } from "next/server";
import { GoogleGenAI, createPartFromUri, createUserContent } from "@google/genai";
import { STUDIO_QC_SOP } from "../../../lib/sop";

export const maxDuration = 300; // Allow up to 5 minutes on Vercel Pro (60s on Hobby)

async function waitForFileActive(ai, fileName) {
  for (let i = 0; i < 60; i++) {
    const file = await ai.files.get({ name: fileName });
    if (file.state === "ACTIVE") return file;
    if (file.state === "FAILED") {
      throw new Error("Gemini failed to process the uploaded video file.");
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error("Timed out waiting for Gemini to process the video.");
}

export async function POST(req) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "GEMINI_API_KEY is not configured in Vercel." },
      { status: 500 }
    );
  }

  const ai = new GoogleGenAI({ apiKey });
  let uploadedFileName = null;

  try {
    const body = await req.json();
    const {
      fileUri,
      fileName,
      mimeType,
      metadata,
      captionText,
      preScanMetrics,
      priorBlockers,
    } = body;

    uploadedFileName = fileName;

    if (!fileUri || !fileName) {
      return NextResponse.json(
        { error: "Missing fileUri or fileName from upload step." },
        { status: 400 }
      );
    }

    // 1. Wait for Gemini File API to finish indexing the video
    await waitForFileActive(ai, fileName);

    // 2. Build the structured QC prompt
    const userPrompt = `Perform a ${metadata.passType || "PREFLIGHT"} QC review on this video export.

JOB METADATA:
- Brand: ${metadata.brand}
- Show / Client: ${metadata.showClient}
- Guest / Property: ${metadata.guestOrProperty}
- Asset Type: ${metadata.assetType}
- Filename: ${metadata.originalFilename}
- Export Version: ${metadata.version}
- Public Episode #: ${metadata.publicEpisodeNumber || "N/A"}
- Duration: ${metadata.durationFormatted}
- Do-Not-Use / Cut Notes / Brand Rules: ${metadata.notes || "None supplied"}

BROWSER-SIDE PRE-SCAN METRICS (Measured locally from exact export):
${JSON.stringify(preScanMetrics || {}, null, 2)}

${priorBlockers?.length ? `PRIOR VERSION UNRESOLVED BLOCKERS/FIXES TO VERIFY:
${JSON.stringify(priorBlockers, null, 2)}
` : ""}
${captionText ? `ATTACHED CAPTION SIDECAR (.srt/.vtt):
${captionText.slice(0, 45000)}
` : "No caption sidecar attached. Inspect rendered on-screen captions directly."}

Return ONLY valid JSON (no markdown code fences) with this exact structure:
{
  "status": "FIX BEFORE HANDOFF" | "VERIFY WITH PRODUCER" | "READY FOR HUMAN QC",
  "coverage": "Brief statement of what audio, video, caption, and measurement checks were completed and any limits.",
  "notes": [
    {
      "id": "n1",
      "startTime": "00:00:12.400",
      "endTime": "00:00:15.100",
      "severity": "BLOCKER" | "FIX" | "VERIFY" | "OPTIONAL",
      "category": "Captions" | "Audio" | "Visual" | "Fact/Name" | "Cut/Do-Not-Use",
      "issue": "Clear description of what is wrong",
      "action": "Exact change to make (quote current text -> exact replacement when applicable)",
      "evidence": "Source URL or audible/visual cue",
      "needsStill": true
    }
  ],
  "remainingBlockers": ["List of remaining release blockers, or empty array"],
  "unansweredQuestions": ["List of producer questions, or empty array"],
  "nextActor": "Editor" | "Producer" | "Human QC"
}`;

    // 3. Call Gemini with Video + Google Search Grounding
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: createUserContent([
        createPartFromUri(fileUri, mimeType || "video/mp4"),
        userPrompt,
      ]),
      config: {
        systemInstruction: STUDIO_QC_SOP,
        tools: [{ googleSearch: {} }],
        temperature: 0.2,
      },
    });

    const rawText = response.text || "";
    const cleaned = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      parsed = {
        status: "VERIFY WITH PRODUCER",
        coverage: "Model returned non-JSON output; raw notes attached below.",
        notes: [
          {
            id: "raw-1",
            startTime: "00:00:00.000",
            endTime: "00:00:00.000",
            severity: "VERIFY",
            category: "Visual",
            issue: "Unstructured AI response",
            action: rawText.slice(0, 1500),
            evidence: "Raw output",
            needsStill: false,
          },
        ],
        remainingBlockers: [],
        unansweredQuestions: ["Review raw QC output."],
        nextActor: "Editor",
      };
    }

    return NextResponse.json({
      ...parsed,
      videoPurged: true,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err.message || "QC analysis failed." },
      { status: 500 }
    );
  } finally {
    // 4. ZERO VIDEO RETENTION: Immediately delete the video from Gemini File API
    if (uploadedFileName) {
      try {
        await ai.files.delete({ name: uploadedFileName });
      } catch (deleteErr) {
        console.error("Failed to delete temp file:", deleteErr);
      }
    }
  }
}
