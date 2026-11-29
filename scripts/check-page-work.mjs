// node scripts/check-page-work.mjs [URL]
import assert from "node:assert/strict";
import { chromium } from "../node_modules/playwright-core/index.mjs";

const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true,
    args: ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])],
});
try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    await page.addInitScript(() => {
        window.__nudges = [];
        addEventListener("cue:nudge", (event) => window.__nudges.push(event.detail));
    });
    await page.goto(process.argv[2] || "http://127.0.0.1:4321/", { waitUntil: "load", timeout: 60000 });
    await page.waitForFunction(() => getComputedStyle(document.getElementById("preloader")).display === "none", null, { timeout: 60000 });
    const client = await page.context().newCDPSession(page);
    await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });

    const rotations = await page.locator(".rotate-svg").evaluateAll((icons) => icons.map((icon) => {
        const animation = icon.getAnimations()[0];
        const timing = animation.effect.getTiming();
        const previous = animation.currentTime;
        const wasRunning = animation.playState === "running";
        const startTime = animation.startTime;
        animation.pause();
        animation.currentTime = 1250;
        const matrix = new DOMMatrix(getComputedStyle(icon).transform);
        animation.currentTime = previous;
        if (wasRunning) {
            animation.play();
            animation.startTime = startTime;
        }
        return { duration: timing.duration, iterations: timing.iterations === Infinity, easing: timing.easing, a: matrix.a, b: matrix.b };
    }));
    assert.equal(rotations.length, 2);
    for (const rotation of rotations) {
        assert.equal(rotation.duration, 5000);
        assert.equal(rotation.iterations, true);
        assert.equal(rotation.easing, "linear");
        assert(Math.abs(rotation.a) < .00001 && Math.abs(rotation.b - 1) < .00001, "Same clockwise quarter turn after 1.25 seconds");
    }

    const icon = page.locator(".rotate-svg").first();
    await page.waitForFunction(() => document.querySelector(".rotate-svg").getAnimations()[0].playbackRate === 0);
    await icon.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector(".rotate-svg").getAnimations()[0].playbackRate === 1);
    const startTime = await icon.evaluate((el) => el.getAnimations()[0].startTime);
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForFunction(() => document.querySelector(".rotate-svg").getAnimations()[0].playbackRate === 0);
    const heldTime = await icon.evaluate((el) => el.getAnimations()[0].currentTime);
    await page.waitForTimeout(400);
    assert.equal(await icon.evaluate((el) => el.getAnimations()[0].currentTime), heldTime, "Offscreen loops must stop sampling frames");
    await icon.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector(".rotate-svg").getAnimations()[0].playbackRate === 1);
    const resumed = await icon.evaluate((el) => {
        const animation = el.getAnimations()[0];
        return { start: animation.startTime, time: animation.currentTime, clock: document.timeline.currentTime };
    });
    assert.equal(resumed.start, startTime, "Re-entry must retain the original animation clock");
    assert(Math.abs(resumed.time - (resumed.clock - startTime)) < .01, "Re-entry must catch up to the exact original phase");
    await page.locator(".blogs-marquee").scrollIntoViewIfNeeded();
    await page.locator(".blogs-marquee").hover();
    await page.waitForFunction(() => document.querySelector(".marquee-row").getAnimations()[0].playState === "paused");
    await page.mouse.move(0, 0);
    await page.waitForFunction(() => document.querySelector(".marquee-row").getAnimations()[0].playState === "running");

    const playerSweep = () => page.locator("#cp-player").evaluate((el) => document.getAnimations().find((animation) => animation.effect.target === el && animation.animationName === "cpGlassSweep").playbackRate);
    assert.equal(await playerSweep(), 0, "Closed music controls must not animate invisibly");
    await page.locator("#cp-toggle").click();
    assert.equal(await playerSweep(), 1, "Opening music controls must restore the sheen");
    await page.waitForTimeout(600);
    await page.locator("#cp-minimize").click();
    await page.waitForTimeout(500);
    assert.equal(await playerSweep(), 0);

    const seek = async (progress) => {
        await page.evaluate((progress) => {
            const section = document.querySelector(".s-work");
            scrollTo(0, scrollY + section.getBoundingClientRect().top + (section.offsetHeight - innerHeight) * progress);
        }, progress);
        await page.waitForTimeout(1800);
    };
    const idleWrites = () => page.evaluate(async () => {
        const counts = { icons: 0, events: 0 };
        const observers = [];
        for (const [name, selector] of [["icons", ".rotate-svg"], ["events", ".s-work"]]) {
            for (const element of document.querySelectorAll(selector)) {
                const observer = new MutationObserver((records) => counts[name] += records.length);
                observer.observe(element, { attributes: true, subtree: true });
                observers.push(observer);
            }
        }
        await new Promise((resolve) => setTimeout(resolve, 1200));
        observers.forEach((observer) => observer.disconnect());
        return counts;
    });
    await seek(.45);
    assert.deepEqual(await idleWrites(), { icons: 0, events: 0 }, "Settled/offscreen animations must not rewrite inline styles every frame");
    await page.evaluate(() => { window.__nudges = []; });
    await page.evaluate(async () => {
        const start = scrollY;
        for (let i = 1; i <= 60; i++) {
            scrollTo(0, start + i * 3);
            await new Promise(requestAnimationFrame);
        }
    });
    assert.equal(await page.evaluate(() => window.__nudges.length), 0, "Scrolling within the same nudge section must not dispatch unchanged state");
    await seek(.7);
    const before = await page.locator(".s__scene__letter").first().getAttribute("style");
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(600);
    assert.deepEqual(await idleWrites(), { icons: 0, events: 0 }, "Leaving Events must stop background style writes");
    await seek(.45);
    assert.notEqual(await page.locator(".s__scene__letter").first().getAttribute("style"), before, "Events must resume after leaving and re-entering");
    const nudges = await page.evaluate(() => window.__nudges);
    assert(nudges.some((nudge) => nudge.active) && nudges.some((nudge) => !nudge.active), "Changed nudge states must still reach navigation");
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ rotationParity: true, offscreenSuspension: true, exactPhaseResume: true, hoverPause: true, musicControls: true, idleStyleWrites: 0, unchangedNudgeEvents: 0, eventsResume: true, cpuSlowdown: 4 }));
} finally {
    await browser.close();
}
