import { ContactSubjectType } from "@/constants/contact";
import { ApiService } from "@/services/api/api_service";
import { clientPath } from "@/services/api/client_path";
import { FetchOptions } from "@/types/fetch";
import { SitemapPost } from "@/types/post";
import { CombinedFeedTile, SitemapProject } from "@/types/projects";

export type SitemapPayload = {
  posts: SitemapPost[];
  projects: SitemapProject[];
};

export type ContactForm = {
  email: string;
  message: string;
  subject: ContactSubjectType;
  source_url?: string;
};

export type GetInTouchForm = {
  name: string;
  email: string;
  organization?: string;
  message?: string;
  service: string;
};

// Counting every forecast takes minutes when the backend cache is empty, so
// callers show fallback numbers instead of holding up the whole page.
const SITE_STATS_TIMEOUT_MS = 3000;

export interface SiteStats {
  predictions: number;
  questions: number;
  resolved_questions: number;
  years_of_predictions: number;
}

export type BulletinItem = {
  text: string;
  id: number;
};

class MiscApi extends ApiService {
  static readonly clientRoutes = {
    adTiles: "/ad-tiles/",
    bulletins: "/get-bulletins/",
  } as const;

  async getSitemap(fetchOptions?: FetchOptions): Promise<SitemapPayload> {
    return await this.get<SitemapPayload>("/sitemap/", fetchOptions, {
      forceLocale: "original",
    });
  }

  async getBulletins(): Promise<BulletinItem[]> {
    const resp = await this.get<{
      bulletins: BulletinItem[];
    }>(clientPath(MiscApi.clientRoutes.bulletins), undefined, {
      passAuthHeader: false,
    });
    return resp.bulletins;
  }

  async getDismissedBulletinIds() {
    const resp = await this.get<{
      dismissed_bulletin_ids: number[];
    }>("/get-dismissed-bulletin-ids/");
    return resp.dismissed_bulletin_ids;
  }

  async getSiteStats() {
    return await this.get<SiteStats>("/get-site-stats/", {
      next: {
        revalidate: 60 * 60 * 24, // 24 hours
      },
      signal: AbortSignal.timeout(SITE_STATS_TIMEOUT_MS),
    });
  }

  async getCombinedFeedTiles(): Promise<CombinedFeedTile[]> {
    return await this.get<CombinedFeedTile[]>(
      clientPath(MiscApi.clientRoutes.adTiles)
    );
  }

  async dismissFeedTile(dismissId: string): Promise<void> {
    await this.post(`/ad-tiles/${encodeURIComponent(dismissId)}/dismiss/`, {});
  }
}

export default MiscApi;
