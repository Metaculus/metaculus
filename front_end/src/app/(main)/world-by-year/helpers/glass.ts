const GLASS_CELL_PX = 14;

// The glass behind an area card is the band itself: the patch of the band
// behind the box is copied into a tiny canvas that the browser scales back
// up, which blurs it for free.
export const drawGlass = (
  band: HTMLCanvasElement,
  box: HTMLElement,
  glass: HTMLCanvasElement
) => {
  const glassCtx = glass.getContext("2d");
  if (!glassCtx) return;
  const boxRect = box.getBoundingClientRect();
  const bandRect = band.getBoundingClientRect();
  if (!boxRect.width || !bandRect.width) return;
  const cols = Math.max(2, Math.ceil(boxRect.width / GLASS_CELL_PX));
  const rows = Math.max(2, Math.ceil(boxRect.height / GLASS_CELL_PX));
  if (glass.width !== cols || glass.height !== rows) {
    glass.width = cols;
    glass.height = rows;
  }
  const scale = band.width / bandRect.width;
  glassCtx.imageSmoothingEnabled = true;
  glassCtx.imageSmoothingQuality = "high";
  glassCtx.filter = "none";
  glassCtx.fillStyle =
    getComputedStyle(box).getPropertyValue("--wby-bg").trim() || "#1c2127";
  glassCtx.fillRect(0, 0, cols, rows);
  glassCtx.filter = "blur(1.4px) saturate(1.15)";
  const sx = (boxRect.left - bandRect.left) * scale;
  const sy = (boxRect.top - bandRect.top) * scale;
  const sw = boxRect.width * scale;
  const sh = boxRect.height * scale;
  const offsetX = Math.max(0, -sx);
  const offsetY = Math.max(0, -sy);
  const clipW = sw - offsetX - Math.max(0, sx + sw - band.width);
  const clipH = sh - offsetY - Math.max(0, sy + sh - band.height);
  if (clipW <= 0 || clipH <= 0) return;
  glassCtx.drawImage(
    band,
    sx + offsetX,
    sy + offsetY,
    clipW,
    clipH,
    (offsetX / sw) * cols,
    (offsetY / sh) * rows,
    (clipW / sw) * cols,
    (clipH / sh) * rows
  );
};
