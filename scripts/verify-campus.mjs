// Renders the real site scene (Filament/WASM) at given video frames in headless Chrome and
// compares it with the original video frames.
//   node scripts/verify-campus.mjs out.jpg [frames, e.g. 0,20,40 | all:8]
import { chromium } from "../node_modules/playwright-core/index.mjs";
import fs from "node:fs";
import assert from "node:assert/strict";

const [out = "verify.jpg", spec = "all:10", port = "4321"] = process.argv.slice(2);
const frames = spec.startsWith("all:")
    ? Array.from({ length: Math.ceil(190 / +spec.slice(4)) }, (_, i) => i * +spec.slice(4)).concat([189]).filter((v, i, a) => a.indexOf(v) === i)
    : spec.split(",").map(Number);

const b = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true,
    args: ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])],
});
try {
const errors = [];
const pg = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
pg.on("pageerror", (e) => errors.push(String(e)));
await pg.goto(`http://localhost:${port}/`, { waitUntil: "load", timeout: 180000 });
await pg.waitForFunction(() => window.__campus3d, null, { timeout: 180000 });

await pg.waitForFunction(() => !document.getElementById("preloader") || getComputedStyle(document.getElementById("preloader")).display === "none", null, { timeout: 20000 });
await pg.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
const res = await pg.evaluate(async (frames) => {
    const W = 640, H = 360, N = W * H, CAP = 20;
    const raf = () => new Promise((r) => requestAnimationFrame(() => r()));
    const t = document.createElement("canvas"); t.width = W; t.height = H;
    const tx = t.getContext("2d", { willReadFrequently: true });
    const dt = (m) => {
        const d = new Float32Array(N); for (let i = 0; i < N; i++) d[i] = m[i] ? 0 : 1e6;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; let v = d[i]; if (x > 0) v = Math.min(v, d[i - 1] + 3); if (y > 0) { v = Math.min(v, d[i - W] + 3); if (x > 0) v = Math.min(v, d[i - W - 1] + 4); if (x < W - 1) v = Math.min(v, d[i - W + 1] + 4); } d[i] = v; }
        for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; let v = d[i]; if (x < W - 1) v = Math.min(v, d[i + 1] + 3); if (y < H - 1) { v = Math.min(v, d[i + W] + 3); if (x < W - 1) v = Math.min(v, d[i + W + 1] + 4); if (x > 0) v = Math.min(v, d[i + W - 1] + 4); } d[i] = v; }
        for (let i = 0; i < N; i++) d[i] = Math.min(d[i] / 3, CAP); return d;
    };
    const mask = (data) => { const m = new Uint8Array(N); let c = 0; for (let i = 0; i < N; i++) if ((data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3 > 38) { m[i] = 1; c++; } return [m, c]; };
    const cols = 4, rows = Math.ceil(frames.length / cols);
    const sheet = document.createElement("canvas"); sheet.width = W * cols; sheet.height = H * rows; const sx = sheet.getContext("2d");
    const scores = [];
    for (let i = 0; i < frames.length; i++) {
        const f = frames[i];
        const sample = window.__campus3d.referenceFrames?.[f] ?? f;
        // Let Filament's buffered GPU frames settle before reading the canvas.
        let cv;
        for (let settle = 0; settle < 6; settle++) {
            cv = window.__campus3d.setFrame(sample);
            await raf();
        }
        tx.fillStyle = "#000"; tx.fillRect(0, 0, W, H); tx.drawImage(cv, 0, 0, W, H); const r = tx.getImageData(0, 0, W, H);
        const img = new Image(); img.src = `/scroll-video-frames/dark/${String(f + 1).padStart(4, "0")}.webp`; await img.decode();
        tx.drawImage(img, 0, 0, W, H); const v = tx.getImageData(0, 0, W, H);
        const [mr, cr] = mask(r.data), [mv, cv2] = mask(v.data);
        const dv = dt(mv), dr = dt(mr); let a = 0, bb = 0;
        for (let p = 0; p < N; p++) { if (mr[p]) a += dv[p]; if (mv[p]) bb += dr[p]; }
        scores.push([f, cr ? a / cr : CAP, cv2 ? bb / cv2 : CAP, cr, cv2]);
        const o = sx.createImageData(W, H);
        for (let p = 0; p < v.data.length; p += 4) { o.data[p] = v.data[p]; o.data[p + 1] = r.data[p + 1]; o.data[p + 2] = 0; o.data[p + 3] = 255; }
        sx.putImageData(o, (i % cols) * W, Math.floor(i / cols) * H);
        sx.fillStyle = "#fff"; sx.font = "16px sans-serif"; sx.fillText(String(f), (i % cols) * W + 6, Math.floor(i / cols) * H + 18);
    }
    return { url: sheet.toDataURL("image/jpeg", 0.85), scores };
}, frames);
assert.deepEqual(errors, [], "Browser errors");
assert(res.scores.every((s) => s[3] > 500), "The scene must render at every checked frame");
fs.writeFileSync(out.replace(/\.[^.]+$/, "") + ".json", JSON.stringify({ width: 640, height: 360, scores: res.scores }, null, 2));
fs.writeFileSync(out, Buffer.from(res.url.split(",")[1], "base64"));
// scores are in px at 640x360 (x3 for full-res px)
console.log("frame: site->video px, video->site px (at 640x360)");
console.log(res.scores.map((s) => `${s[0]}: ${s[1].toFixed(2)} / ${s[2].toFixed(2)}`).join("   "));
const mean = (k) => (res.scores.reduce((t, s) => t + s[k], 0) / res.scores.length).toFixed(3);
console.log("mean site->video", mean(1), " mean video->site", mean(2));
} finally {
    await b.close();
}
