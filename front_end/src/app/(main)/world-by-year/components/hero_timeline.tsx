"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  FC,
  KeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import useContainerSize from "@/hooks/use_container_size";
import cn from "@/utils/core/cn";

import MilestoneCard, { MilestoneFace } from "./milestone_card";
import { KIND_COLOR, TODAY_PILL_CLASSNAME } from "./theme";
import { useWorldFormatters } from "./use_world_formatters";
import { useWorldData } from "./world_data_provider";
import {
  AREA_TITLE_KEYS,
  KIND_LABEL_KEYS,
  WorldQuestion,
} from "../data/questions";
import {
  buildMilestoneGroups,
  sortByMedian,
  todayToTheDay,
  YEAR_MAX,
} from "../helpers/forecast";
import {
  CARD_FADE,
  cardsPerSide,
  cardStep,
  DOT_FADE,
  FLOAT_GAP,
  FLOAT_STEM_END,
  HOVER_REACH,
  markPositions,
  nearestMark,
  PAGE_KEY_STEP,
  placeCards,
  STEM_BASE,
  stemPath,
  STEP_DEFAULT,
  yearLabels,
} from "../helpers/timeline_layout";

type Metrics = { pillWidth: number; cardHeight: number; step: number };

// The milestone the floating card is on. It stays after the card is put away,
// for the slider's value and for the keys to carry on from.
type Pick = {
  id: string;
  shown: boolean;
  // Put up by a finger: it stays, and can itself be tapped.
  tapped: boolean;
  // Sliding from the mark before; false when it appears or changes sides.
  glide: boolean;
};

type Props = {
  heroRef: RefObject<HTMLElement | null>;
  headRef: RefObject<HTMLElement | null>;
  onJump: (question: WorldQuestion) => void;
  className?: string;
};

// The desktop hero: a to-scale band from today with every forecast as a
// mark, capability above the line and adoption below. A few cards rest
// around it and never change; moving along the band shows the nearest
// milestone in a separate card that floats by its mark.
const HeroTimeline: FC<Props> = ({ heroRef, headRef, onJump, className }) => {
  const t = useTranslations();
  const locale = useLocale();
  const hintId = useId();
  const { questions, byId } = useWorldData();
  const { formatDate } = useWorldFormatters();
  const { ref: rootRef, width: column } = useContainerSize<HTMLDivElement>();
  const pillRef = useRef<HTMLElement>(null);
  const floatRef = useRef<HTMLDivElement>(null);
  const zoneRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<{
    inside: boolean;
    type: string;
    shownAtPress: string | null;
  }>({ inside: false, type: "mouse", shownAtPress: null });
  const [today] = useState(todayToTheDay);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [pick, setPick] = useState<Pick | null>(null);
  const [litGroup, setLitGroup] = useState<number | null>(null);

  const sorted = useMemo(() => sortByMedian(questions), [questions]);
  const maxGroups = cardsPerSide(column);
  const groups = useMemo(
    () => buildMilestoneGroups(questions, maxGroups),
    [questions, maxGroups]
  );
  const resting = useMemo(
    () => new Set(groups.map((group) => group.milestones[0]?.id)),
    [groups]
  );

  const cardHeight = metrics?.cardHeight ?? 0;
  const todayX = (metrics?.pillWidth ?? 0) / 2;
  const layout = placeCards(
    groups,
    column,
    cardHeight,
    metrics?.step ?? STEP_DEFAULT
  );
  const { perSide, lineY } = layout;
  const markX = useMemo(
    () => markPositions(sorted, column, todayX, today),
    [sorted, column, todayX, today]
  );

  // Every card is as tall as the tallest of all the statements, and the
  // cards step away from the line by as much as the hero's height leaves.
  useLayoutEffect(() => {
    if (!column) return;
    const measure = () => {
      const float = floatRef.current;
      const pill = pillRef.current;
      const hero = heroRef.current;
      const frame = rootRef.current?.parentElement;
      if (!float || !pill || !hero || !frame) return;
      // The floating card holds every statement in one cell, so left to
      // itself it is as tall as the tallest.
      const height = float.style.height;
      float.style.height = "";
      const tallest = float.offsetHeight;
      float.style.height = height;
      const fill = parseFloat(getComputedStyle(hero).minHeight) || 0;
      const frameStyle = getComputedStyle(frame);
      const free =
        fill -
        (headRef.current?.offsetHeight ?? 0) -
        parseFloat(frameStyle.paddingTop) -
        parseFloat(frameStyle.paddingBottom) -
        2 * tallest -
        STEM_BASE.cap -
        STEM_BASE.use;
      const next: Metrics = {
        pillWidth: pill.offsetWidth,
        cardHeight: tallest,
        step: fill ? cardStep(free, perSide) : STEP_DEFAULT,
      };
      setMetrics((prev) =>
        prev &&
        prev.pillWidth === next.pillWidth &&
        prev.cardHeight === next.cardHeight &&
        prev.step === next.step
          ? prev
          : next
      );
    };
    measure();
    window.addEventListener("resize", measure);
    document.fonts?.ready.then(measure);
    return () => window.removeEventListener("resize", measure);
  }, [column, perSide, locale, heroRef, headRef, rootRef]);

  const picked = pick ? byId.get(pick.id) : undefined;
  const floating = !!pick?.shown && !!picked;
  const tapped = floating && !!pick?.tapped;

  const show = (question: WorldQuestion, byTouch: boolean) =>
    setPick((prev) =>
      prev?.shown && prev.id === question.id && prev.tapped === byTouch
        ? prev
        : {
            id: question.id,
            shown: true,
            tapped: byTouch,
            glide: !!prev?.shown && byId.get(prev.id)?.kind === question.kind,
          }
    );
  const hide = () =>
    setPick((prev) =>
      prev?.shown ? { ...prev, shown: false, tapped: false } : prev
    );

  // A card put up by a finger goes away with a tap anywhere else.
  useEffect(() => {
    if (!tapped) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (
        !zoneRef.current?.contains(target) &&
        !floatRef.current?.contains(target)
      ) {
        setPick((prev) =>
          prev?.shown ? { ...prev, shown: false, tapped: false } : prev
        );
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () =>
      document.removeEventListener("pointerdown", onPointerDown, true);
  }, [tapped]);

  useEffect(() => {
    if (!floating) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setPick((prev) =>
        prev?.shown ? { ...prev, shown: false, tapped: false } : prev
      );
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [floating]);

  // Above the line the nearest capability, from the line down the nearest
  // adoption.
  const markAt = (event: ReactPointerEvent | ReactMouseEvent) => {
    const zone = event.currentTarget.getBoundingClientRect();
    return nearestMark(
      sorted,
      markX,
      event.clientY - zone.top < HOVER_REACH.cap ? "cap" : "use",
      event.clientX - zone.left
    );
  };

  const onZonePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const pointer = pointerRef.current;
    pointer.type = event.pointerType || "mouse";
    // A mouse preview must not count as the first tap.
    pointer.shownAtPress = tapped && pick ? pick.id : null;
    if (pointer.type === "mouse") pointer.inside = true;
    const question = markAt(event);
    if (question) show(question, pointer.type !== "mouse");
  };

  const onZonePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const byMouse = event.pointerType === "mouse";
    if (byMouse) pointerRef.current.inside = true;
    // A finger dragged along the band moves the card from mark to mark.
    else if (!event.buttons && !(event.pressure > 0)) return;
    const question = markAt(event);
    if (question) show(question, !byMouse);
  };

  const onHoverLeave = (
    event: ReactPointerEvent<HTMLElement>,
    other: RefObject<HTMLElement | null>
  ) => {
    if (event.pointerType !== "mouse") return;
    const to = event.relatedTarget;
    if (to instanceof Node && other.current?.contains(to)) return;
    pointerRef.current.inside = false;
    hide();
  };

  // A mouse click goes to the forecast. A finger's first tap only shows the
  // card; a second tap on the same milestone goes.
  const onZoneClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    const { type, shownAtPress } = pointerRef.current;
    const question = markAt(event);
    if (!question || (type !== "mouse" && shownAtPress !== question.id)) {
      return;
    }
    if (type !== "mouse") hide();
    onJump(question);
  };

  const onZoneFocus = () => {
    if (
      pointerRef.current.inside ||
      tapped ||
      !zoneRef.current?.matches(":focus-visible")
    ) {
      return;
    }
    const question = picked ?? sorted[0];
    if (question) show(question, false);
  };

  const onZoneBlur = () => {
    if (!pointerRef.current.inside && !tapped) hide();
  };

  const onZoneKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = sorted.length - 1;
    const index = picked ? sorted.indexOf(picked) : -1;
    let to: number;
    switch (event.key) {
      case "ArrowRight":
      case "ArrowUp":
        to = Math.min(last, index + 1);
        break;
      case "ArrowLeft":
      case "ArrowDown":
        to = Math.max(0, index - 1);
        break;
      case "PageUp":
        to = Math.min(last, index + PAGE_KEY_STEP);
        break;
      case "PageDown":
        to = Math.max(0, index - PAGE_KEY_STEP);
        break;
      case "Home":
        to = 0;
        break;
      case "End":
        to = last;
        break;
      case "Escape":
        hide();
        return;
      case "Enter":
        if (picked) {
          event.preventDefault();
          onJump(picked);
        }
        return;
      default:
        return;
    }
    event.preventDefault();
    const question = sorted[to];
    if (question) show(question, false);
  };

  const fade = (index: number) =>
    (floating || litGroup != null) && litGroup !== index;
  const valueQuestion = picked ?? sorted[0];
  const hoverTop = lineY - HOVER_REACH.cap;
  const floatTop = {
    cap: hoverTop - FLOAT_GAP - cardHeight,
    use: lineY + HOVER_REACH.use + FLOAT_GAP,
  };
  const pickedX = picked ? markX.get(picked.id) ?? 0 : 0;
  const floatLeft = Math.max(
    0,
    Math.min(column - layout.width, pickedX - layout.width / 2)
  );

  return (
    <div
      ref={rootRef}
      style={column ? { height: layout.height } : undefined}
      className={cn("relative", !metrics && "invisible", className)}
    >
      {column > 0 && (
        <>
          {groups.map((group, i) => {
            const question = group.milestones[0];
            const card = layout.cards[i];
            if (!question || !card) return null;
            return (
              <MilestoneCard
                key={question.id}
                question={question}
                formatDate={formatDate}
                lit={litGroup === i}
                onJump={onJump}
                onLitChange={(lit) =>
                  setLitGroup((prev) => (lit ? i : prev === i ? null : prev))
                }
                style={{
                  left: card.left,
                  // Each card is as tall as its own statement and keeps the
                  // edge that faces the band, where its connector ends.
                  ...(group.kind === "cap"
                    ? { bottom: layout.height - card.top - cardHeight }
                    : { top: card.top }),
                  width: layout.width,
                  zIndex: 20 - card.order,
                  opacity: fade(i) ? CARD_FADE : 1,
                }}
              />
            );
          })}
          <svg
            aria-hidden
            width={column}
            height={layout.height}
            viewBox={`0 0 ${column} ${layout.height}`}
            className="pointer-events-none absolute left-0 top-0 overflow-visible"
          >
            {groups.map((group, i) => {
              const question = group.milestones[0];
              const card = layout.cards[i];
              if (!question || !card) return null;
              return (
                <path
                  key={question.id}
                  d={stemPath(
                    card.left + layout.width / 2,
                    group.kind === "cap" ? card.top + cardHeight : card.top,
                    markX.get(question.id) ?? 0,
                    lineY
                  )}
                  style={{ opacity: fade(i) ? CARD_FADE : 1 }}
                  className={cn(
                    "fill-none [transition:stroke_.2s,opacity_.2s_ease-out] motion-reduce:transition-none",
                    litGroup === i
                      ? "[stroke-width:1.5px] [stroke:rgba(var(--wby-ink),.85)]"
                      : "[stroke-width:1px] [stroke:var(--wby-rule)]"
                  )}
                />
              );
            })}
          </svg>
          {groups.map((group, i) => {
            const question = group.milestones[0];
            return question ? (
              <i
                key={question.id}
                style={{
                  left: markX.get(question.id),
                  top: lineY,
                  background: KIND_COLOR[group.kind],
                  opacity: fade(i) ? DOT_FADE : 1,
                }}
                className={cn(
                  "pointer-events-none absolute z-[3] -ml-[4.5px] -mt-[4.5px] size-[9px] rounded-full shadow-[0_0_0_2px_var(--wby-bg)] [transition:opacity_.2s_ease-out,transform_.2s_ease] motion-reduce:transition-none",
                  litGroup === i && "scale-[1.4]"
                )}
              />
            ) : null;
          })}
          <div
            style={{ left: todayX, top: lineY - 3 }}
            className="absolute right-0 h-1.5 rounded-r-[3px] bg-[rgba(var(--wby-ink),.24)]"
          />
          {sorted.map((question) => {
            const cap = question.kind === "cap";
            const hot = floating && picked === question;
            return (
              <i
                key={question.id}
                style={{
                  left: (markX.get(question.id) ?? 0) - 1.5,
                  top: cap ? lineY - 21 : lineY + 5,
                  background: KIND_COLOR[question.kind],
                }}
                className={cn(
                  "pointer-events-none absolute h-4 w-[3px] rounded-[1.5px] [transition:transform_.12s_ease,opacity_.2s_ease-out] motion-reduce:transition-none",
                  cap ? "origin-bottom" : "origin-top",
                  hot || resting.has(question.id)
                    ? "opacity-100"
                    : "opacity-[var(--wby-mark-rest)]",
                  hot && "[transform:scale(1.7,1.5)]"
                )}
              />
            );
          })}
          <b
            ref={pillRef}
            style={{ top: lineY - 39 }}
            className={cn("absolute left-0 z-[4]", TODAY_PILL_CLASSNAME)}
          >
            {t("worldByYearToday")}
          </b>
          <i
            style={{ left: todayX - 0.6, top: lineY - 21 }}
            className="absolute z-[1] h-[47px] w-0 border-l-[1.25px] border-dashed border-[var(--wby-rule)]"
          />
          {yearLabels(column, todayX, today).map(({ year, x, last }) => (
            <span
              key={year}
              style={{ left: x, top: lineY + 28 }}
              className={cn(
                "pointer-events-none absolute z-[2] bg-[var(--wby-bg)] text-[11px] tabular-nums leading-[14px] text-[var(--wby-muted)]",
                last ? "-translate-x-full pl-1" : "-translate-x-1/2 px-1"
              )}
            >
              {year}
            </span>
          ))}
          {/* Every card and the slider's value name their kind. */}
          {(["cap", "use"] as const).map((kind) => (
            <span
              key={kind}
              aria-hidden
              style={{
                color: KIND_COLOR[kind],
                ...(kind === "cap"
                  ? { bottom: layout.height - layout.capBottom }
                  : { top: layout.useTop }),
              }}
              className="absolute left-[calc(-1*min(30px,var(--wby-pad)_-_7px))] rotate-180 text-[11px] font-medium leading-none tracking-[.01em] [writing-mode:vertical-rl]"
            >
              {t(KIND_LABEL_KEYS[kind])}
            </span>
          ))}
          {floating && picked && (
            <>
              <i
                style={
                  picked.kind === "cap"
                    ? {
                        left: pickedX,
                        top: floatTop.cap + cardHeight,
                        height:
                          lineY - FLOAT_STEM_END - floatTop.cap - cardHeight,
                      }
                    : {
                        left: pickedX,
                        top: lineY + FLOAT_STEM_END,
                        height: floatTop.use - lineY - FLOAT_STEM_END,
                      }
                }
                className="pointer-events-none absolute z-[1] -ml-[.75px] w-0 border-l-[1.5px] border-[rgba(var(--wby-ink),.7)]"
              />
              <i
                style={{
                  left: pickedX,
                  top: lineY,
                  background: KIND_COLOR[picked.kind],
                }}
                className="pointer-events-none absolute z-[4] -ml-[5.5px] -mt-[5.5px] size-[11px] rounded-full shadow-[0_0_0_2px_var(--wby-bg)]"
              />
            </>
          )}
          <div
            ref={zoneRef}
            role="slider"
            tabIndex={0}
            aria-orientation="horizontal"
            aria-valuemin={1}
            aria-valuemax={sorted.length}
            aria-valuenow={
              valueQuestion ? sorted.indexOf(valueQuestion) + 1 : 1
            }
            aria-valuetext={
              valueQuestion &&
              t("worldByYearMilestoneValue", {
                date: formatDate(valueQuestion.median),
                kind: t(KIND_LABEL_KEYS[valueQuestion.kind]),
                area: t(AREA_TITLE_KEYS[valueQuestion.area]),
                statement: t(valueQuestion.headlineKey),
              })
            }
            aria-label={t("worldByYearTimelineLabel", {
              year: String(YEAR_MAX),
            })}
            aria-describedby={hintId}
            onPointerDown={onZonePointerDown}
            onPointerMove={onZonePointerMove}
            onPointerLeave={(event) => onHoverLeave(event, floatRef)}
            onClick={onZoneClick}
            onFocus={onZoneFocus}
            onBlur={onZoneBlur}
            onKeyDown={onZoneKeyDown}
            style={{
              top: hoverTop,
              height: HOVER_REACH.cap + HOVER_REACH.use,
            }}
            className="absolute inset-x-0 z-[5] cursor-pointer touch-pan-y rounded-md outline-none [-webkit-tap-highlight-color:transparent] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--wby-year)]"
          />
          <span id={hintId} className="sr-only">
            {t("worldByYearTimelineHint")}
          </span>
          <div
            ref={floatRef}
            aria-hidden
            onPointerLeave={(event) => onHoverLeave(event, zoneRef)}
            onClick={() => {
              if (!tapped || !picked) return;
              hide();
              onJump(picked);
            }}
            style={{
              width: layout.width,
              height: cardHeight || undefined,
              transform: `translate(${floatLeft}px,${
                floatTop[picked?.kind ?? "cap"]
              }px)`,
            }}
            className={cn(
              "absolute left-0 top-0 z-40 flex flex-col rounded-md border border-[rgba(var(--wby-ink),.3)] bg-[var(--wby-card)] px-[13px] py-[11px] shadow-[0_14px_36px_var(--wby-pop-shadow)] motion-reduce:transition-none",
              floating
                ? pick?.glide
                  ? "[transition:transform_.18s_cubic-bezier(.23,1,.32,1),opacity_.12s_ease-out]"
                  : "[transition:opacity_.12s_ease-out]"
                : "invisible opacity-0 [transition:opacity_.12s_ease-out,visibility_0s_.12s]",
              tapped && "cursor-pointer",
              !floating && "pointer-events-none"
            )}
          >
            {/* Bridges the gap to the band, so the mouse can cross it. */}
            {!tapped && (
              <span
                style={{
                  height: FLOAT_GAP + 1,
                  ...(picked?.kind === "use"
                    ? { bottom: "100%" }
                    : { top: "100%" }),
                }}
                className="absolute inset-x-0"
              />
            )}
            <span className="grid w-full flex-1">
              {sorted.map((question) => (
                <MilestoneFace
                  key={question.id}
                  question={question}
                  formatDate={formatDate}
                  className={cn(
                    "[grid-area:1/1]",
                    question !== picked && "invisible"
                  )}
                />
              ))}
            </span>
          </div>
        </>
      )}
    </div>
  );
};

export default HeroTimeline;
