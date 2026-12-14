/**
 * Phase 3《小陶屋物语》主线剧情、6 位常客 NPC、订单与商店解锁静态数据目录。
 */

export const SHOP_LEVELS = [
  { level: 1, minRep: 0, title: "初开小铺", pedestalSlotsUnlocked: 1, perk: "开放 1 号精品展台策展，迎来首批街坊常客" },
  { level: 2, minRep: 180, title: "人气陶屋", pedestalSlotsUnlocked: 3, perk: "开放全部 3 尊展厅精品展台，解锁第二章客流与订单奖励加成" },
  { level: 3, minRep: 460, title: "名匠雅集", pedestalSlotsUnlocked: 3, perk: "可解锁三期「雅藏阁」私密茶陶厅与终章典藏茶席" }
];

export const STORY_CHAPTERS = [
  {
    chapter: 1,
    title: "第一章 · 初开窑火",
    subtitle: "用最初的三窑器物，让街角的灯光被邻里记住。",
    requiredCompleted: 0
  },
  {
    chapter: 2,
    title: "第二章 · 四方来客",
    subtitle: "展厅亮起暖灯，慕名而来的手艺人带着各自的故事推门入店。",
    requiredCompleted: 3
  },
  {
    chapter: 3,
    title: "第三章 · 一器传心",
    subtitle: "名窑釉色与典藏雅席落成，小陶屋成为真正安放记忆的所在。",
    requiredCompleted: 6
  }
];

export const STORY_NPCS = {
  grandma_lin: {
    id: "grandma_lin",
    name: "林婆婆",
    role: "老茶客 · 巷口旧邻居",
    avatar: "👵",
    unlockChapter: 1,
    bio: "住在小陶屋后巷的老茶客，最念旧时青瓷茶碗温润趁手的手感。",
    appearance: {
      hairColor: 0xd9d6d0,
      coatColor: 0x7b8c76,
      accentColor: 0xc98a5b,
      skinColor: 0xf4d8c1,
      accessory: "bun_shawl"
    },
    favoriteGlazes: ["celadon", "douqing", "ruyao"]
  },
  miss_hanami: {
    id: "miss_hanami",
    name: "花见小姐",
    role: "街角花艺师",
    avatar: "🌸",
    unlockChapter: 1,
    bio: "经营着两步之外的「风铃花舍」，总想给当季鲜枝找一只不抢风头的素雅花瓶。",
    appearance: {
      hairColor: 0x5c3e32,
      coatColor: 0xe2a8a4,
      accentColor: 0xf7efe4,
      skinColor: 0xfbe2cf,
      accessory: "ribbon_basket"
    },
    favoriteGlazes: ["moon", "tianbai", "pink", "fenqing"]
  },
  xiaoman: {
    id: "xiaoman",
    name: "小满",
    role: "插画系大三学生",
    avatar: "🎨",
    unlockChapter: 1,
    bio: "背着速写本四处找灵感的大学生，喜欢把海浪、小花和天蓝色留在日常杯子上。",
    appearance: {
      hairColor: 0x3b2d26,
      coatColor: 0x6f96b8,
      accentColor: 0xe6b95c,
      skinColor: 0xfae0cb,
      accessory: "beret"
    },
    favoriteGlazes: ["sky", "peacock", "cream"]
  },
  luchuan: {
    id: "luchuan",
    name: "陆川",
    role: "独立手冲咖啡师",
    avatar: "☕",
    unlockChapter: 2,
    bio: "在河岸开了一家只有六张吧台椅的咖啡馆，痴迷深沉窑变釉与厚实杯壁的保温感。",
    appearance: {
      hairColor: 0x2a2523,
      coatColor: 0x3f4c5c,
      accentColor: 0xa66b43,
      skinColor: 0xefd0b6,
      accessory: "apron"
    },
    favoriteGlazes: ["tenmoku", "chayemo", "jilan", "yaobian"]
  },
  azhe: {
    id: "azhe",
    name: "阿哲",
    role: "手作和菓子店主",
    avatar: "🍡",
    unlockChapter: 2,
    bio: "每天清晨揉豆沙的甜品师，喜欢用暖红或柔粉釉色的浅碗来盛季节限定的栗子羊羹。",
    appearance: {
      hairColor: 0x6b452f,
      coatColor: 0xd88864,
      accentColor: 0xf6ead6,
      skinColor: 0xf6dac2,
      accessory: "scarf"
    },
    favoriteGlazes: ["coral", "langyao", "pink", "junhong"]
  },
  kazama: {
    id: "kazama",
    name: "风间旅人",
    role: "器物专栏摄影师",
    avatar: "📷",
    unlockChapter: 3,
    bio: "走遍各地古窑址的旅行记录者，听说小陶屋的名声后专程推门造访。",
    appearance: {
      hairColor: 0x45413e,
      coatColor: 0x67727a,
      accentColor: 0xd4b26a,
      skinColor: 0xf1d5bc,
      accessory: "cloak_camera"
    },
    favoriteGlazes: ["ruyao", "yaobian", "jinshan", "celadon"]
  }
};

export const STORY_ORDERS = [
  // ===== 第一章：初开窑火 =====
  {
    id: "ch1_lin_teabowl",
    chapter: 1,
    npcId: "grandma_lin",
    isMainline: true,
    dispatchMode: "both",
    title: "一只顺手的早茶青瓷碗",
    greeting: "哎呀，新开的小陶屋里真暖和！我闻着窑火味就顺着巷口过来了。",
    requestText: "我家里那只老茶碗前阵子磕了个口子，想请你做一只敞口温润的「碗」，挂上青瓷、豆青或浅青釉就最合心意啦。我还随手画了张旧碗的样子给你参考。",
    referenceImage: {
      targetShape: "bowl",
      glazeHex: "#7fa08b",
      secondaryHex: "#eef4ea",
      pattern: "wave",
      motifColor: "#f7f4e9",
      caption: "林婆婆的旧茶碗简图 · 青瓷敞口碗"
    },
    requirements: {
      targetShape: "bowl",
      shapeLabel: "碗",
      preferredGlazes: ["celadon", "paleqing", "douqing", "fenqing", "ruyao"],
      preferredGlazeNames: ["青瓷", "浅青", "豆青", "粉青"],
      preferredHexes: ["#64907a", "#9dc3ad", "#8cab7c", "#8fb5a3"],
      requireDecor: false,
      decorHint: "素面就很耐看，点缀几笔细纹会更添雅致",
      minStability: 60
    },
    rewardCoins: 110,
    rewardRep: 55,
    rewardAffinity: 1,
    reactions: {
      S: "这只{器物}捧在掌心不沉也不烫，口沿修得真圆润！老婆子天天都要拿它泡龙井。",
      A: "这只{器物}端着正顺手，谢谢你这么用心烧出来。",
      B: "模样挺质朴，自家日常喝茶也挺好，我会好好收着的。",
      C: "虽然和我想象里略有出入，但手艺人的第一炉心意最珍贵，下次再来找你！"
    },
    letter: {
      id: "letter_ch1_lin",
      title: "茶香漫过窗台",
      body: "清早我拿你做的那只{器物}泡了明前茶。太阳一出来，碗沿就亮了一圈。巷口老邻居来串门，一眼就夸这器物有温度，我都帮你推荐小陶屋啦。",
      signOff: "巷口的林婆婆"
    }
  },
  {
    id: "ch1_hanami_vase",
    chapter: 1,
    npcId: "miss_hanami",
    isMainline: true,
    dispatchMode: "both",
    title: "衬一枝白桔梗的素净花瓶",
    greeting: "叮咚——你好呀！我在隔壁花舍总能听见这边清脆的风铃声。",
    requestText: "这周新到了一批特别清透的白桔梗，想要一只收颈优雅的「花瓶」，配月白、甜白、粉青或淡陶粉釉，留一点小花纹样就更灵动了。",
    referenceImage: {
      targetShape: "vase",
      glazeHex: "#cfd4c8",
      secondaryHex: "#f8eee9",
      pattern: "flower",
      motifColor: "#d68d9b",
      caption: "花舍剪报参考 · 月白小花瓶"
    },
    requirements: {
      targetShape: "vase",
      shapeLabel: "花瓶",
      preferredGlazes: ["moon", "tianbai", "pink", "fenqing", "cream"],
      preferredGlazeNames: ["月白", "甜白", "淡陶粉", "粉青"],
      preferredHexes: ["#cfd4c8", "#e9e4d4", "#d29884", "#8fb5a3"],
      requireDecor: true,
      decorHint: "在瓶身画几笔素雅花草或盖一枚小花纹章",
      minStability: 65
    },
    rewardCoins: 135,
    rewardRep: 65,
    rewardAffinity: 1,
    reactions: {
      S: "天哪，这收颈弧度刚好能托住花枝！摆在花舍橱窗里一定回头率超高！",
      A: "我把白桔梗往这只{器物}里一插，连柜台都亮堂了。",
      B: "瓶身挺可爱，稍微调整一下花枝高低就能插得很漂亮。",
      C: "带着手作独有的随性感，插干花应该会很有意思呢。"
    },
    letter: {
      id: "letter_ch1_hanami",
      title: "橱窗里的新风景",
      body: "把你的花瓶摆上花舍木架的第一天，就有三位客人问瓶子是不是也能买。我笑着说这可是隔壁小陶屋的独家定制，他们说周末要来逛你们的展厅呢。",
      signOff: "风铃花舍 · 花见"
    }
  },
  {
    id: "ch1_xiaoman_cup",
    chapter: 1,
    npcId: "xiaoman",
    isMainline: true,
    dispatchMode: "image",
    title: "小满递来的速写本草图",
    greeting: "老板好！我把想要的杯子直接画在速写纸上了，照着这张图帮我烧一只吧～",
    requestText: "照着速写本上的参考图制作即可。",
    referenceImage: {
      targetShape: "cup",
      glazeHex: "#84abd0",
      secondaryHex: "#e9f2fa",
      pattern: "wave",
      motifColor: "#ffffff",
      caption: "小满的手绘速写 · 蓝调海浪杯"
    },
    requirements: {
      targetShape: "cup",
      shapeLabel: "杯子",
      preferredGlazes: ["sky", "peacock", "jilan", "grey"],
      preferredGlazeNames: ["天蓝", "孔雀蓝", "深海蓝"],
      preferredHexes: ["#84abd0", "#1f5878", "#203863", "#6d7d8c"],
      requireDecor: true,
      decorHint: "画几道波浪、点点星光或盖章装点杯壁",
      minStability: 65
    },
    rewardCoins: 145,
    rewardRep: 70,
    rewardAffinity: 1,
    reactions: {
      S: "哇！！这就是我梦里的绘本杯！这只{器物}得画在扉页上，我连构图都想好了！",
      A: "手感超赞！这只{器物}摆在画桌边，熬夜画稿都有动力了。",
      B: "挺有个性的小杯子，放画桌边装热可可正合适！",
      C: "虽然有点歪歪扭扭的，但反而很像我速写本里的童趣线条，谢谢店主！"
    },
    letter: {
      id: "letter_ch1_xiaoman",
      title: "绘本第一页的小蓝杯",
      body: "我把你烧的这只{器物}画进了毕业绘本的第一页！导师夸这个道具特别有生活气息。等展厅摆满更多作品，我还要带同学一起来写生。",
      signOff: "正在赶稿的小满"
    }
  },

  // ===== 第二章：四方来客 =====
  {
    id: "ch2_luchuan_cup",
    chapter: 2,
    npcId: "luchuan",
    isMainline: true,
    dispatchMode: "text",
    title: "手冲埃塞豆的深釉品鉴杯",
    greeting: "听说这里能烧 1280℃ 的高温瓷？我专程从河岸那边走过来的。",
    requestText: "手冲浅烘豆需要聚香的「杯子」，釉色我希望沉稳一些——天目黑、茶叶末、深海蓝或曜变星夜都可以，稳重有分量最好。",
    requirements: {
      targetShape: "cup",
      shapeLabel: "杯子",
      preferredGlazes: ["tenmoku", "chayemo", "jilan", "yaobian", "qiepi"],
      preferredGlazeNames: ["天目黑", "茶叶末", "深海蓝", "曜变星夜"],
      preferredHexes: ["#241c16", "#4c5429", "#203863", "#1b2442"],
      requireDecor: false,
      decorHint: "极简暗纹或素釉窑变质感最能衬出咖啡脂光",
      minStability: 74
    },
    rewardCoins: 185,
    rewardRep: 85,
    rewardAffinity: 1,
    reactions: {
      S: "绝了，这只{器物}盛上新豆萃出的咖啡，杯口刚刚好聚香，堪比精品咖啡器具！",
      A: "这只{器物}握着真顺手，明天我就拿它给老客人们试新豆。",
      B: "扎实耐看，用来做日常手冲分享杯挺不错的。",
      C: "质感还需再磨一磨，不过高温釉的韵味已经出来了，下次继续切磋。"
    },
    letter: {
      id: "letter_ch2_luchuan",
      title: "河岸吧台的头牌品鉴杯",
      body: "今天用你的杯子出了一杯水洗耶加雪菲，常客说连花香都显得更清晰了。我把你的小陶屋名片摆在了收银台边，好器物值得被更多人看见。",
      signOff: "河岸咖啡 · 陆川"
    }
  },
  {
    id: "ch2_azhe_bowl",
    chapter: 2,
    npcId: "azhe",
    isMainline: true,
    dispatchMode: "both",
    title: "盛放秋日栗子羊羹的暖釉浅碗",
    greeting: "店主你好！花见小姐推荐我来的，说你们的釉色特别温柔。",
    requestText: "店里新做了红豆栗子甜品，想订一只敞口圆润的「碗」，用珊瑚红、郎窑红、淡陶粉或钧窑玫瑰釉，带一点精致纹样会特别衬点心！",
    referenceImage: {
      targetShape: "bowl",
      glazeHex: "#b5502f",
      secondaryHex: "#fbefe7",
      pattern: "dots",
      motifColor: "#fcebd2",
      caption: "和菓子盛器参考 · 暖红点纹浅碗"
    },
    requirements: {
      targetShape: "bowl",
      shapeLabel: "碗",
      preferredGlazes: ["coral", "langyao", "pink", "ginger", "junhong"],
      preferredGlazeNames: ["珊瑚红", "郎窑红", "淡陶粉", "钧窑玫瑰"],
      preferredHexes: ["#9c3d20", "#841d16", "#d29884", "#7d3657"],
      requireDecor: true,
      decorHint: "在碗外壁添一点花瓣、圆点或细线纹饰",
      minStability: 74
    },
    rewardCoins: 205,
    rewardRep: 95,
    rewardAffinity: 1,
    reactions: {
      S: "这只{器物}正好能盛三颗糯米团子！甜品都还没放进去就已经看着很美味了！",
      A: "碗沿圆润，拿来盛樱桃酪，客人们肯定会先拍照再动勺子。",
      B: "这只{器物}拿来盛季节限定的红豆汤很合适。",
      C: "虽然形制稍微奔放了一点，但手作器皿配手作点心也别有一番风味！"
    },
    letter: {
      id: "letter_ch2_azhe",
      title: "甜品柜台的人气合影碗",
      body: "新甜品配你的{器物}一上架就售罄啦！好多客人专门拍碗底和釉色问出处。我留了一盒刚出炉的抹茶栗子饼，下次进店带给你们尝。",
      signOff: "和菓子铺 · 阿哲"
    }
  },
  {
    id: "ch2_hanami_revisit",
    chapter: 2,
    npcId: "miss_hanami",
    isMainline: true,
    dispatchMode: "image",
    title: "秋日银杏枝的暖色长颈瓶",
    greeting: "又来打扰啦！这次我直接配好了秋日色卡与瓶型草图，你看看～",
    requestText: "对照花见小姐的秋日草图制作。",
    referenceImage: {
      targetShape: "vase",
      glazeHex: "#d9a441",
      secondaryHex: "#fbf4e2",
      pattern: "mountain",
      motifColor: "#6e4629",
      caption: "秋日色卡草图 · 姜黄山峦花瓶"
    },
    requirements: {
      targetShape: "vase",
      shapeLabel: "花瓶",
      preferredGlazes: ["ginger", "cream", "coral", "jinshan"],
      preferredGlazeNames: ["姜黄", "米黄", "珊瑚红", "金缮碎玉"],
      preferredHexes: ["#bd8627", "#d7af83", "#9c3d20", "#c4af82"],
      requireDecor: true,
      decorHint: "用画笔或印章添上秋意线条与花枝纹样",
      minStability: 76
    },
    rewardCoins: 225,
    rewardRep: 105,
    rewardAffinity: 2,
    reactions: {
      S: "你的手艺进步得太快了！线条与釉色浑然一体，这就是整个秋天的模样呀！",
      A: "太雅致了，我已经在想象插满金黄银杏叶的样子了。",
      B: "这只{器物}放在窗边，衬得银杏叶更亮了。",
      C: "带着质朴的手感，我用浅色干花来搭配它也很舒服。"
    },
    letter: {
      id: "letter_ch2_hanami",
      title: "银杏落满展厅前",
      body: "这两只不同季节的花瓶并排摆在花舍，像是记录着我们这条街一起走过的春夏秋冬。听说有一位很有名的器物摄影师最近也在打听小陶屋呢！",
      signOff: "老朋友 · 花见"
    }
  },

  // ===== 第三章：一器传心 =====
  {
    id: "ch3_kazama_vase",
    chapter: 3,
    npcId: "kazama",
    isMainline: true,
    dispatchMode: "both",
    title: "器物志封面 · 天青雅韵瓶",
    greeting: "久仰小陶屋的大名。推门进来那一刻，我就知道这里藏着真正的慢工细活。",
    requestText: "我正在筹备《街角手作器物志》特刊，想向你约一件能代表小陶屋气韵的「花瓶」——天青汝窑、青瓷或粉青釉，配克制精妙的纹样或典藏印章。",
    referenceImage: {
      targetShape: "vase",
      glazeHex: "#93b8ba",
      secondaryHex: "#ebf2f1",
      pattern: "crane",
      motifColor: "#f7f4ec",
      caption: "特刊封面构图 · 天青飞鹤瓶"
    },
    requirements: {
      targetShape: "vase",
      shapeLabel: "花瓶",
      preferredGlazes: ["ruyao", "celadon", "fenqing", "paleqing"],
      preferredGlazeNames: ["天青汝窑", "青瓷", "粉青"],
      preferredHexes: ["#769fa3", "#64907a", "#8fb5a3"],
      requireDecor: true,
      decorHint: "点缀一枚典藏印章或一笔写意青花线条",
      minStability: 80
    },
    rewardCoins: 300,
    rewardRep: 120,
    rewardAffinity: 2,
    reactions: {
      S: "令人屏息的静气……釉面润如凝脂，形制挺拔不匠气。它配得上特刊封面！",
      A: "非常有辨识度的器物气质，我在镜头里已经看到光影怎么落在这只瓶身上了。",
      B: "温和坦诚的作品，很有生活温度，适合放进专栏内页。",
      C: "能看出还在探索新釉色，不过这份手作的真实感本身就很动人。"
    },
    letter: {
      id: "letter_ch3_kazama",
      title: "特刊样张寄达",
      body: "《街角手作器物志》样刊印出来了，你的{器物}稳稳占着扉页。编辑部同事都问这间亮着暖灯的小陶屋在哪里，等「雅藏阁」开启，我一定要再来拍一整组茶席大片。",
      signOff: "旅途中的风间"
    }
  },
  {
    id: "ch3_lin_heirloom",
    chapter: 3,
    npcId: "grandma_lin",
    isMainline: true,
    dispatchMode: "text",
    title: "赠予远方孙女的团圆礼碗",
    greeting: "孩子，我孙女下个月要远行求学了，想请小陶屋给她烧一件能带去远方的念想。",
    requestText: "想要一只端庄大方的「碗」，用月白、甜白、天青汝窑或金缮碎玉釉都好，在碗身留一点细致温柔的彩绘，让她端起饭碗就想起家。",
    requirements: {
      targetShape: "bowl",
      shapeLabel: "碗",
      preferredGlazes: ["jinshan", "ruyao", "moon", "tianbai", "celadon"],
      preferredGlazeNames: ["金缮碎玉", "天青汝窑", "月白", "甜白"],
      preferredHexes: ["#c4af82", "#769fa3", "#cfd4c8", "#e9e4d4"],
      requireDecor: true,
      decorHint: "画上温暖的小花、水波或盖一枚吉祥印章",
      minStability: 80
    },
    rewardCoins: 320,
    rewardRep: 130,
    rewardAffinity: 2,
    reactions: {
      S: "哎呀……真好看，看着它眼眶都要热了。孙女带着这只碗去远方，心里一定踏实得很。",
      A: "温温润润的，这份心意比什么名贵礼物都沉甸甸。",
      B: "端正厚实，一看就是能陪她用很多年的好碗。",
      C: "手作的温度都在泥巴里揉着呢，谢谢你替老婆子费心啦。"
    },
    letter: {
      id: "letter_ch3_lin",
      title: "远方报平安的照片",
      body: "孙女到了新城市安顿下来，第一张照片拍的就是桌上这只碗。她说每次想家的时候摸摸碗沿的手工釉面，就觉得巷口的灯还亮着。",
      signOff: "满心欢喜的林婆婆"
    }
  },
  {
    id: "ch3_kazama_finale",
    chapter: 3,
    npcId: "kazama",
    isMainline: true,
    dispatchMode: "both",
    title: "终章定制 · 雅藏阁镇席主杯",
    greeting: "小陶屋如今已是远近闻名了。今天这件定制，我想留给你们自己的故事。",
    requestText: "请烧一只代表小陶屋巅峰水准的「杯子」——曜变星夜、天青汝窑、钧窑玫瑰或金缮碎玉皆可，带上手作纹样或鲸纹小印，作为《小陶屋物语》终章见证。",
    referenceImage: {
      targetShape: "cup",
      glazeHex: "#2b3658",
      secondaryHex: "#eceff5",
      pattern: "whale_seal",
      motifColor: "#e9d59c",
      caption: "雅藏阁主杯构想 · 星夜鲸纹杯"
    },
    requirements: {
      targetShape: "cup",
      shapeLabel: "杯子",
      preferredGlazes: ["yaobian", "ruyao", "junhong", "jinshan", "tenmoku", "peacock"],
      preferredGlazeNames: ["曜变星夜", "天青汝窑", "钧窑玫瑰", "金缮碎玉"],
      preferredHexes: ["#1b2442", "#769fa3", "#7d3657", "#c4af82"],
      requireDecor: true,
      decorHint: "以你最得意的笔触或典藏印章落款",
      minStability: 82
    },
    rewardCoins: 420,
    rewardRep: 160,
    rewardAffinity: 2,
    reactions: {
      S: "这就是「一器传心」啊——光影、形制、釉色与心意全在其中。恭喜小陶屋迎来最闪耀的一刻！",
      A: "堪称代表作的佳器！放进雅藏阁的茶席上一定熠熠生辉。",
      B: "扎实而真诚的作品，见证了你们一路走来的全部成长。",
      C: "器物没有终点，每一次开窑都是新的故事，小陶屋会越来越好的。"
    },
    letter: {
      id: "letter_ch3_finale",
      title: "灯火长明的小陶屋",
      body: "整理这一整年的照片时，我发现最动人的不是哪一只天价孤品，而是你们在转盘前慢慢拉坯、陪老邻居喝茶、给远行的人烧一只碗的日常。愿小陶屋的窑火一直暖下去。",
      signOff: "永远的常客 · 风间"
    }
  }
];

export const REPEATABLE_ORDER_TEMPLATES = [
  {
    npcId: "grandma_lin",
    dispatchMode: "text",
    title: "茶友聚会的青釉茶碗",
    greeting: "街坊老茶友们又要聚会啦，想再添一只趁手的茶碗。",
    requestText: "还是劳烦做一只敞口「碗」，青瓷、豆青或天青汝窑都很雅致。",
    targetShape: "bowl",
    shapeLabel: "碗",
    preferredGlazes: ["celadon", "douqing", "paleqing", "ruyao"],
    preferredGlazeNames: ["青瓷", "豆青", "天青汝窑"],
    preferredHexes: ["#64907a", "#8cab7c", "#769fa3"],
    requireDecor: false,
    decorHint: "素面或细描几笔水纹皆宜",
    rewardCoins: 150,
    rewardRep: 45
  },
  {
    npcId: "miss_hanami",
    dispatchMode: "both",
    title: "当季鲜切花的清雅花瓶",
    greeting: "花舍又进了新花材，第一时间就想到来小陶屋找瓶子！",
    requestText: "想要一只曲线柔和的「花瓶」，月白、粉青、淡陶粉或甜白釉配一点花纹。",
    referenceImage: {
      targetShape: "vase",
      glazeHex: "#a8c8bc",
      secondaryHex: "#f3f6f2",
      pattern: "flower",
      motifColor: "#e898a8",
      caption: "花舍参考卡 · 粉青小花瓶"
    },
    targetShape: "vase",
    shapeLabel: "花瓶",
    preferredGlazes: ["moon", "fenqing", "pink", "tianbai"],
    preferredGlazeNames: ["月白", "粉青", "淡陶粉", "甜白"],
    preferredHexes: ["#cfd4c8", "#8fb5a3", "#d29884", "#e9e4d4"],
    requireDecor: true,
    decorHint: "添一抹花藤或柔色线条",
    rewardCoins: 170,
    rewardRep: 50
  },
  {
    npcId: "xiaoman",
    dispatchMode: "image",
    title: "工作室新人的速写杯稿",
    greeting: "哈喽！朋友看我天天晒你的杯子，托我带了张草图来订一只！",
    requestText: "照着速写草图制作。",
    referenceImage: {
      targetShape: "cup",
      glazeHex: "#2e6f8e",
      secondaryHex: "#eaf3f8",
      pattern: "wave",
      motifColor: "#f7f3e4",
      caption: "速写委托稿 · 孔雀蓝水纹杯"
    },
    targetShape: "cup",
    shapeLabel: "杯子",
    preferredGlazes: ["sky", "peacock", "cream", "jilan"],
    preferredGlazeNames: ["天蓝", "孔雀蓝", "米黄"],
    preferredHexes: ["#84abd0", "#1f5878", "#d7af83"],
    requireDecor: true,
    decorHint: "自由彩绘或盖几枚印章都很棒",
    rewardCoins: 165,
    rewardRep: 48
  },
  {
    npcId: "luchuan",
    dispatchMode: "text",
    title: "夜场手冲的深邃釉杯",
    greeting: "晚上店里客满，再来补一只深色系的品鉴杯。",
    requestText: "做一只稳重的「杯子」，天目黑、茶叶末、茄皮紫或曜变星夜釉都特别搭。",
    targetShape: "cup",
    shapeLabel: "杯子",
    preferredGlazes: ["tenmoku", "chayemo", "qiepi", "yaobian"],
    preferredGlazeNames: ["天目黑", "茶叶末", "曜变星夜"],
    preferredHexes: ["#241c16", "#4c5429", "#483a5c", "#1b2442"],
    requireDecor: false,
    decorHint: "极简刻线或纯粹釉光都很高级",
    rewardCoins: 195,
    rewardRep: 55
  },
  {
    npcId: "azhe",
    dispatchMode: "both",
    title: "季节限定的暖红点心碗",
    greeting: "新季和菓子上线，再来请一只漂亮的盛器！",
    requestText: "做一只温润敞口「碗」，珊瑚红、郎窑红、姜黄或钧窑玫瑰釉，带点小装饰。",
    referenceImage: {
      targetShape: "bowl",
      glazeHex: "#9e2b25",
      secondaryHex: "#faeee9",
      pattern: "plum",
      motifColor: "#f8ead2",
      caption: "和菓子盛器图 · 郎窑红梅花碗"
    },
    targetShape: "bowl",
    shapeLabel: "碗",
    preferredGlazes: ["coral", "langyao", "ginger", "junhong"],
    preferredGlazeNames: ["珊瑚红", "郎窑红", "钧窑玫瑰"],
    preferredHexes: ["#9c3d20", "#841d16", "#bd8627", "#7d3657"],
    requireDecor: true,
    decorHint: "点缀圆点、花朵或寒梅印章",
    rewardCoins: 205,
    rewardRep: 58
  }
];

export const SHOP_CATALOG = [
  // 4 款大师釉（静态注册于 pottery-core.js GLAZES，避免坏档）
  {
    id: "glaze_ruyao",
    kind: "glaze",
    targetId: "ruyao",
    name: "天青汝窑釉",
    swatch: "#93b8ba",
    price: 180,
    minLevel: 1,
    desc: "雨过天青云破处，温润微透的经典天青名釉。"
  },
  {
    id: "glaze_junhong",
    kind: "glaze",
    targetId: "junhong",
    name: "钧窑玫瑰紫",
    swatch: "#9a4c6e",
    price: 260,
    minLevel: 1,
    desc: "窑变紫红交融，深沉华美而不失暖意。"
  },
  {
    id: "glaze_yaobian",
    kind: "glaze",
    targetId: "yaobian",
    name: "曜变星夜釉",
    swatch: "#2b3658",
    price: 320,
    minLevel: 2,
    desc: "深蓝墨夜中隐现曜光，手冲咖啡师与收藏家最爱。"
  },
  {
    id: "glaze_jinshan",
    kind: "glaze",
    targetId: "jinshan",
    name: "金缮碎玉釉",
    swatch: "#d8c8a2",
    price: 420,
    minLevel: 2,
    desc: "柔金玉质微光，赋予器物历经时光的雅致气韵。"
  },
  // 4 枚典藏印章（静态注册于 pottery-core.js drawStampMotif）
  {
    id: "stamp_crane",
    kind: "stamp",
    targetId: "crane",
    name: "典藏印章 · 飞鹤",
    icon: "🕊️",
    price: 120,
    minLevel: 1,
    desc: "舒展双翼的写意飞鹤印，最衬高颈花瓶。"
  },
  {
    id: "stamp_koi",
    kind: "stamp",
    targetId: "koi",
    name: "典藏印章 · 游鲤",
    icon: "🐟",
    price: 150,
    minLevel: 1,
    desc: "灵动摆尾的游鲤小印，点缀茶碗杯壁别有生趣。"
  },
  {
    id: "stamp_plum",
    kind: "stamp",
    targetId: "plum",
    name: "典藏印章 · 寒梅",
    icon: "🌺",
    price: 180,
    minLevel: 2,
    desc: "折枝五瓣寒梅印，与暖红、月白釉色相得益彰。"
  },
  {
    id: "stamp_whale_seal",
    kind: "stamp",
    targetId: "whale_seal",
    name: "典藏印章 · 鲸纹小印",
    icon: "🐋",
    price: 220,
    minLevel: 2,
    desc: "小陶屋限定落款印章，留下一只圆润俏皮的小蓝鲸。"
  },
  // Lv.3 空间扩建：三期雅藏阁
  {
    id: "room3_gallery",
    kind: "expansion",
    targetId: "room3_gallery",
    name: "扩建 · 三期「雅藏阁」",
    icon: "🍵",
    price: 500,
    minLevel: 3,
    desc: "掀开二期展厅北墙锦帘，打通 15.6×6.2 私密茶陶厅，解锁 4 座典藏高柜与终章茶席！"
  }
];
