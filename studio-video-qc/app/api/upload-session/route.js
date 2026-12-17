import { NextResponse } from "next/server";

export async function POST(req) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is not configured in Vercel environment variables." },
        { status: 500 }
      );
    }

    const { fileName, mimeType, fileSize } = await req.json();
    if (!fileName || !mimeType || !fileSize) {
      return NextResponse.json(
        { error: "Missing fileName, mimeType, or fileSize." },
        { status: 400 }
      );
    }

    // Start a resumable upload session directly with the Gemini File API
    // This returns a one-time signed upload URL so the browser can upload large MP4s
    // directly to Google without hitting Vercel's 4.5MB serverless body limit.
    const initRes = await fetch(
      `https://generativelanguage.googleapis.com/upload/v1beta/files?key=${apiKey}`,
      {
        method: "POST",
        headers: {
          "X-Goog-Upload-Protocol": "resumable",
          "X-Goog-Upload-Command": "start",
          "X-Goog-Upload-Header-Content-Length": String(fileSize),
          "X-Goog-Upload-Header-Content-Type": mimeType,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          file: { display_name: fileName },
        }),
      }
    );

    if (!initRes.ok) {
      const errText = await initRes.text();
      return NextResponse.json(
        { error: `Failed to start Gemini upload session: ${errText}` },
        { status: initRes.status }
      );
    }

    const uploadUrl = initRes.headers.get("x-goog-upload-url");
    if (!uploadUrl) {
      return NextResponse.json(
        { error: "Gemini did not return an x-goog-upload-url header." },
        { status: 500 }
      );
    }

    return NextResponse.json({ uploadUrl });
  } catch (err) {
    return NextResponse.json(
      { error: err.message || "Unexpected error creating upload session." },
      { status: 500 }
    );
  }
}
