import { createForecasts } from "@/app/(main)/questions/actions";
import type { ForecastPayload } from "@/services/api/questions/questions.server";
import { Post } from "@/types/post";
import { trackFirstTournamentForecasts } from "@/utils/analytics";

export async function submitForecasts(
  post: Pick<Post, "id" | "projects">,
  forecasts: ForecastPayload[],
  revalidate = true
) {
  const response = await createForecasts(post.id, forecasts, revalidate);
  if ("errors" in response) {
    return response;
  }
  trackFirstTournamentForecasts(
    response.firstForecastProjectIds,
    post.projects
  );
}
