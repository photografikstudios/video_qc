import { del } from "@vercel/blob";
import { NextResponse } from "next/server";

export async function POST(request) {
  try {
    const { blobUrl } = await request.json();
    if (!blobUrl) {
      return NextResponse.json({ deleted: false, error: "Missing blobUrl" }, { status: 400 });
    }
    await del(blobUrl);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { deleted: false, error: err.message || "Failed to delete temporary blob." },
      { status: 500 }
    );
  }
}
