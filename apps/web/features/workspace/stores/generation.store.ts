import { create } from "zustand";
import { devtools } from "zustand/middleware";

import type { GenerationClarificationAnswer, GenerationClarificationResponse } from "@velogen/shared";

import type { GenerationConversationTurn, GenerationMode } from "../types";

interface GenerationState {
  isGenerating: boolean;
  isGeneratingImages: boolean;
  autoGenerateImages: boolean;
  generateMode: GenerationMode;
  userInstruction: string;
  clarification: GenerationClarificationResponse | null;
  clarificationAnswers: GenerationClarificationAnswer[];
  clarificationConversation: GenerationConversationTurn[];
  clarificationConversationByThread: Record<string, GenerationConversationTurn[]>;
  activeConversationThreadKey: string;
  generationStage: string;
}

interface GenerationActions {
  setIsGenerating: (v: boolean) => void;
  setIsGeneratingImages: (v: boolean) => void;
  setAutoGenerateImages: (v: boolean) => void;
  setGenerateMode: (mode: GenerationMode) => void;
  setUserInstruction: (v: string) => void;
  setClarification: (
    v:
      | GenerationClarificationResponse
      | null
      | ((prev: GenerationClarificationResponse | null) => GenerationClarificationResponse | null)
  ) => void;
  setClarificationAnswers: (
    v:
      | GenerationClarificationAnswer[]
      | ((prev: GenerationClarificationAnswer[]) => GenerationClarificationAnswer[])
  ) => void;
  setClarificationConversation: (v: GenerationConversationTurn[]) => void;
  setClarificationConversationByThread: (
    updater:
      | Record<string, GenerationConversationTurn[]>
      | ((
          prev: Record<string, GenerationConversationTurn[]>
        ) => Record<string, GenerationConversationTurn[]>)
  ) => void;
  setActiveConversationThreadKey: (key: string) => void;
  setGenerationStage: (stage: string) => void;
}

export const useGenerationStore = create<GenerationState & GenerationActions>()(
  devtools(
    (set) => ({
      isGenerating: false,
      isGeneratingImages: false,
      autoGenerateImages: false,
      generateMode: "new",
      userInstruction: "",
      clarification: null,
      clarificationAnswers: [],
      clarificationConversation: [],
      clarificationConversationByThread: {},
      activeConversationThreadKey: "",
      generationStage: "",
      setIsGenerating: (v) => set({ isGenerating: v }),
      setIsGeneratingImages: (v) => set({ isGeneratingImages: v }),
      setAutoGenerateImages: (v) => set({ autoGenerateImages: v }),
      setGenerateMode: (mode) => set({ generateMode: mode }),
      setUserInstruction: (v) => set({ userInstruction: v }),
      setClarification: (v) =>
        set((state) => ({
          clarification: typeof v === "function" ? v(state.clarification) : v
        })),
      setClarificationAnswers: (v) =>
        set((state) => ({
          clarificationAnswers:
            typeof v === "function" ? v(state.clarificationAnswers) : v
        })),
      setClarificationConversation: (v) => set({ clarificationConversation: v }),
      setClarificationConversationByThread: (updater) =>
        set((state) => ({
          clarificationConversationByThread:
            typeof updater === "function"
              ? updater(state.clarificationConversationByThread)
              : updater
        })),
      setActiveConversationThreadKey: (key) => set({ activeConversationThreadKey: key }),
      setGenerationStage: (stage) => set({ generationStage: stage })
    }),
    { name: "velogen/generation" }
  )
);
