import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

import { logError } from "@/utils/core/errors";

export const CARD_WIDTH = 1240;
export const CARD_HEIGHT = 630;
// The header image sits 6px in from the left edge (a stray `ml-1.5` on the
// original page), showing a strip of the card background.
const IMAGE_LEFT = 6;

const PLACEHOLDER_PATH = join(
  process.cwd(),
  "src/app/assets/images/tournament.png"
);
const FETCH_TIMEOUT_MS = 5000;

const BLUR_SIGMA = 4;
const BLUR_PAD = 3 * BLUR_SIGMA;

export type ChipStrip = { top: number; height: number; width: number };

export type TournamentBackdrop = {
  /** Card background, header image and darkening gradient, as a PNG data URI. */
  image: string;
  /** The `chip` strip of `image` blurred, for the question count's `backdrop-filter`. */
  chip: string;
};

/**
 * The header image cropped to the card, or the placeholder if there is none
 * or it fails to load or decode.
 */
export async function loadCoverImage(url: string | null): Promise<Buffer> {
  if (url) {
    try {
      return await coverImage(await fetchHeaderImage(url));
    } catch (error) {
      logError(error);
    }
  }
  return coverImage(await readFile(PLACEHOLDER_PATH));
}

async function fetchHeaderImage(url: string): Promise<Buffer> {
  const { protocol } = new URL(url);
  if (protocol !== "https:" && protocol !== "http:") {
    throw new Error(`Unsupported header image URL: ${url}`);
  }
  const response = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Header image request failed: ${response.status}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

const snap = (value: number) => Math.floor(value + 0.5);

/**
 * The header image as Chrome paints `object-fit: cover` into the
 * CARD_WIDTH × CARD_HEIGHT box at IMAGE_LEFT, cropped to the visible part of
 * the card. Chrome snaps the scaled image's edges to whole pixels and samples
 * upscales bilinearly at pixel centers; libvips' affine samples half a source
 * pixel off from that, hence the `(s - 1) / 2` shift.
 */
async function coverImage(source: Buffer): Promise<Buffer> {
  // Browsers apply EXIF orientation by default.
  const { orientation = 1 } = await sharp(source).metadata();
  const headerImage =
    orientation > 1 ? await sharp(source).rotate().png().toBuffer() : source;
  const { width = 0, height = 0 } = await sharp(headerImage).metadata();
  if (!width || !height) throw new Error("Header image has no size");
  const scale = Math.max(CARD_WIDTH / width, CARD_HEIGHT / height);
  const x = IMAGE_LEFT + (CARD_WIDTH - width * scale) / 2;
  const y = (CARD_HEIGHT - height * scale) / 2;
  const left = snap(x);
  const top = snap(y);
  const scaledWidth = snap(x + width * scale) - left;
  const scaledHeight = snap(y + height * scale) - top;
  const visible = {
    left: IMAGE_LEFT - left,
    top: -top,
    width: CARD_WIDTH - IMAGE_LEFT,
    height: CARD_HEIGHT,
  };

  if (scale < 1) {
    return sharp(headerImage)
      .resize(scaledWidth, scaledHeight, { fit: "fill" })
      .extract(visible)
      .png()
      .toBuffer();
  }

  // Edge pixels are repeated first so the outermost rows and columns sample
  // the image instead of transparency, as Chrome's clamped sampling does.
  const pad = 2;
  const sx = scaledWidth / width;
  const sy = scaledHeight / height;
  const padX = Math.round(pad * sx);
  const padY = Math.round(pad * sy);
  // Only the visible part is scaled up: a tall, narrow header would otherwise
  // become an image tens of thousands of pixels high.
  const cropX = visibleSource(visible.left, visible.width, sx, width, pad);
  const cropY = visibleSource(visible.top, visible.height, sy, height, pad);
  const originX = Math.round(cropX.start * sx);
  const originY = Math.round(cropY.start * sy);
  const padded = await sharp(headerImage)
    .extract({
      left: cropX.start,
      top: cropY.start,
      width: cropX.size,
      height: cropY.size,
    })
    .extend({
      top: pad,
      bottom: pad,
      left: pad,
      right: pad,
      extendWith: "copy",
    })
    .png()
    .toBuffer();
  const scaled = await sharp(padded)
    .affine(
      [
        [sx, 0],
        [0, sy],
      ],
      {
        odx: (sx - 1) / 2 + padX - pad * sx + cropX.start * sx - originX,
        ody: (sy - 1) / 2 + padY - pad * sy + cropY.start * sy - originY,
        interpolator: "bilinear",
      }
    )
    .png()
    .toBuffer();
  return sharp(scaled)
    .extract({
      ...visible,
      left: visible.left + padX - originX,
      top: visible.top + padY - originY,
    })
    .png()
    .toBuffer();
}

/** Source pixels behind `length` scaled pixels from `start`, plus a margin. */
function visibleSource(
  start: number,
  length: number,
  scale: number,
  sourceSize: number,
  margin: number
) {
  const from = Math.max(0, Math.floor(start / scale) - margin);
  const to = Math.min(sourceSize, Math.ceil((start + length) / scale) + margin);
  return { start: from, size: to - from };
}

/**
 * Composites everything behind the card's text with sharp, since satori
 * can't do `backdrop-filter` and resvg resamples images differently.
 */
export async function renderTournamentBackdrop(
  cover: Buffer,
  {
    background,
    overlay,
    chip,
  }: { background: string; overlay: string; chip: ChipStrip }
): Promise<TournamentBackdrop> {
  // `bg-gradient-to-b from-transparent via-{overlay}/40 to-{overlay}/80`
  const gradient = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${CARD_HEIGHT}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${overlay}" stop-opacity="0"/><stop offset="0.5" stop-color="${overlay}" stop-opacity="0.4"/><stop offset="1" stop-color="${overlay}" stop-opacity="0.8"/></linearGradient></defs><rect width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="url(#g)"/></svg>`
  );
  const backdrop = await sharp({
    create: {
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      channels: 3,
      background,
    },
  })
    .composite([
      { input: cover, left: IMAGE_LEFT, top: 0 },
      { input: gradient, left: 0, top: 0 },
    ])
    .png()
    .toBuffer();

  const padTop = Math.min(BLUR_PAD, chip.top);
  const padBottom = Math.min(BLUR_PAD, CARD_HEIGHT - chip.top - chip.height);
  const blurredChip = await sharp(
    await sharp(backdrop)
      .extract({
        left: 0,
        top: chip.top - padTop,
        width: CARD_WIDTH,
        height: chip.height + padTop + padBottom,
      })
      .blur(BLUR_SIGMA)
      .png()
      .toBuffer()
  )
    .extract({ left: 0, top: padTop, width: chip.width, height: chip.height })
    .png()
    .toBuffer();

  return {
    image: toDataUri(backdrop),
    chip: toDataUri(blurredChip),
  };
}

const toDataUri = (png: Buffer) =>
  `data:image/png;base64,${png.toString("base64")}`;
