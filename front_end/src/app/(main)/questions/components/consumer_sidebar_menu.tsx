"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { FC, useMemo } from "react";

import TopicItem from "@/app/(main)/questions/components/topic_item";
import { SidebarAnalyticsSection, SidebarMenuItem } from "@/types/sidebar";
import cn from "@/utils/core/cn";

export type ConsumerSidebarContent = {
  home: SidebarMenuItem;
  topics: SidebarMenuItem[];
  categories: SidebarMenuItem[];
  personal: SidebarMenuItem[];
  projects: SidebarMenuItem[];
};

type ItemClickHandler = (
  item: SidebarMenuItem,
  section: SidebarAnalyticsSection,
  placement?: "grid" | "list"
) => void;

// Feed Home takes the first cell
const GRID_SIZE = 9;

// Categories in the order anonymous visitors clicked them most in the
// sidebar (PostHog sidebarClick, September to December 2026). They fill the
// grid's free cells after the topics, and lead the categories in the rail.
const TOP_CATEGORY_KEYS = [
  "category:artificial-intelligence",
  "category:economy-business",
  "category:geopolitics",
  "category:politics",
  "category:technology",
  "category:sports-entertainment",
  "category:health-pandemics",
  "category:cryptocurrencies",
  "category:computing-and-math",
];

const rankCategories = (categories: SidebarMenuItem[]) => [
  ...TOP_CATEGORY_KEYS.flatMap(
    (key) => categories.find((category) => category.key === key) ?? []
  ),
  ...categories.filter(({ key }) => !TOP_CATEGORY_KEYS.includes(key)),
];

const TILE_STATE_CLASSES = {
  active: "bg-blue-800 dark:bg-blue-800-dark",
  inactive: "can-hover:hover:bg-blue-200 dark:can-hover:hover:bg-blue-200-dark",
  activeText: "text-gray-0 dark:text-gray-200-dark",
};

const DENSE_ROW_CLASSES = "px-2.5 py-1.5 text-sm leading-[18px]";

const Tile: FC<{
  item: SidebarMenuItem;
  onClick: () => void;
  size: "grid" | "rail";
}> = ({ item, onClick, size }) => (
  <Link
    href={item.url}
    onClick={onClick}
    aria-current={item.isActive ? "page" : undefined}
    className={cn(
      "flex min-w-0 flex-col items-center justify-center rounded text-center no-underline transition-colors",
      size === "grid"
        ? "min-h-[72px] gap-1.5 py-2"
        : "min-h-[58px] gap-1 px-0.5 py-[7px]",
      item.isActive ? TILE_STATE_CLASSES.active : TILE_STATE_CLASSES.inactive
    )}
  >
    <span
      className={cn(
        // leading-none must follow the size: tailwind-merge drops it otherwise
        size === "grid" ? "text-[22px]" : "text-lg",
        "leading-none",
        item.isActive
          ? TILE_STATE_CLASSES.activeText
          : "text-olive-800 dark:text-olive-800-dark"
      )}
    >
      {item.emoji}
    </span>
    <span
      className={cn(
        "max-w-full hyphens-manual font-medium [overflow-wrap:anywhere] [text-wrap:balance]",
        size === "grid"
          ? "text-[11px] leading-[14px] sm:text-[9.5px] sm:leading-3 lg:text-[11.5px] lg:leading-[14px]"
          : "text-[10.5px] leading-3",
        item.isActive
          ? TILE_STATE_CLASSES.activeText
          : "text-blue-800 dark:text-blue-800-dark"
      )}
    >
      {item.name}
    </span>
  </Link>
);

const Row: FC<{
  item: SidebarMenuItem;
  onClick: () => void;
  quiet?: boolean;
}> = ({ item, onClick, quiet }) => (
  <TopicItem
    text={item.name}
    emoji={item.emoji}
    href={item.url}
    onClick={onClick}
    isActive={item.isActive ?? false}
    variant="sidebar"
    className={cn(
      DENSE_ROW_CLASSES,
      quiet && !item.isActive && "text-blue-700 dark:text-blue-700-dark"
    )}
  />
);

const SectionLabel: FC<{ children: string }> = ({ children }) => (
  <div className="mt-1.5 px-2.5 text-xs font-bold uppercase leading-4 tracking-wide text-gray-500 dark:text-gray-500-dark">
    {children}
  </div>
);

/**
 * Grid arm: a 3x3 grid of tiles (Feed Home, then feed topics, the
 * most-clicked categories filling up to nine), then the remaining categories
 * as rows, the viewer's own feeds, and links to Metaculus projects.
 */
export const ConsumerGridMenu: FC<{
  content: ConsumerSidebarContent;
  onItemClick: ItemClickHandler;
  className?: string;
  // Negative margin that carries the divider to the sidebar's edges
  dividerClassName: string;
}> = ({ content, onItemClick, className, dividerClassName }) => {
  const t = useTranslations();
  const { home, topics, categories, personal, projects } = content;

  const { gridTopics, gridCategories, listTopics, listCategories } =
    useMemo(() => {
      const gridTopics = topics.slice(0, GRID_SIZE - 1);
      const freeCells = GRID_SIZE - 1 - gridTopics.length;
      const gridCategories = rankCategories(categories).slice(0, freeCells);

      return {
        gridTopics,
        gridCategories,
        listTopics: topics.slice(GRID_SIZE - 1),
        listCategories: categories.filter(
          (category) => !gridCategories.includes(category)
        ),
      };
    }, [topics, categories]);

  const divider = (
    <div
      aria-hidden
      className={cn(
        "my-1.5 h-px shrink-0 bg-blue-400 dark:bg-blue-700",
        dividerClassName
      )}
    />
  );

  return (
    <nav className={cn("relative z-10 flex flex-col gap-y-1.5", className)}>
      <div className="grid auto-rows-fr grid-cols-3 gap-1.5 pb-1">
        <Tile
          item={home}
          size="grid"
          onClick={() => onItemClick(home, "main", "grid")}
        />
        {gridTopics.map((item) => (
          <Tile
            key={item.key}
            item={item}
            size="grid"
            onClick={() => onItemClick(item, "topics", "grid")}
          />
        ))}
        {gridCategories.map((item) => (
          <Tile
            key={item.key}
            item={item}
            size="grid"
            onClick={() => onItemClick(item, "categories", "grid")}
          />
        ))}
      </div>
      {(listTopics.length > 0 || listCategories.length > 0) && divider}
      {listTopics.map((item) => (
        <Row
          key={item.key}
          item={item}
          onClick={() => onItemClick(item, "topics", "list")}
        />
      ))}
      {listCategories.length > 0 && (
        <SectionLabel>{t("categories")}</SectionLabel>
      )}
      {listCategories.map((item) => (
        <Row
          key={item.key}
          item={item}
          onClick={() => onItemClick(item, "categories", "list")}
        />
      ))}
      {personal.length > 0 && divider}
      {personal.map((item) => (
        <Row
          key={item.key}
          item={item}
          onClick={() => onItemClick(item, "personal")}
        />
      ))}
      {projects.length > 0 && (
        <SectionLabel>{t("metaculusProjects")}</SectionLabel>
      )}
      {projects.map((item) => (
        <Row
          key={item.key}
          item={item}
          quiet
          onClick={() => onItemClick(item, "projects")}
        />
      ))}
    </nav>
  );
};

/**
 * Rail arm: every destination as an icon tile, feed topics first, then
 * categories from the most clicked, and links to Metaculus projects after a
 * line. One narrow column on desktop, which leaves the feed room for another
 * column of cards; three across in the mobile drawer.
 */
export const ConsumerRailMenu: FC<{
  content: ConsumerSidebarContent;
  onItemClick: ItemClickHandler;
  className?: string;
}> = ({ content, onItemClick, className }) => {
  const { home, topics, categories, personal, projects } = content;
  const rankedCategories = useMemo(
    () => rankCategories(categories),
    [categories]
  );
  const groups: [SidebarAnalyticsSection, SidebarMenuItem[]][] = [
    ["main", [home]],
    ["topics", topics],
    ["categories", rankedCategories],
    ["personal", personal],
  ];

  return (
    <nav className={cn("relative z-10 grid", className)}>
      {groups.flatMap(([section, items]) =>
        items.map((item) => (
          <Tile
            key={item.key}
            item={item}
            size="rail"
            onClick={() => onItemClick(item, section)}
          />
        ))
      )}
      {projects.length > 0 && (
        <div
          aria-hidden
          className="col-span-full my-1 h-px bg-blue-400 dark:bg-blue-700"
        />
      )}
      {projects.map((item) => (
        <Tile
          key={item.key}
          item={item}
          size="rail"
          onClick={() => onItemClick(item, "projects")}
        />
      ))}
    </nav>
  );
};
