import Link from "next/link";
import { useTranslations } from "next-intl";
import { FC } from "react";

import Tooltip from "@/components/ui/tooltip";

const COMMERCIAL_BOT_POLICY_URL =
  "/notebooks/38928/bot-tournament-resources-page/#what-if-im-running-my-bot-commercially";

const CommercialBotTooltip: FC = () => {
  const t = useTranslations();
  return (
    <Tooltip
      showDelayMs={200}
      placement="left"
      tooltipContent={t.rich("commercialBotNotPrizeEligible", {
        link: (chunks) => (
          <Link
            href={COMMERCIAL_BOT_POLICY_URL}
            className="text-blue-700 underline dark:text-blue-700-dark"
          >
            {chunks}
          </Link>
        ),
      })}
      className="font-sans leading-none text-blue-700 dark:text-blue-700-dark"
      variant="light"
      tooltipClassName="font-sans text-left text-sm"
    >
      <Link
        href={COMMERCIAL_BOT_POLICY_URL}
        aria-label={t("commercialBotLabel")}
        className="no-underline"
      >
        ⓘ
      </Link>
    </Tooltip>
  );
};

export default CommercialBotTooltip;
