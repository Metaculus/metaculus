"use client";

import {
  createContext,
  FC,
  PropsWithChildren,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

import { WorldArea, WorldQuestion } from "../data/questions";

export type JumpTarget = { area: WorldArea; questionId: string };

type QuestionJumpContextValue = {
  jumpTarget: JumpTarget | null;
  jumpToQuestion: (question: WorldQuestion) => void;
};

const QuestionJumpContext = createContext<QuestionJumpContextValue | null>(
  null
);

// Carries a pick made in the hero timeline down to that question's area.
export const QuestionJumpProvider: FC<PropsWithChildren> = ({ children }) => {
  const [jumpTarget, setJumpTarget] = useState<JumpTarget | null>(null);

  const jumpToQuestion = useCallback(
    (question: WorldQuestion) =>
      setJumpTarget({ area: question.area, questionId: question.id }),
    []
  );

  const value = useMemo(
    () => ({ jumpTarget, jumpToQuestion }),
    [jumpTarget, jumpToQuestion]
  );

  return (
    <QuestionJumpContext.Provider value={value}>
      {children}
    </QuestionJumpContext.Provider>
  );
};

export const useQuestionJump = () => {
  const context = useContext(QuestionJumpContext);
  if (!context) {
    throw new Error("useQuestionJump must be used within QuestionJumpProvider");
  }
  return context;
};
