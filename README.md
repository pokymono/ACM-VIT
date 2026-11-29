<div align="center">

![Forktober GIF](https://raw.githubusercontent.com/ACM-VIT/.github/master/profile/acm_gif_banner.gif)

<!-- Project Title -->
<h2>ACM WEBSITE</h2>

<p>The official website of Association for Computing Machinery (ACM) at Vellore Institute of Technology (VIT) Vellore</p>

<p>
  <a href="https://acmvit.in/" target="_blank">
    <img alt="made-by-acm" src="https://img.shields.io/badge/MADE%20BY-ACM%20VIT-orange?style=flat-square&logo=acm&link=acmvit.in" />
  </a>
  <!-- Uncomment the below line to add the license badge. Make sure the right license badge is reflected. -->
  <!-- <img alt="license" src="https://img.shields.io/badge/License-MIT-green.svg?style=for-the-badge" /> -->
  <!-- Add forks/stars/tech stack badges from https://shields.io/ as needed -->
</p>

</div>

---

## Table of Contents
- [About](#about)
- [Quick Start](#quick-start)
- [Usage](#usage)
- [Authors](#authors)

---

## About
As the official student chapter of the Association for Computing Machinery at VIT Vellore, we’ve been pushing boundaries and challenging conventions since 2009. From research and development to open-source contributions and unorthodox events, we turn ideas into real-world impact.

We don’t just write code - we ask questions, build with purpose, and learn together. With a culture built on trust and innovation, we’re here to build tools, solve problems, and grow as a community - because technology, at its best, brings people together.

This website is a testament to our journey. :3


---

## Quick Start

```bash
# 1) Fork and clone
# Click Fork on GitHub, then:
 git clone https://github.com/<your-username>/<repo>.git
 cd <repo>

# Install the dependencies
pnpm install

# Starts local dev server at localhost:4321
pnpm run dev

# Build your production site to ./dist/
pnpm run build

# Preview your build locally, before deploying
pnpm run preview

# Run CLI commands like astro add, astro check
pnpm astro ...

# Get help using the Astro CLI
pnpm astro --help
```

---

## Campus background

The homepage renders the campus with Filament/WebAssembly. Scroll progress follows a continuous orthographic camera curve calibrated against the previous video. Both themes use the same geometry.

`npm run campus:build` derives the wireframe from two surface models: the recovered `public/models/city-model.glb` and the authored `assets/campus/campus-additions.glb`. The three existing campus meshes are preserved; the walkway and hexagonal block retain their calibrated placement. Every added edge comes from a wall, opening, floor plate, roof, column, or paving panel. Coplanar triangle diagonals and duplicate faces are removed during edge extraction.

The editable source is `assets/campus/campus.blend`. It contains the original campus in a reference collection and named architectural additions in a separate collection. The sculpture's baked lettering is replaced with extruded VIT text through a surface override; the recovered source GLB stays unchanged. Objects carry a `purpose` property. To regenerate the additions with Blender 5.1:

```bash
blender --background --python scripts/model-campus.py
npm run campus:build
```

Blender is only needed for authoring; normal development and production builds read the exported GLBs. The authoring script also creates solid inspection renders under `.recon/`. The camera remains in `src/components/ui/campus-camera.json`: `[yaw, elevation, pixelsPerUnit, panX, panY]` at 1920×1080, with log-zoom cubic tangents and separate reference-image timings.

With the dev server running on port 4321:

```bash
npm run campus:test
node --import tsx scripts/test-title-case.mjs
node scripts/check-campus.mjs
node scripts/check-events.mjs
node scripts/check-domains.mjs
node scripts/check-startup.mjs http://127.0.0.1:4321/
node scripts/check-scroll.mjs http://127.0.0.1:4321/
node scripts/check-page-work.mjs http://127.0.0.1:4321/
node scripts/check-touch-work.mjs http://127.0.0.1:4321/
node scripts/verify-campus.mjs /tmp/campus-comparison.jpg all:10
```

Model tests verify that the recovered source is unchanged, flat triangle diagonals are excluded, the added parts are closed surfaces, and the entrance has four columns. Camera tests check continuous velocity and stationary holds. Browser checks cover WASM loading, actual frame submission during scrolling, both scroll directions, themes, resizing, and a missing model. Set `CHROME_PATH` to use another Chrome executable.

The campus reuses its last image during stationary camera holds and pauses rendering in hidden tabs. Theme changes and viewport changes invalidate that image. Events uses the production `SWork.astro` animation from ACM-VIT/ACM-VIT `main` at `90cb6a8`, with the data import adapted to this repository's compiled CMS output. Its original viewport, typography, long intro, cassette timing, CSS shadows, progress easing and display-only cards are preserved. Its ticker stops outside the section, and settled letters avoid repeating identical style writes. `check-events.mjs` verifies the component's markup/style checksum and browser behavior.

Native decorative loops suspend outside the viewport and in closed music controls. Visibility follows their stationary wrappers so horizontal marquees keep advancing while their section is visible. They restore their original start time before entering view, preserving their phase, CSS keyframes and hover pauses. The blog icons use compositor animations with the original five-second linear rotation. Scroll hints notify navigation only when their state changes. `check-page-work.mjs` checks rotation timing and poses, exact phase on re-entry, hover pauses, music controls, zero settled icon/Events style mutations, nudge transitions, and Events re-entry under four-times CPU slowdown.

Touch updates are coalesced into animation frames. Mobile toolbar height changes follow ScrollTrigger's existing mobile resize policy instead of forcing a full-page refresh or rebuilding Events letters. Responsive templates initialize when their media query changes; header scales only update for width changes. After the required startup frame, hidden campus resizes wait until the scene is visible to redraw. `check-touch-work.mjs` tests toolbar movement during native touch gestures, unchanged Events poses, complete partner marquee cycles, landscape resizing and responsive breakpoints with six-times CPU slowdown. These are Chromium touch-emulation checks, not physical Samsung Internet measurements.

Partners, board photos and Events artwork download concurrently during the preloader without forcing every offscreen image into the decoded-image cache. Original image sources and rendering are retained. `check-startup.mjs` checks parallel downloads, guards against eager offscreen decoding, and tests the original photo fallback with `--photo-fallback`. The preview developer toolbar is disabled because its audit repeatedly measures hundreds of offscreen elements during scrolling.

Wheel scrolling is native, matching production. Header links, the mobile menu and scroll cues share a cancelable section scroll that accounts for scroll margins and moving targets. Reduced-motion navigation moves directly to its destination.

Domains retains its original SVG artwork, paths, easing and scroll range, with a 0.25-second follow delay instead of 1.2 seconds. Artwork far outside the viewport skips paint while retaining its layout; visibility updates run with the timeline to avoid delayed reveals during reverse scrolling. Link labels remain accessible. Both responsive variants clean up their old ScrollTriggers when replaced. `check-domains.mjs` compares 21 original poses across three viewport sizes and checks fast scrolling, response time, hover, navigation and repeated responsive switches. Its pose fixture was captured from the original animation at actual browser scroll positions.

Startup prioritizes the visible page and compiles Filament in parallel with its JavaScript loader. Partners, board photos and event cassettes download and decode in parallel during the preloader, with a 15-second failure timeout. Repeated partner artwork shares browser cache. Other images warm as they approach the viewport. The model packs referenced vertices and uses 16-bit indices where possible, preserving every rendered coordinate. Production model and runtime binaries use lossless Brotli and fingerprinted URLs with immutable browser caching; gzip and uncompressed fallbacks remain available. Inter fonts are mirrored without conversion, with original file checksums and their license included. Add `--throttled` to the startup check to simulate 8 Mbps download, 100 ms latency, and a CPU slowed by four times.

The Cloudflare entry point is `cloudflare-worker.mjs`. It passes precompressed bytes through without a second encoding pass, then delegates other requests to Astro. Both Wrangler configurations include the required asset routes. To test the production serving path locally after building, run `npx wrangler@4.163.0 dev --config wrangler.sreeraj.json --port 4324` and point the startup check at that port.

The comparison saves an image and JSON distances: red is the reference, green is the live scene, and yellow indicates overlap. Pixel distances help check placement; solid views and surface topology establish whether the model is coherent. The new tower is an architectural reconstruction from the reference, with explicit footprint and facade dimensions in the authoring script.

---

## Cloudflare deployment

`wrangler.sreeraj.json` deploys the site to the `acm-vit-sreeraj` Worker in Sreeraj's Cloudflare account, including its session KV binding.

Live site: https://acm-vit-sreeraj.passiveuser369.workers.dev

```bash
npm run prebuild
npm run build --ignore-scripts
npx wrangler@4.163.0 deploy --config wrangler.sreeraj.json --keep-vars
```

Contact email needs `RESEND_API_KEY` and `RESEND_FROM`. CMS sign-in needs `KEYSTATIC_GITHUB_CLIENT_ID`, `KEYSTATIC_GITHUB_CLIENT_SECRET`, and `KEYSTATIC_SECRET` configured in the Worker environment.

## Contributing
We welcome contributions of all kinds! Any issues identified or suggestions for improvement are welcome. Please open an issue or submit a pull request.

---

## Submitting a Pull Request

1. Fork the repository (top‑right on GitHub)
2. Clone your fork locally:
   ```bash
   git clone <HTTPS-ADDRESS>
   cd <NAME-OF-REPO>
   ```
3. Create a new branch:
   ```bash
   git checkout -b <your-branch-name>
   ```
4. Make your changes and stage them:
   ```bash
   git add .
   ```
5. Commit your changes:
   ```bash
   git commit -m "feat: your message"
   ```
6. Push to your fork:
   ```bash
   git push origin <your-branch-name>
   ```
7. Open a Pull Request and clearly describe what you changed and why. Link related issues (e.g., “Fixes #123”).

<!-- <img src="https://img.shields.io/github/:variant/:user/:repo?style=flat-square&labelColor=orange" alt="Open a Pull Request" /> -->

---

## Authors

**Authors:** Rishit Shivam, Manan Shah, Aditya Singh, Kairav Sheth, Mahendra Choudhary, Ishaan S

**Contributors:** <!-- Generate contributors list using https://contributors-img.web.app/preview -->

---

## Community & Conduct
By participating in this project, you agree to not replicate or distribute any content without proper attribution.

---

<div align="center">
  
🤍 Crafted with love by <a href="https://acmvit.in/" target="_blank">ACM‑VIT</a>

![Footer GIF](https://raw.githubusercontent.com/ACM-VIT/.github/master/profile/domains.gif)

</div>
