// Keep decorative loops on their original clock without sampling offscreen frames.
const targets = new Map<Element, Set<Animation>>();
const visible = new Set<Element>();
const suspended = new Map<Animation, { startTime: number; rate: number }>();
const hiddenRoots = new Set<Element>();

export function setLoopVisibility(root: Element, isVisible: boolean) {
  if (isVisible) hiddenRoots.delete(root);
  else hiddenRoots.add(root);
  targets.forEach((_, target) => update(target));
}

function update(target: Element) {
  for (const animation of targets.get(target) || []) {
    const element = (animation.effect as KeyframeEffect).target;
    if (!(element instanceof Element)) continue;
    if (visible.has(target) && !document.hidden && ![...hiddenRoots].some((root) => root.contains(element))) {
      const clock = suspended.get(animation);
      if (!clock) continue;
      suspended.delete(animation);
      animation.playbackRate = clock.rate;
      if (animation.playState === "running") animation.startTime = clock.startTime;
      else if (typeof document.timeline.currentTime === "number") {
        animation.currentTime = (document.timeline.currentTime - clock.startTime) * clock.rate;
      }
    } else if (animation.playState === "running" && animation.playbackRate !== 0 && typeof animation.startTime === "number") {
      suspended.set(animation, { startTime: animation.startTime, rate: animation.playbackRate });
      // A zero rate leaves CSS in control of hover/interaction pauses.
      animation.playbackRate = 0;
    }
  }
}

const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (entry.isIntersecting) visible.add(entry.target);
    else visible.delete(entry.target);
    update(entry.target);
  }
}, { rootMargin: "200px" });

function scan() {
  const active = new Set(document.getAnimations());
  for (const [target, animations] of targets) {
    for (const animation of animations) {
      if (!active.has(animation)) {
        animations.delete(animation);
        suspended.delete(animation);
      }
    }
    if (!target.isConnected || !animations.size) {
      observer.unobserve(target);
      targets.delete(target);
      visible.delete(target);
    }
  }
  for (const animation of active) {
    const effect = animation.effect;
    if (!(effect instanceof KeyframeEffect) || effect.getTiming().iterations !== Infinity) continue;
    if (!(effect.target instanceof Element)) continue;
    // Observe the stationary wrapper so moving marquees can re-enter on their own.
    const target = effect.target.parentElement || effect.target;
    if (!targets.has(target)) {
      targets.set(target, new Set());
      visible.add(target);
      observer.observe(target);
    }
    targets.get(target)!.add(animation);
    update(target);
  }
}

let scanFrame = 0;
function scheduleScan() {
  if (scanFrame) return;
  scanFrame = requestAnimationFrame(() => {
    scanFrame = 0;
    scan();
  });
}

document.addEventListener("animationstart", scheduleScan, true);
document.addEventListener("DOMContentLoaded", scheduleScan, { once: true });
window.addEventListener("load", scheduleScan, { once: true });
window.addEventListener("variants-mounted", scheduleScan);
document.addEventListener("visibilitychange", () => targets.forEach((_, target) => update(target)));
scheduleScan();
