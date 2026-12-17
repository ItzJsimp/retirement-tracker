import { parseFidelityCsv, summarize } from './core.js';

const $ = (sel) => document.querySelector(sel);
const app = $('#app');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const usd = (n, d = 0) => `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const shortDate = (iso) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
const chevron = '<svg class="ic" viewBox="0 0 24 24" style="width:18px"><path d="m9 18 6-6-6-6"/></svg>';
const upload = '<svg class="ic" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/></svg>';
const back = '<a class="back" href="#/"><svg class="ic" viewBox="0 0 24 24"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>Home</a>';
const head = (label, more = '') => `<div class="row between"><span class="label">${label}</span>${more}</div>`;
const details = `<span class="det">Details${chevron}</span>`;
const KIND_LABEL = { added: 'Money added', buy: 'Bought', sell: 'Sold', dividend: 'Dividend', balance: 'New balance', withdrawal: 'Took out', other: 'Other' };
const ACCOUNT_LABEL = { roth: 'Roth', work: 'Work IRA', other: 'Other' };

let store, today, data = { entries: [], positions: [], plan: null };

// ---------- screens ----------

function firstRun() {
  return `
  <h1 class="serif">Retirement Plan</h1>
  <p class="muted" style="font-size:15px;margin-top:4px">No accounts yet.</p>
  <div class="grid two">
    <section class="card">
      <svg class="ic" viewBox="0 0 24 24" style="width:36px;height:36px;color:var(--green)"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M12 18v-6"/><path d="m9 15 3-3 3 3"/></svg>
      <h2 class="serif" style="font-size:30px;margin-top:12px">Start with what you have</h2>
      <p class="muted" style="font-size:16px;margin-top:8px">Type your balance from the Fidelity app. The tracker then shows the balance, the monthly adds and the path to age ${data.plan.retireAge}.</p>
      <div class="stack"><button class="btn primary" data-manual>Type my balance</button><button class="btn" data-pick>${upload}Import Fidelity CSV (optional)</button></div>
      <p style="margin-top:14px"><a class="link" href="#/find">Where is my money?</a> &middot; <a class="link" href="#/settings">Settings</a></p>
    </section>
    <section class="card">
      <p style="font-weight:600">How to get the file (about 2 minutes)</p>
      <div style="display:grid;gap:14px;margin-top:14px">
        <div class="step"><span>1</span><div>Open fidelity.com, then <strong>Accounts</strong>.</div></div>
        <div class="step"><span>2</span><div>Open <strong>Activity &amp; Orders</strong> and pick the dates. For balances, open <strong>Positions</strong>.</div></div>
        <div class="step"><span>3</span><div>Choose <strong>Download</strong>. Fidelity saves a .csv file.</div></div>
        <div class="step"><span>4</span><div>Choose <strong>Import Fidelity CSV</strong> here and pick that file.</div></div>
      </div>
    </section>
  </div>`;
}

function barChart(s, plan) {
  const n = Number(today.slice(5, 7)) - 1; // months before the current one
  if (!n) return '<p class="muted" style="margin-top:10px">No full month yet this year.</p>';
  const first = s.addedByMonth.findIndex((v) => v > 0); // months before the first add are not "short"
  const max = Math.max(plan.monthly, ...s.addedByMonth.slice(0, n));
  const step = 294 / n, w = Math.min(36, step * 0.7);
  const bars = s.addedByMonth.slice(0, n).map((v, i) => {
    const h = (v / max) * 124, x = 40 + i * step;
    const fill = v < plan.monthly && first >= 0 && i >= first ? '#B7791F' : '#1F6F4A';
    return `<rect x="${x.toFixed(1)}" y="${(140 - h).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="${fill}"><title>${MONTH_NAMES[i]}: ${usd(v)}</title></rect>
      <text x="${(x + w / 2).toFixed(1)}" y="158" text-anchor="middle">${MONTHS[i]}</text>`;
  }).join('');
  const short = s.addedByMonth.slice(0, n).map((v, i) => [i, v]).filter(([i, v]) => first >= 0 && i >= first && v < plan.monthly);
  return `<svg class="chart" viewBox="0 0 334 163" role="img" aria-label="Money added each month this year">
      <g stroke="#E6E3DC"><line x1="36" y1="16" x2="334" y2="16"/><line x1="36" y1="140" x2="334" y2="140"/></g>
      <g font-family="Public Sans" font-size="11" fill="#6B6A66" text-anchor="end"><text x="30" y="20">${usd(max)}</text><text x="30" y="144">$0</text></g>
      <g font-family="Public Sans" font-size="11" fill="#6B6A66">${bars}</g></svg>
    <p class="muted" style="font-size:14px;margin-top:8px">${short.length
      ? `<span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:#B7791F;margin-right:6px"></span>Under the ${usd(plan.monthly)} plan: ${short.map(([i, v]) => `${MONTH_NAMES[i]} ${usd(v)}`).join(', ')}`
      : `Every month met the ${usd(plan.monthly)} plan.`}</p>`;
}

function mixBars(s) {
  return s.mix.map((m) => `<div><div class="row between"><strong>${esc(m.symbol)}</strong><span class="num">${Math.round(m.pct * 100)}% <span class="muted">/ ${Math.round(m.target * 100)}%</span></span></div>
    <div class="bar"><i style="width:${Math.min(100, m.pct * 100)}%"></i><b style="left:${m.target * 100}%"></b></div></div>`).join('');
}

function activityLine(e) {
  const what = `${ACCOUNT_LABEL[e.account] || ''}: ${KIND_LABEL[e.kind] || e.kind}${e.symbol ? ` ${esc(e.symbol)}` : ''}`;
  return `<div class="line"><span>${shortDate(e.date)} <span class="muted">${what}</span></span><span>${usd(e.amount, 2)}</span></div>`;
}

function dashboard(s, plan) {
  const lastMonth = Number(today.slice(5, 7)) - 2;
  const addedLast = lastMonth >= 0 ? s.addedByMonth[lastMonth] : 0;
  const yrs = Math.floor(s.monthsLeft / 12), mos = s.monthsLeft % 12;
  const recent = [...data.entries].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
  const lastImport = [...data.entries].filter((e) => e.source === 'csv').map((e) => e.date).sort().at(-1);
  return `
  <header class="top">
    <div><h1 class="serif">Retirement Plan</h1>
      <p class="muted" style="font-size:15px;margin-top:4px">${lastImport ? `Newest Fidelity row: ${shortDate(lastImport)}.` : 'No Fidelity import yet.'}</p></div>
    <div class="actions"><button class="btn primary" data-pick>${upload}Import CSV</button><button class="btn" data-manual>Add by hand</button></div>
  </header>
  <div class="grid two">
    <a class="card" href="#/goal">
      ${head('Total saved', details)}
      <div class="serif big num">${usd(s.total)}</div>
      <p class="muted" style="font-size:15px;margin-top:6px">${[lastMonth >= 0 ? `+${usd(addedLast)} added in ${MONTH_NAMES[lastMonth]}` : '', s.roth ? `${s.rothGrowth >= 0 ? '+' : '-'}${usd(Math.abs(s.rothGrowth))} Roth growth so far` : ''].filter(Boolean).join(', ')}</p>
      <span class="pill${s.onTrack ? '' : ' warn'}" style="margin-top:12px" title="On track means the balance is at or above the plan line for this month.">${s.onTrack ? 'On track: above plan line' : 'Below plan line this month'}</span>
      <p style="font-size:15px;margin-top:14px"><strong>${Math.round(s.goalPct * 100)}%</strong> of the ${usd(plan.goal)} goal by age ${plan.retireAge}</p>
      <div class="bar" style="height:12px"><i style="width:${Math.min(100, s.goalPct * 100)}%"></i></div>
      <p class="muted" style="font-size:14px;margin-top:6px">${yrs} years, ${mos} months left</p>
    </a>
    <a class="card" href="#/goal">
      ${head(`Income at ${plan.retireAge} (estimate)`, details)}
      <div class="serif mid num">${usd(s.incomeFlat)}<span class="muted" style="font-size:20px"> / month</span></div>
      <p class="muted" style="font-size:15px;margin-top:6px">From savings, on top of Social Security. Assumes ${plan.growth * 100}% growth and a ${plan.draw * 100}% yearly draw.</p>
      <div class="row" style="gap:10px;margin-top:14px;padding-top:14px;border-top:1px solid var(--rule);font-size:15px;align-items:flex-start">
        <svg class="ic" viewBox="0 0 24 24" style="color:var(--green);margin-top:2px"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></svg>
        <span>Add <strong>$50 more a month</strong> at each yearly raise: about ${usd(s.incomeRaised)} a month</span></div>
    </a>
  </div>
  <div class="grid two">
    <a class="card" href="#/roth">${head(`Money added, ${today.slice(0, 4)}`, details)}
      <p class="muted" style="font-size:15px;margin-top:2px">${usd(s.addedThisYear)} this year</p>${barChart(s, plan)}</a>
    <a class="card" href="#/mix">${head('Mix vs plan', details)}
      <span class="pill${s.rebalance ? ' warn' : ''}" style="margin-top:10px">${!s.roth ? 'Import a positions file to see the mix' : s.rebalance ? 'Rebalance at next check' : 'No rebalance needed'}</span>
      <div style="display:grid;gap:16px;margin-top:14px;font-size:16px">${mixBars(s)}</div>
      <p class="muted" style="font-size:14px;margin-top:12px">Black line = plan. Rebalance when a fund is 5 points off.</p></a>
  </div>
  <div class="grid two">
    <section class="card">${head('Accounts')}
      <div style="margin-top:4px">
        <div class="line"><span><strong>Work IRA</strong><br><span class="muted" style="font-size:14px">Typed in by hand</span></span><span>${usd(s.work)}</span></div>
        <a class="line" href="#/roth" style="color:inherit;text-decoration:none;min-height:56px"><span><strong>Roth IRA</strong><br><span class="muted" style="font-size:14px">Fidelity, 3-fund mix</span></span><span class="row" style="gap:2px">${usd(s.roth)}<span style="color:var(--green)">${chevron}</span></span></a>
      </div>
      <div class="note"><svg class="ic" viewBox="0 0 24 24" style="width:18px"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>${s.funBucketOpen ? 'Fun bucket is open: up to 5% for your own picks' : `Fun bucket opens at ${usd(plan.funBucketAt)} in the Roth IRA`}</div>
    </section>
    <a class="card" href="#/roth">${head('Recent activity', details)}
      <div style="margin-top:4px">${recent.map(activityLine).join('') || '<p class="muted">Nothing yet.</p>'}</div></a>
  </div>
  <p class="foot"><a class="link" href="#/settings">Settings</a> &middot; <a class="link" href="#/find">Where is my money?</a></p>
  <p class="muted foot">Estimates are not a promise of returns.</p>`;
}

function projectionChart(s, plan) {
  const years = Math.ceil(s.monthsLeft / 12);
  const pick = (arr) => [s.total, ...Array.from({ length: years }, (_, y) => arr[Math.min(arr.length, (y + 1) * 12) - 1])];
  const flat = pick(s.flat), raised = pick(s.raised);
  const top = Math.ceil(Math.max(plan.goal, ...raised) / 20000) * 20000;
  const x = (i) => 44 + (i * 272) / Math.max(1, years), y = (v) => 190 - (v / top) * 174;
  const line = (arr, color) => `<polyline fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" points="${arr.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/>`;
  const dot = (arr, color, label) => `<circle cx="${x(years).toFixed(1)}" cy="${y(arr.at(-1)).toFixed(1)}" r="5" fill="${color}" stroke="#fff" stroke-width="2"><title>Age ${plan.retireAge}, ${label}: ${usd(arr.at(-1))}</title></circle>`;
  const ticks = [0, Math.round(years / 3), Math.round((2 * years) / 3), years];
  return `<svg class="chart" viewBox="0 0 334 220" role="img" aria-label="Projected balance until age ${plan.retireAge} for two saving plans">
    <g stroke="#E6E3DC"><line x1="44" y1="16" x2="324" y2="16"/><line x1="44" y1="103" x2="324" y2="103"/><line x1="44" y1="190" x2="324" y2="190"/></g>
    <g font-family="Public Sans" font-size="11" fill="#6B6A66" text-anchor="end"><text x="38" y="20">${usd(top / 1000)}k</text><text x="38" y="107">${usd(top / 2000)}k</text><text x="38" y="194">$0</text></g>
    <line x1="44" y1="${y(plan.goal).toFixed(1)}" x2="324" y2="${y(plan.goal).toFixed(1)}" stroke="#17181A" stroke-width="1.5" stroke-dasharray="5 4"/>
    ${line(raised, '#2F5DA8')}${line(flat, '#1A7F4E')}${dot(raised, '#2F5DA8', 'yearly raises')}${dot(flat, '#1A7F4E', 'plan')}
    <g font-family="Public Sans" font-size="11" fill="#6B6A66" text-anchor="middle">${ticks.map((t) => `<text x="${x(t).toFixed(1)}" y="210">${s.ageNow + t}</text>`).join('')}</g></svg>`;
}

function goal(s, plan) {
  return `${back}
  <h1 class="serif" style="margin-top:4px">Goal and projection</h1>
  <p class="muted" style="font-size:16px;margin-top:6px">Where the plan lands at age ${plan.retireAge}, if growth averages ${plan.growth * 100}% a year.</p>
  <section class="card" style="margin-top:14px">${head('Projected balance')}
    <div style="display:flex;flex-wrap:wrap;gap:4px 20px;margin-top:10px;font-size:14px">
      <span><span class="key" style="background:#1A7F4E"></span>Plan: ${usd(plan.monthly)} a month</span>
      <span><span class="key" style="background:#2F5DA8"></span>Raise $50 every year</span>
      <span><span class="key" style="height:0;border-top:2px dashed #17181A"></span>Goal ${usd(plan.goal)}</span></div>
    ${projectionChart(s, plan)}
    <p class="muted" style="font-size:14px;margin-top:6px">Age along the bottom. Tap a dot for its value. This line is an average, not a promise.</p></section>
  <div class="grid three">
    <section class="card"><span class="label"><span class="key" style="background:#1A7F4E"></span>Plan at ${plan.retireAge}</span><div class="serif num" style="font-size:36px;margin-top:6px">${usd(s.flat.at(-1))}</div><p class="muted" style="font-size:16px">About <strong style="color:var(--ink)">${usd(s.incomeFlat)} a month</strong> at a ${plan.draw * 100}% draw</p></section>
    <section class="card"><span class="label"><span class="key" style="background:#2F5DA8"></span>With yearly raises</span><div class="serif num" style="font-size:36px;margin-top:6px">${usd(s.raised.at(-1))}</div><p class="muted" style="font-size:16px">About <strong style="color:var(--ink)">${usd(s.incomeRaised)} a month</strong>. Ends at ${usd(plan.monthly + 50 * Math.floor((s.monthsLeft - 1) / 12))} a month added.</p></section>
    <section class="card" style="background:var(--amber-soft);border-color:#F0DDBD"><span class="label" style="color:var(--amber-text)">For $500 a month</span><div class="serif num" style="font-size:36px;margin-top:6px">${usd(s.target500)}</div><p style="font-size:16px;color:var(--amber-text)">Needs about <strong>${usd(s.needFor500)} a month</strong> from now. Social Security fills the rest.</p></section>
  </div>`;
}

const FUNDS = {
  FSKAX: { name: 'US stocks', title: 'The growth engine', text: 'A small piece of about 4,000 US companies. Grows the most, drops the most.', stock: true },
  FTIHX: { name: 'World stocks', title: 'The spread-out bet', text: 'Companies outside the US. Helps when the US has a bad stretch.', stock: true },
  FXNAX: { name: 'Bonds', title: 'The shock absorber', text: 'Loans to the US government and big companies. Falls less in a crash.', stock: false },
};

function mix(s) {
  const stocks = s.mix.filter((m) => FUNDS[m.symbol]?.stock).reduce((t, m) => t + m.value, 0);
  const drop = stocks * 0.3;
  return `${back}
  <h1 class="serif" style="margin-top:4px">Mix and rebalance</h1>
  <p class="muted" style="font-size:16px;margin-top:6px">What each fund does, and when to move money.</p>
  <span class="pill${s.rebalance ? ' warn' : ''}" style="margin-top:12px">${!s.roth ? 'Import a positions file to see the mix' : s.rebalance ? 'Rebalance at next check' : 'No rebalance needed'}</span>
  <div class="grid three">${s.mix.map((m) => {
    const f = FUNDS[m.symbol] || { name: 'Fund', title: esc(m.symbol), text: '' };
    return `<section class="card" style="display:flex;flex-direction:column"><span class="label">${f.name} (${esc(m.symbol)})</span><h2 class="serif" style="font-size:24px;margin-top:6px">${f.title}</h2>
      <p class="muted" style="font-size:15px;margin-top:4px">${f.text}</p>
      <div class="row between" style="margin-top:auto;padding-top:12px"><span class="serif num" style="font-size:32px;line-height:1">${Math.round(m.pct * 100)}%</span><span class="muted num" style="font-size:15px">plan ${Math.round(m.target * 100)}%, ${usd(m.value)}</span></div>
      <div class="bar"><i style="width:${Math.min(100, m.pct * 100)}%"></i><b style="left:${m.target * 100}%"></b></div></section>`;
  }).join('')}</div>
  <div class="grid two">
    <section class="card">${head('The rebalance rule')}
      <ol style="padding-left:22px;display:grid;gap:8px;margin-top:12px;font-size:16px">
        <li>Check once a year, in March. Not after scary news.</li>
        <li>If a fund is <strong>5 points or more</strong> off its plan, fix it.</li>
        <li>Fix it with new money first: buy only the low fund.</li>
        <li>Sell the high fund only if new money is not enough.</li></ol></section>
    <section class="card" style="background:var(--green-soft);border-color:#CFE3D7"><span class="label" style="color:var(--green)">If stocks drop 30%</span>
      <div class="serif num" style="font-size:34px;margin-top:6px">-${usd(drop)}</div>
      <p style="font-size:16px;margin-top:4px;color:#1D4A33">${s.roth ? `The whole mix falls about ${Math.round((drop / s.roth) * 100)}%, not 30%, because bonds hold up.` : 'Bonds hold up when stocks fall.'} Keep buying. Do not sell.</p></section>
  </div>`;
}

function roth(s) {
  const pos = data.positions.filter((p) => p.account === 'roth' && p.value > 0);
  const rows = data.entries.filter((e) => e.account === 'roth').sort((a, b) => b.date.localeCompare(a.date));
  const end = s.rothClockEnds;
  const pct = end ? Math.min(100, Math.max(0, (Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - (Number(end.slice(0, 4)) - 5) * 12 - 1) / 60 * 100)) : 0;
  return `${back}
  <h1 class="serif" style="margin-top:4px">Roth IRA</h1>
  <p class="muted" style="margin-top:4px;font-size:16px">At Fidelity. Grows tax-free.</p>
  <div class="serif num" style="font-size:52px;line-height:1;margin-top:14px">${usd(s.roth)}</div>
  <div class="grid two">
    <section class="card">${head('What it holds')}<div style="margin-top:6px">${pos.map((p) => `<div class="line"><span><strong>${esc(p.symbol)}</strong> <span class="muted">${FUNDS[p.symbol]?.name || ''}</span></span><span>${usd(p.value)} <span class="muted">${s.roth ? Math.round((p.value / s.roth) * 100) : 0}%</span></span></div>`).join('') || '<p class="muted" style="margin-top:8px">Import a positions file to see the funds.</p>'}</div></section>
    <section class="card">
      <div class="row" style="gap:8px;color:var(--green)"><svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg><span class="label">Roth 5-year clock</span></div>
      ${end ? `<div class="serif" style="font-size:32px;margin-top:8px">${MONTHS[0]} ${end.slice(0, 4)}</div>
      <p class="muted" style="font-size:15px;margin-top:4px">Growth comes out tax-free after 5 years and after age 59½. Money you put in can come out any time.</p>
      <div class="bar" style="margin-top:12px"><i style="width:${pct}%"></i></div><p class="muted" style="font-size:14px;margin-top:6px">Year ${Math.min(5, Math.floor(pct / 20) + 1)} of 5</p>`
      : '<p class="muted" style="margin-top:8px">The clock starts with the first money added.</p>'}
    </section>
  </div>
  <section class="card" style="margin-top:14px">${head('All activity', '<span class="muted" style="font-size:14px">Newest first</span>')}
    <div style="margin-top:6px">${rows.slice(0, 50).map((e) => `<div class="line"><span>${shortDate(e.date)} ${e.date.slice(0, 4) !== today.slice(0, 4) ? e.date.slice(0, 4) : ''} <span class="muted">${KIND_LABEL[e.kind]}${e.symbol ? ` ${esc(e.symbol)}` : ''}${e.source === 'manual' ? ', by hand' : ''}</span></span><span>${usd(e.amount, 2)}</span></div>`).join('') || '<p class="muted" style="margin-top:8px">Nothing yet.</p>'}</div></section>`;
}

const field = (id, label, val, attrs) => `<div><label for="${id}">${label}</label><input id="${id}" name="${id}" value="${val}" required ${attrs}></div>`;

function settings(s, plan) {
  return `${back}<h1 class="serif">Settings</h1>
  <section class="card"><form id="plan-form" class="form">
    ${field('monthly', 'Add each month ($)', plan.monthly, 'type="number" inputmode="decimal" min="0" step="1"')}
    ${field('goal', 'Goal at retirement ($)', plan.goal, 'type="number" inputmode="decimal" min="1" step="1"')}
    ${field('retireAge', 'Retire at age', plan.retireAge, 'type="number" inputmode="numeric" min="40" max="90"')}
    ${field('birthMonth', 'Birth month', plan.birthMonth, 'type="month"')}
    ${field('startBalance', 'Balance when the plan started ($)', plan.startBalance || 0, 'type="number" inputmode="decimal" min="0" step="1"')}
    <p class="muted" id="plan-msg"></p>
    <div class="stack"><button class="btn primary" type="submit">Save</button></div>
  </form></section>
  <section class="card" style="margin-top:14px"><span class="label">Invite someone</span>
    <p class="muted" style="margin-top:6px">They sign in, then type this code.</p>
    <p class="serif" style="font-size:32px;margin:8px 0" id="invite">...</p>
    <button class="btn" id="new-invite">Make a new code</button></section>
  <p style="margin-top:14px"><a class="link" href="#/find">Where is my money?</a></p>`;
}

function find() {
  return `${back}<h1 class="serif">Where is my money?</h1>
  <p class="muted" style="margin-top:6px">Open the Fidelity app. Check these in order.</p>
  <section class="card" style="margin-top:14px;display:grid;gap:14px">
    <div class="step"><span>1</span><div><strong>Is it still moving?</strong> A bank transfer takes 3 to 5 business days. Open <strong>Activity</strong>, then <strong>History</strong>. A line that says Pending means wait.</div></div>
    <div class="step"><span>2</span><div><strong>Is it cash?</strong> Open the account, then <strong>Positions</strong>. A line named Cash or <code>SPAXX</code> is your money, not yet invested.</div></div>
    <div class="step"><span>3</span><div><strong>Right account?</strong> Open <strong>Accounts</strong> and check each one. It may sit in a different account than you expect.</div></div>
    <div class="step"><span>4</span><div><strong>Found it?</strong> Tap Type my balance on the home screen and enter what Fidelity shows.</div></div>
  </section>`;
}

const ROUTES = { '': dashboard, goal, mix, roth, settings, find };

function render() {
  if (!data.plan) { app.innerHTML = titled('<p class="muted" style="margin-top:8px">Loading your plan. If this stays, close the app and open it again.</p>'); return; }
  const route = location.hash.replace(/^#\/?/, '');
  if (!data.entries.length && !data.positions.length && !['settings', 'find'].includes(route)) { app.innerHTML = firstRun(); return; }
  const s = summarize({ ...data, today });
  app.innerHTML = (ROUTES[route] || dashboard)(s, data.plan);
  if (ROUTES[route]) window.scrollTo(0, 0);
  if (route === 'settings') showInvite();
}

async function showInvite() {
  const el = $('#invite');
  const code = await store.invite?.();
  if (el) el.textContent = code || 'none yet';
}

// ---------- import and manual sheets ----------

const fileInput = $('#file');
let pending = null;

function openImport(file, text) {
  let parsed;
  try { parsed = parseFidelityCsv(text); } catch (err) {
    if (err.code !== 'not-fidelity') throw err;
    $('#import-sheet').close();
    $('#error-name').textContent = ` ${file.name} has no Fidelity activity or positions table. Nothing was imported.`;
    $('#error-sheet').showModal();
    return;
  }
  $('#error-sheet').close();
  $('#import-name').textContent = file.name;
  if (parsed.type === 'positions') {
    pending = parsed;
    const roth = parsed.positions.filter((p) => p.account === 'roth');
    $('#import-kind').textContent = 'Positions: current balances';
    $('#import-count').textContent = `${roth.length} funds found`;
    $('#import-rows').innerHTML = roth.map((p) => `<div class="line"><span>${esc(p.symbol)}</span><span>${usd(p.value, 2)}</span></div>`).join('');
    $('#import-skipped').textContent = 'This replaces the balances from the last positions file.';
    $('#import-go').textContent = 'Update balances';
  } else {
    const have = new Set(data.entries.map((e) => e.key));
    const fresh = parsed.entries.filter((e) => !have.has(e.key));
    pending = { type: 'activity', entries: fresh };
    $('#import-kind').textContent = 'Activity: adds, buys, dividends';
    $('#import-count').textContent = `${fresh.length} new rows found`;
    $('#import-rows').innerHTML = fresh.slice(0, 6).map((e) => `<div class="line"><span>${shortDate(e.date)} <span class="muted">${KIND_LABEL[e.kind]}${e.symbol ? ` ${esc(e.symbol)}` : ''}</span></span><span>${usd(e.amount, 2)}</span></div>`).join('')
      + (fresh.length > 6 ? `<p class="muted" style="font-size:14px">and ${fresh.length - 6} more</p>` : '');
    $('#import-skipped').textContent = parsed.entries.length - fresh.length ? `${parsed.entries.length - fresh.length} rows skipped: already in the tracker.` : '';
    $('#import-go').textContent = fresh.length ? `Import ${fresh.length} rows` : 'Nothing new to import';
    $('#import-go').disabled = !fresh.length;
  }
  if (parsed.type === 'positions') $('#import-go').disabled = false;
  if (!$('#import-sheet').open) $('#import-sheet').showModal();
}

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  fileInput.value = '';
  if (file) openImport(file, await file.text());
});

$('#import-go').addEventListener('click', async () => {
  if (pending?.type === 'positions') await store.setPositions(pending.positions);
  else if (pending?.entries.length) await store.addEntries(pending.entries);
  pending = null;
  $('#import-sheet').close();
  location.hash = '#/';
});

$('#manual-form').addEventListener('submit', async (ev) => {
  const f = new FormData(ev.target);
  const date = f.get('date'), account = f.get('account'), kind = f.get('kind');
  const amount = Math.round(Number(f.get('amount')) * 100) / 100;
  if (!date || !(amount > 0)) { ev.preventDefault(); return; }
  await store.addEntries([{ key: `manual_${account}_${kind}_${Date.now()}`, date, account, kind, symbol: '', amount, shares: 0, source: 'manual' }]);
  ev.target.reset();
});

document.addEventListener('submit', async (ev) => {
  if (ev.target.id !== 'plan-form') return;
  ev.preventDefault();
  const f = new FormData(ev.target);
  const num = (k) => Number(f.get(k));
  await store.setPlan({ monthly: num('monthly'), goal: num('goal'), retireAge: num('retireAge'), birthMonth: f.get('birthMonth'), startBalance: num('startBalance') });
  $('#plan-msg').textContent = 'Saved.';
});

document.addEventListener('click', async (ev) => {
  if (ev.target.id === 'new-invite') { $('#invite').textContent = await store.makeInvite(); return; }
  const t = ev.target.closest('[data-pick],[data-manual],[data-close]');
  if (!t) return;
  if (t.matches('[data-pick]')) fileInput.click();
  if (t.matches('[data-manual]')) { $('#m-date').value = today; $('#manual-sheet').showModal(); }
  if (t.matches('[data-close]')) t.closest('dialog').close();
});

// ---------- start ----------

const titled = (body) => `<h1 class="serif">Retirement Plan</h1>${body}`;
let unsubscribe = () => {};

function attach(s) {
  unsubscribe();
  store = s;
  today = s.today;
  app.innerHTML = '<p class="muted">Loading...</p>';
  unsubscribe = s.subscribe((d) => { data = d; render(); });
}

function signInScreen(fb) {
  unsubscribe();
  app.innerHTML = titled(`<p class="muted" style="margin:8px 0 16px">Sign in to see your plan.</p>
    <button class="btn primary" id="sign-in">Sign in with Google</button><p class="muted" id="sign-in-msg" style="margin-top:12px"></p>`);
  $('#sign-in').addEventListener('click', () => fb.signIn().catch((e) => {
    if (e.code !== 'auth/popup-closed-by-user') $('#sign-in-msg').textContent = `Sign-in did not work (${e.code}). Try again.`;
  }));
}

function deniedScreen(fb, user) {
  unsubscribe();
  app.innerHTML = titled(`<p style="margin:8px 0;font-size:18px">Join the household</p>
    <p class="muted">Type the join code you got from the person who set this up.</p>
    <form id="join" class="form" style="margin-top:12px"><label for="join-code">Join code</label>
      <input id="join-code" autocomplete="off" autocapitalize="characters" required style="text-transform:uppercase">
      <p class="muted" id="join-msg"></p>
      <div class="stack"><button class="btn primary" type="submit">Join</button><button class="btn" type="button" id="sign-out">Use another account</button></div></form>`);
  $('#join').addEventListener('submit', (ev) => {
    ev.preventDefault();
    fb.join(user.uid, $('#join-code').value.trim().toUpperCase())
      .then(() => location.reload())
      .catch(() => { $('#join-msg').textContent = 'That code did not work. Check it and try again.'; });
  });
  $('#sign-out').addEventListener('click', () => fb.signOut());
}

async function start() {
  addEventListener('hashchange', () => store && render());
  const params = new URLSearchParams(location.search);
  if (params.has('demo')) {
    const { demoStore } = await import('./demo.js');
    attach(demoStore(params.get('demo')));
    return;
  }
  const { firebaseConfig } = await import('./firebase-config.js');
  if (!firebaseConfig) {
    app.innerHTML = titled('<p class="muted" style="margin-top:8px">Sync is not set up yet. Open this page with <code>?demo</code> to see sample data.</p>');
    return;
  }
  const fb = (await import('./firebase-store.js')).connect(firebaseConfig);
  fb.onUser((user) => {
    if (!user) return signInScreen(fb);
    attach(fb.store(() => deniedScreen(fb, user)));
  });
}

start();
if ('serviceWorker' in navigator) {
  // A new version took over: reload once so the open page is not stuck on old files.
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) location.reload(); });
  navigator.serviceWorker.register('sw.js');
}
