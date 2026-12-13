import { ApiService } from "@/services/api/api_service";
import { clientPath } from "@/services/api/client_path";
import {
  CountlessPaginatedPayload,
  FetchConfig,
  FetchOptions,
  PaginatedPayload,
  PaginationParams,
} from "@/types/fetch";
import { NewsArticle, NewsHotnessBreakdown } from "@/types/news";
import { OnboardingTopic } from "@/types/onboarding";
import {
  NotebookPost,
  Post,
  PostWithForecasts,
  PredictionFlowPost,
} from "@/types/post";
import { QuestionWithForecasts } from "@/types/question";
import { DataAccessStatus, DataParams, Require } from "@/types/utils";
import { encodeQueryParams } from "@/utils/navigation";

export type PostsParams = PaginationParams & {
  following?: boolean;
  page?: number;
  topic?: string;
  answered_by_me?: boolean;
  search?: string;
  forecast_type?: string | string[];
  statuses?: string | string[];
  categories?: string | string[];
  usernames?: string | string[];
  leaderboard_tags?: string | string[];
  forecaster_id?: string;
  for_consumer_view?: string;
  withdrawn?: string;
  not_forecaster_id?: string;
  author?: string;
  upvoted_by?: string;
  access?: string;
  commented_by?: string;
  order_by?: string;
  tournaments?: string | string[];
  community?: string;
  for_main_feed?: string;
  ids?: number[];
  news_type?: string | string[];
  curation_status?: string;
  similar_to_post_id?: number;
  default_project_id?: string;
};

export type PostFetchParams = {
  include_cp_history?: boolean;
  include_descriptions?: boolean;
};

export type ApprovePostParams = {
  published_at: string | undefined;
  open_time: string | undefined;
  cp_reveal_time: string | undefined;
  scheduled_close_time: string | undefined;
  scheduled_resolve_time: string | undefined;
};

export type PrivateNoteWithPost = {
  post: { id: number; title: string; slug: string };
  text: string;
  updated_at: string;
};

export type BoostDirection = 1 | -1;

class PostsApi extends ApiService {
  static readonly clientRoutes = {
    posts: "/posts/",
    post: "/posts/:postId/",
    question: "/questions/:questionId/",
    similarPosts: "/posts/:postId/similar-posts/",
    relatedArticles: "/posts/:postId/related-articles/",
    newsHotness: "/posts/:postId/news-hotness/",
    randomPost: "/posts/random/",
    privateNotes: "/posts/private-notes/",
    onboardingFeed: "/posts/onboarding-feed/",
    forecastFlowPosts: "/projects/tournaments/:slug/forecast-flow-posts/",
  } as const;

  async getPost(
    id: number,
    with_cp = true,
    fetchOptions?: FetchOptions
  ): Promise<PostWithForecasts> {
    return await this.get<PostWithForecasts>(
      `${clientPath(PostsApi.clientRoutes.post, { postId: id })}${encodeQueryParams({ with_cp })}`,
      fetchOptions
    );
  }

  /**
   * Returns post in original content
   */
  async getPostOriginal(id: number): Promise<PostWithForecasts> {
    return await this.get<PostWithForecasts>(
      `/posts/${id}/${encodeQueryParams({ with_cp: false })}`,
      undefined,
      {
        forceLocale: "original",
      }
    );
  }

  async getQuestion(
    id: number,
    with_cp = true
  ): Promise<QuestionWithForecasts> {
    return await this.get<QuestionWithForecasts>(
      `${clientPath(PostsApi.clientRoutes.question, { questionId: id })}${encodeQueryParams({ with_cp })}`
    );
  }

  async getPostAnonymous(
    id: number,
    options?: FetchOptions,
    config?: Pick<FetchConfig, "forceLocale">
  ): Promise<PostWithForecasts> {
    return await this.get<PostWithForecasts>(`/posts/${id}/`, options, {
      ...config,
      passAuthHeader: false,
    });
  }

  async getPostsWithCP(
    params?: PostsParams,
    fetchParams?: PostFetchParams
  ): Promise<CountlessPaginatedPayload<PostWithForecasts>> {
    const queryParams = encodeQueryParams({
      ...(params ?? {}),
      with_cp: true,
      include_descriptions: false,
      include_cp_history: true,
      include_movements: true,
      ...(fetchParams ?? {}),
    });

    return await this.get<CountlessPaginatedPayload<PostWithForecasts>>(
      `${clientPath(PostsApi.clientRoutes.posts)}${queryParams}`
    );
  }

  async getPostsWithCPAnonymous(
    params?: PostsParams & PostFetchParams,
    options?: FetchOptions
  ): Promise<CountlessPaginatedPayload<PostWithForecasts>> {
    const queryParams = encodeQueryParams({
      ...(params ?? {}),
      with_cp: true,
    });

    return await this.get<CountlessPaginatedPayload<PostWithForecasts>>(
      `/posts/${queryParams}`,
      options,
      { passAuthHeader: false }
    );
  }

  async getPosts(
    params?: PostsParams
  ): Promise<CountlessPaginatedPayload<PostWithForecasts>> {
    const queryParams = encodeQueryParams({
      ...(params ?? {}),
      with_cp: false,
    });

    return await this.get<CountlessPaginatedPayload<PostWithForecasts>>(
      `/posts/${queryParams}`
    );
  }

  async getPostsForHomepage(): Promise<(PostWithForecasts | NotebookPost)[]> {
    return await this.get(`/posts/homepage/`, {
      next: {
        revalidate: 900,
      },
    });
  }

  async getPostsWithCPForHomepage(
    params?: PostsParams
  ): Promise<CountlessPaginatedPayload<PostWithForecasts>> {
    const queryParams = encodeQueryParams({
      ...(params ?? {}),
      with_cp: true,
      include_descriptions: false,
      include_cp_history: true,
      include_movements: true,
    });

    return await this.get<CountlessPaginatedPayload<PostWithForecasts>>(
      `/posts/${queryParams}`,
      {
        next: {
          revalidate: 30 * 60,
        },
      }
    );
  }
  async getTournamentForecastFlowPosts(
    tournamentSlug: string
  ): Promise<PredictionFlowPost[]> {
    return await this.get(
      clientPath(PostsApi.clientRoutes.forecastFlowPosts, {
        slug: tournamentSlug,
      })
    );
  }

  async getAllSubscriptions() {
    return this.get<Require<Post, "subscriptions">[]>(
      `/posts/subscriptions/`,
      {}
    );
  }

  async getSimilarPosts(postId: number): Promise<PostWithForecasts[]> {
    return await this.get<PostWithForecasts[]>(
      clientPath(PostsApi.clientRoutes.similarPosts, { postId }),
      { next: { revalidate: 1800 } }
    );
  }

  async getRelatedNews(postId: number) {
    return this.get<NewsArticle[]>(
      clientPath(PostsApi.clientRoutes.relatedArticles, { postId }),
      { next: { revalidate: 3600, tags: ["related-articles"] } }
    );
  }

  async getNewsHotnessBreakdown(postId: number): Promise<NewsHotnessBreakdown> {
    return this.get<NewsHotnessBreakdown>(
      clientPath(PostsApi.clientRoutes.newsHotness, { postId })
    );
  }

  async getRandomPostId(): Promise<{ id: number; post_slug: string }> {
    return await this.get<{ id: number; post_slug: string }>(
      clientPath(PostsApi.clientRoutes.randomPost)
    );
  }

  async getPostZipData(params: DataParams): Promise<Blob> {
    const queryParams = encodeQueryParams(params);
    return await this.get<Blob>(`/data/download/${queryParams}`);
  }

  async emailData(params: DataParams): Promise<{
    message: string;
  }> {
    return await this.post(`/data/email/`, params);
  }

  async getAggregationsPostZipData(
    postId: number,
    subQuestionId?: number,
    aggregationMethods?: string,
    includeBots?: boolean,
    userIds?: number[],
    joinedBeforeDate?: string
  ): Promise<Blob> {
    const queryParams = encodeQueryParams({
      ...(subQuestionId ? { sub_question: subQuestionId } : {}),
      ...(aggregationMethods
        ? { aggregation_methods: aggregationMethods }
        : { aggregation_methods: "all" }),
      ...(includeBots !== undefined ? { include_bots: includeBots } : {}),
      ...(userIds !== undefined ? { user_ids: userIds } : {}),
      ...(joinedBeforeDate ? { joined_before_date: joinedBeforeDate } : {}),
    });

    return await this.get<Blob>(
      `/posts/${postId}/download-data/${queryParams}`
    );
  }

  async getDataAccessStatus(params: {
    post_id?: number;
    project_id?: number;
  }): Promise<DataAccessStatus> {
    const queryParams = encodeQueryParams(params);
    return await this.get<DataAccessStatus>(
      `/get-data-access-status/${queryParams}`
    );
  }

  async getPrivateNotes(
    params?: PaginationParams
  ): Promise<PaginatedPayload<PrivateNoteWithPost>> {
    const queryParams = encodeQueryParams(params ?? {});
    return await this.get<PaginatedPayload<PrivateNoteWithPost>>(
      `${clientPath(PostsApi.clientRoutes.privateNotes)}${queryParams}`
    );
  }

  async getOnboardingFeed(): Promise<{
    topics: OnboardingTopic[];
    posts: PostWithForecasts[];
  }> {
    return await this.get<{
      topics: OnboardingTopic[];
      posts: PostWithForecasts[];
    }>(clientPath(PostsApi.clientRoutes.onboardingFeed));
  }
}

export default PostsApi;
