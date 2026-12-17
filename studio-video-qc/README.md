# Studio Video QC v2 (Vercel Blob + Gemini File API)

Fixes the browser CORS block by uploading large videos directly to a **Private Vercel Blob** store, then transferring server-to-server to Gemini and confirming deletion from both places.

## Non-Coder Setup on Vercel
1. Upload these files to `https://github.com/photografikstudios/video_qc` (replacing the old files).
2. In Vercel (`creator-studios1/video_qc`), go to **Storage -> Create Database -> Blob**, choose **Private**, and connect it to `video_qc`. This automatically adds `BLOB_READ_WRITE_TOKEN`.
3. Confirm `GEMINI_API_KEY` is still in **Settings -> Environment Variables**.
4. Redeploy (or let GitHub auto-deploy).
5. Open your live site and click **Load Synthetic Test Clip** -> **Run Batch QC** to verify analysis and cleanup before uploading client footage.
