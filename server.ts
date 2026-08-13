import express from "express";
import { createServer as createViteServer } from "vite";
import multer from "multer";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import { createCanvas, loadImage, registerFont } from "canvas";
import ffmpeg from "fluent-ffmpeg";
import JSZip from "jszip";
import dotenv from "dotenv";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log("Starting server.ts...");
dotenv.config({ path: path.join(__dirname, ".env") });
dotenv.config({ path: path.join(__dirname, ".env.local"), override: true });

const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
const forceLocal =
  (process.env.AI_PROVIDER || "").toLowerCase() === "local" || !geminiKey;
const useGemini = !forceLocal;

console.log("AI mode:", useGemini ? "gemini" : "local (no API key required)");
console.log("GEMINI_API_KEY present:", !!geminiKey);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB) || 100;
const SELECT_MODEL = process.env.GEMINI_SELECT_MODEL || "gemini-3-flash-preview";
const IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || "gemini-3.1-flash-image-preview";
const UPLOADS_DIR = path.join(__dirname, "uploads");
const ASSETS_DIR = path.join(__dirname, "assets");
const DEFAULT_LOGO = path.join(ASSETS_DIR, "logo.png");
const DEFAULT_BACKGROUND = path.join(ASSETS_DIR, "background.png");

const TITLE_FONT_CANDIDATES = [
  path.join(ASSETS_DIR, "title-font.ttf"),
  "C:\\Windows\\Fonts\\segoeuib.ttf",
  "C:\\Windows\\Fonts\\arialbd.ttf",
];

let titleFontFamily = "Sans";
for (const fontPath of TITLE_FONT_CANDIDATES) {
  if (fs.existsSync(fontPath)) {
    try {
      registerFont(fontPath, { family: "PodcastTitle" });
      titleFontFamily = "PodcastTitle";
      console.log("Registered title font:", fontPath);
      break;
    } catch (e) {
      console.warn("Could not register font:", fontPath, e);
    }
  }
}

if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
if (!fs.existsSync(ASSETS_DIR)) fs.mkdirSync(ASSETS_DIR, { recursive: true });

const upload = multer({
  dest: UPLOADS_DIR,
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.fieldname === "video") {
      const ok =
        file.mimetype.startsWith("video/") ||
        /\.(mp4|mov|webm|mkv)$/i.test(file.originalname);
      if (!ok) return cb(new Error("Video must be MP4/MOV/WebM"));
      return cb(null, true);
    }
    if (file.fieldname === "logo") {
      const ok =
        file.mimetype.startsWith("image/") ||
        /\.(png|jpe?g|webp|gif)$/i.test(file.originalname);
      if (!ok) return cb(new Error("Logo must be an image"));
      return cb(null, true);
    }
    cb(null, true);
  },
});

const ai = useGemini ? new GoogleGenAI({ apiKey: geminiKey }) : null;

function safeUnlink(filePath?: string | null) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    /* ignore */
  }
}

function cleanupPaths(paths: Array<string | undefined | null>) {
  for (const p of paths) safeUnlink(p);
}

function getVideoDurationSeconds(videoPath: string): Promise<number> {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(videoPath, (err, metadata) => {
      if (err) return reject(err);
      const duration = metadata.format?.duration;
      if (!duration || !Number.isFinite(duration) || duration <= 0) {
        return reject(new Error("Could not read video duration"));
      }
      resolve(duration);
    });
  });
}

function frameTimestamps(durationSec: number, count = 5): number[] {
  const start = Math.max(0.5, durationSec * 0.15);
  const end = Math.max(start + 0.5, durationSec * 0.85);
  const span = end - start;
  const stamps: number[] = [];
  for (let i = 0; i < count; i++) {
    const t = start + (span * (i + 0.5)) / count;
    stamps.push(Math.min(Math.max(0.1, t), Math.max(0.2, durationSec - 0.1)));
  }
  return stamps;
}

function extractScreenshot(
  videoPath: string,
  timestamp: number,
  outPath: string
): Promise<void> {
  return new Promise((resolve, reject) => {
    ffmpeg(videoPath)
      .screenshots({
        timestamps: [timestamp],
        filename: path.basename(outPath),
        folder: path.dirname(outPath),
        size: "1280x720",
      })
      .on("end", () => resolve())
      .on("error", reject);
  });
}

function wrapText(
  ctx: any,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  let line = "";
  let drawY = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, drawY, maxWidth);
      line = word;
      drawY += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, drawY, maxWidth);
}

/** Procedural “Science meets Spirit” backdrop — no API. */
function createLocalBackground(width = 1920, height = 1080) {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, "#1a0a3e");
  grad.addColorStop(0.45, "#2d1b69");
  grad.addColorStop(0.75, "#0f1b4d");
  grad.addColorStop(1, "#0a0618");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Soft gold light streaks
  for (let i = 0; i < 8; i++) {
    const x = (width / 8) * i + 80;
    const streak = ctx.createLinearGradient(x, 0, x + 200, height);
    streak.addColorStop(0, "rgba(242, 125, 38, 0)");
    streak.addColorStop(0.5, "rgba(242, 125, 38, 0.18)");
    streak.addColorStop(1, "rgba(242, 125, 38, 0)");
    ctx.fillStyle = streak;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 140, 0);
    ctx.lineTo(x - 40, height);
    ctx.lineTo(x - 180, height);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle radial glow
  const glow = ctx.createRadialGradient(
    width * 0.35,
    height * 0.4,
    40,
    width * 0.35,
    height * 0.4,
    width * 0.55
  );
  glow.addColorStop(0, "rgba(180, 120, 255, 0.25)");
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Soft vignette
  const vig = ctx.createRadialGradient(
    width / 2,
    height / 2,
    height * 0.2,
    width / 2,
    height / 2,
    height * 0.85
  );
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,0,0.45)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  return canvas;
}

async function loadBackgroundImage() {
  if (fs.existsSync(DEFAULT_BACKGROUND)) {
    console.log("Using assets/background.png");
    return loadImage(DEFAULT_BACKGROUND);
  }
  console.log("Using procedural local background");
  return createLocalBackground(1920, 1080);
}

async function selectFrameLocal(
  videoPath: string,
  duration: number,
  tempPaths: string[]
): Promise<string> {
  // One frame near the middle of the speaking portion
  const t = Math.min(
    Math.max(duration * 0.45, 0.5),
    Math.max(0.5, duration - 0.25)
  );
  const framePath = path.join(UPLOADS_DIR, `frame-local-${Date.now()}.png`);
  await extractScreenshot(videoPath, t, framePath);
  tempPaths.push(framePath);
  console.log("Local frame at", t.toFixed(2), "s");
  return framePath;
}

async function selectFrameGemini(
  videoPath: string,
  duration: number,
  tempPaths: string[]
): Promise<string> {
  if (!ai) throw new Error("Gemini client not initialized");

  const timestamps = frameTimestamps(duration, 5);
  console.log("Gemini frame timestamps:", timestamps);

  const frames: string[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const framePath = path.join(
      UPLOADS_DIR,
      `frame-${Date.now()}-${i + 1}.png`
    );
    await extractScreenshot(videoPath, timestamps[i], framePath);
    frames.push(framePath);
    tempPaths.push(framePath);
  }

  const frameParts = frames.map((f) => ({
    inlineData: {
      data: fs.readFileSync(f).toString("base64"),
      mimeType: "image/png",
    },
  }));

  const selectionResponse = await ai.models.generateContent({
    model: SELECT_MODEL,
    contents: [
      {
        parts: [
          {
            text: `Analyze these ${frames.length} frames from a podcast video. Which frame shows the speaker with the highest energy, best focus, and most engaging expression? Return ONLY the index (1-${frames.length}).`,
          },
          ...frameParts,
        ],
      },
    ],
  });

  const bestIndex = parseInt(selectionResponse.text?.trim() || "1", 10) || 1;
  console.log("Selected frame index:", bestIndex);
  return frames[bestIndex - 1] || frames[0];
}

async function loadBackgroundGemini() {
  if (!ai) throw new Error("Gemini client not initialized");

  const bgResponse = await ai.models.generateContent({
    model: IMAGE_MODEL,
    contents: [
      {
        text: "A high-contrast 'Science meets Spirit' background for a podcast. Royal purple and midnight blue gradients with gold flowing light streaks and subtle sacred geometry. Cinematic lighting, 4k, ethereal, professional.",
      },
    ],
    config: {
      imageConfig: {
        aspectRatio: "16:9",
        imageSize: "1K",
      },
    },
  });

  let bgBase64 = "";
  for (const part of bgResponse.candidates?.[0]?.content?.parts || []) {
    if (part.inlineData?.data) {
      bgBase64 = part.inlineData.data;
      break;
    }
  }
  if (!bgBase64) {
    throw new Error("Failed to generate background image from Gemini");
  }
  return loadImage(Buffer.from(bgBase64, "base64"));
}

app.use((req, _res, next) => {
  console.log(`${req.method} ${req.url}`);
  next();
});

app.get("/api/health", (_req, res) => {
  ffmpeg.getAvailableFormats((err) => {
    res.json({
      status: "ok",
      time: new Date().toISOString(),
      ffmpeg: err ? "not found" : "available",
      mode: useGemini ? "gemini" : "local",
      geminiKey: !!geminiKey,
      defaultLogo: fs.existsSync(DEFAULT_LOGO),
      defaultBackground: fs.existsSync(DEFAULT_BACKGROUND),
      titleFont: titleFontFamily,
    });
  });
});

app.post(
  "/api/process",
  upload.fields([
    { name: "video", maxCount: 1 },
    { name: "logo", maxCount: 1 },
  ]),
  async (req, res) => {
    console.log("Received process request — mode:", useGemini ? "gemini" : "local");
    const tempPaths: string[] = [];

    try {
      const { episodeNumber, episodeTitle } = req.body;
      if (!episodeNumber || !episodeTitle) {
        return res
          .status(400)
          .json({ error: "episodeNumber and episodeTitle are required" });
      }

      const files = req.files as { [fieldname: string]: Express.Multer.File[] };
      const videoFile = files?.video?.[0];
      let logoFile = files?.logo?.[0];

      if (!videoFile) {
        return res.status(400).json({ error: "Video file is required" });
      }
      tempPaths.push(videoFile.path);

      if (!logoFile) {
        if (!fs.existsSync(DEFAULT_LOGO)) {
          return res.status(400).json({
            error:
              "Logo is required (upload one, or place assets/logo.png as default).",
          });
        }
        const copiedDefaultLogo = path.join(
          UPLOADS_DIR,
          `logo-default-${Date.now()}.png`
        );
        fs.copyFileSync(DEFAULT_LOGO, copiedDefaultLogo);
        tempPaths.push(copiedDefaultLogo);
        logoFile = { path: copiedDefaultLogo } as Express.Multer.File;
      } else {
        tempPaths.push(logoFile.path);
      }

      console.log("Processing video:", videoFile.path);
      console.log("Processing logo:", logoFile.path);

      const duration = await getVideoDurationSeconds(videoFile.path);
      console.log("Video duration:", duration);

      const selectedFramePath = useGemini
        ? await selectFrameGemini(videoFile.path, duration, tempPaths)
        : await selectFrameLocal(videoFile.path, duration, tempPaths);

      console.log(useGemini ? "Generating background with Gemini..." : "Loading local background...");
      const bgImg = useGemini
        ? await loadBackgroundGemini()
        : await loadBackgroundImage();

      const michelleImg = await loadImage(selectedFramePath);
      const logoImg = await loadImage(logoFile.path);

      console.log("Compositing layouts...");

      const drawMichelle = (
        ctx: any,
        img: any,
        x: number,
        y: number,
        w: number,
        h: number
      ) => {
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(img, x, y, w, h);
        ctx.shadowBlur = 40;
        ctx.shadowColor = "rgba(242, 125, 38, 0.5)";
        ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.restore();
      };

      const canvas1 = createCanvas(1920, 1080);
      const ctx1 = canvas1.getContext("2d");
      ctx1.drawImage(bgImg as any, 0, 0, 1920, 1080);
      drawMichelle(ctx1, michelleImg, 1100, 100, 700, 900);
      ctx1.drawImage(logoImg, 80, 80, 180, 180);
      ctx1.fillStyle = "white";
      ctx1.shadowBlur = 20;
      ctx1.shadowColor = "rgba(0,0,0,0.5)";
      ctx1.textAlign = "left";
      ctx1.font = `bold 72px ${titleFontFamily}`;
      wrapText(ctx1, episodeTitle, 100, 480, 900, 84);
      ctx1.shadowBlur = 0;
      ctx1.fillStyle = "rgba(242, 125, 38, 0.8)";
      ctx1.fillRect(100, 950, 300, 60);
      ctx1.fillStyle = "white";
      ctx1.font = `bold 30px ${titleFontFamily}`;
      ctx1.textAlign = "center";
      ctx1.fillText(`EPISODE #${episodeNumber}`, 250, 990);

      const canvas2 = createCanvas(1080, 1920);
      const ctx2 = canvas2.getContext("2d");
      ctx2.drawImage(bgImg as any, -420, 0, 1920, 1920);
      ctx2.drawImage(logoImg, 440, 120, 200, 200);
      ctx2.fillStyle = "rgba(242, 125, 38, 0.8)";
      ctx2.fillRect(440, 350, 200, 40);
      ctx2.fillStyle = "white";
      ctx2.font = `bold 20px ${titleFontFamily}`;
      ctx2.textAlign = "center";
      ctx2.fillText(`EPISODE #${episodeNumber}`, 540, 378);
      ctx2.font = `bold 56px ${titleFontFamily}`;
      wrapText(ctx2, episodeTitle, 540, 520, 900, 68);
      drawMichelle(ctx2, michelleImg, 140, 1000, 800, 900);

      const zip = new JSZip();
      zip.file("horizontal.png", canvas1.toBuffer("image/png"));
      zip.file("vertical.png", canvas2.toBuffer("image/png"));
      const zipContent = await zip.generateAsync({ type: "nodebuffer" });

      cleanupPaths(tempPaths);

      res.set("Content-Type", "application/zip");
      res.set(
        "Content-Disposition",
        `attachment; filename=podcast-assets-${episodeNumber}.zip`
      );
      res.send(zipContent);
    } catch (error: any) {
      console.error("Processing error:", error);
      cleanupPaths(tempPaths);
      const message =
        error?.message ||
        (typeof error === "string" ? error : "Processing failed");
      if (!res.headersSent) {
        res.status(500).json({ error: message });
      }
    }
  }
);

app.use(
  (
    err: any,
    _req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res
          .status(400)
          .json({ error: `File too large. Max ${MAX_UPLOAD_MB}MB.` });
      }
      return res.status(400).json({ error: err.message });
    }
    if (err) {
      return res.status(400).json({ error: err.message || "Upload error" });
    }
    next();
  }
);

if (process.env.NODE_ENV !== "production") {
  try {
    console.log("Initializing Vite server...");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
    console.log("Vite middleware attached.");
  } catch (e) {
    console.error("Failed to initialize Vite server:", e);
  }
} else {
  app.use(express.static(path.join(__dirname, "dist")));
}

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
