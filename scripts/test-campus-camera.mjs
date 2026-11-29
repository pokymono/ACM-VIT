import assert from "node:assert/strict";
import { cameraAt, LAST_FRAME, REFERENCE_FRAMES } from "../src/components/ui/campus-camera.ts";

assert.deepEqual(cameraAt(-10), cameraAt(0));
assert.deepEqual(cameraAt(1000), cameraAt(LAST_FRAME));
for (let f = 0; f <= LAST_FRAME; f += .125) {
    const pose = cameraAt(f);
    assert(pose.every(Number.isFinite) && pose[2] > 0);
}
// A change of sampled frame must not introduce a jump in camera velocity.
const h = .0001;
for (let f = 1; f < LAST_FRAME; f++) {
    const a = cameraAt(f - h), b = cameraAt(f), c = cameraAt(f + h);
    for (let axis = 0; axis < 5; axis++) {
        const difference = Math.abs((b[axis] - a[axis]) / h - (c[axis] - b[axis]) / h);
        assert(difference < (axis < 3 ? .001 : .1), `Velocity discontinuity at frame ${f}, axis ${axis}`);
    }
}
for (const [start, end] of [[44, 46], [86, 90], [125, 128], [156, 160], [187, 189]]) {
    const a = cameraAt(start + .1), b = cameraAt(end - .1);
    assert(a.every((value, axis) => Math.abs(value - b[axis]) < 1e-7), `Camera drifts during hold ${start}`);
    assert.deepEqual(a, b, `Hold ${start} must reuse an exactly stationary pose`);
}
assert.equal(REFERENCE_FRAMES.length, 190);
console.log("Camera checks passed: finite poses, continuous velocity, stationary holds, reference timing.");
