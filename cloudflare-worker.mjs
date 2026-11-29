import astro from "./dist/_worker.js/index.js";

export default {
    async fetch(request, env, ctx) {
        const { pathname } = new URL(request.url);
        if (/^\/(?:filament\/filament-[a-f0-9]+\.wasm|models\/campus-wireframe-[a-f0-9]+\.glb)\.br$/.test(pathname)) {
            const assetRequest = new Request(request);
            assetRequest.headers.set("Accept-Encoding", "identity");
            const asset = await env.ASSETS.fetch(assetRequest);
            if (!asset.ok) return asset;
            const headers = new Headers(asset.headers);
            headers.set("Content-Encoding", "br");
            headers.set("Cache-Control", "public, max-age=31536000, immutable");
            // Astro bypasses middleware for assets; handle precompressed bytes here.
            return new Response(asset.body, { status: asset.status, headers, encodeBody: "manual" });
        }
        return astro.fetch(request, env, ctx);
    },
};
