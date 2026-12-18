import "server-only";
import { ApiService } from "@/services/api/api_service";
import {
  DistributionQuantile,
  DistributionSlider,
  ForecastData,
  ResolutionBounds,
} from "@/types/question";
import { serverFetcher } from "@/utils/core/fetch/fetch.server";

export type ForecastPayload = {
  questionId: number;
  forecastData: ForecastData;
  distributionInput?: DistributionSlider | DistributionQuantile | null;
  forecastEndTime?: Date;
  // Forecast.resilience, 0-1; omitted when the forecaster didn't give one
  resilience?: number | null;
};
export type WithdrawalPayload = {
  question: number;
  withdrawal_at?: string;
};

class ServerQuestionsApiClass extends ApiService {
  async createForecasts(forecasts: ForecastPayload[]): Promise<Response> {
    return await this.post(
      `/questions/forecast/`,
      forecasts.map(
        ({
          questionId,
          forecastData,
          distributionInput,
          forecastEndTime,
          resilience,
        }) => ({
          question: questionId,
          continuous_cdf: forecastData.continuousCdf,
          probability_yes: forecastData.probabilityYes,
          probability_yes_per_category: forecastData.probabilityYesPerCategory,
          distribution_input: distributionInput,
          end_time: forecastEndTime,
          resilience,
        })
      )
    );
  }

  async withdrawForecasts(withdrawals: WithdrawalPayload[]): Promise<Response> {
    return await this.post(`/questions/withdraw/`, withdrawals);
  }

  async resolve(
    id: number,
    resolution: string,
    actual_resolve_time: string,
    score_as_task: boolean,
    resolution_bounds: ResolutionBounds | null = null
  ) {
    return this.post<
      { post_id: number },
      {
        resolution: string;
        actual_resolve_time: string;
        score_as_task: boolean;
        resolution_lower_bound: string | null;
        resolution_upper_bound: string | null;
      }
    >(`/questions/${id}/resolve/`, {
      resolution: resolution,
      actual_resolve_time: actual_resolve_time,
      score_as_task: score_as_task,
      resolution_lower_bound: resolution_bounds?.lower ?? null,
      resolution_upper_bound: resolution_bounds?.upper ?? null,
    });
  }

  async unresolve(id: number) {
    return this.post<{ post_id: number }>(`/questions/${id}/unresolve/`, {});
  }

  async legacyGetPostId(questionId: number) {
    return this.get<{ post_id: number; post_slug: string }>(
      `/questions/${questionId}/post/`
    );
  }
}

const ServerQuestionsApi = new ServerQuestionsApiClass(serverFetcher);
export default ServerQuestionsApi;
