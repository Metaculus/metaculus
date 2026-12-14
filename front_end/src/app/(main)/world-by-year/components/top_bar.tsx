"use client";

import { useTranslations } from "next-intl";
import {
  FC,
  RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import cn from "@/utils/core/cn";

import SectionTile from "./section_tile";
import { WORLD_BY_YEAR_THEME_CLASSNAME } from "./theme";
import { AREA_ORDER } from "../data/area_sections";
import { AREA_TITLE_KEYS, WorldArea } from "../data/questions";

// How far below the bar the section under the title is read.
const SECTION_PROBE_PX = 24;
const ROLL_SETTLE_MS = 520;

const FIRST_AREA = AREA_ORDER[0] as WorldArea;

type Direction = 1 | -1;

type ActiveSection = {
  section: WorldArea;
  direction: Direction;
  animate: boolean;
};

// Scrolling down, the next name comes up from below and the old one leaves
// through the top; scrolling up, the other way round. The spans are built
// here rather than by React so a leaving name can finish its transition.
const rollTitle = (
  el: HTMLElement,
  text: string,
  direction: Direction,
  animate: boolean,
  timerRef: RefObject<ReturnType<typeof setTimeout> | undefined>
) => {
  const makeSpan = () => {
    const span = document.createElement("span");
    span.className = "wby-roll-current";
    span.textContent = text;
    return span;
  };
  const current = el.querySelector<HTMLElement>(":scope > .wby-roll-current");
  if (current?.textContent === text) return;
  if (!current || !animate) {
    clearTimeout(timerRef.current);
    el.style.width = "";
    el.replaceChildren(makeSpan());
    return;
  }
  el.querySelectorAll(":scope > .wby-roll-out").forEach((node) =>
    node.remove()
  );
  const startWidth = el.getBoundingClientRect().width;
  current.className = "wby-roll-out";
  current.style.setProperty("--dy", `${-direction * 100}%`);
  current.style.setProperty("--rx", `${direction * 70}deg`);
  const next = makeSpan();
  next.classList.add("wby-roll-in");
  next.style.setProperty("--dy", `${direction * 100}%`);
  next.style.setProperty("--rx", `${-direction * 70}deg`);
  el.appendChild(next);
  // Layout width: the bounding box would include the 3D tilt.
  const endWidth = next.offsetWidth;
  el.style.width = `${startWidth}px`;
  void el.offsetWidth;
  el.style.width = `${endWidth}px`;
  void next.getBoundingClientRect();
  next.classList.remove("wby-roll-in");
  clearTimeout(timerRef.current);
  timerRef.current = setTimeout(() => {
    el.querySelectorAll(":scope > .wby-roll-out").forEach((node) =>
      node.remove()
    );
    el.style.transition = "none";
    el.style.width = "";
    void el.offsetWidth;
    el.style.transition = "";
  }, ROLL_SETTLE_MS);
};

const rollTile = (
  el: HTMLElement,
  section: WorldArea,
  direction: Direction,
  animate: boolean
) => {
  for (const tile of Array.from(el.children) as HTMLElement[]) {
    const on = tile.dataset.section === section;
    if (!animate) {
      tile.style.transition = "none";
      tile.style.setProperty("--ty", "0%");
      tile.classList.toggle("wby-tile-on", on);
      void tile.offsetWidth;
      tile.style.transition = "";
    } else if (on && !tile.classList.contains("wby-tile-on")) {
      tile.style.transition = "none";
      tile.style.setProperty("--ty", `${direction * 100}%`);
      void tile.offsetWidth;
      tile.style.transition = "";
      tile.style.setProperty("--ty", "0%");
      tile.classList.add("wby-tile-on");
    } else if (!on && tile.classList.contains("wby-tile-on")) {
      tile.style.setProperty("--ty", `${-direction * 100}%`);
      tile.classList.remove("wby-tile-on");
    }
  }
};

const RollingTitle: FC<{ text: string } & Omit<ActiveSection, "section">> = ({
  text,
  direction,
  animate,
}) => {
  const ref = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useLayoutEffect(() => {
    if (ref.current) rollTitle(ref.current, text, direction, animate, timerRef);
  }, [text, direction, animate]);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  return <span ref={ref} className="wby-roll" />;
};

export default function TopBar() {
  const t = useTranslations();
  const barRef = useRef<HTMLDivElement>(null);
  const tileRef = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(false);
  const [active, setActive] = useState<ActiveSection>({
    section: FIRST_AREA,
    direction: 1,
    animate: false,
  });

  const titles = useMemo(
    () =>
      Object.fromEntries(
        AREA_ORDER.map((area) => [area, t(AREA_TITLE_KEYS[area])])
      ) as Record<WorldArea, string>,
    [t]
  );

  // Shown once the first area's own title has scrolled under the site
  // header; the title names the area just below the bar.
  useEffect(() => {
    const sections = Array.from(
      document.querySelectorAll<HTMLElement>("[data-wby-section]")
    );
    const firstSection = sections[0];
    const firstTitle = firstSection?.querySelector("h2");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let lastScrollY = window.scrollY;
    let frame = 0;
    const update = () => {
      frame = 0;
      const bar = barRef.current;
      if (!bar || !firstTitle) return;
      const chromeBottom = bar.offsetTop;
      const nextShown =
        firstTitle.getBoundingClientRect().bottom <= chromeBottom;
      const probe = chromeBottom + bar.offsetHeight + SECTION_PROBE_PX;
      // Above the first area the bar is out of sight, waiting with its name.
      let section = nextShown
        ? null
        : (firstSection?.dataset.wbySection as WorldArea);
      for (const el of sections) {
        const rect = el.getBoundingClientRect();
        if (rect.top <= probe && rect.bottom > probe) {
          section = el.dataset.wbySection as WorldArea;
        }
      }
      const direction: Direction = window.scrollY >= lastScrollY ? 1 : -1;
      lastScrollY = window.scrollY;
      setShown(nextShown);
      setActive((previous) => {
        const nextSection = section ?? previous.section;
        return previous.section === nextSection
          ? previous
          : {
              section: nextSection,
              direction,
              animate: nextShown && !reducedMotion.matches,
            };
      });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  useLayoutEffect(() => {
    if (tileRef.current) {
      rollTile(
        tileRef.current,
        active.section,
        active.direction,
        active.animate
      );
    }
  }, [active]);

  return (
    <div
      ref={barRef}
      inert={!shown}
      className={cn(
        WORLD_BY_YEAR_THEME_CLASSNAME,
        "fixed inset-x-0 top-header z-40 border-b border-[var(--wby-line)] bg-[color-mix(in_srgb,var(--wby-bg)_80%,transparent)] font-sans backdrop-blur-[18px] backdrop-saturate-[1.15] transition-transform duration-[320ms] ease-[cubic-bezier(.23,1,.32,1)]",
        shown ? "translate-y-0" : "-translate-y-[105%]"
      )}
    >
      <div className="mx-auto flex w-full max-w-[1280px] items-center gap-8 px-[var(--wby-pad)] py-1.5 max-[720px]:py-1">
        <div className="flex flex-none items-center gap-2.5">
          <span
            ref={tileRef}
            aria-hidden
            className="wby-tile relative size-7 flex-none overflow-hidden rounded-[4px] shadow-[inset_0_0_0_1px_rgba(44,73,105,.1)] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,.1)]"
          >
            {AREA_ORDER.map((area) => (
              <span
                key={area}
                data-section={area}
                className={area === FIRST_AREA ? "wby-tile-on" : undefined}
              >
                <SectionTile section={area} />
              </span>
            ))}
          </span>
          <p className="m-0 whitespace-nowrap text-[18px] font-normal leading-[1.2] tracking-[-0.005em] text-[var(--wby-fg)]">
            <RollingTitle
              text={titles[active.section]}
              direction={active.direction}
              animate={active.animate}
            />
          </p>
        </div>
      </div>
    </div>
  );
}
