// Pure logic: no browser or Firebase imports, so `node --test` covers it.

export class ImportError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// One CSV line into cells. Fidelity quotes fields with commas; it does not split fields across lines.
function cells(line) {
  const out = [];
  let cur = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { out.push(cur.trim()); cur = ''; }
    else cur += c;
  }
  out.push(cur.trim());
  return out;
}

const money = (s) => Number((s || '').replace(/[$,+\s]/g, '')) || 0;
const isoDate = (s) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s || '');
  return m && `${m[3]}-${m[1]}-${m[2]}`;
};
const accountOf = (name) => (/roth/i.test(name || 'roth') ? 'roth' : 'other');

function kindOf(action, amount) {
  const a = action.toUpperCase();
  if (a.includes('DIVIDEND')) return 'dividend';
  if (a.includes('YOU BOUGHT') || a.includes('REINVESTMENT')) return 'buy';
  if (a.includes('YOU SOLD')) return 'sell';
  if (amount > 0 && /CONTR|TRANSFER|EFT|DEPOSIT/.test(a)) return 'added';
  if (amount < 0 && /DISTRIBUTION|TRANSFER|WITHDRAW/.test(a)) return 'withdrawal';
  return 'other';
}

// Returns { type: 'activity', entries } or { type: 'positions', positions }. Only whitelisted
// fields are copied, so the account number and descriptions never leave this function.
export function parseFidelityCsv(text) {
  const lines = String(text || '').split(/\r?\n/);
  const at = lines.findIndex((l) => {
    const h = cells(l);
    return h.includes('Run Date') || (h.includes('Symbol') && h.includes('Current Value'));
  });
  if (at < 0) throw new ImportError('not-fidelity', 'This is not a Fidelity activity or positions file.');
  const head = cells(lines[at]);
  const col = (row, name) => row[head.indexOf(name)];
  const rows = lines.slice(at + 1).map(cells);

  if (head.includes('Run Date')) {
    const seen = new Map();
    const entries = [];
    for (const row of rows) {
      const date = isoDate(col(row, 'Run Date'));
      if (!date) continue; // blank lines and the disclaimer footer
      const signed = money(col(row, 'Amount ($)'));
      const account = accountOf(col(row, 'Account'));
      const kind = kindOf(col(row, 'Action') || '', signed);
      const symbol = (col(row, 'Symbol') || '').replace(/\*/g, '');
      const amount = Math.abs(signed);
      const base = [date, account, kind, symbol || '-', Math.round(amount * 100)].join('_');
      const n = (seen.get(base) || 0) + 1; // identical rows on one day stay separate
      seen.set(base, n);
      const shares = Math.abs(money(col(row, 'Quantity')));
      entries.push({ key: `${base}_${n}`, date, account, kind, symbol, amount, shares, source: 'csv' });
    }
    return { type: 'activity', entries };
  }

  const positions = [];
  for (const row of rows) {
    const symbol = (col(row, 'Symbol') || '').replace(/\*/g, '');
    if (!symbol) continue;
    positions.push({
      symbol, account: accountOf(col(row, 'Account Name')),
      shares: money(col(row, 'Quantity')), value: money(col(row, 'Current Value')),
    });
  }
  return { type: 'positions', positions };
}

// Monthly compounding; with `raise`, the monthly add grows by `raise` at the start of each new year.
// Returns the balance at the end of each month.
export function project({ balance, monthly, growth, months, raise = 0 }) {
  const r = growth / 12;
  const out = [];
  let b = balance, m = monthly;
  for (let mo = 1; mo <= months; mo++) {
    if (raise && mo % 12 === 1 && mo > 1) m += raise;
    b = b * (1 + r) + m;
    out.push(Math.round(b));
  }
  return out;
}

const monthIndex = (ym) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;

export function summarize({ entries, positions, plan, today }) {
  const now = monthIndex(today);
  const year = today.slice(0, 4);
  const lastBalance = (acct) => entries.filter((e) => e.account === acct && e.kind === 'balance')
    .sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.amount || 0;
  const rothPos = positions.filter((p) => p.account === 'roth');
  const roth = rothPos.reduce((s, p) => s + p.value, 0) || lastBalance('roth'); // no CSV: use the balance typed by hand
  const work = lastBalance('work');
  const total = Math.round((roth + work) * 100) / 100;

  const addedByMonth = Array(12).fill(0);
  for (const e of entries) {
    if (e.kind === 'added' && e.date.startsWith(year)) addedByMonth[Number(e.date.slice(5, 7)) - 1] += e.amount;
  }
  const rothAdded = entries.filter((e) => e.account === 'roth' && e.kind === 'added');

  const retireAt = monthIndex(plan.birthMonth) + plan.retireAge * 12;
  const monthsLeft = Math.max(0, retireAt - now);
  const sinceStart = Math.max(0, now - monthIndex(plan.startMonth));
  const planLine = sinceStart ? project({ balance: plan.startBalance || 0, monthly: plan.monthly, growth: plan.growth, months: sinceStart }).at(-1) : plan.startBalance || 0;

  const flat = monthsLeft ? project({ balance: total, monthly: plan.monthly, growth: plan.growth, months: monthsLeft }) : [total];
  const raised = monthsLeft ? project({ balance: total, monthly: plan.monthly, growth: plan.growth, months: monthsLeft, raise: 50 }) : [total];

  const mix = Object.entries(plan.mix).map(([symbol, target]) => {
    const value = rothPos.find((p) => p.symbol === symbol)?.value || 0;
    return { symbol, target, value, pct: roth ? value / roth : 0 };
  });
  const firstRoth = rothAdded.map((e) => e.date).sort()[0];
  // Monthly add that reaches the $500-a-month balance by the retire date (annuity formula).
  const target500 = (500 * 12) / plan.draw;
  const r = plan.growth / 12, g = (1 + r) ** monthsLeft;
  const needFor500 = monthsLeft ? Math.max(0, Math.ceil(((target500 - total * g) * r) / (g - 1))) : 0;

  return {
    total, roth, work, addedByMonth,
    addedThisYear: addedByMonth.reduce((s, v) => s + v, 0),
    rothGrowth: Math.round((roth - rothAdded.reduce((s, e) => s + e.amount, 0)) * 100) / 100,
    goalPct: total / plan.goal,
    monthsLeft,
    ageNow: Math.floor((now - monthIndex(plan.birthMonth)) / 12),
    target500, needFor500,
    onTrack: total >= planLine,
    planLine,
    flat, raised,
    incomeFlat: Math.round((flat.at(-1) * plan.draw) / 12),
    incomeRaised: Math.round((raised.at(-1) * plan.draw) / 12),
    mix,
    rebalance: roth > 0 && mix.some((m) => Math.abs(m.pct - m.target) >= 0.05),
    funBucketOpen: roth >= plan.funBucketAt,
    rothClockEnds: firstRoth ? `${Number(firstRoth.slice(0, 4)) + 5}-01` : null,
  };
}
