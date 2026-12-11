import { FC } from "react";

import { FiltersFromSearchParamsOptions } from "@/app/(main)/questions/helpers/filters";
import { FeedQueryProvider } from "@/app/(main)/questions/hooks/use_feed_query";
import PaginatedPostsFeed, {
  PostsFeedType,
} from "@/components/posts_feed/paginated_feed";
import WithServerComponentErrorBoundary from "@/components/server_component_error_boundary";
import { FeedLayout } from "@/components/ui/layout_switcher";
import { POSTS_PER_PAGE } from "@/constants/posts_feed";
import serverMiscApi from "@/services/api/misc/misc.server";
import ServerPostsApi from "@/services/api/posts/posts.server";
import { PostsParams } from "@/services/api/posts/posts.shared";
import { TilePlacement } from "@/types/projects";
import { logError } from "@/utils/core/errors";
import { getPublicSettings } from "@/utils/public_settings.server";

type Props = {
  filters: PostsParams;
  type?: PostsFeedType;
  isCommunity?: boolean;
  tilePlacement?: TilePlacement;
  // SSR-only: whether to prefetch tiles server-side for this render. Unlike
  // `tilePlacement`, this must NOT be forwarded to the client component — the
  // client re-derives "should tiles show right now" live from feedQueryParams.
  prefetchTiles?: boolean;
  forceLayout?: FeedLayout;
  wideGrid?: boolean;
  clientFilterOptions?: FiltersFromSearchParamsOptions;
  isFeedQueryProvided?: boolean;
};

function getHydrationPageNumber(page: PostsParams["page"]) {
  const pageNumber = Number(page);

  return Number.isFinite(pageNumber) && pageNumber > 0 ? pageNumber : 1;
}

const AwaitedPostsFeed: FC<Props> = async ({
  filters,
  type,
  isCommunity,
  tilePlacement,
  prefetchTiles = true,
  forceLayout,
  wideGrid,
  clientFilterOptions,
  isFeedQueryProvided,
}) => {
  const { PUBLIC_MINIMAL_UI } = getPublicSettings();
  const skipTiles =
    !tilePlacement || !prefetchTiles || isCommunity || PUBLIC_MINIMAL_UI;
  const hydrationPageNumber = getHydrationPageNumber(filters.page);

  const [{ count, results: questions }, projectTiles] = await Promise.all([
    ServerPostsApi.getPostsWithCP({
      ...filters,
      limit: hydrationPageNumber * POSTS_PER_PAGE,
    }),
    skipTiles
      ? Promise.resolve([])
      : serverMiscApi.getCombinedFeedTiles().catch((err) => {
          logError(err);
          return [];
        }),
  ]);

  const feed = (
    <PaginatedPostsFeed
      filters={filters}
      initialQuestions={questions}
      initialCount={count}
      initialProjectTiles={projectTiles}
      type={type}
      tilePlacement={tilePlacement}
      isCommunity={isCommunity}
      forceLayout={forceLayout}
      wideGrid={wideGrid}
      clientFilterOptions={clientFilterOptions}
    />
  );

  return isFeedQueryProvided ? (
    feed
  ) : (
    <FeedQueryProvider filterOptions={clientFilterOptions}>
      {feed}
    </FeedQueryProvider>
  );
};

export default WithServerComponentErrorBoundary(AwaitedPostsFeed);
