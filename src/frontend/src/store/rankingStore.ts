import { create } from "zustand";
import type { RankingState } from "../types";

interface RankingStoreActions {
  updateRanking: (state: RankingState) => void;
  invalidateRanking: (reason: string) => void;
}

type RankingStore = RankingState & RankingStoreActions;

const initialState: RankingState = {
  top5: [],
  pressureCandidates: [],
  lastRecomputeAt: 0,
  lastInvalidationReason: null,
  lastTop5ChangeAt: 0,
  isBoardLive: false,
  cycleId: 0,
};

export const useRankingStore = create<RankingStore>((set) => ({
  ...initialState,

  updateRanking: (rankingState) => {
    set({ ...rankingState });
  },

  invalidateRanking: (reason) => {
    set({
      isBoardLive: false,
      lastInvalidationReason: reason,
    });
  },
}));
