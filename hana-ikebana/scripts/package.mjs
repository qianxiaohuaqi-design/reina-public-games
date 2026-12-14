import fs from 'node:fs/promises'
import { build } from 'esbuild'
import { kinds } from '../src/model.js'
const read = (p) => fs.readFile(p, 'utf8')
const url = async (p, mime) => 'data:' + mime + ';base64,' + (await fs.readFile(p)).toString('base64')
const files = {
  lake: await url('src/architecture/lake.webp', 'image/webp'),
  credits: await url('public/photos/credits.json', 'application/json'),
}
for (const kind of kinds.filter((k) => k !== 'grass'))
  files[kind] = await url('public/photos/' + kind + '.webp', 'image/webp')
const icon = await url('public/hana.svg', 'image/svg+xml')
const css = await read('src/style.css')
const html = (await read('index.html'))
  .replaceAll('./hana.svg', () => icon)
  .replace(/<link rel="stylesheet" href="\.\/src\/style\.css"\s*\/?>/, () => '<style>' + css + '</style>')
  .replace(
    /<script type="module" src="\.\/src\/main\.js"><\/script>/,
    '<script id="hana-run">__HANA_RUN__</script>',
  )
  .replace(/<meta name="hana-gift" content=""\s*\/?>/, '<meta name="hana-gift" content="">')
if (!html.includes('__HANA_RUN__') || html.includes('./src/')) throw Error('Unexpected index layout')
const modules = ['three', 'lucide', 'fflate']
const notices = (
  await Promise.all(modules.map(async (m) => m + '\n' + (await read('node_modules/' + m + '/LICENSE'))))
).join('\n\n')
const compiled = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'iife',
  write: false,
  minify: true,
  target: 'es2022',
  define: { 'import.meta.env.DEV': 'false', 'import.meta.url': 'location.href' },
})
const js = [
  '/*! ' + notices.replaceAll('*/', '* /') + ' */',
  'globalThis.HANA_SHELL=' + JSON.stringify(html) + ';',
  'globalThis.HANA_FILES=' + JSON.stringify(files) + ';',
  compiled.outputFiles[0].text,
]
  .join('\n')
  .replace(/<\/script/gi, '<\\/script')
const offline = html.replace('__HANA_RUN__', () => js)
await Promise.all([
  fs.writeFile('拾花.html', offline),
  fs.writeFile('dist/拾花.html', offline),
  fs.writeFile('dist/THIRD-PARTY.txt', notices),
])
console.log('独立工作室及花礼模板已构建 · ' + (Buffer.byteLength(offline) / 1048576).toFixed(2) + ' MiB')
