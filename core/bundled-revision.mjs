import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'

const data = new URL('./src/data/', import.meta.url)
const output = new URL('./src/resources/bundledRevision.ts', import.meta.url)
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const files = readdirSync(data).filter(file => file.endsWith('.json')).sort()
const hashes = Object.fromEntries(files.map(name => [name, hash(JSON.parse(readFileSync(new URL(name,data),'utf8')))]))
const source = "// SHA-256 of the sorted fallback table hashes.\nexport const bundledRevision = '" + hash(hashes) + "'\n"
if (readFileSync(output,'utf8').replaceAll('\r\n','\n') !== source) writeFileSync(output, source)

