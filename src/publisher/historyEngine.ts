export interface HistoryState<T> {
  past: T[];
  present: T;
  future: T[];
  maxDepth: number;
}

export function createHistory<T>(initial: T, maxDepth = 60): HistoryState<T> {
  return { past: [], present: initial, future: [], maxDepth };
}

export function pushHistory<T>(state: HistoryState<T>, next: T): HistoryState<T> {
  const past = [...state.past, state.present];
  if (past.length > state.maxDepth) {
    past.shift();
  }
  return { past, present: next, future: [], maxDepth: state.maxDepth };
}

export function undoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  const past = state.past.slice(0, -1);
  return { past, present: previous, future: [state.present, ...state.future], maxDepth: state.maxDepth };
}

export function redoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  if (state.future.length === 0) return state;
  const next = state.future[0];
  const future = state.future.slice(1);
  return { past: [...state.past, state.present], present: next, future, maxDepth: state.maxDepth };
}
