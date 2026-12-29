import { faXTwitter } from "@fortawesome/free-brands-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLocale, useTranslations } from "next-intl";
import { FC } from "react";

import { TweetPreview } from "@/types/tweet";
import { formatDate } from "@/utils/formatters/date";

type Props = {
  id: string;
  preview?: TweetPreview;
};

const LINK_PROPS = { target: "_blank", rel: "noopener noreferrer" };

const TweetPreviewCard: FC<Props> = ({ id, preview }) => {
  const t = useTranslations();
  const locale = useLocale();

  return (
    <article className="my-6 flex w-full min-w-[250px] max-w-[550px] flex-col gap-3 rounded-xl border border-gray-300 bg-gray-0 px-4 py-3 text-base text-gray-900 dark:border-gray-300-dark dark:bg-gray-0-dark dark:text-gray-900-dark">
      {preview && (
        <>
          <div className="flex items-start justify-between gap-3">
            <a
              href={`https://x.com/${preview.authorHandle}`}
              className="min-w-0 no-underline"
              {...LINK_PROPS}
            >
              <span className="block truncate font-bold text-gray-900 dark:text-gray-900-dark">
                {preview.authorName}
              </span>
              <span className="block truncate text-sm text-gray-600 dark:text-gray-600-dark">
                @{preview.authorHandle}
              </span>
            </a>
            <FontAwesomeIcon icon={faXTwitter} className="mt-1 size-5" />
          </div>
          {preview.segments.length > 0 && (
            <div dir="auto" className="whitespace-pre-wrap break-words">
              {preview.segments.map(({ text, href }, index) =>
                href ? (
                  <a key={index} href={href} {...LINK_PROPS}>
                    {text}
                  </a>
                ) : (
                  text
                )
              )}
            </div>
          )}
        </>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm">
        {preview?.createdAt && (
          <time
            dateTime={preview.createdAt}
            className="text-gray-600 dark:text-gray-600-dark"
          >
            {formatDate(locale, new Date(preview.createdAt))}
          </time>
        )}
        <a href={`https://x.com/i/status/${id}`} {...LINK_PROPS}>
          {t("viewPostOnX")}
        </a>
      </div>
    </article>
  );
};

export default TweetPreviewCard;
