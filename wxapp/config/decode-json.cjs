const { unzlibSync, strFromU8 } = require('fflate')

function unpackRows([order, groups]) {
  const cursors = groups.map(() => 0)
  return order.map(group => {
    const [keys, columns] = groups[group]
    const index = cursors[group]++
    return Object.fromEntries(keys.map((key, column) => [key, columns[column][index]]))
  })
}

module.exports = function decodeJson(payload, mode = 0) {
  const padding = Number(payload[0])
  const bytes = new Uint8Array((payload.length - 1) / 5 * 4 - padding)
  for (let source = 1, target = 0; source < payload.length; source += 5, target += 4) {
    let word = 0
    for (let index = source; index < source + 5; index++) {
      const code = payload.charCodeAt(index)
      word = word * 85 + code - 33 - (code >= 35 ? 1 : 0) - (code >= 93 ? 1 : 0)
    }
    bytes[target] = word >>> 24
    bytes[target + 1] = word >>> 16
    bytes[target + 2] = word >>> 8
    bytes[target + 3] = word
  }
  const value = JSON.parse(strFromU8(unzlibSync(bytes)))
  if (mode === 1) return unpackRows(value)
  if (mode === 2) {
    const [keys, object] = value
    for (const key of keys) object[key] = unpackRows(object[key])
    return object
  }
  return value
}
