import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

import { EXAMPLE_TABLES, exampleKey, parseCalculationFence, renderCalculationFrame } from '../src/plugins/calculation-examples.mjs'
import { graphSvg, tableHtml } from '../src/plugins/value-table.mjs'

// As the app's engine writes it (scripts/export-example-notes.mjs, then
// textcalc's tool/docs_examples_check_test.dart).
const parabola = {
  variable: 'x',
  header: 'f(x)',
  oneColumn: false,
  rows: [['-2', '4'], ['-1', '1'], ['0', '0'], ['1', '1'], ['2', '4']],
  graph: {
    points: [[-2, 4, 0], [-1, 1, 1], [0, 0, 2], [1, 1, 3], [2, 4, 4]],
    segments: [[[-2, 4], [-1, 1], [0, 0], [1, 1], [2, 4]]],
    axes: { minX: -2, maxX: 2, minY: 0, maxY: 4.32, xStep: 1, yStep: 2 },
    xTicks: { '-2': '-2', '-1': '-1', 0: '0', 1: '1', 2: '2' },
    yTicks: { 0: '0', 1: '2', 2: '4' },
    xUnit: '',
    yUnit: '',
  },
}

test('the graph draws the line, a dot per row and the axis names', () => {
  const svg = graphSvg(parabola)
  assert.match(svg, /^<svg class="value-graph"/)
  assert.match(svg, /aria-label="Graph of f\(x\) for x"/)
  assert.equal(svg.match(/<path class="value-graph__line"/g).length, 1)
  assert.equal(svg.match(/<circle class="value-graph__dot"/g).length, 5)
  assert.match(svg, />f\(x\)<\/text>/)
  assert.match(svg, />x<\/text>/)
})

test('hovering or tapping a dot shows its row in a tooltip, as in the app', () => {
  const svg = graphSvg(parabola)
  // A tooltip per dot, focusable by a tap but out of the tab order.
  assert.equal(svg.match(/<g class="value-graph__point" tabindex="-1"/g).length, 5)
  assert.match(svg, /<tspan[^>]*>x = -2<\/tspan><tspan[^>]*>f\(x\) = 4<\/tspan>/)
  // No native title tooltip: it shows late, or never.
  assert.doesNotMatch(svg, /<title>/)
})

test('a long tooltip line is shortened with an ellipsis so the box never clips', () => {
  const header = 'h'.repeat(60)
  const svg = graphSvg({ ...parabola, header })
  // 284px of text at 6.2px a character: 45 characters, the name cut to fit.
  const line = `${'h'.repeat(40)}\u2026 = 4`
  assert.ok(svg.includes(`>${line}</tspan>`))
  assert.ok(!svg.includes(`>${header} = 4</tspan>`))
  for (const [, width] of svg.matchAll(/<rect x="[^"]*" y="[^"]*" width="([\d.]+)" height="38"/g)) {
    assert.ok(Number(width) <= 300)
  }
  // With a value too long for even the ellipsis, the value alone, cut.
  const long = { ...parabola, rows: [['-2', '9'.repeat(60)]] }
  assert.ok(graphSvg(long).includes(`>${'9'.repeat(44)}\u2026</tspan>`))
})

test('grid lines sit at the y numbers only, none at the padded top', () => {
  const svg = graphSvg(parabola)
  // 2 and 4: 0 is the axis, 4.32 (the top) is no number.
  assert.equal(svg.match(/class="value-graph__grid"/g).length, 2)
})

test('an x number the x name would cover is left out', () => {
  const svg = graphSvg({ ...parabola, graph: { ...parabola.graph, xUnit: 'seconds' } })
  assert.match(svg, />x \(seconds\)<\/text>/)
  assert.doesNotMatch(svg, /text-anchor="middle">2<\/text>/)
  assert.match(svg, /text-anchor="middle">-2<\/text>/)
})

test('a gap breaks the line: 1/x never joins its two sides', () => {
  const svg = graphSvg({
    ...parabola,
    header: '1/x',
    graph: {
      ...parabola.graph,
      points: [[-1, -1, 0], [0, null, 1], [1, 1, 2]],
      segments: [[[-1, -1], [-0.2, -5]], [[0.2, 5], [1, 1]]],
      axes: { minX: -1, maxX: 1, minY: -5, maxY: 5, xStep: 0.5, yStep: 2 },
    },
  })
  const d = svg.match(/d="([^"]+)"/)[1]
  assert.equal(d.match(/M/g).length, 2)
  // No dot for the empty row.
  assert.equal(svg.match(/<circle class="value-graph__dot"/g).length, 2)
})

test('the variable alone: one column, no graph', () => {
  const table = { variable: 'x', header: 'x', oneColumn: true, rows: [['1', '1'], ['2', '2']], graph: null }
  assert.equal(graphSvg(table), '')
  assert.equal(tableHtml(table).match(/<td>/g).length, 2)
})

test('a table line shows its chip, and its table and graph open under it', () => {
  const rows = parseCalculationFence('f(x) = x^2               |\nf(x) for x from -2 to 2   | 5 values')
  const html = renderCalculationFrame(rows, { [rows.map((r) => r.input).join('\n')]: [null, parabola] })
  assert.match(html, /<input type="checkbox" class="value-table-toggle" checked/)
  assert.match(html, /5 values/)
  const line = html.indexOf('f(x) for x from')
  const panel = html.indexOf('class="value-table-panel"')
  assert.ok(line > 0 && panel > line)
  assert.match(html, /<tr class="calculation-example__values"><td colspan="2">/)
})

test('an example without tables renders as before', () => {
  const rows = parseCalculationFence('1 + 1 | 2')
  assert.equal(renderCalculationFrame(rows, {}), renderCalculationFrame(rows))
  assert.doesNotMatch(renderCalculationFrame(rows), /value-table/)
})

const DOCS = new URL('../src/content/docs/', import.meta.url).pathname

function* pages(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) yield* pages(path)
    else if (/\.mdx?$/.test(entry.name)) yield path
  }
}

/** The "page: row" of every "N values" result with no table in `tables`. */
function missingTables(tables) {
  const missing = []
  for (const page of pages(DOCS)) {
    const source = readFileSync(page, 'utf8')
    for (const match of source.matchAll(/^```([^\n]*)\n([\s\S]*?)^```/gm)) {
      const lang = match[1].trim().split(/\s+/)[0] || null
      const rows = parseCalculationFence(match[2].replace(/\n$/, ''), lang)
      rows?.forEach((row, index) => {
        if (row?.result && /^\d+ values?$/.test(row.result) && !tables[exampleKey(rows)]?.[index]) {
          missing.push(`${page}: ${row.input}`)
        }
      })
    }
  }
  return missing
}

test('every "N values" example in the pages has generated table data', () => {
  assert.deepEqual(missingTables(EXAMPLE_TABLES), [])
})

test('the missing-data check reports a table that has no data', () => {
  assert.ok(missingTables({}).length > 0)
})

// Each dot's hit rect, with its dot, in drawing order.
function hitBoxes(svg) {
  const dots = [...svg.matchAll(/<circle class="value-graph__dot" cx="([\d.-]+)" cy="([\d.-]+)"/g)].map((m) => ({ cx: +m[1], cy: +m[2] }))
  const rects = [...svg.matchAll(/<rect class="value-graph__hit" x="([\d.-]+)" y="([\d.-]+)" width="([\d.]+)" height="([\d.]+)"/g)].map((m) => ({ x: +m[1], y: +m[2], w: +m[3], h: +m[4] }))
  assert.equal(rects.length, dots.length)
  return dots.map((dot, i) => ({ dot, ...rects[i] }))
}

function assertColumns(svg) {
  const boxes = hitBoxes(svg)
  for (const { dot, x, y, w, h } of boxes) {
    assert.ok(x <= dot.cx && dot.cx <= x + w, `cx ${dot.cx} outside ${x}..${x + w}`)
    assert.ok(y <= dot.cy && dot.cy <= y + h, `cy ${dot.cy} outside ${y}..${y + h}`)
  }
  const sorted = [...boxes].sort((a, b) => a.x - b.x)
  sorted.slice(1).forEach((b, i) => assert.ok(sorted[i].x + sorted[i].w <= b.x + 0.01, 'hit rects overlap'))
  assert.ok(Math.abs(sorted[0].x) <= 0.01)
  assert.ok(Math.abs(sorted.at(-1).x + sorted.at(-1).w - 300) <= 0.01)
  // Dense dots sit closer than their radius, so only the outer edges can be checked.
  assert.ok(sorted[0].dot.cx - 4 >= sorted[0].x, 'first dot sticks out of its strip')
  assert.ok(sorted.at(-1).dot.cx + 4 <= sorted.at(-1).x + sorted.at(-1).w, 'last dot sticks out of its strip')
}

test('hit rects are columns that never overlap and always hold their dot', () => {
  const xs = Array.from({ length: 40 }, (_, i) => i)
  const close = {
    ...parabola,
    rows: xs.map((x) => [String(x), String(x)]),
    graph: {
      ...parabola.graph,
      points: xs.map((x) => [x, x, x]),
      segments: [xs.map((x) => [x, x])],
      axes: { minX: 0, maxX: 39, minY: 0, maxY: 39, xStep: 10, yStep: 10 },
      xTicks: { 0: '0' },
      yTicks: { 0: '0' },
    },
  }
  assertColumns(graphSvg(close))
  assertColumns(graphSvg(parabola))
  assert.doesNotMatch(graphSvg(parabola), /<circle class="value-graph__hit"/)
})

test('hit rects work when x counts down', () => {
  const down = {
    ...parabola,
    rows: [['2', '4'], ['1', '1'], ['0', '0'], ['-1', '1'], ['-2', '4']],
    graph: {
      ...parabola.graph,
      points: [[2, 4, 0], [1, 1, 1], [0, 0, 2], [-1, 1, 3], [-2, 4, 4]],
      segments: [[[2, 4], [1, 1], [0, 0], [-1, 1], [-2, 4]]],
    },
  }
  assertColumns(graphSvg(down))
})
