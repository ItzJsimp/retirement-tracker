import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseFidelityCsv, project, summarize } from '../core.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

test('activity CSV becomes entries with kinds, ISO dates and positive amounts', () => {
  const { type, entries } = parseFidelityCsv(fixture('activity.csv'));
  assert.equal(type, 'activity');
  assert.equal(entries.length, 8);
  const added = entries.find((e) => e.kind === 'added');
  assert.deepEqual(
    { date: added.date, account: added.account, amount: added.amount },
    { date: '2026-10-30', account: 'roth', amount: 230 },
  );
  const kinds = entries.map((e) => e.kind).sort().join(',');
  assert.equal(kinds, 'added,buy,buy,buy,buy,buy,buy,dividend');
  assert.equal(entries.find((e) => e.symbol === 'FTIHX').amount, 34.5);
});

test('account numbers and descriptions never reach the output', () => {
  for (const name of ['activity.csv', 'positions.csv']) {
    const out = JSON.stringify(parseFidelityCsv(fixture(name)));
    assert.ok(!out.includes('Z12345'), `${name} leaked the account number`);
    assert.ok(!out.includes('INDEX FUND'), `${name} leaked a description`);
  }
});

test('keys are stable across imports and two identical buys stay two rows', () => {
  const a = parseFidelityCsv(fixture('activity.csv')).entries.map((e) => e.key);
  const b = parseFidelityCsv(fixture('activity.csv').replace(/\n/g, '\r\n')).entries.map((e) => e.key);
  assert.deepEqual(a, b);
  assert.equal(new Set(a).size, a.length);
  assert.ok(a.every((k) => !k.includes('/')), 'Firestore ids cannot contain a slash');
});

test('positions CSV gives value per fund, cash symbol cleaned', () => {
  const { type, positions } = parseFidelityCsv(fixture('positions.csv'));
  assert.equal(type, 'positions');
  assert.deepEqual(
    positions.map((p) => [p.symbol, p.value]),
    [['SPAXX', 0], ['FSKAX', 765], ['FTIHX', 228], ['FXNAX', 635]],
  );
  assert.equal(positions[1].shares, 4.31);
});

test('a file that is not a Fidelity export gives a named error', () => {
  assert.throws(() => parseFidelityCsv('name,amount\nbob,3\n'), { code: 'not-fidelity' });
  assert.throws(() => parseFidelityCsv(''), { code: 'not-fidelity' });
});

test('projection matches the approved numbers at age 66', () => {
  const flat = project({ balance: 9842, monthly: 230, growth: 0.06, months: 112 });
  const raise = project({ balance: 9842, monthly: 230, growth: 0.06, months: 112, raise: 50 });
  assert.ok(Math.abs(flat.at(-1) - 51625) <= 1, `flat ${flat.at(-1)}`);
  assert.ok(Math.abs(raise.at(-1) - 79671) <= 1, `raise ${raise.at(-1)}`);
});

test('summary: total, goal progress, mix, on track, fun bucket', () => {
  const { entries } = parseFidelityCsv(fixture('activity.csv'));
  const { positions } = parseFidelityCsv(fixture('positions.csv'));
  const work = { key: 'w', date: '2026-10-31', account: 'work', kind: 'balance', amount: 8214, source: 'manual' };
  const plan = {
    birthMonth: '1970-07', retireAge: 66, goal: 52000, monthly: 230, growth: 0.06, draw: 0.04,
    mix: { FSKAX: 0.45, FTIHX: 0.15, FXNAX: 0.4 }, funBucketAt: 5000, startMonth: '2026-11', startBalance: 9842,
  };
  const s = summarize({ entries: [...entries, work], positions, plan, today: '2026-11-08' });
  assert.equal(s.total, 9842);
  assert.equal(s.roth, 1628);
  assert.equal(Math.round(s.goalPct * 100), 19);
  assert.equal(s.monthsLeft, 116);
  assert.equal(s.onTrack, true);
  assert.equal(s.rebalance, false);
  assert.equal(s.funBucketOpen, false);
  assert.equal(s.addedByMonth[9], 230);
  assert.equal(s.mix.find((m) => m.symbol === 'FSKAX').pct.toFixed(2), '0.47');
  assert.equal(s.rothClockEnds, '2031-01');
  // Rebalance flips at 5 points off plan
  const off = summarize({ entries, positions: positions.map((p) => (p.symbol === 'FSKAX' ? { ...p, value: 1500 } : p)), plan, today: '2026-11-08' });
  assert.equal(off.rebalance, true);
  // The monthly add for $500 a month really reaches $150,000 at the retire date
  assert.equal(s.target500, 150000);
  const reach = project({ balance: s.total, monthly: s.needFor500, growth: plan.growth, months: s.monthsLeft }).at(-1);
  assert.ok(reach >= 150000 && reach - 150000 < 200, `reach ${reach}`); // rounds the add up, never short
  assert.equal(s.ageNow, 56);
  // No positions file yet: no rebalance warning
  assert.equal(summarize({ entries, positions: [], plan, today: '2026-11-08' }).rebalance, false);
});

test('a Roth balance typed by hand counts when there is no CSV', () => {
  const plan = { birthMonth: '1970-07', retireAge: 66, goal: 52000, monthly: 230, growth: 0.06, draw: 0.04, mix: {}, funBucketAt: 5000, startMonth: '2026-11', startBalance: 0 };
  const roth = { key: 'r', date: '2026-12-16', account: 'roth', kind: 'balance', amount: 200, source: 'manual' };
  const s = summarize({ entries: [roth], positions: [], plan, today: '2026-12-16' });
  assert.equal(s.roth, 200);
  assert.equal(s.total, 200);
});
