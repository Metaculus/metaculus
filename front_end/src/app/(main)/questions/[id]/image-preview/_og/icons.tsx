import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";

/** FontAwesome icon at `size` px tall (the `svg-inline--fa` 1em box). */
export function FaIcon({
  icon,
  size,
  color,
}: {
  icon: IconDefinition;
  size: number;
  color: string;
}) {
  const [width, height, , , path] = icon.icon;
  const paths = Array.isArray(path) ? path : [path];
  return (
    <svg
      width={(width / height) * size}
      height={size}
      viewBox={`0 0 ${width} ${height}`}
      style={{ flexShrink: 0 }}
    >
      {paths.map((d, i) => (
        <path key={i} d={d} fill={color} />
      ))}
    </svg>
  );
}
