const OPEN_MS = 1120;
const CLOSE_MS = 800;
const TEXT_MS = 800;
const TEXT_DELAY_MS = 240;
const EASING = "cubic-bezier(0.2, 0, 0, 1)";
const STICKY_HEADING_HEIGHT = 80;
const STAY_CLOSED = { fill: "both" } as const;
const USER_SCROLL_EVENTS = ["wheel", "touchmove", "pointerdown", "keydown"] as const;

const cardOf = (item: HTMLElement) => item.querySelector<HTMLElement>("[data-skill-card]")!;
const panelOf = (item: HTMLElement) => item.querySelector<HTMLElement>("[data-skill-panel]");
const pointerOf = (item: HTMLElement) => item.querySelector<HTMLElement>("[data-skill-pointer]");
const boxOf = (element: Element) => element.getBoundingClientRect();

function animate(element: Element, frames: Keyframe[], duration: number, delay = 0) {
  const isReduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  return element.animate(frames, {
    duration: isReduced ? 0 : duration,
    delay: isReduced ? 0 : delay,
    easing: EASING,
    fill: "backwards",
  });
}

function stopMotion(item: HTMLElement) {
  for (const part of [panelOf(item), pointerOf(item)]) {
    for (const animation of part?.getAnimations({ subtree: true }) ?? []) animation.cancel();
  }
}

export interface PanelStart {
  readonly height: number;
  readonly pointerX: number | null;
}

/** Where a panel already showing in the item's row is now, so the next one can continue from it. */
export function readPanelStart(item: HTMLElement): PanelStart {
  const pointer = pointerOf(item);
  return {
    height: boxOf(panelOf(item)!).height,
    pointerX: pointer ? boxOf(pointer).left : null,
  };
}

export const isInSameRow = (left: HTMLElement, right: HTMLElement) =>
  Math.abs(boxOf(cardOf(left)).top - boxOf(cardOf(right)).top) < 1;

export const readCardHeight = (item: HTMLElement) => boxOf(cardOf(item)).height;

export const readCardTop = (item: HTMLElement) => boxOf(cardOf(item)).top;

export function openPanel(item: HTMLElement, closedCardHeight: number, start: PanelStart | null) {
  stopMotion(item);
  const panel = panelOf(item)!;
  const height = boxOf(panel).height;
  const from = start?.height ?? closedCardHeight - readCardHeight(item);
  const pointer = pointerOf(item);
  if (pointer) {
    const slide = start?.pointerX == null ? null : start.pointerX - boxOf(pointer).left;
    animate(
      pointer,
      slide === null
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [{ translate: `calc(-50% + ${slide}px) 0` }, { translate: "-50% 0" }],
      OPEN_MS,
    );
  }
  animate(
    panel.querySelector("[data-skill-text]")!,
    [{ opacity: 0 }, { opacity: 1 }],
    TEXT_MS,
    TEXT_DELAY_MS,
  );
  const motion = animate(panel, [{ height: `${from}px` }, { height: `${height}px` }], OPEN_MS);
  return { motion, height };
}

export function closePanel(item: HTMLElement, closedCardHeight: number, onClosed: () => void) {
  const panel = panelOf(item)!;
  const height = boxOf(panel).height;
  stopMotion(item);
  const to = Math.max(0, closedCardHeight - readCardHeight(item));
  const pointer = pointerOf(item);
  if (pointer) {
    animate(pointer, [{ opacity: 1 }, { opacity: 0 }], CLOSE_MS).effect?.updateTiming(STAY_CLOSED);
  }
  const text = panel.querySelector("[data-skill-text]")!;
  animate(text, [{ opacity: 1 }, { opacity: 0 }], CLOSE_MS).effect?.updateTiming(STAY_CLOSED);
  const motion = animate(
    panel,
    [
      { height: `${height}px`, opacity: 1 },
      { height: `${to}px`, opacity: to > 0 ? 1 : 0 },
    ],
    CLOSE_MS,
  );
  motion.effect?.updateTiming(STAY_CLOSED);
  motion.addEventListener("finish", onClosed);
  return motion;
}

const isMoving = ({ playState }: Animation) => playState === "running" || playState === "paused";

let releaseHeldCard = () => {};

/** Holds the clicked card still while panels move, easing up only as far as its own panel needs. */
export function holdCard(
  item: HTMLElement,
  top: number,
  motions: readonly Animation[],
  opened: { motion: Animation; height: number } | null,
) {
  releaseHeldCard();
  const scroller = item.closest<HTMLElement>("[data-skills-scroller]");
  if (!scroller) return;
  const view = boxOf(scroller);
  const hiddenBelow = opened ? top + readCardHeight(item) + opened.height - view.bottom : 0;
  const roomAbove = top - view.top - STICKY_HEADING_HEIGHT;
  const rise = Math.max(0, Math.min(hiddenBelow, roomAbove));
  let frame = 0;
  const release = () => {
    cancelAnimationFrame(frame);
    scroller.style.overflowAnchor = "";
    for (const type of USER_SCROLL_EVENTS) scroller.removeEventListener(type, release);
  };
  const follow = () => {
    if (!item.isConnected) return release();
    const progress = opened?.motion.effect?.getComputedTiming().progress ?? 1;
    scroller.scrollTop += readCardTop(item) - (top - rise * progress);
    if (motions.some(isMoving)) {
      frame = requestAnimationFrame(follow);
    } else {
      release();
    }
  };
  scroller.style.overflowAnchor = "none";
  for (const type of USER_SCROLL_EVENTS) {
    scroller.addEventListener(type, release, { passive: true });
  }
  releaseHeldCard = release;
  follow();
}
