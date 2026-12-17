// Sample data for `?demo` (dashboard) and `?demo=empty` (first run). Fake numbers only.
export const DEMO_TODAY = '2026-11-08';

export const DEMO_PLAN = {
  birthMonth: '1970-07', retireAge: 66, goal: 52000, monthly: 230, growth: 0.06, draw: 0.04,
  mix: { FSKAX: 0.45, FTIHX: 0.15, FXNAX: 0.4 }, funBucketAt: 5000, startMonth: '2026-11', startBalance: 9842,
};

const added = (date, account, amount, source = 'csv') =>
  ({ key: `${date}_${account}_added_-_${amount * 100}_1`, date, account, kind: 'added', symbol: '', amount, shares: 0, source });
const buy = (date, symbol, amount) =>
  ({ key: `${date}_roth_buy_${symbol}_${Math.round(amount * 100)}_1`, date, account: 'roth', kind: 'buy', symbol, amount, shares: 0, source: 'csv' });

const DEMO_ENTRIES = [
  added('2026-01-15', 'work', 230, 'manual'), added('2026-02-15', 'work', 230, 'manual'), added('2026-04-15', 'work', 230, 'manual'),
  ...[['03', 100], ['05', 230], ['06', 230], ['07', 180], ['08', 230], ['09', 230], ['10', 230]]
    .map(([m, a]) => added(`2026-${m}-30`, 'roth', a, m === '07' ? 'manual' : 'csv')),
  { key: '2026-09-30_roth_dividend_FXNAX_412_1', date: '2026-09-30', account: 'roth', kind: 'dividend', symbol: 'FXNAX', amount: 4.12, shares: 0, source: 'csv' },
  buy('2026-10-31', 'FSKAX', 103.5), buy('2026-10-31', 'FXNAX', 92), buy('2026-10-31', 'FTIHX', 34.5),
  { key: 'manual_work_2026-10-31', date: '2026-10-31', account: 'work', kind: 'balance', symbol: '', amount: 8214, shares: 0, source: 'manual' },
];

const DEMO_POSITIONS = [
  { symbol: 'FSKAX', account: 'roth', shares: 4.31, value: 765 },
  { symbol: 'FTIHX', account: 'roth', shares: 13.62, value: 228 },
  { symbol: 'FXNAX', account: 'roth', shares: 63.86, value: 635 },
];

// Same interface as the Firebase store: subscribe, addEntries, setPositions.
export function demoStore(mode) {
  const state = { entries: mode === 'empty' ? [] : [...DEMO_ENTRIES], positions: mode === 'empty' ? [] : [...DEMO_POSITIONS], plan: DEMO_PLAN };
  const subs = new Set();
  const emit = () => subs.forEach((cb) => cb({ ...state }));
  return {
    today: DEMO_TODAY,
    subscribe(cb) { subs.add(cb); cb({ ...state }); return () => subs.delete(cb); },
    async addEntries(list) {
      const byKey = new Map(state.entries.map((e) => [e.key, e]));
      list.forEach((e) => byKey.set(e.key, e));
      state.entries = [...byKey.values()];
      emit();
    },
    async setPositions(list) { state.positions = list; emit(); },
    async setPlan(p) { state.plan = { ...state.plan, ...p }; emit(); },
    async invite() { return 'DEMO42'; },
    async makeInvite() { return 'DEMO42'; },
  };
}
