// 自动同步自《你画我猜_绘画接龙中文题库_2750题.md》（2750 题 · 5 个一级类 · 24 个二级类）
export const WORD_TAXONOMY = [
  {
    "id": "基础事物",
    "name": "基础事物",
    "icon": "🌿",
    "desc": "动物、植物、美食、日常用品、交通与建筑",
    "count": 800,
    "children": [
      {
        "id": "基础事物/动物",
        "name": "动物",
        "parent": "基础事物",
        "count": 150
      },
      {
        "id": "基础事物/植物",
        "name": "植物",
        "parent": "基础事物",
        "count": 100
      },
      {
        "id": "基础事物/食物饮品",
        "name": "食物饮品",
        "parent": "基础事物",
        "count": 150
      },
      {
        "id": "基础事物/日常用品",
        "name": "日常用品",
        "parent": "基础事物",
        "count": 150
      },
      {
        "id": "基础事物/交通工具",
        "name": "交通工具",
        "parent": "基础事物",
        "count": 80
      },
      {
        "id": "基础事物/建筑与地点",
        "name": "建筑与地点",
        "parent": "基础事物",
        "count": 100
      },
      {
        "id": "基础事物/自然与天文",
        "name": "自然与天文",
        "parent": "基础事物",
        "count": 70
      }
    ]
  },
  {
    "id": "人物与行为",
    "name": "人物与行为",
    "icon": "🏃",
    "desc": "职业角色、日常动作、运动表情与互动场景",
    "count": 500,
    "children": [
      {
        "id": "人物与行为/人物与职业",
        "name": "人物与职业",
        "parent": "人物与行为",
        "count": 100
      },
      {
        "id": "人物与行为/日常动作",
        "name": "日常动作",
        "parent": "人物与行为",
        "count": 150
      },
      {
        "id": "人物与行为/体育运动",
        "name": "体育运动",
        "parent": "人物与行为",
        "count": 100
      },
      {
        "id": "人物与行为/情绪与表情",
        "name": "情绪与表情",
        "parent": "人物与行为",
        "count": 80
      },
      {
        "id": "人物与行为/人体与外貌",
        "name": "人体与外貌",
        "parent": "人物与行为",
        "count": 70
      }
    ]
  },
  {
    "id": "语言与文化",
    "name": "语言与文化",
    "icon": "🧠",
    "desc": "成语俗语、历史神话、古诗名著与地名",
    "count": 450,
    "children": [
      {
        "id": "语言与文化/四字成语",
        "name": "四字成语",
        "parent": "语言与文化",
        "count": 200
      },
      {
        "id": "语言与文化/俗语与歇后语",
        "name": "俗语与歇后语",
        "parent": "语言与文化",
        "count": 100
      },
      {
        "id": "语言与文化/神话与历史",
        "name": "神话与历史",
        "parent": "语言与文化",
        "count": 100
      },
      {
        "id": "语言与文化/节日与习俗",
        "name": "节日与习俗",
        "parent": "语言与文化",
        "count": 50
      }
    ]
  },
  {
    "id": "流行文化",
    "name": "流行文化",
    "icon": "🔥",
    "desc": "动漫二次元、影视综艺、游戏与网络热梗",
    "count": 400,
    "children": [
      {
        "id": "流行文化/动漫角色",
        "name": "动漫角色",
        "parent": "流行文化",
        "count": 100
      },
      {
        "id": "流行文化/电子游戏",
        "name": "电子游戏",
        "parent": "流行文化",
        "count": 100
      },
      {
        "id": "流行文化/影视与文学",
        "name": "影视与文学",
        "parent": "流行文化",
        "count": 100
      },
      {
        "id": "流行文化/网络热梗",
        "name": "网络热梗",
        "parent": "流行文化",
        "count": 100
      }
    ]
  },
  {
    "id": "趣味绘画接龙",
    "name": "趣味绘画接龙",
    "icon": "🔗",
    "desc": "脑洞主语+动作场景，传画本爆笑歪楼专用",
    "count": 600,
    "children": [
      {
        "id": "趣味绘画接龙/动物拟人",
        "name": "动物拟人",
        "parent": "趣味绘画接龙",
        "count": 150
      },
      {
        "id": "趣味绘画接龙/搞笑生活",
        "name": "搞笑生活",
        "parent": "趣味绘画接龙",
        "count": 150
      },
      {
        "id": "趣味绘画接龙/奇幻与荒诞",
        "name": "奇幻与荒诞",
        "parent": "趣味绘画接龙",
        "count": 150
      },
      {
        "id": "趣味绘画接龙/多角色互动",
        "name": "多角色互动",
        "parent": "趣味绘画接龙",
        "count": 150
      }
    ]
  }
];

export const ALL_SUBCATEGORY_IDS = WORD_TAXONOMY.flatMap(g => g.children.map(c => c.id));

export function getDefaultSelectedSubIds(gameMode = 'classic') {
	if (gameMode === 'relay') {
		// 绘画接龙默认选中「趣味绘画接龙」全部 4 个二级分类（600 题），可自由增减任意一级/二级分类组合
		const relayGroup = WORD_TAXONOMY.find(g => g.id === '趣味绘画接龙');
		return relayGroup ? relayGroup.children.map(c => c.id) : ALL_SUBCATEGORY_IDS.slice();
	}
	// 经典模式默认选中除「趣味绘画接龙」超长句外的 4 大类（20 个二级分类 · 2,150 题），同样支持自由组合
	return WORD_TAXONOMY
		.filter(g => g.id !== '趣味绘画接龙')
		.flatMap(g => g.children.map(c => c.id));
}

export function summarizeWordSelection(selectedIds = []) {
	const set = new Set(selectedIds || []);
	if (set.size === 0 || set.size >= ALL_SUBCATEGORY_IDS.length) {
		const total = WORD_TAXONOMY.reduce((s, g) => s + g.count, 0);
		return { label: `全部词库 (${total}题)`, totalWords: total, selectedSubCount: ALL_SUBCATEGORY_IDS.length };
	}
	const parts = [];
	let totalWords = 0;
	for (const g of WORD_TAXONOMY) {
		const matched = g.children.filter(c => set.has(c.id));
		if (!matched.length) continue;
		matched.forEach(c => { totalWords += c.count; });
		if (matched.length === g.children.length) {
			parts.push(g.name);
		} else {
			parts.push(...matched.map(c => c.name));
		}
	}
	const preview = parts.slice(0, 3).join(' + ') + (parts.length > 3 ? ` 等${parts.length}项` : '');
	return { label: `${preview} (${totalWords}题)`, totalWords, selectedSubCount: set.size };
}
