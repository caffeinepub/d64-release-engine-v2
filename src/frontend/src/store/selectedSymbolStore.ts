import { create } from "zustand";
import type { RadarEvent, SelectedSymbolState, SymbolId } from "../types";

interface SelectedSymbolStoreActions {
  selectSymbol: (symbol: SymbolId) => void;
  clearSelection: () => void;
  activateFastPath: () => void;
  deactivateFastPath: () => void;
  recordFastPathEvent: (at: number) => void;
  addRadarEvent: (event: RadarEvent) => void;
  clearOldRadarEvents: (olderThanMs: number) => void;
}

type SelectedSymbolStore = SelectedSymbolState & {
  radarEvents: RadarEvent[];
} & SelectedSymbolStoreActions;

const MAX_RADAR_EVENTS = 200;

export const useSelectedSymbolStore = create<SelectedSymbolStore>((set) => ({
  selectedSymbol: null,
  fastPathActive: false,
  lastFastPathEventAt: null,
  radarEvents: [],

  selectSymbol: (symbol) => {
    set({
      selectedSymbol: symbol,
      fastPathActive: false,
      lastFastPathEventAt: null,
    });
  },

  clearSelection: () => {
    set({
      selectedSymbol: null,
      fastPathActive: false,
      lastFastPathEventAt: null,
    });
  },

  activateFastPath: () => {
    set({ fastPathActive: true });
  },

  deactivateFastPath: () => {
    set({ fastPathActive: false });
  },

  recordFastPathEvent: (at) => {
    set({ lastFastPathEventAt: at });
  },

  addRadarEvent: (event) => {
    set((state) => ({
      radarEvents: [event, ...state.radarEvents].slice(0, MAX_RADAR_EVENTS),
    }));
  },

  clearOldRadarEvents: (olderThanMs) => {
    const cutoff = Date.now() - olderThanMs;
    set((state) => ({
      radarEvents: state.radarEvents.filter((e) => e.timestamp > cutoff),
    }));
  },
}));
