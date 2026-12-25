import { ConsumerSidebarVariant } from "@/constants/experiments";
import {
  SidebarAnalyticsSection,
  SidebarItem,
  SidebarMenuItem,
} from "@/types/sidebar";
import { sendAnalyticsEvent } from "@/utils/analytics";
import { getPostLink, getProjectLink } from "@/utils/navigation";

const normalizePathname = (pathname: string) =>
  pathname.length > 1 ? pathname.replace(/\/$/, "") : pathname;

export const isSidebarItemOnPathname = (
  itemUrl: string,
  pathname: string
): boolean =>
  normalizePathname(new URL(itemUrl, "https://metaculus.local").pathname) ===
  normalizePathname(pathname);

const isSidebarItemActive = (currentUrl: string, itemUrl: string): boolean => {
  // Parse-only base URL. This is not used for navigation; it just lets URL handle relative URLs.
  const current = new URL(currentUrl, "https://metaculus.local");
  const item = new URL(itemUrl, "https://metaculus.local");
  const currentPathname = normalizePathname(current.pathname);
  const itemPathname = normalizePathname(item.pathname);

  if (item.searchParams.size > 0) {
    return (
      currentPathname === itemPathname &&
      Array.from(item.searchParams).every(([key, value]) =>
        current.searchParams.getAll(key).includes(value)
      )
    );
  }

  return currentPathname.startsWith(itemPathname);
};

type SidebarClickEvent = {
  label: string;
  itemKey: string;
  section: SidebarAnalyticsSection;
  // The consumer sidebar experiment arm being shown, null when not enrolled
  variant: ConsumerSidebarVariant | null;
  placement?: "grid" | "list";
};

export const sendSidebarClickEvent = ({
  label,
  itemKey,
  section,
  variant,
  placement,
}: SidebarClickEvent) => {
  sendAnalyticsEvent("sidebarClick", {
    event_category: label,
    sidebar_item: itemKey,
    sidebar_section: section,
    sidebar_variant: variant ?? "none",
    ...(placement && { sidebar_placement: placement }),
  });
};

const getSidebarItemKey = ({ post, project, section, url }: SidebarItem) => {
  if (project) {
    return `${section === "hot_categories" ? "category" : "project"}:${project.slug}`;
  }
  return post ? `post:${post.id}` : `url:${url}`;
};

export const convertSidebarItem = (
  item: SidebarItem,
  fullPathname?: string
): SidebarMenuItem => {
  const { name, post, project, section, url, emoji } = item;
  const itemUrl: string = post
    ? getPostLink(post)
    : project
      ? getProjectLink(project)
      : url;

  const itemName = name || post?.title || project?.name || "";

  return {
    key: getSidebarItemKey(item),
    name: itemName,
    emoji: emoji || project?.emoji,
    section,
    url: itemUrl,
    isActive: fullPathname
      ? isSidebarItemActive(fullPathname, itemUrl)
      : undefined,
  };
};
