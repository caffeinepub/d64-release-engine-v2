import { create } from "zustand";
import type {
  CanonicalSymbolSnapshot,
  RawSymbolData,
  SymbolId,
} from "../types";

interface CanonicalStoreState {
  snapshots: Map<SymbolId, CanonicalSymbolSnapshot>;
  rawData: Map<SymbolId, RawSymbolData>;
  cycleId: number;
}

interface CanonicalStoreActions {
  setSnapshot: (snapshot: CanonicalSymbolSnapshot) => void;
  setRawData: (symbol: SymbolId, raw: RawSymbolData) => void;
  incrementCycle: () => void;
  getSnapshot: (symbol: SymbolId) => CanonicalSymbolSnapshot | undefined;
  getAllSnapshots: () => CanonicalSymbolSnapshot[];
  getReleaseSnapshots: () => CanonicalSymbolSnapshot[];
  getMacroSnapshots: () => CanonicalSymbolSnapshot[];
}

type CanonicalStore = CanonicalStoreState & CanonicalStoreActions;

export const useCanonicalStore = create<CanonicalStore>((set, get) => ({
  snapshots: new Map(),
  rawData: new Map(),
  cycleId: 0,

  setSnapshot: (snapshot) => {
    set((state) => {
      const next = new Map(state.snapshots);
      next.set(snapshot.symbol, snapshot);
      return { snapshots: next };
    });
  },

  setRawData: (symbol, raw) => {
    set((state) => {
      const next = new Map(state.rawData);
      next.set(symbol, raw);
      return { rawData: next };
    });
  },

  incrementCycle: () => {
    set((state) => ({ cycleId: state.cycleId + 1 }));
  },

  getSnapshot: (symbol) => {
    return get().snapshots.get(symbol);
  },

  getAllSnapshots: () => {
    return Array.from(get().snapshots.values());
  },

  getReleaseSnapshots: () => {
    return Array.from(get().snapshots.values()).filter(
      (s) => s.lane === "release",
    );
  },

  getMacroSnapshots: () => {
    return Array.from(get().snapshots.values()).filter(
      (s) => s.lane === "macro",
    );
  },
}));
