const { constants, deflateSync } = require('node:zlib')

function encodeBase85(bytes) {
  const padding = (4 - bytes.length % 4) % 4
  const source = padding ? Buffer.concat([bytes, Buffer.alloc(padding)]) : bytes
  let encoded = String(padding)
  for (let offset = 0; offset < source.length; offset += 4) {
    let word = source.readUInt32BE(offset)
    let block = ''
    for (let digitIndex = 0; digitIndex < 5; digitIndex++) {
      const digit = word % 85
      // Printable ASCII, skipping the double quote and backslash in JS literals.
      block = String.fromCharCode(33 + digit + (digit > 0 ? 1 : 0) + (digit >= 58 ? 1 : 0)) + block
      word = Math.floor(word / 85)
    }
    encoded += block
  }
  return encoded
}

// Store repeated table rows column-wise before deflating. Each key order is
// preserved as a separate shape; the original row order is recorded explicitly.
function packRows(rows) {
  if (!Array.isArray(rows) || rows.length < 8 ||
    rows.some(row => !row || typeof row !== 'object' || Array.isArray(row))) return null
  const shapes = new Map()
  const groups = []
  const order = []
  for (const row of rows) {
    const keys = Object.keys(row)
    const signature = JSON.stringify(keys)
    let group = shapes.get(signature)
    if (group === undefined) {
      group = groups.length
      shapes.set(signature, group)
      groups.push([keys, keys.map(() => [])])
    }
    order.push(group)
    keys.forEach((key, index) => groups[group][1][index].push(row[key]))
  }
  return [order, groups]
}

function packTables(value) {
  const root = packRows(value)
  if (root) return [1, root]
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const keys = []
  const packed = { ...value }
  for (const key of Object.keys(value)) {
    const table = packRows(value[key])
    if (table) {
      keys.push(key)
      packed[key] = table
    }
  }
  return keys.length ? [2, [keys, packed]] : null
}

function compress(json) {
  const input = Buffer.from(json)
  const normal = deflateSync(input, { level: 9 })
  const filtered = deflateSync(input, { level: 9, strategy: constants.Z_FILTERED })
  const shortWindow = deflateSync(input, { level: 9, strategy: constants.Z_FILTERED, windowBits: 13 })
  return [normal, filtered, shortWindow].reduce((best, candidate) => candidate.length < best.length ? candidate : best)
}

// Keep data synchronous for existing stores/calculators. Only the code-package
// representation changes; JSON values and the shared App sources stay intact.
module.exports = function compressedJson(source) {
  const value = JSON.parse(source)
  const json = JSON.stringify(value)
  const plain = `module.exports = ${json};`
  if (Buffer.byteLength(json) < 1024) return plain
  const wrap = (data, mode = 0) => `module.exports = require(${JSON.stringify(require.resolve('./decode-json.cjs'))})(${JSON.stringify(encodeBase85(compress(data)))}${mode ? ',' + mode : ''});`
  const candidates = [plain, wrap(json)]
  const tables = packTables(value)
  if (tables) candidates.push(wrap(JSON.stringify(tables[1]), tables[0]))
  // Keep the smallest complete representation, not just the compressed bytes.
  return candidates.reduce((best, candidate) => Buffer.byteLength(candidate) < Buffer.byteLength(best) ? candidate : best)
}
