// node scripts/check-scroll.mjs [URL]
import assert from "node:assert/strict";
import { chromium } from "../node_modules/playwright-core/index.mjs";

const url = process.argv[2] || "http://127.0.0.1:4321/";
const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true,
    args: ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])],
});
try {
    for (const mode of ["desktop", "mobile", "reduced-motion"]) {
        const page = await browser.newPage({
            viewport: mode === "mobile" ? { width: 375, height: 812 } : { width: 1280, height: 720 },
            hasTouch: mode === "mobile", isMobile: mode === "mobile",
            reducedMotion: mode === "reduced-motion" ? "reduce" : "no-preference",
        });
        const errors = [];
        page.on("pageerror", (error) => errors.push(String(error)));
        await page.goto(url, { waitUntil: "load", timeout: 60000 });
        await page.waitForFunction(() => getComputedStyle(document.getElementById("preloader")).display === "none", null, { timeout: 60000 });
        const clickSection = async (id) => {
            await page.evaluate(({ id, mobile }) => {
                const link = document.querySelector(mobile ? `[data-mn-link="${id}"]` : `.nav-desktop [data-section="${id}"]`);
                if (!link) throw new Error(`Missing navigation link: ${id}`);
                link.click();
            }, { id, mobile: mode === "mobile" });
        };
        for (const id of ["team", "partners", "events", "contact"]) {
            await clickSection(id);
            if (mode === "reduced-motion") {
                const offset = await page.locator(`#${id}`).evaluate((el) => el.getBoundingClientRect().top - (parseFloat(getComputedStyle(el).scrollMarginTop) || 0));
                assert(Math.abs(offset) < 2, `Reduced-motion navigation must move directly to ${id}: ${offset}`);
            }
            await page.waitForTimeout(1100);
            const alignment = await page.locator(`#${id}`).evaluate((el) => ({
                top: el.getBoundingClientRect().top, margin: parseFloat(getComputedStyle(el).scrollMarginTop) || 0,
            }));
            assert(Math.abs(alignment.top - alignment.margin) < 2, `${mode}: ${id} must land at its scroll margin: ${JSON.stringify(alignment)}`);
        }
        await clickSection("team");
        await page.waitForTimeout(100);
        await page.mouse.move(350, 350);
        await page.mouse.wheel(0, -400);
        await page.waitForTimeout(1100);
        const canceled = await page.locator("#team").evaluate((el) => Math.abs(el.getBoundingClientRect().top - (parseFloat(getComputedStyle(el).scrollMarginTop) || 0)) > 100);
        assert(canceled, "Wheel input must interrupt navigation immediately");

        await page.evaluate(() => scrollTo(0, 1000));
        await page.waitForTimeout(200);
        const start = await page.evaluate(() => scrollY);
        await page.mouse.wheel(0, 500);
        await page.waitForTimeout(60);
        const middle = await page.evaluate(() => scrollY);
        await page.waitForTimeout(1000);
        const end = await page.evaluate(() => scrollY);
        assert(end > start + 450, "Scrolling must move the page");
        if (mode === "mobile") {
            const client = await page.context().newCDPSession(page);
            await client.send("Input.synthesizeScrollGesture", { x: 180, y: 500, yDistance: -400, speed: 700, gestureSourceType: "touch" });
            await page.waitForTimeout(300);
            assert(await page.evaluate(() => scrollY) > end + 200, "Touch gestures must retain native scrolling");
            await client.detach();
        }

        await page.evaluate(() => { document.body.style.overflow = "hidden"; });
        await page.waitForTimeout(50);
        const locked = await page.evaluate(() => scrollY);
        await page.mouse.wheel(0, 500);
        await page.waitForTimeout(300);
        assert.equal(await page.evaluate(() => scrollY), locked, "Modal locks must prevent background scrolling");
        await page.evaluate(() => { document.body.style.overflow = ""; });
        await page.waitForTimeout(50);

        await page.evaluate(() => {
            const nested = document.createElement("div");
            nested.id = "scroll-test-nested";
            nested.style.cssText = "position:fixed;inset:150px auto auto 150px;width:300px;height:200px;overflow:auto;z-index:999999;background:black";
            nested.innerHTML = '<div style="height:1500px">Nested scroll</div>';
            document.body.append(nested);
        });
        const outer = await page.evaluate(() => scrollY);
        await page.mouse.move(230, 230);
        await page.mouse.wheel(0, 300);
        await page.waitForTimeout(500);
        assert(await page.locator("#scroll-test-nested").evaluate((el) => el.scrollTop > 100), "Nested menus and panels must scroll natively");
        assert.equal(await page.evaluate(() => scrollY), outer, "Nested scrolling must not move the background");
        assert.deepEqual(errors, [], "Browser errors");
        console.log(JSON.stringify({ mode, navigation: true, interruptible: true, nativeWheel: true, modalLock: true, nestedScroll: true }));
        await page.close();
    }
} finally {
    await browser.close();
}
