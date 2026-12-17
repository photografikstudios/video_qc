import { handleUpload } from "@vercel/blob/client";
import { NextResponse } from "next/server";

export async function POST(request) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json(
      {
        error:
          "Vercel Blob is not connected. In Vercel, open your project -> Storage -> Create/Connect a Private Blob Store so BLOB_READ_WRITE_TOKEN is set.",
      },
      { status: 500 }
    );
  }

  const body = await request.json();

  try {
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async () => {
        return {
          allowedContentTypes: [
            "video/mp4",
            "video/quicktime",
            "video/webm",
            "video/x-m4v",
            "application/octet-stream",
          ],
          addRandomSuffix: true,
          tokenPayload: JSON.stringify({ purpose: "studio-video-qc-temp" }),
        };
      },
      onUploadCompleted: async () => {
        // Temporary file is processed and deleted by /api/qc immediately after upload.
      },
    });

    return NextResponse.json(jsonResponse);
  } catch (error) {
    return NextResponse.json(
      { error: error.message || "Failed to authorize temporary upload." },
      { status: 400 }
    );
  }
}
