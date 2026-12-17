"use client";

import React, { useState, useRef, useEffect } from "react";
import { upload } from "@vercel/blob/client";
import {
  Upload,
  Film,
  AlertTriangle,
  XCircle,
  Download,
  ShieldCheck,
  ShieldAlert,
  Sparkles,
  RefreshCw,
  FolderOpen,
  Layers,
  Copy,
  Check,
  FlaskConical,
} from "lucide-react";

const DEFAULT_PRESETS = [
  {
    id: "preset-1",
    name: "Long Island Founders Podcast",
    brand: "Creator Studios",
    notes:
      "Verify Long Island town spellings (Sagaponack, Sag Harbor, East Hampton, Westhampton, Westhampton Beach). Keep lower thirds inside 9:16 safe area.",
  },
  {
    id: "preset-2",
    name: "Hamptons Luxury Estates",
    brand: "Photografik Studios",
    notes:
      "Property work: verify objective details, street addresses, bedroom/bath counts, and client instructions only. Do not impose podcast editing rules.",
  },
  {
    id: "preset-3",
    name: "North Fork Business Spotlight",
    brand: "Creator Studios",
    notes:
      "Check restaurant/vineyard official names and host/guest titles against official websites.",
  },
];

function formatDuration(sec) {
  if (!sec || isNaN(sec)) return "00:00:00";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

function parseVersionFromName(name) {
  const match = name.match(/[_\-\s](v\d+|rev\d+)/i);
  return match ? match[1].toLowerCase() : "v1";
}

function stripExt(name) {
  return name.replace(/\.[^/.]+$/, "").toLowerCase();
}

function timeToSeconds(ts) {
  if (!ts) return 0;
  const parts = ts.split(":").map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return Number(ts) || 0;
}

async function extractThumbnailAndMeta(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    video.src = url;

    video.onloadedmetadata = () => {
      const duration = video.duration && isFinite(video.duration) ? video.duration : 5;
      const width = video.videoWidth || 640;
      const height = video.videoHeight || 360;
      video.currentTime = Math.min(1, duration * 0.2 || 0);

      video.onseeked = () => {
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 480 / Math.max(width, height));
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const thumbnail = canvas.toDataURL("image/jpeg", 0.72);
        URL.revokeObjectURL(url);
        resolve({
          duration,
          durationFormatted: formatDuration(duration),
          width,
          height,
          aspect: height > width ? "9:16" : "16:9",
          assetType: duration >= 300 ? "Full Episode" : "Short Clip",
          thumbnail,
        });
      };
    };

    video.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({
        duration: 0,
        durationFormatted: "00:00:00",
        width: 1920,
        height: 1080,
        aspect: "16:9",
        assetType: "Short Clip",
        thumbnail: null,
      });
    };
  });
}

async function captureStillAtTime(file, timeSeconds) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.src = url;

    video.onloadedmetadata = () => {
      const dur = video.duration && isFinite(video.duration) ? video.duration : 5;
      video.currentTime = Math.min(Math.max(0, timeSeconds), dur);
      video.onseeked = () => {
        const canvas = document.createElement("canvas");
        const scale = Math.min(
          1,
          640 / Math.max(video.videoWidth || 640, video.videoHeight || 360)
        );
        canvas.width = Math.round((video.videoWidth || 640) * scale);
        canvas.height = Math.round((video.videoHeight || 360) * scale);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const still = canvas.toDataURL("image/jpeg", 0.75);
        URL.revokeObjectURL(url);
        resolve(still);
      };
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
  });
}

// Generates a real 4-second synthetic test video (canvas + 440Hz tone) + intentional caption typo
async function generateSyntheticTestFiles() {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext("2d");

  const stream = canvas.captureStream(24);
  const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  gain.gain.value = 0.08;
  osc.frequency.value = 440;
  const dest = audioCtx.createMediaStreamDestination();
  osc.connect(gain);
  gain.connect(dest);
  osc.start();

  const combined = new MediaStream([
    ...stream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")
    ? "video/webm;codecs=vp8,opus"
    : "video/webm";

  const recorder = new MediaRecorder(combined, { mimeType });
  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  let frame = 0;
  const interval = setInterval(() => {
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, 640, 360);
    ctx.fillStyle = "#6366f1";
    ctx.fillRect(40, 40, 560, 60);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 24px sans-serif";
    ctx.fillText("SYNTHETIC QC TEST CLIP (NO CLIENT DATA)", 60, 78);
    ctx.font = "20px monospace";
    ctx.fillStyle = "#fbbf24";
    ctx.fillText("Location Lower Third: Sagaponak, NY", 60, 170);
    ctx.fillStyle = "#94a3b8";
    ctx.fillText(`Frame ${frame} | 440Hz Test Tone`, 60, 230);
    frame++;
  }, 42);

  return new Promise((resolve) => {
    recorder.onstop = () => {
      clearInterval(interval);
      osc.stop();
      audioCtx.close();
      const videoBlob = new Blob(chunks, { type: "video/webm" });
      const videoFile = new File([videoBlob], "synthetic_test_clip_v1.webm", {
        type: "video/webm",
      });
      const srtContent = `1
00:00:00,000 --> 00:00:04,000
Welcome to our synthetic studio test filmed in Sagaponak, New York.
`;
      const srtFile = new File([srtContent], "synthetic_test_clip_v1.srt", {
        type: "text/plain",
      });
      resolve([videoFile, srtFile]);
    };

    recorder.start();
    setTimeout(() => recorder.stop(), 3500);
  });
}

function downloadFile(filename, content, mime = "text/plain") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function exportPremiereCSV(assetName, notes) {
  const header = "Marker Name,Description,In,Out,Duration,Marker Type\n";
  const rows = notes
    .map((n) => {
      const name = `[${n.severity}] ${n.category}`;
      const desc = `${n.issue} | FIX: ${n.action}`.replace(/"/g, '""');
      return `"${name}","${desc}","${n.startTime}","${n.endTime}","00:00:00.000","Comment"`;
    })
    .join("\n");
  downloadFile(`${stripExt(assetName)}_premiere_markers.csv`, header + rows, "text/csv");
}

function exportResolveEDL(assetName, notes) {
  let edl = `TITLE: ${assetName} QC MARKERS\nFCM: NON-DROP FRAME\n\n`;
  notes.forEach((n, idx) => {
    const num = String(idx + 1).padStart(3, "0");
    const color =
      n.severity === "BLOCKER"
        ? "ResolveColorRed"
        : n.severity === "FIX"
        ? "ResolveColorYellow"
        : n.severity === "VERIFY"
        ? "ResolveColorPurple"
        : "ResolveColorBlue";
    const tc = (n.startTime || "00:00:00").split(".")[0] + ":00";
    edl += `${num}  001      V     C        ${tc} ${tc} ${tc} ${tc}\n`;
    edl += ` |C:${color} |M:[${n.severity}] ${n.issue} -> ${n.action} |D:1\n\n`;
  });
  downloadFile(`${stripExt(assetName)}_resolve_markers.edl`, edl, "text/plain");
}

export default function StudioVideoQCPage() {
  const [packages, setPackages] = useState([]);
  const [activePackageId, setActivePackageId] = useState(null);
  const [activeAssetId, setActiveAssetId] = useState(null);
  const [copied, setCopied] = useState(false);
  const [generatingSynthetic, setGeneratingSynthetic] = useState(false);

  // Package Header State
  const [selectedPreset, setSelectedPreset] = useState(DEFAULT_PRESETS[0].id);
  const [brand, setBrand] = useState(DEFAULT_PRESETS[0].brand);
  const [showClient, setShowClient] = useState(DEFAULT_PRESETS[0].name);
  const [guestOrProperty, setGuestOrProperty] = useState("");
  const [publicEpisodeNumber, setPublicEpisodeNumber] = useState("");
  const [passType, setPassType] = useState("PREFLIGHT");
  const [sharedNotes, setSharedNotes] = useState(DEFAULT_PRESETS[0].notes);

  // Staged Queue
  const [stagedAssets, setStagedAssets] = useState([]);
  const [isRunning, setIsRunning] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("studio_qc_packages_v2");
      if (saved) {
        const parsed = JSON.parse(saved);
        setPackages(parsed);
        if (parsed.length > 0) {
          setActivePackageId(parsed[0].id);
          setActiveAssetId(parsed[0].assets[0]?.id || null);
        }
      }
    } catch {}
  }, []);

  const savePackages = (next) => {
    setPackages(next);
    try {
      localStorage.setItem("studio_qc_packages_v2", JSON.stringify(next));
    } catch {}
  };

  const handlePresetChange = (presetId) => {
    setSelectedPreset(presetId);
    const p = DEFAULT_PRESETS.find((x) => x.id === presetId);
    if (p) {
      setBrand(p.brand);
      setShowClient(p.name);
      setSharedNotes(p.notes);
    }
  };

  const handleFilesSelected = async (fileList) => {
    const files = Array.from(fileList || []);
    const videos = files.filter((f) => /\.(mp4|mov|m4v|webm)$/i.test(f.name));
    const captions = files.filter((f) => /\.(srt|vtt|txt)$/i.test(f.name));

    const captionMap = {};
    for (const cap of captions) {
      const text = await cap.text();
      captionMap[stripExt(cap.name)] = { name: cap.name, text };
    }

    const newStaged = [];
    for (const vid of videos) {
      const meta = await extractThumbnailAndMeta(vid);
      const base = stripExt(vid.name);
      const matchedCap = captionMap[base] || null;
      newStaged.push({
        id: `asset-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file: vid,
        originalFilename: vid.name,
        fileSize: vid.size,
        mimeType: vid.type || "video/mp4",
        version: parseVersionFromName(vid.name),
        captionName: matchedCap?.name || null,
        captionText: matchedCap?.text || "",
        ...meta,
        queueStatus: "READY",
        progressText: "Ready to run",
      });
    }

    setStagedAssets((prev) => [...prev, ...newStaged]);
  };

  const handleLoadSyntheticTest = async () => {
    setGeneratingSynthetic(true);
    try {
      const files = await generateSyntheticTestFiles();
      setGuestOrProperty("Synthetic Pipeline Test (Sagaponack)");
      await handleFilesSelected(files);
    } finally {
      setGeneratingSynthetic(false);
    }
  };

  const runBatchQC = async () => {
    if (stagedAssets.length === 0 || isRunning) return;
    setIsRunning(true);

    const pkgId = `pkg-${Date.now()}`;
    const completedAssets = [];

    for (let i = 0; i < stagedAssets.length; i++) {
      const item = stagedAssets[i];
      const updateStage = (patch) => {
        setStagedAssets((prev) =>
          prev.map((a) => (a.id === item.id ? { ...a, ...patch } : a))
        );
      };

      let uploadedBlob = null;

      try {
        // Step 1: Client-direct upload to Private Vercel Blob (supports large videos >4.5MB, no CORS issues)
        updateStage({
          queueStatus: "UPLOADING",
          progressText: "Uploading to temporary private storage (0%)...",
        });

        uploadedBlob = await upload(item.originalFilename, item.file, {
          access: "private",
          handleUploadUrl: "/api/blob-upload",
          multipart: true,
          onUploadProgress: (e) => {
            updateStage({
              progressText: `Uploading to temporary private storage (${Math.round(e.percentage)}%)...`,
            });
          },
        });

        // Step 2: Run server-side Gemini SOP QC + guaranteed cleanup
        updateStage({
          queueStatus: "ANALYZING",
          progressText: "Transferring to Gemini & running Studio QC SOP...",
        });

        const qcRes = await fetch("/api/qc", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            blobUrl: uploadedBlob.url,
            blobPathname: uploadedBlob.pathname,
            mimeType: item.mimeType,
            metadata: {
              passType,
              brand,
              showClient,
              guestOrProperty: guestOrProperty || "Unspecified",
              assetType: item.assetType,
              originalFilename: item.originalFilename,
              version: item.version,
              publicEpisodeNumber,
              durationFormatted: item.durationFormatted,
              notes: sharedNotes,
            },
            captionText: item.captionText,
            preScanMetrics: {
              resolution: `${item.width}x${item.height}`,
              aspect: item.aspect,
              durationSeconds: Math.round(item.duration),
              fileSizeMB: (item.fileSize / (1024 * 1024)).toFixed(1),
            },
          }),
        });

        const qcData = await qcRes.json().catch(() => null);

        if (!qcRes.ok || !qcData) {
          const cleanup = qcData?.cleanup || {
            blobDeleted: false,
            geminiDeleted: false,
            verifiedPurged: false,
            details: "Server did not confirm cleanup.",
          };

          // Fallback cleanup if /api/qc timed out before deleting the blob
          if (!cleanup.blobDeleted && uploadedBlob?.url) {
            const cleanRes = await fetch("/api/blob-cleanup", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ blobUrl: uploadedBlob.url }),
            }).catch(() => null);
            const cleanJson = await cleanRes?.json().catch(() => null);
            if (cleanJson?.deleted) {
              cleanup.blobDeleted = true;
              cleanup.verifiedPurged = cleanup.geminiDeleted !== false;
              cleanup.details = "Temporary Vercel Blob deleted via fallback cleanup.";
            }
          }

          const errMsg = qcData?.error || `QC request failed (HTTP ${qcRes.status})`;
          updateStage({ queueStatus: "ERROR", progressText: `Failed: ${errMsg}` });

          completedAssets.push({
            id: item.id,
            originalFilename: item.originalFilename,
            version: item.version,
            assetType: item.assetType,
            durationFormatted: item.durationFormatted,
            aspect: item.aspect,
            thumbnail: item.thumbnail,
            captionName: item.captionName,
            failed: true,
            errorMessage: errMsg,
            status: "QC FAILED",
            coverage: "Automated QC did not complete.",
            notes: [],
            remainingBlockers: [errMsg],
            unansweredQuestions: [],
            nextActor: "Admin / Editor",
            cleanup,
          });
          continue;
        }

        // Step 3: Capture lightweight local evidence stills for visual issues
        updateStage({ progressText: "Capturing evidence stills..." });
        const notesWithStills = [];
        for (const n of qcData.notes || []) {
          let still = null;
          if (n.needsStill && item.file) {
            still = await captureStillAtTime(item.file, timeToSeconds(n.startTime));
          }
          notesWithStills.push({ ...n, still, resolved: false });
        }

        const cleanup = qcData.cleanup || {
          blobDeleted: false,
          geminiDeleted: false,
          verifiedPurged: false,
          details: "Cleanup status not returned by server.",
        };

        completedAssets.push({
          id: item.id,
          originalFilename: item.originalFilename,
          version: item.version,
          assetType: item.assetType,
          durationFormatted: item.durationFormatted,
          aspect: item.aspect,
          thumbnail: item.thumbnail,
          captionName: item.captionName,
          failed: false,
          status: qcData.status || "VERIFY WITH PRODUCER",
          coverage: qcData.coverage || "",
          notes: notesWithStills,
          remainingBlockers: qcData.remainingBlockers || [],
          unansweredQuestions: qcData.unansweredQuestions || [],
          nextActor: qcData.nextActor || "Editor",
          cleanup,
        });

        updateStage({
          queueStatus: "DONE",
          progressText: cleanup.verifiedPurged
            ? "Complete — temporary video confirmed purged"
            : "Complete — cleanup unconfirmed (check Storage)",
        });
      } catch (err) {
        // Attempt fallback cleanup if blob was uploaded before a network error
        const cleanup = {
          blobDeleted: false,
          geminiDeleted: null,
          verifiedPurged: false,
          details: "Upload did not complete or cleanup was not confirmed.",
        };

        if (uploadedBlob?.url) {
          try {
            const cleanRes = await fetch("/api/blob-cleanup", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ blobUrl: uploadedBlob.url }),
            });
            const cleanJson = await cleanRes.json();
            if (cleanJson?.deleted) {
              cleanup.blobDeleted = true;
              cleanup.verifiedPurged = true;
              cleanup.details = "Temporary Vercel Blob confirmed deleted after error.";
            }
          } catch {}
        } else {
          cleanup.verifiedPurged = true;
          cleanup.details = "No temporary video was uploaded to storage.";
        }

        updateStage({ queueStatus: "ERROR", progressText: `Failed: ${err.message}` });
        completedAssets.push({
          id: item.id,
          originalFilename: item.originalFilename,
          version: item.version,
          assetType: item.assetType,
          durationFormatted: item.durationFormatted,
          aspect: item.aspect,
          thumbnail: item.thumbnail,
          captionName: item.captionName,
          failed: true,
          errorMessage: err.message || "Unexpected upload or network error.",
          status: "QC FAILED",
          coverage: "Automated QC did not complete.",
          notes: [],
          remainingBlockers: [err.message || "Unexpected error"],
          unansweredQuestions: [],
          nextActor: "Admin / Editor",
          cleanup,
        });
      }
    }

    const newPackage = {
      id: pkgId,
      createdAt: new Date().toLocaleString(),
      passType,
      brand,
      showClient,
      guestOrProperty: guestOrProperty || "Untitled Episode / Property",
      publicEpisodeNumber,
      assets: completedAssets,
    };

    const nextPackages = [newPackage, ...packages];
    savePackages(nextPackages);
    setActivePackageId(pkgId);
    setActiveAssetId(completedAssets[0]?.id || null);
    setStagedAssets([]);
    setIsRunning(false);
  };

  const toggleNoteResolved = (pkgId, assetId, noteId) => {
    const next = packages.map((pkg) => {
      if (pkg.id !== pkgId) return pkg;
      return {
        ...pkg,
        assets: pkg.assets.map((a) => {
          if (a.id !== assetId) return a;
          return {
            ...a,
            notes: a.notes.map((n) =>
              n.id === noteId ? { ...n, resolved: !n.resolved } : n
            ),
          };
        }),
      };
    });
    savePackages(next);
  };

  const activePackage = packages.find((p) => p.id === activePackageId) || null;
  const activeAsset =
    activePackage?.assets.find((a) => a.id === activeAssetId) ||
    activePackage?.assets[0] ||
    null;

  const copySOPNotes = () => {
    if (!activePackage || !activeAsset) return;
    const header = `${activePackage.passType} | ${activeAsset.originalFilename} (${activeAsset.version}) | ${activeAsset.coverage} | ${activeAsset.status}`;
    const lines = activeAsset.notes.map(
      (n) =>
        `${n.startTime}–${n.endTime} | ${n.severity} | ${n.issue} | ${n.action}${
          n.evidence ? ` | ${n.evidence}` : ""
        }`
    );
    navigator.clipboard.writeText([header, "", ...lines].join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-zinc-800 bg-zinc-900/70 backdrop-blur px-6 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-indigo-600 flex items-center justify-center font-bold text-white">
            QC
          </div>
          <div>
            <h1 className="font-semibold text-base tracking-tight">STUDIO VIDEO QC</h1>
            <p className="text-xs text-zinc-400">
              Creator Studios + Photografik Studios • Verified Zero-Retention Preflight
            </p>
          </div>
        </div>
        <button
          onClick={handleLoadSyntheticTest}
          disabled={generatingSynthetic || isRunning}
          className="text-xs bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition"
        >
          <FlaskConical className="w-3.5 h-3.5 text-amber-400" />
          {generatingSynthetic ? "Generating Test Clip..." : "Load Synthetic Test Clip"}
        </button>
      </header>

      <main className="max-w-7xl w-full mx-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1">
        {/* Left Column: Batch Episode Package Uploader */}
        <section className="lg:col-span-5 space-y-5">
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-sm uppercase tracking-wider text-zinc-300 flex items-center gap-2">
                <Layers className="w-4 h-4 text-indigo-400" />
                1. Episode Package Header
              </h2>
              <select
                value={passType}
                onChange={(e) => setPassType(e.target.value)}
                className="bg-zinc-950 border border-zinc-700 rounded-md px-2.5 py-1 text-xs font-medium"
              >
                <option value="PREFLIGHT">PREFLIGHT</option>
                <option value="RELEASE CHECK">RELEASE CHECK</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="text-xs text-zinc-400 block mb-1">Show / Client Preset</label>
                <select
                  value={selectedPreset}
                  onChange={(e) => handlePresetChange(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm"
                >
                  {DEFAULT_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.brand})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs text-zinc-400 block mb-1">Brand</label>
                <select
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm"
                >
                  <option value="Creator Studios">Creator Studios</option>
                  <option value="Photografik Studios">Photografik Studios</option>
                </select>
              </div>

              <div>
                <label className="text-xs text-zinc-400 block mb-1">Public Ep # (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. EP 042"
                  value={publicEpisodeNumber}
                  onChange={(e) => setPublicEpisodeNumber(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <div className="col-span-2">
                <label className="text-xs text-zinc-400 block mb-1">
                  Guest Name or Property Address
                </label>
                <input
                  type="text"
                  placeholder="e.g. Dr. Sarah Chen / 142 Main St, Sag Harbor"
                  value={guestOrProperty}
                  onChange={(e) => setGuestOrProperty(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <div className="col-span-2">
                <label className="text-xs text-zinc-400 block mb-1">
                  Do-Not-Use / Cut Notes / Approved Spellings
                </label>
                <textarea
                  rows={2}
                  value={sharedNotes}
                  onChange={(e) => setSharedNotes(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-xs"
                />
              </div>
            </div>

            {/* Multi-File Dropzone */}
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFilesSelected(e.dataTransfer.files);
              }}
              className="border-2 border-dashed border-zinc-700 hover:border-indigo-500 rounded-xl p-6 text-center cursor-pointer transition bg-zinc-950/60"
            >
              <Upload className="w-7 h-7 text-indigo-400 mx-auto mb-2" />
              <p className="text-sm font-medium">
                Drop Full Episode + Clips + .SRT/.VTT files together
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                Supports large videos via private Vercel Blob • Auto-pairs captions by filename
              </p>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".mp4,.mov,.m4v,.webm,.srt,.vtt,.txt"
                className="hidden"
                onChange={(e) => handleFilesSelected(e.target.files)}
              />
            </div>

            {/* Staged Queue */}
            {stagedAssets.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>Staged Files ({stagedAssets.length})</span>
                  {!isRunning && (
                    <button
                      onClick={() => setStagedAssets([])}
                      className="text-red-400 hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {stagedAssets.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center gap-3 bg-zinc-950 border border-zinc-800 rounded-lg p-2.5"
                    >
                      {a.thumbnail ? (
                        <img
                          src={a.thumbnail}
                          alt=""
                          className="w-14 h-10 object-cover rounded bg-zinc-800 shrink-0"
                        />
                      ) : (
                        <div className="w-14 h-10 rounded bg-zinc-800 flex items-center justify-center shrink-0">
                          <Film className="w-4 h-4 text-zinc-500" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium truncate">{a.originalFilename}</p>
                        <p className="text-[11px] text-zinc-400">
                          {a.assetType} • {a.version} • {a.durationFormatted}
                          {a.captionName ? " • Caption Paired" : ""}
                        </p>
                        <p
                          className={`text-[11px] truncate ${
                            a.queueStatus === "ERROR" ? "text-red-400" : "text-indigo-400"
                          }`}
                        >
                          {a.progressText}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  onClick={runBatchQC}
                  disabled={isRunning}
                  className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 font-medium text-sm flex items-center justify-center gap-2 transition"
                >
                  {isRunning ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Running Batch QC...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      Run Batch QC ({stagedAssets.length}{" "}
                      {stagedAssets.length === 1 ? "File" : "Files"})
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Saved QC History */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-3">
            <h2 className="font-semibold text-sm uppercase tracking-wider text-zinc-300 flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-indigo-400" />
              Saved QC Logs ({packages.length})
            </h2>
            {packages.length === 0 ? (
              <p className="text-xs text-zinc-500">
                No completed QC packages yet. Click "Load Synthetic Test Clip" above to verify the
                pipeline first.
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {packages.map((pkg) => (
                  <button
                    key={pkg.id}
                    onClick={() => {
                      setActivePackageId(pkg.id);
                      setActiveAssetId(pkg.assets[0]?.id || null);
                    }}
                    className={`w-full text-left p-3 rounded-lg border transition ${
                      pkg.id === activePackageId
                        ? "bg-indigo-950/40 border-indigo-500/70"
                        : "bg-zinc-950 border-zinc-800 hover:border-zinc-700"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold truncate">{pkg.guestOrProperty}</span>
                      <span className="text-[10px] text-zinc-400">{pkg.assets.length} assets</span>
                    </div>
                    <p className="text-[11px] text-zinc-400 truncate">
                      {pkg.showClient} • {pkg.createdAt}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right Column: Active QC Report */}
        <section className="lg:col-span-7">
          {!activePackage || !activeAsset ? (
            <div className="h-full min-h-[420px] bg-zinc-900/50 border border-zinc-800 border-dashed rounded-xl flex flex-col items-center justify-center text-center p-8">
              <Film className="w-10 h-10 text-zinc-600 mb-3" />
              <h3 className="text-base font-medium text-zinc-300">No QC Report Selected</h3>
              <p className="text-xs text-zinc-500 max-w-sm mt-1">
                Click "Load Synthetic Test Clip" in the top right to test upload, Gemini analysis,
                and verified deletion before using client footage.
              </p>
            </div>
          ) : (
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-5">
              {/* Asset Tabs */}
              <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-zinc-800">
                {activePackage.assets.map((a) => (
                  <button
                    key={a.id}
                    onClick={() => setActiveAssetId(a.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap border transition flex items-center gap-1.5 ${
                      a.id === activeAsset.id
                        ? "bg-indigo-600 text-white border-indigo-500"
                        : "bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-zinc-200"
                    }`}
                  >
                    {a.failed && <XCircle className="w-3.5 h-3.5 text-red-300" />}
                    {a.originalFilename} ({a.version})
                  </button>
                ))}
              </div>

              {/* Asset Header + Thumbnail */}
              <div className="flex flex-col sm:flex-row gap-4 items-start">
                {activeAsset.thumbnail && (
                  <img
                    src={activeAsset.thumbnail}
                    alt="Video thumbnail"
                    className="w-40 h-24 object-cover rounded-lg border border-zinc-700 shrink-0"
                  />
                )}
                <div className="flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                        activeAsset.failed
                          ? "bg-red-950 text-red-200 border border-red-600"
                          : activeAsset.status === "READY FOR HUMAN QC"
                          ? "bg-emerald-950 text-emerald-300 border border-emerald-700"
                          : activeAsset.status === "FIX BEFORE HANDOFF"
                          ? "bg-red-950 text-red-300 border border-red-700"
                          : "bg-amber-950 text-amber-300 border border-amber-700"
                      }`}
                    >
                      {activeAsset.failed ? "QC FAILED" : activeAsset.status}
                    </span>
                    <span className="text-xs text-zinc-400">
                      {activePackage.passType} • {activeAsset.assetType} •{" "}
                      {activeAsset.durationFormatted}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400">{activeAsset.coverage}</p>

                  {!activeAsset.failed && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        onClick={() =>
                          exportPremiereCSV(activeAsset.originalFilename, activeAsset.notes)
                        }
                        className="text-xs bg-zinc-800 hover:bg-zinc-700 px-3 py-1.5 rounded-md flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" /> Premiere .CSV
                      </button>
                      <button
                        onClick={() =>
                          exportResolveEDL(activeAsset.originalFilename, activeAsset.notes)
                        }
                        className="text-xs bg-zinc-800 hover:bg-zinc-700 px-3 py-1.5 rounded-md flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" /> Resolve .EDL
                      </button>
                      <button
                        onClick={copySOPNotes}
                        className="text-xs bg-zinc-800 hover:bg-zinc-700 px-3 py-1.5 rounded-md flex items-center gap-1.5"
                      >
                        {copied ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copied ? "Copied SOP Notes" : "Copy SOP Text"}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* FAILED STATE vs ACTIONABLE NOTES */}
              {activeAsset.failed ? (
                <div className="bg-red-950/40 border border-red-700/70 rounded-xl p-4 space-y-2">
                  <div className="flex items-center gap-2 text-red-300 font-semibold text-sm">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>QC Check Failed — Video Was Not Reviewed</span>
                  </div>
                  <p className="text-xs text-red-200 font-mono break-words">
                    {activeAsset.errorMessage}
                  </p>
                  <p className="text-xs text-zinc-400">
                    Check your Vercel Deployment Logs and confirm both{" "}
                    <code className="text-zinc-200">BLOB_READ_WRITE_TOKEN</code> and{" "}
                    <code className="text-zinc-200">GEMINI_API_KEY</code> are set in Vercel.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Actionable Notes ({activeAsset.notes.length})
                  </h3>
                  {activeAsset.notes.length === 0 ? (
                    <p className="text-sm text-emerald-400 bg-emerald-950/30 border border-emerald-800/50 rounded-lg p-4">
                      No issues found in the checks listed.
                    </p>
                  ) : (
                    activeAsset.notes.map((n) => (
                      <div
                        key={n.id}
                        className={`p-3.5 rounded-lg border transition ${
                          n.resolved
                            ? "bg-zinc-950/40 border-zinc-800/60 opacity-60"
                            : "bg-zinc-950 border-zinc-800"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            checked={!!n.resolved}
                            onChange={() =>
                              toggleNoteResolved(activePackage.id, activeAsset.id, n.id)
                            }
                            className="mt-1 accent-indigo-500"
                          />
                          <div className="flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-mono text-indigo-400">
                                {n.startTime}–{n.endTime}
                              </span>
                              <span
                                className={`font-bold px-2 py-0.5 rounded text-[10px] ${
                                  n.severity === "BLOCKER"
                                    ? "bg-red-950 text-red-300"
                                    : n.severity === "FIX"
                                    ? "bg-amber-950 text-amber-300"
                                    : n.severity === "VERIFY"
                                    ? "bg-purple-950 text-purple-300"
                                    : "bg-zinc-800 text-zinc-300"
                                }`}
                              >
                                {n.severity}
                              </span>
                              <span className="text-zinc-500">{n.category}</span>
                            </div>
                            <p className="text-sm text-zinc-100">{n.issue}</p>
                            <p className="text-xs text-emerald-300">
                              <span className="font-semibold">Fix:</span> {n.action}
                            </p>
                            {n.evidence && (
                              <p className="text-[11px] text-zinc-400 break-all">
                                Evidence: {n.evidence}
                              </p>
                            )}
                            {n.still && (
                              <img
                                src={n.still}
                                alt="Evidence still"
                                className="mt-2 rounded border border-zinc-700 max-h-40 object-contain"
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Verified Cleanup Status Footer */}
              <div className="border-t border-zinc-800 pt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-zinc-400">
                  Next to act: <strong className="text-zinc-200">{activeAsset.nextActor}</strong>
                </span>
                {activeAsset.cleanup?.verifiedPurged ? (
                  <span className="text-emerald-400 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    {activeAsset.cleanup.details}
                  </span>
                ) : (
                  <span className="text-amber-400 flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4" />
                    Cleanup unconfirmed: {activeAsset.cleanup?.details || "Check Vercel Storage"}
                  </span>
                )}
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
