export type SpreadMode = 'single' | 'dual';

export function buildSpreads<T>(items: T[], mode: SpreadMode): T[][] {
  if (mode === 'single') return items.map((item) => [item]);
  const spreads: T[][] = [];
  for (let i = 0; i < items.length; i += 2) {
    spreads.push(items.slice(i, i + 2));
  }
  return spreads;
}
