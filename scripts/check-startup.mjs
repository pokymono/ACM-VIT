// node scripts/check-startup.mjs [URL] [--throttled]
import assert from "node:assert/strict";
import { chromium } from "../node_modules/playwright-core/index.mjs";

const url = process.argv.find((arg) => /^https?:/.test(arg)) || "http://127.0.0.1:4321/";
const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true,
    args: ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])],
});
try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [], requests = [], responses = new Map();
    page.on("pageerror", (error) => errors.push(String(error)));
    page.on("request", (request) => requests.push(request.url()));
    page.on("response", async (response) => { responses.set(response.url(), await response.allHeaders()); });
    await page.addInitScript(() => {
        window.__startup = { scene: null, visible: null, resources: [], sectionDecodes: [] };
        const decode = HTMLImageElement.prototype.decode;
        HTMLImageElement.prototype.decode = function () {
            if (this.closest("#partners, #team, .s-work")) window.__startup.sectionDecodes.push(this.src);
            return decode.call(this);
        };
        window.addEventListener("campus-scene-ready", () => { window.__startup.scene = performance.now(); });
        document.addEventListener("DOMContentLoaded", () => {
            const wrapper = document.getElementById("cassette-wrapper");
            new MutationObserver(() => {
                if (wrapper.classList.contains("cassette-loaded")) {
                    const entrance = wrapper.getAnimations().find((animation) => animation.animationName === "cassetteEntrance");
                    window.__startup.entranceFinished = !entrance || entrance.playState === "finished";
                }
            }).observe(wrapper, { attributes: true, attributeFilter: ["class"] });
        });
        window.addEventListener("preloader:done", () => {
            window.__startup.visible = performance.now();
            window.__startup.sectionImages = ["#partners", "#team", ".s-work"].map((selector) => ({
                selector,
                images: [...document.querySelectorAll(`${selector} img`)].filter((img) => selector !== ".s-work" || img.matches(".js-video")).map((img) => ({
                    url: img.currentSrc || img.src,
                    ready: img.complete && img.naturalWidth > 0,
                })),
            }));
            window.__startup.resources = performance.getEntriesByType("resource").map((entry) => ({
                url: entry.name, bytes: entry.encodedBodySize, start: entry.startTime, end: entry.responseEnd,
            }));
        });
    });
    const cdp = await page.context().newCDPSession(page);
    if (process.argv.includes("--photo-fallback")) {
        await page.route("**/board/2026/aswani-kumar-cherukuri.webp", (route) => route.fulfill({ status: 404, body: "missing" }));
    }
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    if (process.argv.includes("--throttled")) {
        await cdp.send("Network.emulateNetworkConditions", {
            offline: false, latency: 100, downloadThroughput: 1_000_000, uploadThroughput: 1_000_000,
        });
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    }
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
    await page.waitForFunction(() => window.__startup.visible !== null && document.querySelector("[data-scene-canvas]")?.dataset.sceneState === "ready", null, { timeout: 60000 });
    assert.equal(await page.locator("#preloader image").count(), 0, "Other pages' loader art must not appear in the homepage loader");
    assert(!requests.some((url) => /fonts\.(googleapis|gstatic)\.com/.test(url)), "Fonts must load from the site without a third-party connection");
    assert.equal(await page.getByAltText("ACM-W bento", { exact: true }).getAttribute("loading"), "lazy", "Distant artwork must not be forced into the startup queue");
    const startup = await page.evaluate(() => window.__startup);
    assert.deepEqual(startup.sectionDecodes, [], "Parallel downloads must not force full-resolution decoding of all offscreen section images");
    assert.equal(await page.locator("astro-dev-toolbar").count(), 0, "Preview audits must not measure offscreen artwork while scrolling");
    if (process.argv.includes("--photo-fallback")) {
        assert(startup.sectionImages.flatMap((section) => section.images).some((img) => img.url.endsWith("/board/2026/aswani-kumar-cherukuri.png") && img.ready), "The loader must wait for the original photo fallback to finish");
    }
    const sectionDownloads = startup.sectionImages.map(({ selector, images }) => {
        assert(images.length > 0, `${selector} must contain preload images`);
        assert(images.every((img) => img.ready), `${selector} images must be ready before the loader opens: ${JSON.stringify(images.filter((img) => !img.ready))}`);
        const urls = new Set(images.map((img) => img.url));
        return startup.resources.filter((entry) => urls.has(entry.url));
    });
    const lastGroupStart = Math.max(...sectionDownloads.map((entries) => Math.min(...entries.map((entry) => entry.start))));
    assert(sectionDownloads.every((entries) => entries.some((entry) => entry.end > lastGroupStart)), "Partners, board and event artwork must load in parallel");
    assert(startup.scene <= startup.visible, "The first campus frame must be ready before the loader disappears");
    assert(startup.entranceFinished, "The complete cassette entrance must play before the logo reveal");
    const modelRequests = requests.filter((url) => /\/models\/campus-wireframe(?:-[a-f0-9]+)?\.glb/.test(url));
    assert.equal(modelRequests.length, 1, "The model preload must be reused by the renderer");
    assert(/\.(gz|br)$/.test(modelRequests[0]), "Modern browsers must use the lossless compressed model");
    const wasmRequests = requests.filter((url) => /\/filament\/filament(?:-[a-f0-9]+)?\.wasm(?:\.br)?$/.test(url));
    assert.equal(wasmRequests.length, 1, "The runtime must not download twice");
    if (modelRequests[0].endsWith(".br")) {
        for (const url of [modelRequests[0], wasmRequests[0]]) {
            assert(["br", "gzip", "zstd"].includes(responses.get(url)["content-encoding"]), "Binary assets must use native HTTP decompression");
            assert(responses.get(url)["cache-control"].includes("immutable"), "Fingerprint assets must be reusable without revalidation");
        }
        assert(responses.get(wasmRequests[0])["content-type"].startsWith("application/wasm"), "Streaming compilation requires the WASM content type");
    }
    await page.getByAltText("ACM-W bento", { exact: true }).scrollIntoViewIfNeeded();
    await page.waitForFunction(() => {
        const img = document.querySelector('img[alt="ACM-W bento"]');
        return img?.complete && img.naturalWidth > 0;
    }, null, { timeout: 30000 });
    assert.deepEqual(errors, [], "Browser errors");
    if (modelRequests[0].endsWith(".br")) {
        const fallback = await browser.newPage();
        await fallback.route("**/*.br", (route) => route.fulfill({ status: 404, body: "missing" }));
        await fallback.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
        await fallback.waitForFunction(() => document.querySelector("[data-scene-canvas]")?.dataset.sceneState === "ready", null, { timeout: 30000 });
        await fallback.close();
        const buffered = await browser.newPage();
        await buffered.addInitScript(() => { WebAssembly.compileStreaming = undefined; });
        await buffered.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
        await buffered.waitForFunction(() => document.querySelector("[data-scene-canvas]")?.dataset.sceneState === "ready", null, { timeout: 30000 });
        await buffered.close();
    }
    console.log(JSON.stringify({
        visibleMs: Math.round(startup.visible), sceneMs: Math.round(startup.scene),
        startupRequests: startup.resources.length,
        startupBytes: startup.resources.reduce((total, entry) => total + entry.bytes, 0),
        modelRequests: modelRequests.length, laterArtwork: "loaded", browserErrors: errors,
        preloadedSections: startup.sectionImages.map(({ selector, images }) => ({ selector, images: images.length })),
    }));
} finally {
    await browser.close();
}
