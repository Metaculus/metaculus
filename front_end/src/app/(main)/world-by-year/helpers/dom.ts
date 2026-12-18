export const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Brings a section under the top bar and moves focus to its title.
export const scrollToSection = (section: HTMLElement) => {
  section.scrollIntoView({
    behavior: prefersReducedMotion() ? "auto" : "smooth",
    block: "start",
  });
  section.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
};

// The click that ends a mouse drag is swallowed, so the drag opens nothing.
export const swallowNextClick = (el: HTMLElement) => {
  const swallow = (event: MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
  };
  el.addEventListener("click", swallow, { capture: true, once: true });
  setTimeout(
    () => el.removeEventListener("click", swallow, { capture: true }),
    0
  );
};
