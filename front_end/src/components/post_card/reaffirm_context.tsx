"use client";
import {
  createContext,
  FC,
  PropsWithChildren,
  useCallback,
  useContext,
  useState,
} from "react";

import { createForecasts } from "@/app/(main)/questions/actions";
import {
  getReaffirmResilience,
  useIsResilienceInputEnabled,
} from "@/components/forecast_maker/resilience_input";
import ClientPostsApi from "@/services/api/posts/posts.client";
import { ForecastPayload } from "@/services/api/questions/questions.server";
import { PostWithForecasts } from "@/types/post";

export type ReaffirmStatus = "idle" | "loading" | "completed";

type CardReaffirmContext = {
  reaffirmStatus?: ReaffirmStatus;
  onReaffirm?: (userForecast: ForecastPayload[]) => void;
};

const CardReaffirmContext = createContext({} as CardReaffirmContext);

type ProviderProps = {
  post: PostWithForecasts;
  onPostChanged: (post: PostWithForecasts) => void;
};

export const CardReaffirmContextProvider: FC<
  PropsWithChildren<ProviderProps>
> = ({ post, onPostChanged, children }) => {
  const [status, setStatus] = useState<ReaffirmStatus>("idle");
  const isResilienceEnabled = useIsResilienceInputEnabled();

  // submit reaffirmed forecast and update the post
  const handleReaffirm = useCallback(
    async (userForecast: ForecastPayload[]) => {
      setStatus("idle");
      if (!userForecast.length) {
        return;
      }

      setStatus("loading");
      // a reaffirm resubmits the latest forecast, so it keeps its resilience
      const latestResilienceById = new Map<number, number | null | undefined>(
        [
          post.question,
          ...(post.group_of_questions?.questions ?? []),
          post.conditional?.question_yes,
          post.conditional?.question_no,
        ]
          .filter((q) => !!q)
          .map((q) => [q.id, q.my_forecasts?.latest?.resilience])
      );
      await createForecasts(
        post.id,
        userForecast.map((forecast) => ({
          ...forecast,
          resilience: getReaffirmResilience(
            latestResilienceById.get(forecast.questionId),
            isResilienceEnabled
          ),
        })),
        false
      );
      const postResponse = await ClientPostsApi.getPost(post.id);
      onPostChanged(postResponse);
      setStatus("completed");
    },
    [onPostChanged, post, isResilienceEnabled]
  );

  return (
    <CardReaffirmContext.Provider
      value={{ reaffirmStatus: status, onReaffirm: handleReaffirm }}
    >
      {children}
    </CardReaffirmContext.Provider>
  );
};

export default function useCardReaffirmContext(): CardReaffirmContext {
  return useContext(CardReaffirmContext);
}
