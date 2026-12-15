"use client";

import { FC, RefObject, useEffect, useRef } from "react";

import useAppTheme from "@/hooks/use_app_theme";

import {
  AuroraConfig,
  CLOCK_RATE,
  FRAME_INTERVAL_MS,
  SCROLL_HOLD_MS,
} from "../helpers/aurora_effect";
import { createAuroraRenderer } from "../helpers/aurora_renderer";
import { prefersReducedMotion } from "../helpers/dom";

// From half a screen away the band is repainted and its loop runs, so it is
// never first drawn in view.
const NEAR_ROOT_MARGIN = "50% 0px";

type Props = {
  config: AuroraConfig;
  className?: string;
  headRef: RefObject<HTMLElement | null>;
  pauseRef: RefObject<boolean>;
  onDrawRef: RefObject<((canvas: HTMLCanvasElement) => void) | null>;
};

const AuroraCanvas: FC<Props> = ({
  config,
  className,
  headRef,
  pauseRef,
  onDrawRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { theme } = useAppTheme();
  const lightRef = useRef(theme === "light");
  const redrawRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    lightRef.current = theme === "light";
    redrawRef.current?.();
  }, [theme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const renderer = canvas && createAuroraRenderer(canvas, config);
    if (!canvas || !renderer) return;

    const reduceMotion = prefersReducedMotion();
    let clock = config.phase;
    let last: number | null = null;
    let lastDraw = 0;
    let raf: number | null = null;
    let running = false;
    let scrolling = false;
    let scrollTimer: ReturnType<typeof setTimeout> | undefined;
    let near = !("IntersectionObserver" in window);

    const headArea = () => {
      const head = headRef.current;
      if (!head) return null;
      const headRect = head.getBoundingClientRect();
      const canvasRect = canvas.getBoundingClientRect();
      return {
        left: headRect.left - canvasRect.left,
        top: headRect.top - canvasRect.top,
        width: headRect.width,
        height: headRect.height,
      };
    };

    const paint = () => {
      renderer.draw(clock, lightRef.current, headArea());
      onDrawRef.current?.(canvas);
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (
        (lastDraw && now - lastDraw < FRAME_INTERVAL_MS) ||
        scrolling ||
        pauseRef.current
      ) {
        return;
      }
      lastDraw = now;
      const dt = last == null ? 0 : Math.min(now - last, 50);
      last = now;
      clock += (dt / 1000) * CLOCK_RATE;
      paint();
    };

    const start = () => {
      if (running) return;
      running = true;
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      running = false;
      last = null;
      if (raf) cancelAnimationFrame(raf);
      raf = null;
    };
    const sync = () => {
      const active = !document.hidden && document.hasFocus();
      if (near && active && !reduceMotion) start();
      else stop();
    };
    // Sizing clears the canvas and the loop holds its frames while the page
    // scrolls, so a new size is painted at once.
    const onResize = () => {
      const rect = canvas.getBoundingClientRect();
      if (renderer.resize(rect.width, rect.height, window.devicePixelRatio)) {
        paint();
      }
    };
    // A tab coming back from the background may have lost its canvas pixels.
    const onVisibilityChange = () => {
      if (!document.hidden) paint();
      sync();
    };
    const onScroll = () => {
      scrolling = true;
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => {
        scrolling = false;
      }, SCROLL_HOLD_MS);
    };

    redrawRef.current = paint;
    onResize();

    const observer =
      "IntersectionObserver" in window
        ? new IntersectionObserver(
            ([entry]) => {
              const wasNear = near;
              near = !!entry?.isIntersecting;
              if (near && !wasNear) paint();
              sync();
            },
            { rootMargin: NEAR_ROOT_MARGIN }
          )
        : null;
    observer?.observe(canvas);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("blur", sync);
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", onVisibilityChange);
    document.fonts?.ready.then(paint);
    sync();

    return () => {
      stop();
      clearTimeout(scrollTimer);
      redrawRef.current = null;
      observer?.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("blur", sync);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [config, headRef, pauseRef, onDrawRef]);

  return <canvas ref={canvasRef} className={className} />;
};

export default AuroraCanvas;
