import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { gunzipSync, brotliDecompressSync } from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import { readGlb, featureEdges, writeGlb } from './campus-geometry.mjs';

const positions=[0,0,0, 1,0,0, 1,1,0, 0,1,0, 0,0,1, 1,0,1, 1,1,1, 0,1,1];
const indices=[0,2,1,0,3,2, 4,5,6,4,6,7, 0,1,5,0,5,4, 1,2,6,1,6,5, 2,3,7,2,7,6, 3,0,4,3,4,7];
assert.equal(featureEdges({positions,indices}).indices.length/2,12,'A cube must have 12 creases, without face diagonals');
assert.equal(featureEdges({positions,indices:[...indices,...indices,...indices.slice().reverse()]}).indices.length/2,12,'Duplicate and back-facing triangles must not add wire noise');
const square={positions:positions.slice(0,12),indices:[0,1,2,0,2,3,2,1,0]};
assert.equal(featureEdges(square).indices.length/2,4,'A flat patch must retain only its outer boundary');

const source=fs.readFileSync(new URL('../public/models/city-model.glb',import.meta.url));
const fontSources=JSON.parse(fs.readFileSync(new URL('../src/assets/fonts/Inter/sources.json',import.meta.url)));
for(const font of fontSources) {
    const bytes=fs.readFileSync(new URL(`../src/assets/fonts/Inter/${font.file}`,import.meta.url));
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),font.sha256,'Self-hosted Inter fonts must retain their original bytes');
}
const assetPaths=JSON.parse(fs.readFileSync(new URL('../src/components/ui/campus-assets.json',import.meta.url)));
for (const [asset, original] of [
    [assetPaths.model, 'public/models/campus-wireframe.glb'],
    [assetPaths.wasm, 'node_modules/filament/filament.wasm'],
]) {
    assert.deepEqual(brotliDecompressSync(fs.readFileSync(new URL(`../public${asset}`,import.meta.url))),fs.readFileSync(new URL(`../${original}`,import.meta.url)),'Brotli must preserve the exact model and runtime bytes');
}
const fixtureDir=fs.mkdtempSync(path.join(os.tmpdir(),'campus-packing-'));
try {
    for (const count of [2,65536]) {
        const referenced=Array.from({length:count*3},(_,i)=>i/7);
        const positions=[99,99,99,...referenced];
        const indices=Array.from({length:count},(_,i)=>i+1);
        const file=path.join(fixtureDir,`${count}.glb`);
        writeGlb(file,[{name:'packing fixture',positions,indices}],1);
        const bytes=fs.readFileSync(file),jsonLength=bytes.readUInt32LE(12);
        const gltf=JSON.parse(bytes.subarray(20,20+jsonLength));
        const binary=bytes.subarray(28+jsonLength);
        const [position,index]=gltf.accessors;
        assert.equal(position.count,count,'Unreferenced vertices must not ship');
        assert.equal(index.componentType,count===2?5123:5125,'Indices must fit without using the reserved 16-bit restart value');
        const view=gltf.bufferViews[position.bufferView];
        assert.deepEqual(new Float32Array(binary.buffer,binary.byteOffset+view.byteOffset,count*3),new Float32Array(referenced),'Packing must preserve all coordinate precision');
    }
} finally { fs.rmSync(fixtureDir,{recursive:true}); }
assert.deepEqual(
    gunzipSync(fs.readFileSync(new URL('../public/models/campus-wireframe.glb.gz',import.meta.url))),
    fs.readFileSync(new URL('../public/models/campus-wireframe.glb',import.meta.url)),
    'The compressed campus must decode to the exact original model bytes',
);
const hash=crypto.createHash('sha1').update(`blob ${source.length}\0`).update(source).digest('hex');
assert.equal(hash,'c54ac7e9ce8f37bb77e1dc2595667d54c8846046','The recovered campus source must remain unchanged');
const exported=readGlb(new URL('../assets/campus/campus-additions.glb',import.meta.url));
const additions=exported.filter(m=>!m.extras.replaces_source);
assert.deepEqual(exported.filter(m=>m.extras.replaces_source).map(m=>m.extras.replaces_source),['SurfCylinder']);
assert.equal(additions.find(m=>m.name==='Sculpture / VIT lettering')?.extras.text,'VIT');
assert(additions.some(m=>m.name==='Tower / entrance / canopy'));
assert.equal(additions.filter(m=>m.name.startsWith('Tower / entrance / column')).length,4);
assert(additions.every(m=>m.extras.purpose && m.indices.length && m.positions.every(Number.isFinite)));
// Inspect actual exported surfaces, not a second implementation of the authoring rules.
for(const mesh of additions){
    const vertices=new Map(),remap=[];
    for(let i=0;i<mesh.positions.length;i+=3){
        const key=mesh.positions.slice(i,i+3).map(x=>Math.round(x*1e4)).join(',');
        if(!vertices.has(key)) vertices.set(key,vertices.size);
        remap.push(vertices.get(key));
    }
    const edges=new Map();
    for(let i=0;i<mesh.indices.length;i+=3){
        const triangle=mesh.indices.slice(i,i+3).map(v=>remap[v]);
        assert.equal(new Set(triangle).size,3,`Degenerate triangle in ${mesh.name}`);
        for(let j=0;j<3;j++){
            const key=[triangle[j],triangle[(j+1)%3]].sort((a,b)=>a-b).join(',');
            edges.set(key,(edges.get(key)||0)+1);
        }
    }
    const open=[...edges.values()].filter(n=>n!==2).length;
    assert.equal(open,0,`${mesh.name} has ${open} open or non-manifold edges`);
}
console.log(`Model checks passed: unchanged campus source, clean crease extraction, ${additions.length} closed architectural parts, four entrance columns.`);
