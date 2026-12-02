import { existsSync, readFileSync } from 'node:fs'

import { valueTableHtml } from './value-table.mjs'

// The tables of values of the examples, worked out by the app's engine:
// scripts/export-example-notes.mjs, then textcalc's
// tool/docs_examples_check_test.dart. Keyed by an example's inputs.
const TABLES_FILE = new URL('../data/example-tables.json', import.meta.url)
export const EXAMPLE_TABLES = existsSync(TABLES_FILE) ? JSON.parse(readFileSync(TABLES_FILE, 'utf8')) : {}

/** The key of an example: its inputs, one per line, as the export writes it. */
export function exampleKey(rows) {
  return rows.map((row) => row?.input ?? '').join('\n')
}

const CHEVRON = '<svg class="value-table-chevron" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>'

const KEYWORDS = new Set([
  'in', 'as', 'to', 'into', 'hex', 'binary', 'octal', 'scientific', 'fixed', 'decimal',
  'iso', 'iso8601', 'unix', 'timestamp', 'difference', 'between', 'time', 'date',
  'total', 'previous', 'prev', 'sum', 'avg', 'average', 'median', 'stddev',
  'if', 'unless', 'then', 'else', 'and', 'or', 'not', 'xor', 'plus', 'minus', 'mod',
  'rounded', 'up', 'down', 'nearest', 'hundred', 'thousand', 'million', 'dp', 'digits',
  'of', 'off', 'on', 'is', 'what', 'true', 'false',
])

const MULTIWORD_KEYWORDS = [
  'to the power of',
  'multiplied by',
  'divided by',
]

const FUNCTIONS = new Set([
  'min', 'max', 'clamp', 'log', 'hypot', 'gcd', 'lcm', 'sqrt', 'cbrt', 'abs',
  'round', 'ceil', 'floor', 'sin', 'cos', 'tan', 'ln', 'log2', 'log10', 'acos',
  'asin', 'atan', 'csc', 'sec', 'cot', 'exp', 'fact', 'pi', 'sqrt2', 'sqrt3',
])

const BUILTINS = new Set([
  'today', 'tomorrow', 'yesterday', 'now', 'monday', 'tuesday', 'wednesday',
  'thursday', 'friday', 'saturday', 'sunday', 'january', 'february', 'march',
  'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november',
  'december', 'next', 'last', 'day', 'days', 'week', 'weeks', 'hour', 'hours',
  'minute', 'minutes', 'second', 'seconds', 'month', 'months', 'year', 'years',
  'am', 'pm', 'utc', 'gmt',
])

const CURRENCIES = new Set([
  'dollar', 'dollars', 'euro', 'euros', 'euri', 'yen', 'pound', 'pounds',
  'sterling', 'sterlings', 'kuai', 'renminbi', 'krona', 'kronor', 'usd', 'eur',
  'gbp', 'btc', 'eth',
])

// This covers the published examples without copying the app's parser catalogue
// into the docs build.
const UNITS = new Set([
  'degree', 'degrees', 'radian', 'radians', 'rad', 'meter', 'meters', 'metre',
  'metres', 'm', 'centimeter', 'centimeters', 'cm', 'millimeter', 'millimeters',
  'mm', 'kilometer', 'kilometers', 'km', 'mile', 'miles', 'foot', 'feet', 'ft',
  'inch', 'inches', 'kg', 'g', 'gram', 'grams', 'pounds', 'day', 'days', 'week',
  'weeks', 'seconds', 'gb', 'mb', 'tb', 'kib', 'mib', 'gib', 'w', 'kw', 'n',
  'kcal', 'cal', 'dyne', 'liters', 'liter', 'ml', 'hectares', 'acres', 'gallons',
  'fahrenheit', 'celsius',
])

const RESULT_SEPARATOR = /\s\|(?=\s|$)/g

function escapeHtml(value) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function escapeAttribute(value) {
  return escapeHtml(value).replace(/\n/g, '&#10;')
}

function span(kind, value) {
  return `<span class="tk-${kind}">${escapeHtml(value)}</span>`
}

function splitResult(line) {
  let separator
  for (const match of line.matchAll(RESULT_SEPARATOR)) separator = match
  if (!separator) return null

  const input = line.slice(0, separator.index).trimEnd()
  if (!input) return null
  const result = line.slice(separator.index + separator[0].length).trim()
  return { input, result: result || null }
}

function isAnnotation(input) {
  return /^\s*(?:\/\/|#{1,6}\s|".*"\s*$)/.test(input)
}

function isPlausibleResult(result) {
  return /\d/.test(result) || /^(?:true|false|NaN|Infinity)$/i.test(result) || /^[A-F]+$/.test(result)
}

function labelOffset(input) {
  if (isAnnotation(input)) return 0
  const label = /^\s*[^:]+?:\s+/.exec(input)
  if (!label || /\?\s+\S/.test(label[0].slice(0, -2))) return 0
  if (inTableRange(input, label[0].indexOf(':'))) return 0
  return label[0].length
}

// The colon of a table's range, `{x: 1...5}`, is no label (the app's
// _inTableBraceBlock).
function inTableRange(input, colon) {
  if (!/\.\.\.|…/.test(input)) return false
  let open = 0
  for (const c of input.slice(0, colon)) {
    if (c === '{') open++
    if (c === '}' && open > 0) open--
  }
  return open > 0
}

/** Recognise transcripts while leaving ordinary fenced code untouched. */
export function parseCalculationFence(value, lang = null) {
  if (lang) return null

  let sawSeparator = false
  let separatorCount = 0
  let sawResult = false
  let sawAnnotation = false
  const rows = []

  for (const line of value.split('\n')) {
    if (!line.trim()) {
      rows.push(null)
      continue
    }

    const row = splitResult(line)
    if (row) {
      sawSeparator = true
      separatorCount += 1
      sawResult ||= row.result !== null && isPlausibleResult(row.result)
      sawAnnotation ||= row.result === null && isAnnotation(row.input)
      rows.push(row)
      continue
    }

    if (isAnnotation(line)) {
      sawAnnotation = true
      rows.push({ input: line.trimEnd(), result: null })
      continue
    }

    return null
  }

  return sawSeparator && (sawResult || sawAnnotation || separatorCount > 1) ? rows : null
}

function identifierContext(rows) {
  const names = new Set()
  for (const row of rows) {
    if (!row) continue
    const source = row.input.slice(labelOffset(row.input))
    const fn = /^\s*([A-Za-z][A-Za-z0-9_]*)\s*\(([^)]*)\)\s*=/.exec(source)
    if (fn) {
      names.add(fn[1])
      for (const parameter of fn[2].split(',')) {
        const name = parameter.trim()
        if (/^[A-Za-z][A-Za-z0-9_]*$/.test(name)) names.add(name)
      }
      continue
    }
    const variable = /^\s*([A-Za-z][A-Za-z0-9_ ]*?)\s*=(?!=)/.exec(source)
    if (variable) names.add(variable[1].trim())
  }
  return [...names]
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function caseInsensitivePattern(value) {
  return escapeRegExp(value).replace(/[A-Za-z]/g, (letter) =>
    `[${letter.toLowerCase()}${letter.toUpperCase()}]`)
}

function tokenRegex(userNames) {
  const sorted = [...userNames].sort((a, b) => b.length - a.length)
  const user = sorted.length
    ? `(?<![A-Za-z0-9_])(?:${sorted.map(escapeRegExp).join('|')})(?![A-Za-z0-9_])`
    : '(?!)'
  return new RegExp([
    '(?<comment>\\/\\/.*$)',
    '(?<quote>"[^"\\n]*")',
    '(?<base>0[xX][0-9a-fA-F]+|0[bB][01]+|0[oO][0-7]+)',
    `(?<user>${user})`,
    `(?<phrase>(?<![A-Za-z0-9_])(?:${MULTIWORD_KEYWORDS.map(caseInsensitivePattern).join('|')})(?![A-Za-z0-9_]))`,
    '(?<lineRef>(?:[Ll][Ii][Nn][Ee]|[Ll])\\d+)',
    '(?<number>\\d+(?:_\\d+)*(?:[.,]\\d+)*(?:[eE][+\\-]?\\d+)?(?:[kMGTPEZYRQ](?![A-Za-z]))?[²³⁰¹⁴⁵⁶⁷⁸⁹]?)',
    '(?<currency>[€$¥£₿])',
    '(?<mathSymbol>π|√2|√3)',
    '(?<operator><<|>>|\\*\\*|&&|\\|\\||==|!=|<=|>=|(?<=\\d)x(?=\\d)|(?<![A-Za-z0-9_])x(?![A-Za-z0-9_])|[+\\-*/=÷×^%&|~<>!?])',
    '(?<word>[A-Za-z_][A-Za-z0-9_]*)',
  ].join('|'), 'g')
}

// A table line's own syntax, as the app colors it: `for`, `from`, `to` and
// `step`, or `{`, `:`, `...` and `}`, as keywords, and the loop variable as a
// variable. Null when the line has no table shape or its expression does not
// use the variable.
const NAME = '[A-Za-z_][A-Za-z0-9_]*'
const WORD_TABLE = new RegExp(`^(.*\\S)\\s+(for)\\s+(${NAME})\\s+(from)\\s+\\S.*?\\s(to)\\s+\\S.*?(?:\\s(step)\\s+\\S.*)?$`, 'di')
const BRACE_TABLE = new RegExp(`^(.*?\\S)\\s*(\\{)\\s*(${NAME})\\s*(:)\\s*\\S.*?(\\.\\.\\.|…)\\s*\\S.*?(\\})(?:\\s*\\(\\s*\\))*\\s*$`, 'd')

function tableSyntax(input, offset) {
  const code = input.slice(offset).replace(/"[^"\n]*"|\/\/.*/g, (text) => ' '.repeat(text.length))
  const match = BRACE_TABLE.exec(code) ?? WORD_TABLE.exec(code)
  if (!match) return null
  const [, head, , variable] = match
  if (/^(?:line|l)\d+$/i.test(variable)) return null
  if (!new RegExp(`(?<![A-Za-z_])${variable}(?![A-Za-z0-9_])`).test(head)) return null
  const spans = match.indices.slice(2)
    .map((range, group) => range && {
      start: offset + range[0],
      end: offset + range[1],
      kind: group === 1 ? 'variable' : 'keyword',
    })
    .filter(Boolean)
  return { variable, spans }
}

function highlightInput(input, regex, names) {
  if (/^\s*#{1,6}\s/.test(input)) return span('heading', input)
  if (/^\s*\/\//.test(input)) return span('comment', input)

  const offset = labelOffset(input)
  let output = offset ? span('label', input.slice(0, offset)) : ''
  const table = tableSyntax(input, offset)
  if (table) regex = tokenRegex([...names, table.variable])
  let cursor = offset
  for (const fixed of [...(table?.spans ?? []), { start: input.length, end: input.length }]) {
    output += highlightCode(input, cursor, fixed.start, regex)
    if (fixed.kind) output += span(fixed.kind, input.slice(fixed.start, fixed.end))
    cursor = fixed.end
  }
  return output
}

// The tokens of input from `from` to `to`.
function highlightCode(input, from, to, regex) {
  let output = ''
  let cursor = from
  regex.lastIndex = from
  let match
  while ((match = regex.exec(input)) && match.index + match[0].length <= to) {
    output += escapeHtml(input.slice(cursor, match.index))
    const { groups } = match
    if (groups.comment || groups.quote) output += span('comment', groups.comment || groups.quote)
    else if (groups.base) output += span('base', groups.base)
    else if (groups.user) output += span('variable', groups.user)
    else if (groups.phrase) output += span('keyword', groups.phrase)
    else if (groups.lineRef) output += span('line-ref', groups.lineRef)
    else if (groups.number) output += span('number', groups.number)
    else if (groups.currency) output += span('currency', groups.currency)
    else if (groups.mathSymbol) output += span('function', groups.mathSymbol)
    else if (groups.operator) output += span('operator', groups.operator)
    else if (groups.word) {
      const lower = groups.word.toLowerCase()
      if (groups.word === 'a') output += span('builtin', groups.word)
      else if (KEYWORDS.has(lower)) output += span('keyword', groups.word)
      else if (CURRENCIES.has(lower)) output += span('currency', groups.word)
      else if (groups.word === 'G' || groups.word === 'e') output += span('function', groups.word)
      else if (FUNCTIONS.has(lower)) output += span('function', groups.word)
      else if (BUILTINS.has(lower)) output += span('builtin', groups.word)
      else if (UNITS.has(lower)) output += span('unit', groups.word)
      else if (/^[A-Z]{3,6}$/.test(groups.word)) output += span('currency', groups.word)
      else output += escapeHtml(groups.word)
    }
    cursor = match.index + match[0].length
  }

  return output + escapeHtml(input.slice(cursor, to))
}

export function renderCalculationFrame(rows, tables = EXAMPLE_TABLES) {
  const inputs = exampleKey(rows)
  const names = identifierContext(rows)
  const regex = tokenRegex(names)
  const lineTables = tables[inputs] ?? []
  const body = rows.map((row, index) => {
    const source = row ? highlightInput(row.input, regex, names) : ''
    const table = lineTables[index]
    // A table line: its "N values" chip, open, folds its table and graph
    // away (no script: the checkbox hides the next row).
    const result = table && row?.result
      ? `<label class="value-table-chip"><input type="checkbox" class="value-table-toggle" checked aria-label="Show the table and graph">${escapeHtml(row.result)}${CHEVRON}</label>`
      : row?.result ? escapeHtml(row.result) : ''
    const annotation = row?.result == null ? ' calculation-example__annotation' : ''
    const line = `<tr class="calculation-example__row${annotation}"><td class="calculation-example__input"><span class="calculation-example__source-wrap"><span class="calculation-example__line" aria-hidden="true">${index + 1}</span><code class="calculation-example__source">${source}</code></span></td><td class="calculation-example__result">${result}</td></tr>`
    return table
      ? `${line}<tr class="calculation-example__values"><td colspan="2">${valueTableHtml(table)}</td></tr>`
      : line
  }).join('')

  return `<figure class="calculation-example"><div class="calculation-example__titlebar"><img class="calculation-example__app-mark" src="/notes-calculator-icon.png" alt="" width="24" height="24"><span class="calculation-example__title">Notes Calculator</span><button class="calculation-example__copy" type="button" data-copy-text="${escapeAttribute(inputs)}" aria-label="Copy calculation inputs">Copy</button></div><table aria-label="Calculation example"><caption>Calculation example</caption><colgroup><col class="calculation-example__source-column"><col class="calculation-example__result-column"></colgroup><thead><tr><th scope="col">Calculation</th><th scope="col">Result</th></tr></thead><tbody>${body}</tbody></table></figure>`
}

function transform(node) {
  if (!node || typeof node !== 'object') return
  if (node.type === 'code') {
    const rows = parseCalculationFence(node.value, node.lang)
    if (rows) {
      node.type = 'html'
      node.value = renderCalculationFrame(rows)
      delete node.lang
      delete node.meta
    }
    return
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) transform(child)
  }
}

export function remarkCalculationExamples() {
  return transform
}
