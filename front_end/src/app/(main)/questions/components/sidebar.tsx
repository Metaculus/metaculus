"use client";
import { Drawer } from "@base-ui/react/drawer";
import { ScrollArea } from "@base-ui/react/scroll-area";
import {
  faBars,
  faChevronUp,
  faHome,
  faMagnifyingGlass,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  FC,
  Fragment,
  ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  ConsumerGridMenu,
  ConsumerRailMenu,
  ConsumerSidebarContent,
} from "@/app/(main)/questions/components/consumer_sidebar_menu";
import TopicItem from "@/app/(main)/questions/components/topic_item";
import { useConsumerSidebarExposure } from "@/app/(main)/questions/hooks/use_consumer_sidebar_exposure";
import { useFeedQuery } from "@/app/(main)/questions/hooks/use_feed_query";
import { ConsumerSidebarVariant } from "@/constants/experiments";
import {
  FeedType,
  POST_CATEGORIES_FILTER,
  POST_COMMUNITIES_FILTER,
  POST_COMMENTS_FEED_FILTER,
  POST_FOLLOWING_FILTER,
  POST_FORECASTER_ID_FILTER,
  POST_ORDER_BY_FILTER,
  POST_TEXT_SEARCH_FILTER,
  POST_TOPIC_FILTER,
  POST_USERNAMES_FILTER,
  POST_WEEKLY_TOP_COMMENTS_FILTER,
} from "@/constants/posts_feed";
import { useAuth } from "@/contexts/auth_context";
import { usePublicSettings } from "@/contexts/public_settings_context";
import { Category } from "@/types/projects";
import { QuestionOrder } from "@/types/question";
import {
  SidebarAnalyticsSection,
  SidebarItem,
  SidebarMenuItem,
  SidebarSectionType,
} from "@/types/sidebar";
import { InterfaceType } from "@/types/users";
import { sendAnalyticsEvent } from "@/utils/analytics";
import cn from "@/utils/core/cn";
import { encodeQueryParams } from "@/utils/navigation";
import {
  convertSidebarItem,
  isSidebarItemOnPathname,
  sendSidebarClickEvent,
} from "@/utils/sidebar";

type Props = {
  items: SidebarItem[];
  categories: Category[];
  // Consumer sidebar experiment arm resolved on the server; null when the
  // viewer is not enrolled
  variant?: ConsumerSidebarVariant | null;
  mobileActions?: ReactNode;
  mobileFilterBar?: ReactNode;
};

const PERSONAL_ITEM_KEYS = [
  FeedType.MY_PREDICTIONS,
  FeedType.MY_QUESTIONS_AND_POSTS,
  FeedType.FOLLOWING,
] as string[];

type SidebarSection = {
  type: SidebarSectionType;
  title?: string;
  items: SidebarMenuItem[];
};

type ItemClickHandler = (
  item: SidebarMenuItem,
  section: SidebarAnalyticsSection,
  placement?: "grid" | "list"
) => void;

type SidebarMenuProps = {
  sections: SidebarSection[];
  seeAllCategoriesLabel: string;
  onItemClick: ItemClickHandler;
  onItemSelect?: () => void;
  className?: string;
};

const FeedSidebar: FC<Props> = ({
  items,
  categories,
  variant,
  mobileActions,
  mobileFilterBar,
}) => {
  const t = useTranslations();
  const router = useRouter();
  const { user } = useAuth();
  const sidebarVariant =
    !user || user.interface_type === InterfaceType.ConsumerView
      ? variant ?? null
      : null;
  useConsumerSidebarExposure(sidebarVariant);
  const { PUBLIC_MINIMAL_UI } = usePublicSettings();
  const { getFeedUrl } = useFeedQuery();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const fullPathname = `${pathname}${searchParams.toString() ? `?${searchParams.toString()}` : ""}`;
  const searchQuery = searchParams.get(POST_TEXT_SEARCH_FILTER)?.trim() ?? "";
  const hasActiveSearch = !!searchQuery;
  const currentFeed = useMemo(() => {
    if (
      searchParams.get(POST_TOPIC_FILTER) ||
      searchParams.get(POST_CATEGORIES_FILTER)
    ) {
      return null;
    }
    if (searchParams.get(POST_FORECASTER_ID_FILTER)) {
      return FeedType.MY_PREDICTIONS;
    }
    if (searchParams.get(POST_FOLLOWING_FILTER)) {
      return FeedType.FOLLOWING;
    }

    const authorUsernames = searchParams.getAll(POST_USERNAMES_FILTER);
    if (
      user &&
      authorUsernames.length &&
      authorUsernames[0] === user.username
    ) {
      return FeedType.MY_QUESTIONS_AND_POSTS;
    }
    if (searchParams.get(POST_COMMUNITIES_FILTER)) {
      return FeedType.COMMUNITIES;
    }
    if (searchParams.get(POST_WEEKLY_TOP_COMMENTS_FILTER)) {
      return FeedType.WEEKLY_TOP_COMMENTS;
    }
    if (searchParams.get(POST_COMMENTS_FEED_FILTER)) {
      return FeedType.COMMENTS_FEED;
    }

    return FeedType.HOME;
  }, [searchParams, user]);

  const convertFeedSidebarItem = useCallback(
    (item: SidebarItem) => convertSidebarItem(item, fullPathname),
    [fullPathname]
  );

  const { sidebarSections, consumerContent } = useMemo(() => {
    const home: SidebarMenuItem = {
      key: FeedType.HOME,
      name: t("feedHome"),
      emoji: <FontAwesomeIcon icon={faHome} />,
      url: getFeedUrl(FeedType.HOME),
      isActive: currentFeed == FeedType.HOME,
    };
    const myPredictions: SidebarMenuItem = {
      key: FeedType.MY_PREDICTIONS,
      name: t("myPredictions"),
      emoji: "👤",
      url: getFeedUrl(FeedType.MY_PREDICTIONS),
      isActive: currentFeed == FeedType.MY_PREDICTIONS,
    };
    const following: SidebarMenuItem = {
      key: FeedType.FOLLOWING,
      name: t("followingButton"),
      emoji: "🔎 ",
      url: getFeedUrl(FeedType.FOLLOWING),
      isActive: currentFeed == FeedType.FOLLOWING,
    };
    // Category SidebarItems are legacy; feed categories now come from /projects/categories/.
    const adminItems = items
      .filter((obj) => obj.section !== "hot_categories")
      .map(convertFeedSidebarItem);
    const adminMainItems = adminItems.filter(({ section }) => !section);
    const topicItems = adminItems.filter(
      ({ section }) => section == "hot_topics"
    );
    const categoryItems = categories
      .filter((category) => category.posts_count > 0)
      .map((category) =>
        convertFeedSidebarItem({
          id: String(category.id),
          name: category.name,
          emoji: category.emoji ?? "",
          section: "hot_categories",
          project: category,
        })
      );

    const sidebarSections: SidebarSection[] = [
      {
        type: null,
        items: [
          home,
          ...(user
            ? [
                myPredictions,
                {
                  key: FeedType.MY_QUESTIONS_AND_POSTS,
                  name: t("myQuestionsAndPosts"),
                  emoji: "✍️",
                  url: getFeedUrl(FeedType.MY_QUESTIONS_AND_POSTS),
                  isActive: currentFeed == FeedType.MY_QUESTIONS_AND_POSTS,
                },
                following,
              ]
            : []),
          ...(!PUBLIC_MINIMAL_UI
            ? [
                {
                  key: FeedType.WEEKLY_TOP_COMMENTS,
                  name: t("weeklyTopCommentsShort"),
                  analyticsLabel: t("weeklyTopComments"),
                  emoji: "💬",
                  url: getFeedUrl(FeedType.WEEKLY_TOP_COMMENTS),
                  isActive: currentFeed == FeedType.WEEKLY_TOP_COMMENTS,
                },
              ]
            : []),
          ...adminMainItems,
        ],
      },
      {
        type: "hot_topics",
        title: t("topics"),
        items: topicItems,
      },
      {
        type: "hot_categories",
        title: t("categories"),
        items: categoryItems,
      },
    ];

    const consumerContent: ConsumerSidebarContent = {
      home,
      // Only topics that filter the feed. Highlighted projects with a page of
      // their own (hubs, tournaments) stay a Forecaster View concern
      topics: topicItems.filter(({ url }) =>
        isSidebarItemOnPathname(url, pathname)
      ),
      categories: categoryItems,
      personal: user ? [myPredictions, following] : [],
      // Links that leave the feed; other feeds (comments) stay a
      // Forecaster View concern
      projects: adminMainItems.filter(
        ({ url }) => !isSidebarItemOnPathname(url, pathname)
      ),
    };

    return { sidebarSections, consumerContent };
  }, [
    PUBLIC_MINIMAL_UI,
    currentFeed,
    categories,
    items,
    pathname,
    t,
    user,
    getFeedUrl,
    convertFeedSidebarItem,
  ]);

  const handleItemClick: ItemClickHandler = useCallback(
    (item, section, placement) =>
      sendSidebarClickEvent({
        label: item.analyticsLabel ?? item.name,
        itemKey: item.key,
        section,
        variant: sidebarVariant,
        placement,
      }),
    [sidebarVariant]
  );

  const outerRef = useRef<HTMLDivElement | null>(null);
  const mobileTopBarSentinelRef = useRef<HTMLDivElement | null>(null);
  const mobileTopBarObserverRef = useRef<IntersectionObserver | null>(null);
  const mobileMenuChipRef = useRef<HTMLDivElement | null>(null);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const closeMobileDrawer = useCallback(() => setIsMobileDrawerOpen(false), []);
  const handleSidebarSearch = useCallback(
    (query: string) => {
      sendSidebarClickEvent({
        label: "Search",
        itemKey: "search",
        section: "search",
        variant: sidebarVariant,
      });
      if (query) {
        sendAnalyticsEvent("feedSearch", { event_category: "fromSidebar" });
      }
      router.push(
        query
          ? `${pathname}${encodeQueryParams({
              [POST_TEXT_SEARCH_FILTER]: query,
              [POST_ORDER_BY_FILTER]: QuestionOrder.RankDesc,
            })}`
          : pathname
      );
      setIsMobileDrawerOpen(false);
    },
    [pathname, router, sidebarVariant]
  );
  const [isMobileTopBarStuck, setIsMobileTopBarStuck] = useState(false);
  const mobileMainItems =
    sidebarSections.find(({ type }) => type === null)?.items ?? [];
  const mobileSearchItem: SidebarMenuItem | null = hasActiveSearch
    ? {
        key: "search",
        name: searchQuery,
        emoji: <FontAwesomeIcon icon={faMagnifyingGlass} />,
        url: fullPathname,
        isActive: true,
      }
    : null;
  const selectedMobileItem =
    mobileSearchItem ??
    sidebarSections
      .flatMap(({ items }) => items)
      .find(({ isActive }) => isActive) ??
    mobileMainItems[0];
  const hasMobileFilterBar = !!mobileFilterBar;
  const showMobileTopBarSurface = isMobileTopBarStuck;

  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;

    const obs = new ResizeObserver(([entry]) => {
      const h = entry?.borderBoxSize?.[0]?.blockSize ?? el.offsetHeight;
      document.documentElement.style.setProperty(
        "--feed-sidebar-mobile-height",
        `${h}px`
      );
    });

    obs.observe(el);
    return () => {
      obs.disconnect();
      document.documentElement.style.removeProperty(
        "--feed-sidebar-mobile-height"
      );
    };
  }, []);

  const setupMobileTopBarObserver = useCallback(() => {
    const sentinel = mobileTopBarSentinelRef.current;
    const topBar = outerRef.current;

    if (!sentinel || !topBar) {
      setIsMobileTopBarStuck(false);
      return;
    }

    mobileTopBarObserverRef.current?.disconnect();

    const rawTop = parseFloat(getComputedStyle(topBar).top);
    const stickyTop =
      Number.isFinite(rawTop) && rawTop >= 0 ? Math.round(rawTop) : 0;
    const observer = new IntersectionObserver(
      ([entry]) => setIsMobileTopBarStuck(!entry?.isIntersecting),
      {
        root: null,
        threshold: 0,
        rootMargin: `-${stickyTop}px 0px 0px 0px`,
      }
    );

    observer.observe(sentinel);
    mobileTopBarObserverRef.current = observer;
  }, []);

  useEffect(() => {
    const rafId = requestAnimationFrame(setupMobileTopBarObserver);

    const resizeObserver = new ResizeObserver(setupMobileTopBarObserver);
    if (outerRef.current) {
      resizeObserver.observe(outerRef.current);
    }

    return () => {
      cancelAnimationFrame(rafId);
      mobileTopBarObserverRef.current?.disconnect();
      resizeObserver.disconnect();
    };
  }, [setupMobileTopBarObserver]);

  useEffect(() => {
    const chip = mobileMenuChipRef.current;
    const outer = outerRef.current;
    if (!chip || !outer) return;

    const obs = new ResizeObserver(([entry]) => {
      const width = entry?.borderBoxSize?.[0]?.inlineSize ?? chip.offsetWidth;
      outer.style.setProperty("--mobile-menu-chip-width", `${width}px`);
    });

    obs.observe(chip);
    return () => {
      obs.disconnect();
      outer.style.removeProperty("--mobile-menu-chip-width");
    };
  }, [selectedMobileItem?.name]);

  return (
    <>
      <div
        ref={mobileTopBarSentinelRef}
        className="h-px w-full sm:hidden"
        aria-hidden
      />
      <Drawer.Root
        open={isMobileDrawerOpen}
        onOpenChange={setIsMobileDrawerOpen}
        swipeDirection="left"
      >
        <div
          ref={outerRef}
          className={cn(
            "sticky top-header z-100 sm:hidden",
            hasMobileFilterBar &&
              "flex flex-col gap-3 border-b p-3 transition-[background-color,backdrop-filter,border-color] duration-200",
            !hasMobileFilterBar &&
              "border-y transition-[background-color,backdrop-filter,border-color] duration-200",
            !showMobileTopBarSurface &&
              "border-transparent bg-transparent backdrop-blur-none",
            showMobileTopBarSurface &&
              hasMobileFilterBar &&
              "border-[#a9c0d666] bg-white/80 backdrop-blur-[7.7px] dark:border-blue-500-dark/40 dark:bg-gray-0-dark/80",
            showMobileTopBarSurface &&
              !hasMobileFilterBar &&
              "border-blue-400 bg-gray-0/70 backdrop-blur-md dark:border-blue-700 dark:bg-gray-0-dark/70"
          )}
        >
          <div
            className={cn(
              "relative w-full no-scrollbar",
              hasMobileFilterBar ? "min-h-7 p-0" : "min-h-11 p-2"
            )}
          >
            <div
              className={cn(
                "relative z-10 flex snap-x gap-1.5 gap-y-2 pl-[calc(var(--mobile-menu-chip-width,8rem)+0.375rem)] pr-0 no-scrollbar",
                hasMobileFilterBar ? "mr-0" : "-mr-2",
                hasMobileFilterBar &&
                  mobileActions &&
                  "pointer-events-none z-40 pl-0",
                mobileActions
                  ? "justify-end overflow-visible"
                  : "overflow-x-auto [mask-image:linear-gradient(to_right,transparent_0,transparent_calc(var(--mobile-menu-chip-width,8rem)-0.25rem),black_calc(var(--mobile-menu-chip-width,8rem)+0.875rem),black_100%)]"
              )}
            >
              {mobileActions ? (
                <div
                  className={cn(
                    "pointer-events-auto flex shrink-0 items-center justify-end",
                    hasMobileFilterBar
                      ? cn(
                          "relative isolate gap-1 pr-0 before:pointer-events-none before:absolute before:inset-y-0 before:-left-3.5 before:-z-10 before:w-7 before:bg-gradient-to-r before:content-['']",
                          showMobileTopBarSurface
                            ? "before:from-white/0 before:to-white before:dark:from-gray-0-dark/0 before:dark:to-gray-0-dark"
                            : "before:from-transparent before:to-transparent"
                        )
                      : "gap-1.5 pr-2"
                  )}
                >
                  {mobileActions}
                </div>
              ) : null}
            </div>

            {!mobileActions && (
              <div className="pointer-events-none absolute inset-y-0 left-0 z-20 w-[calc(var(--mobile-menu-chip-width,8rem)+1.25rem)] bg-gradient-to-r from-gray-0 via-gray-0/95 to-gray-0/0 dark:from-gray-0-dark dark:via-gray-0-dark/95 dark:to-gray-0-dark/0" />
            )}
            <div
              ref={mobileMenuChipRef}
              className={cn(
                "absolute z-30",
                hasMobileFilterBar ? "left-0 top-0" : "left-2 top-2"
              )}
            >
              <Drawer.Trigger
                aria-label={`${t("menu")}: ${selectedMobileItem?.name ?? t("menu")}`}
                className="inline-flex h-7 max-w-[min(16rem,70vw)] cursor-pointer items-center justify-center gap-1.5 rounded-full border border-blue-800 bg-blue-800 px-3 py-0 text-sm font-medium leading-5 text-gray-0 no-underline shadow-sm hover:bg-blue-800 dark:border-blue-800-dark dark:bg-blue-800-dark dark:text-gray-200-dark dark:hover:bg-blue-800-dark"
              >
                <FontAwesomeIcon icon={faBars} className="text-sm" />
                {selectedMobileItem?.emoji && (
                  <span className="inline-flex flex-row items-center justify-center text-sm leading-4 tracking-widest">
                    {selectedMobileItem.emoji}
                  </span>
                )}
                <span className="min-w-0 truncate font-sans font-normal">
                  {selectedMobileItem?.name ?? t("menu")}
                </span>
              </Drawer.Trigger>
            </div>
          </div>
          {hasMobileFilterBar && (
            <div className="[--posts-filter-rail-bleed-left:12px] [--posts-filter-rail-bleed-right:12px]">
              {mobileFilterBar}
            </div>
          )}
        </div>

        <Drawer.Portal>
          <Drawer.Backdrop
            className={cn(
              "fixed inset-x-0 bottom-0 top-header z-[200] bg-blue-900/50 dark:bg-gray-1000/50 sm:hidden"
            )}
          />
          <Drawer.Viewport
            className={cn(
              "fixed inset-x-0 bottom-0 top-header z-[201] overflow-hidden [--feed-drawer-width:min(18rem,calc(100vw-3.75rem))] sm:hidden"
            )}
          >
            <Drawer.Close
              className="absolute left-[calc(var(--feed-drawer-width)+0.5rem)] top-2 inline-flex size-11 items-center justify-center rounded-full border border-blue-400 bg-gray-0 text-lg text-blue-600 hover:bg-blue-400 dark:border-blue-400-dark dark:bg-gray-0-dark dark:text-blue-600-dark dark:hover:bg-blue-600"
              aria-label={t("close")}
            >
              <FontAwesomeIcon icon={faXmark} />
            </Drawer.Close>
            <Drawer.Popup className="absolute inset-y-0 left-0 flex w-[var(--feed-drawer-width)] max-w-full flex-col bg-gray-0 text-blue-900 shadow-xl transition-transform duration-200 data-[ending-style]:-translate-x-full data-[starting-style]:-translate-x-full dark:bg-gray-0-dark dark:text-blue-900-dark">
              <Drawer.Content className="flex h-full min-h-0 flex-col">
                <Drawer.Title className="sr-only">{t("menu")}</Drawer.Title>
                <ScrollArea.Root className="min-h-0 flex-1 overflow-hidden">
                  <ScrollArea.Viewport
                    data-base-ui-swipe-ignore
                    className="h-full overscroll-contain [-webkit-overflow-scrolling:touch] [touch-action:pan-y]"
                  >
                    <ScrollArea.Content className="p-2">
                      {sidebarVariant === "grid" ? (
                        <ConsumerGridMenu
                          content={consumerContent}
                          searchQuery={searchQuery}
                          onSearch={handleSidebarSearch}
                          onItemClick={(...args) => {
                            handleItemClick(...args);
                            closeMobileDrawer();
                          }}
                          className="w-full p-1"
                          dividerClassName="-mx-3"
                        />
                      ) : sidebarVariant === "rail" ? (
                        <ConsumerRailMenu
                          content={consumerContent}
                          onItemClick={(...args) => {
                            handleItemClick(...args);
                            closeMobileDrawer();
                          }}
                          className="w-full grid-cols-3 gap-x-2 gap-y-1 p-1"
                        />
                      ) : (
                        <SidebarMenu
                          sections={sidebarSections}
                          seeAllCategoriesLabel={t("seeAllCategories")}
                          onItemClick={handleItemClick}
                          onItemSelect={closeMobileDrawer}
                          className="flex w-full flex-col gap-y-1.5 p-1"
                        />
                      )}
                    </ScrollArea.Content>
                  </ScrollArea.Viewport>
                  <ScrollArea.Scrollbar className="flex w-2 justify-center bg-transparent p-px opacity-0 transition-opacity data-[hovering]:opacity-100 data-[scrolling]:opacity-100">
                    <ScrollArea.Thumb className="w-1 rounded-full bg-blue-500/70 dark:bg-blue-500-dark/70" />
                  </ScrollArea.Scrollbar>
                </ScrollArea.Root>
              </Drawer.Content>
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.Root>

      <DesktopSidebar
        contentClassName={sidebarVariant === "rail" ? "px-1.5 py-2" : "p-3"}
      >
        {sidebarVariant === "grid" ? (
          <ConsumerGridMenu
            content={consumerContent}
            searchQuery={searchQuery}
            onSearch={handleSidebarSearch}
            onItemClick={handleItemClick}
            className="w-56 p-1 lg:w-64"
            dividerClassName="-mx-4"
          />
        ) : sidebarVariant === "rail" ? (
          <ConsumerRailMenu
            content={consumerContent}
            onItemClick={handleItemClick}
            className="w-[76px] grid-cols-1 gap-0.5"
          />
        ) : (
          <SidebarMenu
            sections={sidebarSections}
            seeAllCategoriesLabel={t("seeAllCategories")}
            onItemClick={handleItemClick}
            className="w-56 p-1 lg:w-64"
          />
        )}
      </DesktopSidebar>
    </>
  );
};

const DesktopSidebar: FC<{
  contentClassName: string;
  children: ReactNode;
}> = ({ contentClassName, children }) => {
  return (
    <div className="hidden border-r border-blue-400 bg-gray-0/70 backdrop-blur-md dark:border-blue-700 dark:bg-gray-0-dark/70 sm:static sm:block sm:min-h-[calc(100vh-3rem)]">
      <div className={cn("sticky top-header")}>
        <ScrollArea.Root className={cn("overflow-hidden")}>
          <ScrollArea.Viewport
            className={cn(
              "max-h-[calc(100dvh-var(--top-chrome-height,3rem))] overscroll-contain [-webkit-overflow-scrolling:touch] [touch-action:pan-y] "
            )}
          >
            <ScrollArea.Content className={contentClassName}>
              {children}
            </ScrollArea.Content>
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar className="flex w-2 justify-center bg-transparent p-px opacity-0 transition-opacity data-[hovering]:opacity-100 data-[scrolling]:opacity-100">
            <ScrollArea.Thumb className="w-1 rounded-full bg-blue-500/70 dark:bg-blue-500-dark/70" />
          </ScrollArea.Scrollbar>
        </ScrollArea.Root>
      </div>
    </div>
  );
};

const SidebarMenu: FC<SidebarMenuProps> = ({
  sections,
  onItemClick,
  onItemSelect,
  className,
}) => {
  const [collapsedSections, setCollapsedSections] = useState<
    Set<SidebarSectionType>
  >(new Set());

  const toggleSection = (sectionType: SidebarSectionType) => {
    setCollapsedSections((prev) => {
      const next = new Set(prev);
      if (next.has(sectionType)) {
        next.delete(sectionType);
      } else {
        next.add(sectionType);
      }
      return next;
    });
  };

  return (
    <div
      className={cn(
        "relative z-10 flex flex-col gap-y-1.5 overflow-hidden",
        className
      )}
    >
      {sections
        .filter(({ items }) => items.length > 0)
        .map(({ type: sectionType, title, items }) => {
          const isCollapsed =
            sectionType !== null && collapsedSections.has(sectionType);
          const getAnalyticsSection = ({
            key,
          }: SidebarMenuItem): SidebarAnalyticsSection =>
            sectionType === "hot_topics"
              ? "topics"
              : sectionType === "hot_categories"
                ? "categories"
                : PERSONAL_ITEM_KEYS.includes(key)
                  ? "personal"
                  : "main";
          return (
            <Fragment key={`menu-${sectionType}`}>
              {title && sectionType !== null && (
                <button
                  type="button"
                  onClick={() => toggleSection(sectionType)}
                  className="mt-1 flex h-8 w-full items-center justify-between rounded bg-blue-200 px-2.5 text-xs font-bold uppercase leading-4 text-gray-500 dark:bg-blue-200-dark dark:text-gray-500-dark"
                >
                  {title}
                  <FontAwesomeIcon
                    icon={faChevronUp}
                    className={cn(
                      "text-sm transition-transform duration-200",
                      isCollapsed && "rotate-180"
                    )}
                  />
                </button>
              )}
              {!isCollapsed &&
                (sectionType === "hot_categories" ? (
                  <div className="grid w-full grid-cols-3 gap-x-2 gap-y-1 py-1 text-center">
                    {items.map((item) => {
                      const { name, emoji, url, isActive } = item;
                      return (
                        <Link
                          key={url}
                          href={url}
                          onClick={() => {
                            onItemClick(item, getAnalyticsSection(item));
                            onItemSelect?.();
                          }}
                          className={cn(
                            "flex min-h-[60px] min-w-0 flex-col items-center justify-center gap-1 rounded py-2 no-underline transition-colors",
                            isActive
                              ? "bg-blue-800 dark:bg-blue-800-dark"
                              : "can-hover:hover:bg-blue-200 dark:can-hover:hover:bg-blue-200-dark"
                          )}
                        >
                          <div
                            className={cn(
                              "text-base font-bold leading-none",
                              isActive
                                ? "text-gray-0 dark:text-gray-200-dark"
                                : "text-olive-800 dark:text-olive-800-dark"
                            )}
                          >
                            {emoji}
                          </div>
                          <div
                            className={cn(
                              "w-full min-w-0 hyphens-manual whitespace-normal text-center text-[10px] font-medium leading-3 [overflow-wrap:anywhere] [text-wrap:balance] sm:text-[9.5px] lg:text-[10.5px]",
                              isActive
                                ? "text-gray-0 dark:text-gray-200-dark"
                                : "text-blue-800 dark:text-blue-800-dark"
                            )}
                          >
                            {name}
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                ) : (
                  items.map((item, idx) => (
                    <TopicItem
                      key={`menu-${sectionType}-${idx}`}
                      text={item.name}
                      emoji={item.emoji}
                      href={item.url}
                      onClick={() => {
                        onItemClick(item, getAnalyticsSection(item));
                        onItemSelect?.();
                      }}
                      isActive={item.isActive ?? false}
                      variant="sidebar"
                    />
                  ))
                ))}
            </Fragment>
          );
        })}
    </div>
  );
};

export default FeedSidebar;
