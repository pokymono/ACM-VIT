// Run against the dev server: node scripts/check-campus.mjs [port]
import assert from "node:assert/strict";
import { chromium } from "../node_modules/playwright-core/index.mjs";

const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true,
    args: ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])],
});
try {
    const url = `http://127.0.0.1:${process.argv[2] || "4321"}/`;
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    const errors = [], requests = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    page.on("request", (request) => requests.push(request.url()));
    await page.goto(url, { waitUntil: "load", timeout: 60000 });
    await page.waitForFunction(() => document.querySelector("[data-scene-canvas]")?.dataset.sceneState === "ready", null, { timeout: 60000 });
    await page.waitForFunction(() => getComputedStyle(document.getElementById("preloader")).display === "none", null, { timeout: 20000 });
    assert.equal(await page.locator("[data-fwd-video], [data-scroll-frames]").count(), 0);
    assert(requests.some((url) => url.endsWith("filament.wasm")), "WASM must load");
    assert(!requests.some((url) => /scroll-video-frames|videos-(dark|light)-bg/.test(url)), "The scene must not fetch video frames");

    const motion = await page.evaluate(async () => {
        const element = document.querySelector("[data-scroll-video-container]");
        const rect = element.getBoundingClientRect();
        const distance = (rect.height - innerHeight) * .55;
        const intervals = [], renderIntervals = [];
        let start = 0, previousTime = 0, previousFrame = 0, backwardStep = 0;
        let previousRender = window.__campus3d.renderedFrames, previousRenderTime = 0;
        await new Promise((resolve) => {
            const tick = (now) => {
                if (!start) start = now;
                if (previousTime) intervals.push(now - previousTime);
                const rendered = window.__campus3d.renderedFrames;
                if (rendered !== previousRender) {
                    if (previousRenderTime) renderIntervals.push(now - previousRenderTime);
                    previousRenderTime = now;
                    previousRender = rendered;
                }
                const frame = window.__campus3d.frame;
                backwardStep = Math.max(backwardStep, previousFrame - frame);
                previousFrame = frame;
                previousTime = now;
                const progress = Math.min(1, (now - start) / 2400);
                window.scrollTo(0, rect.top + distance * progress);
                if (progress < 1) requestAnimationFrame(tick);
                else resolve();
            };
            requestAnimationFrame(tick);
        });
        intervals.sort((a, b) => a - b);
        renderIntervals.sort((a, b) => a - b);
        return {
            frames: intervals.length,
            renderedFrames: renderIntervals.length,
            p95FrameMs: intervals[Math.floor(intervals.length * .95)],
            p95RenderMs: renderIntervals[Math.floor(renderIntervals.length * .95)],
            backwardStep,
        };
    });
    assert(motion.frames > 40 && motion.backwardStep < .1, "Continuous scrolling must advance the camera smoothly");
    assert(motion.renderedFrames > motion.frames * .6, "The GPU must keep presenting new frames during scrolling");

    await page.evaluate(() => {
        const element = document.querySelector("[data-scroll-video-container]");
        const rect = element.getBoundingClientRect();
        window.scrollTo(0, window.scrollY + rect.top + (rect.height - innerHeight) * .55);
    });
    await page.waitForFunction(() => window.__campus3d.frame > 90, null, { timeout: 15000 });
    const forwardFrame = await page.evaluate(() => window.__campus3d.frame);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForFunction(() => window.__campus3d.frame < 1, null, { timeout: 15000 });

    await page.evaluate(() => {
        const element = document.querySelector("[data-scroll-video-container]");
        window.scrollTo(0, scrollY + element.getBoundingClientRect().top + (element.offsetHeight - innerHeight) * 44.5 / 189);
    });
    await page.waitForFunction(() => Math.abs(window.__campus3d.frame - 44.5) < .1);
    const hold = await page.evaluate(async () => {
        const scene = window.__campus3d;
        const element = document.querySelector("[data-scroll-video-container]");
        const top = scrollY + element.getBoundingClientRect().top;
        const distance = element.offsetHeight - innerHeight;
        const before = scene.renderedFrames;
        await new Promise((resolve) => {
            let start;
            const tick = (now) => {
                start ??= now;
                const progress = Math.min(1, (now - start) / 1000);
                scrollTo(0, top + distance * (44.5 + progress) / 189);
                if (progress < 1) requestAnimationFrame(tick);
                else resolve();
            };
            requestAnimationFrame(tick);
        });
        return { renders: scene.renderedFrames - before, frame: scene.frame };
    });
    assert(hold.frame > 45 && hold.frame < 46, "Scroll progress must advance through a camera hold");
    assert.equal(hold.renders, 0, "A stationary camera must reuse the rendered image while scrolling");

    await page.waitForTimeout(1200);
    const idleRenders = await page.evaluate(() => window.__campus3d.renderedFrames);
    await page.waitForTimeout(350);
    assert.equal(await page.evaluate(() => window.__campus3d.renderedFrames), idleRenders, "Idle scenes must not render");

    await page.evaluate(() => {
        Object.defineProperty(document, "hidden", { configurable: true, value: true });
        document.dispatchEvent(new Event("visibilitychange"));
        const element = document.querySelector("[data-scroll-video-container]");
        scrollTo(0, scrollY + element.getBoundingClientRect().top + (element.offsetHeight - innerHeight) * 70 / 189);
    });
    await page.waitForTimeout(250);
    assert.equal(await page.evaluate(() => window.__campus3d.renderedFrames), idleRenders, "Hidden pages must not render");
    await page.evaluate(() => {
        delete document.hidden;
        document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForFunction((before) => window.__campus3d.renderedFrames > before && Math.abs(window.__campus3d.frame - 70) < .2, idleRenders);

    await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
    await page.waitForFunction(() => {
        const source = document.querySelector("[data-scene-canvas]");
        const probe = document.createElement("canvas"); probe.width = 64; probe.height = 36;
        const ctx = probe.getContext("2d"); ctx.drawImage(source, 0, 0, 64, 36);
        const pixels = ctx.getImageData(0, 0, 64, 36).data;
        let background = 0;
        for (let i = 0; i < pixels.length; i += 4) {
            if (Math.abs(pixels[i] - 192) < 4 && Math.abs(pixels[i + 1] - 175) < 4 && Math.abs(pixels[i + 2] - 165) < 4) background++;
        }
        return background > 64 * 36 * .5;
    }, null, { timeout: 10000 });
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForFunction(() => {
        const canvas = document.querySelector("[data-scene-canvas]");
        const scale = 1 / Math.max(375 / 1920, 812 / 1080);
        return canvas.width === Math.round(375 * scale) && canvas.height === 1080;
    });
    assert.deepEqual(errors, [], "Browser errors");

    const failed = await browser.newPage();
    await failed.route(/\/models\/campus-wireframe\.glb(?:\.gz)?$/, (route) => route.fulfill({ status: 404, body: "missing" }));
    await failed.goto(url, { waitUntil: "load", timeout: 60000 });
    await failed.waitForFunction(() => document.querySelector("[data-scene-canvas]")?.dataset.sceneState === "error", null, { timeout: 20000 });
    await failed.waitForFunction(() => getComputedStyle(document.getElementById("preloader")).display === "none", null, { timeout: 20000 });
    const fallback = await browser.newPage();
    await fallback.route("**/models/campus-wireframe.glb.gz", (route) => route.fulfill({ status: 404, body: "missing" }));
    await fallback.goto(url, { waitUntil: "load", timeout: 60000 });
    await fallback.waitForFunction(() => document.querySelector("[data-scene-canvas]")?.dataset.sceneState === "ready", null, { timeout: 20000 });
    const legacy = await browser.newPage();
    await legacy.addInitScript(() => { delete window.DecompressionStream; });
    await legacy.goto(url, { waitUntil: "load", timeout: 60000 });
    await legacy.waitForFunction(() => document.querySelector("[data-scene-canvas]")?.dataset.sceneState === "ready", null, { timeout: 20000 });
    console.log(JSON.stringify({ wasm: true, videoRequests: 0, motion, forwardFrame, reverseScroll: true, hold, idleRenders: 0, visibilityResume: true, lightTheme: true, mobileResize: true, missingModel: "handled" }));
} finally {
    await browser.close();
}
