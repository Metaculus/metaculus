import type { Rgb } from "../data/area_sections";

type Ribbon = {
  color: Rgb;
  y: number;
  amplitude: number;
  width: number;
  phase: number;
  speed: number;
  alpha: number;
};

export type AuroraConfig = {
  ribbons: Ribbon[];
  phase: number;
};

export const sectionAurora = (
  palette: [Rgb, Rgb, Rgb],
  index: number
): AuroraConfig => ({
  ribbons: [
    {
      color: palette[0],
      y: 0.33,
      amplitude: 0.06,
      width: 0.28,
      phase: index * 1.3,
      speed: 0.12,
      alpha: 0.62,
    },
    {
      color: palette[1],
      y: 0.42,
      amplitude: 0.05,
      width: 0.24,
      phase: 2.1 + index,
      speed: 0.09,
      alpha: 0.5,
    },
    {
      color: palette[2],
      y: 0.51,
      amplitude: 0.07,
      width: 0.3,
      phase: 4.2 + index * 0.7,
      speed: 0.07,
      alpha: 0.42,
    },
  ],
  phase: index * 37,
});

export const SHAPE = {
  offset: 0.01,
  thickness: 1.35,
  swing: 0.8,
  edge: 0.54,
  softness: 0.2,
  wave: 1.05,
  waveLength: 1.35,
  drift: -1,
  tilt: -0.12,
  arc: 0.17,
};

export const PIXEL = {
  size: 10,
  levels: 2,
  threshold: 0.04,
  edgeWidth: 0.1,
  brightness: 0.8,
};

export const GAIN = 1.5 * 2.2;
export const HEAD_CLEARING = { width: 1.15, radius: 0.95 };

export const BAYER_2 = [
  [0, 2],
  [3, 1],
];

export const RESOLUTION = 0.2;
export const CLOCK_RATE = 0.35;
export const FRAME_INTERVAL_MS = 66;
export const SCROLL_HOLD_MS = 140;

export const hash = (i: number, phase = 0) => {
  const v = Math.sin(i * 12.9898 + phase) * 43758.5453;
  return v - Math.floor(v);
};

export const createNoiseTile = () => {
  const tile = document.createElement("canvas");
  tile.width = tile.height = 256;
  const tileCtx = tile.getContext("2d");
  if (!tileCtx) return tile;
  const image = tileCtx.createImageData(256, 256);
  for (let i = 0; i < image.data.length; i += 4) {
    const v = 128 + (Math.random() - 0.5) * 110;
    image.data[i] = image.data[i + 1] = image.data[i + 2] = v;
    image.data[i + 3] = 255;
  }
  tileCtx.putImageData(image, 0, 0);
  return tile;
};
