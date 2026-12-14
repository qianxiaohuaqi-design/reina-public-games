import {build} from 'esbuild'
import {readFile,writeFile,mkdir} from 'node:fs/promises'

const read=path=>readFile(path,'utf8')
const license=await read('node_modules/three/LICENSE')
async function render(key,define={}){
 const js=(await build({entryPoints:[key+'/main.js'],bundle:true,format:'iife',target:'es2022',write:false,define,minify:true,legalComments:'inline'})).outputFiles[0].text
 const css=await read(key+'/style.css')
 const html=(await read(key+'/index.html')).replace(/<link rel="stylesheet".*?\/?>/,()=>'<style>'+css+'</style>')
  .replace(/<script type="module" src="\.\/main\.js"><\/script>/,()=>'<script>'+js.replace(/<\/script/gi,'<\\/script')+'</script>')
 if(!html.includes('<style>')||!html.includes(js.slice(0,80))||/<script[^>]+src=/.test(html))throw new Error('入口未完整内嵌 '+key)
 return html+'\n<!--\n'+license+'\n-->\n'
}
await mkdir('dist',{recursive:true})
await writeFile('dist/index.html',await render('game'))
