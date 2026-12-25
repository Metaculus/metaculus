import { useMemo, useState } from "react";

import { EmbedChartType, TimelineChartZoomOption } from "@/types/charts";
import { PostWithForecasts } from "@/types/post";

import EmbedQuestionFooter from "./embed_question_footer";
import EmbedQuestionHeader from "./embed_question_header";
import EmbedQuestionPlot from "./embed_question_plot";
import { QuestionViewModeProvider } from "./question_view_mode_context";
import { EmbedTheme } from "../constants/embed_theme";
import { EmbedSize, getEmbedChartHeight } from "../helpers/embed_chart_height";

type Props = {
  post: PostWithForecasts;
  size: EmbedSize;
  theme?: EmbedTheme;
  titleOverride?: string;
  containerWidth?: number;
  defaultZoom?: TimelineChartZoomOption;
  embedChartType?: EmbedChartType;
};

const EmbedQuestionCard: React.FC<Props> = ({
  post,
  size,
  theme,
  titleOverride,
  containerWidth,
  defaultZoom,
  embedChartType,
}) => {
  const [headerHeight, setHeaderHeight] = useState(0);
  const [legendHeight, setLegendHeight] = useState(0);

  const chartHeight = useMemo(
    () =>
      getEmbedChartHeight({
        post,
        size,
        headerHeight,
        legendHeight,
      }),
    [post, size, headerHeight, legendHeight]
  );

  return (
    <QuestionViewModeProvider mode="embed" containerWidth={containerWidth}>
      <EmbedQuestionHeader
        post={post}
        onHeightChange={setHeaderHeight}
        titleStyle={theme?.title}
        titleOverride={titleOverride}
        theme={theme}
      />
      <EmbedQuestionPlot
        post={post}
        chartHeight={chartHeight}
        onLegendHeightChange={setLegendHeight}
        theme={theme}
        defaultZoom={defaultZoom}
        embedChartType={embedChartType}
      />
      <EmbedQuestionFooter post={post} />
    </QuestionViewModeProvider>
  );
};

export default EmbedQuestionCard;
