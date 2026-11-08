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
      <h2 class="serif" style="font-size:30px;margin-top:12px">Start with one Fidelity file</h2>
      <p class="muted" style="font-size:16px;margin-top:8px">The tracker reads the files Fidelity gives you. It then shows the balance, the monthly adds and the path to age ${data.plan.retireAge}.</p>
      <div class="stack"><button class="btn primary" data-pick>${upload}Import Fidelity CSV</button><button class="btn" data-manual>Add by hand</button></div>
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
  <p class="muted foot">Estimates are not a promise of returns.</p>`;
}

const ROUTES = { '': dashboard };

function render() {
  if (!data.plan) { app.innerHTML = '<p class="muted">Loading...</p>'; return; }
  if (!data.entries.length && !data.positions.length) { app.innerHTML = firstRun(); return; }
  const s = summarize({ ...data, today });
  const route = location.hash.replace(/^#\/?/, '');
  app.innerHTML = (ROUTES[route] || dashboard)(s, data.plan);
  if (ROUTES[route]) window.scrollTo(0, 0);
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

document.addEventListener('click', (ev) => {
  const t = ev.target.closest('[data-pick],[data-manual],[data-close]');
  if (!t) return;
  if (t.matches('[data-pick]')) fileInput.click();
  if (t.matches('[data-manual]')) { $('#m-date').value = today; $('#manual-sheet').showModal(); }
  if (t.matches('[data-close]')) t.closest('dialog').close();
});

// ---------- start ----------

async function start() {
  const params = new URLSearchParams(location.search);
  if (params.has('demo')) {
    const { demoStore } = await import('./demo.js');
    store = demoStore(params.get('demo'));
    today = store.today;
  } else {
    app.innerHTML = '<h1 class="serif">Retirement Plan</h1><p class="muted" style="margin-top:8px">Sync is not set up yet. Open this page with <code>?demo</code> to see sample data.</p>';
    return;
  }
  store.subscribe((d) => { data = d; render(); });
  addEventListener('hashchange', render);
}

start();
