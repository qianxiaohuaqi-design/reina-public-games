<template>
	<view class="page-bg-shell relay-lavender-shell">
		<image class="page-fixed-bg-img bg-mobile-only" src="/static/bg_relay_room.jpg" mode="aspectFill" />
		<image class="page-fixed-bg-img bg-pc-only" src="/static/bg_relay_room_pc.jpg" mode="aspectFill" />

		<view class="relay-container" :style="{ paddingTop: navTopPx + 'px' }">
			<!-- 1. 会玩同款淡紫蓝顶栏 (≡ ⏰ | 题目/猜词阶段/答案展示 1/N · 房号 | 右侧操作) -->
			<view class="game-top-nav" :style="capsuleRightStyle">
				<view class="nav-left-icons">
					<text class="nav-btn-icon" @click="handleBackToRoom">≡</text>
					<view v-if="stage !== 'RELAY_REVEAL'" class="timer-clock-badge">
						<text class="clock-icon">⏰</text>
						<text class="clock-num">{{ timeLeft }}</text>
					</view>
					<view v-else class="timer-clock-badge reveal-clock">
						<text class="clock-icon">🎬</text>
						<text class="clock-num">{{ activeBookIdx + 1 }}/{{ Math.max(1, books.length) }}</text>
					</view>
				</view>

				<view class="nav-center-info">
					<text class="top-word-hint">{{ stageHeaderTitle }}</text>
					<view class="room-code-row">
						<text class="room-code-text">房号{{ roomCode || '888666' }}{{ stage !== 'RELAY_REVEAL' ? ` · 进度 ${submittedCount}/${totalPlayers}` : '' }}</text>
					</view>
				</view>

				<view class="nav-right-icons">
					<button class="relay-sound-open" aria-label="声音设置" @click="showSoundSettings = true">♫</button>
					<view v-if="stage === 'RELAY_REVEAL'" class="nav-mode-pill" @click="toggleRevealViewMode">
						<text class="nav-mode-pill-txt">{{ revealViewMode === 'theater' ? '📋 长图' : '💬 剧场' }}</text>
					</view>
					<view v-else class="nav-mode-pill" @click="handleBackToRoom">
						<text class="nav-mode-pill-txt">← 房间</text>
					</view>
				</view>
			</view>

			<!-- 2. 统一双栏画室工作区（与经典模式 game.vue 100% 同构：左主画板/群聊剧场 + 右侧常驻玩家头像进度与实时公屏聊天） -->
			<view class="relay-workspace">
				<!-- 左侧核心舞台 -->
				<view class="relay-left-stage">
					<!-- 阶段 A：RELAY_DRAW 看词作画（与经典作画同款布局） -->
					<template v-if="stage === 'RELAY_DRAW'">
						<view class="canvas-viewport-card" id="relayDrawWrap" :style="{ backgroundColor: canvasBgColor }">
							<!-- 右上角轻量换词胶囊（仅第 1 轮系统出题且未提交时显示） -->
							<view
								v-if="myTask && myTask.canRefreshWord && !mySubmitted"
								class="canvas-top-refresh-pill"
								@click="handleRefreshWord"
							>
								↻ 换个词
							</view>

							<canvas
								canvas-id="relayDrawCanvas"
								id="relayDrawCanvas"
								class="relay-canvas-el full-draw-canvas"
								disable-scroll
								@touchstart="onDrawStart"
								@touchmove.stop.prevent="onDrawMove"
								@touchend="onDrawEnd"
								@mousedown="onDrawStart"
								@mousemove="onDrawMove"
								@mouseup="onDrawEnd"
								@mouseleave="onDrawEnd"
							></canvas>
							<view v-if="paperMargins" :style="paperMargins"></view>

							<view v-if="!mySubmitted && !canUndo && !isDrawing && !showPromptSplash" class="center-draw-guide">
								<text class="guide-hand-icon">👆</text>
								<text class="guide-text">滑动手指进行绘画</text>
							</view>

							<!-- 会玩同款传棒揭词仪式感浮卡：「你的绘画词语是」 -->
							<view v-if="showPromptSplash && !mySubmitted" class="prompt-splash-mask" @click="showPromptSplash = false">
								<view class="prompt-splash-card">
									<view class="psc-head">
										<text class="psc-icon">🎨</text>
										<text class="psc-title">你的绘画词语是</text>
									</view>
									<text class="psc-sub">
										{{ myTask && myTask.isSystemWord ? '系统首棒出题 · 请根据词语进行绘画~' : `来自 ${myTask && myTask.prevAuthorName ? myTask.prevAuthorName : '上一棒'} 猜出的词 · 请继续画~` }}
									</text>
									<view class="psc-word-box">
										<text class="psc-word-txt">{{ (myTask && myTask.promptText) || '神秘画题' }}</text>
									</view>
									<text class="psc-tap-tip">点击任意处立即开始画</text>
								</view>
							</view>

							<view v-if="mySubmitted" class="canvas-locked-mask">
								<text class="locked-mask-txt">✅ 画作已封存传给下一棒（{{ submittedCount }}/{{ totalPlayers }}）</text>
								<text class="locked-mask-sub">可以在右侧公屏和小伙伴边等边聊～</text>
							</view>
						</view>

						<!-- 与经典作画完全对齐的工具栏（画笔粗细 / 14色调色盘 / 橡皮 / 底色 / 清屏 / 撤销重做 / 提交传棒） -->
						<view v-if="!mySubmitted" class="drawer-toolbar-container">
							<view v-if="activeToolPopup === 'pen'" class="toolbar-popup-card size-popup-card">
								<view
									v-for="(sz, idx) in strokeSizes"
									:key="idx"
									class="size-dot-wrapper"
									:class="{ selected: currentTool === 'pen' && currentSizeIndex === idx }"
									@click="selectSize(idx)"
								>
									<view class="size-dot-inner" :style="{ width: (6 + idx * 4) + 'px', height: (6 + idx * 4) + 'px' }"></view>
								</view>
							</view>

							<view v-if="activeToolPopup === 'palette'" class="toolbar-popup-card palette-popup-card">
								<view
									v-for="c in paletteColors"
									:key="c"
									class="color-grid-dot"
									:class="{ selected: currentTool === 'pen' && currentColor === c }"
									:style="{ backgroundColor: c }"
									@click="selectColor(c)"
								></view>
							</view>

							<view v-if="activeToolPopup === 'bg'" class="toolbar-popup-card bg-popup-card">
								<view
									v-for="bg in canvasBgChoices"
									:key="bg.color"
									class="bg-swatch-chip"
									:class="{ selected: canvasBgColor === bg.color }"
									@click="selectCanvasBg(bg.color)"
								>
									<view class="bg-swatch-dot" :style="{ backgroundColor: bg.color }"></view>
									<text class="bg-swatch-name">{{ bg.label }}</text>
								</view>
							</view>

							<view class="toolbar-main-bar">
								<view class="toolbar-left-group">
									<view class="tool-btn-icon-wrap" :class="{ active: currentTool === 'pen' }" @click="toggleToolPopup('pen')">
										<text class="t-icon">✏️</text>
									</view>
									<view class="tool-btn-icon-wrap" :class="{ active: activeToolPopup === 'palette' }" @click="toggleToolPopup('palette')">
										<text class="t-icon">🎨</text>
										<view class="current-color-dot-indicator" :style="{ backgroundColor: currentColor }"></view>
									</view>
									<view class="tool-btn-icon-wrap" :class="{ active: currentTool === 'eraser' }" @click="toggleEraser">
										<text class="t-icon">🧽</text>
									</view>
									<view class="tool-btn-icon-wrap" :class="{ active: activeToolPopup === 'bg' }" @click="toggleToolPopup('bg')">
										<text class="t-icon">🖼️</text>
									</view>
									<view class="tool-btn-icon-wrap clear-btn-wrap" @click="handleClearCanvas">
										<text class="t-icon">🧹</text>
									</view>
								</view>

								<view class="toolbar-right-actions">
									<text class="undo-redo-btn" :class="{ disabled: !canUndo }" @click="handleUndo">↩️</text>
									<text class="undo-redo-btn" :class="{ disabled: !canRedo }" @click="handleRedo">↪️</text>
									<view class="finish-draw-pill ready" @click="handleSubmitDraw">
										<text class="finish-draw-txt">🎨 提交传棒</text>
									</view>
								</view>
							</view>
						</view>
					</template>

					<!-- 阶段 B：RELAY_GUESS 会玩同款「XX 作品」居中猜词浮卡 + 独立不剧透猜词输入条 -->
					<template v-else-if="stage === 'RELAY_GUESS'">
						<view class="guess-stage-shell">
							<view class="huiwan-guess-card">
								<view class="hgc-header">
									<view class="hgc-author-wrap">
										<image class="hgc-avatar" :src="getPlayerAvatar(myTask && myTask.prevAuthorUid)" mode="aspectFill" />
										<text class="hgc-author-name">{{ (myTask && myTask.prevAuthorName) || '上一棒' }}</text>
										<text class="hgc-work-lbl">作品</text>
									</view>
									<view class="hgc-header-right">
										<view class="hgc-replay-btn" @click="replayIncomingDrawing">🎬 回放</view>
										<view class="hgc-mini-timer">⏰ {{ timeLeft }}s</view>
									</view>
								</view>

								<text class="hgc-question-tip">猜猜画的是什么？</text>

								<view class="hgc-canvas-box" id="relayGuessWrap">
									<canvas
										canvas-id="relayGuessCanvas"
										id="relayGuessCanvas"
										class="relay-canvas-el"
										:style="{ width: guessCanvasSize + 'px', height: guessCanvasSize + 'px' }"
									></canvas>
								</view>

								<view v-if="!mySubmitted" class="hgc-input-row">
									<input
										class="hgc-answer-input"
										v-model="guessInput"
										maxlength="24"
										placeholder="点击此处输入猜词答案（不发公屏）"
										@confirm="handleSubmitGuess"
									/>
									<view class="hgc-send-btn" @click="handleSubmitGuess">提交答案</view>
								</view>
								<view v-else class="hgc-submitted-pill">
									<text class="hgc-submitted-txt">✅ 已提交猜词：「{{ submittedText || guessInput }}」 · 等待他人（{{ submittedCount }}/{{ totalPlayers }}）</text>
								</view>
							</view>
						</view>
					</template>

					<!-- 阶段 C：RELAY_REVEAL 会玩同款「答案展示 1/N」群聊式自动滚动剧场 + 可选长图总览 -->
					<template v-else-if="stage === 'RELAY_REVEAL'">
						<!-- 顶部画册切换胶囊 -->
						<view class="reveal-top-strip">
							<scroll-view class="books-tabs-scroll" scroll-x :scroll-into-view="'book-tab-' + activeBookIdx">
								<view class="books-tabs-row">
									<view
										v-for="(bk, bIdx) in books"
										:key="bk.bookId"
										:id="'book-tab-' + bIdx"
										class="book-tab-pill"
										:class="{ active: activeBookIdx === bIdx }"
										@click="selectRevealBook(bIdx)"
									>
										<text class="btp-num">第{{ bIdx + 1 }}题</text>
										<text class="btp-word">{{ bk.originWord }}</text>
										<text class="btp-dot">{{ bk.matchStatus === 'exact' ? '✨' : (bk.matchStatus === 'close' ? '🔥' : '💥') }}</text>
									</view>
								</view>
							</scroll-view>
							<view class="reveal-ctrl-pills">
								<view class="ctrl-mini-pill" :class="{ active: isAutoPlaying }" @click="toggleAutoPlay">
									{{ isAutoPlaying ? '⏸ 暂停' : '▶ 自动播' }}
								</view>
								<view class="ctrl-mini-pill" @click="toggleFreeBrowse">
									{{ freeBrowse ? '自由' : (isHost ? '同步' : '跟随') }}
								</view>
							</view>
						</view>

						<!-- 视图 1：会玩同款群聊式逐条报幕剧场（像微信群聊一样自动逐条滚出！） -->
						<view v-if="activeBook && revealViewMode === 'theater'" class="theater-stage-card">
							<scroll-view class="theater-feed-scroll" scroll-y :scroll-into-view="lastTheaterMsgId" scroll-with-animation>
								<view class="theater-msg-list">
									<view
										v-for="item in visibleTheaterMessages"
										:key="item.key"
										:id="item.domId"
										class="tmsg-wrapper"
										:class="{
											'is-mine': item.isMine,
											'is-host': item.kind === 'host',
											'is-vote': item.kind === 'vote'
										}"
									>
										<!-- A. 官方主持「小壮」报幕 / 悬念串场气泡 -->
										<template v-if="item.kind === 'host'">
											<view class="tmsg-row">
												<view class="tmsg-avatar host-avatar">👧</view>
												<view class="tmsg-col">
													<view class="tmsg-name-row">
														<text class="host-badge">官方</text>
														<text class="tmsg-name">小壮</text>
													</view>
													<view class="tmsg-bubble host-bubble">
														<text class="tmsg-text">{{ item.text }}</text>
													</view>
												</view>
											</view>
										</template>

										<!-- B. 原词气泡 / 猜词气泡（自己靠右粉紫，他人靠左白底） -->
										<template v-else-if="item.kind === 'word'">
											<view class="tmsg-row" :class="{ 'row-reverse': item.isMine }">
												<image class="tmsg-avatar" :src="getPlayerAvatar(item.authorUid)" mode="aspectFill" />
												<view class="tmsg-col" :class="{ 'col-right': item.isMine }">
													<text class="tmsg-name">{{ item.authorName }}</text>
													<view class="tmsg-word-line" :class="{ 'line-reverse': item.isMine }">
														<view class="tmsg-bubble" :class="item.isMine ? 'mine-bubble' : 'other-bubble'">
															<text class="tmsg-text">{{ item.prefix }}</text>
															<text class="tmsg-highlight-word">{{ item.word }}</text>
														</view>
														<view v-if="item.allowMiniReact" class="word-mini-reacts">
															<view class="wmr-btn" @click="reactToTheaterItem(item, 'like')">
																<text class="wmr-ico">👍</text>
																<text v-if="getPageReactCount(item.page, 'like')" class="wmr-cnt">{{ getPageReactCount(item.page, 'like') }}</text>
															</view>
															<view class="wmr-btn" @click="reactToTheaterItem(item, 'poop')">
																<text class="wmr-ico">💩</text>
																<text v-if="getPageReactCount(item.page, 'poop')" class="wmr-cnt">{{ getPageReactCount(item.page, 'poop') }}</text>
															</view>
														</view>
													</view>
												</view>
											</view>
										</template>

										<!-- C. 画作气泡（内嵌高清 Canvas + 重播 + 会玩4键互动条） -->
										<template v-else-if="item.kind === 'draw'">
											<view class="tmsg-row" :class="{ 'row-reverse': item.isMine }">
												<image class="tmsg-avatar" :src="getPlayerAvatar(item.authorUid)" mode="aspectFill" />
												<view class="tmsg-col" :class="{ 'col-right': item.isMine }">
													<text class="tmsg-name">{{ item.authorName }}</text>
													<view class="tmsg-bubble draw-intro-bubble" :class="item.isMine ? 'mine-bubble' : 'other-bubble'">
														<text class="tmsg-text">{{ item.isMine ? '我画的是这样的' : 'TA 画的是这样的' }}</text>
													</view>
													<view class="tmsg-draw-card">
														<view class="tdc-canvas-wrap">
															<canvas
																:canvas-id="item.canvasId"
																:id="item.canvasId"
																class="theater-canvas-el"
																:style="{ width: theaterCanvasSize + 'px', height: theaterCanvasSize + 'px' }"
															></canvas>
															<view class="tdc-replay-chip" @click="replayTheaterCanvas(item)">🎬 重播</view>
														</view>
														<view class="tdc-react-bar">
															<view class="tdc-react-item" :class="{ active: item.page.likedByMe }" @click="reactToTheaterItem(item, 'like')">
																<text class="tdc-r-ico">👍</text>
																<text class="tdc-r-lbl">{{ getPageReactCount(item.page, 'like') > 0 ? ('+' + getPageReactCount(item.page, 'like')) : '点赞' }}</text>
															</view>
															<view class="tdc-react-item" @click="reactToTheaterItem(item, 'poop')">
																<text class="tdc-r-ico">💩</text>
																<text class="tdc-r-lbl">{{ getPageReactCount(item.page, 'poop') > 0 ? ('+' + getPageReactCount(item.page, 'poop')) : '搞笑' }}</text>
															</view>
															<view class="tdc-react-item" @click="reactToTheaterItem(item, 'egg')">
																<text class="tdc-r-ico">🥚</text>
																<text class="tdc-r-lbl">{{ getPageReactCount(item.page, 'egg') > 0 ? ('+' + getPageReactCount(item.page, 'egg')) : '砸蛋' }}</text>
															</view>
															<view class="tdc-react-item" @click="reactToTheaterItem(item, 'worship')">
																<text class="tdc-r-ico">🔥</text>
																<text class="tdc-r-lbl">{{ getPageReactCount(item.page, 'worship') > 0 ? ('+' + getPageReactCount(item.page, 'worship')) : '膜拜' }}</text>
															</view>
															<view class="tdc-react-item save-item" :class="{ collected: item.page.savedPaintId }" @click="handleSavePage(item.page)">
																<text class="tdc-r-ico">{{ item.page.savedPaintId ? '★' : '☆' }}</text>
																<text class="tdc-r-lbl">{{ favoriteLabel(item.page) }}</text>
															</view>
														</view>
													</view>
												</view>
											</view>
										</template>

										<!-- D. 本条收尾：会玩同款「原词 »»» 终词」满意 / 流泪 对比投票卡 -->
										<template v-else-if="item.kind === 'vote'">
											<view class="vote-summary-card">
												<text class="vsc-question">你对这个词语接龙满意吗？</text>
												<view class="vsc-compare-row">
													<text class="vsc-word origin">{{ activeBook.originWord }}</text>
													<text class="vsc-arrows">»»»</text>
													<text class="vsc-word final">{{ activeBook.finalGuess || '（未猜）' }}</text>
												</view>
												<text class="vsc-mood-emoji">
													{{ activeBook.matchStatus === 'exact' ? '🤩 神仙默契' : (activeBook.matchStatus === 'close' ? '😆 灵魂接近' : '🤣 爆笑歪楼') }}
												</text>
												<view class="vsc-btn-row">
													<view
														class="vsc-vote-btn"
														:class="{ voted: (activeBook.myVote || bookVotes[activeBook.bookId]) === 'happy' }"
														@click="castBookVote('happy')"
													>
														😊 满意{{ getBookVoteCount(activeBook, 'happy') > 0 ? (' ' + getBookVoteCount(activeBook, 'happy')) : '' }}
													</view>
													<view
														class="vsc-vote-btn"
														:class="{ voted: (activeBook.myVote || bookVotes[activeBook.bookId]) === 'cry' }"
														@click="castBookVote('cry')"
													>
														😭 流泪{{ getBookVoteCount(activeBook, 'cry') > 0 ? (' ' + getBookVoteCount(activeBook, 'cry')) : '' }}
													</view>
												</view>
												<view class="vsc-next-row">
													<text v-if="activeBookIdx < books.length - 1" class="vsc-countdown-txt">
														{{ nextBookCountdown > 0 ? `${nextBookCountdown}s 后将进入下一答案展示` : '点击继续查看下一题' }}
													</text>
													<text v-else class="vsc-countdown-txt">🎉 全部 {{ books.length }} 个接龙答案已展示完毕</text>
													<text v-if="activeBookIdx < books.length - 1" class="vsc-next-link" @click="goNextRevealBook">立即看下一题 ➡</text>
												</view>
											</view>
										</template>
									</view>
								</view>
								<view id="theater-end" style="height: 1px"></view>
							</scroll-view>

							<!-- 剧场底栏：快进单步 / 全部展开 / 切下一题 -->
							<view class="theater-bottom-bar">
								<view class="tbb-left">
									<text class="tbb-progress">进度 {{ visibleMsgCount }}/{{ theaterScript.length }}</text>
								</view>
								<view class="tbb-actions">
									<view v-if="visibleMsgCount < theaterScript.length" class="tbb-btn" @click="revealNextTheaterLine">⏭ 下一条</view>
									<view v-if="visibleMsgCount < theaterScript.length" class="tbb-btn" @click="revealAllTheaterLines">⚡ 全部展开</view>
									<view v-if="activeBookIdx < books.length - 1" class="tbb-btn primary" @click="goNextRevealBook">下一题 ➡</view>
								</view>
							</view>
						</view>

						<!-- 视图 2：整本全程接力长图对比 -->
						<view v-else-if="activeBook && revealViewMode === 'chain'" class="theater-stage-card chain-mode">
							<view class="punchline-compare-strip" :class="'match-' + (activeBook.matchStatus || 'drift')">
								<text class="pc-word">🎯 {{ activeBook.originWord }}</text>
								<text class="pc-arrow">»»»</text>
								<text class="pc-word final">💬 {{ activeBook.finalGuess || '（未猜）' }}</text>
								<text class="pc-stamp">{{ activeBook.matchLabel || '💥 爆笑歪楼' }}</text>
							</view>

							<scroll-view class="chain-scroll-list" scroll-y>
								<view
									v-for="(pg, pIdx) in activeBook.pages"
									:key="activeBook.bookId + '_chain_' + pg.stepIndex"
									class="chain-row-card"
									:class="'type-' + pg.type"
									@click="toggleRevealViewMode"
								>
									<view class="chain-row-head">
										<text class="chain-badge">
											{{ pg.type === 'prompt' ? '🎯 原词' : (pg.type === 'draw' ? `🎨 第${pg.stepIndex}棒作画` : `💬 第${pg.stepIndex}棒猜词`) }}
										</text>
										<text class="chain-author">{{ pg.authorName }}</text>
									</view>
									<text v-if="pg.type !== 'draw'" class="chain-big-word">「{{ pg.text || '（未作答）' }}」</text>
									<text v-else-if="!pg.strokes?.length" class="chain-big-word">本棒没有画作</text>
									<view v-else class="chain-draw-preview">
										<canvas
											:canvas-id="'chainCanvas_' + pg.stepIndex"
											:id="'chainCanvas_' + pg.stepIndex"
											class="chain-mini-canvas"
											:style="{ width: chainCanvasSize + 'px', height: chainCanvasSize + 'px' }"
										></canvas>
										<view class="chain-draw-meta">
											<text class="chain-draw-tip">点击切回剧场模式看互动重播</text>
											<view class="chain-like-chip" @click.stop="handleLikePage(pg)">👍 点赞 {{ pg.likesCount || 0 }}</view>
											<view class="chain-like-chip save-item" :class="{ collected: pg.savedPaintId }" @click.stop="handleSavePage(pg)">
												{{ pg.savedPaintId ? '★' : '☆' }} {{ favoriteLabel(pg) }}
											</view>
										</view>
									</view>
								</view>
							</scroll-view>
						</view>
					</template>

					<!-- 初始同步等待态 -->
					<view v-else class="theater-stage-card loading-stage">
						<text class="loading-emoji">🔗</text>
						<text class="loading-title">正在连接绘画接龙画本...</text>
						<view class="finish-draw-pill ready" @click="forceResyncRelay(false)">
							<text class="finish-draw-txt">🔄 重新同步画本</text>
						</view>
					</view>
				</view>

				<!-- 右侧常驻互动栏（PC桌面）/ 底部常驻栏（移动端）：玩家头像进度 + 全程实时聊天公屏 + 输入框与表情 -->
				<view class="relay-right-sidebar">
					<!-- 玩家席位状态（对标会玩头像上方「绘画中 / 已画好 / 猜词中 / 已猜词」小徽章） -->
					<view class="sidebar-players-dock">
						<view class="player-avatar-grid">
							<view v-for="p in players" :key="p.uid" class="seat-cell" :class="{ 'is-done': isPlayerSubmitted(p.uid) }">
								<view class="seat-av-box">
									<view class="seat-state-tag" :class="seatBadgeClass(p.uid)">
										{{ seatBadgeText(p.uid) }}
									</view>
									<image class="seat-av-img" :src="p.avatarUrl || defaultAvatar" mode="aspectFill" />
								</view>
								<text class="seat-nick">{{ p.userName }}</text>
							</view>
						</view>
					</view>

					<!-- 实时公屏对话区（作画、猜词、看剧场复盘全程不断线！） -->
					<view class="sidebar-chat-section">
						<view class="chat-sec-head">
							<text class="chat-sec-title">💬 {{ stage === 'RELAY_REVEAL' ? '复盘实时吐槽' : '画室公屏聊天' }}</text>
							<text v-if="stage === 'RELAY_REVEAL' && summaryStats" class="chat-sec-sub">
								✨{{ summaryStats.exactCount }} · 🔥{{ summaryStats.closeCount }} · 💥{{ summaryStats.driftCount }}
							</text>
							<text v-else class="chat-sec-sub">{{ chatList.length }} 条</text>
						</view>
						<scroll-view class="sidebar-chat-scroll" scroll-y :scroll-into-view="lastChatId">
							<view v-if="!chatList.length" class="chat-empty-hint">
								<text class="chat-empty-txt">来和朋友们聊聊这局的趣事吧～</text>
							</view>
							<view v-for="(c, idx) in chatList" :key="idx" :id="'rchat-' + idx" class="rchat-row">
								<text v-if="c.isSystem" class="rchat-sys-tag">官方</text>
								<text class="rchat-sender" :class="{ 'is-sys': c.isSystem }">{{ c.fromName }}:</text>
								<text class="rchat-msg">{{ c.message }}</text>
							</view>
							<view id="relay-chat-end" style="height: 1px"></view>
						</scroll-view>
					</view>

					<!-- 底部聊天输入条 + 会玩同款快捷表情浮板 -->
					<view class="rchat-input-wrap">
						<view v-if="showEmojiPicker" class="quick-emoji-popover">
							<view
								v-for="(em, eIdx) in quickEmojis"
								:key="eIdx"
								class="quick-emoji-chip"
								@click="sendQuickEmoji(em)"
							>
								<text class="qe-icon">{{ em.icon }}</text>
								<text class="qe-label">{{ em.label }}</text>
							</view>
						</view>
						<view class="rchat-input-row">
							<input
								class="rchat-input"
								v-model="chatInput"
								maxlength="80"
								:placeholder="stage === 'RELAY_REVEAL' ? '发弹幕一起吐槽歪楼画作...' : '请在此输入聊天内容...'"
								@confirm="handleSendChat"
							/>
							<view class="rchat-send-btn" @click="handleSendChat">发送</view>
							<view class="rchat-emoji-btn" :class="{ active: showEmojiPicker }" @click="showEmojiPicker = !showEmojiPicker">🥳</view>
						</view>
					</view>

					<!-- 复盘底部操作按钮 -->
					<view v-if="stage === 'RELAY_REVEAL'" class="reveal-sidebar-actions">
						<button class="btn-rematch" @click="handleRematch">{{ myReady ? '已准备，等待其他玩家' : '🔄 再来一局' }}</button>
						<button class="btn-back-lobby" @click="handleBackToRoom">🏠 返回房间</button>
					</view>
				</view>
			</view>

			<!-- Toast -->
			<view v-if="toastInfo.show" class="custom-toast-container">
				<text class="custom-toast-icon">{{ toastInfo.icon }}</text>
				<text class="custom-toast-text">{{ toastInfo.text }}</text>
			</view>
		</view>
		<view v-if="showSoundSettings" class="relay-sound-mask" @click="showSoundSettings = false">
			<view class="relay-sound-panel" @click.stop>
				<text class="relay-sound-title">声音设置</text>
				<view class="relay-sound-row">
					<text>背景音乐</text>
					<switch aria-label="背景音乐" :checked="sound.music" color="#7062ca" @change="changeSound('music', $event)" />
				</view>
				<view class="relay-sound-row">
					<text>游戏音效</text>
					<switch aria-label="游戏音效" :checked="sound.effects" color="#7062ca" @change="changeSound('effects', $event)" />
				</view>
				<button class="relay-sound-close" @click="showSoundSettings = false">完成</button>
			</view>
		</view>
		<RoomConnection :room-id="roomId" @availability="roomConnected = $event" />
	</view>
</template>

<script>
	import { soundMixin } from '../../utils/gameAudio.js';
	import RoomConnection from '../../components/RoomConnection.vue';
	import gameSocket from '../../utils/websocket.js';
	import { getCachedUser } from '../../utils/request.js';
	import { getSafeNavMetrics } from '../../utils/safeArea.js';
	import { createStrokeStack, fitPaper, paperPoint, paperMarginStyle } from '../../utils/strokeStack.js';
	import { artworkBackground, PaintReplayEngine, renderStaticArtwork } from '../../utils/replay.js';

	const HOST_BANTERS = [
		(name) => `猜猜 @${name} 传递成功了吗~`,
		(name) => `@${name} 是灵魂画手还是游戏黑洞呢~`,
		(name) => `@${name} 看懂画的是什么词了嘛~`,
		(name) => `前方高能！来看看 @${name} 的脑洞理解~`
	];

	export default {
		components: { RoomConnection },
		mixins: [soundMixin],
		data() {
			const safe = getSafeNavMetrics();
			return {
				navTopPx: safe.navTopPx,
				showSoundSettings: false,
				capsuleRightPx: safe.capsuleRightPx,
				defaultAvatar: '/static/avatars/av_1.png',

				roomId: '',
				roomConnected: false,
				roomCode: '',
				creatorId: '',
				currentUid: '',

				stage: '',
				stepIndex: 0,
				totalSteps: 4,
				timeLeft: 30,
				localTimer: null,
				submittedUids: [],
				submittedCount: 0,
				totalPlayers: 0,
				players: [],
				myTask: null,
				books: [],
				summaryStats: null,

				// 传棒提示浮卡
				showPromptSplash: false,
				promptSplashTimer: null,

				guessInput: '',

				// 画布与工具栏（全画幅自适应，杜绝左右不可画死区）
				drawCanvasW: 320,
				drawCanvasH: 320,
				paperAspect: 0,
				guessCanvasSize: 280,
				theaterCanvasSize: 204,
				chainCanvasSize: 148,
				canvasLeft: 0,
				canvasTop: 0,
				drawCtx: null,
				guessCtx: null,
				strokeStack: null,
				canUndo: false,
				canRedo: false,
				isDrawing: false,
				currentTool: 'pen',
				activeToolPopup: '',
				currentColor: '#252525',
				currentSizeIndex: 2,
				strokeSizes: [3, 6, 10, 16, 22],
				paletteColors: [
					'#252525', '#ffffff', '#ef4444', '#22c55e', '#3b82f6', '#eab308', '#94a3b8',
					'#f97316', '#a855f7', '#cbd5e1', '#f472b6', '#fb7185', '#78350f', '#1e3a8a'
				],
				canvasBgColor: '#ffffff',
				canvasBgChoices: [
					{ color: '#ffffff', label: '纯白' },
					{ color: '#f5efe6', label: '米纸' },
					{ color: '#e0f2fe', label: '浅蓝' },
					{ color: '#fef9c3', label: '暖黄' }
				],
				currentStrokeId: '',
				currentPathPoints: [],

				// 会玩群聊式「答案展示」剧场控制
				activeBookIdx: 0,
				freeBrowse: false,
				revealViewMode: 'theater', // 'theater' | 'chain'
				visibleMsgCount: 0,
				lastTheaterMsgId: '',
				isAutoPlaying: true,
				theaterTimer: null,
				nextBookCountdown: 0,
				nextBookTimer: null,
				localReacts: {},
				bookVotes: {},
				pendingFavorite: '',

				// 公屏与快捷表情
				chatList: [],
				chatInput: '',
				lastChatId: '',
				showEmojiPicker: false,
				quickEmojis: [
					{ icon: '😂', label: '笑死', text: '😂 哈哈哈笑死我了！' },
					{ icon: '😱', label: '歪楼了', text: '😱 这怎么歪成这样了哈哈！' },
					{ icon: '👍', label: '画得好', text: '👍 这幅画太传神了！' },
					{ icon: '🤔', label: '啥呀', text: '🤔 我彻底看懵了...' },
					{ icon: '🔥', label: '666', text: '🔥 灵魂画手 666！' },
					{ icon: '👏', label: '大神', text: '👏 默契满分大神！' },
					{ icon: '💩', label: '抽象', text: '💩 抽象派艺术大师！' },
					{ icon: '❤️', label: '点赞', text: '❤️ 给这棒疯狂点赞！' }
				],
				replayEngine: null,

				toastInfo: { show: false, icon: '✨', text: '', timer: null }
			};
		},
		computed: {
			drawPaper() {
				return fitPaper(this.drawCanvasW, this.drawCanvasH, this.paperAspect);
			},
			paperMargins() {
				return !this.mySubmitted && this.paperAspect ? paperMarginStyle(this.drawPaper) : null;
			},
			capsuleRightStyle() {
				return this.capsuleRightPx > 0 ? { paddingRight: this.capsuleRightPx + 'px' } : {};
			},
			myReady() {
				return this.players.some(p => p.uid === this.currentUid && p.ready);
			},
			isHost() {
				return Boolean(this.creatorId && this.creatorId === this.currentUid);
			},
			mySubmitted() {
				return Boolean((this.myTask && this.myTask.submitted) || this.submittedUids.includes(this.currentUid));
			},
			submittedText() {
				return (this.myTask && this.myTask.submittedText) || '';
			},
			stageHeaderTitle() {
				if (this.stage === 'RELAY_DRAW') {
					return (this.myTask && this.myTask.promptText) || `第 ${this.stepIndex}/${this.totalSteps} 轮作画`;
				}
				if (this.stage === 'RELAY_GUESS') {
					return '猜词阶段';
				}
				if (this.stage === 'RELAY_REVEAL') {
					return `答案展示 ${this.activeBookIdx + 1}/${Math.max(1, this.books.length)}`;
				}
				return '画猜接龙';
			},
			activeBook() {
				return this.books[this.activeBookIdx] || null;
			},
			theaterScript() {
				const bk = this.activeBook;
				if (!bk) return [];
				const list = [];
				let banterIdx = 0;

				list.push({
					key: `${bk.bookId}_intro`,
					domId: `tmsg-${list.length}`,
					kind: 'host',
					text: `即将展示 @${bk.ownerName || '1号玩家'} 的题目，你成功猜到了吗~`
				});

				list.push({
					key: `${bk.bookId}_origin`,
					domId: `tmsg-${list.length}`,
					kind: 'word',
					authorUid: bk.ownerUid,
					authorName: bk.ownerName || '系统出题',
					isMine: bk.ownerUid === this.currentUid,
					prefix: '我的题目是 ',
					word: bk.originWord || '神秘词',
					allowMiniReact: false
				});

				for (const pg of (bk.pages || [])) {
					if (pg.type === 'prompt') continue;
					if (pg.type === 'draw' && !pg.strokes?.length) {
						list.push({
							key: `${bk.bookId}_blank_${pg.stepIndex}`,
							domId: `tmsg-${list.length}`,
							kind: 'host',
							text: `第${pg.stepIndex}棒没有画作，看看下一棒吧！`
						});
					} else if (pg.type === 'draw') {
						list.push({
							key: `${bk.bookId}_draw_${pg.stepIndex}`,
							domId: `tmsg-${list.length}`,
							kind: 'draw',
							authorUid: pg.authorUid,
							authorName: pg.authorName || '画师',
							isMine: pg.authorUid === this.currentUid,
							canvasId: `theaterCanvas_${this.activeBookIdx}_${pg.stepIndex}`,
							page: pg
						});
					} else if (pg.type === 'guess') {
						const banterFn = HOST_BANTERS[banterIdx % HOST_BANTERS.length];
						banterIdx++;
						list.push({
							key: `${bk.bookId}_banter_${pg.stepIndex}`,
							domId: `tmsg-${list.length}`,
							kind: 'host',
							text: banterFn(pg.authorName || '小伙伴')
						});
						list.push({
							key: `${bk.bookId}_guess_${pg.stepIndex}`,
							domId: `tmsg-${list.length}`,
							kind: 'word',
							authorUid: pg.authorUid,
							authorName: pg.authorName || '猜词员',
							isMine: pg.authorUid === this.currentUid,
							prefix: '我猜测的是 ',
							word: pg.text || '（未作答）',
							allowMiniReact: true,
							page: pg
						});
					}
				}

				list.push({
					key: `${bk.bookId}_outro_host`,
					domId: `tmsg-${list.length}`,
					kind: 'host',
					text: '答案展示完毕~ 你最喜欢谁的灵魂画作，快给 TA 点个赞吧~'
				});

				list.push({
					key: `${bk.bookId}_vote`,
					domId: `tmsg-${list.length}`,
					kind: 'vote'
				});

				return list;
			},
			visibleTheaterMessages() {
				return this.theaterScript.slice(0, this.visibleMsgCount);
			}
		},
		onLoad(options) {
			const me = getCachedUser();
			this.currentUid = me.uid || me.userId || 'u_me';
			if (options) {
				if (options.roomId) this.roomId = decodeURIComponent(options.roomId);
				if (options.roomCode) this.roomCode = decodeURIComponent(options.roomCode);
			}
			this.strokeStack = createStrokeStack();
			this.computeCanvasSizes();
			this.bindSocketEvents();

			const snap = gameSocket.getSnapshot();
			if (snap && snap.relayState) {
				this.applyRelayState(snap.relayState);
			}

			if (this.roomId) {
				gameSocket.connect(this.roomId, 'draw');
			}

			this._syncFallbackTimer = setTimeout(() => {
				if (!this.stage && this.roomId) {
					this.forceResyncRelay(true);
				}
			}, 1200);
		},
		onResize() {
			clearTimeout(this._resizeTimer);
			this._resizeTimer = setTimeout(() => {
				if (this.replayEngine) this.replayEngine.stop();
				this.computeCanvasSizes();
				this.$nextTick(() => {
					if (this.stage === 'RELAY_DRAW') this.measureDrawCanvas(() => this.redrawDrawCanvas());
					else if (this.stage === 'RELAY_GUESS') this.renderStrokesOnCtx(this.guessCtx, this.myTask?.prevStrokes || [], this.guessCanvasSize);
					else if (this.stage === 'RELAY_REVEAL') {
						if (this.revealViewMode === 'chain') this.renderChainCanvases();
						else this.renderAllVisibleTheaterCanvases();
					}
				});
			}, 120);
		},
		onUnload() {
			clearTimeout(this._resizeTimer);
			this.stopLocalTimer();
			this.stopTheaterTimers();
			if (this.promptSplashTimer) clearTimeout(this.promptSplashTimer);
			if (this._syncFallbackTimer) clearTimeout(this._syncFallbackTimer);
			clearTimeout(this._favoriteTimer);
			if (this.replayEngine) this.replayEngine.stop();
			this.unbindSocketEvents();
		},
		methods: {
			computeCanvasSizes() {
				try {
					const sys = uni.getSystemInfoSync();
					const w = sys.windowWidth || 375;
					const h = sys.windowHeight || 667;
					const isPc = w >= 768;
					if (isPc) {
						this.guessCanvasSize = Math.floor(Math.min(Math.max(240, h - 300), 380));
						this.theaterCanvasSize = 210;
						this.chainCanvasSize = 152;
					} else {
						this.guessCanvasSize = Math.floor(Math.min(w - 76, h * 0.36, 280));
						this.theaterCanvasSize = Math.floor(Math.min(w - 130, 196));
						this.chainCanvasSize = 136;
					}
				} catch (e) {}
			},
			showToast(text, icon = '✨') {
				if (this.toastInfo.timer) clearTimeout(this.toastInfo.timer);
				this.toastInfo = { show: true, icon, text, timer: null };
				this.toastInfo.timer = setTimeout(() => { this.toastInfo.show = false; }, 1900);
			},
			isPlayerSubmitted(uid) {
				return this.submittedUids.includes(uid);
			},
			seatBadgeText(uid) {
				if (this.stage === 'RELAY_REVEAL') return '看戏中';
				const done = this.isPlayerSubmitted(uid);
				if (this.stage === 'RELAY_DRAW') return done ? '已画好' : '绘画中';
				if (this.stage === 'RELAY_GUESS') return done ? '已猜词' : '猜词中';
				return '准备中';
			},
			seatBadgeClass(uid) {
				if (this.stage === 'RELAY_REVEAL') return 'tag-watch';
				return this.isPlayerSubmitted(uid) ? 'tag-done' : 'tag-working';
			},
			getPlayerAvatar(uid) {
				const found = this.players.find(p => p.uid === uid);
				return (found && found.avatarUrl) || this.defaultAvatar;
			},
			syncStackFlags() {
				if (!this.strokeStack) return;
				this.canUndo = this.strokeStack.canUndo();
				this.canRedo = this.strokeStack.canRedo();
				const visible = this.strokeStack.getVisibleStrokes();
				this.paperAspect = visible.length ? visible[0].aspect || 1 : 0;
			},
			bindSocketEvents() {
				this._onConnect = () => {
					if (!this.stage) {
						gameSocket.send({ type: 'RELAY_SYNC_REQUEST', data: null });
					}
				};
				this._onRelayState = (data) => this.applyRelayState(data);
				this._onRoster = room => {
					if (!room || room.roomId !== this.roomId) return;
					if (Array.isArray(room.players)) this.players = room.players;
					this.creatorId = room.relayLeaderId || room.creatorId || '';
					if (room.gameMode === 'classic') this.handleBackToRoom();
				};
				this._onRelayProgress = (p) => {
					if (!p) return;
					this.submittedUids = Array.isArray(p.submittedUids) ? p.submittedUids : this.submittedUids;
					this.submittedCount = p.submittedCount ?? this.submittedUids.length;
					this.totalPlayers = p.totalPlayers ?? this.totalPlayers;
				};
				this._onRevealSync = (cur) => {
					if (!cur || this.freeBrowse) return;
					const nextIdx = cur.bookIdx || 0;
					if (nextIdx !== this.activeBookIdx) {
						this.activeBookIdx = nextIdx;
						this.startTheaterPlayback();
					}
				};
				this._onPageLiked = (info) => {
					if (!info) return;
					const bk = this.books.find(b => b.bookId === info.bookId);
					const pg = bk && bk.pages.find(x => x.stepIndex === Number(info.stepIndex));
					if (pg) {
						pg.likesCount = info.likesCount;
						if (!pg.reactions) pg.reactions = { like: info.likesCount, poop: 0, egg: 0, worship: 0 };
						else pg.reactions.like = info.likesCount;
						if (info.uid === this.currentUid) pg.likedByMe = !pg.likedByMe;
					}
				};
				this._onPageReacted = (info) => {
					if (!info) return;
					const bk = this.books.find(b => b.bookId === info.bookId);
					const pg = bk && bk.pages.find(x => x.stepIndex === Number(info.stepIndex));
					if (pg && info.reactions) {
						pg.reactions = { ...info.reactions };
						if (info.reactions.like !== undefined) pg.likesCount = info.reactions.like;
						if (info.uid === this.currentUid && info.reaction === 'like') {
							pg.likedByMe = Boolean(info.active);
						}
					}
				};
				this._onBookVoted = (info) => {
					if (!info) return;
					const bk = this.books.find(b => b.bookId === info.bookId);
					if (bk && info.votes) {
						bk.votes = { ...info.votes };
						if (info.uid === this.currentUid) {
							bk.myVote = info.vote;
							this.bookVotes[bk.bookId] = info.vote;
						}
					}
				};
				this._onPageSaved = (info) => {
					if (!info || this.stage !== 'RELAY_REVEAL') return;
					const bk = this.books.find(b => b.bookId === info.bookId);
					const pg = bk && bk.pages.find(x => x.stepIndex === Number(info.stepIndex));
					if (!pg || typeof info.paintId !== 'string') return;
					clearTimeout(this._favoriteTimer);
					this.pendingFavorite = '';
					pg.savedPaintId = info.paintId;
					this.showToast(info.paintId ? '已加入我的收藏' : '已取消收藏', info.paintId ? '★' : '☆');
				};
				this._onChat = (msg) => {
					if (!msg || !msg.message) return;
					this.chatList.push({
						isSystem: Boolean(msg.isSystem),
						fromName: msg.fromName || '小伙伴',
						message: msg.message
					});
					if (this.chatList.length > 60) this.chatList.shift();
					this.followFeedEnd('lastChatId', 'relay-chat-end');
				};
				this._onError = (err) => {
					clearTimeout(this._favoriteTimer);
					this.pendingFavorite = '';
					if (err) this.showToast(String(err), '⚠️');
				};

				gameSocket.on('CONNECT_SUCCESS', this._onConnect);
				gameSocket.on('RELAY_STATE', this._onRelayState);
				gameSocket.on('PLAYER_JOIN', this._onRoster);
				gameSocket.on('PLAYER_LEAVE', this._onRoster);
				gameSocket.on('PLAYER_READY', this._onRoster);
				gameSocket.on('RELAY_PROGRESS', this._onRelayProgress);
				gameSocket.on('RELAY_REVEAL_SYNC', this._onRevealSync);
				gameSocket.on('RELAY_PAGE_LIKED', this._onPageLiked);
				gameSocket.on('RELAY_PAGE_REACTED', this._onPageReacted);
				gameSocket.on('RELAY_BOOK_VOTED', this._onBookVoted);
				gameSocket.on('RELAY_PAGE_SAVED', this._onPageSaved);
				gameSocket.on('CHAT', this._onChat);
				gameSocket.on('ERROR', this._onError);
			},
			unbindSocketEvents() {
				gameSocket.off('CONNECT_SUCCESS', this._onConnect);
				gameSocket.off('RELAY_STATE', this._onRelayState);
				gameSocket.off('PLAYER_JOIN', this._onRoster);
				gameSocket.off('PLAYER_LEAVE', this._onRoster);
				gameSocket.off('PLAYER_READY', this._onRoster);
				gameSocket.off('RELAY_PROGRESS', this._onRelayProgress);
				gameSocket.off('RELAY_REVEAL_SYNC', this._onRevealSync);
				gameSocket.off('RELAY_PAGE_LIKED', this._onPageLiked);
				gameSocket.off('RELAY_PAGE_REACTED', this._onPageReacted);
				gameSocket.off('RELAY_BOOK_VOTED', this._onBookVoted);
				gameSocket.off('RELAY_PAGE_SAVED', this._onPageSaved);
				gameSocket.off('CHAT', this._onChat);
				gameSocket.off('ERROR', this._onError);
			},
			forceResyncRelay(silent = false) {
				const snap = gameSocket.getSnapshot();
				if (snap && snap.relayState) {
					this.applyRelayState(snap.relayState);
					return;
				}
				if (this.roomId) {
					gameSocket.connect(this.roomId, 'draw');
				}
				gameSocket.send({ type: 'RELAY_SYNC_REQUEST', data: null });
				if (!silent) {
					this.showToast('正在向画室同步当前接龙进度...', '🔄');
				}
			},
			triggerPromptSplash() {
				if (this.promptSplashTimer) clearTimeout(this.promptSplashTimer);
				this.showPromptSplash = true;
				this.promptSplashTimer = setTimeout(() => {
					this.showPromptSplash = false;
				}, 2400);
			},
			applyRelayState(st) {
				if (!st) return;
				clearTimeout(this._favoriteTimer);
				this.pendingFavorite = '';
				const prevStage = this.stage;
				const stepChanged = this.stage !== st.stage || this.stepIndex !== st.stepIndex;
				if (prevStage && stepChanged) this.audio.effect(st.stage === 'RELAY_REVEAL' ? 'finish' : 'turn');

				this.roomId = st.roomId || this.roomId;
				this.roomCode = st.roomCode || this.roomCode;
				this.creatorId = st.relayLeaderId || st.creatorId || '';
				this.stage = st.stage || '';
				this.stepIndex = Number(st.stepIndex) || 0;
				this.totalSteps = Number(st.totalSteps) || 4;
				this.timeLeft = Number(st.timeLeft) || 0;
				this.submittedUids = Array.isArray(st.submittedUids) ? st.submittedUids : [];
				this.submittedCount = st.submittedCount ?? this.submittedUids.length;
				this.totalPlayers = st.totalPlayers ?? (st.players ? st.players.length : 0);
				if (Array.isArray(st.players)) this.players = st.players;
				const wordChanged = !stepChanged && this.stage === 'RELAY_DRAW' && this.myTask?.promptText &&
					st.myTask?.promptText && st.myTask.promptText !== this.myTask.promptText;
				this.myTask = st.myTask || null;
				if (wordChanged) {
					this.strokeStack.reset();
					this.syncStackFlags();
					this.redrawDrawCanvas();
					this.showToast('题目已更新', '🎲');
				}
				if (Array.isArray(st.recentChats) && this.chatList.length === 0) {
					this.chatList = st.recentChats.map(c => ({
						isSystem: Boolean(c.isSystem),
						fromName: c.fromName,
						message: c.message
					}));
					if (this.chatList.length) this.followFeedEnd('lastChatId', 'relay-chat-end');
				}

				if (this.stage === 'RELAY_REVEAL') {
					this.books = Array.isArray(st.books) ? st.books : [];
					this.summaryStats = st.summaryStats || null;
					this.stopLocalTimer();
					if (prevStage !== 'RELAY_REVEAL') {
						this.activeBookIdx = (st.revealCursor && st.revealCursor.bookIdx) || 0;
						this.startTheaterPlayback();
					} else if (st.revealCursor && !this.freeBrowse && st.revealCursor.bookIdx !== this.activeBookIdx) {
						this.activeBookIdx = st.revealCursor.bookIdx || 0;
						this.startTheaterPlayback();
					}
					return;
				}

				this.stopTheaterTimers();
				this.startLocalTimer();

				if (stepChanged) {
					this.activeToolPopup = '';
					this.isDrawing = false;
					this.currentPathPoints = [];
					if (this.replayEngine) this.replayEngine.stop();
					if (this.stage === 'RELAY_DRAW') {
						const submitted = this.myTask?.submittedStrokes || [];
						this.canvasBgColor = artworkBackground(submitted);
						this.strokeStack.replaceAll(submitted);
						this.syncStackFlags();
						this.currentTool = 'pen';
						if (!this.mySubmitted) this.triggerPromptSplash();
						this.$nextTick(() => {
							this.drawCtx = uni.createCanvasContext('relayDrawCanvas', this);
							this.measureDrawCanvas(() => this.redrawDrawCanvas());
							setTimeout(() => this.measureDrawCanvas(() => this.redrawDrawCanvas()), 220);
						});
					} else if (this.stage === 'RELAY_GUESS') {
						this.showPromptSplash = false;
						this.guessInput = '';
						this.$nextTick(() => {
							this.guessCtx = uni.createCanvasContext('relayGuessCanvas', this);
							this.renderStrokesOnCtx(this.guessCtx, (this.myTask && this.myTask.prevStrokes) || [], this.guessCanvasSize, '#ffffff');
						});
					}
				}
			},
			startLocalTimer() {
				this.stopLocalTimer();
				this.localTimer = setInterval(() => {
					if (this.roomConnected && this.timeLeft > 0) {
						this.timeLeft -= 1;
						if (!this.mySubmitted && this.timeLeft >= 1 && this.timeLeft <= 3) this.audio.effect('tick');
					}
				}, 1000);
			},
			stopLocalTimer() {
				if (this.localTimer) {
					clearInterval(this.localTimer);
					this.localTimer = null;
				}
			},
			measureDrawCanvas(cb) {
				uni.createSelectorQuery().in(this).select('#relayDrawCanvas').boundingClientRect((rect) => {
					if (rect && rect.width > 0 && rect.height > 0) {
						this.drawCanvasW = rect.width;
						this.drawCanvasH = rect.height;
						this.canvasLeft = rect.left;
						this.canvasTop = rect.top;
					}
					if (typeof cb === 'function') cb();
				}).exec();
			},

			handleRefreshWord() {
				if (this.stage !== 'RELAY_DRAW' || this.stepIndex !== 1 || this.mySubmitted) return;
				gameSocket.send({ type: 'RELAY_REFRESH_WORD', data: null });
			},

			toggleToolPopup(kind) {
				if (kind === 'pen') this.currentTool = 'pen';
				this.activeToolPopup = this.activeToolPopup === kind ? '' : kind;
			},
			selectColor(c) {
				this.currentTool = 'pen';
				this.currentColor = c;
				this.activeToolPopup = '';
			},
			selectSize(idx) {
				this.currentTool = 'pen';
				this.currentSizeIndex = idx;
				this.activeToolPopup = '';
			},
			selectCanvasBg(bgHex) {
				this.canvasBgColor = bgHex;
				this.activeToolPopup = '';
				this.redrawDrawCanvas();
			},
			toggleEraser() {
				this.activeToolPopup = '';
				this.currentTool = this.currentTool === 'eraser' ? 'pen' : 'eraser';
			},
			getPointerPos(e) {
				// #ifdef H5
				const rect = e.currentTarget?.getBoundingClientRect?.();
				if (rect && rect.width > 0 && rect.height > 0) {
					this.drawCanvasW = rect.width;
					this.drawCanvasH = rect.height;
					this.canvasLeft = rect.left;
					this.canvasTop = rect.top;
				}
				// #endif
				const touch = e.touches?.[0] || e.changedTouches?.[0];
				const pointer = touch || e;
				const x = pointer.clientX !== undefined ? pointer.clientX - this.canvasLeft : pointer.x;
				const y = pointer.clientY !== undefined ? pointer.clientY - this.canvasTop : pointer.y;
				if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
				const paper = this.drawPaper;
				const pos = paperPoint({ x, y }, paper, !this.isDrawing);
				return pos && { x: (pos.x - paper.x) / paper.width, y: (pos.y - paper.y) / paper.height };
			},
			onDrawStart(e) {
				if (this.stage !== 'RELAY_DRAW' || this.mySubmitted || this.showPromptSplash) return;
				this.activeToolPopup = '';
				this.measureDrawCanvas();
				const pt = this.getPointerPos(e);
				if (!pt) return;
				this.isDrawing = true;
				this.currentStrokeId = `rs_${Date.now()}_${Math.floor(Math.random() * 999)}`;
				this.currentPathPoints = [pt];
				this.redrawDrawCanvas();
			},
			onDrawMove(e) {
				if (!this.isDrawing || this.stage !== 'RELAY_DRAW' || this.mySubmitted) return;
				const pt = this.getPointerPos(e);
				if (!pt) return;
				const prev = this.currentPathPoints[this.currentPathPoints.length - 1];
				if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 0.004) return;
				this.currentPathPoints.push(pt);
				this.redrawDrawCanvas();
			},
			currentDrawStroke() {
				const widthPx = this.currentTool === 'eraser' ? 22 : this.strokeSizes[this.currentSizeIndex];
				return {
					tool: this.currentTool,
					strokeId: this.currentStrokeId,
					color: this.currentTool === 'eraser' ? this.canvasBgColor : this.currentColor,
					width: Math.min(1, widthPx / this.drawPaper.width),
					aspect: this.drawPaper.aspect,
					paths: this.currentPathPoints,
					isEnd: true
				};
			},
			onDrawEnd() {
				if (!this.isDrawing) return;
				this.isDrawing = false;
				if (this.currentPathPoints.length > 0) {
					this.strokeStack.pushStroke(this.currentDrawStroke(), 0);
					this.syncStackFlags();
				}
				this.currentPathPoints = [];
				this.redrawDrawCanvas();
			},
			handleUndo() {
				if (!this.strokeStack.canUndo()) return;
				this.strokeStack.undo();
				this.syncStackFlags();
				this.redrawDrawCanvas();
			},
			handleRedo() {
				if (!this.strokeStack.canRedo()) return;
				this.strokeStack.redo();
				this.syncStackFlags();
				this.redrawDrawCanvas();
			},
			handleClearCanvas() {
				this.activeToolPopup = '';
				this.strokeStack.pushClear();
				this.syncStackFlags();
				this.redrawDrawCanvas();
			},
			redrawDrawCanvas() {
				if (!this.drawCtx) return;
				const strokes = this.strokeStack.getVisibleStrokes();
				if (this.isDrawing && this.currentPathPoints.length) strokes.push(this.currentDrawStroke());
				renderStaticArtwork(this.drawCtx, strokes, this.drawCanvasW, this.drawCanvasH, this.canvasBgColor);
			},
			renderStrokesOnCtx(ctx, strokes, size, bgColor = '#ffffff') {
				renderStaticArtwork(ctx, strokes, size, size, bgColor);
			},
			handleSubmitDraw() {
				if (this.mySubmitted) return;
				const strokes = this.strokeStack.getVisibleStrokes().map(s => ({ ...s, bgColor: this.canvasBgColor }));
				if (!strokes.length) {
					this.showToast('先画上几笔再提交吧～', '🎨');
					return;
				}
				const message = { type: 'RELAY_SUBMIT_DRAW', data: { strokes } };
				// 画笔消息只包含数值与 ASCII 标识，避免超出服务端的单帧上限。
				if (JSON.stringify(message).length > 256 * 1024) {
					this.showToast('画作太大，请撤销部分笔迹再提交', '⚠️');
					return;
				}
				gameSocket.send(message);
			},

			replayIncomingDrawing() {
				const strokes = (this.myTask && this.myTask.prevStrokes) || [];
				if (!strokes.length || !this.guessCtx) return;
				if (this.replayEngine) this.replayEngine.stop();
				this.replayEngine = new PaintReplayEngine(this.guessCtx, this.guessCanvasSize, this.guessCanvasSize, { baseIntervalMs: 26 });
				this.replayEngine.loadStrokes(strokes);
				this.replayEngine.play();
			},
			handleSubmitGuess() {
				if (this.mySubmitted) return;
				const text = this.guessInput.trim();
				if (!text) {
					this.showToast('请输入你猜的词语哦', '💡');
					return;
				}
				gameSocket.send({ type: 'RELAY_SUBMIT_GUESS', data: { text } });
			},

			// ================= 会玩同款群聊式「答案展示」剧场 =================
			stopTheaterTimers() {
				if (this.theaterTimer) {
					clearTimeout(this.theaterTimer);
					this.theaterTimer = null;
				}
				if (this.nextBookTimer) {
					clearInterval(this.nextBookTimer);
					this.nextBookTimer = null;
				}
			},
			toggleRevealViewMode() {
				this.revealViewMode = this.revealViewMode === 'theater' ? 'chain' : 'theater';
				this.$nextTick(() => {
					if (this.revealViewMode === 'chain') {
						this.renderChainCanvases();
					} else {
						this.renderAllVisibleTheaterCanvases();
					}
				});
			},
			selectRevealBook(bIdx) {
				this.activeBookIdx = bIdx;
				if (this.isHost && !this.freeBrowse) {
					gameSocket.send({ type: 'RELAY_REVEAL_NAV', data: { bookIdx: bIdx, pageIdx: 0 } });
				}
				if (this.revealViewMode === 'chain') {
					this.$nextTick(() => this.renderChainCanvases());
				} else {
					this.startTheaterPlayback();
				}
			},
			goNextRevealBook() {
				if (this.activeBookIdx < this.books.length - 1) {
					this.selectRevealBook(this.activeBookIdx + 1);
				}
			},
			toggleFreeBrowse() {
				this.freeBrowse = !this.freeBrowse;
				this.showToast(this.freeBrowse ? '已切自由浏览' : '已切同步跟随', '👀');
			},
			toggleAutoPlay() {
				this.isAutoPlaying = !this.isAutoPlaying;
				if (this.isAutoPlaying) {
					if (this.visibleMsgCount < this.theaterScript.length) {
						this.scheduleNextTheaterLine();
					} else if (this.activeBookIdx < this.books.length - 1) {
						this.startNextBookCountdown();
					}
				} else {
					this.stopTheaterTimers();
				}
			},
			startTheaterPlayback() {
				this.stopTheaterTimers();
				this.nextBookCountdown = 0;
				const total = this.theaterScript.length;
				if (!total) return;
				this.visibleMsgCount = Math.min(2, total);
				this.scrollTheaterToLatest();
				this.$nextTick(() => this.renderAllVisibleTheaterCanvases());
				if (this.isAutoPlaying) {
					this.scheduleNextTheaterLine();
				}
			},
			scheduleNextTheaterLine() {
				if (this.theaterTimer) clearTimeout(this.theaterTimer);
				if (!this.isAutoPlaying) return;
				if (this.visibleMsgCount >= this.theaterScript.length) {
					this.startNextBookCountdown();
					return;
				}
				const lastItem = this.theaterScript[this.visibleMsgCount - 1];
				const delay = lastItem && lastItem.kind === 'draw' ? 2400 : 1450;
				this.theaterTimer = setTimeout(() => {
					this.revealNextTheaterLine();
					if (this.isAutoPlaying) this.scheduleNextTheaterLine();
				}, delay);
			},
			revealNextTheaterLine() {
				if (this.visibleMsgCount >= this.theaterScript.length) {
					this.startNextBookCountdown();
					return;
				}
				this.visibleMsgCount += 1;
				const newest = this.theaterScript[this.visibleMsgCount - 1];
				this.scrollTheaterToLatest();
				this.$nextTick(() => {
					if (newest && newest.kind === 'draw') {
						this.renderSingleTheaterCanvas(newest);
					}
					if (this.visibleMsgCount >= this.theaterScript.length && this.isAutoPlaying) {
						this.startNextBookCountdown();
					}
				});
			},
			revealAllTheaterLines() {
				this.stopTheaterTimers();
				this.visibleMsgCount = this.theaterScript.length;
				this.scrollTheaterToLatest();
				this.$nextTick(() => this.renderAllVisibleTheaterCanvases());
				if (this.isAutoPlaying) this.startNextBookCountdown();
			},
			startNextBookCountdown() {
				if (this.nextBookTimer) clearInterval(this.nextBookTimer);
				if (this.activeBookIdx >= this.books.length - 1) {
					this.nextBookCountdown = 0;
					return;
				}
				this.nextBookCountdown = 10;
				this.nextBookTimer = setInterval(() => {
					if (!this.isAutoPlaying) return;
					if (this.nextBookCountdown > 1) {
						this.nextBookCountdown -= 1;
					} else {
						clearInterval(this.nextBookTimer);
						this.nextBookTimer = null;
						this.goNextRevealBook();
					}
				}, 1000);
			},
			scrollTheaterToLatest() {
				this.followFeedEnd('lastTheaterMsgId', 'theater-end');
			},
			followFeedEnd(field, anchor) {
				// 先让新内容完成布局。即使聊天已满 60 条或重播同题也要重新定位。
				this[field] = '';
				this.$nextTick(() => { this[field] = anchor; });
			},
			renderSingleTheaterCanvas(item) {
				if (!item || item.kind !== 'draw') return;
				const ctx = uni.createCanvasContext(item.canvasId, this);
				this.renderStrokesOnCtx(ctx, (item.page && item.page.strokes) || [], this.theaterCanvasSize, '#fdfbf7');
			},
			renderAllVisibleTheaterCanvases() {
				for (const item of this.visibleTheaterMessages) {
					if (item.kind === 'draw') {
						this.renderSingleTheaterCanvas(item);
					}
				}
			},
			replayTheaterCanvas(item) {
				if (!item || !item.page || !Array.isArray(item.page.strokes) || !item.page.strokes.length) return;
				const ctx = uni.createCanvasContext(item.canvasId, this);
				if (!ctx) return;
				if (this.replayEngine) this.replayEngine.stop();
				this.replayEngine = new PaintReplayEngine(ctx, this.theaterCanvasSize, this.theaterCanvasSize, { baseIntervalMs: 26 });
				this.replayEngine.loadStrokes(item.page.strokes);
				this.replayEngine.play();
			},
			renderChainCanvases() {
				if (!this.activeBook) return;
				for (const pg of (this.activeBook.pages || [])) {
					if (pg.type !== 'draw' || !pg.strokes?.length) continue;
					const ctx = uni.createCanvasContext('chainCanvas_' + pg.stepIndex, this);
					this.renderStrokesOnCtx(ctx, pg.strokes || [], this.chainCanvasSize, '#fdfbf7');
				}
			},
			getPageReactCount(pg, kind) {
				if (!pg) return 0;
				if (pg.reactions && pg.reactions[kind] !== undefined) return Number(pg.reactions[kind]) || 0;
				if (kind === 'like') return Number(pg.likesCount) || 0;
				return 0;
			},
			getBookVoteCount(bk, kind) {
				if (!bk || !bk.votes) return 0;
				return Number(bk.votes[kind]) || 0;
			},
			reactToTheaterItem(item, kind) {
				if (!this.activeBook || !item || !item.page) return;
				gameSocket.send({
					type: 'RELAY_REACT_PAGE',
					data: { bookId: this.activeBook.bookId, stepIndex: item.page.stepIndex, reaction: kind }
				});
			},
			castBookVote(kind) {
				if (!this.activeBook) return;
				gameSocket.send({
					type: 'RELAY_VOTE_BOOK',
					data: { bookId: this.activeBook.bookId, vote: kind }
				});
			},
			handleLikePage(pg) {
				if (!this.activeBook || !pg) return;
				gameSocket.send({
					type: 'RELAY_LIKE_PAGE',
					data: { bookId: this.activeBook.bookId, stepIndex: pg.stepIndex }
				});
			},
			favoriteLabel(pg) {
				if (this.pendingFavorite === (this.activeBook?.bookId + ':' + pg.stepIndex)) return '同步中';
				return pg.savedPaintId ? '已收藏' : '收藏';
			},
			handleSavePage(pg) {
				if (!this.activeBook || !pg?.strokes?.length || this.pendingFavorite) return;
				const bookId = this.activeBook.bookId;
				const sent = gameSocket.send({
					type: 'RELAY_SAVE_PAGE',
					data: { bookId, stepIndex: pg.stepIndex, favorite: !pg.savedPaintId }
				});
				if (!sent) return this.showToast('连接中断，收藏未确认', '⚠️');
				this.pendingFavorite = bookId + ':' + pg.stepIndex;
				this._favoriteTimer = setTimeout(() => {
					this.pendingFavorite = '';
					if (this.stage !== 'RELAY_REVEAL') return;
					this.showToast('收藏未确认，正在同步', '⚠️');
					gameSocket.send({ type: 'RELAY_SYNC_REQUEST', data: null });
				}, 5000);
			},
			sendQuickEmoji(em) {
				this.showEmojiPicker = false;
				if (!em) return;
				gameSocket.send({ type: 'CHAT', data: { message: em.text || em.icon } });
			},
			handleSendChat() {
				const msg = this.chatInput.trim();
				if (!msg) return;
				this.chatInput = '';
				gameSocket.send({ type: 'CHAT', data: { message: msg } });
			},
			handleRematch() {
				gameSocket.send({ type: 'PLAYER_READY', data: null });
			},
			handleBackToRoom() {
				if (this.returningToRoom) return;
				this.returningToRoom = true;
				this.stopLocalTimer();
				this.stopTheaterTimers();
				uni.redirectTo({
					url: `/pages/room/room?roomId=${encodeURIComponent(this.roomId)}&roomCode=${encodeURIComponent(this.roomCode)}&gameMode=relay`
				});
			}
		}
	};
</script>

<style>
	/* 会玩同款梦幻淡紫蓝插画背景（PC 16:9 / 移动 9:16） */
	.page-bg-shell { position: relative; min-height: 100vh; width: 100vw; overflow: hidden; background: linear-gradient(180deg, #8091eb 0%, #a8b9fa 100%); }
	.page-fixed-bg-img { position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; z-index: 0; pointer-events: none; }
	.bg-pc-only { display: none; }
	.bg-mobile-only { display: block; }
	page { background-color: #8b9cf0; min-height: 100vh; color: #ffffff; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }

	.relay-container {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		height: 100vh;
		padding: 10px 14px 12px 14px;
		box-sizing: border-box;
		gap: 8px;
		overflow: hidden;
	}

	/* 顶栏 */
	.game-top-nav {
		display: flex;
		justify-content: space-between;
		align-items: center;
		min-height: 44px;
		padding: 2px 6px;
		position: relative;
		flex-shrink: 0;
	}
	.nav-left-icons, .nav-right-icons { display: flex; gap: 10px; align-items: center; z-index: 2; }
	.nav-btn-icon { font-size: 24px; color: #ffffff; font-weight: bold; cursor: pointer; text-shadow: 0 2px 6px rgba(49, 46, 129, 0.28); }
	.timer-clock-badge {
		display: flex; align-items: center; gap: 4px;
		background: rgba(49, 46, 129, 0.36);
		padding: 4px 12px; border-radius: 999px;
		border: 1px solid rgba(255, 255, 255, 0.58);
		backdrop-filter: blur(6px);
	}
	.timer-clock-badge.reveal-clock { background: rgba(99, 102, 241, 0.45); }
	.clock-icon { font-size: 14px; }
	.clock-num { font-size: 14px; font-weight: 900; color: #ffffff; }

	.nav-center-info {
		position: absolute; left: 50%; transform: translateX(-50%);
		display: flex; flex-direction: column; align-items: center; pointer-events: none;
	}
	.top-word-hint { font-size: 19px; font-weight: 900; color: #ffffff; letter-spacing: 1px; text-shadow: 0 2px 8px rgba(49, 46, 129, 0.35); white-space: nowrap; }
	.room-code-row { margin-top: 1px; }
	.room-code-text { font-size: 11px; color: rgba(255, 255, 255, 0.9); white-space: nowrap; }

	.relay-sound-open {
		width: 32px; height: 32px; line-height: 30px; font-size: 19px; font-weight: 800; padding: 0; margin: 0;
		background: rgba(49, 46, 129, 0.45); border-radius: 50%; color: #fff; border: 1px solid rgba(255,255,255,.6);
	}
	.relay-sound-mask {
		position: fixed; inset: 0; z-index: 3000; display: flex; align-items: center; justify-content: center;
		background: rgba(31,28,71,.48);
	}
	.relay-sound-panel {
		width: 84%; max-width: 340px; max-height: 90vh; overflow: auto; box-sizing: border-box; background: #fff;
		color: #393263; border-radius: 24px; padding: 22px; box-shadow: 0 16px 48px rgba(39,31,82,.24);
	}
	.relay-sound-title { font-size: 19px; font-weight: 900; display: block; text-align: center; margin-bottom: 6px; }
	.relay-sound-row { display: flex; justify-content: space-between; align-items: center; padding: 12px 0; font-size: 15px; font-weight: 700; }
	.relay-sound-close { margin-top: 10px; border-radius: 24px; background: #6454bb; font-size: 16px; font-weight: 800; color: #fff; }
	.nav-mode-pill {
		background: rgba(49, 46, 129, 0.36);
		border: 1px solid rgba(255, 255, 255, 0.52);
		border-radius: 999px; padding: 5px 12px; cursor: pointer;
		backdrop-filter: blur(6px);
	}
	.nav-mode-pill-txt { font-size: 12px; font-weight: 800; color: #ffffff; }

	/* 双栏画室工作区 */
	.relay-workspace { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 8px; overflow: hidden; }
	.relay-left-stage { display: flex; flex-direction: column; gap: 8px; min-height: 0; flex: 1; overflow: hidden; }

	/* 作画画板容器 */
	.canvas-viewport-card {
		flex: 1; min-height: 220px;
		background: #ffffff; border-radius: 20px; position: relative; overflow: hidden;
		box-shadow: 0 12px 30px rgba(49, 46, 129, 0.2);
		border: 3px solid rgba(255, 255, 255, 0.85);
		display: flex; align-items: center; justify-content: center;
	}
	.relay-canvas-el { display: block; border-radius: 12px; }
	.full-draw-canvas { width: 100% !important; height: 100% !important; border-radius: 0; }
	.canvas-top-refresh-pill {
		position: absolute; top: 10px; right: 12px; z-index: 6;
		background: rgba(238, 242, 255, 0.96); color: #4f46e5;
		border: 1px solid #c7d2fe; border-radius: 999px;
		padding: 4px 12px; font-size: 12px; font-weight: 900; cursor: pointer;
		box-shadow: 0 4px 12px rgba(79, 70, 229, 0.16);
	}
	.center-draw-guide {
		position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
		display: flex; flex-direction: column; align-items: center; gap: 6px; pointer-events: none;
	}
	.guide-hand-icon { font-size: 34px; }
	.guide-text { font-size: 14px; font-weight: 900; color: #6366f1; }

	/* 会玩同款「你的绘画词语是」传棒浮卡 */
	.prompt-splash-mask {
		position: absolute; inset: 0; z-index: 12;
		background: rgba(30, 27, 75, 0.45); backdrop-filter: blur(4px);
		display: flex; align-items: center; justify-content: center; padding: 16px;
	}
	.prompt-splash-card {
		width: 82%; max-width: 320px; background: #ffffff;
		border-radius: 22px; padding: 20px 18px;
		border: 3px solid #a5b4fc;
		box-shadow: 0 20px 44px rgba(30, 27, 75, 0.35);
		display: flex; flex-direction: column; align-items: center; gap: 8px;
	}
	.psc-head { display: flex; align-items: center; gap: 6px; }
	.psc-icon { font-size: 18px; }
	.psc-title { font-size: 15px; font-weight: 900; color: #312e81; }
	.psc-sub { font-size: 11px; color: #64748b; text-align: center; }
	.psc-word-box {
		margin: 6px 0 4px 0; width: 100%; text-align: center;
		background: #eef2ff; border: 1.5px solid #c7d2fe; border-radius: 14px; padding: 14px 10px;
	}
	.psc-word-txt { font-size: 24px; font-weight: 900; color: #4338ca; letter-spacing: 2px; }
	.psc-tap-tip { font-size: 11px; color: #94a3b8; }

	.canvas-locked-mask {
		position: absolute; inset: 0; background: rgba(15, 23, 42, 0.56); backdrop-filter: blur(4px);
		display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 16px; z-index: 10;
	}
	.locked-mask-txt { font-size: 15px; font-weight: 900; color: #ffffff; text-align: center; }
	.locked-mask-sub { font-size: 12px; color: rgba(255, 255, 255, 0.85); }

	/* 工具栏（与经典作画同款） */
	.drawer-toolbar-container {
		position: relative; background: #ffffff; border-radius: 16px;
		padding: 6px 12px; box-shadow: 0 8px 22px rgba(49, 46, 129, 0.16); flex-shrink: 0;
	}
	.toolbar-popup-card {
		position: absolute; bottom: 108%; left: 6px; right: 6px;
		background: #ffffff; border-radius: 16px; padding: 10px 12px;
		box-shadow: 0 12px 30px rgba(15, 23, 42, 0.22); border: 1.5px solid #e2e8f0; z-index: 80;
	}
	.size-popup-card { display: flex; justify-content: space-around; align-items: center; }
	.size-dot-wrapper { width: 34px; height: 34px; border-radius: 50%; display: flex; align-items: center; justify-content: center; cursor: pointer; }
	.size-dot-wrapper.selected { border: 2px solid #6366f1; background: #eef2ff; }
	.size-dot-inner { background: #1e293b; border-radius: 50%; }
	.palette-popup-card { display: grid; grid-template-columns: repeat(7, 1fr); gap: 8px; justify-items: center; }
	.color-grid-dot { width: 26px; height: 26px; border-radius: 50%; border: 2px solid #e2e8f0; cursor: pointer; }
	.color-grid-dot.selected { transform: scale(1.16); border-color: #6366f1; }
	.bg-popup-card { display: flex; justify-content: space-around; gap: 8px; }
	.bg-swatch-chip { display: flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 12px; background: #f8fafc; border: 1.5px solid #e2e8f0; cursor: pointer; }
	.bg-swatch-chip.selected { border-color: #6366f1; background: #eef2ff; }
	.bg-swatch-dot { width: 16px; height: 16px; border-radius: 50%; border: 1px solid #cbd5e1; }
	.bg-swatch-name { font-size: 12px; font-weight: 800; color: #334155; }

	.toolbar-main-bar { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
	.toolbar-left-group { display: flex; align-items: center; gap: 6px; }
	.tool-btn-icon-wrap {
		position: relative; width: 36px; height: 36px; border-radius: 11px;
		background: #f8fafc; border: 1.5px solid #e2e8f0;
		display: flex; align-items: center; justify-content: center; cursor: pointer;
	}
	.tool-btn-icon-wrap.active { background: #eef2ff; border-color: #6366f1; }
	.clear-btn-wrap { background: #fff1f2; border-color: #fecdd3; }
	.t-icon { font-size: 18px; }
	.current-color-dot-indicator { position: absolute; bottom: 3px; right: 3px; width: 9px; height: 9px; border-radius: 50%; border: 1.5px solid #ffffff; }
	.toolbar-right-actions { display: flex; align-items: center; gap: 8px; }
	.undo-redo-btn { font-size: 19px; cursor: pointer; padding: 2px 4px; }
	.undo-redo-btn.disabled { opacity: 0.3; }
	.finish-draw-pill { border-radius: 999px; padding: 7px 14px; cursor: pointer; background: linear-gradient(135deg, #6366f1, #4f46e5); box-shadow: 0 4px 12px rgba(79, 70, 229, 0.3); }
	.finish-draw-pill { flex-shrink: 0; white-space: nowrap; }
	.finish-draw-pill:active, .tool-btn-icon-wrap:active { transform: translateY(1px); }
	.finish-draw-txt { font-size: 13px; font-weight: 900; color: #ffffff; }

	/* 阶段 B：会玩同款「XX 作品」居中猜词浮卡 */
	.guess-stage-shell {
		flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 4px;
	}
	.huiwan-guess-card {
		width: 100%; max-width: 460px; max-height: 100%;
		background: #ffffff; border-radius: 22px; padding: 12px 14px 14px 14px;
		border: 3px solid #a5b4fc;
		box-shadow: 0 16px 38px rgba(49, 46, 129, 0.26);
		display: flex; flex-direction: column; align-items: center; gap: 8px;
		box-sizing: border-box;
	}
	.hgc-header { width: 100%; display: flex; justify-content: space-between; align-items: center; }
	.hgc-author-wrap { display: flex; align-items: center; gap: 8px; }
	.hgc-avatar { width: 32px; height: 32px; border-radius: 50%; border: 2px solid #c7d2fe; }
	.hgc-author-name { font-size: 14px; font-weight: 900; color: #1e293b; }
	.hgc-work-lbl { font-size: 12px; font-weight: 700; color: #64748b; }
	.hgc-header-right { display: flex; align-items: center; gap: 6px; }
	.hgc-replay-btn { font-size: 11px; font-weight: 900; color: #4f46e5; background: #eef2ff; border: 1px solid #c7d2fe; padding: 3px 9px; border-radius: 999px; cursor: pointer; }
	.hgc-mini-timer { font-size: 11px; font-weight: 900; color: #ffffff; background: #6366f1; padding: 3px 9px; border-radius: 999px; }
	.hgc-question-tip { font-size: 12px; font-weight: 800; color: #94a3b8; }
	.hgc-canvas-box {
		background: #fdfbf7; border-radius: 14px; border: 1.5px solid #e2e8f0; padding: 4px;
		display: flex; align-items: center; justify-content: center;
	}
	.hgc-input-row { width: 100%; display: flex; gap: 8px; align-items: center; margin-top: 2px; }
	.hgc-answer-input {
		flex: 1; height: 38px; background: #f1f5f9; border: 1.5px solid #c7d2fe;
		border-radius: 999px; padding: 0 14px; font-size: 13px; color: #0f172a; box-sizing: border-box;
	}
	.hgc-send-btn {
		height: 38px; line-height: 38px; padding: 0 16px; border-radius: 999px;
		background: linear-gradient(135deg, #22c55e, #16a34a); color: #ffffff;
		font-size: 13px; font-weight: 900; cursor: pointer; flex-shrink: 0;
	}
	.hgc-submitted-pill { width: 100%; text-align: center; background: #ecfdf5; border: 1px solid #86efac; border-radius: 12px; padding: 8px 12px; box-sizing: border-box; }
	.hgc-submitted-txt { font-size: 12px; font-weight: 900; color: #059669; }

	/* 阶段 C：会玩群聊式「答案展示」剧场 */
	.reveal-top-strip { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-shrink: 0; }
	.books-tabs-scroll { flex: 1; min-width: 0; white-space: nowrap; }
	.books-tabs-row { display: inline-flex; gap: 6px; padding: 2px 0; min-width: 100%; white-space: nowrap; }
	.book-tab-pill, .btp-num, .btp-word, .btp-dot { white-space: nowrap; flex-shrink: 0; }
	.book-tab-pill {
		display: inline-flex; align-items: center; gap: 5px;
		padding: 5px 11px; border-radius: 999px;
		background: rgba(255, 255, 255, 0.24); border: 1px solid rgba(255, 255, 255, 0.45);
		cursor: pointer; color: #ffffff;
	}
	.book-tab-pill.active { background: #ffffff; color: #4338ca; border-color: #ffffff; box-shadow: 0 4px 12px rgba(49, 46, 129, 0.22); }
	.btp-num { font-size: 11px; font-weight: 900; opacity: 0.8; }
	.btp-word { font-size: 12px; font-weight: 900; }
	.btp-dot { font-size: 11px; }
	.reveal-ctrl-pills { display: flex; gap: 6px; flex-shrink: 0; }
	.ctrl-mini-pill {
		background: rgba(30, 27, 75, 0.34); color: #ffffff; border: 1px solid rgba(255, 255, 255, 0.4);
		border-radius: 999px; padding: 5px 10px; font-size: 11px; font-weight: 800; cursor: pointer;
	}
	.ctrl-mini-pill.active { background: #4f46e5; border-color: #c7d2fe; }

	.theater-stage-card {
		flex: 1; min-height: 0;
		background: #eef2ff;
		border-radius: 20px; border: 3px solid rgba(255, 255, 255, 0.85);
		box-shadow: 0 12px 30px rgba(49, 46, 129, 0.2);
		display: flex; flex-direction: column; overflow: hidden;
	}
	.theater-feed-scroll { flex: 1; min-height: 0; padding: 12px 14px; box-sizing: border-box; }
	.theater-msg-list { display: flex; flex-direction: column; gap: 12px; padding-bottom: 10px; }

	.tmsg-wrapper { animation: msgSlideUp 0.26s ease both; }
	@keyframes msgSlideUp { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }

	.tmsg-row { display: flex; align-items: flex-start; gap: 8px; }
	.tmsg-row.row-reverse { flex-direction: row-reverse; }
	.tmsg-avatar { width: 34px; height: 34px; border-radius: 50%; border: 2px solid #ffffff; flex-shrink: 0; box-shadow: 0 2px 6px rgba(15, 23, 42, 0.14); }
	.host-avatar { background: linear-gradient(135deg, #fbbf24, #f97316); display: flex; align-items: center; justify-content: center; font-size: 18px; }
	.tmsg-col { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; max-width: 82%; }
	.tmsg-col.col-right { align-items: flex-end; }
	.tmsg-name-row { display: flex; align-items: center; gap: 5px; }
	.host-badge { font-size: 10px; font-weight: 900; background: #38bdf8; color: #ffffff; padding: 1px 6px; border-radius: 6px; }
	.tmsg-name { font-size: 11px; font-weight: 800; color: #64748b; }

	.tmsg-word-line { display: flex; align-items: center; gap: 6px; }
	.tmsg-word-line.line-reverse { flex-direction: row-reverse; }
	.tmsg-bubble {
		padding: 9px 13px; border-radius: 14px; font-size: 13px; line-height: 1.45;
		box-shadow: 0 3px 10px rgba(49, 46, 129, 0.08);
	}
	.host-bubble { background: #ffffff; color: #334155; border-top-left-radius: 4px; }
	.other-bubble { background: #ffffff; color: #1e293b; border-top-left-radius: 4px; }
	.mine-bubble { background: linear-gradient(135deg, #ec4899, #db2777); color: #ffffff; border-top-right-radius: 4px; }
	.tmsg-text { font-size: 13px; font-weight: 700; }
	.tmsg-highlight-word { font-size: 14px; font-weight: 900; color: #ef4444; background: #fef2f2; padding: 1px 6px; border-radius: 6px; margin-left: 2px; }
	.mine-bubble .tmsg-highlight-word { color: #fef08a; background: rgba(255, 255, 255, 0.2); }

	.word-mini-reacts { display: flex; gap: 4px; flex-shrink: 0; }
	.wmr-btn {
		display: flex; align-items: center; gap: 2px; background: #ffffff;
		border: 1px solid #e2e8f0; border-radius: 999px; padding: 3px 7px; cursor: pointer;
	}
	.wmr-ico { font-size: 12px; }
	.wmr-cnt { font-size: 10px; font-weight: 900; color: #ef4444; }

	.draw-intro-bubble { padding: 6px 12px; }
	.tmsg-draw-card {
		background: #ffffff; border-radius: 16px; padding: 8px;
		border: 1.5px solid #c7d2fe; box-shadow: 0 6px 16px rgba(49, 46, 129, 0.12);
		display: flex; flex-direction: column; align-items: center; gap: 6px;
	}
	.tdc-canvas-wrap { position: relative; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0; background: #fdfbf7; }
	.theater-canvas-el { display: block; }
	.tdc-replay-chip {
		position: absolute; bottom: 6px; right: 6px;
		background: rgba(15, 23, 42, 0.68); color: #ffffff;
		font-size: 10px; font-weight: 900; padding: 3px 8px; border-radius: 999px; cursor: pointer;
	}
	.tdc-react-bar { width: 100%; display: flex; justify-content: space-between; gap: 4px; }
	.tdc-react-item {
		flex: 1; display: flex; flex-direction: column; align-items: center; gap: 1px;
		padding: 4px 2px; border-radius: 10px; background: #f8fafc; cursor: pointer;
	}
	.tdc-react-item.active { background: #fef3c7; }
	.save-item { background: #ecfdf5; color: #047857; cursor: pointer; white-space: nowrap; }
	.save-item.collected { background: #fef3c7; color: #9a500c; }
	.save-item .tdc-r-lbl { color: inherit; }
	.save-item .tdc-r-ico { font-weight: 900; }
	.tdc-r-ico { font-size: 14px; }
	.tdc-r-lbl { font-size: 10px; font-weight: 800; color: #475569; }

	/* 会玩同款首尾对比「满意 / 流泪」投票卡 */
	.vote-summary-card {
		margin: 6px auto; width: 92%; max-width: 360px;
		background: #ffffff; border-radius: 18px; padding: 14px 16px;
		border: 2px solid #c7d2fe; box-shadow: 0 8px 22px rgba(79, 70, 229, 0.14);
		display: flex; flex-direction: column; align-items: center; gap: 8px;
	}
	.vsc-question { font-size: 12px; font-weight: 800; color: #64748b; }
	.vsc-compare-row { display: flex; align-items: center; gap: 10px; }
	.vsc-word { font-size: 18px; font-weight: 900; color: #4338ca; }
	.vsc-word.final { color: #db2777; }
	.vsc-arrows { font-size: 14px; font-weight: 900; color: #a5b4fc; letter-spacing: 1px; }
	.vsc-mood-emoji { font-size: 12px; font-weight: 900; color: #d97706; background: #fef3c7; padding: 3px 12px; border-radius: 999px; }
	.vsc-btn-row { width: 100%; display: flex; gap: 10px; margin-top: 2px; }
	.vsc-vote-btn {
		flex: 1; text-align: center; padding: 7px 10px; border-radius: 999px;
		background: #f8fafc; border: 1.5px solid #cbd5e1; color: #334155;
		font-size: 13px; font-weight: 900; cursor: pointer;
	}
	.vsc-vote-btn.voted { background: #eef2ff; border-color: #6366f1; color: #4338ca; }
	.vsc-next-row { display: flex; align-items: center; gap: 10px; margin-top: 2px; }
	.vsc-countdown-txt { font-size: 11px; font-weight: 700; color: #94a3b8; }
	.vsc-next-link { font-size: 11px; font-weight: 900; color: #4f46e5; cursor: pointer; }

	.theater-bottom-bar {
		display: flex; justify-content: space-between; align-items: center;
		padding: 7px 12px; background: #ffffff; border-top: 1px solid #e2e8f0; flex-shrink: 0;
	}
	.tbb-progress { font-size: 11px; font-weight: 800; color: #64748b; }
	.tbb-actions { display: flex; gap: 6px; }
	.tbb-btn {
		padding: 5px 11px; border-radius: 999px; background: #f1f5f9; color: #334155;
		font-size: 11px; font-weight: 900; cursor: pointer;
	}
	.tbb-btn.primary { background: linear-gradient(135deg, #6366f1, #4f46e5); color: #ffffff; }

	/* 长图总览模式 */
	.chain-mode { padding: 10px 12px; gap: 8px; }
	.punchline-compare-strip {
		display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 8px;
		padding: 8px 12px; border-radius: 14px; background: #ffffff; border: 1.5px solid #c7d2fe; flex-shrink: 0;
	}
	.pc-word { font-size: 14px; font-weight: 900; color: #1e293b; }
	.pc-word.final { color: #4f46e5; }
	.pc-arrow { font-size: 13px; color: #94a3b8; font-weight: 900; }
	.pc-stamp { font-size: 11px; font-weight: 900; padding: 2px 9px; border-radius: 999px; background: #fef3c7; color: #b45309; }
	.chain-scroll-list { flex: 1; min-height: 0; }
	.chain-row-card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 10px 12px; margin-bottom: 8px; cursor: pointer; }
	.chain-row-head { display: flex; justify-content: space-between; margin-bottom: 4px; }
	.chain-badge { font-size: 11px; font-weight: 900; color: #4f46e5; }
	.chain-author { font-size: 11px; font-weight: 800; color: #64748b; }
	.chain-big-word { font-size: 17px; font-weight: 900; color: #0f172a; }
	.chain-draw-preview { display: flex; align-items: center; gap: 12px; }
	.chain-mini-canvas { border-radius: 10px; border: 1px solid #cbd5e1; background: #fdfbf7; flex-shrink: 0; }
	.chain-draw-meta { display: flex; flex-direction: column; gap: 6px; align-items: flex-start; }
	.chain-draw-tip { font-size: 11px; color: #64748b; }
	.chain-like-chip { font-size: 11px; font-weight: 900; color: #d97706; background: #fef3c7; padding: 4px 10px; border-radius: 999px; }
	.chain-like-chip.save-item:not(.collected) { color: #047857; background: #ecfdf5; }

	.loading-stage { align-items: center; justify-content: center; gap: 10px; color: #334155; }
	.loading-emoji { font-size: 36px; }
	.loading-title { font-size: 15px; font-weight: 900; color: #312e81; }

	/* 右侧常驻侧栏（PC）/ 底部互动区（移动端） */
	.relay-right-sidebar {
		display: flex; flex-direction: column; gap: 8px;
		background: rgba(30, 27, 75, 0.26); backdrop-filter: blur(12px);
		border: 1.5px solid rgba(255, 255, 255, 0.34);
		border-radius: 18px; padding: 10px 12px;
		flex-shrink: 0; max-height: 36vh;
	}
	.sidebar-players-dock { border-bottom: 1px solid rgba(255, 255, 255, 0.2); padding-bottom: 8px; flex-shrink: 0; }
	.player-avatar-grid { display: flex; justify-content: space-around; gap: 6px; overflow-x: auto; padding-top: 14px; }
	.seat-cell { display: flex; flex-direction: column; align-items: center; gap: 3px; min-width: 48px; }
	.seat-av-box { position: relative; width: 42px; height: 42px; }
	.seat-av-img { width: 42px; height: 42px; border-radius: 50%; border: 2px solid #ffffff; }
	.seat-state-tag {
		position: absolute; top: -13px; left: 50%; transform: translateX(-50%);
		font-size: 9px; font-weight: 900; padding: 1px 6px; border-radius: 8px;
		white-space: nowrap; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.18); z-index: 4;
	}
	.seat-state-tag.tag-working { background: #fef08a; color: #854d0e; }
	.seat-state-tag.tag-done { background: #bbf7d0; color: #166534; }
	.seat-state-tag.tag-watch { background: #e0e7ff; color: #3730a3; }
	.seat-nick { font-size: 11px; font-weight: 700; color: #ffffff; max-width: 56px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

	.sidebar-chat-section { flex: 1; min-height: 60px; display: flex; flex-direction: column; gap: 4px; overflow: hidden; }
	.chat-sec-head { display: flex; justify-content: space-between; align-items: center; }
	.chat-sec-title { font-size: 12px; font-weight: 900; color: #ffffff; }
	.chat-sec-sub { font-size: 11px; color: rgba(255, 255, 255, 0.85); }
	.sidebar-chat-scroll { flex: 1; min-height: 0; background: rgba(15, 23, 42, 0.22); border-radius: 12px; padding: 8px 10px; box-sizing: border-box; }
	.chat-empty-hint { padding: 12px 4px; text-align: center; }
	.chat-empty-txt { font-size: 12px; color: rgba(255, 255, 255, 0.8); }
	.rchat-row { margin-bottom: 6px; font-size: 12px; line-height: 1.45; }
	.rchat-sys-tag { background: #f59e0b; color: #ffffff; font-size: 10px; font-weight: 900; padding: 1px 5px; border-radius: 5px; margin-right: 4px; }
	.rchat-sender { color: #fde047; font-weight: 900; margin-right: 5px; }
	.rchat-sender.is-sys { color: #fef08a; }
	.rchat-msg { color: #ffffff; }

	.rchat-input-wrap { position: relative; flex-shrink: 0; }
	.quick-emoji-popover {
		position: absolute; bottom: 44px; left: 0; right: 0;
		background: rgba(255, 255, 255, 0.98); border-radius: 14px; padding: 8px;
		display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px;
		box-shadow: 0 12px 28px rgba(15, 23, 42, 0.26); border: 1.5px solid #c7d2fe; z-index: 90;
	}
	.quick-emoji-chip { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 6px 4px; border-radius: 10px; background: #f8fafc; cursor: pointer; }
	.qe-icon { font-size: 18px; }
	.qe-label { font-size: 10px; font-weight: 800; color: #475569; }

	.rchat-input-row { display: flex; gap: 6px; align-items: center; }
	.rchat-input {
		flex: 1; height: 36px; background: rgba(255, 255, 255, 0.94); border-radius: 999px;
		padding: 0 12px; font-size: 12px; color: #0f172a; box-sizing: border-box;
	}
	.rchat-send-btn {
		height: 36px; line-height: 36px; padding: 0 12px; border-radius: 999px;
		background: linear-gradient(135deg, #22c55e, #16a34a); color: #ffffff;
		font-size: 12px; font-weight: 900; cursor: pointer; flex-shrink: 0;
	}
	.rchat-emoji-btn {
		width: 36px; height: 36px; border-radius: 50%; background: rgba(255, 255, 255, 0.94);
		display: flex; align-items: center; justify-content: center; font-size: 18px; cursor: pointer; flex-shrink: 0;
	}
	.rchat-emoji-btn.active { background: #fef08a; }

	.reveal-sidebar-actions { display: flex; gap: 8px; flex-shrink: 0; }
	.btn-rematch, .btn-back-lobby { flex: 1; height: 36px; line-height: 36px; border-radius: 999px; font-size: 13px; font-weight: 900; border: none; margin: 0; padding: 0 8px; }
	.btn-rematch { background: linear-gradient(135deg, #22c55e, #16a34a); color: #ffffff; }
	.btn-back-lobby { background: rgba(255, 255, 255, 0.94); color: #312e81; }

	.custom-toast-container {
		pointer-events: none;
		position: fixed; top: 44%; left: 50%; transform: translate(-50%, -50%);
		width: max-content; max-width: 88vw; box-sizing: border-box;
		display: flex; align-items: center; gap: 8px; padding: 10px 20px; border-radius: 999px;
		background: rgba(255, 255, 255, 0.97); color: #4338ca; border: 2px solid #a5b4fc;
		box-shadow: 0 12px 30px rgba(30, 27, 75, 0.25); z-index: 999;
	}
	.custom-toast-icon { font-size: 16px; }
	.custom-toast-text { font-size: 13px; font-weight: 900; white-space: normal; overflow-wrap: anywhere; }

	/* 手机为主操作单独留一行，横向滚动只用于切换题目。 */
	@media screen and (max-width: 767px) {
		.relay-container { height: 100dvh; }
		.relay-right-sidebar { max-height: 31vh; box-sizing: border-box; gap: 5px; padding: 7px 10px; }
		.relay-left-stage, .relay-workspace { gap: 6px; }
		.canvas-viewport-card { min-height: 0; }
		.sidebar-chat-section { min-height: 0; }
		.reveal-top-strip { min-width: 0; gap: 4px; }
		.books-tabs-scroll { width: 0; }
		.theater-bottom-bar { padding: 6px; gap: 4px; }
		.tbb-progress, .tbb-btn { white-space: nowrap; }
		.tbb-actions { gap: 4px; }
		.tbb-btn { padding: 7px 6px; }
		.btn-rematch { font-size: 12px; }
		.game-top-nav { padding-left: 0; padding-right: 0; gap: 5px; }
		.nav-left-icons, .nav-right-icons { gap: 4px; flex: none; }
		.nav-center-info { position: static; transform: none; min-width: 0; flex: 1; }
		.top-word-hint { text-align: center; font-size: 15px; letter-spacing: 0; line-height: 1.2; white-space: normal; overflow-wrap: anywhere; }
		.room-code-text { font-size: 10px; }
		.nav-mode-pill, .timer-clock-badge { padding: 5px 8px; white-space: nowrap; }
		.hgc-header, .hgc-input-row { flex-shrink: 0; }
		.hgc-canvas-box { flex: 1; min-height: 0; width: 100%; box-sizing: border-box; }
		.hgc-author-wrap, .hgc-answer-input { min-width: 0; }
		.hgc-author-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
		.hgc-header-right { flex: none; }
		.huiwan-guess-card { height: 100%; padding: 6px 8px; gap: 4px; }
		.hgc-question-tip { display: none; }
	}
	@media screen and (max-width: 470px), (min-width: 768px) and (max-width: 860px) {
		.drawer-toolbar-container { padding: 6px 8px; }
		.toolbar-main-bar { flex-direction: column; align-items: stretch; gap: 5px; }
		.toolbar-left-group { justify-content: space-between; gap: 4px; }
		.tool-btn-icon-wrap { height: 36px; width: auto; flex: 1; box-sizing: border-box; }
		.undo-redo-btn { padding: 5px 10px; }
		.finish-draw-pill { flex: 1; padding: 0 8px; line-height: 38px; text-align: center; }
		.palette-popup-card { gap: 5px; }
	}
	@media screen and (max-width: 767px) and (max-height: 700px) {
		.relay-container { padding-left: 9px; padding-right: 9px; padding-bottom: 6px; gap: 5px; }
		.relay-right-sidebar { max-height: 32vh; }
		.sidebar-players-dock { padding-bottom: 4px; }
		.chat-sec-head { display: none; }
		.ctrl-mini-pill { padding: 5px 7px; }
	}

	/* #ifdef H5 */
	@media screen and (min-width: 768px) {
		.bg-mobile-only { display: none !important; }
		.bg-pc-only { display: block !important; }
		.bg-pc-only > div, .bg-pc-only img { background-size: cover !important; background-position: center center !important; object-fit: cover !important; }
		.relay-container { max-width: 1320px; width: 100%; margin: 0 auto; padding: 12px 24px 14px 24px !important; }
		.relay-workspace {
			display: grid;
			grid-template-columns: minmax(0, 1fr) minmax(290px, 350px);
			gap: 18px; align-items: stretch;
		}
		.relay-right-sidebar { max-height: none; height: 100%; padding: 14px; border-radius: 22px; box-sizing: border-box; }
		.player-avatar-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px 6px; overflow: visible; }
	}
	/* #endif */
</style>
