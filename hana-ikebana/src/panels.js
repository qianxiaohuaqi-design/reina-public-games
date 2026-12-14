import { btn, ico, line, hint, heading, choice, range, sheet, icon, esc } from './ui.js'
import { catalog, vessels } from './model.js'
import { places } from './scene.js'
import { giftPane } from './gift.js'
const titles = {
  flowers: '花材',
  vessel: '花器与水',
  stems: '花枝与构图',
  light: '花房环境',
  stem: '修整花枝',
  source: '花的来处',
  gift: '寄一束花',
  save: '保存花作',
  library: '我的作品',
  help: '使用指南',
  credits: '摄影与制作',
  map: '探索花房',
  basket: '花篮',
  display: '花房展台',
  camera: '摄影',
}
export const scenes = { glass: '白昼玻璃', court: '借景庭院', arch: '南法拱窗' }
export const weathers = {
  sun: '晴天',
  cloud: '多云',
  overcast: '阴天',
  rain: '小雨',
  storm: '雷雨',
  snow: '落雪',
}
const presets = { spring: '疏枝', summer: '初夏', autumn: '暖秋', winter: '素雪' }
export const layouts = {
  spring: [
    ['bougainvillea', -0.21, 0.44],
    ['poppy', 0.204, 0.31],
    ['grass', 0.41, 0.12],
  ],
  summer: [
    ['hydrangea', -0.018, 0.285],
    ['delphinium', 0.17, 0.43],
    ['eucalyptus', -0.17, 0.345],
    ['daisy', 0.16, 0.236],
  ],
  autumn: [
    ['rose', 0.05, 0.315],
    ['peony', -0.094, 0.195],
    ['tulip', 0.174, 0.418],
    ['eucalyptus', -0.15, 0.456],
  ],
  winter: [
    ['orchid', 0.089, 0.345],
    ['poppy', -0.12, 0.248],
    ['grass', -0.235, 0.12],
  ],
}
// Editorial collections, not a claim about botanical flowering dates.
// A user photograph follows the visual family the user chose on import.
const seasonal = {
  spring: ['poppy', 'peony', 'tulip', 'daisy', 'rose'],
  summer: ['hydrangea', 'bougainvillea', 'delphinium', 'rose'],
  autumn: ['eucalyptus', 'daisy', 'rose', 'bougainvillea', 'grass'],
  winter: ['orchid', 'tulip', 'eucalyptus'],
}
function flowerRack({ photos, custom, stars = [], rackFilter }) {
  const entries = (list, origin) =>
    list.map((item, i) => ({
      item,
      i,
      origin,
      key: item.id || item.kind,
    }))
  const photoButtons = [...entries(custom, 'custom'), ...entries(photos, 'photos')]
    // Keep each thumbnail still when toggling its bookmark. Re-sort on the next visit.
    .sort((a, b) => Number(rackFilter.priority.has(b.key)) - Number(rackFilter.priority.has(a.key)))
    .map(({ item, i, origin, key }) => {
      const starred = stars.includes(key)
      const action = origin === 'custom' ? 'custom' : 'add'
      return `<div class="rackEntry" data-kind="${esc(item.kind)}" data-origin="${origin}" data-starred="${starred}">
     <button type="button" data-action="${action}:${i}" class="sample" aria-label="${esc(item.name)}" title="${esc(item.name)}">
       <img src="${esc(item.photo)}" alt="" loading="lazy" draggable="false"><span>${esc(item.name)}</span>
     </button>
     ${ico('star:' + key, (starred ? '取消收藏' : '收藏') + item.name, 'Bookmark', 'bookmark', 'aria-pressed="' + starred + '"')}
   </div>`
    })
    .join('')
  return `<div class="rackFilters">
    <div role="group" aria-label="花材来源">${[
      ['all', '全部'],
      ['starred', '收藏'],
      ['custom', '我的'],
    ]
      .map(
        ([filter, label]) =>
          `<button type="button" data-filter="${filter}" aria-pressed="${filter === 'all'}">${label}</button>`,
      )
      .join('')}</div>
    <label class="selectSeason"><select aria-label="季节">
       <option value="">四季</option><option value="spring">春日</option><option value="summer">盛夏</option>
       <option value="autumn">秋意</option><option value="winter">冬日</option>
     </select>${icon('ChevronDown')}</label>
  </div>
  <div class="samples">${photoButtons}</div>
  <p hidden class="emptyRack hint" role="status"></p>`
}
function bindRack(a, keep) {
  if (!keep || !a.rackFilter) a.rackFilter = { source: 'all', season: '', priority: new Set(a.stars) }
  const filter = a.rackFilter
  return (paper) => {
    const buttons = paper.querySelectorAll('[data-filter]')
    const select = paper.querySelector('.selectSeason select')
    const entries = paper.querySelectorAll('.rackEntry')
    const empty = paper.querySelector('.emptyRack')
    const refresh = () => {
      let count = 0
      for (const b of buttons) b.setAttribute('aria-pressed', String(filter.source === b.dataset.filter))
      for (const el of entries) {
        const { kind, origin, starred } = el.dataset
        const match =
          filter.source === 'all' ||
          filter.source === origin ||
          (filter.source === 'starred' && starred === 'true')
        el.hidden = !match || (!!filter.season && !seasonal[filter.season].includes(kind))
        if (!el.hidden) count++
      }
      empty.hidden = count > 0
      empty.textContent = filter.season
        ? '这个季节没有匹配的花材。试试切回「四季」。'
        : filter.source === 'custom'
          ? '点「从照片摘花」，把喜欢的花收入相册。'
          : '点花名旁的书签，即可收藏这枝花。'
    }
    select.value = filter.season
    select.onchange = () => {
      filter.season = select.value
      refresh()
    }
    for (const b of buttons)
      b.onclick = () => {
        filter.source = b.dataset.filter
        refresh()
      }
    refresh()
  }
}

function stemControls(f) {
  const slider = (j, n, lo, hi) =>
    range(
      'stem.' + j,
      n,
      lo,
      hi,
      1,
      Math.round(f[j] * (j === 'turn' ? 180 / Math.PI : 100)),
      j === 'turn' ? '°' : 'xyz'.includes(j) ? ' cm' : '%',
    )
  return `<div class="stemTools">
   ${btn('cut', '剪短', 'Shears')}${btn('source', '来处', 'BookOpen')}${btn('replace', '换花', 'Sprig')}${btn('dupe', '复制', 'Copy')}${btn('remove', '拔出', 'Trash2')}
   </div>
   ${slider('y', '高度', 12, 72)}${slider('turn', '朝向', -180, 180)}
   <details>
    <summary>${icon('SlidersHorizontal')}精细调节${icon('ChevronDown')}</summary>
    ${slider('x', '左右', -50, 50)}${slider('z', '前后', -32, 32)}${slider('bend', '弯曲', -100, 100)}${slider('scale', '大小', 50, 160)}
    ${f.kind === 'grass' ? '' : slider('open', '开放', 0, 100) + slider('leaves', '枝叶', 0, 100)}
    ${line(`<label class="row">花色　<input aria-label="花色" data-range="stem.color" type="color" value="${esc(f.color || '#dd9988')}"></label>`, btn('natural', '恢复原色'), f.kind === 'grass' ? '' : btn('pluck', '摘叶', 'Leaf'))}
    ${line(btn('stems', '所有花枝', 'ArrowLeft'), btn('close', '完成', 'Check', 'primary'))}
   </details>`
}

export function drawPanel(k, a, keep) {
  const { h, s, g, photos, custom, works, basket, credits, stored, picked, replaceId, stand, edge } = a
  const w = h.value,
    f = w.stems.find((v) => v.id === picked)
  const name = (f) => custom.find((p) => p.id === f.source)?.name || catalog[f.kind]
  const sample = () =>
    line(btn('preset:initial', '初始花作', 'RotateCcw'), btn('clear', '清空花器', 'Trash2'))
  let body = '',
    title = titles[k]
  const options = {
    panel: k,
    side: ['flowers', 'vessel', 'stems'].includes(k) && s.view === 'edit' ? 'left' : 'right',
  }
  switch (k) {
    case 'flowers':
      title = replaceId ? '替换花枝' : '花材架'
      options.onReady = bindRack(a, keep)
      body =
        line(btn('upload', '从照片摘花', 'ImagePlus', 'primary'), btn('toGarden', '去花园', 'Sprig')) +
        (replaceId ? hint('选择新的花材，原有位置会保留。') : '') +
        flowerRack(a) +
        line(btn('grass', '线叶', 'Leaf'), btn('basket', '花篮 · ' + basket.length, 'Hand')) +
        line(btn('stems', '花枝与构图', 'SlidersHorizontal'), btn('credits', '照片来源', 'Images'))
      break
    case 'stems':
      body =
        heading('花器里 · ' + w.stems.length + ' 枝') +
        (w.stems.length
          ? w.stems.map((v, i) => btn('stem:' + v.id, i + 1 + '　' + name(v), 'Leaf', 'wide')).join('')
          : hint('打开相册，选择第一枝花。')) +
        heading('参考构图') +
        choice('preset', presets, '') +
        sample() +
        line(btn('flowers', '添加花材', 'Plus'))
      break
    case 'stem':
      if (!f) return
      title = name(f)
      // Set the card opposite the selected flower. Keep it still during slider input.
      if (!keep || a.stemCard?.id !== f.id) {
        const x = g.stemPos(f.id).x
        a.stemCard = { id: f.id, side: x >= innerWidth / 2 ? 'left' : 'right' }
      }
      options.side = a.stemCard.side
      body = stemControls(f)
      break
    case 'source': {
      if (!f) return
      const p = custom.find((p) => p.id === f.source) || photos.find((p) => p.kind === f.kind)
      body =
        (p ? `<img class="preview" src="${esc(p.photo)}" alt="${esc(name(f))}">` : '') +
        (p?.cut ? `<img style="height:64px" src="${esc(p.cut)}" alt="摘花选区">` : '') +
        heading(
          esc(name(f)) + '　·　' + (f.source === 'garden' ? '亲手采摘' : p?.cut ? '我的照片' : '花材图鉴'),
        ) +
        hint('写下时间、地点或想记住的瞬间。笔记只保存在本机。') +
        `<textarea id="memory" maxlength="320" aria-label="花枝笔记" placeholder="那天，花开在……">${esc(f.memory)}</textarea>` +
        line(btn('stem:' + f.id, '返回花枝', 'ArrowLeft'), btn('remember', '保存回忆', 'Heart', 'primary'))
      break
    }
    case 'vessel':
      body =
        heading('器形') +
        choice('vase', vessels, w.vessel) +
        range('work.size', '大小', 72, 135, 1, w.size * 100, '%') +
        line(
          `<label class="row">器色　<input data-range="work.glaze" type="color" aria-label="器色" value="${w.glaze || '#fffaee'}"></label>`,
          btn('unglaze', '恢复釉色'),
        ) +
        heading('水面') +
        range('work.water', '水位', 0, 100, 1, w.water * 100, '%') +
        line(btn('pour', '加水', 'Droplets'), btn('drain', '倒空')) +
        hint('轻点水面可以拨动涟漪。拖动花器旋转，滚轮或双指缩放。')
      break
    case 'light':
      body =
        heading('空间') +
        choice('theme', scenes, s.theme) +
        heading('天色') +
        choice('weather', weathers, s.weather) +
        range('setting.hour', '时间', 0, 23.9, 0.1, s.hour, ' h') +
        line(
          btn('realtime', s.realtime ? '停止同步' : '跟随本地时间', 'Sun', s.realtime ? 'chosen' : ''),
          btn('window', s.windowOpen ? '关窗' : '开窗', 'Wind'),
        ) +
        range('setting.wind', '风力', 0, 100, 1, s.wind * 100, '%') +
        heading('声音与动态') +
        line(
          btn('sound', a.audio.enabled ? '静音' : '自然声', 'Volume2', a.audio.enabled ? 'chosen' : ''),
          btn('music', '音乐', 'Music', s.music ? 'chosen' : ''),
          btn('motion', s.motion ? '减少动态' : '开启动态'),
        ) +
        range('setting.volume', '音量', 0, 100, 1, s.volume * 100, '%') +
        heading('画质') +
        choice('quality', ['流畅', '中', '高', '极高', '电影'], s.quality) +
        hint('在花房中可看见完整的建筑、窗外天气与花园。桌前会随时刻与天气改变采光。')
      break
    case 'save':
      body =
        `<img class="preview" src="${g.snapshot()}" alt="当前花作">` +
        heading('作品名称') +
        `<input id="workTitle" type="text" aria-label="作品名称" maxlength="36" value="${esc(w.title)}">` +
        line(
          btn('saveAs', '另存作品', 'Save', stored ? '' : 'primary'),
          stored ? btn('overwrite', '更新作品', 'Check', 'primary') : '',
        ) +
        hint('作品与照片保存在当前浏览器。清除网站数据会移除本机收藏。')
      break
    case 'library':
      body =
        (works.length
          ? works
              .map(
                (v) =>
                  `<article><img class="preview" src="${v.cover}" alt=""><h3 class="workName">${esc(v.work.title)}</h3>${hint(new Date(v.at).toLocaleString('zh-CN') + '　·　' + v.work.stems.length + ' 枝')}${line(btn('load:' + v.id, '继续创作', 'PenLine'), btn('place:' + v.id, '摆放', 'House'), ico('delete:' + v.id, '删除作品', 'Trash2'))}</article><hr>`,
              )
              .join('')
          : hint('这里收藏你亲手完成的花作。点右上角书签即可保存。')) +
        line(btn('save', '保存花作', 'Bookmark'), btn('loadGift', '打开花礼文件', 'Gift')) +
        line(btn('backUp', '备份本机作品', 'Download'), btn('restore', '导入备份', 'Upload'))
      break
    case 'gift':
      body = giftPane(a.card, g.snapshot(520), a.link)
      break
    case 'camera':
      body =
        heading('布景') +
        choice('background', { room: '花房', white: '白底', alpha: '透明 PNG' }, g.photo.bg) +
        range('photo.fov', '视野', 20, 66, 1, g.photo.fov, '°') +
        range('photo.exposure', '曝光', 0.4, 2, 0.1, g.photo.exposure) +
        range('photo.focus', '焦点高度', 0, 115, 1, Math.round(g.photo.focus * 100), ' cm') +
        range('photo.aperture', '景深虚化', 0, 100, 1, g.photo.aperture, '%') +
        heading('图片长边') +
        choice('edge', { 1920: '1920', 2560: '2560', 3840: '3840' }, edge) +
        hint(
          '点花枝对焦。拖动调整角度，滚轮缩放，按住 Shift 拖动平移。景深和透明背景用于导出的照片，录制保留实时画面。',
        ) +
        line(btn('snapshot', '导出照片', 'Camera', 'primary'), btn('home', '复位', 'Focus'))
      break
    case 'map':
      body =
        choice('goto', places, a.stop) +
        hint('拖动环视，WASD 或左下方向键走动。点物品互动，也可对准物品按 E。花园入口在工作台左侧。') +
        line(btn('light', '环境设置', 'Sun'))
      break
    case 'basket':
      body =
        (basket.length
          ? hint('选择花枝带到工作台。采过的花材可以重复取用。') +
            basket.map((v, i) => btn('plant:' + i, catalog[v.kind], 'Leaf', 'wide')).join('')
          : hint('走到花园，点击一枝花把它放进花篮。')) +
        line(
          btn('toGarden', '去花园', 'Compass'),
          btn('plantAll', '全部插入', 'Flower2', '', basket.length ? '' : 'disabled'),
        )
      break
    case 'display':
      body =
        hint(stand ? '展台上正摆着「' + esc(stand.title) + '」。' : '可以把正在创作的花摆到身后的展台。') +
        line(
          btn('arrange', '摆放当前作品', 'House'),
          btn('standClear', '收起展品', '', '', stand ? '' : 'disabled'),
        ) +
        line(btn('library', '从作品集选择', 'LibraryBig'))
      break
    case 'help':
      body =
        heading('从相册摘花') +
        hint(
          '点照片自动插入，或把照片中的花拖到浅盘上方。左右翻页，点相册旁的加号导入个人照片。花材架里的书签可以收藏花材，也可以按季节选花。',
        ) +
        heading('布置与修剪') +
        hint(
          '点一枝花调节高度和朝向，展开「精细调节」可改变前后位置、弯曲和花色。点水壶加水，点水面拨动涟漪。',
        ) +
        heading('连续修剪') +
        hint(
          '从桌上或底栏拖起剪刀，对准枝叶松手。也可以拿起后连续点剪。点「放回」、点鼠标右键或按 Esc 收起。',
        ) +
        hint(
          '「精剪」可剪外瓣和花头。点落在插花桌上的花头或侧枝可重插，点散叶可移除。桌上保留最近八件，误剪可撤销。',
        ) +
        heading('视角与快捷键') +
        hint(
          '拖动空白处旋转，滚轮或双指缩放，Shift 拖动平移。花房里用 WASD 移动，E 互动。Ctrl + Z 撤销，Ctrl + Y 重做。H 隐藏操作，Esc 返回。',
        ) +
        line(btn('credits', '来源与致谢', 'ExternalLink'), btn('reset', '恢复示例', 'RotateCcw'))
      break
    case 'credits':
      body =
        hint(
          '拾花 · 原创三维花艺工作室。摘花灵感来自 Renee Du 的 <a href="https://renee-du.github.io/bouquet/ikebana/" target="_blank" rel="noopener">Camera Roll Ikebana</a>。',
        ) +
        hint(
          '相册使用 Wikimedia Commons 摄影作品，转为 WebP，页面裁切显示。图片沿用下列各自的许可。远景含 AI 生成图，花材与空间为程序建模。',
        ) +
        credits
          .map((v) =>
            hint(
              `<a href="${esc(v.link)}" target="_blank" rel="noopener">${catalog[v.kind]}</a>　${esc(v.author)} · <a href="${esc(v.terms)}" target="_blank" rel="noopener">${esc(v.license)}</a>`,
            ),
          )
          .join('') +
        hint('使用 Three.js、Lucide 与 fflate。') +
        line(btn('help', '使用指南'))
      break
    default:
      return
  }
  sheet(title, body, keep, options)
}
