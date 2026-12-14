import { btn, line, hint, heading, choice, esc, toast } from './ui.js'
import { pack } from './library.js'
import { download } from './camera.js'
export const papers = ['#e7d7ba', '#ead1ce', '#cbd7c2', '#c8d4df']
export const ribbons = ['#9c4e4a', '#5a7048', '#866440', '#4e6580']
const svgNS = 'http://www.w3.org/2000/svg'
export function letter(card) {
  const l = document.createElement('article')
  l.className = 'greeting'
  l.innerHTML = `<small>${esc(card.to || '给你')}</small><p>${esc(card.message || '见花如面。')}</p><small>${esc(card.from || '拾花')}</small>`
  return l.outerHTML
}
function folded(card) {
  const el = document.createElement('div')
  el.className = 'parcel'
  el.style.setProperty('--wrap', papers[card.paper])
  el.style.setProperty('--silk', ribbons[card.ribbon])
  el.innerHTML = `<div class="fold leftFold"></div><div class="fold rightFold"></div><div class="band"></div><svg class="bow" viewBox="0 0 200 120" xmlns="${svgNS}"><g fill="none" stroke="var(--silk)" stroke-width="14" stroke-linecap="round"><path d="M98 62C-15 -21 22 104 99 60C204 -28 180 108 98 60C69 66 71 103 37 101M99 60Q135 60 146 104"/></g><g stroke="#ffffff57" stroke-width="2" fill="none"><path d="M98 59C-15 -24 22 101 99 57C204 -31 180 105 98 57C69 63 71 100 37 98M99 57Q135 57 146 101"/></g><rect x="86" y="44" width="27" height="28" rx="9" fill="var(--silk)" stroke="#ffffff60"/></svg>`
  return el.outerHTML
}
export function giftPane(card, preview, link = '') {
  const swatches = (act, list, value, labels) =>
    `<div class="row line">${list.map((c, i) => btn(act + ':' + i, labels[i], i === value ? 'Check' : '', 'swatch', 'style="background:' + c + '" aria-pressed="' + (i === value) + '"')).join('')}</div>`
  return (
    `<div class="giftPreview"><img src="${preview}" alt="花礼预览">${card.wrapped ? folded(card) : ''}</div>` +
    choice('wrap', { yes: '包好花礼', no: '直接赏花' }, card.wrapped ? 'yes' : 'no') +
    (card.wrapped
      ? heading('包装纸') +
        swatches('paper', papers, card.paper, ['牛皮', '樱粉', '浅绿', '雾蓝']) +
        heading('缎带') +
        swatches('ribbon', ribbons, card.ribbon, ['枣红', '苔绿', '琥珀', '海蓝'])
      : '') +
    heading('随花贺卡') +
    `<input type="text" data-card="to" aria-label="收件人" placeholder="写给谁" maxlength="30" value="${esc(card.to)}"><textarea data-card="message" maxlength="160" aria-label="赠言" placeholder="想对对方说的话">${esc(card.message)}</textarea><input type="text" data-card="from" placeholder="署名" maxlength="30" aria-label="署名" value="${esc(card.from)}">` +
    line(btn('pregift', '预览', 'Eye'), btn('share', '生成链接', 'Share2', 'primary')) +
    line(btn('webGift', '导出独立花礼网页', 'Download', 'primary')) +
    (link
      ? `<input type="text" id="giftURL" aria-label="分享链接" readonly value="${esc(link)}">` +
        line(btn('copylink', '复制链接', 'Copy'))
      : '') +
    hint(
      '仅包含花型、花色、布局和贺卡。个人照片和花枝笔记留在本机。' +
        (location.protocol === 'file:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
          ? '链接仅限本机使用。将独立网页发给朋友，对方可用桌面浏览器直接打开。'
          : '持有链接即可查看贺卡。'),
    ) +
    line(btn('giftFile', '保存 .hana', 'Download'), btn('loadGift', '打开 .hana', 'MailOpen'))
  )
}
export function shareURL(work, card) {
  const u = new URL(location.href)
  u.search = ''
  u.hash = 'gift=' + pack(work, card)
  return u.href
}
// Generate only from the pristine app shell. The live DOM may contain unrelated photos or notes.
export async function saveWebGift(work, card) {
  const token = pack(work, card)
  const app = globalThis.HANA_SHELL
    ? globalThis.HANA_SHELL.replace('__HANA_RUN__', () => document.getElementById('hana-run').textContent)
    : await (await fetch('./拾花.html')).text()
  if (!app.includes('id="hana-run"') || !app.includes('<meta name="hana-gift" content="">'))
    throw Error('此版本没有离线网页包，请使用花礼文件。')
  const html = app.replace(
    '<meta name="hana-gift" content="">',
    '<meta name="hana-gift" content="' + token + '">',
  )
  download(new Blob([html], { type: 'text/html;charset=utf-8' }), '送你一束花.html')
}
export function saveGift(w, c) {
  download(new Blob([pack(w, c)], { type: 'text/plain' }), '一束花.hana')
}
export function openPresent(card, onEnd, cardOnly = false) {
  const d = document.createElement('dialog')
  d.className = 'present'
  d.innerHTML = `<div class="giftInner">${letter(card)}${!cardOnly && card.wrapped ? folded(card) : ''}</div><div class="presentFoot"></div>`
  document.body.append(d)
  let open = cardOnly || !card.wrapped
  const next = () => {
    d.querySelector('.presentFoot').innerHTML = open
      ? btn('open', '欣赏花作', 'Flower2', 'primary')
      : btn('unwrap', '拉开缎带', 'Gift', 'primary')
  }
  next()
  function reveal() {
    open = true
    d.classList.add('revealed')
    next()
    d.querySelector('button').focus()
  }
  let start
  d.onpointerdown = (e) => {
    if (!open && e.target.closest('.parcel')) {
      start = e.clientX
      d.setPointerCapture(e.pointerId)
    }
  }
  d.onpointermove = (e) => {
    if (!open && start !== undefined && Math.abs(e.clientX - start) > 56) {
      reveal()
      start = undefined
    }
  }
  d.onpointerup = () => (start = undefined)
  d.onclick = (e) => {
    const a = e.target.closest('button')?.dataset.action
    if (a === 'unwrap') reveal()
    if (a === 'open') d.close()
  }
  d.onclose = () => {
    d.remove()
    onEnd()
  }
  d.showModal()
}
