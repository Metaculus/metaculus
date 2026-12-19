import { interText } from "@/utils/og/fonts.server";
import { OgTheme, ogColors, withAlpha } from "@/utils/og/theme";

export type OgJobRow = { name: string; value: number };

// JobsMonitorChart at the md breakpoint, without insights or footer note.
const BAR_SCALE = 30;
const COLUMN_GAP = 8;
const HEADER_COLUMN_WIDTH = (width: number) => (width - 4 * COLUMN_GAP) / 5;
const ROW_HEIGHT = 24;
const ROW_GAP = 4;
const BARS_PADDING_Y = 4;

type Props = {
  width: number;
  jobs: OgJobRow[];
  theme: OgTheme;
};

export function JobsChart({ width, jobs, theme }: Props) {
  const color = ogColors(theme);
  const half = width / 2;
  const positive = jobs
    .filter((job) => job.value >= 0)
    .sort((a, b) => b.value - a.value);
  const negative = jobs
    .filter((job) => job.value < 0)
    .sort((a, b) => b.value - a.value);
  const groupHeight = (count: number) =>
    count ? count * ROW_HEIGHT + (count - 1) * ROW_GAP : 0;
  const barsHeight =
    2 * BARS_PADDING_Y +
    groupHeight(positive.length) +
    ROW_GAP +
    groupHeight(negative.length);
  const headerColumn = HEADER_COLUMN_WIDTH(width);

  const headerCell = (
    text: string,
    textColor: string,
    justifyContent: "flex-start" | "center" | "flex-end"
  ) => (
    <div
      style={{
        display: "flex",
        width: headerColumn,
        justifyContent,
        color: textColor,
      }}
    >
      {text}
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", width }}>
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          marginBottom: 8,
          ...interText(14, 400, 20),
          color: color("gray", 500),
        }}
      >
        (Percentage change in employment)
      </div>
      <div
        style={{
          display: "flex",
          gap: COLUMN_GAP,
          marginBottom: 16,
          ...interText(14, 500, 20),
        }}
      >
        {headerCell(`${BAR_SCALE}% lower`, color("salmon", 700), "flex-start")}
        {headerCell(
          `${BAR_SCALE / 2}% lower`,
          color("salmon", 700),
          "flex-start"
        )}
        {headerCell("2025 Baseline", color("blue", 800), "center")}
        {headerCell(
          `${BAR_SCALE / 2}% higher`,
          color("olive", 700),
          "flex-end"
        )}
        {headerCell("", color("olive", 700), "flex-end")}
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          position: "relative",
          width,
          height: barsHeight,
          paddingTop: BARS_PADDING_Y,
          gap: ROW_GAP,
          boxSizing: "border-box",
        }}
      >
        <GridLines
          width={width}
          height={barsHeight}
          color={color("gray", 500)}
        />
        <div style={{ display: "flex", paddingLeft: half }}>
          <BarList jobs={positive} width={half} theme={theme} />
        </div>
        <div style={{ display: "flex" }}>
          <BarList jobs={negative} width={half} theme={theme} />
        </div>
      </div>
    </div>
  );
}

function BarList({
  jobs,
  width,
  theme,
}: {
  jobs: OgJobRow[];
  width: number;
  theme: OgTheme;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: ROW_GAP }}>
      {jobs.map((job) => (
        <Bar key={job.name} job={job} width={width} theme={theme} />
      ))}
    </div>
  );
}

function Bar({
  job,
  width,
  theme,
}: {
  job: OgJobRow;
  width: number;
  theme: OgTheme;
}) {
  const color = ogColors(theme);
  const isPositive = job.value >= 0;
  const accent = color("mc-option", isPositive ? 3 : 2);
  // Browsers snap box edges to whole pixels; the bars start at the baseline.
  const barWidth = Math.round(
    Math.min((Math.abs(job.value) * 100) / BAR_SCALE, 100) * (width / 100)
  );

  return (
    <div
      style={{
        display: "flex",
        position: "relative",
        width,
        height: ROW_HEIGHT,
        justifyContent: isPositive ? "flex-start" : "flex-end",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 0,
          [isPositive ? "left" : "right"]: 0,
          width: barWidth,
          height: ROW_HEIGHT,
          boxSizing: "border-box",
          borderRadius: 8,
          border: `1px solid ${withAlpha(accent, 0.5)}`,
          backgroundColor: withAlpha(accent, theme === "dark" ? 0.3 : 0.2),
        }}
      />
      <div
        style={{
          display: "flex",
          position: "relative",
          alignItems: "center",
          height: ROW_HEIGHT,
          padding: "0 10px",
          minWidth: 0,
        }}
      >
        <div
          style={{
            ...interText(14, 500, 20),
            color: color("gray", 900),
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {job.name}
        </div>
      </div>
    </div>
  );
}

const DASH = 3;
const DASH_GAP = 2;

// Browsers stretch the gaps of a dashed border so each side starts and ends
// with a full dash.
function dashArray(length: number) {
  const count = Math.max(
    2,
    Math.round((length + DASH_GAP) / (DASH + DASH_GAP))
  );
  return `${DASH} ${(length - count * DASH) / (count - 1)}`;
}

/** The dashed quarter grid behind the bars: outer left, top and right sides, plus three dividers. */
function GridLines({
  width,
  height,
  color,
}: {
  width: number;
  height: number;
  color: string;
}) {
  const quarter = (width - 2) / 4;
  const vertical = [
    { x: 0, top: 0 },
    ...[1, 2, 3].map((i) => ({ x: Math.round(1 + i * quarter), top: 1 })),
    { x: width - 1, top: 0 },
  ];
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{ position: "absolute", top: 0, left: 0 }}
    >
      <g opacity="0.5" stroke={color} strokeWidth="1" fill="none">
        <line
          x1={0}
          x2={width}
          y1={0.5}
          y2={0.5}
          strokeDasharray={dashArray(width)}
        />
        {vertical.map(({ x, top }) => (
          <line
            key={x}
            x1={x + 0.5}
            x2={x + 0.5}
            y1={top}
            y2={height}
            strokeDasharray={dashArray(height - top)}
          />
        ))}
      </g>
    </svg>
  );
}
