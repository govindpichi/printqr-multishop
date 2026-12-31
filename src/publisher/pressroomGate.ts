export type PrintScopeMode = "selected" | "all" | "except_omitted";

export interface ScopeOrderItem {
  id: string;
  omitted?: boolean;
}

export interface QueueHoldState {
  queueIds: string[];
  currentIndex: number;
  waitingForOperator: boolean;
}

export function resolveScopeOrderIds(
  items: ScopeOrderItem[],
  selectedIds: string[],
  mode: PrintScopeMode
): string[] {
  if (mode === "selected") {
    const selectedSet = new Set(selectedIds);
    return items.filter((item) => selectedSet.has(item.id)).map((item) => item.id);
  }
  if (mode === "except_omitted") {
    return items.filter((item) => !item.omitted).map((item) => item.id);
  }
  return items.map((item) => item.id);
}

export function createManualQueue(fileIds: string[]): QueueHoldState {
  return {
    queueIds: fileIds,
    currentIndex: 0,
    waitingForOperator: false,
  };
}

export function advanceQueueAfterConfirmedPrint(
  state: QueueHoldState,
  bridgeOk: boolean
): QueueHoldState {
  if (!bridgeOk) return state;
  const nextIndex = state.currentIndex + 1;
  if (nextIndex >= state.queueIds.length) {
    return { ...state, currentIndex: state.queueIds.length, waitingForOperator: false };
  }
  return {
    ...state,
    currentIndex: nextIndex,
    waitingForOperator: true,
  };
}

export function releaseOperatorHold(state: QueueHoldState): QueueHoldState {
  return { ...state, waitingForOperator: false };
}

export function formatTopCenterPageNumber(pageIndexZeroBased: number): string {
  return String(pageIndexZeroBased + 1);
}

export function canMarkJobPrinted(result: { ok?: boolean } | null | undefined): boolean {
  return result?.ok === true;
}
