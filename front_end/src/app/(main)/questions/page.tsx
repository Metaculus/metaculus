import { isNil } from "lodash";
import { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import FeedSidebar from "@/app/(main)/questions/components/sidebar";
import CommentFeedContent from "@/components/comment_feed/comment_feed_content";
import AwaitedCommunitiesFeed from "@/components/communities_feed";
import OnboardingCheck from "@/components/onboarding/onboarding_check";
import AwaitedPostsFeed from "@/components/posts_feed";
import LoadingSpinner from "@/components/ui/loading_spiner";
import AwaitedWeeklyTopCommentsFeed from "@/components/weekly_top_comments_feed";
import {
  POST_COMMENTS_FEED_FILTER,
  POST_COMMUNITIES_FILTER,
  POST_FORECASTER_ID_FILTER,
  POST_PAGE_FILTER,
  POST_WEEKLY_TOP_COMMENTS_FILTER,
} from "@/constants/posts_feed";
import serverMiscApi from "@/services/api/misc/misc.server";
import ServerProfileApi from "@/services/api/profile/profile.server";
import ServerProjectsApi from "@/services/api/projects/projects.server";
import { getConsumerSidebarVariantForRequest } from "@/services/consumer_sidebar_variant.server";
import { SearchParams } from "@/types/navigation";
import { TilePlacement } from "@/types/projects";
import { QuestionOrder } from "@/types/question";
import { InterfaceType } from "@/types/users";
import cn from "@/utils/core/cn";

import FeedFilters from "./components/feed_filters";
import StickyFilterBar from "./components/sticky_filter_bar";
import { generateFiltersFromSearchParams } from "./helpers/filters";
import { FeedQueryProvider } from "./hooks/use_feed_query";

export async function generateMetadata(props: {
  searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  const searchParams = await props.searchParams;
  const t = await getTranslations();

  return {
    title: searchParams[POST_COMMENTS_FEED_FILTER]
      ? `${t("commentsFeedTitle")} | Metaculus`
      : "Question Feed | Metaculus",
    description:
      "Explore a diverse range of forecasting questions on Metaculus, covering global issues, scientific breakthroughs, and future events.",
  };
}

export default async function Questions(props: {
  searchParams: Promise<SearchParams>;
}) {
  const user = await ServerProfileApi.getMyProfile();

  const searchParams = await props.searchParams;
  const isMyPredictionsFeed =
    typeof searchParams[POST_FORECASTER_ID_FILTER] === "string" &&
    searchParams[POST_FORECASTER_ID_FILTER] === user?.id.toString();
  const isCommunityFeed = searchParams[POST_COMMUNITIES_FILTER];
  const isWeeklyTopCommentsFeed = searchParams[POST_WEEKLY_TOP_COMMENTS_FILTER];
  const isCommentsFeed = searchParams[POST_COMMENTS_FEED_FILTER];
  const isPostsFeed =
    !isCommentsFeed && !isCommunityFeed && !isWeeklyTopCommentsFeed;
  const feedFilterOptions = {
    // Default Feed ordering should be hotness
    defaultOrderBy: isMyPredictionsFeed
      ? QuestionOrder.WeeklyMovementDesc
      : QuestionOrder.HotDesc,
    defaultForMainFeed: true,
    filterForConsumerView:
      isNil(user) || user.interface_type === InterfaceType.ConsumerView,
  };
  const filters = generateFiltersFromSearchParams(
    searchParams,
    feedFilterOptions
  );
  const [sidebarItems, categories, sidebarVariant] = await Promise.all([
    serverMiscApi.getSidebarItems(),
    ServerProjectsApi.getCategories(),
    getConsumerSidebarVariantForRequest(user),
  ]);
  // The rail arm's narrow sidebar leaves room for a wider feed
  const isWideFeed = sidebarVariant === "rail";

  return (
    <>
      <main className="min-h-[calc(100vh-var(--top-chrome-height,3rem))] w-full flex-auto">
        <OnboardingCheck />
        <FeedQueryProvider filterOptions={feedFilterOptions}>
          <div className="flex flex-col sm:flex-row">
            <FeedSidebar
              items={sidebarItems}
              categories={categories}
              variant={sidebarVariant}
              mobileActions={
                isPostsFeed ? (
                  <FeedFilters withProjectFilters variant="mobileActions" />
                ) : undefined
              }
              mobileFilterBar={
                isPostsFeed ? (
                  <FeedFilters withProjectFilters hideMobileActions />
                ) : undefined
              }
            />
            {isCommentsFeed ? (
              <div className="mx-auto min-h-[calc(100vh-300px)] w-full max-w-5xl grow overflow-x-hidden p-2 pt-2.5 no-scrollbar sm:p-4 sm:pt-5">
                <CommentFeedContent />
              </div>
            ) : isCommunityFeed ? (
              <div className="mx-auto min-h-[calc(100vh-300px)] w-full max-w-5xl grow overflow-x-hidden p-2 pt-2.5 no-scrollbar sm:p-4 sm:pt-5">
                <Suspense
                  key={JSON.stringify(searchParams)}
                  fallback={
                    <LoadingSpinner className="mx-auto h-8 w-8 text-gray-600 dark:text-gray-600-dark" />
                  }
                >
                  <AwaitedCommunitiesFeed />
                </Suspense>
              </div>
            ) : isWeeklyTopCommentsFeed ? (
              <div className="mx-auto min-h-[calc(100vh-300px)] w-full max-w-5xl grow overflow-x-hidden p-2 pt-2.5 no-scrollbar sm:p-4 sm:pt-5">
                <Suspense
                  key={JSON.stringify(searchParams)}
                  fallback={
                    <LoadingSpinner className="mx-auto h-8 w-8 text-gray-600 dark:text-gray-600-dark" />
                  }
                >
                  <AwaitedWeeklyTopCommentsFeed searchParams={searchParams} />
                </Suspense>
              </div>
            ) : (
              <div className="min-w-0 grow">
                <StickyFilterBar desktopOnly wide={isWideFeed}>
                  <FeedFilters withProjectFilters />
                </StickyFilterBar>
                <div
                  className={cn(
                    "isolate mx-auto min-h-[calc(100vh-300px)] w-full overflow-x-hidden px-2 pb-2 pt-0 no-scrollbar sm:px-4 sm:pb-4 sm:pt-0",
                    isWideFeed ? "max-w-[85rem]" : "max-w-5xl"
                  )}
                >
                  <Suspense
                    key={JSON.stringify(searchParams)}
                    fallback={
                      <LoadingSpinner className="mx-auto h-8 w-8 text-gray-600 dark:text-gray-600-dark" />
                    }
                  >
                    <AwaitedPostsFeed
                      filters={filters}
                      isCommunity={false}
                      clientFilterOptions={feedFilterOptions}
                      isFeedQueryProvided
                      tilePlacement={TilePlacement.QUESTIONS_FEED}
                      wideGrid={isWideFeed}
                      prefetchTiles={Object.keys(searchParams).every(
                        (key) => key === POST_PAGE_FILTER
                      )}
                    />
                  </Suspense>
                </div>
              </div>
            )}
          </div>
        </FeedQueryProvider>
      </main>
    </>
  );
}
