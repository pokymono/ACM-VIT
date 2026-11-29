import assert from 'node:assert/strict';
import fs from 'node:fs';

// Read static glTF geometry and bake the original scene graph transforms.
export function readGlb(file) {
    const bytes = fs.readFileSync(file);
    assert.equal(bytes.readUInt32LE(0), 0x46546c67, 'Expected a binary glTF');
    const length = bytes.readUInt32LE(12);
    const gltf = JSON.parse(bytes.subarray(20, 20 + length).toString());
    const bin = bytes.subarray(28 + length);
    const accessor = (index) => {
        const a = gltf.accessors[index], view = gltf.bufferViews[a.bufferView];
        assert(!a.sparse, 'Sparse geometry is not supported');
        const components = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
        const sizes = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }, size = sizes[a.componentType];
        assert(components && size, 'Unsupported geometry accessor');
        const data = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
        const start = (view.byteOffset || 0) + (a.byteOffset || 0), stride = view.byteStride || components * size;
        const values = [];
        for (let i = 0; i < a.count; i++) for (let c = 0; c < components; c++) {
            const p = start + i * stride + c * size;
            values.push(a.componentType === 5126 ? data.getFloat32(p, true) : a.componentType === 5125 ? data.getUint32(p, true) : a.componentType === 5123 ? data.getUint16(p, true) : data.getUint8(p));
        }
        return values;
    };
    const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const multiply = (a, b) => Array.from({ length: 16 }, (_, i) => {
        const row = i % 4, column = Math.floor(i / 4);
        return [0, 1, 2, 3].reduce((sum, k) => sum + a[k * 4 + row] * b[column * 4 + k], 0);
    });
    const matrix = (n) => {
        if (n.matrix) return n.matrix;
        const [x, y, z, w] = n.rotation || [0, 0, 0, 1];
        const [sx, sy, sz] = n.scale || [1, 1, 1], [tx, ty, tz] = n.translation || [0, 0, 0];
        return [(1-2*(y*y+z*z))*sx, 2*(x*y+z*w)*sx, 2*(x*z-y*w)*sx, 0,
            2*(x*y-z*w)*sy, (1-2*(x*x+z*z))*sy, 2*(y*z+x*w)*sy, 0,
            2*(x*z+y*w)*sz, 2*(y*z-x*w)*sz, (1-2*(x*x+y*y))*sz, 0, tx, ty, tz, 1];
    };
    const meshes = [];
    const visit = (index, parent) => {
        const node = gltf.nodes[index], world = multiply(parent, matrix(node));
        if (node.mesh !== undefined) for (const primitive of gltf.meshes[node.mesh].primitives) {
            assert.equal(primitive.mode ?? 4, 4, 'Source assets must contain surfaces, not fitted lines');
            const positions = accessor(primitive.attributes.POSITION);
            for (let i = 0; i < positions.length; i += 3) {
                const [x, y, z] = positions.slice(i, i + 3);
                for (let axis = 0; axis < 3; axis++) positions[i + axis] = world[axis] * x + world[4 + axis] * y + world[8 + axis] * z + world[12 + axis];
            }
            const indices = primitive.indices === undefined ? Array.from({ length: positions.length / 3 }, (_, i) => i) : accessor(primitive.indices);
            meshes.push({ name: node.name || gltf.meshes[node.mesh].name, positions, indices, extras: node.extras || {} });
        }
        for (const child of node.children || []) visit(child, world);
    };
    for (const node of gltf.scenes[gltf.scene || 0].nodes) visit(node, identity);
    return meshes;
}

// A wire edge must be the boundary or crease of a real surface. Duplicate faces
// and coplanar triangulation seams never become additional decorative lines.
export function featureEdges({ positions, indices }, angle = 1) {
    const welded = [], remap = [], byPosition = new Map();
    for (let i = 0; i < positions.length; i += 3) {
        const p = positions.slice(i, i + 3), key = p.map((x) => Math.round(x * 1e4)).join(',');
        if (!byPosition.has(key)) { byPosition.set(key, welded.length / 3); welded.push(...p); }
        remap.push(byPosition.get(key));
    }
    const edges = new Map(), triangles = new Set();
    for (let i = 0; i < indices.length; i += 3) {
        const tri = indices.slice(i, i + 3).map((v) => remap[v]);
        if (new Set(tri).size !== 3) continue;
        const key = [...tri].sort((a, b) => a - b).join(',');
        if (triangles.has(key)) continue;
        triangles.add(key);
        const [a, b, c] = tri.map((v) => welded.slice(v * 3, v * 3 + 3));
        const u = b.map((p, j) => p - a[j]), v = c.map((p, j) => p - a[j]);
        let normal = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]];
        const length = Math.hypot(...normal);
        if (length < 1e-9) continue;
        normal = normal.map((p) => p / length);
        for (let j = 0; j < 3; j++) {
            const a = Math.min(tri[j], tri[(j+1)%3]), b = Math.max(tri[j], tri[(j+1)%3]), key = `${a},${b}`;
            if (!edges.has(key)) edges.set(key, { a, b, normals: [] });
            edges.get(key).normals.push(normal);
        }
    }
    const cosine = Math.cos(angle * Math.PI / 180), lines = [];
    for (const { a, b, normals } of edges.values()) {
        const first = normals[0];
        if (normals.length === 1 || normals.some((n) => Math.abs(n.reduce((d, x, i) => d + x * first[i], 0)) < cosine)) lines.push(a, b);
    }
    return { positions: welded, indices: lines };
}

export function writeGlb(file, meshes, mode) {
    const gltf = {
        asset: { version: '2.0', generator: 'ACM VIT architectural campus' },
        extensionsUsed: ['KHR_materials_unlit'], scene: 0, scenes: [{ nodes: [] }],
        nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [],
        materials: [{ name: 'wire', pbrMetallicRoughness: { baseColorFactor: [1,1,1,1] }, extensions: { KHR_materials_unlit: {} } }],
    };
    const chunks = []; let offset = 0;
    const push = (array, target) => {
        const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
        gltf.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target });
        chunks.push(bytes); offset += bytes.length;
        const pad = (4-offset%4)%4;
        if (pad) { chunks.push(Buffer.alloc(pad)); offset += pad; }
        return gltf.bufferViews.length-1;
    };
    for (const { name, positions, indices, extras } of meshes) {
        assert(positions.length && positions.length%3===0 && positions.every(Number.isFinite));
        assert(indices.length && indices.length%(mode===1?2:3)===0);
        assert(indices.every((v) => Number.isInteger(v) && v>=0 && v<positions.length/3));
        const remap = new Map(), compact = [];
        const packedIndices = indices.map((index) => {
            if (!remap.has(index)) {
                remap.set(index, remap.size);
                compact.push(...positions.slice(index * 3, index * 3 + 3));
            }
            return remap.get(index);
        });
        const pos = new Float32Array(compact);
        // glTF reserves the maximum index value for primitive restart.
        const shortIndices = remap.size <= 65535;
        const idx = shortIndices ? new Uint16Array(packedIndices) : new Uint32Array(packedIndices);
        const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
        pos.forEach((v,i) => { min[i%3]=Math.min(min[i%3],v); max[i%3]=Math.max(max[i%3],v); });
        gltf.accessors.push({ bufferView:push(pos,34962), componentType:5126, count:pos.length/3, type:'VEC3', min,max });
        gltf.accessors.push({ bufferView:push(idx,34963), componentType:shortIndices ? 5123 : 5125, count:idx.length, type:'SCALAR' });
        gltf.meshes.push({ name, primitives:[{ attributes:{ POSITION:gltf.accessors.length-2 }, indices:gltf.accessors.length-1, material:0, mode }] });
        gltf.nodes.push({ name, mesh:gltf.meshes.length-1, extras });
        gltf.scenes[0].nodes.push(gltf.nodes.length-1);
    }
    gltf.buffers.push({ byteLength:offset });
    let json=Buffer.from(JSON.stringify(gltf)); json=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]);
    const bin=Buffer.concat(chunks), header=Buffer.alloc(12), jh=Buffer.alloc(8), bh=Buffer.alloc(8);
    header.writeUInt32LE(0x46546c67,0); header.writeUInt32LE(2,4); header.writeUInt32LE(28+json.length+bin.length,8);
    jh.writeUInt32LE(json.length,0); jh.writeUInt32LE(0x4e4f534a,4); bh.writeUInt32LE(bin.length,0); bh.writeUInt32LE(0x004e4942,4);
    fs.writeFileSync(file,Buffer.concat([header,jh,json,bh,bin]));
}
