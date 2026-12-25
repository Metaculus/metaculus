"use client";

import {
  faChevronDown,
  faChevronUp,
  faPlus,
  faTrash,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { zodResolver } from "@hookform/resolvers/zod";
import { forEach, isNil } from "lodash";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Control, FieldValues, useForm, UseFormReturn } from "react-hook-form";
import * as z from "zod";

import GroupFormBulkModal, {
  BulkBulkQuestionAttrs,
} from "@/app/(main)/questions/components/group_form_bulk_modal";
import ProjectPickerInput from "@/app/(main)/questions/components/project_picker_input";
import Button from "@/components/ui/button";
import Checkbox from "@/components/ui/checkbox";
import DatetimeUtc from "@/components/ui/datetime_utc";
import {
  DateInput,
  FormError,
  FormErrorMessage,
  Input,
  MarkdownEditorField,
  Textarea,
} from "@/components/ui/form_field";
import { InputContainer } from "@/components/ui/input_container";
import LoadingIndicator from "@/components/ui/loading_indicator";
import { MarkdownText } from "@/components/ui/markdown_text";
import SectionToggle from "@/components/ui/section_toggle";
import Select from "@/components/ui/select";
import { ContinuousQuestionTypes } from "@/constants/questions";
import { useAuth } from "@/contexts/auth_context";
import { useDebouncedCallback } from "@/hooks/use_debounce";
import {
  GroupOfQuestionsGraphType,
  Post,
  PostGroupOfQuestionsSubquestionsOrder,
  PostWithForecasts,
} from "@/types/post";
import {
  Tournament,
  TournamentPreview,
  TournamentType,
  Category,
} from "@/types/projects";
import {
  DefaultInboundOutcomeCount,
  SimpleQuestionType,
  QuestionType,
  QuestionWithNumericForecasts,
  Scaling,
  QuestionWithForecasts,
} from "@/types/question";
import { logError } from "@/utils/core/errors";
import {
  deleteQuestionDraft,
  getQuestionDraft,
  saveQuestionDraft,
  QUESTION_DRAFT_DEBOUNCE_TIME,
} from "@/utils/drafts/questionForm";
import { getPostLink } from "@/utils/navigation";
import { sortGroupPredictionOptions } from "@/utils/questions/groupOrdering";

import BacktoCreate from "./back_to_create";
import CategoryPicker from "./category_picker";
import NumericQuestionInput from "./numeric_question_input";
import { createQuestionPost, updatePost } from "../actions";

type SubQuestionDraftBase = {
  id?: number;
  clientId: string;
  label: string;
  scheduled_close_time?: string | undefined;
  scheduled_resolve_time?: string | undefined;
  open_time?: string | undefined;
  cp_reveal_time?: string | undefined;
  group_rank?: number | undefined;
  has_forecasts?: boolean | undefined;
  type?: QuestionType;
};

type SubQuestionDraft = SubQuestionDraftBase &
  Partial<{
    unit: string;
    scaling: Scaling | null;
    open_lower_bound: boolean | null;
    open_upper_bound: boolean | null;
    inbound_outcome_count: number | null;
  }>;

type CreateSubQuestionPayload = {
  id?: number;
  type: SimpleQuestionType;
  title: string;
  label: string;
  scheduled_close_time: string | undefined;
  scheduled_resolve_time?: string | undefined;
  open_time: string | undefined;
  cp_reveal_time: string | undefined;
  group_rank: number | undefined;
  include_bots_in_aggregates?: boolean;
  unit?: string;
  scaling?: Scaling;
  open_lower_bound?: boolean | null;
  open_upper_bound?: boolean | null;
  inbound_outcome_count?: number | null;
};

type GroupFormDynamicKeys = {
  [K in `subQuestion-${number}-scheduled_close_time`]?: string;
} & {
  [K in `subQuestion-${number}-scheduled_resolve_time`]?: string;
};

type ExtraTopLevelTimes = {
  scheduled_close_time?: string;
  scheduled_resolve_time?: string;
};

type GroupFormValues = z.infer<ReturnType<typeof createGroupQuestionSchema>> &
  ExtraTopLevelTimes &
  GroupFormDynamicKeys;

type PostCreationData = {
  title: string;
  short_title: string;
  categories: number[];
  default_project: string | number | null;
  published_at: string | null;
  group_of_questions: {
    delete: number[];
    title: string;
    fine_print?: string;
    resolution_criteria: string;
    description: string;
    group_variable: string;
    questions: CreateSubQuestionPayload[];
    subquestions_order?: PostGroupOfQuestionsSubquestionsOrder;
    graph_type?: GroupOfQuestionsGraphType;
  };
};

const createGroupQuestionSchema = (t: ReturnType<typeof useTranslations>) => {
  return z.object({
    title: z
      .string()
      .min(4, {
        message: t("errorMinLength", { field: "String", minLength: 4 }),
      })
      .max(200, {
        message: t("errorMaxLength", { field: "String", maxLength: 200 }),
      }),
    short_title: z
      .string()
      .min(4, {
        message: t("errorMinLength", { field: "String", minLength: 4 }),
      })
      .max(80, {
        message: t("errorMaxLength", { field: "String", maxLength: 80 }),
      }),
    group_variable: z.string().max(200, {
      message: t("errorMaxLength", { field: "String", maxLength: 200 }),
    }),
    description: z.string().min(10, {
      message: t("errorMinLength", { field: "String", minLength: 10 }),
    }),
    resolution_criteria: z.string().min(1, { message: t("errorRequired") }),
    fine_print: z.string().optional(),
    default_project: z.nullable(z.union([z.number(), z.string()])),
    published_at: z.string().datetime({ offset: true }).nullable().optional(),
    include_bots_in_aggregates: z.boolean().optional(),
    subquestions_order: z
      .union([
        z.literal(PostGroupOfQuestionsSubquestionsOrder.MANUAL),
        z.literal(PostGroupOfQuestionsSubquestionsOrder.CP_ASC),
        z.literal(PostGroupOfQuestionsSubquestionsOrder.CP_DESC),
      ])
      .optional(),
    graph_type: z
      .union([
        z.literal(GroupOfQuestionsGraphType.FanGraph),
        z.literal(GroupOfQuestionsGraphType.MultipleChoiceGraph),
      ])
      .optional(),
  });
};

type Props = {
  subtype: SimpleQuestionType;
  tournament_id?: number;
  community_id?: number;
  post?: PostWithForecasts | null;
  mode: "create" | "edit";
  allCategories: Category[];
  tournaments: TournamentPreview[];
  siteMain: Tournament;
  shouldUseDraftValue: boolean;
};

const GroupForm: React.FC<Props> = ({
  subtype,
  mode,
  allCategories,
  tournaments,
  siteMain,
  tournament_id = null,
  community_id = null,
  post = null,
  shouldUseDraftValue,
}) => {
  const router = useRouter();
  const t = useTranslations();
  const { user } = useAuth();
  const isAdminOrModerator = !!user?.is_staff || !!user?.is_superuser;
  const isDuplicate = mode === "create" && !!post;
  const isDraftMounted = useRef(false);
  const draftKey = `group_${subtype}`;
  const [isLoading, setIsLoading] = useState<boolean>();
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [error, setError] = useState<
    (Error & { digest?: string }) | string | undefined
  >();

  const getSubQuestionType = (sq: SubQuestionDraft): SimpleQuestionType =>
    (sq.type as SimpleQuestionType) ?? subtype;

  const defaultProject: Tournament =
    post?.projects?.default_project ??
    (tournament_id
      ? (([...tournaments, siteMain].find((x) => x.id === tournament_id) ??
          siteMain) as Tournament)
      : siteMain);
  const [currentProject, setCurrentProject] =
    useState<Tournament>(defaultProject);

  const submitQuestion = async (data: GroupFormValues) => {
    setIsLoading(true);
    setError(undefined);

    if (form.getValues("default_project") === "") {
      form.setValue("default_project", null);
    }
    const labels = subQuestions.map((q) => q.label);
    if (new Set(labels).size !== labels.length) {
      setError(t("duplicateSubQuestionLabel"));
      setIsLoading(false);
      return;
    }

    if (subQuestions.length === 0) {
      setError(t("postCreateErrorMinSubquestions"));
      setIsLoading(false);
      return;
    }

    const includeBotsInAggregatesChanged = form.getFieldState(
      "include_bots_in_aggregates"
    ).isDirty;
    let break_out = false;
    const groupData = subQuestions
      .map((x, idx) => {
        const sqType = getSubQuestionType(x);
        const subquestionData = {
          id: x.id,
          type: sqType,
          title: `${data["title"]} (${x.label})`,
          label: x.label,
          scheduled_close_time: x.scheduled_close_time,
          scheduled_resolve_time: x.scheduled_resolve_time,
          open_time: x.open_time,
          cp_reveal_time: x.cp_reveal_time,
          group_rank: idx,
          // Only admins/mods can change it. New subquestions always get the
          // group value; existing ones keep their stored value unless the
          // group control was changed.
          ...(isAdminOrModerator &&
            (isNil(x.id) || includeBotsInAggregatesChanged) && {
              include_bots_in_aggregates: data["include_bots_in_aggregates"],
            }),
        };

        if (!x.scheduled_close_time || !x.scheduled_resolve_time) {
          setError("Please enter a closing and resolving date");
          break_out = true;
          return;
        }
        if (sqType === QuestionType.Binary) {
          return subquestionData;
        } else if (sqType === QuestionType.Numeric) {
          if (isNil(x.scaling?.range_max) || isNil(x.scaling?.range_min)) {
            setError(
              "Please enter a range_max and range_min value for numeric questions"
            );
            break_out = true;
            return;
          }
          return {
            ...subquestionData,
            unit: x.unit,
            scaling: x.scaling,
            open_lower_bound: x.open_lower_bound,
            open_upper_bound: x.open_upper_bound,
            inbound_outcome_count:
              x.inbound_outcome_count ?? DefaultInboundOutcomeCount,
          };
        } else if (sqType === QuestionType.Discrete) {
          if (isNil(x.scaling?.range_max) || isNil(x.scaling?.range_min)) {
            setError(
              "Please enter a range_max and range_min value for discrete questions"
            );
            break_out = true;
            return;
          }
          return {
            ...subquestionData,
            unit: x.unit,
            scaling: x.scaling,
            open_lower_bound: x.open_lower_bound,
            open_upper_bound: x.open_upper_bound,
            inbound_outcome_count:
              x.inbound_outcome_count ?? DefaultInboundOutcomeCount,
          };
        } else if (sqType === QuestionType.Date) {
          if (isNil(x.scaling?.range_max) || isNil(x.scaling?.range_min)) {
            setError(
              "Please enter a range_max and range_min value for date questions"
            );
            break_out = true;
            return;
          }
          return {
            ...subquestionData,
            scaling: x.scaling,
            open_lower_bound: x.open_lower_bound,
            open_upper_bound: x.open_upper_bound,
            inbound_outcome_count:
              x.inbound_outcome_count ?? DefaultInboundOutcomeCount,
          };
        } else {
          setError("Invalid sub-question type");
          return;
        }
      })
      .filter((x) => x !== undefined);

    if (break_out) {
      setIsLoading(false);
      return;
    }
    const questionToDelete: number[] = [];
    if (post?.group_of_questions?.questions) {
      forEach(post?.group_of_questions.questions, (sq) => {
        if (!subQuestions.map((x) => x.id).includes(sq.id)) {
          questionToDelete.push(sq.id);
        }
      });
    }
    const post_data: PostCreationData = {
      title: data["title"],
      short_title: data["short_title"],
      default_project: data["default_project"],
      published_at: data["published_at"] ?? null,
      categories: categoriesList.map((x) => x.id),
      group_of_questions: {
        delete: questionToDelete,
        title: data["title"],
        fine_print: data["fine_print"],
        resolution_criteria: data["resolution_criteria"],
        description: data["description"],
        group_variable: data["group_variable"],
        questions: groupData,
        subquestions_order: data["subquestions_order"],
        graph_type: data["graph_type"],
      },
    };
    let resp: { post: Post };
    try {
      if (mode === "edit" && post) {
        resp = await updatePost(post.id, post_data);
      } else {
        resp = await createQuestionPost(post_data);
        if (shouldUseDraftValue) {
          deleteQuestionDraft(draftKey);
        }
      }

      router.push(getPostLink(resp.post));
    } catch (e) {
      const error = e as Error & { digest?: string };
      logError(error, { payload: post_data });
      setError(error);
    } finally {
      setIsLoading(false);
    }
  };

  const [subQuestions, setSubQuestions] = useState<SubQuestionDraft[]>(() => {
    const initialSubQuestions = post?.group_of_questions?.questions
      ? sortGroupPredictionOptions(
          post?.group_of_questions?.questions as QuestionWithNumericForecasts[],
          post?.group_of_questions
        )
      : [];

    return initialSubQuestions.map((x, idx) => {
      return {
        id: x.id,
        type: x.type as QuestionType,
        clientId: crypto.randomUUID(),
        scheduled_close_time: isDuplicate ? undefined : x.scheduled_close_time,
        scheduled_resolve_time: isDuplicate
          ? undefined
          : x.scheduled_resolve_time,
        open_time: isDuplicate ? undefined : x.open_time,
        cp_reveal_time: isDuplicate ? undefined : x.cp_reveal_time,
        label: x.label,
        unit: x.unit,
        scaling: x.scaling,
        open_lower_bound: x.open_lower_bound,
        open_upper_bound: x.open_upper_bound,
        inbound_outcome_count: ContinuousQuestionTypes.some(
          (type) => type === x.type
        )
          ? (x.inbound_outcome_count ?? DefaultInboundOutcomeCount)
          : undefined,
        has_forecasts:
          (x.aggregations[x.default_aggregation_method].latest
            ?.forecaster_count || 0) > 0,
        group_rank: x.group_rank ?? idx,
      };
    });
  });

  const [categoriesList, setCategoriesList] = useState<Category[]>(
    post?.projects?.category ?? ([] as Category[])
  );
  const [collapsedSubQuestions, setCollapsedSubQuestions] = useState<boolean[]>(
    subQuestions.map(() => true)
  );
  const allExpanded = collapsedSubQuestions.every(Boolean);

  const toggleAllSubQuestions = useCallback(() => {
    setCollapsedSubQuestions(() =>
      Array(subQuestions.length).fill(!allExpanded)
    );
  }, [subQuestions.length, allExpanded]);

  const groupQuestionSchema = createGroupQuestionSchema(t);
  const form = useForm<GroupFormValues>({
    mode: "all",
    resolver: zodResolver(groupQuestionSchema),
    defaultValues: {
      published_at: isDuplicate ? undefined : post?.published_at,
      // Backend assumes all subquestions share the same value
      include_bots_in_aggregates:
        post?.group_of_questions?.questions?.[0]?.include_bots_in_aggregates ??
        false,
      subquestions_order:
        post?.group_of_questions?.subquestions_order ??
        PostGroupOfQuestionsSubquestionsOrder.MANUAL,
      graph_type:
        post?.group_of_questions?.graph_type ??
        GroupOfQuestionsGraphType.MultipleChoiceGraph,
    },
  });
  useEffect(() => {
    form.register("include_bots_in_aggregates");
  }, [form]);

  const questionSubtypeDisplayMap: Record<
    string,
    { title: string; description: string }
  > = {
    binary: {
      title: t("binaryQuestionGroup"),
      description: t("binaryQuestionGroupDescription"),
    },
    numeric: {
      title: t("numericQuestionGroup"),
      description: t("numericQuestionGroupDescription"),
    },
    discrete: {
      title: t("discreteQuestionGroup"),
      description: t("discreteQuestionGroupDescription"),
    },
    date: {
      title: t("dateQuestionGroup"),
      description: t("dateQuestionGroupDescription"),
    },
  };

  const { title: formattedQuestionType, description: questionDescription } =
    questionSubtypeDisplayMap[subtype] || { title: subtype, description: "" };

  const updateSubQuestionAt = useCallback(
    (index: number, patch: Partial<SubQuestionDraft>) => {
      setSubQuestions((previous) =>
        previous.map((subQuestion, iterIndex) =>
          iterIndex === index ? { ...subQuestion, ...patch } : subQuestion
        )
      );
    },
    []
  );

  const onBulkEdit = (attrs: BulkBulkQuestionAttrs) => {
    setSubQuestions((previous) =>
      previous.map((subQuestion) => ({
        ...subQuestion,
        ...attrs,
      }))
    );
  };

  /**
   * Shifts an element in an array by a specified number of positions
   */
  const shiftArrayElement = <T,>(
    array: T[],
    index: number,
    shift: number
  ): T[] => {
    // Return original array if shift is not possible or zero
    if (
      shift === 0 ||
      (shift < 0 && index + shift < 0) ||
      (shift > 0 && index + shift >= array.length)
    ) {
      return [...array];
    }

    const newArray = [...array];
    const targetIndex = index + shift;

    // Remove the element and insert it at the target position
    const element = newArray[index];
    if (element !== undefined) {
      newArray.splice(index, 1);
      newArray.splice(targetIndex, 0, element);
    }

    return newArray;
  };

  useEffect(() => {
    if (shouldUseDraftValue) {
      const draft = getQuestionDraft(draftKey);
      if (draft) {
        setCategoriesList(draft.categories ?? []);
        setCurrentProject(
          !isNil(draft.default_project) &&
            isNil(tournament_id) &&
            isNil(community_id)
            ? ([...tournaments, siteMain].filter(
                (x) => x.id === draft.default_project
              )[0] as Tournament)
            : defaultProject
        );
        setSubQuestions(
          (draft.subQuestions ?? []).map(
            (sq: QuestionWithForecasts & { clientId?: string }) => ({
              ...sq,
              clientId: sq.clientId || crypto.randomUUID(),
            })
          )
        );
        setCollapsedSubQuestions(
          [...(draft.subQuestions ?? [])].map(() => true)
        );
        form.reset({
          ...draft,
          resolution_criteria: draft.resolution_criteria ?? "",
          fine_print: draft.fine_print ?? "",
        });
      }
      const timeout = setTimeout(() => {
        isDraftMounted.current = true;
      }, QUESTION_DRAFT_DEBOUNCE_TIME);
      return () => clearTimeout(timeout);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFormChange = useCallback(() => {
    if (shouldUseDraftValue) {
      const formData = form.getValues();
      saveQuestionDraft(draftKey, {
        ...formData,
        default_project: (formData.default_project ?? undefined) as
          | number
          | undefined,
        categories: categoriesList,
        subQuestions: subQuestions as unknown as QuestionWithForecasts[],
      });
    }
  }, [form, shouldUseDraftValue, categoriesList, subQuestions, draftKey]);

  const debouncedHandleFormChange = useDebouncedCallback(
    handleFormChange,
    QUESTION_DRAFT_DEBOUNCE_TIME
  );

  // update draft when form values changes
  useEffect(() => {
    const subscription = form.watch(() => {
      if (shouldUseDraftValue && isDraftMounted.current) {
        debouncedHandleFormChange();
      }
    });
    return () => subscription.unsubscribe();
  }, [form, shouldUseDraftValue, debouncedHandleFormChange]);

  // update draft when subquestions state changes
  useEffect(() => {
    if (shouldUseDraftValue && isDraftMounted.current) {
      debouncedHandleFormChange();
    }
  }, [form, shouldUseDraftValue, debouncedHandleFormChange, subQuestions]);

  const isManual =
    form.watch("subquestions_order") ===
    PostGroupOfQuestionsSubquestionsOrder.MANUAL;

  return (
    <main className="mb-4 mt-2 flex max-w-4xl flex-col justify-center self-center rounded-none bg-gray-0 px-4 py-4 pb-5 dark:bg-gray-0-dark md:m-8 md:mx-auto md:rounded-md md:px-8 md:pb-8 lg:m-12 lg:mx-auto">
      <BacktoCreate
        backText={t("create")}
        backHref="/questions/create"
        currentPage={formattedQuestionType}
      />
      <div className="text-sm text-gray-700 dark:text-gray-700-dark md:mt-1 md:text-base">
        {questionDescription}
      </div>
      <form
        onSubmit={async (e) => {
          if (!form.getValues("default_project")) {
            form.setValue(
              "default_project",
              community_id ? community_id : defaultProject.id
            );
          }
          // e.preventDefault(); // Good for debugging
          await form.handleSubmit(
            async (data) => {
              await submitQuestion(data);
            },
            async (e) => {
              console.log("Error: ", e);
            }
          )(e);
        }}
        className="mt-4 flex w-full flex-col gap-4 rounded"
      >
        <InputContainer
          labelText={t("longTitle")}
          explanation={t("longTitleExplanation")}
        >
          <Textarea
            {...form.register("title")}
            errors={form.formState.errors.title}
            defaultValue={post?.title}
            className="min-h-36 rounded border border-gray-500 p-5 text-xl font-normal dark:border-gray-500-dark dark:bg-blue-50-dark"
          />
        </InputContainer>
        <InputContainer
          labelText={t("shortTitle")}
          explanation={t("shortTitleExplanation")}
        >
          <Input
            {...form.register("short_title")}
            errors={form.formState.errors.short_title}
            defaultValue={post?.short_title}
            className={
              "rounded border border-gray-500 px-3 py-2 text-base dark:border-gray-500-dark dark:bg-blue-50-dark"
            }
          />
        </InputContainer>
        <InputContainer
          labelText={t("backgroundInformation")}
          isNativeFormControl={false}
          explanation={t("backgroundInfoExplanation")}
        >
          <MarkdownEditorField
            control={form.control}
            name={"description"}
            defaultValue={post?.group_of_questions?.description}
            errors={form.formState.errors.description}
          />
        </InputContainer>
        <InputContainer
          labelText={t("resolutionCriteria")}
          isNativeFormControl={false}
          explanation={t.rich("resolutionCriteriaExplanation", {
            markdown: (chunks) => <MarkdownText>{chunks}</MarkdownText>,
          })}
        >
          <MarkdownEditorField
            control={form.control}
            name={"resolution_criteria"}
            defaultValue={post?.group_of_questions?.resolution_criteria}
            errors={form.formState.errors.resolution_criteria}
            withCodeBlocks
          />
        </InputContainer>
        <InputContainer
          labelText={t("finePrint")}
          explanation={t("finePrintDescription")}
          isNativeFormControl={false}
        >
          <MarkdownEditorField
            control={form.control}
            name={"fine_print"}
            defaultValue={post?.group_of_questions?.fine_print}
            errors={form.formState.errors.fine_print}
            withCodeBlocks
          />
        </InputContainer>
        <InputContainer
          labelText={t("categories")}
          explanation={t("categoryPickerDescription")}
        >
          <CategoryPicker
            allCategories={allCategories}
            categories={categoriesList}
            onChange={(categories) => {
              setCategoriesList(categories);
            }}
          />
        </InputContainer>
        <InputContainer
          labelText={t("groupVariable")}
          explanation={t("groupVariableDescription")}
        >
          <Input
            {...form.register("group_variable")}
            errors={form.formState.errors.group_variable}
            defaultValue={post?.group_of_questions?.group_variable}
            className="w-full rounded border border-gray-500 px-3 py-2 text-base dark:border-gray-500-dark dark:bg-blue-50-dark"
          />
        </InputContainer>
        <div className="flex flex-col gap-4 rounded border bg-gray-200 p-4 dark:bg-gray-200-dark">
          <div className="-m-4 mb-0 flex items-center justify-between bg-gray-200/80 p-4 pb-0 backdrop-blur supports-[backdrop-filter]:bg-gray-200/60 dark:bg-gray-200-dark/80">
            <h4 className="m-0 capitalize">{t("subquestions")}</h4>
            <Button
              onClick={toggleAllSubQuestions}
              size="xs"
              variant="tertiary"
              className="ml-2"
            >
              {allExpanded ? t("collapseAll") : t("expandAll")}
            </Button>
          </div>
          <InputContainer
            labelText={t("groupSorting")}
            explanation={t("groupSortingDescription")}
          >
            <Select
              className="w-full rounded border border-gray-500 px-3 py-2 text-base dark:border-gray-500-dark dark:bg-blue-50-dark"
              options={[
                {
                  value: PostGroupOfQuestionsSubquestionsOrder.MANUAL,
                  label: t("manualSubquestionOrder"),
                },
                {
                  value: PostGroupOfQuestionsSubquestionsOrder.CP_ASC,
                  label: t("cpAscendingSubquestionOrder"),
                },
                {
                  value: PostGroupOfQuestionsSubquestionsOrder.CP_DESC,
                  label: t("cpDescendingSubquestionOrder"),
                },
              ]}
              {...form.register("subquestions_order")}
              defaultValue={
                post?.group_of_questions?.subquestions_order ??
                PostGroupOfQuestionsSubquestionsOrder.MANUAL
              }
            />
          </InputContainer>
          <InputContainer
            labelText={t("mainGraphType")}
            explanation={t("mainGraphTypeDescription")}
          >
            <Select
              className="w-full rounded border border-gray-500 px-3 py-2 text-base dark:border-gray-500-dark dark:bg-blue-50-dark"
              options={[
                {
                  value: GroupOfQuestionsGraphType.FanGraph,
                  label: t("fanGraph"),
                },
                {
                  value: GroupOfQuestionsGraphType.MultipleChoiceGraph,
                  label: t("toggledTimelines"),
                },
              ]}
              defaultValue={
                post?.group_of_questions?.graph_type ??
                GroupOfQuestionsGraphType.MultipleChoiceGraph
              }
              {...form.register("graph_type")}
            />
          </InputContainer>
          {subQuestions.map((subQuestion, index) => {
            return (
              <div
                key={subQuestion.clientId}
                className="flex w-full flex-col gap-4 rounded border bg-gray-0 p-4 dark:bg-gray-0-dark"
              >
                <InputContainer
                  labelText={
                    collapsedSubQuestions[index]
                      ? t("subquestionLabel")
                      : undefined
                  }
                  explanation={
                    collapsedSubQuestions[index]
                      ? t("subquestionLabelDescription")
                      : undefined
                  }
                >
                  <Input
                    onChange={(e) => {
                      updateSubQuestionAt(index, { label: e.target.value });
                    }}
                    className="rounded border border-gray-500 px-3 py-2 text-base dark:border-gray-500-dark dark:bg-blue-50-dark"
                    value={subQuestion?.label}
                  />
                </InputContainer>
                {collapsedSubQuestions[index] && (
                  <div className="flex w-full flex-col gap-4">
                    {(getSubQuestionType(subQuestion) ===
                      QuestionType.Numeric ||
                      getSubQuestionType(subQuestion) ===
                        QuestionType.Discrete) && (
                      <InputContainer
                        labelText={t("subquestionUnit")}
                        explanation={t("questionUnitDescription")}
                      >
                        <Input
                          onChange={(e) => {
                            updateSubQuestionAt(index, {
                              unit: e.target.value,
                            });
                          }}
                          className="rounded border border-gray-500 px-3 py-2 text-base dark:border-gray-500-dark dark:bg-blue-50-dark"
                          value={subQuestion?.unit ?? ""}
                        />
                      </InputContainer>
                    )}
                    <div className="flex flex-col gap-4 md:flex-row">
                      <InputContainer
                        labelText={t("closeTime")}
                        className="w-full"
                      >
                        <DatetimeUtc
                          className="rounded border border-gray-500 px-3 py-2 text-base dark:border-gray-500-dark dark:bg-blue-50-dark"
                          defaultValue={subQuestion.scheduled_close_time}
                          onChange={(value) => {
                            form.clearErrors(
                              `subQuestion-${index}-scheduled_close_time`
                            );
                            updateSubQuestionAt(index, {
                              scheduled_close_time: value,
                            });
                          }}
                          onError={(error) => {
                            form.setError(
                              `subQuestion-${index}-scheduled_close_time`,
                              {
                                type: "manual",
                                message: (error as { message: string }).message,
                              }
                            );
                          }}
                        />
                        <FormError
                          errors={
                            form.formState.errors[
                              `subQuestion-${index}-scheduled_close_time`
                            ]
                          }
                          name={`subQuestion-${index}-scheduled_close_time`}
                        />
                      </InputContainer>
                      <InputContainer
                        labelText={t("resolveTime")}
                        className="w-full"
                      >
                        <DatetimeUtc
                          className="rounded border border-gray-500 px-3 py-2 text-base dark:border-gray-500-dark dark:bg-blue-50-dark"
                          defaultValue={subQuestion.scheduled_resolve_time}
                          onChange={(value) => {
                            form.clearErrors(
                              `subQuestion-${index}-scheduled_resolve_time`
                            );
                            updateSubQuestionAt(index, {
                              scheduled_resolve_time: value,
                            });
                          }}
                          onError={(error) => {
                            form.setError(
                              `subQuestion-${index}-scheduled_resolve_time`,
                              {
                                type: "manual",
                                message: (error as { message: string }).message,
                              }
                            );
                          }}
                        />
                        <FormError
                          errors={
                            form.formState.errors[
                              `subQuestion-${index}-scheduled_resolve_time`
                            ]
                          }
                          name={`subQuestion-${index}-scheduled_resolve_time`}
                        />
                      </InputContainer>
                    </div>
                    <div className="flex flex-row gap-4">
                      <InputContainer
                        labelText={t("openTime")}
                        className="w-full"
                      >
                        <DatetimeUtc
                          className="rounded border border-gray-500 px-3 py-2 text-base dark:border-gray-500-dark dark:bg-blue-50-dark"
                          defaultValue={subQuestion.open_time}
                          onChange={(value) => {
                            updateSubQuestionAt(index, { open_time: value });
                          }}
                        />
                      </InputContainer>
                      <InputContainer
                        labelText={t("cpRevealTime")}
                        className="w-full"
                      >
                        <DatetimeUtc
                          className="rounded border border-gray-500 px-3 py-2 text-base dark:border-gray-500-dark dark:bg-blue-50-dark"
                          defaultValue={subQuestion.cp_reveal_time}
                          onChange={(value) => {
                            updateSubQuestionAt(index, {
                              cp_reveal_time: value,
                            });
                          }}
                        />
                      </InputContainer>
                    </div>
                    {ContinuousQuestionTypes.some(
                      (type) => type === getSubQuestionType(subQuestion)
                    ) && (
                      <NumericQuestionInput
                        draftKey={shouldUseDraftValue ? draftKey : undefined}
                        questionType={
                          getSubQuestionType(
                            subQuestion
                          ) as (typeof ContinuousQuestionTypes)[number]
                        }
                        defaultMin={subQuestion.scaling?.range_min ?? undefined}
                        defaultMax={subQuestion.scaling?.range_max ?? undefined}
                        defaultOpenLowerBound={subQuestion.open_lower_bound}
                        defaultOpenUpperBound={subQuestion.open_upper_bound}
                        defaultInboundOutcomeCount={
                          subQuestion.inbound_outcome_count ??
                          DefaultInboundOutcomeCount
                        }
                        defaultZeroPoint={subQuestion.scaling?.zero_point}
                        hasForecasts={
                          !!(subQuestion.has_forecasts && mode !== "create")
                        }
                        onChange={({
                          range_min,
                          range_max,
                          open_lower_bound,
                          open_upper_bound,
                          zero_point,
                          inbound_outcome_count,
                        }) => {
                          updateSubQuestionAt(index, {
                            open_lower_bound,
                            open_upper_bound,
                            inbound_outcome_count,
                            scaling: {
                              range_min,
                              range_max,
                              zero_point,
                            },
                          });
                        }}
                        control={form as unknown as UseFormReturn}
                        index={index}
                      />
                    )}
                  </div>
                )}

                <div className="flex justify-between">
                  <div className="flex flex-row gap-2">
                    <Button
                      size="sm"
                      variant="tertiary"
                      onClick={() => {
                        setCollapsedSubQuestions((previous) =>
                          previous.map((x, iter_index) =>
                            iter_index === index ? !x : x
                          )
                        );
                      }}
                    >
                      {collapsedSubQuestions[index] === false
                        ? t("expand")
                        : t("collapse")}
                    </Button>

                    <>
                      <Button
                        size="sm"
                        variant="tertiary"
                        disabled={!isManual || index === 0}
                        title={
                          isManual
                            ? undefined
                            : "Switch Group Sorting to Manual to reorder"
                        }
                        onClick={() => {
                          if (!isManual) return;
                          setSubQuestions((previous) =>
                            shiftArrayElement(previous, index, -1).map(
                              (q, idx) => ({
                                ...q,
                                group_rank: idx,
                              })
                            )
                          );
                          setCollapsedSubQuestions((previous) =>
                            shiftArrayElement(previous, index, -1)
                          );
                        }}
                      >
                        <FontAwesomeIcon icon={faChevronUp} />
                      </Button>

                      <Button
                        size="sm"
                        variant="tertiary"
                        disabled={
                          !isManual || index === subQuestions.length - 1
                        }
                        title={
                          isManual
                            ? undefined
                            : "Switch Group Sorting to Manual to reorder"
                        }
                        onClick={() => {
                          if (!isManual) return;
                          setSubQuestions((previous) =>
                            shiftArrayElement(previous, index, 1).map(
                              (q, idx) => ({
                                ...q,
                                group_rank: idx,
                              })
                            )
                          );
                          setCollapsedSubQuestions((previous) =>
                            shiftArrayElement(previous, index, 1)
                          );
                        }}
                      >
                        <FontAwesomeIcon icon={faChevronDown} />
                      </Button>
                    </>
                  </div>

                  <Button
                    size="md"
                    presentationType="icon"
                    variant="tertiary"
                    className="border-red-200 text-red-400 hover:border-red-400 active:border-red-600 active:bg-red-100/50 dark:border-red-400/50 dark:text-red-400 dark:hover:border-red-400 dark:active:border-red-300/75 dark:active:bg-red-400/15"
                    onClick={() => {
                      setSubQuestions((previous) =>
                        previous.filter((_, iter_index) => index !== iter_index)
                      );
                      setCollapsedSubQuestions((previous) =>
                        previous.filter((_, iter_index) => index !== iter_index)
                      );
                    }}
                  >
                    <FontAwesomeIcon icon={faTrash} />
                  </Button>
                </div>
              </div>
            );
          })}
          <div className="flex justify-between">
            <Button
              onClick={() => {
                if (subQuestions.length > 0) {
                  const last = subQuestions[subQuestions.length - 1];
                  const clone: SubQuestionDraft = {
                    ...last,
                    clientId: crypto.randomUUID(),
                    has_forecasts: false,
                    id: undefined,
                    label: "",
                    inbound_outcome_count:
                      last?.inbound_outcome_count ?? DefaultInboundOutcomeCount,
                  };

                  if (
                    getSubQuestionType(clone) === QuestionType.Discrete &&
                    clone.scaling &&
                    clone.inbound_outcome_count &&
                    typeof clone.scaling.range_min === "number" &&
                    typeof clone.scaling.range_max === "number" &&
                    clone.inbound_outcome_count > 2
                  ) {
                    const n = clone.inbound_outcome_count;
                    const cmin = clone.scaling.range_min;
                    const cmax = clone.scaling.range_max;

                    const stepC = (cmax - cmin) / (n - 1);
                    const emin2 = cmin - 0.5 * stepC;
                    const emax2 = cmax + 0.5 * stepC;

                    const stepE = (emax2 - emin2) / n;
                    const cmin2 = emin2 + 0.5 * stepE;
                    const cmax2 = emax2 - 0.5 * stepE;

                    const looksLikeCenters =
                      Math.abs(cmin2 - cmin) <= 1e-9 &&
                      Math.abs(cmax2 - cmax) <= 1e-9;

                    if (looksLikeCenters) {
                      const draft = getQuestionDraft(draftKey);
                      if (draft) {
                        const round10 = (x: number) =>
                          Math.round(1e10 * x) / 1e10;
                        clone.scaling = {
                          ...clone.scaling,
                          range_min: round10(emin2),
                          range_max: round10(emax2),
                        };
                      }
                    }
                  }

                  setSubQuestions((previous) => [...previous, clone]);
                } else {
                  if (subtype === QuestionType.Numeric) {
                    setSubQuestions((previous) => [
                      ...previous,
                      {
                        type: QuestionType.Numeric,
                        clientId: crypto.randomUUID(),
                        label: "",
                        scheduled_close_time:
                          form.getValues().scheduled_close_time,
                        scheduled_resolve_time:
                          form.getValues().scheduled_resolve_time,
                        scaling: {
                          range_min: null,
                          range_max: null,
                          zero_point: null,
                        },
                        open_lower_bound: null,
                        open_upper_bound: null,
                      },
                    ]);
                  } else if (subtype === QuestionType.Discrete) {
                    setSubQuestions((previous) => [
                      ...previous,
                      {
                        type: QuestionType.Discrete,
                        clientId: crypto.randomUUID(),
                        label: "",
                        scheduled_close_time:
                          form.getValues().scheduled_close_time,
                        scheduled_resolve_time:
                          form.getValues().scheduled_resolve_time,
                        scaling: {
                          range_min: null,
                          range_max: null,
                          zero_point: null,
                        },
                        open_lower_bound: null,
                        open_upper_bound: null,
                        inbound_outcome_count: DefaultInboundOutcomeCount,
                      },
                    ]);
                  } else if (subtype === QuestionType.Date) {
                    setSubQuestions((previous) => [
                      ...previous,
                      {
                        type: QuestionType.Date,
                        clientId: crypto.randomUUID(),
                        label: "",
                        scheduled_close_time:
                          form.getValues().scheduled_close_time,
                        scheduled_resolve_time:
                          form.getValues().scheduled_resolve_time,
                        scaling: {
                          range_min: null,
                          range_max: null,
                          zero_point: null,
                        },
                        open_lower_bound: null,
                        open_upper_bound: null,
                      },
                    ]);
                  } else {
                    setSubQuestions((previous) => [
                      ...previous,
                      {
                        type: QuestionType.Binary,
                        clientId: crypto.randomUUID(),
                        label: "",
                        scheduled_close_time:
                          form.getValues().scheduled_close_time,
                        scheduled_resolve_time:
                          form.getValues().scheduled_resolve_time,
                      },
                    ]);
                  }
                }
                setCollapsedSubQuestions((previous) => [...previous, true]);
              }}
              className="w-fit capitalize"
            >
              <FontAwesomeIcon icon={faPlus} />
              {t("newSubquestion")}
            </Button>
            <Button
              className="w-fit capitalize"
              onClick={() => setIsBulkModalOpen(true)}
              variant="link"
            >
              {t("bulkEdit")}
            </Button>
          </div>
        </div>

        <SectionToggle title="Advanced Options" defaultOpen={false}>
          <div className="mb-4 text-sm text-gray-700 dark:text-gray-700-dark md:mt-1 md:text-base">
            {t("advancedOptionsDescription")}
          </div>

          <div className="mb-6 flex w-full flex-col gap-4 md:flex-row">
            <InputContainer
              labelText={"Publish Time"}
              explanation={
                mode === "edit" ? (
                  <>
                    <span>{t("publishTimeDescription")} </span>
                    <span>{t("publishTimeLockedDescription")}</span>
                  </>
                ) : (
                  t("publishTimeDescription")
                )
              }
              className="w-full gap-2"
            >
              <DateInput
                control={form.control as unknown as Control<FieldValues>}
                name="published_at"
                defaultValue={isDuplicate ? undefined : post?.published_at}
                errors={form.formState.errors.published_at}
                disabled={mode === "edit"}
                className="w-full rounded border border-gray-500 px-3 py-2 text-base dark:border-gray-500-dark dark:bg-blue-50-dark"
              />
            </InputContainer>
          </div>

          {!community_id &&
            defaultProject.type !== TournamentType.Community && (
              <ProjectPickerInput
                tournaments={tournaments}
                siteMain={siteMain}
                currentProject={currentProject}
                onChange={(project) => {
                  form.setValue("default_project", project.id);
                  // Keep the picker in sync when Advanced Options remounts
                  setCurrentProject(project as Tournament);
                }}
              />
            )}

          {isAdminOrModerator && (
            <InputContainer
              labelText={t("includeBotsInAggregatesLabel")}
              explanation={t("includeBotsInAggregatesExplanation")}
              isNativeFormControl={false}
              className="mb-6"
            >
              <Checkbox
                label={t("includeBotsInAggregatesLabel")}
                checked={form.watch("include_bots_in_aggregates") ?? false}
                onChange={(checked) => {
                  form.setValue("include_bots_in_aggregates", checked, {
                    shouldDirty: true,
                    shouldTouch: true,
                    shouldValidate: true,
                  });
                }}
              />
            </InputContainer>
          )}
        </SectionToggle>

        <div className="flex-col">
          <div className="-mt-2 min-h-[32px] flex-col">
            {isLoading && <LoadingIndicator />}
            {!isLoading && (
              <FormErrorMessage
                errors={typeof error === "string" ? error : error?.digest}
              />
            )}
          </div>
          <Button
            type="submit"
            className="w-max capitalize"
            disabled={isLoading}
          >
            {mode === "create" ? t("createQuestion") : t("editQuestion")}
          </Button>
        </div>
        <GroupFormBulkModal
          isOpen={isBulkModalOpen}
          setIsOpen={setIsBulkModalOpen}
          onSubmit={onBulkEdit}
          fields={[
            "scheduled_close_time",
            "scheduled_resolve_time",
            "open_time",
            "cp_reveal_time",
          ]}
        />
      </form>
    </main>
  );
};

export default GroupForm;
