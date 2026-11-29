// node scripts/check-events.mjs [port or URL]
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { chromium } from "../node_modules/playwright-core/index.mjs";

// Production SWork markup and styles: upstream/main@90cb6a8.
const source = readFileSync(new URL("../src/sections/Events.astro", import.meta.url), "utf8");
const appearance = source.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "");
assert.equal(createHash("sha256").update(appearance).digest("hex"), "1d124fd5290aada1d9c1bfc3c18f765760e21f324294be3decaa39451b47fbd2", "Performance changes must preserve Events markup and styles");
const url = /^https?:/.test(process.argv[2] || "") ? process.argv[2] : `http://127.0.0.1:${process.argv[2] || "4321"}/`;
const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true,
    args: ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])],
});
try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    await page.goto(url, { waitUntil: "load", timeout: 60000 });
    await page.waitForFunction(() => getComputedStyle(document.getElementById("preloader")).display === "none", null, { timeout: 60000 });
    const seek = async (progress) => {
        await page.evaluate((progress) => {
            const root = document.querySelector(".s-work");
            scrollTo(0, scrollY + root.getBoundingClientRect().top + (root.offsetHeight - innerHeight) * progress);
        }, progress);
        await page.waitForFunction(() => document.querySelector(".s__scene__letter"));
        await page.waitForTimeout(1500);
    };
    const ghosts = () => page.locator(".s__scene__letter").evaluateAll((elements) => elements.map((el) => Number(el.style.getPropertyValue("--progress"))));
    await seek(.15);
    assert.equal(await page.locator(".s-work .s__viewport").count(), 1, "Production viewport and mask structure");
    assert.equal(await page.locator(".s__scene__letter-shadow").count(), 0, "Production uses the original CSS letter shadows");
    assert.equal(await page.locator(".s-work a-work a").count(), 0, "Production cassettes are display-only");
    assert.equal(await page.locator(".s-work .s__scene__work--cta").count(), 0, "Production has no added CTA cassette");
    assert.equal(await page.locator(".js-scene").evaluate((el) => Number(el.style.getPropertyValue("--state"))), 0, "Production holds the stacked title through its longer intro");
    await page.waitForFunction(() => [...document.querySelectorAll(".s-work img.js-video")].every((img) => img.complete && img.naturalWidth > 0));
    assert.equal(await page.locator(".s-work a-work").count(), await page.locator(".s-work img.js-video").count());
    const initial = await ghosts();
    assert(initial.length > 0 && initial.every(Number.isFinite));
    await seek(.45);
    const forward = await ghosts();
    assert.notDeepEqual(forward, initial, "Production letters must move after the intro");
    assert.equal(await page.locator(".js-scene").evaluate((el) => Number(el.style.getPropertyValue("--state"))), 1);
    await seek(.7);
    assert.notDeepEqual(await ghosts(), forward, "Letters continue moving with the original progress loop");
    await seek(.45);
    const reverse = await ghosts();
    assert(reverse.every((value, i) => {
        const delta = Math.abs(value - forward[i]);
        return Math.min(delta, Math.abs(delta - 1 / .7)) < .002;
    }), "Reverse scrolling must restore the pose within the production easing threshold");
    await seek(.995);
    assert.equal(await page.locator(".js-scene").evaluate((el) => Number(el.style.getPropertyValue("--state"))), 0, "Production closing wrap");
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(800);
    await seek(.4);
    const mobile = await ghosts();
    assert(mobile.length > 0 && mobile.every(Number.isFinite));
    await seek(.65);
    assert.notDeepEqual(await ghosts(), mobile, "Production mobile scrolling and resize behavior");
    assert.deepEqual(errors, [], "Browser errors");
    console.log(JSON.stringify({ mainBranchParity: true, productionViewport: true, intro: true, closing: true, forwardScroll: true, reverseScroll: true, mobileResize: true, postersReady: true }));
} finally {
    await browser.close();
}
