import { CSSProperties, FC } from "react";

import { WorldArea } from "../data/questions";
import { SECTION_TILES } from "../helpers/top_bar";

const TILE_SIZE = 8;
// The tile's two middle rows: no cell in them is ever knocked out.
const STRIP_ROWS = [3, 4];
// Slightly wider than a cell, so no seam shows when the strip is stretched.
const CELL_WIDTH = 1.02;

const stripCells = (area: WorldArea) =>
  STRIP_ROWS.flatMap((row, i) =>
    SECTION_TILES[area]
      .filter((cell) => cell.y === row)
      .map((cell) => ({ ...cell, column: i * TILE_SIZE + cell.x }))
  );

// A section's top bar tile, laid out as one row of pixels.
const SectionStrip: FC<{ area: WorldArea }> = ({ area }) => {
  const cells = stripCells(area);

  return (
    <svg
      viewBox={`0 0 ${cells.length} 1`}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      aria-hidden
      className="wby-strip block h-2 w-full flex-none max-[720px]:h-1.5"
    >
      {(["light", "dark"] as const).map((theme) => (
        <g
          key={theme}
          className={theme === "dark" ? "hidden dark:inline" : "dark:hidden"}
        >
          {cells.map((cell) => (
            <rect
              key={cell.column}
              x={cell.column}
              y={0}
              width={CELL_WIDTH}
              height={1}
              fill={cell[theme] ?? undefined}
              style={{ "--x": cell.column } as CSSProperties}
            />
          ))}
        </g>
      ))}
    </svg>
  );
};

export default SectionStrip;
