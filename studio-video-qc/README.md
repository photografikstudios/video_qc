# Studio Video QC (Creator Studios + Photografik Studios)

Zero-retention first-pass video QC web app built with Next.js, Tailwind CSS, and the Gemini File API (`@google/genai`).

## Deploy to Your Existing Vercel Project (`creator-studios1/video_qc`)

1. Unzip this folder and open Terminal inside it.
2. Install dependencies (optional locally, Vercel installs automatically):
   ```bash
   npm install
   ```
3. Link to your existing Vercel project and deploy to production:
   ```bash
   npm i -g vercel
   vercel login
   vercel link --project video_qc
   vercel deploy --prod
   ```

## Environment Variables
Make sure `GEMINI_API_KEY` is set in **Vercel → `video_qc` → Settings → Environment Variables** (Production & Preview).
