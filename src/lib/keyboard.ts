/**
 * iPhones don't shrink the page when the keyboard opens; they cover it. This keeps the app usable
 * while typing: it measures the keyboard (visualViewport) into the CSS variable --kb and marks
 * <html data-keyboard> so bottom sheets sit above the keyboard and the tab bar steps aside.
 */
let started = false;

export function watchKeyboard() {
  if (started || typeof window === "undefined") return;
  started = true;
  const root = document.documentElement;
  const vv = window.visualViewport;
  if (vv) {
    const update = () => {
      const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      root.style.setProperty("--kb", `${Math.round(kb)}px`);
      root.toggleAttribute("data-keyboard", kb > 80);
    };
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    update();
  }
  // Bring the field you tap into view once the keyboard has finished sliding up.
  document.addEventListener("focusin", (e) => {
    const el = e.target as HTMLElement | null;
    if (!el || !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
    window.setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 320);
  });
}
