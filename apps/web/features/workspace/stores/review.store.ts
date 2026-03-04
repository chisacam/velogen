import { create } from "zustand";
import { devtools } from "zustand/middleware";

import type { BlogReviewResult } from "@velogen/shared";

interface ReviewState {
  isReviewing: boolean;
  reviewResult: BlogReviewResult | null;
}

interface ReviewActions {
  setIsReviewing: (v: boolean) => void;
  setReviewResult: (result: BlogReviewResult | null) => void;
}

export const useReviewStore = create<ReviewState & ReviewActions>()(
  devtools(
    (set) => ({
      isReviewing: false,
      reviewResult: null,
      setIsReviewing: (v) => set({ isReviewing: v }),
      setReviewResult: (result) => set({ reviewResult: result })
    }),
    { name: "velogen/review" }
  )
);
