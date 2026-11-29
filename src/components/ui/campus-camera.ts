import data from "./campus-camera.json";

export type CameraFrame = [number, number, number, number, number];
export const VIDEO_W = data.width;
export const VIDEO_H = data.height;
export const LAST_FRAME = data.frames.length - 1;
export const REFERENCE_FRAMES = data.referenceFrames;

const frames = data.frames.map(([yaw, elevation, zoom, x, y]) =>
    [yaw, elevation, Math.log(zoom), x, y],
);
// Tangents use log zoom, so cubic interpolation keeps zoom positive.
const tangents = data.tangents;
const stationary = frames.map((pose, i) => i < LAST_FRAME && pose.every((value, axis) =>
    value === frames[i + 1][axis] && tangents[i][axis] === 0 && tangents[i + 1][axis] === 0,
));

export function cameraAt(frame: number): CameraFrame {
    const f = Math.max(0, Math.min(LAST_FRAME, frame));
    const i = Math.min(LAST_FRAME - 1, Math.floor(f));
    // Keep holds exact so identical views can reuse the last rendered image.
    if (stationary[i]) return [...data.frames[i]] as CameraFrame;
    const t = f - i;
    const t2 = t * t, t3 = t2 * t;
    const a = 2 * t3 - 3 * t2 + 1, b = t3 - 2 * t2 + t;
    const c = -2 * t3 + 3 * t2, d = t3 - t2;
    const value = frames[i].map((p, axis) =>
        a * p + b * tangents[i][axis] + c * frames[i + 1][axis] + d * tangents[i + 1][axis],
    ) as CameraFrame;
    value[2] = Math.exp(value[2]);
    return value;
}
