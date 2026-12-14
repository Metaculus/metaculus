import { RefObject, useEffect, useLayoutEffect, useRef } from "react";

const DRAWER_QUERY = "(max-width: 720px)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const DRAG_START_PX = 6;
const DRAG_CLOSE_PX = 110;
const SETTLE_MS = 300;
const SETTLE_TRANSITION = `transform ${SETTLE_MS}ms cubic-bezier(.32,.72,0,1)`;

type Options = {
  panelRef: RefObject<HTMLElement | null>;
  onClose: () => void;
};

// The phone drawer follows a downward drag on its handle or head. Let go past
// the threshold and it closes; short of it, it springs back. A tap on the
// handle closes it too.
export const useDrawerDrag = ({ panelRef, onClose }: Options) => {
  const handleRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);

  useLayoutEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    const panel = panelRef.current;
    const handle = handleRef.current;
    const head = headRef.current;
    if (!panel || !handle || !head) return;
    let drag: {
      y: number;
      pointerId: number;
      moved: boolean;
      onHandle: boolean;
    } | null = null;
    let settleTimer: number | undefined;
    const onDown = (event: PointerEvent) => {
      if (event.button || !window.matchMedia(DRAWER_QUERY).matches) return;
      drag = {
        y: event.clientY,
        pointerId: event.pointerId,
        moved: false,
        onHandle: event.currentTarget === handle,
      };
    };
    const onMove = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      const dy = Math.max(0, event.clientY - drag.y);
      if (!drag.moved) {
        if (dy < DRAG_START_PX) return;
        drag.moved = true;
        window.clearTimeout(settleTimer);
        panel.style.transition = "none";
        panel.setPointerCapture(event.pointerId);
      }
      panel.style.transform = `translateY(${dy}px)`;
    };
    const onEnd = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      const { y, moved, onHandle } = drag;
      drag = null;
      const released = event.type === "pointerup";
      if (!moved) {
        if (released && onHandle) closeRef.current();
        return;
      }
      if (released && event.clientY - y > DRAG_CLOSE_PX) {
        // The inline offset stays: the panel's leave transition starts from
        // where the finger let go.
        panel.style.transition = "";
        panel.style.setProperty("--wby-drawer-leave", `${SETTLE_MS}ms`);
        closeRef.current();
        return;
      }
      panel.style.transition = window.matchMedia(REDUCED_MOTION_QUERY).matches
        ? "none"
        : SETTLE_TRANSITION;
      panel.style.transform = "";
      settleTimer = window.setTimeout(() => {
        panel.style.transition = "";
      }, SETTLE_MS);
    };
    handle.addEventListener("pointerdown", onDown);
    head.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
    return () => {
      window.clearTimeout(settleTimer);
      handle.removeEventListener("pointerdown", onDown);
      head.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
    };
  }, [panelRef]);

  return { handleRef, headRef };
};
