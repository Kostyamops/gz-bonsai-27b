import { useEffect, useRef } from "react";

export function GlassRim() {
  const rim = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const layer = rim.current;
    const frame = layer?.parentElement;
    if (!layer || !frame || !window.matchMedia || !window.ResizeObserver) return;

    const solid = window.matchMedia("(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)");
    let generation = 0;
    let destroy: (() => void) | undefined;

    function sync() {
      const current = ++generation;
      destroy?.();
      destroy = undefined;
      if (solid.matches) return;
      void import("./vendor/liquid-glass.js").then(({ createGlass }) => {
        if (current !== generation) return;
        const glass = createGlass(layer!, {
          fit: true, cornerFrame: frame!, refraction: 8, bezel: 0.45, chroma: 0.12, specular: 0.55,
        });
        destroy = () => glass.destroy();
      }).catch(() => { /* The CSS surface remains available. */ });
    }

    solid.addEventListener("change", sync);
    sync();
    return () => {
      generation++;
      destroy?.();
      solid.removeEventListener("change", sync);
    };
  }, []);

  return <span ref={rim} className="glass-rim" aria-hidden="true" />;
}
