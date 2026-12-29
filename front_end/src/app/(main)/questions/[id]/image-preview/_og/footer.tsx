import { faComment as faRegularComment } from "@fortawesome/free-regular-svg-icons";
import { faComment, faUsers } from "@fortawesome/free-solid-svg-icons";

import { MetaculusWordmark } from "@/components/logos";
import { PostWithForecasts } from "@/types/post";
import { abbreviatedNumber } from "@/utils/formatters/number";
import { interText } from "@/utils/og/fonts.server";

import { OgContext } from "./context";
import { FaIcon } from "./icons";

const LOGO_HEIGHT = 15;
const LOGO_WIDTH = (834 / 152) * LOGO_HEIGHT;

export function OgFooter({
  post,
  ctx,
}: {
  post: PostWithForecasts;
  ctx: OgContext;
}) {
  const { t, color } = ctx;
  const forecasters = post.nr_forecasters;
  const comments = post.comment_count ?? 0;
  const iconColor = color("gray", 400);
  const textStyle = interText(14, 400, 16, { tabularNums: true });

  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        rowGap: 12,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {!!forecasters && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "4px 6px 4px 0",
              color: color("gray", 700),
              ...textStyle,
            }}
          >
            <FaIcon icon={faUsers} size={14} color={iconColor} />
            <div>
              {t.markup("forecastersWithCount", {
                count: forecasters,
                count_formatted: abbreviatedNumber(
                  forecasters,
                  2,
                  false,
                  undefined,
                  3
                ),
                strong: (chunks) => chunks,
              })}
            </div>
          </div>
        )}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            height: 24,
            padding: "0 6px",
            color: comments ? color("gray", 700) : color("gray", 500),
            ...textStyle,
          }}
        >
          <FaIcon
            icon={comments > 0 ? faComment : faRegularComment}
            size={14}
            color={iconColor}
          />
          <div>
            {t.markup("totalCommentsCount", {
              total_count: comments,
              total_count_formatted: abbreviatedNumber(
                comments,
                2,
                false,
                undefined,
                3
              ),
              strong: (chunks) => chunks,
            })}
          </div>
        </div>
      </div>
      <div style={{ display: "flex", color: color("blue", 800) }}>
        <MetaculusWordmark width={LOGO_WIDTH} height={LOGO_HEIGHT} />
      </div>
    </div>
  );
}
