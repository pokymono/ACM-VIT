const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
let scrollRaf = 0;

export function getPageScroller(): HTMLElement {
  const scroller = (document.scrollingElement || document.documentElement) as HTMLElement;
  return scroller.scrollHeight > scroller.clientHeight + 2
    ? scroller
    : document.body.scrollHeight > document.body.clientHeight + 2 ? document.body : scroller;
}

const cancelScroll = () => {
  cancelAnimationFrame(scrollRaf);
  scrollRaf = 0;
};
window.addEventListener("wheel", cancelScroll, { passive: true });
window.addEventListener("touchstart", cancelScroll, { passive: true });
window.addEventListener("keydown", (event) => {
  if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) {
    cancelScroll();
  }
});

export function smoothScrollTo(target: Element | number, duration = 800) {
  cancelScroll();
  const scroller = getPageScroller();
  const startY = scroller.scrollTop;
  const destination = () => {
    const y = typeof target === "number" ? target
      : scroller.scrollTop + target.getBoundingClientRect().top - (parseFloat(getComputedStyle(target).scrollMarginTop) || 0);
    return Math.max(0, Math.min(y, scroller.scrollHeight - scroller.clientHeight));
  };
  const write = (y: number) => {
    scroller.scrollTop = y;
  };
  if (reducedMotion.matches) return write(destination());

  let start: number | undefined;
  const step = (now: number) => {
    start ??= now;
    const progress = Math.min((now - start) / duration, 1);
    // Re-measure the target as lazy content settles during navigation.
    write(startY + (destination() - startY) * (1 - Math.pow(1 - progress, 3)));
    scrollRaf = progress < 1 ? requestAnimationFrame(step) : 0;
  };
  scrollRaf = requestAnimationFrame(step);
}
