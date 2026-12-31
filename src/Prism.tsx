import { memo, useEffect, useRef } from "react";
import "./prism.css";

const signals = {
  idle: { level: 0.67, color: "#7396c7" },
  ready: { level: 0.59, color: "#8ad9b1" },
  stopping: { level: 0.73, color: "#ffc781" },
  search: { level: 0.43, color: "#b69af2" },
  documents: { level: 0.51, color: "#8ad9b1" },
  answer: { level: 0.27, color: "#91cdff" },
  download: { level: 0.36, color: "#63c9ba" },
  starting: { level: 0.56, color: "#ffc781" },
  error: { level: 0.77, color: "#ff9d99" },
} as const;

type Activity = keyof typeof signals;
type Sample = { at: number; activity: Activity };
const timeWindow = 28_000;

export const Prism = memo(function Prism({ activity }: { activity: Activity }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const history = useRef<Sample[]>([]);
  const redraw = useRef<(() => void) | null>(null);

  useEffect(() => {
    const samples = history.current;
    const at = performance.now();
    const previous = samples.at(-1);
    if (!previous) samples.push({ at: at - timeWindow, activity });
    else if (previous.activity !== activity) samples.push({ at, activity });
    redraw.current?.();
  }, [activity]);

  useEffect(() => {
    const node = canvas.current;
    if (!node || !window.CanvasRenderingContext2D || !window.ResizeObserver) return;
    const ctx = node.getContext("2d");
    if (!ctx) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const solid = window.matchMedia("(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)");
    let frame = 0;
    let width = 0;
    let height = 0;
    let scale = 1;

    function draw(now: number) {
      if (!ctx || !width || solid.matches) return;
      const samples = history.current;
      const start = now - timeWindow;
      while (samples.length > 1 && samples[1].at <= start) samples.shift();

      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.lineWidth = 1.5;
      ctx.lineJoin = "round";
      ctx.shadowBlur = 12;
      const x = (at: number) => Math.min(width, Math.max(0, (at - start) / timeWindow * width));
      let previousY = height * (signals[samples[0]?.activity ?? "idle"].level);
      samples.forEach((sample, index) => {
        const { level, color } = signals[sample.activity];
        const from = x(sample.at);
        const to = samples[index + 1] ? x(samples[index + 1].at) : width;
        const y = height * level;
        ctx.beginPath();
        ctx.moveTo(from, previousY);
        ctx.lineTo(from, y);
        ctx.lineTo(to, y);
        ctx.strokeStyle = ctx.shadowColor = color;
        ctx.stroke();
        previousY = y;
      });
    }

    function tick(now: number) {
      draw(now);
      if (history.current.length > 1) frame = requestAnimationFrame(tick);
    }

    function sync() {
      cancelAnimationFrame(frame);
      if (document.hidden || solid.matches) return;
      draw(performance.now());
      if (!motion.matches && history.current.length > 1) frame = requestAnimationFrame(tick);
    }

    const observer = new ResizeObserver(([entry]) => {
      width = entry.contentRect.width;
      height = entry.contentRect.height;
      scale = Math.min(window.devicePixelRatio || 1, 2);
      node.width = Math.round(width * scale);
      node.height = Math.round(height * scale);
      sync();
    });
    observer.observe(node);
    redraw.current = sync;
    document.addEventListener("visibilitychange", sync);
    motion.addEventListener("change", sync);
    solid.addEventListener("change", sync);
    return () => {
      redraw.current = null;
      observer.disconnect();
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", sync);
      motion.removeEventListener("change", sync);
      solid.removeEventListener("change", sync);
    };
  }, []);

  return <div className="prism-light" aria-hidden="true">
    <canvas className="prism-timeline" ref={canvas} />
  </div>;
});
