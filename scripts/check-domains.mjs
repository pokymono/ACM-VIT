// node scripts/check-domains.mjs [URL]
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "../node_modules/playwright-core/index.mjs";

const originalPoses = JSON.parse(fs.readFileSync(new URL("./fixtures/domains-poses.json", import.meta.url)));
const url = process.argv[2] || "http://127.0.0.1:4321/";
const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true,
    args: ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])],
});
const errors = [];
async function ready(page) {
    page.on("pageerror", (error) => errors.push(String(error)));
    await page.goto(url, { waitUntil: "load", timeout: 60000 });
    await page.waitForFunction(() => getComputedStyle(document.getElementById("preloader")).display === "none", null, { timeout: 60000 });
    await page.locator(".domains-section img").evaluateAll((images) => Promise.all(images.map((image) => { image.loading = "eager"; return image.decode(); })));
    await page.mouse.move(-100, -100);
}
async function seek(page, phase) {
    await page.locator(".domains-section").evaluate((section, phase) => {
        const top = scrollY + section.getBoundingClientRect().top;
        scrollTo(0, top - 300 + (section.offsetHeight - innerHeight + 300) * phase);
    }, phase);
}
try {
    let checkedPoses = 0;
    for (const [viewport, phases] of Object.entries(originalPoses)) {
        const [width, height] = viewport.split("x").map(Number);
        const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
        await ready(page);
        for (const [phase, expected] of Object.entries(phases)) {
            await seek(page, Number(phase));
            await page.waitForTimeout(450);
            const cards = await page.locator(".domain-item").evaluateAll((items) => items.map((item) => {
                const frame = item.querySelector(".domain-frame"), rect = frame.getBoundingClientRect();
                return { href: item.getAttribute("href"), opacity: Number(getComputedStyle(frame).opacity), rect: { x: rect.x, y: rect.y, w: rect.width, h: rect.height } };
            }));
            assert.equal(cards.length, 5);
            cards.forEach((card, i) => {
                assert.equal(card.href, expected[i].href);
                assert(Math.abs(card.opacity - expected[i].opacity) < .005);
                for (const key of ["x", "y", "w", "h"]) assert(Math.abs(card.rect[key] - expected[i].rect[key]) < 1.5, `${viewport}, ${phase}, card ${i}: original ${key}`);
            });
            checkedPoses++;
        }
        if (width === 1280) {
            const client = await page.context().newCDPSession(page);
            await client.send("Emulation.setCPUThrottlingRate", { rate: 8 });
            const stress = await page.evaluate(async () => {
                const section = document.querySelector(".domains-section");
                const top = scrollY + section.getBoundingClientRect().top;
                const start = top - 300, range = section.offsetHeight - innerHeight + 300;
                let blankFrames = 0;
                for (const phase of [.1, .98, .1]) {
                    const at = performance.now();
                    scrollTo(0, start + range * phase);
                    await new Promise((resolve) => {
                        const sample = () => {
                            for (const img of section.querySelectorAll(".cassette-img")) {
                                const rect = img.getBoundingClientRect();
                                if (rect.right > 0 && rect.left < innerWidth && rect.bottom > 0 && rect.top < innerHeight && getComputedStyle(img).visibility === "hidden") blankFrames++;
                            }
                            if (performance.now() - at < 650) requestAnimationFrame(sample);
                            else resolve();
                        };
                        requestAnimationFrame(sample);
                    });
                }
                return blankFrames;
            });
            assert.equal(stress, 0, "Fast forward/reverse scrolling must never hide visible cassette artwork");
            await seek(page, .3);
            await page.waitForTimeout(450);
            const target = phases["0.5"][0].rect;
            const response = await page.evaluate(async (target) => {
                const section = document.querySelector(".domains-section");
                const top = scrollY + section.getBoundingClientRect().top;
                const at = performance.now();
                scrollTo(0, top - 300 + (section.offsetHeight - innerHeight + 300) * .5);
                return new Promise((resolve) => {
                    const check = () => {
                        const rect = section.querySelector(".domain-frame").getBoundingClientRect();
                        if ((Math.abs(rect.x - target.x) < 1 && Math.abs(rect.y - target.y) < 1) || performance.now() - at > 1000) resolve(performance.now() - at);
                        else requestAnimationFrame(check);
                    };
                    requestAnimationFrame(check);
                });
            }, target);
            assert(response < 500, `Domains must follow scrolling without the old long catch-up delay: ${response}ms`);
            await client.send("Emulation.setCPUThrottlingRate", { rate: 1 });
            for (let i = 0; i < 3; i++) {
                await page.setViewportSize({ width: 700, height: 720 });
                await page.waitForSelector('.domains-mobile-section[data-anim-init="true"]');
                assert.equal(await page.locator(".mobile-domain-item").count(), 5);
                await page.setViewportSize({ width: 1280, height: 720 });
                await page.waitForFunction(() => [...document.querySelectorAll(".domain-frame")].length === 5 && [...document.querySelectorAll(".domain-frame")].every((el) => el.style.transform));
                await seek(page, .3);
                await page.waitForTimeout(500);
                assert(await page.locator(".domain-frame").evaluateAll((frames) => frames.every((frame) => Number(getComputedStyle(frame).opacity) > .99)), "Desktop animation must restart on each responsive switch");
            }
            const cassette = page.locator('[data-domain="tech"] .cassette-wrapper');
            assert.equal(await page.getByRole("link", { name: "Tech Development EXPLORE", exact: true }).count(), 1, "Accessible link name must survive paint culling");
            const img = cassette.locator("img");
            const before = await img.evaluate((el) => el.getBoundingClientRect().width);
            await cassette.hover();
            await page.waitForTimeout(300);
            const hovered = await img.evaluate((el) => el.getBoundingClientRect().width);
            assert(Math.abs(hovered / before - 1.03) < .003, "Original hover scale");
            await page.route("**/domains/tech", (route) => route.fulfill({ contentType: "text/html", body: "<title>Domain navigation verified</title>" }));
            await cassette.click();
            await page.waitForURL("**/domains/tech");
            console.log(JSON.stringify({ responseMs: Math.round(response), cpuSlowdown: 8, blankFrames: stress, responsiveCycles: 3, hover: true, navigation: true }));
        }
        await page.close();
    }
    assert.deepEqual(errors, [], "Browser errors");
    console.log(JSON.stringify({ originalPoses: checkedPoses, artwork: "original SVGs", desktopAndShortScreens: true }));
} finally {
    await browser.close();
}
