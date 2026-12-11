import { ReactNode } from "react";

import { Post } from "@/types/post";
import { Project } from "@/types/projects";

export type SidebarSectionType = null | "hot_topics" | "hot_categories";

type BaseSidebarItem = {
  id: string;
  name: string;
  emoji: string;
  section?: SidebarSectionType;
};

type SidebarWithProject = BaseSidebarItem & {
  project: Project & { emoji?: string };
  post?: never;
  url?: never;
};

type SidebarWithPost = BaseSidebarItem & {
  post: Pick<Post, "id" | "slug" | "title" | "projects"> & {
    notebook?: { id: number };
    group_of_questions?: { id: number };
    conditional?: { id: number };
    question?: { id: number };
  };
  project?: never;
  url?: never;
};

type SidebarWithUrl = BaseSidebarItem & {
  url: string;
  post?: never;
  project?: never;
};

export type SidebarItem = SidebarWithProject | SidebarWithPost | SidebarWithUrl;

// Where an item sits in the sidebar, as reported in sidebarClick events
export type SidebarAnalyticsSection =
  | "main"
  | "personal"
  | "topics"
  | "categories"
  | "projects"
  | "search";

export type SidebarMenuItem = {
  // Stable across languages and renames, unlike the translated name
  key: string;
  name: string;
  // Overrides name as the sidebarClick label, where the two have differed
  analyticsLabel?: string;
  emoji: string | ReactNode | undefined;
  section?: SidebarSectionType;
  url: string;
  isActive?: boolean;
};
