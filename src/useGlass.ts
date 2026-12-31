import { useLayoutEffect } from "react";
import { invoke } from "@tauri-apps/api/core";

// Keep real HTML controls for keyboard, hit testing and older macOS versions.
export function useGlass(enabled: boolean, view: string, collapsed: boolean, generating: boolean) {
  useLayoutEffect(() => {
    if (!enabled || !window.ResizeObserver) return;
    const root = document.documentElement;
    const solid = window.matchMedia("(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)");
    const selectors = [
      collapsed ? ".collapsed-controls .sidebar-toggle" : ".brand .sidebar-toggle",
      ".composer-actions > .tool-button:first-of-type",
      ".send-button:not(.stop-answer)", ".stop-answer",
    ];
    let frame = 0, closed = false, previous = "";
    function sync() {
      frame = 0;
      const frames = solid.matches ? null : selectors.map(selector => {
        const button = document.querySelector<HTMLElement>(selector);
        const box = button?.getBoundingClientRect();
        if (!button || !box || !box.width || button.matches(":disabled") ||
            !button.contains(document.elementFromPoint(box.x + box.width/2, box.y + box.height/2))) {
          return [0, 0, 0, 0];
        }
        return [box.x, box.y, box.width, box.height];
      });
      const key = JSON.stringify(frames);
      if (previous === key) return;
      previous = key;
      void invoke<boolean>("sync_glass", { frames }).then(ok => {
        if (!closed && previous === key) root.classList.toggle("native-glass", ok && frames !== null);
      }).catch(() => root.classList.remove("native-glass"));
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(sync); };
    const resize = new ResizeObserver(schedule);
    document.querySelectorAll(".app-shell,.composer-wrap,.composer,.composer-actions").forEach(el => resize.observe(el));
    const changes = new MutationObserver(schedule);
    changes.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open","disabled","aria-expanded"] });
    document.addEventListener("scroll", schedule, true);
    solid.addEventListener("change", schedule);
    schedule();
    return () => {
      closed = true;
      resize.disconnect();
      changes.disconnect();
      document.removeEventListener("scroll", schedule, true);
      solid.removeEventListener("change", schedule);
      cancelAnimationFrame(frame);
      root.classList.remove("native-glass");
      void invoke("sync_glass", { frames: null }).catch(() => undefined);
    };
  }, [enabled, view, collapsed, generating]);
}
