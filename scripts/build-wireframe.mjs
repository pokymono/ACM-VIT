// Derive the wireframe from the original campus and authored architectural surfaces.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gzipSync, brotliCompressSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { readGlb, featureEdges, writeGlb } from './campus-geometry.mjs';

const root = new URL('../',import.meta.url);
const camera=JSON.parse(fs.readFileSync(new URL('src/components/ui/campus-camera.json',root)));
assert.equal(camera.frames.length,190);
assert.equal(camera.tangents.length,camera.frames.length);
assert.equal(camera.referenceFrames.length,camera.frames.length);
for(const pose of camera.frames) assert(pose.length===5 && pose.every(Number.isFinite) && pose[2]>0);
for(const tangent of camera.tangents) assert(tangent.length===5 && tangent.every(Number.isFinite));
assert(camera.referenceFrames.every((f,i,a)=>Number.isFinite(f)&&f>=0&&f<=189&&(!i||f>=a[i-1])));

const placements={
    'Cube.001': { name:'Original / courtyard', shift:[0,0,0] },
    SurfCylinder: { name:'Original / sculpture walkway', shift:[.046,-.053,-12.122] },
    SMV: { name:'Original / hexagonal block', shift:[135.123,1.188,-22.633] },
};
const exported=readGlb(new URL('assets/campus/campus-additions.glb',root));
const replacements=new Map(exported.filter(m=>m.extras.replaces_source).map(m=>[m.extras.replaces_source,m]));
const original=readGlb(new URL('public/models/city-model.glb',root)).filter(m=>placements[m.name]);
assert.equal(original.length,3,'The three original campus meshes must be retained');
for(const m of original){
    const {name,shift}=placements[m.name];
    const replacement=replacements.get(m.name);
    if(replacement) Object.assign(m,replacement);
    else m.positions=m.positions.map((v,i)=>v+shift[i%3]);
    m.name=name;m.extras={...m.extras,source:'city-model.glb',purpose:m.extras.purpose || 'Original campus mesh'};
}
const additions=exported.filter(m=>!m.extras.replaces_source);
assert(additions.length>0 && additions.every(m=>m.extras.purpose),'Every addition needs a named architectural purpose');
const seen=new Set();
const wires=[...original,...additions].map(m=>{
    const wire=featureEdges(m);const indices=[];
    for(let i=0;i<wire.indices.length;i+=2){
        const a=wire.indices[i],b=wire.indices[i+1];
        const keys=[a,b].map(v=>wire.positions.slice(v*3,v*3+3).map(x=>Math.round(x*1e4)).join(','));
        const key=keys.sort().join('|');
        if(!seen.has(key)){seen.add(key);indices.push(a,b);}
    }
    return {name:m.name,positions:wire.positions,indices,extras:m.extras};
}).filter(m=>m.indices.length);
fs.mkdirSync(new URL('public/filament/',root),{recursive:true});
writeGlb(new URL('public/models/campus-wireframe.glb',root),wires,1);
const model = fs.readFileSync(new URL('public/models/campus-wireframe.glb',root));
fs.writeFileSync(new URL('public/models/campus-wireframe.glb.gz',root),gzipSync(model,{level:9}));
for(const name of ['filament.js','filament.wasm']) fs.copyFileSync(new URL(`node_modules/filament/${name}`,root),new URL(`public/filament/${name}`,root));
const fingerprint = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0,16);
const runtime = fs.readFileSync(new URL('node_modules/filament/filament.js',root));
const wasm = fs.readFileSync(new URL('node_modules/filament/filament.wasm',root));
const assets = {
    model: `/models/campus-wireframe-${fingerprint(model)}.glb.br`,
    runtime: `/filament/filament-${fingerprint(runtime)}.js`,
    wasm: `/filament/filament-${fingerprint(wasm)}.wasm.br`,
};
fs.writeFileSync(new URL(`public${assets.model}`,root),brotliCompressSync(model));
fs.writeFileSync(new URL(`public${assets.runtime}`,root),runtime);
fs.writeFileSync(new URL(`public${assets.wasm}`,root),brotliCompressSync(wasm));
const headers = [
    '/_astro/*\n  Cache-Control: public, max-age=31536000, immutable',
    `${assets.runtime}\n  Cache-Control: public, max-age=31536000, immutable`,
    `${assets.model}\n  Content-Type: model/gltf-binary\n  Cache-Control: public, max-age=31536000, immutable`,
    `${assets.wasm}\n  Content-Type: application/wasm\n  Cache-Control: public, max-age=31536000, immutable`,
].join('\n\n') + '\n';
for (const [file, content] of [
    ['src/components/ui/campus-assets.json',JSON.stringify(assets,null,2)+'\n'],
    ['public/_headers',headers],
]) {
    const url = new URL(file,root);
    if (!fs.existsSync(url) || fs.readFileSync(url,'utf8') !== content) fs.writeFileSync(url,content);
}
console.log(`campus: ${original.length} preserved source meshes, ${additions.length} authored parts, ${seen.size} surface-derived edges`);
