import { NextResponse } from "next/server";
import { get, del } from "@vercel/blob";
import { GoogleGenAI, createPartFromUri, createUserContent } from "@google/genai";
import { STUDIO_QC_SOP } from "../../../lib/sop";

export const maxDuration = 300; // Up to 5 min on Vercel Pro (60s on Hobby)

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

async function uploadStreamToGemini({ apiKey, stream, mimeType, displayName, contentLength }) {
  // Server-to-server resumable upload to Gemini File API (no browser CORS issues, API key stays private)
  const startHeaders = {
    "X-Goog-Upload-Protocol": "resumable",
    "X-Goog-Upload-Command": "start",
    "X-Goog-Upload-Header-Content-Type": mimeType,
    "Content-Type": "application/json",
  };
  if (contentLength) {
    startHeaders["X-Goog-Upload-Header-Content-Length"] = String(contentLength);
  }

  const startRes = await fetch(
    `https://generativelanguage.googleapis.com/upload/v1beta/files?key=${apiKey}`,
    {
      method: "POST",
      headers: startHeaders,
      body: JSON.stringify({ file: { display_name: displayName } }),
    }
  );

  if (!startRes.ok) {
    const text = await startRes.text();
    throw new Error(`Gemini upload init failed (${startRes.status}): ${text}`);
  }

  const uploadUrl = startRes.headers.get("x-goog-upload-url");
  if (!uploadUrl) {
    throw new Error("Gemini did not return an upload URL.");
  }

  // Read stream into Buffer for reliable Node fetch upload
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const fileBuffer = Buffer.concat(chunks);

  const uploadRes = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      "Content-Length": String(fileBuffer.length),
      "X-Goog-Upload-Offset": "0",
      "X-Goog-Upload-Command": "upload, finalize",
    },
    body: fileBuffer,
  });

  if (!uploadRes.ok) {
    const text = await uploadRes.text();
    throw new Error(`Gemini file transfer failed (${uploadRes.status}): ${text}`);
  }

  const uploaded = await uploadRes.json();
  if (!uploaded?.file?.uri || !uploaded?.file?.name) {
    throw new Error("Gemini upload succeeded but returned incomplete file metadata.");
  }
  return uploaded.file;
}

export async function POST(req) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      {
        error: "GEMINI_API_KEY is not configured in Vercel Environment Variables.",
        cleanup: { blobDeleted: false, geminiDeleted: false, verifiedPurged: false },
      },
      { status: 500 }
    );
  }

  const ai = new GoogleGenAI({ apiKey });
  let blobUrl = null;
  let geminiFileName = null;
  let blobDeleted = false;
  let geminiDeleted = false;
  const cleanupNotes = [];

  try {
    const body = await req.json();
    const {
      blobUrl: reqBlobUrl,
      blobPathname,
      mimeType,
      metadata,
      captionText,
      preScanMetrics,
      priorBlockers,
    } = body;

    blobUrl = reqBlobUrl;

    if (!blobUrl || !blobPathname) {
      return NextResponse.json(
        {
          error: "Missing temporary blob reference from upload step.",
          cleanup: { blobDeleted: false, geminiDeleted: false, verifiedPurged: false },
        },
        { status: 400 }
      );
    }

    // 1. Read the private temporary video from Vercel Blob server-side
    const blobResult = await get(blobPathname, { access: "private" });
    if (!blobResult || !blobResult.stream) {
      throw new Error("Could not read temporary video from Vercel Blob.");
    }

    // 2. Transfer server-to-server to Gemini File API
    const geminiFile = await uploadStreamToGemini({
      apiKey,
      stream: blobResult.stream,
      mimeType: mimeType || blobResult.blob?.contentType || "video/mp4",
      displayName: metadata?.originalFilename || "qc-video.mp4",
      contentLength: blobResult.blob?.size,
    });
    geminiFileName = geminiFile.name;

    // 3. Wait for Gemini to finish indexing the video
    await waitForFileActive(ai, geminiFileName);

    // 4. Build SOP QC prompt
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
      "startTime": "00:00:01.000",
      "endTime": "00:00:03.500",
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

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: createUserContent([
        createPartFromUri(geminiFile.uri, mimeType || "video/mp4"),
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

    // 5. Explicitly delete both temporary copies BEFORE returning success
    if (geminiFileName) {
      try {
        await ai.files.delete({ name: geminiFileName });
        geminiDeleted = true;
      } catch (e) {
        cleanupNotes.push(`Gemini delete failed: ${e.message}`);
      }
      geminiFileName = null;
    }

    if (blobUrl) {
      try {
        await del(blobUrl);
        blobDeleted = true;
      } catch (e) {
        cleanupNotes.push(`Vercel Blob delete failed: ${e.message}`);
      }
      blobUrl = null;
    }

    const verifiedPurged = geminiDeleted && blobDeleted;

    return NextResponse.json({
      ...parsed,
      cleanup: {
        blobDeleted,
        geminiDeleted,
        verifiedPurged,
        details: verifiedPurged
          ? "Confirmed deleted from both Vercel Blob and Gemini File API."
          : cleanupNotes.join(" | ") || "Cleanup not fully confirmed.",
      },
    });
  } catch (err) {
    // Cleanup on failure as well
    if (geminiFileName) {
      try {
        await ai.files.delete({ name: geminiFileName });
        geminiDeleted = true;
      } catch (e) {
        cleanupNotes.push(`Gemini delete failed: ${e.message}`);
      }
    }
    if (blobUrl) {
      try {
        await del(blobUrl);
        blobDeleted = true;
      } catch (e) {
        cleanupNotes.push(`Vercel Blob delete failed: ${e.message}`);
      }
    }

    // If Gemini was never uploaded, only Blob deletion is needed to be purged
    const verifiedPurged = blobDeleted && (geminiFileName ? geminiDeleted : true);

    return NextResponse.json(
      {
        error: err.message || "QC analysis failed.",
        cleanup: {
          blobDeleted,
          geminiDeleted: geminiFileName ? geminiDeleted : null,
          verifiedPurged,
          details: verifiedPurged
            ? "Temporary file confirmed deleted after error."
            : cleanupNotes.join(" | ") || "Cleanup could not be confirmed; check Vercel Storage.",
        },
      },
      { status: 500 }
    );
  }
}
