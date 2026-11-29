// node scripts/check-touch-work.mjs [URL]
import assert from "node:assert/strict";
import { chromium } from "../node_modules/playwright-core/index.mjs";

const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true,
    args: ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])],
});
const url = process.argv[2] || "http://127.0.0.1:4321/";
const errors = [];
async function ready(page) {
    page.on("pageerror", (error) => errors.push(String(error)));
    await page.goto(url, { waitUntil: "load", timeout: 60000 });
    await page.waitForFunction(() => getComputedStyle(document.getElementById("preloader")).display === "none", null, { timeout: 60000 });
    await page.waitForTimeout(1000);
}
try {
    const page = await browser.newPage({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
    await page.addInitScript(() => {
        Math.random = () => .31415926535;
        window.__variantEvents = 0;
        window.__scaleWrites = 0;
        addEventListener("variants-mounted", () => window.__variantEvents++);
        const original = CSSStyleDeclaration.prototype.setProperty;
        CSSStyleDeclaration.prototype.setProperty = function (name, ...args) {
            if (this === document.documentElement.style && ["--brand-logo-scale", "--nav-bar-scale"].includes(name)) window.__scaleWrites++;
            return original.call(this, name, ...args);
        };
    });
    await ready(page);
    const client = await page.context().newCDPSession(page);
    await client.send("Emulation.setCPUThrottlingRate", { rate: 6 });
    const seek = async (progress) => {
        await page.locator(".s-work").evaluate((section, progress) => {
            scrollTo(0, scrollY + section.getBoundingClientRect().top + (section.offsetHeight - innerHeight) * progress);
        }, progress);
        await page.waitForFunction(() => document.querySelector(".s__scene__letter"));
        await page.waitForTimeout(900);
    };
    const pose = () => page.locator(".s-work").evaluate((root) => ({
        mask: root.querySelector(".js-mask-path-inner").getAttribute("d"),
        transforms: [...root.querySelectorAll(".s__scene__letter, a-work")].map((el) => Array.from(new DOMMatrix(getComputedStyle(el).transform).toFloat64Array())),
    }));
    await seek(.45);
    const originalPose = await pose();
    await page.evaluate(() => {
        window.__ghost = document.querySelector(".s__scene__letter");
        window.__variantEvents = window.__scaleWrites = 0;
        window.__campusFrames = window.__campus3d?.renderedFrames;
        window.__startY = scrollY;
        const height = innerHeight, visualHeight = visualViewport.height;
        window.__heightDescriptor = Object.getOwnPropertyDescriptor(window, "innerHeight");
        window.__barHeight = height;
        window.__visualHeight = visualHeight;
        Object.defineProperty(window, "innerHeight", { configurable: true, get: () => window.__barHeight });
        Object.defineProperty(visualViewport, "height", { configurable: true, get: () => window.__visualHeight });
        let step = 0;
        window.__toolbarTimer = setInterval(() => {
            const delta = Math.round(28 * (1 - Math.cos(++step * .7)));
            window.__barHeight = height - delta;
            window.__visualHeight = visualHeight - delta;
            visualViewport.dispatchEvent(new Event("resize"));
            dispatchEvent(new Event("resize"));
        }, 100);
    });
    await client.send("Input.synthesizeScrollGesture", { x: 180, y: 500, yDistance: -650, speed: 700, gestureSourceType: "touch" });
    await page.evaluate(() => {
        clearInterval(window.__toolbarTimer);
        Object.defineProperty(window, "innerHeight", window.__heightDescriptor);
        delete visualViewport.height;
        visualViewport.dispatchEvent(new Event("resize"));
        dispatchEvent(new Event("resize"));
    });
    await page.waitForTimeout(600);
    const toolbar = await page.evaluate(() => ({
        variants: window.__variantEvents,
        scaleWrites: window.__scaleWrites,
        sameLetters: window.__ghost.isConnected,
        campusFrames: window.__campusFrames === undefined ? null : window.__campus3d.renderedFrames - window.__campusFrames,
        scrolled: scrollY - window.__startY,
    }));
    assert.equal(toolbar.variants, 0, "Toolbar movement must not rerun responsive component initialization");
    assert.equal(toolbar.scaleWrites, 0, "Height-only changes must not rewrite width-based root styles");
    assert(toolbar.sameLetters, "Toolbar movement must not rebuild Events letters");
    if (toolbar.campusFrames !== null) assert.equal(toolbar.campusFrames, 0, "Hidden campus must not redraw on toolbar movement");
    assert(toolbar.scrolled > 500, "Native touch scrolling must continue during toolbar changes");
    await seek(.45);
    const restoredPose = await pose();
    assert.equal(restoredPose.mask, originalPose.mask);
    assert.equal(restoredPose.transforms.length, originalPose.transforms.length);
    assert(restoredPose.transforms.every((matrix, i) => matrix.every((value, j) => Math.abs(value - originalPose.transforms[i][j]) < .005)), "Same scroll position must retain the original animation pose");

    await page.locator(".partners-marquee").scrollIntoViewIfNeeded();
    await page.waitForFunction(() => [...document.querySelectorAll(".partners-marquee-group")].every((el) => el.getAnimations()[0]?.playbackRate === 1));
    const marquee = await page.evaluate(async () => {
        const groups = [...document.querySelectorAll(".partners-marquee-group")];
        const animations = groups.map((el) => el.getAnimations()[0]);
        const clocks = animations.map((animation) => animation.startTime);
        const coverage = [];
        for (const phase of [0, 10000, 20000, 30000, 39999]) {
            animations.forEach((animation) => { animation.playbackRate = 0; animation.currentTime = phase; });
            await new Promise(requestAnimationFrame);
            coverage.push([...document.querySelectorAll(".partners-marquee-row")].map((row) =>
                [...row.querySelectorAll(".partner-casette-shell")].map((el) => el.getBoundingClientRect()).filter((rect) => rect.left < innerWidth && rect.right > 0).length
            ));
        }
        animations.forEach((animation, i) => { animation.playbackRate = 1; animation.startTime = clocks[i]; });
        return coverage;
    });
    assert(marquee.every((rows) => rows.every((visibleCards) => visibleCards >= 2)), "All partner rows must stay populated throughout the full animation loop");
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForFunction(() => [...document.querySelectorAll(".partners-marquee-group")].every((el) => el.getAnimations()[0]?.playbackRate === 0));
    await page.setViewportSize({ width: 780, height: 360 });
    await seek(.45);
    assert(await page.locator(".s__scene__letter").evaluateAll((letters) => letters.every((el) => Number.isFinite(Number(el.style.getPropertyValue("--progress"))))), "Landscape resize must rebuild valid Events geometry");
    await page.close();

    const desktop = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await ready(desktop);
    for (const width of [900, 700, 1280]) {
        await desktop.setViewportSize({ width, height: 720 });
        await desktop.waitForFunction(() => [...document.querySelectorAll("[data-variant-host]")].every((host) => {
            const query = host.dataset.variantQuery || "(max-width: 768px), (pointer: coarse)";
            return host.dataset.variantReady === (matchMedia(query).matches ? "mobile" : "desktop");
        }));
    }
    await desktop.close();
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ emulatedTouchChromium: true, cpuSlowdown: 6, toolbar, exactEventsPose: true, fullPartnerLoop: true, landscape: true, responsiveBreakpoints: true }));
} finally {
    await browser.close();
}
