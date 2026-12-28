"use client";
import {
  createContext,
  FC,
  PropsWithChildren,
  useCallback,
  useContext,
  useState,
} from "react";

import ClientPostsApi from "@/services/api/posts/posts.client";
import { ForecastPayload } from "@/services/api/questions/questions.server";
import { PostWithForecasts } from "@/types/post";
import { submitForecasts } from "@/utils/forecasts/submit_forecasts";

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

  // submit reaffirmed forecast and update the post
  const handleReaffirm = useCallback(
    async (userForecast: ForecastPayload[]) => {
      setStatus("idle");
      if (!userForecast.length) {
        return;
      }

      setStatus("loading");
      await submitForecasts(post, userForecast, false);
      const postResponse = await ClientPostsApi.getPost(post.id);
      onPostChanged(postResponse);
      setStatus("completed");
    },
    [onPostChanged, post]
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
