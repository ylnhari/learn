'use strict';

const assert = require('node:assert/strict');
const E = require('./engine.js');

// 1. Guardrail tripwire timing and tool reach (independent checks).
{
  const cases = [
    ['injection', 'blocking', { blocked: true, latency: 160, tools: 0, wastedTokens: 0 }],
    ['injection', 'parallel', { blocked: true, latency: 160, tools: 0, wastedTokens: 420 }],
    ['safe', 'blocking', { blocked: false, latency: 1280, tools: 1, wastedTokens: 0 }],
    ['safe', 'parallel', { blocked: false, latency: 1120, tools: 1, wastedTokens: 0 }]
  ];
  for (const [prompt, mode, exp] of cases) {
    const got = E.guardrailRun(prompt, mode);
    assert.equal(got.blocked, exp.blocked, `${prompt}/${mode} blocked`);
    assert.equal(got.latency, exp.latency, `${prompt}/${mode} latency`);
    assert.equal(got.tools, exp.tools, `${prompt}/${mode} tools`);
    assert.equal(got.wastedTokens, exp.wastedTokens, `${prompt}/${mode} wastedTokens`);
  }
}

// 2. Identity / ACL composition: document ACL + row predicate + column projection.
{
  const rows = E.syntheticRows(22);
  assert.equal(rows.length, 8);
  const allKeys = Object.keys(rows[0]).sort();

  // Independent check: document membership, region+classification row predicate, column projection.
  for (const user of E.USERS) {
    const afterDoc = rows.filter(r => user.docs.includes(r.doc));
    const afterRow = afterDoc.filter(
      r => user.allowedRegions.includes(r.region) && user.allowedClassifications.includes(r.classification)
    );
    const expectedHiddenCols = allKeys.filter(k => !user.columns.includes(k));
    const view = E.accessView(user.id, rows);

    assert.equal(view.totalRows, 8, `${user.id} totalRows`);
    assert.equal(view.afterDocRows, afterDoc.length, `${user.id} afterDocRows`);
    assert.equal(view.hiddenByDoc, rows.length - afterDoc.length, `${user.id} hiddenByDoc`);
    assert.equal(view.hiddenByRow, afterDoc.length - afterRow.length, `${user.id} hiddenByRow`);
    assert.equal(view.hiddenRows, rows.length - afterRow.length, `${user.id} hiddenRows`);
    assert.ok(view.hiddenByDoc > 0, `${user.id} doc check removes rows`);
    assert.ok(view.hiddenByRow > 0, `${user.id} row predicate removes additional rows`);
    assert.equal(view.rows.length, afterRow.length, `${user.id} visible row count`);
    assert.deepEqual([...view.hiddenColumns].sort(), expectedHiddenCols, `${user.id} dynamic hiddenColumns`);

    view.rows.forEach((projected, i) => {
      assert.deepEqual(Object.keys(projected).sort(), [...user.columns].sort(), `${user.id} row ${i} keys`);
      assert.ok(user.allowedRegions.includes(afterRow[i].region), `${user.id} allowed region`);
      assert.ok(user.allowedClassifications.includes(afterRow[i].classification), `${user.id} allowed classification`);
      assert.notEqual(afterRow[i].classification, 'restricted', `${user.id} restricted row excluded`);
    });
  }

  // Exact counts for the synthetic dataset.
  const alex = E.accessView('alex', rows);
  const mira = E.accessView('mira', rows);
  assert.deepEqual([alex.totalRows, alex.afterDocRows, alex.rows.length], [8, 5, 4]);
  assert.deepEqual([mira.totalRows, mira.afterDocRows, mira.rows.length], [8, 5, 3]);
  assert.deepEqual(alex.hiddenColumns.sort(), ['classification', 'doc', 'id', 'owner']);
  assert.deepEqual(mira.hiddenColumns.sort(), ['classification', 'doc', 'id', 'owner']);
  assert.notEqual(alex.rows.length, mira.rows.length, 'row predicates produce distinct visible row counts');
}

// 3. Suppression math and independent difference-attack solver for k=2..8, comp=false/true.
{
  const matrix = E.COUNTS.map(r => [...r]);
  const nRows = matrix.length;
  const nCols = matrix[0].length;
  const indRowTotals = matrix.map(r => r.reduce((a, b) => a + b, 0));
  const indColTotals = Array.from({ length: nCols }, (_, c) => matrix.reduce((s, r) => s + r[c], 0));

  for (let k = 2; k <= 8; k++) {
    for (const comp of [false, true]) {
      const got = E.suppression(k, comp);
      const primary = matrix.map(r => r.map(v => v < k));
      const rowHasHidden = primary.map(r => r.some(Boolean));
      const colHasHidden = Array.from({ length: nCols }, (_, c) => primary.some(r => r[c]));
      const rowTotHidden = rowHasHidden.map(h => comp && h);
      const colTotHidden = colHasHidden.map(h => comp && h);

      const expectedPrimaryCount = primary.flat().filter(Boolean).length;
      const expectedRowTotHidden = rowTotHidden.filter(Boolean).length;
      const expectedColTotHidden = colTotHidden.filter(Boolean).length;
      const expectedSuppressed = expectedPrimaryCount + expectedRowTotHidden + expectedColTotHidden;

      assert.deepEqual(got.rowTotals, indRowTotals, `k=${k} comp=${comp} rowTotals`);
      assert.deepEqual(got.colTotals, indColTotals, `k=${k} comp=${comp} colTotals`);
      assert.equal(got.primaryHiddenCount, expectedPrimaryCount, `k=${k} comp=${comp} primaryHiddenCount`);
      assert.equal(got.rowTotalsHiddenCount, expectedRowTotHidden, `k=${k} comp=${comp} rowTotalsHiddenCount`);
      assert.equal(got.colTotalsHiddenCount, expectedColTotHidden, `k=${k} comp=${comp} colTotalsHiddenCount`);
      assert.equal(got.suppressed, expectedSuppressed, `k=${k} comp=${comp} suppressed total`);

      // Independently solve single-cell elimination from visible row/column totals.
      const known = primary.map(r => r.map(hidden => !hidden));
      const indRecovered = new Set();
      let progress = true;
      while (progress) {
        progress = false;
        for (let r = 0; r < nRows; r++) {
          if (rowTotHidden[r]) continue;
          const unk = [];
          for (let c = 0; c < nCols; c++) if (!known[r][c]) unk.push(c);
          if (unk.length === 1) {
            const c = unk[0];
            const visSum = matrix[r].reduce((s, v, idx) => s + (idx === c ? 0 : v), 0);
            assert.equal(indRowTotals[r] - visSum, matrix[r][c]);
            known[r][c] = true;
            indRecovered.add(`${r},${c}`);
            progress = true;
          }
        }
        for (let c = 0; c < nCols; c++) {
          if (colTotHidden[c]) continue;
          const unk = [];
          for (let r = 0; r < nRows; r++) if (!known[r][c]) unk.push(r);
          if (unk.length === 1) {
            const r = unk[0];
            const visSum = matrix.reduce((s, row, idx) => s + (idx === r ? 0 : row[c]), 0);
            assert.equal(indColTotals[c] - visSum, matrix[r][c]);
            known[r][c] = true;
            indRecovered.add(`${r},${c}`);
            progress = true;
          }
        }
      }

      const gotRecovered = new Set(got.recovered.map(x => `${x.row},${x.col}`));
      assert.deepEqual(gotRecovered, indRecovered, `k=${k} comp=${comp} recovered cells`);
      assert.equal(got.leak, indRecovered.size > 0, `k=${k} comp=${comp} leak flag`);
      if (comp) {
        assert.equal(got.leak, false, `k=${k} comp=true must block subtraction leaks`);
        assert.equal(got.directLeaks.length, 0, `k=${k} comp=true no direct leaks`);
      }
    }
  }

  // Explicit assertions for Group 2 East (22-9-7-5=1) and Group 3 South (21-3-6-10=2).
  for (const k of [2, 3, 4]) {
    const r = E.suppression(k, false);
    assert.equal(r.leak, true, `k=${k} comp=false must leak`);
    const g2e = r.directLeaks.find(x => x.axis === 'row' && x.row === 1 && x.col === 1);
    assert.ok(g2e, `k=${k} comp=false reports Group 2 East row leak`);
    assert.equal(g2e.value, 1);
    assert.equal(g2e.formula, '22 − 9 − 7 − 5 = 1');
  }
  const r3 = E.suppression(3, false);
  const g3sRow = r3.directLeaks.find(x => x.axis === 'row' && x.row === 2 && x.col === 2);
  assert.ok(g3sRow, 'k=3 comp=false reports Group 3 South row leak');
  assert.equal(g3sRow.value, 2);
  assert.equal(g3sRow.formula, '21 − 3 − 6 − 10 = 2');

  const r4 = E.suppression(4, false);
  const g3sCol = r4.directLeaks.find(x => x.axis === 'col' && x.row === 2 && x.col === 2);
  assert.ok(g3sCol, 'k=4 comp=false reports Group 3 South col leak');
  assert.equal(g3sCol.value, 2);
  assert.ok(r4.recovered.some(x => x.row === 2 && x.col === 2), 'k=4 comp=false recovers Group 3 South');
  assert.ok(r4.recovered.some(x => x.row === 2 && x.col === 0), 'k=4 comp=false recovers Group 3 North');

  // Verify exact suppressed counts when complementary suppression is on.
  const expectedCompTotals = { 2: 3, 3: 6, 4: 8, 5: 10, 6: 12, 7: 13, 8: 14 };
  for (const [k, exp] of Object.entries(expectedCompTotals)) {
    assert.equal(E.suppression(Number(k), true).suppressed, exp, `k=${k} comp=true suppressed`);
  }
  // Verify k=8 comp=false stops at 3 due to the 2x2 cycle (1,1),(1,2),(2,1),(2,2).
  assert.equal(E.suppression(8, false).recovered.length, 3);
  // Verify k=6,7 comp=false recover all hidden primary cells via chained subtraction.
  assert.equal(E.suppression(6, false).recovered.length, 5);
  assert.equal(E.suppression(7, false).recovered.length, 6);
}

// 4. Numeric post-check verification.
{
  const faithful = E.numericCheck('faithful');
  assert.equal(faithful.valid, true);
  assert.equal(faithful.recomputed, 55);
  assert.equal(faithful.untraced.length, 0);
  assert.equal(faithful.mismatched.length, 0);

  const invented = E.numericCheck('invented');
  assert.equal(invented.valid, false);
  assert.equal(invented.recomputed, 55);
  assert.equal(invented.mismatched.length, 2);
}

console.log('PASS: all engine assertions succeeded.');
