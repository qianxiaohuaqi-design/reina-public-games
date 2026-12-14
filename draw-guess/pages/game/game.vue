<template>
	<view class="page-bg-shell">
		<!-- 手机竖屏与电脑 16:9 横屏双背景图自适应 -->
		<image class="page-fixed-bg-img bg-mobile-only" src="/static/bg_room.jpg" mode="aspectFill" />
		<image class="page-fixed-bg-img bg-pc-only" src="/static/bg_room_pc.jpg" mode="aspectFill" />
		<view class="game-container" :style="{ paddingTop: navTopPx + 'px' }">

		<!-- 1. 顶栏 (≡ ⏰ 倒计时 | 题目/字数提示 房号 | ⚙️) -->
		<view class="game-top-nav">
			<view class="nav-left-icons">
				<text class="nav-btn-icon" @click="showQuitModal = true">≡</text>
				<view class="timer-clock-badge">
					<text class="clock-icon">⏰</text>
					<text class="clock-num">{{ timeLeft }}</text>
				</view>
			</view>

			<view class="nav-center-info">
				<text class="top-word-hint">{{ currentTopTitle }}</text>
				<view class="room-code-row">
					<view class="top-dash-bar"></view>
					<text class="room-code-text">第{{ currentRound }}/{{ totalRounds }}轮 · 房号{{ roomInfo.roomCode || '888666' }}</text>
				</view>
			</view>

			<view class="nav-right-icons" :style="capsuleRightStyle">
				<text class="nav-btn-icon" aria-label="游戏设置" @click="showSettingsModal = true">⚙️</text>
			</view>
		</view>

		<!-- 核心双端工作区：移动端竖排（画板→工具栏→公屏→麦位→输入） / PC桌面>=960px 左右双栏画室（左大画板+工具栏 / 右360px玩家席+公屏+输入） -->
		<view class="game-main-workspace">
			<view class="game-left-stage">
				<!-- 2. 中央 Canvas 核心画板（小程序弹窗开启期间隐藏原生 canvas 防止真机穿层） -->
				<view class="canvas-viewport-card" :style="{ backgroundColor: canvasBgColor }">
			<canvas
				v-if="!hideMainCanvas"
				canvas-id="drawCanvas"
				id="drawCanvas"
				class="draw-canvas"
				disable-scroll
				@touchstart="handleTouchStart"
				@touchmove.stop.prevent="handleTouchMove"
				@touchend="handleTouchEnd"
				@mousedown="handleMouseDown"
				@mousemove="handleMouseMove"
				@mouseup="handleMouseEnd"
				@mouseleave="handleMouseEnd"
			></canvas>
			<view v-if="paperMargins" :style="paperMargins"></view>

			<!-- 中央引导提示 "👆 滑动手指进行绘画"（落首笔后永久消隐防重影） -->
			<view v-if="isDrawer && gameStage === 'DRAW' && !hasDrawnAnyLine" class="center-draw-guide">
				<text class="guide-hand-icon">👆</text>
				<text class="guide-text">滑动手指进行绘画</text>
			</view>

			<!-- 选词阶段浮窗 -->
			<view v-if="gameStage === 'SELECT' && !showWordSelectModal" class="center-selecting-badge">
				<image class="selecting-avatar" :src="currentDrawerAvatar" />
				<text class="selecting-text">{{ currentDrawerName }}正在选词...</text>
			</view>

			<!-- 点赞浮动提示 -->
			<view v-if="likeNotice" class="like-float-toast">
				❤️ {{ likeNotice }} 给画手点赞了！
			</view>

			<!-- 猜手视角的互动气泡（对标会玩右下角轻量互动条） -->
			<view v-if="!isDrawer && gameStage === 'DRAW'" class="canvas-bottom-gifts">
				<view class="gift-bubble-item" @click="handleLikeDrawer">
					<text class="gift-emoji">👍</text>
					<text class="gift-cost">点赞</text>
				</view>
				<view class="gift-bubble-item" @click="sendGift('egg')">
					<text class="gift-emoji">🥚</text>
					<text class="gift-cost">砸蛋</text>
				</view>
				<view class="gift-bubble-item" @click="sendGift('flower')">
					<text class="gift-emoji">🌸</text>
					<text class="gift-cost">送花</text>
				</view>
				<view class="gift-bubble-item" @click="sendGift('666')">
					<text class="gift-emoji">🤙</text>
					<text class="gift-cost">666</text>
				</view>
			</view>
		</view>

		<!-- 3. 画手工具栏与可逆清空命令历史栈 -->
		<view v-if="isDrawer && gameStage === 'DRAW'" class="drawer-toolbar-container">
			<!-- A. 6 档画笔粗细 Popup -->
			<view v-if="activePopup === 'pen'" class="toolbar-popup-card size-popup-card">
				<view
					v-for="(size, sIdx) in strokeSizes"
					:key="sIdx"
					class="size-dot-wrapper"
					:class="{ selected: currentSizeIndex === sIdx }"
					@click="selectStrokeSize(sIdx)"
				>
					<view class="size-dot-inner" :style="{ width: (8 + sIdx * 5) + 'rpx', height: (8 + sIdx * 5) + 'rpx' }"></view>
				</view>
			</view>

			<!-- B. 14 色调色盘 Popup -->
			<view v-if="activePopup === 'palette'" class="toolbar-popup-card palette-popup-card">
				<view
					v-for="(c, cIdx) in paletteColors"
					:key="cIdx"
					class="color-grid-dot"
					:style="{ backgroundColor: c }"
					:class="{ selected: currentColor === c && currentTool !== 'eraser' }"
					@click="selectPaletteColor(c)"
				></view>
			</view>

			<!-- C. 6 档橡皮擦粗细 Popup -->
			<view v-if="activePopup === 'eraser'" class="toolbar-popup-card size-popup-card">
				<view
					v-for="(eSize, eIdx) in eraserSizes"
					:key="eIdx"
					class="size-dot-wrapper"
					:class="{ selected: currentEraserSizeIndex === eIdx }"
					@click="selectEraserSize(eIdx)"
				>
					<view class="size-dot-inner eraser-dot" :style="{ width: (14 + eIdx * 6) + 'rpx', height: (14 + eIdx * 6) + 'rpx' }"></view>
				</view>
			</view>

			<!-- C2. 画布底色 Popup（对标会玩米纸/浅蓝/纯白底色） -->
			<view v-if="activePopup === 'bg'" class="toolbar-popup-card bg-popup-card">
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

			<!-- D. 主工具栏 -->
			<view class="toolbar-main-bar">
				<view class="toolbar-left-group">
					<view
						class="tool-btn-icon-wrap"
						:class="{ active: currentTool === 'pen' }"
						@click="toggleToolbarPopup('pen')"
					>
						<text class="t-icon">✏️</text>
					</view>

					<view
						class="tool-btn-icon-wrap"
						:class="{ active: activePopup === 'palette' }"
						@click="toggleToolbarPopup('palette')"
					>
						<text class="t-icon">🎨</text>
						<view class="current-color-dot-indicator" :style="{ backgroundColor: currentColor }"></view>
					</view>

					<view
						class="tool-btn-icon-wrap"
						:class="{ active: currentTool === 'eraser' }"
						@click="toggleToolbarPopup('eraser')"
					>
						<view class="aesthetic-jelly-eraser">
							<view class="eraser-pink-cap"></view>
							<view class="eraser-white-base"></view>
						</view>
					</view>

					<view
						class="tool-btn-icon-wrap"
						:class="{ active: activePopup === 'bg' }"
						@click="toggleToolbarPopup('bg')"
					>
						<text class="t-icon">🖼️</text>
					</view>

					<view class="tool-btn-icon-wrap clear-btn-wrap" @click="handleClearCanvasAll">
						<text class="fancy-broom-icon">🧹</text>
					</view>
				</view>

				<view class="toolbar-right-actions">
					<text
						class="undo-redo-btn"
						:class="{ disabled: !canUndo }"
						@click="handleUndo"
					>↩️</text>
					<text
						class="undo-redo-btn"
						:class="{ disabled: !canRedo }"
						@click="handleRedo"
					>↪️</text>
					<view
						class="finish-draw-pill"
						:class="{ ready: hasDrawnAnyLine }"
						@click="handleFinishDrawEarly"
					>
						<text class="finish-draw-txt">完成</text>
					</view>
				</view>
			</view>
		</view>

				<!-- PC 桌面端快捷键提示条（移动端隐藏） -->
				<view class="pc-shortcut-bar">
					<text class="pc-shortcut-item">⌨️ Ctrl+Z 撤销</text>
					<text class="pc-shortcut-dot">·</text>
					<text class="pc-shortcut-item">Ctrl+Y 重做</text>
					<text class="pc-shortcut-dot">·</text>
					<text class="pc-shortcut-item">Enter 发送答案</text>
				</view>
			</view>

			<view class="game-right-sidebar">
				<!-- 4. 公屏系统播报与玩家聊天动态区（真正响应 settingHideChat 屏蔽开关） -->
				<view class="game-chat-feed-section">
					<scroll-view v-if="!settingHideChat" class="chat-feed-scroll" scroll-y :scroll-into-view="lastMsgId">
						<view v-for="(m, i) in gameMessages" :key="i" :id="'gmsg-' + i" class="chat-msg-row">
							<template v-if="m.isSystem">
								<view class="system-announce-row">
									<text class="sys-tag">官方</text>
									<text class="sys-teacher">👧 小壮老师: </text>
									<text class="sys-msg-text">{{ m.message }}</text>
								</view>
							</template>
							<template v-else>
								<text class="user-seq-tag">{{ m.seq }}号</text>
								<text class="msg-sender">{{ m.fromName }}:</text>
								<text class="msg-content" :class="{ 'guess-wrong': m.isGuessWrong, 'guess-correct-star': m.isCorrectStar }">
									{{ m.message }}
								</text>
							</template>
						</view>
					</scroll-view>
					<view v-else class="chat-muted-notice">
						<text class="chat-muted-txt">🚫 已开启专注模式（已屏蔽公屏猜词弹幕）</text>
					</view>
				</view>

				<!-- 5. 2~8 动态麦位区（移动端位于底部横排 / PC桌面自动提升至右侧栏顶部网格） -->
				<view class="players-dock-section">
					<view class="player-avatar-row" :class="{ 'is-compact-seats': playerList.length > 6 }">
						<view v-for="(p, idx) in playerList" :key="p.uid || idx" class="player-seat-cell">
							<view class="seat-avatar-wrap">
								<view v-if="p.uid === currentDrawerUid" class="seat-tag-badge drawer-tag">
									绘画中
									<text class="arrow-down-triangle">▼</text>
								</view>
								<view v-else-if="p.guessStatus === 'CORRECT'" class="seat-tag-badge score-add-tag">+{{ p.addScore || 10 }}</view>
								<view v-else-if="p.lastBubble" class="seat-tag-badge guess-bubble-tag">{{ p.lastBubble }}</view>

								<image class="seat-avatar-img" :src="p.avatarUrl || defaultAvatar" mode="aspectFill" />

								<view v-if="p.status === 'OFFLINE'" class="avatar-center-icon left-icon-badge">离线</view>
								<view v-else-if="p.guessStatus === 'WRONG'" class="avatar-center-icon wrong-icon-badge">❌</view>

								<view class="seat-score-badge">{{ p.score || 0 }}</view>
							</view>
							<text class="seat-player-nick">{{ p.userName }}</text>
						</view>
					</view>
				</view>

				<!-- 6. 最底部猜词/聊天输入 Bar（含会玩同款快捷表情浮板） -->
				<view class="chat-input-bar-wrap">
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
					<view class="chat-input-pill">
						<input
							class="bottom-chat-field"
							v-model="guessInput"
							:placeholder="chatInputPlaceholder"
							placeholder-style="color: #94a3b8;"
							@confirm="submitGuess"
						/>
						<text class="inline-send-chip" @click="submitGuess">发送</text>
					</view>
					<view class="emoji-btn-circle" :class="{ active: showEmojiPicker }" @click="showEmojiPicker = !showEmojiPicker">
						<text class="emoji-icon">🥳</text>
					</view>
				</view>
			</view>
		</view>

		<!-- 7. 2x2 矩阵选词 Modal -->
		<view v-if="showWordSelectModal" class="modal-mask word-modal-mask">
			<view class="modal-card official-word-select-card">
				<text class="official-word-modal-title">请选择要画的词语</text>

				<view class="word-grid-2x2">
					<button
						v-for="(w, idx) in candidateWords"
						:key="idx"
						class="btn-official-word-card"
						@click="handleChooseWord(idx, w)"
					>
						{{ w }}
					</button>
				</view>

				<view class="refresh-words-btn-row" @click="handleRefreshWords">
					<text class="refresh-icon">↻</text>
					<text class="refresh-text">换一批(免费)</text>
				</view>
			</view>
		</view>

		<!-- 8. 作品展示与轮次结算 Modal -->
		<view v-if="showRoundEndModal" class="modal-mask">
			<view class="modal-card round-summary-card">
				<view class="summary-header">
					<image class="summary-drawer-avatar" :src="currentDrawerAvatar" />
					<view class="summary-header-meta">
						<text class="summary-word-title">词语：{{ revealedWord }}</text>
						<text class="summary-guess-count">{{ roundCorrectCount }} 个人猜对了</text>
					</view>
					<view class="tag-review">{{ currentPaintId ? '已存画廊' : '本轮展示' }}</view>
				</view>

				<view class="artwork-preview-container">
					<canvas canvas-id="previewCanvas" id="previewCanvas" class="preview-artwork-canvas"></canvas>

					<view class="artwork-overlay-bottom">
						<view class="liked-user-pill">
							<image class="mini-avatar" :src="currentDrawerAvatar" />
							<text class="liked-txt">{{ currentDrawerName }}的作品</text>
						</view>
						<view class="download-btn-circle" @click="handleSaveDrawing">
							<text class="dl-icon">⬇️</text>
						</view>
					</view>
				</view>

				<view class="summary-bottom-actions">
					<view class="action-like-pill" @click="sendLikeInModal">
						<text class="thumb-xs">👍</text>
						<text class="like-num">+{{ roundLikesCount }}</text>
					</view>
					<view class="gift-btn-sm" @click="sendGift('egg')">
						<text class="g-emo">🥚</text>
						<text class="g-txt">砸蛋</text>
					</view>
					<view class="gift-btn-sm" @click="sendGift('flower')">
						<text class="g-emo">🌸</text>
						<text class="g-txt">送花</text>
					</view>
					<view class="gift-btn-sm" @click="sendGift('666')">
						<text class="g-emo">🤙</text>
						<text class="g-txt">666</text>
					</view>
				</view>

				<button class="btn-next-round" @click="handleRoundEndConfirm">
					{{ isGameFinished ? '查看终局战绩' : `下一轮准备中 (${roundCountdown}s)` }}
				</button>
			</view>
		</view>

		<!-- 8.5 终局结算 Modal（对标会玩红金礼带「游戏结束」总榜） -->
		<view v-if="showGameEndModal" class="modal-mask">
			<view class="modal-card round-summary-card game-end-ribbon-card">
				<view class="game-end-ribbon">
					<text class="game-end-ribbon-txt">🏆 游戏结束</text>
				</view>
				<view class="final-rank-list">
					<view v-for="(p, idx) in sortedFinalPlayers" :key="p.uid" class="final-rank-row" :class="{ 'is-me-row': p.uid === currentUid }">
						<text class="final-rank-no">{{ idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : ('#' + (idx + 1)) }}</text>
						<image class="final-rank-avatar" :src="p.avatarUrl || defaultAvatar" />
						<text class="final-rank-name">{{ p.userName }}</text>
						<text
							class="final-ready-tag"
							:class="p.ready ? 'is-ready' : 'is-wait'"
						>{{ p.ready ? '已就绪' : '等待中' }}</text>
						<text class="final-rank-score">{{ p.score }} 分</text>
					</view>
				</view>

				<button
					class="btn-rematch-primary"
					:class="{ 'is-waiting': isRematchReady }"
					@click="handleRematchReady"
				>
					{{ isRematchReady ? `⏳ 已就绪，等待其他玩家 (${rematchReadyHumanCount}/${onlineHumanCount})...` : '🔄 准备继续下一局（全员就绪即开局）' }}
				</button>

				<view class="end-secondary-actions">
					<button class="btn-end-sub" @click="returnToWaitingRoom">🏠 返回房间</button>
					<button class="btn-end-sub" @click="goGalleryAfterGame">🖼️ 去画廊</button>
					<button class="btn-end-sub btn-end-quit" @click="confirmQuitGame">🚪 退回大厅</button>
				</view>
			</view>
		</view>

		<!-- 9. 强退确认 Modal -->
		<view v-if="showQuitModal" class="modal-mask">
			<view class="modal-card quit-confirm-modal-card">
				<text class="quit-modal-content-text">
					正在对局中，确定要提前离开房间吗？
				</text>

				<view class="quit-modal-btn-row">
					<button class="btn-quit-confirm btn-leave-firm" @click="confirmQuitGame">
						去意已决
					</button>
					<button class="btn-quit-confirm btn-stay-think" @click="showQuitModal = false">
						我再想想
					</button>
				</view>
			</view>
		</view>

		<!-- 10. 游戏设置 Modal -->
		<view v-if="showSettingsModal" class="modal-mask">
			<view class="modal-card settings-rich-modal-card">
				<text class="modal-title-rich">⚙️ 游戏偏好与音效设置</text>

				<view class="setting-item-row">
					<view class="setting-label-meta">
						<text class="s-icon">🔊</text>
						<text class="s-title">背景音乐 (BGM)</text>
					</view>
					<switch aria-label="背景音乐" :checked="sound.music" color="#10b981" @change="changeSound('music', $event)" />
				</view>

				<view class="setting-item-row">
					<view class="setting-label-meta">
						<text class="s-icon">🔔</text>
						<text class="s-title">游戏音效 (SFX)</text>
					</view>
					<switch aria-label="游戏音效" :checked="sound.effects" color="#10b981" @change="changeSound('effects', $event)" />
				</view>

				<view class="setting-item-row">
					<view class="setting-label-meta">
						<text class="s-icon">🚫</text>
						<text class="s-title">屏蔽猜词公屏弹幕</text>
					</view>
					<switch :checked="settingHideChat" color="#10b981" @change="settingHideChat = $event.detail.value" />
				</view>

				<view class="setting-report-btn-card" @click="openReportModalFromSettings">
					<view class="report-btn-left">
						<text class="report-btn-icon">🚨</text>
						<view class="report-btn-titles">
							<text class="r-main-title">举报房间违规玩家 / 画作</text>
							<text class="r-sub-title">查处色情、辱骂、挂机与作弊行为</text>
						</view>
					</view>
					<text class="report-arrow">❯</text>
				</view>

				<button class="btn-save-settings" @click="showSettingsModal = false">
					完成并保存
				</button>
			</view>
		</view>

		<!-- 11. 违规举报 Modal -->
		<view v-if="showReportModal" class="modal-mask">
			<view class="modal-card report-full-modal-card">
				<text class="modal-title-rich">🚨 违规行为举报</text>

				<text class="report-section-label">1. 选择被举报的玩家：</text>
				<view class="report-player-select-grid">
					<view
						v-for="p in reportTargets"
						:key="p.uid"
						class="report-player-chip"
						:class="{ selected: selectedReportUid === p.uid }"
						@click="!reportPending && (selectedReportUid = p.uid)"
					>
						<image class="report-p-avatar" :src="p.avatarUrl || defaultAvatar" />
						<text class="report-p-name">{{ p.userName }}</text>
					</view>
				</view>

				<text class="report-section-label">2. 选择违规原因：</text>
				<view class="report-reason-list">
					<view
						v-for="(r, rIdx) in reportReasons"
						:key="rIdx"
						class="report-reason-radio-item"
						:class="{ selected: selectedReportReasonIdx === rIdx }"
						@click="selectedReportReasonIdx = rIdx"
					>
						<text class="radio-circle">{{ selectedReportReasonIdx === rIdx ? '🔘' : '⚪' }}</text>
						<text class="reason-txt">{{ r }}</text>
					</view>
				</view>

				<text class="report-section-label">3. 详细补充说明 (选填)：</text>
				<input
					class="report-detail-input"
					v-model="reportDetailText"
					placeholder="例如：画板上故意书写文字答案/辱骂他人"
					placeholder-style="color: #94a3b8;"
				/>

				<text v-if="reportError" class="report-error" role="alert">{{ reportError }}</text>
				<view class="report-modal-actions-row">
					<button class="btn-report-cancel" :disabled="reportPending" @click="showReportModal = false">取消</button>
					<button class="btn-report-submit" :disabled="!selectedReportUid || reportPending" @click="submitFullReport">{{ reportPending ? '提交中…' : '提交举报' }}</button>
				</view>
			</view>
		</view>

		<!-- 12. 果冻 Custom Toast -->
		<view v-if="toastInfo.show && !showSettingsModal" class="custom-toast-container" :class="'toast-' + toastInfo.type">
			<text class="custom-toast-icon">{{ toastInfo.icon }}</text>
			<text class="custom-toast-text">{{ toastInfo.text }}</text>
		</view>
		</view>
		<RoomConnection :room-id="roomId" @availability="roomConnected = $event" />
	</view>
</template>

<script>
	import { soundMixin } from '../../utils/gameAudio.js';
	import RoomConnection from '../../components/RoomConnection.vue';
	import { leaveRoom } from '../../api/room.js';
	import { savePainting } from '../../api/draw.js';
	import { reportPaint } from '../../api/report.js';
	import { getCachedUser } from '../../utils/request.js';
	import { getSafeNavMetrics } from '../../utils/safeArea.js';
	import gameSocket from '../../utils/websocket.js';
	import { createStrokeStack, fitPaper, paperPoint, paperMarginStyle, toNormalizedPayload, fromNormalizedPayload } from '../../utils/strokeStack.js';
	import { artworkBackground, renderStaticArtwork } from '../../utils/replay.js';

	export default {
		components: { RoomConnection },
		mixins: [soundMixin],
		data() {
			const safe = getSafeNavMetrics();
			return {
				navTopPx: safe.navTopPx,
				capsulePaddingRightPx: safe.capsuleRightPx,
				roomId: '',
				roomConnected: false,
				roomInfo: { roomName: '你画我猜画室', roomCode: '888666', roundTime: 60 },
				currentUid: '',
				defaultAvatar: '/static/avatars/av_1.png',
				currentDrawerUid: '',
				gameStage: 'SELECT',
				currentRound: 1,
				totalRounds: 3,
				timeLeft: 60,
				characterNum: 0,
				currentCategory: '',
				hint2Announced: false,
				showEmojiPicker: false,
				quickEmojis: [
					{ icon: '👍', label: '赞', text: '👍 画得太棒了！' },
					{ icon: '😂', label: '笑死', text: '😂 哈哈哈笑死我了' },
					{ icon: '🤔', label: '啥呀', text: '🤔 这画的是啥呀？' },
					{ icon: '🔥', label: '666', text: '🔥 灵魂画手 666！' },
					{ icon: '💡', label: '懂了', text: '💡 哦哦我好像懂了！' },
					{ icon: '😱', label: '抽象', text: '😱 太抽象了救命！' },
					{ icon: '👏', label: '大神', text: '👏 大神受我一拜！' },
					{ icon: '🌸', label: '送花', gift: 'flower' },
					{ icon: '🥚', label: '砸蛋', gift: 'egg' },
					{ icon: '🤙', label: '双击666', gift: '666' }
				],
				canvasBgColor: '#ffffff',
				paperAspect: 0,
				canvasBgChoices: [
					{ color: '#ffffff', label: '纯白' },
					{ color: '#f5efe6', label: '米纸' },
					{ color: '#e0f2fe', label: '浅蓝' },
					{ color: '#fef9c3', label: '暖黄' }
				],
				bubbleTimers: {},
				timerInterval: null,
				showQuitModal: false,

				showSettingsModal: false,
				settingHideChat: false,

				showReportModal: false,
				selectedReportUid: '',
				reportPending: false,
				reportError: '',
				selectedReportReasonIdx: 0,
				reportReasons: [
					'涉嫌色情/暴力不雅画作',
					'画板上直接书写答案作弊',
					'公屏人身攻击/辱骂他人',
					'恶意挂机/不画画拖延时间'
				],
				reportDetailText: '',

				candidateWords: [],
				currentWord: '',
				revealedWord: '',
				currentPaintId: '',
				showWordSelectModal: false,
				showRoundEndModal: false,
				showGameEndModal: false,
				isGameFinished: false,
				isRematchReady: false,
				roundCountdown: 5,
				roundEndTimer: null,
				roundCorrectCount: 0,
				roundLikesCount: 0,
				roundPreviewStrokes: [],

				playerList: [],
				gameMessages: [],
				lastMsgId: '',
				guessInput: '',
				likeNotice: '',
				likeNoticeTimer: null,
				hasDrawnAnyLine: false,

				// Canvas & StrokeStack 命令式历史栈
				ctx: null,
				canvasWidth: 300,
				canvasHeight: 300,
				canvasMeasured: false,
				canvasLeft: 0,
				canvasTop: 0,
				isMouseDown: false,
				currentTool: 'pen',
				activePopup: '',
				currentSizeIndex: 2,
				strokeSizes: [3, 6, 10, 14, 20, 28],
				currentEraserSizeIndex: 2,
				eraserSizes: [12, 18, 26, 34, 44, 56],
				currentColor: '#ef4444',
				paletteColors: [
					'#252525', '#ffffff', '#ef4444', '#22c55e', '#3b82f6', '#eab308', '#94a3b8',
					'#f97316', '#a855f7', '#cbd5e1', '#f472b6', '#fb7185', '#78350f', '#1e3a8a'
				],
				currentStrokeId: '',
				currentPathPoints: [],
				lastStreamEmitTs: 0,
				strokeStack: null,
				canUndo: false,
				canRedo: false,

				toastInfo: { show: false, type: 'success', icon: '✨', text: '', timer: null }
			};
		},
		computed: {
			reportTargets() {
				return this.playerList.filter(p => p.uid && p.uid !== this.currentUid);
			},
			isDrawer() {
				return this.currentDrawerUid === this.currentUid;
			},
			isMyGuessed() {
				const me = this.playerList.find(p => p.uid === this.currentUid);
				return Boolean((me && me.guessStatus === 'CORRECT') || this.revealedWord);
			},
			chatInputPlaceholder() {
				if (this.gameStage !== 'DRAW') return '在公屏和小伙伴聊聊吧...';
				if (this.isDrawer) return '公屏聊天（答案词会自动打码防剧透）';
				if (this.isMyGuessed) return '已猜对！可在公屏和大家聊聊（答案会自动打码）';
				return '输入猜词答案，或和大家聊天';
			},
			currentDrawerObj() {
				return this.playerList.find(p => p.uid === this.currentDrawerUid) || this.playerList[0] || {
					uid: this.currentUid,
					seq: 1,
					userName: '薄荷画师',
					avatarUrl: this.defaultAvatar
				};
			},
			currentDrawerName() {
				return this.currentDrawerObj.userName;
			},
			currentDrawerAvatar() {
				return this.currentDrawerObj.avatarUrl || this.defaultAvatar;
			},
			currentTopTitle() {
				if (this.gameStage === 'SELECT') return '选词中...';
				if (this.isDrawer && this.currentWord) return this.currentWord;
				if (this.revealedWord && this.gameStage === 'SHOW') return this.revealedWord;
				const len = this.characterNum > 0 ? this.characterNum : (this.currentWord ? this.currentWord.length : 0);
				if (len > 0) {
					const showCat = Boolean(this.currentCategory && (this.hint2Announced || this.timeLeft <= Math.ceil((this.roomInfo.roundTime || 60) * 0.55)));
					return showCat ? `${len}个字 | ${this.currentCategory}` : `${len}个字`;
				}
				return '作画中';
			},
			sortedFinalPlayers() {
				return [...this.playerList].sort((a, b) => (b.score || 0) - (a.score || 0));
			},
			onlineHumanCount() {
				return Math.max(1, this.playerList.filter(p => p.status !== 'OFFLINE').length);
			},
			rematchReadyHumanCount() {
				return this.playerList.filter(p => p.status !== 'OFFLINE' && p.ready).length;
			},
			capsuleRightStyle() {
				if (this.capsulePaddingRightPx > 0) {
					return { marginRight: `${this.capsulePaddingRightPx}px` };
				}
				return {};
			},
			paperMargins() {
				return this.isDrawer && this.paperAspect && this.gameStage === 'DRAW'
					? paperMarginStyle(fitPaper(this.canvasWidth, this.canvasHeight, this.paperAspect)) : null;
			},
			hideMainCanvas() {
				// 任意全屏 Modal 弹出时隐藏主 canvas，彻底杜绝微信小程序旧版原生 canvas 在真机上穿透遮罩层
				return Boolean(
					this.showWordSelectModal ||
					this.showRoundEndModal ||
					this.showGameEndModal ||
					this.showQuitModal ||
					this.showSettingsModal ||
					this.showReportModal
				);
			}
		},
		watch: {
			hideMainCanvas(isHidden) {
				if (!isHidden) {
					this.$nextTick(() => {
						setTimeout(() => {
							this.ctx = uni.createCanvasContext('drawCanvas', this);
							this.measureCanvasSize(() => this.redrawVisibleStrokes());
						}, 60);
					});
				}
			}
		},
		onLoad(options) {
			const me = getCachedUser();
			this.currentUid = me.uid || me.userId || 'u_me';
			this.strokeStack = createStrokeStack();
			this.measureCapsuleSafeGap();

			if (options) {
				if (options.roomId) this.roomId = decodeURIComponent(options.roomId);
				if (options.roomCode) this.roomInfo.roomCode = decodeURIComponent(options.roomCode);
				if (options.roundTime) this.roomInfo.roundTime = Number(options.roundTime) || 60;
			}

			this.currentDrawerUid = this.currentUid;
		},
		onReady() {
			this.ctx = uni.createCanvasContext('drawCanvas', this);
			this.measureCanvasSize(() => this.redrawVisibleStrokes());
			setTimeout(() => this.measureCanvasSize(() => this.redrawVisibleStrokes()), 220);
			this.bindSocketEvents();
			this.bindDesktopEvents();
			this.startLocalCountdownTicker();

			// 消费 room.vue -> game.vue 路由切换期间缓存的首帧快照，杜绝竞态丢帧
			const snap = gameSocket.getSnapshot();
			if (snap.stateSync) {
				this.applyStateSync(snap.stateSync);
			} else if (snap.gameState) {
				this.applyGameState(snap.gameState);
			}
			if (snap.wordList && snap.wordList.words) {
				this.applyWordList(snap.wordList);
			}
			if (this.roomId) {
				gameSocket.connect(this.roomId, 'draw');
			}
		},
		onResize() {
			if (this._resizeTimer) clearTimeout(this._resizeTimer);
			this._resizeTimer = setTimeout(() => {
				if (this.showRoundEndModal) this.renderArtworkPreviewModal();
				else this.measureCanvasSize(() => this.redrawVisibleStrokes());
			}, 120);
		},
		onUnload() {
			if (this.timerInterval) clearInterval(this.timerInterval);
			if (this.roundEndTimer) clearInterval(this.roundEndTimer);
			if (this.likeNoticeTimer) clearTimeout(this.likeNoticeTimer);
			if (this._resizeTimer) clearTimeout(this._resizeTimer);
			Object.values(this.bubbleTimers || {}).forEach(t => clearTimeout(t));
			this.unbindDesktopEvents();
			this.unbindSocketEvents();
		},
		methods: {
			bindDesktopEvents() {
				// #ifdef H5
				if (typeof window === 'undefined') return;
				this._onKeyDown = (e) => {
					if (!this.roomConnected) return;
					const tag = (e.target && e.target.tagName ? e.target.tagName.toUpperCase() : '');
					if (tag === 'INPUT' || tag === 'TEXTAREA') return;
					if (e.key === 'Escape') {
						this.activePopup = '';
						return;
					}
					if (!this.isDrawer || this.gameStage !== 'DRAW') return;
					const mod = e.ctrlKey || e.metaKey;
					if (mod && e.key.toLowerCase() === 'z') {
						e.preventDefault();
						if (e.shiftKey) this.handleRedo();
						else this.handleUndo();
					} else if (mod && e.key.toLowerCase() === 'y') {
						e.preventDefault();
						this.handleRedo();
					}
				};
				window.addEventListener('keydown', this._onKeyDown);
				// #endif
			},
			unbindDesktopEvents() {
				// #ifdef H5
				if (typeof window === 'undefined') return;
				if (this._onKeyDown) window.removeEventListener('keydown', this._onKeyDown);
				// #endif
			},
			measureCapsuleSafeGap() {
				const safe = getSafeNavMetrics();
				this.navTopPx = safe.navTopPx;
				this.capsulePaddingRightPx = safe.capsuleRightPx;
			},
			syncStackFlags() {
				if (!this.strokeStack) return;
				this.canUndo = this.strokeStack.canUndo();
				this.canRedo = this.strokeStack.canRedo();
				const visible = this.strokeStack.getVisibleStrokes();
				this.hasDrawnAnyLine = visible.length > 0;
				this.paperAspect = visible.length ? visible[0].aspect || 1 : 0;
			},
			artworkStrokes() {
				return this.strokeStack.getVisibleStrokes().map(s => ({ ...s, bgColor: this.canvasBgColor }));
			},
			pushSystemMessage(text) {
				const clean = String(text || '').trim();
				if (!clean) return;
				this.gameMessages.push({ isSystem: true, message: clean });
				this.lastMsgId = 'gmsg-' + (this.gameMessages.length - 1);
			},
			pushChatMessage({ seq, fromName, message, isGuessWrong = false, isCorrectStar = false }) {
				this.gameMessages.push({ isSystem: false, seq: seq || 1, fromName, message, isGuessWrong, isCorrectStar });
				this.lastMsgId = 'gmsg-' + (this.gameMessages.length - 1);
			},
			findSeqByUid(uid) {
				const idx = this.playerList.findIndex(p => p.uid === uid);
				return idx >= 0 ? (this.playerList[idx].seq || idx + 1) : 1;
			},
			bindSocketEvents() {
				this._onGameState = (data) => {
					const selected = this.gameStage === 'SELECT' && data?.stage === 'DRAW' && this.isDrawer && this.currentWord;
					if (this.gameStage === 'SELECT' && data?.stage === 'DRAW') this.audio.effect('turn');
					this.applyGameState(data);
					if (selected) this.showCustomToast('选题成功，开始作画！', '🎨', 'success');
				};
				this._onStateSync = (data) => this.applyStateSync(data);
				this._onWordList = (data) => this.applyWordList(data);
				this._onAutoSelect = (data) => {
					if (data && data.word) {
						this.currentWord = data.word;
						this.showWordSelectModal = false;
						this.showCustomToast(`选词超时，系统已自动为你选中《${data.word}》`, '⏰', 'success');
					}
				};
				this._onDrawBroadcast = (data) => this.handleRemoteDraw(data);
				this._onChat = (msg) => {
					if (!msg || !msg.message) return;
					this.pushChatMessage({
						seq: this.findSeqByUid(msg.fromUid),
						fromName: msg.fromName || '玩家',
						message: msg.message,
						isGuessWrong: Boolean(msg.isGuess)
					});
					if (msg.isGuess && msg.fromUid) {
						const p = this.playerList.find(x => x.uid === msg.fromUid);
						if (p && p.guessStatus !== 'CORRECT') {
							p.guessStatus = 'WRONG';
							this.showPlayerGuessBubble(p.uid, msg.message);
						}
					}
				};
				this._onGuessResult = (res) => {
					if (!res) return;
					this.revealedWord = res.word;
					this.showCustomToast(`🎉 恭喜猜对《${res.word}》！积分 +${res.score}`, '🏆', 'success');
				};
				this._onDrawCorrect = (info) => {
					if (!info) return;
					this.audio.effect('correct');
					const p = this.playerList.find(x => x.uid === info.uid);
					if (p) {
						p.guessStatus = 'CORRECT';
						p.addScore = info.addScore || 10;
						p.score = info.totalScore !== undefined ? info.totalScore : ((p.score || 0) + (info.addScore || 10));
					}
					if (info.drawerId && info.drawerScore !== undefined) {
						const d = this.playerList.find(x => x.uid === info.drawerId);
						if (d) d.score = info.drawerScore;
					}
					this.pushSystemMessage(`${info.userName} 猜对啦！积分 +${info.addScore || 10}`);
					this.pushChatMessage({
						seq: this.findSeqByUid(info.uid),
						fromName: info.userName,
						message: '***',
						isCorrectStar: true
					});
				};
				this._onLikeBroadcast = (info) => {
					if (!info) return;
					this.roundLikesCount = info.likeCount || (this.roundLikesCount + 1);
					this.likeNotice = info.userName || '热心观众';
					if (this.likeNoticeTimer) clearTimeout(this.likeNoticeTimer);
					this.likeNoticeTimer = setTimeout(() => { this.likeNotice = ''; }, 2400);
				};
				this._onEmojiBroadcast = (info) => {
					if (!info) return;
					const map = { egg: '🥚 扔了个鸡蛋', flower: '🌸 送出一束鲜花', '666': '🤙 疯狂扣 666' };
					this.pushSystemMessage(`${info.userName} ${map[info.emojiId] || '发送了互动表情'}`);
				};
				this._onRoundEnd = (data) => this.applyRoundEnd(data);
				this._onGameEnd = (finalScores) => {
					if (this.gameStage !== 'GAME_END') this.audio.effect('finish');
					this.applyGameEnd(finalScores);
				};
				this._onRoomUpdate = (room) => {
					if (room?.gameMode === 'relay') {
						this.returnToWaitingRoom();
						return;
					}
					if (room && Array.isArray(room.players)) {
						const previous = new Map(this.playerList.map(p => [p.uid, p]));
						this.mergePlayers(room.players.map(p => ({ ...previous.get(p.uid), ...p })));
						const mine = room.players.find(p => p.uid === this.currentUid);
						if (mine) this.isRematchReady = Boolean(mine.ready);
					}
				};
				this._onError = (err) => {
					if (err) this.showCustomToast(String(err), '⚠️', 'success');
				};

				gameSocket.on('GAME_STATE', this._onGameState);
				gameSocket.on('DRAW_STATE_SYNC', this._onStateSync);
				gameSocket.on('DRAW_WORD_LIST', this._onWordList);
				gameSocket.on('DRAW_AUTO_SELECT', this._onAutoSelect);
				gameSocket.on('DRAW_BROADCAST', this._onDrawBroadcast);
				gameSocket.on('CHAT', this._onChat);
				gameSocket.on('DRAW_GUESS_RESULT', this._onGuessResult);
				gameSocket.on('DRAW_CORRECT', this._onDrawCorrect);
				gameSocket.on('DRAW_LIKE_BROADCAST', this._onLikeBroadcast);
				gameSocket.on('DRAW_EMOJI_BROADCAST', this._onEmojiBroadcast);
				gameSocket.on('DRAW_ROUND_END', this._onRoundEnd);
				gameSocket.on('GAME_END', this._onGameEnd);
				gameSocket.on('PLAYER_JOIN', this._onRoomUpdate);
				gameSocket.on('PLAYER_LEAVE', this._onRoomUpdate);
				gameSocket.on('PLAYER_READY', this._onRoomUpdate);
				gameSocket.on('ERROR', this._onError);
			},
			unbindSocketEvents() {
				gameSocket.off('GAME_STATE', this._onGameState);
				gameSocket.off('DRAW_STATE_SYNC', this._onStateSync);
				gameSocket.off('DRAW_WORD_LIST', this._onWordList);
				gameSocket.off('DRAW_AUTO_SELECT', this._onAutoSelect);
				gameSocket.off('DRAW_BROADCAST', this._onDrawBroadcast);
				gameSocket.off('CHAT', this._onChat);
				gameSocket.off('DRAW_GUESS_RESULT', this._onGuessResult);
				gameSocket.off('DRAW_CORRECT', this._onDrawCorrect);
				gameSocket.off('DRAW_LIKE_BROADCAST', this._onLikeBroadcast);
				gameSocket.off('DRAW_EMOJI_BROADCAST', this._onEmojiBroadcast);
				gameSocket.off('DRAW_ROUND_END', this._onRoundEnd);
				gameSocket.off('GAME_END', this._onGameEnd);
				gameSocket.off('PLAYER_JOIN', this._onRoomUpdate);
				gameSocket.off('PLAYER_LEAVE', this._onRoomUpdate);
				gameSocket.off('PLAYER_READY', this._onRoomUpdate);
				gameSocket.off('ERROR', this._onError);
			},
			mergePlayers(incoming) {
				if (!Array.isArray(incoming) || !incoming.length) return;
				this.playerList = incoming.map((p, idx) => ({
					uid: p.uid,
					seq: p.seq || idx + 1,
					userName: p.userName || `玩家${idx + 1}`,
					avatarUrl: p.avatarUrl || `/static/avatars/av_${(idx % 6) + 1}.png`,
					score: p.score || 0,
					ready: Boolean(p.ready),
					status: p.status || 'ONLINE',
					personaId: p.personaId || '',
					guessStatus: p.guessStatus || 'NONE',
					addScore: p.addScore || 0,
					lastBubble: ''
				}));
				if (this.selectedReportUid && !this.reportTargets.some(p => p.uid === this.selectedReportUid)) {
					this.selectedReportUid = '';
					if (this.showReportModal) this.reportError = '这位玩家已离开，请重新选择。';
				}
			},
			applyGameState(state) {
				if (!state) return;
				const prevStage = this.gameStage;
				this.gameStage = state.stage || 'SELECT';
				this.currentRound = state.round || 1;
				this.totalRounds = state.totalRounds || 3;
				this.currentDrawerUid = state.drawerId || this.currentUid;
				this.characterNum = state.characterNum || 0;
				if (state.category) this.currentCategory = state.category;
				this.timeLeft = state.timeLeft !== undefined ? state.timeLeft : (state.drawTime || 60);
				this.currentPaintId = state.paintId || '';
				if (Array.isArray(state.players)) this.mergePlayers(state.players);

				if (this.gameStage === 'SELECT') {
					this.isGameFinished = false;
					this.isRematchReady = false;
					this.showRoundEndModal = false;
					this.showGameEndModal = false;
					this.currentWord = '';
					this.currentCategory = '';
					this.hint2Announced = false;
					this.revealedWord = '';
					this.hasDrawnAnyLine = false;
					this.roundLikesCount = 0;
					this.roundCorrectCount = 0;
					this.canvasBgColor = '#ffffff';
					this.currentPathPoints = [];
					this.roundPreviewStrokes = [];
					this.strokeStack.reset();
					this.syncStackFlags();
					this.clearCanvasImmediate();
					this.showWordSelectModal = this.isDrawer;
					if (prevStage !== 'SELECT' || this.gameMessages.length === 0) {
						this.pushSystemMessage(`第 ${this.currentRound} 轮开始！请稍等，${this.currentDrawerName}正在选词...`);
					}
				} else if (this.gameStage === 'DRAW') {
					this.showWordSelectModal = false;
					this.showRoundEndModal = false;
					if (prevStage !== 'DRAW') {
						this.hint2Announced = false;
						this.pushSystemMessage(`提示1：${this.characterNum}个字`);
						this.pushSystemMessage(`${this.currentDrawerName}开始画啦！`);
					}
				}
			},
			applyStateSync(sync) {
				if (!sync) return;
				this.applyGameState(sync);
				if (sync.stage === 'GAME_END') return this.applyGameEnd(sync.finalScores);
				this.currentWord = sync.myWord || '';
				this.roundLikesCount = sync.likeCount || 0;
				this.roundCorrectCount = sync.correctCount || 0;
				if (Array.isArray(sync.wordList) && sync.wordList.length && this.isDrawer && this.gameStage === 'SELECT') {
					this.candidateWords = sync.wordList;
					this.showWordSelectModal = true;
				}
				if (Array.isArray(sync.strokes)) {
					this.currentPathPoints = [];
					this.canvasBgColor = sync.bgColor || artworkBackground(sync.strokes);
					this.strokeStack.replaceAll(sync.strokes, sync.drawHistory);
					this.syncStackFlags();
					this.redrawVisibleStrokes();
				}
				if (sync.roundEnd && this.gameStage === 'SHOW') {
					this.applyRoundEnd(sync.roundEnd);
				}
			},
			applyWordList(data) {
				if (!data || !Array.isArray(data.words)) return;
				this.candidateWords = data.words;
				if (this.isDrawer && this.gameStage === 'SELECT') {
					this.showWordSelectModal = true;
				}
			},
			applyRoundEnd(data) {
				if (!data) return;
				this.gameStage = 'SHOW';
				this.revealedWord = data.word || this.currentWord || '神秘词语';
				this.roundCorrectCount = data.correctCount || 0;
				this.roundLikesCount = data.likeCount || this.roundLikesCount;
				this.currentPaintId = data.paintId || '';
				this.roundPreviewStrokes = Array.isArray(data.strokes)
					? data.strokes
					: this.artworkStrokes();

				if (Array.isArray(data.scores)) {
					data.scores.forEach(sc => {
						const p = this.playerList.find(x => x.uid === sc.uid);
						if (p) p.score = sc.score;
					});
				}

				// 修复：使用正确的 revealedWord 播报答案
				this.pushSystemMessage(`本轮结束！正确答案是：《${this.revealedWord}》${this.currentPaintId ? '（画作已自动存入画廊）' : ''}`);
				this.openRoundSummaryModal();
			},
			applyGameEnd(finalScores) {
				if (finalScores && typeof finalScores === 'object') {
					Object.entries(finalScores).forEach(([uid, score]) => {
						const p = this.playerList.find(x => x.uid === uid);
						if (p) p.score = score;
					});
				}
				const recovered = gameSocket.getSnapshot().roomInfo;
				const seats = recovered?.status === 'WAITING' ? recovered.players : null;
				this.isGameFinished = true;
				this.gameStage = 'GAME_END';
				if (recovered) recovered.status = 'WAITING';
				this.playerList.forEach(p => {
					p.ready = Boolean(seats?.find(seat => seat.uid === p.uid)?.ready);
				});
				this.isRematchReady = this.playerList.some(p => p.uid === this.currentUid && p.ready);
				this.showRoundEndModal = false;
				this.showWordSelectModal = false;
				this.showGameEndModal = true;
				gameSocket.clearGameSnapshot();
			},
			handleRematchReady() {
				gameSocket.send({ type: 'PLAYER_READY', data: null });
			},
			returnToWaitingRoom() {
				this.showGameEndModal = false;
				this.isGameFinished = false;
				// 保留房间与 WebSocket 连接，不退出房间，直接回等待厅等好友
				uni.redirectTo({
					url: `/pages/room/room?roomId=${encodeURIComponent(this.roomId)}&roomCode=${encodeURIComponent(this.roomInfo.roomCode)}&roundTime=${this.roomInfo.roundTime || 60}`
				});
			},
			handleRemoteDraw(payload) {
				if (!payload) return;
				if (payload.tool === 'background') {
					this.canvasBgColor = payload.bgColor;
				} else if (Array.isArray(payload.strokes)) {
					this.strokeStack.replaceAll(payload.strokes);
				} else if (payload.tool === 'undo') {
					this.strokeStack.undo();
				} else if (payload.tool === 'redo') {
					if (!payload.restored) this.strokeStack.redo();
					else if (payload.restored.tool === 'clear') this.strokeStack.pushClear();
					else this.strokeStack.pushStroke(payload.restored, 0);
				} else if (payload.tool === 'clear') {
					this.strokeStack.pushClear();
				} else if (payload.isEnd === false) {
					this.drawSingleStrokeOnCanvas(fromNormalizedPayload(payload, this.canvasWidth, this.canvasHeight, this.canvasBgColor));
					return;
				} else {
					this.strokeStack.pushStroke(payload, 0);
				}
				this.syncStackFlags();
				this.redrawVisibleStrokes();
			},
			showCustomToast(text, icon = '✨', type = 'success') {
				if (this.toastInfo.timer) clearTimeout(this.toastInfo.timer);
				this.toastInfo = { show: true, type, icon, text, timer: null };
				this.toastInfo.timer = setTimeout(() => {
					this.toastInfo.show = false;
				}, 1800);
			},
			confirmQuitGame() {
				this.showQuitModal = false;
				this.showGameEndModal = false;
				if (this.roomId) leaveRoom(this.roomId).catch(() => {});
				gameSocket.close();
				uni.reLaunch({ url: '/pages/index/index' });
			},
			goGalleryAfterGame() {
				this.showGameEndModal = false;
				if (this.roomId) leaveRoom(this.roomId).catch(() => {});
				gameSocket.close();
				uni.redirectTo({ url: '/pages/gallery/gallery' });
			},
			startLocalCountdownTicker() {
				if (this.timerInterval) clearInterval(this.timerInterval);
				this.timerInterval = setInterval(() => {
					if (this.roomConnected && this.timeLeft > 0) {
						this.timeLeft--;
						if (this.gameStage === 'DRAW' && !this.isMyGuessed && this.timeLeft >= 1 && this.timeLeft <= 3) this.audio.effect('tick');
						const halfMark = Math.ceil((this.roomInfo.roundTime || 60) * 0.55);
						if (this.gameStage === 'DRAW' && !this.hint2Announced && this.currentCategory && this.timeLeft <= halfMark) {
							this.hint2Announced = true;
							this.pushSystemMessage(`提示2：${this.currentCategory}`);
						}
					}
				}, 1000);
			},
			showPlayerGuessBubble(uid, text) {
				const p = this.playerList.find(x => x.uid === uid);
				if (!p) return;
				const shortText = String(text || '').trim().slice(0, 7);
				if (!shortText) return;
				this.$set(p, 'lastBubble', shortText);
				if (this.bubbleTimers[uid]) clearTimeout(this.bubbleTimers[uid]);
				this.bubbleTimers[uid] = setTimeout(() => {
					const target = this.playerList.find(x => x.uid === uid);
					if (target) this.$set(target, 'lastBubble', '');
				}, 3200);
			},
			selectCanvasBg(colorHex) {
				if (!this.isDrawer || this.gameStage !== 'DRAW') return;
				this.canvasBgColor = colorHex;
				this.activePopup = '';
				this.redrawVisibleStrokes();
				gameSocket.send({ type: 'DRAW_PATH', data: { tool: 'background', bgColor: colorHex } });
			},
			sendQuickEmoji(em) {
				this.showEmojiPicker = false;
				if (!em) return;
				if (em.gift) {
					this.sendGift(em.gift);
					return;
				}
				const text = em.text || em.icon;
				gameSocket.send({ type: 'CHAT', data: { message: text } });
			},
			handleRefreshWords() {
				gameSocket.send({ type: 'DRAW_REFRESH_WORDS', data: null });
				this.showCustomToast('已请求更换一批备选词语！', '↻', 'success');
			},
			handleChooseWord(index, word) {
				this.currentWord = word;
				this.characterNum = word.length;
				this.showWordSelectModal = false;
				this.hasDrawnAnyLine = false;

				gameSocket.send({ type: 'DRAW_SELECT_WORD', data: { wordIndex: index } });
			},
			toggleToolbarPopup(popupType) {
				if (popupType === 'pen') this.currentTool = 'pen';
				else if (popupType === 'eraser') this.currentTool = 'eraser';
				this.activePopup = this.activePopup === popupType ? '' : popupType;
			},
			selectStrokeSize(sizeIndex) {
				this.currentSizeIndex = sizeIndex;
				this.activePopup = '';
			},
			selectEraserSize(eSizeIndex) {
				this.currentEraserSizeIndex = eSizeIndex;
				this.activePopup = '';
			},
			selectPaletteColor(colorHex) {
				this.currentColor = colorHex;
				this.currentTool = 'pen';
				this.activePopup = '';
			},
			handleClearCanvasAll() {
				this.activePopup = '';
				this.strokeStack.pushClear();
				this.syncStackFlags();
				this.redrawVisibleStrokes();
				gameSocket.send({ type: 'DRAW_PATH', data: { tool: 'clear' } });
			},
			measureCanvasSize(cb) {
				const query = uni.createSelectorQuery().in(this);
				query.select('.draw-canvas').boundingClientRect(data => {
					if (data && data.width > 0) {
						this.canvasWidth = data.width;
						this.canvasHeight = data.height;
						this.canvasLeft = data.left || 0;
						this.canvasTop = data.top || 0;
						this.canvasMeasured = true;
					}
					if (typeof cb === 'function') cb();
				}).exec();
			},
			handleFinishDrawEarly() {
				if (!this.isDrawer || this.gameStage !== 'DRAW') return;
				if (!this.hasDrawnAnyLine) {
					this.showCustomToast('请先画上至少一笔再展示哦 🎨', '✏️', 'success');
					return;
				}
				gameSocket.send({ type: 'DRAW_FINISH_ROUND', data: null });
			},
			getEventPos(e) {
				const hasTouches = (e.touches && e.touches.length > 0) || (e.changedTouches && e.changedTouches.length > 0);
				if (hasTouches) {
					const touch = (e.touches && e.touches.length > 0) ? e.touches[0] : e.changedTouches[0];
					let x = touch.x;
					let y = touch.y;
					if (x === undefined || y === undefined) {
						x = (touch.clientX !== undefined ? touch.clientX : touch.pageX || 0) - (this.canvasLeft || 0);
						y = (touch.clientY !== undefined ? touch.clientY : touch.pageY || 0) - (this.canvasTop || 0);
					}
					return {
						x: Math.max(0, Math.min(this.canvasWidth, x || 0)),
						y: Math.max(0, Math.min(this.canvasHeight, y || 0))
					};
				}

				// PC 桌面 MouseEvent：优先根据真实 boundingClientRect 计算相对画布坐标，杜绝 DOM MouseEvent.x === clientX 偏移
				let x = 0;
				let y = 0;
				// #ifdef H5
				if (e && e.currentTarget && typeof e.currentTarget.getBoundingClientRect === 'function' && e.clientX !== undefined) {
					const rect = e.currentTarget.getBoundingClientRect();
					if (rect && rect.width > 0) {
						this.canvasWidth = rect.width;
						this.canvasHeight = rect.height;
						this.canvasLeft = rect.left;
						this.canvasTop = rect.top;
						x = e.clientX - rect.left;
						y = e.clientY - rect.top;
						return {
							x: Math.max(0, Math.min(this.canvasWidth, x)),
							y: Math.max(0, Math.min(this.canvasHeight, y))
						};
					}
				}
				// #endif
				if (e && e.offsetX !== undefined && e.offsetY !== undefined) {
					x = e.offsetX;
					y = e.offsetY;
				} else if (e && e.clientX !== undefined) {
					x = e.clientX - (this.canvasLeft || 0);
					y = e.clientY - (this.canvasTop || 0);
				}
				return {
					x: Math.max(0, Math.min(this.canvasWidth, x || 0)),
					y: Math.max(0, Math.min(this.canvasHeight, y || 0))
				};
			},
			getPaperPoint(e, starting) {
				const point = this.getEventPos(e);
				return paperPoint(point, fitPaper(this.canvasWidth, this.canvasHeight, this.paperAspect), starting);
			},
			handleTouchStart(e) {
				if (!this.isDrawer || this.gameStage !== 'DRAW') return;
				this.activePopup = '';
				this.measureCanvasSize();

				const pos = this.getPaperPoint(e, true);
				if (!pos) return;
				this.hasDrawnAnyLine = true;
				const strokeStyle = this.currentTool === 'eraser' ? (this.canvasBgColor || '#ffffff') : this.currentColor;
				const strokeWidth = this.currentTool === 'eraser'
					? this.eraserSizes[this.currentEraserSizeIndex]
					: this.strokeSizes[this.currentSizeIndex];

				this.currentStrokeId = `s_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
				this.currentPathPoints = [{ x: pos.x, y: pos.y }];
				this.lastStreamEmitTs = Date.now();

				this.ctx.beginPath();
				this.ctx.setStrokeStyle(strokeStyle);
				this.ctx.setLineWidth(strokeWidth);
				this.ctx.setLineCap('round');
				this.ctx.setLineJoin('round');
				this.ctx.moveTo(pos.x, pos.y);
				this.ctx.lineTo(pos.x + 0.5, pos.y + 0.5);
				this.ctx.stroke();
				this.ctx.draw(true);
			},
			handleTouchMove(e) {
				if (!this.isDrawer || this.gameStage !== 'DRAW') return;
				if (this.currentPathPoints.length === 0) return;

				const pos = this.getPaperPoint(e, false);
				const prev = this.currentPathPoints[this.currentPathPoints.length - 1];
				const dx = pos.x - prev.x;
				const dy = pos.y - prev.y;
				if (dx * dx + dy * dy < 2.25) return; // 点距抽稀 (< 1.5px 跳过)

				const strokeStyle = this.currentTool === 'eraser' ? (this.canvasBgColor || '#ffffff') : this.currentColor;
				const strokeWidth = this.currentTool === 'eraser'
					? this.eraserSizes[this.currentEraserSizeIndex]
					: this.strokeSizes[this.currentSizeIndex];

				this.currentPathPoints.push({ x: pos.x, y: pos.y });

				this.ctx.beginPath();
				this.ctx.setStrokeStyle(strokeStyle);
				this.ctx.setLineWidth(strokeWidth);
				this.ctx.setLineCap('round');
				this.ctx.setLineJoin('round');
				this.ctx.moveTo(prev.x, prev.y);
				this.ctx.lineTo(pos.x, pos.y);
				this.ctx.stroke();
				this.ctx.draw(true);

				// 联机模式下每 120ms 流式推送增量笔段给猜手实时观看
				const now = Date.now();
				if (now - this.lastStreamEmitTs >= 120) {
					this.lastStreamEmitTs = now;
					const segPts = this.currentPathPoints.slice(-6);
					const normSeg = toNormalizedPayload({
						strokeId: this.currentStrokeId,
						aspect: this.paperAspect,
						tool: this.currentTool,
						color: strokeStyle,
						width: strokeWidth,
						paths: segPts,
						isEnd: false
					}, this.canvasWidth, this.canvasHeight);
					gameSocket.send({ type: 'DRAW_PATH', data: normSeg });
				}
			},
			handleTouchEnd() {
				if (!this.isDrawer || this.gameStage !== 'DRAW') return;
				if (this.currentPathPoints.length === 0) return;

				const strokeStyle = this.currentTool === 'eraser' ? (this.canvasBgColor || '#ffffff') : this.currentColor;
				const strokeWidth = this.currentTool === 'eraser'
					? this.eraserSizes[this.currentEraserSizeIndex]
					: this.strokeSizes[this.currentSizeIndex];

				const finishedStroke = {
					strokeId: this.currentStrokeId,
					aspect: this.paperAspect,
					tool: this.currentTool,
					color: strokeStyle,
					width: strokeWidth,
					paths: [...this.currentPathPoints],
					isEnd: true
				};

				const norm = toNormalizedPayload(finishedStroke, this.canvasWidth, this.canvasHeight);
				this.strokeStack.pushStroke(norm, 0);
				this.syncStackFlags();
				// 抬笔后用与接收端相同的归一化折线替换实时分段，避免接缝或抗锯齿叠加。
				this.redrawVisibleStrokes();

				gameSocket.send({ type: 'DRAW_PATH', data: norm });

				this.currentPathPoints = [];
			},
			handleMouseDown(e) {
				this.isMouseDown = true;
				this.handleTouchStart(e);
			},
			handleMouseMove(e) {
				if (!this.isMouseDown) return;
				this.handleTouchMove(e);
			},
			handleMouseEnd(e) {
				if (!this.isMouseDown) return;
				this.isMouseDown = false;
				this.handleTouchEnd(e);
			},
			handleUndo() {
				if (!this.canUndo) return;
				this.strokeStack.undo();
				this.syncStackFlags();
				this.redrawVisibleStrokes();
				gameSocket.send({ type: 'DRAW_PATH', data: { tool: 'undo' } });
			},
			handleRedo() {
				if (!this.canRedo) return;
				this.strokeStack.redo();
				this.syncStackFlags();
				this.redrawVisibleStrokes();
				gameSocket.send({ type: 'DRAW_PATH', data: { tool: 'redo' } });
			},
			clearCanvasImmediate() {
				if (!this.ctx) return;
				this.ctx.clearRect(0, 0, this.canvasWidth, this.canvasHeight);
				this.ctx.draw();
			},
			drawSingleStrokeOnCanvas(stroke) {
				if (!this.ctx || !stroke.paths.length) return;
				this.ctx.beginPath();
				this.ctx.setStrokeStyle(stroke.color);
				this.ctx.setLineWidth(stroke.width);
				this.ctx.setLineCap('round');
				this.ctx.setLineJoin('round');
				this.ctx.moveTo(stroke.paths[0].x, stroke.paths[0].y);
				for (let i = 1; i < stroke.paths.length; i++) {
					this.ctx.lineTo(stroke.paths[i].x, stroke.paths[i].y);
				}
				this.ctx.stroke();
				this.ctx.draw(true);
			},
			redrawVisibleStrokes() {
				if (!this.ctx || !this.strokeStack || this.hideMainCanvas) return;
				renderStaticArtwork(this.ctx, this.artworkStrokes(), this.canvasWidth, this.canvasHeight, this.canvasBgColor);
			},
			openReportModalFromSettings() {
				const target = this.reportTargets.find(p => p.uid === this.currentDrawerUid) || this.reportTargets[0];
				if (!target) return this.showCustomToast('暂无可举报的其他玩家', '⚠️', 'error');
				this.selectedReportUid = target.uid;
				this.reportError = '';
				this.showSettingsModal = false;
				this.showReportModal = true;
			},
			async submitFullReport() {
				if (this.reportPending || !this.reportTargets.some(p => p.uid === this.selectedReportUid)) return;
				this.reportPending = true;
				this.reportError = '';
				try {
					const result = await reportPaint({
						roomId: this.roomId,
						paintId: this.selectedReportUid === this.currentDrawerUid ? this.currentPaintId : '',
						painterUid: this.selectedReportUid,
						reasonType: this.selectedReportReasonIdx + 1,
						reasonText: this.reportDetailText.trim() || this.reportReasons[this.selectedReportReasonIdx]
					});
					if (!result || !result.id) throw new Error('未收到举报回执');
					this.showReportModal = false;
					this.reportDetailText = '';
					this.showCustomToast('举报已提交至审核队列', '✓', 'success');
				} catch (err) {
					this.reportError = '举报未确认，请重试。' + (err.message || '');
				} finally {
					this.reportPending = false;
				}
			},
			submitGuess() {
				const val = this.guessInput.trim();
				if (!val) return;
				this.guessInput = '';

				// 画手、已猜对玩家或非作画阶段：转为公屏聊天（服务端在 DRAW 阶段自动屏蔽答案词防剧透）
				if (this.isDrawer || this.isMyGuessed || this.gameStage !== 'DRAW') {
					gameSocket.send({ type: 'CHAT', data: { message: val } });
					return;
				}
				gameSocket.send({ type: 'DRAW_GUESS', data: { word: val } });
			},
			openRoundSummaryModal() {
				this.showRoundEndModal = true;
				this.roundCountdown = 5;
				setTimeout(() => this.renderArtworkPreviewModal(), 150);

				if (this.roundEndTimer) clearInterval(this.roundEndTimer);
				this.roundEndTimer = setInterval(() => {
					if (!this.roomConnected) return;
					if (this.roundCountdown > 0) this.roundCountdown--;
					if (this.roundCountdown <= 0) {
						clearInterval(this.roundEndTimer);
						this.roundEndTimer = null;
					}
				}, 1000);
			},
			renderArtworkPreviewModal() {
				const strokes = this.roundPreviewStrokes && this.roundPreviewStrokes.length
					? this.roundPreviewStrokes
					: this.artworkStrokes();
				const query = uni.createSelectorQuery().in(this);
				query.select('#previewCanvas').boundingClientRect(rect => {
					const w = (rect && rect.width) || 240;
					const h = (rect && rect.height) || 240;
					const pCtx = uni.createCanvasContext('previewCanvas', this);
					if (!pCtx) return;
					renderStaticArtwork(pCtx, strokes, w, h, this.canvasBgColor);
				}).exec();
			},
			handleLikeDrawer() {
				gameSocket.send({ type: 'DRAW_LIKE', data: { targetUid: this.currentDrawerUid } });
			},
			sendLikeInModal() {
				this.handleLikeDrawer();
			},
			async handleSaveDrawing() {
				if (this.currentPaintId) return this.showCustomToast('画作已存入画廊', '💾', 'save');
				const strokes = this.artworkStrokes();
				if (!strokes.length) return this.showCustomToast('还没有可保存的笔迹', '⚠️', 'error');
				if (!this.isDrawer) return this.showCustomToast('这幅画尚未由画手保存', '⚠️', 'error');
				try {
					const round = this.currentRound;
					const saved = await savePainting({
						roomId: this.roomId,
						wordName: this.revealedWord || this.currentWord || '自由创作',
						strokes
					});
					if (!saved?.paintId) throw new Error('未收到画作回执');
					if (round === this.currentRound) this.currentPaintId = saved.paintId;
					this.showCustomToast('画作已存入画廊', '💾', 'save');
				} catch (err) {
					this.showCustomToast('保存未确认，请重试', '⚠️', 'error');
				}
			},
			handleRoundEndConfirm() {
				if (this.isGameFinished) {
					this.showRoundEndModal = false;
					this.showGameEndModal = true;
					return;
				}
				this.showCustomToast(`等待进入下一轮 (${this.roundCountdown}s)...`, '⏳', 'success');
			},
			sendGift(giftType) {
				gameSocket.send({ type: 'DRAW_EMOJI', data: { emojiId: giftType } });
				const names = { egg: '🥚 扔鸡蛋', flower: '🌸 送鲜花', '666': '🤙 扣 666' };
				this.showCustomToast(`使用了互动: ${names[giftType] || giftType}`, '🎁', 'success');
			}
		}
	};
</script>

<style>
	.page-bg-shell { position: relative; min-height: 100vh; }
	.page-fixed-bg-img { position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; z-index: 0; pointer-events: none; }
	.bg-pc-only { display: none; }
	.bg-mobile-only { display: block; }
	page { background-color: #dcfce7; min-height: 100vh; color: #ffffff; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
	.game-container { position: relative; z-index: 1; display: flex; flex-direction: column; height: 100vh; padding: calc(env(safe-area-inset-top, 24px) + 16rpx) 20rpx 14rpx 20rpx; box-sizing: border-box; justify-content: space-between; }

	.game-top-nav { display: flex; justify-content: space-between; align-items: center; padding: 4rpx 10rpx; position: relative; }
	.nav-left-icons, .nav-right-icons { display: flex; gap: 16rpx; align-items: center; }

	/* #ifdef MP-WEIXIN */
	.nav-right-icons { margin-right: 170rpx; }
	/* #endif */

	.nav-btn-icon { font-size: 46rpx; color: #ffffff; font-weight: bold; text-shadow: 0 2rpx 4rpx rgba(0, 0, 0, 0.2); }
	.timer-clock-badge { display: flex; align-items: center; gap: 6rpx; background: rgba(255, 255, 255, 0.3); padding: 4rpx 16rpx; border-radius: 36rpx; border: 1rpx solid rgba(255, 255, 255, 0.6); backdrop-filter: blur(4px); }
	.clock-icon { font-size: 28rpx; }
	.clock-num { font-size: 26rpx; font-weight: 900; color: #ffffff; }

	.nav-center-info { display: flex; flex-direction: column; align-items: center; position: absolute; left: 50%; transform: translateX(-50%); pointer-events: none; }
	.top-word-hint { font-size: 34rpx; font-weight: 900; color: #ffffff; letter-spacing: 2rpx; text-shadow: 0 2rpx 8rpx rgba(0, 0, 0, 0.25); }
	.room-code-row { display: flex; flex-direction: column; align-items: center; margin-top: 2rpx; }
	.top-dash-bar { width: 32rpx; height: 3rpx; background: rgba(255, 255, 255, 0.7); border-radius: 2rpx; margin-bottom: 2rpx; }
	.room-code-text { font-size: 22rpx; color: rgba(255, 255, 255, 0.92); white-space: nowrap; }

	.canvas-viewport-card { width: 100%; height: 640rpx; background: #ffffff; border-radius: 40rpx; position: relative; overflow: hidden; box-shadow: 0 16rpx 40rpx rgba(0, 0, 0, 0.15); border: 4rpx solid rgba(255, 255, 255, 0.8); margin: 28rpx 0 4rpx 0; }
	.draw-canvas { width: 100%; height: 100%; }

	.center-draw-guide { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); display: flex; flex-direction: column; align-items: center; gap: 12rpx; pointer-events: none; }
	.guide-hand-icon { font-size: 64rpx; color: #10b981; animation: guideBounce 1s infinite alternate ease-in-out; }
	.guide-text { font-size: 28rpx; font-weight: 900; color: #10b981; letter-spacing: 1rpx; }
	@keyframes guideBounce { 0% { transform: translateY(0); } 100% { transform: translateY(-16rpx); } }

	.center-selecting-badge { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); display: flex; align-items: center; gap: 14rpx; background: rgba(0, 0, 0, 0.45); padding: 14rpx 36rpx; border-radius: 40rpx; backdrop-filter: blur(8px); }
	.selecting-avatar { width: 56rpx; height: 56rpx; border-radius: 50%; border: 2rpx solid #ffffff; }
	.selecting-text { font-size: 26rpx; font-weight: bold; color: #ffffff; }


	.like-float-toast { position: absolute; top: 20rpx; right: 20rpx; background: rgba(239, 68, 68, 0.95); color: #ffffff; padding: 10rpx 24rpx; border-radius: 30rpx; font-size: 22rpx; font-weight: bold; }
	.canvas-bottom-gifts { position: absolute; bottom: 16rpx; right: 16rpx; display: flex; gap: 12rpx; }
	.gift-bubble-item { display: flex; align-items: center; gap: 4rpx; background: rgba(255, 255, 255, 0.95); padding: 6rpx 14rpx; border-radius: 24rpx; box-shadow: 0 4rpx 12rpx rgba(0, 0, 0, 0.1); border: 1rpx solid #fef08a; }
	.gift-emoji { font-size: 26rpx; }
	.gift-cost { font-size: 18rpx; font-weight: 900; color: #d97706; }

	.drawer-toolbar-container { position: relative; background: #ffffff; border-radius: 28rpx; box-shadow: 0 8rpx 24rpx rgba(0, 0, 0, 0.12); margin-bottom: 6rpx; padding: 8rpx 16rpx; }
	.toolbar-popup-card { position: absolute; bottom: 105%; left: 10rpx; right: 10rpx; background: #ffffff; border-radius: 28rpx; padding: 20rpx 24rpx; box-shadow: 0 12rpx 36rpx rgba(0, 0, 0, 0.18); border: 2rpx solid #e2e8f0; z-index: 100; animation: popUpIn 0.25s cubic-bezier(0.175, 0.885, 0.32, 1.275); }
	@keyframes popUpIn { 0% { opacity: 0; transform: translateY(12rpx); } 100% { opacity: 1; transform: translateY(0); } }

	.size-popup-card { display: flex; justify-content: space-around; align-items: center; }
	.size-dot-wrapper { width: 60rpx; height: 60rpx; border-radius: 50%; display: flex; justify-content: center; align-items: center; }
	.size-dot-wrapper.selected { border: 4rpx solid #10b981; background: #ecfdf5; }
	.size-dot-inner { background: #252525; border-radius: 50%; }
	.eraser-dot { background: #94a3b8; }

	.palette-popup-card { display: grid; grid-template-columns: repeat(7, 1fr); gap: 16rpx; justify-items: center; }
	.color-grid-dot { width: 48rpx; height: 48rpx; border-radius: 50%; border: 2rpx solid #e2e8f0; box-shadow: 0 2rpx 6rpx rgba(0,0,0,0.1); }
	.color-grid-dot.selected { transform: scale(1.2); border: 4rpx solid #10b981; box-shadow: 0 0 12rpx rgba(16, 185, 129, 0.4); }

	.toolbar-main-bar { display: flex; justify-content: space-between; align-items: center; height: 72rpx; }
	.toolbar-left-group { display: flex; align-items: center; gap: 16rpx; }
	.tool-btn-icon-wrap { position: relative; width: 68rpx; height: 68rpx; border-radius: 20rpx; background: #f8fafc; border: 2rpx solid #e2e8f0; display: flex; align-items: center; justify-content: center; }
	.tool-btn-icon-wrap.active { background: #d1fae5; border-color: #10b981; }
	.clear-btn-wrap { background: #fff1f2; border-color: #fecdd3; }
	.t-icon { font-size: 38rpx; }
	.current-color-dot-indicator { position: absolute; bottom: 6rpx; right: 6rpx; width: 16rpx; height: 16rpx; border-radius: 50%; border: 2rpx solid #ffffff; }

	.aesthetic-jelly-eraser { width: 40rpx; height: 40rpx; position: relative; transform: rotate(-22deg); display: flex; flex-direction: column; align-items: center; justify-content: center; }
	.eraser-pink-cap { width: 32rpx; height: 18rpx; background: linear-gradient(135deg, #3b82f6, #60a5fa); border-radius: 8rpx 8rpx 2rpx 2rpx; box-shadow: inset 0 2rpx 4rpx rgba(255, 255, 255, 0.5); }
	.eraser-white-base { width: 32rpx; height: 20rpx; background: linear-gradient(135deg, #ffffff, #f8fafc); border-radius: 2rpx 2rpx 8rpx 8rpx; border: 2rpx solid #93c5fd; border-top: none; box-shadow: 0 4rpx 10rpx rgba(37, 99, 235, 0.18); box-sizing: border-box; }
	.fancy-broom-icon { font-size: 38rpx; transform: rotate(-15deg) scale(1.1); display: inline-block; filter: drop-shadow(0 2rpx 6rpx rgba(225, 29, 72, 0.2)); }

	.toolbar-right-actions { display: flex; align-items: center; gap: 10rpx; }
	.undo-redo-btn { font-size: 36rpx; color: #0f172a; font-weight: bold; padding: 4rpx 6rpx; }
	.undo-redo-btn.disabled { opacity: 0.3; }
	.finish-draw-pill { background: #e2e8f0; border-radius: 24rpx; padding: 8rpx 18rpx; display: flex; align-items: center; justify-content: center; }
	.finish-draw-pill.ready { background: linear-gradient(135deg, #10b981, #059669); box-shadow: 0 4rpx 12rpx rgba(16, 185, 129, 0.28); }
	.finish-draw-txt { font-size: 22rpx; font-weight: 900; color: #64748b; }
	.finish-draw-pill.ready .finish-draw-txt { color: #ffffff; }

	.game-main-workspace {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.game-left-stage {
		display: flex;
		flex-direction: column;
		flex-shrink: 0;
	}
	.game-right-sidebar {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 8rpx;
	}
	.pc-shortcut-bar {
		display: none;
	}

	.game-chat-feed-section {
		flex: 1;
		min-height: 0;
		padding: 10rpx 14rpx;
		margin-bottom: 4rpx;
		overflow: hidden;
		display: flex;
		flex-direction: column;
		background: rgba(15, 23, 42, 0.24);
		backdrop-filter: blur(6px);
		border-radius: 22rpx;
		order: 1;
	}
	.chat-feed-scroll { height: 100%; }
	.chat-muted-notice { flex: 1; display: flex; align-items: center; justify-content: center; }
	.chat-muted-txt { font-size: 24rpx; color: rgba(255, 255, 255, 0.92); background: rgba(15, 23, 42, 0.35); padding: 10rpx 24rpx; border-radius: 24rpx; }
	.system-announce-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6rpx; font-size: 26rpx; margin-bottom: 8rpx; }
	.sys-tag { background: #f59e0b; color: #ffffff; font-size: 20rpx; font-weight: 900; padding: 2rpx 8rpx; border-radius: 8rpx; }
	.sys-teacher { color: #fef08a; font-weight: 900; }
	.sys-msg-text { color: #fef08a; font-weight: bold; }
	.user-seq-tag { background: #38bdf8; color: #fff; font-size: 20rpx; font-weight: bold; padding: 2rpx 8rpx; border-radius: 6rpx; margin-right: 6rpx; }
	.chat-msg-row { font-size: 26rpx; margin-bottom: 8rpx; text-shadow: 0 2rpx 4rpx rgba(0, 0, 0, 0.28); display: flex; align-items: center; flex-wrap: wrap; }
	.msg-sender { color: #a7f3d0; font-weight: bold; margin-right: 8rpx; }
	.msg-content { color: #ffffff; }
	.guess-wrong { color: rgba(255, 255, 255, 0.95); }
	.guess-correct-star { color: #fde047; font-weight: 900; letter-spacing: 2rpx; }

	.players-dock-section {
		padding-top: 26rpx;
		order: 2;
		flex-shrink: 0;
	}
	.chat-input-bar-wrap {
		order: 3;
		flex-shrink: 0;
	}
	.player-avatar-row { display: flex; justify-content: space-around; align-items: center; padding: 0 10rpx; }
	.player-avatar-row.is-compact-seats { padding: 0 2rpx; }
	.player-avatar-row.is-compact-seats .seat-avatar-wrap,
	.player-avatar-row.is-compact-seats .seat-avatar-img { width: 66rpx; height: 66rpx; }
	.player-avatar-row.is-compact-seats .seat-player-nick { font-size: 18rpx; max-width: 76rpx; }
	.player-seat-cell { display: flex; flex-direction: column; align-items: center; }
	.seat-avatar-wrap { position: relative; width: 84rpx; height: 84rpx; margin-bottom: 4rpx; }
	.seat-avatar-img { width: 84rpx; height: 84rpx; border-radius: 50%; border: 3rpx solid #ffffff; box-shadow: 0 4rpx 10rpx rgba(0, 0, 0, 0.15); }
	.avatar-center-icon { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); display: flex; align-items: center; justify-content: center; border-radius: 50%; font-weight: 900; pointer-events: none; z-index: 5; }
	.wrong-icon-badge { font-size: 32rpx; color: #ef4444; text-shadow: 0 2rpx 6rpx rgba(0,0,0,0.6); }
	.left-icon-badge { background: rgba(0,0,0,0.7); color: #fff; font-size: 18rpx; padding: 4rpx 10rpx; border-radius: 12rpx; }

	.seat-tag-badge { position: absolute; top: -42rpx; left: 50%; transform: translateX(-50%); font-size: 24rpx; font-weight: 900; padding: 4rpx 18rpx; border-radius: 24rpx; white-space: nowrap; box-shadow: 0 4rpx 12rpx rgba(0, 0, 0, 0.25); z-index: 10; display: flex; align-items: center; gap: 4rpx; }
	.drawer-tag { background: linear-gradient(135deg, #f59e0b, #d97706); color: #ffffff; border: 1.5rpx solid #fde047; }
	.arrow-down-triangle { font-size: 16rpx; margin-left: 4rpx; color: #ffffff; transform: scaleY(0.7); }
	.score-add-tag { background: linear-gradient(135deg, #22c55e, #16a34a); color: #ffffff; font-size: 24rpx; }
	.guess-bubble-tag { background: rgba(255, 255, 255, 0.96); color: #ef4444; font-size: 20rpx; border: 1.5rpx solid #fca5a5; max-width: 140rpx; overflow: hidden; text-overflow: ellipsis; }
	.seat-score-badge { position: absolute; bottom: -8rpx; left: 50%; transform: translateX(-50%); font-size: 20rpx; font-weight: 900; padding: 2rpx 16rpx; border-radius: 16rpx; background: #0284c7; color: #ffffff; box-shadow: 0 2rpx 6rpx rgba(0, 0, 0, 0.2); z-index: 6; }
	.seat-player-nick { font-size: 24rpx; font-weight: bold; color: #ffffff; max-width: 112rpx; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-shadow: 0 2rpx 4rpx rgba(0, 0, 0, 0.3); margin-top: 8rpx; }

	.bg-popup-card { display: flex; justify-content: space-around; align-items: center; gap: 12rpx; }
	.bg-swatch-chip { display: flex; align-items: center; gap: 8rpx; padding: 8rpx 16rpx; border-radius: 20rpx; background: #f8fafc; border: 2rpx solid #e2e8f0; cursor: pointer; }
	.bg-swatch-chip.selected { border-color: #10b981; background: #ecfdf5; }
	.bg-swatch-dot { width: 28rpx; height: 28rpx; border-radius: 50%; border: 1.5rpx solid #cbd5e1; }
	.bg-swatch-name { font-size: 22rpx; font-weight: 800; color: #334155; }

	.chat-input-bar-wrap { position: relative; display: flex; align-items: center; gap: 12rpx; padding: 0 10rpx; }
	.chat-input-pill { flex: 1; display: flex; align-items: center; gap: 8rpx; background: rgba(255, 255, 255, 0.9); border-radius: 40rpx; padding: 0 10rpx 0 24rpx; backdrop-filter: blur(10px); }
	.bottom-chat-field { flex: 1; height: 68rpx; font-size: 26rpx; color: #1e293b; }
	.inline-send-chip { background: linear-gradient(135deg, #10b981, #059669); color: #ffffff; font-size: 22rpx; font-weight: 900; padding: 8rpx 20rpx; border-radius: 28rpx; flex-shrink: 0; cursor: pointer; }
	.emoji-btn-circle { width: 68rpx; height: 68rpx; border-radius: 50%; background: rgba(255, 255, 255, 0.95); display: flex; align-items: center; justify-content: center; box-shadow: 0 4rpx 12rpx rgba(0, 0, 0, 0.15); cursor: pointer; flex-shrink: 0; }
	.emoji-btn-circle.active { background: #fef08a; border: 2rpx solid #f59e0b; }
	.emoji-icon { font-size: 36rpx; }
	.quick-emoji-popover { position: absolute; bottom: 82rpx; left: 8rpx; right: 8rpx; background: rgba(255, 255, 255, 0.98); border-radius: 24rpx; padding: 14rpx; display: grid; grid-template-columns: repeat(5, 1fr); gap: 8rpx; box-shadow: 0 14rpx 34rpx rgba(15, 23, 42, 0.25); border: 2rpx solid #e2e8f0; z-index: 120; }
	.quick-emoji-chip { display: flex; flex-direction: column; align-items: center; gap: 2rpx; padding: 8rpx 4rpx; border-radius: 14rpx; background: #f8fafc; cursor: pointer; }
	.quick-emoji-chip:active { background: #dcfce7; }
	.qe-icon { font-size: 30rpx; }
	.qe-label { font-size: 18rpx; font-weight: 800; color: #475569; white-space: nowrap; }

	.game-end-ribbon-card { padding-top: 20rpx; overflow: visible; }
	.game-end-ribbon { background: linear-gradient(135deg, #fb7185, #ef4444); color: #ffffff; padding: 10rpx 56rpx; border-radius: 999rpx; margin-top: -42rpx; margin-bottom: 22rpx; box-shadow: 0 8rpx 20rpx rgba(239, 68, 68, 0.32); border: 3rpx solid #fecdd3; }
	.game-end-ribbon-txt { font-size: 32rpx; font-weight: 900; letter-spacing: 3rpx; }
	.final-rank-row.is-me-row { background: #fef9c3; border: 2rpx solid #fde047; }

	.official-word-select-card { width: 82%; background: #ffffff; border-radius: 36rpx; padding: 36rpx 28rpx; display: flex; flex-direction: column; align-items: center; box-shadow: 0 24rpx 60rpx rgba(0, 0, 0, 0.3); }
	.official-word-modal-title { font-size: 32rpx; font-weight: 900; color: #475569; margin-bottom: 28rpx; }
	.word-grid-2x2 { width: 100%; display: grid; grid-template-columns: 1fr 1fr; gap: 20rpx; margin-bottom: 32rpx; }
	.btn-official-word-card { background: #f0fdf4; border: 2rpx solid #86efac; color: #16a34a; font-size: 30rpx; font-weight: 900; height: 100rpx; line-height: 100rpx; border-radius: 24rpx; margin: 0; box-shadow: 0 4rpx 12rpx rgba(34, 197, 94, 0.08); }
	.refresh-words-btn-row { display: flex; align-items: center; gap: 8rpx; color: #16a34a; font-size: 26rpx; font-weight: bold; padding: 10rpx 20rpx; }
	.refresh-icon { font-size: 30rpx; }

	.round-summary-card { width: 86%; background: #ffffff; color: #0f172a; border-radius: 40rpx; padding: 32rpx; box-shadow: 0 24rpx 60rpx rgba(0, 0, 0, 0.35); display: flex; flex-direction: column; align-items: center; }
	.summary-header { display: flex; align-items: center; gap: 16rpx; width: 100%; margin-bottom: 18rpx; }
	.summary-drawer-avatar { width: 72rpx; height: 72rpx; border-radius: 50%; border: 3rpx solid #10b981; }
	.summary-header-meta { flex: 1; display: flex; flex-direction: column; }
	.summary-word-title { font-size: 30rpx; font-weight: 900; color: #0f172a; }
	.summary-guess-count { font-size: 22rpx; color: #64748b; margin-top: 2rpx; }
	.tag-review { font-size: 18rpx; background: #ecfdf5; color: #059669; padding: 4rpx 12rpx; border-radius: 8rpx; border: 1rpx solid #a7f3d0; font-weight: bold; }

	.artwork-preview-container { position: relative; width: 100%; height: 480rpx; background: #fdfbf7; border-radius: 28rpx; border: 2rpx solid #e2e8f0; overflow: hidden; margin-bottom: 24rpx; display: flex; justify-content: center; align-items: center; }
	.preview-artwork-canvas { width: 480rpx; height: 480rpx; }
	.artwork-overlay-bottom { position: absolute; bottom: 16rpx; left: 16rpx; right: 16rpx; display: flex; justify-content: space-between; align-items: center; }
	.liked-user-pill { display: flex; align-items: center; gap: 8rpx; background: rgba(255, 255, 255, 0.9); padding: 8rpx 20rpx; border-radius: 30rpx; box-shadow: 0 4rpx 12rpx rgba(0, 0, 0, 0.1); }
	.mini-avatar { width: 36rpx; height: 36rpx; border-radius: 50%; }
	.liked-txt { font-size: 20rpx; color: #334155; font-weight: bold; }
	.download-btn-circle { width: 60rpx; height: 60rpx; border-radius: 50%; background: rgba(0, 0, 0, 0.4); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; }
	.dl-icon { font-size: 30rpx; color: #ffffff; }

	.summary-bottom-actions { display: flex; gap: 12rpx; width: 100%; margin-bottom: 24rpx; }
	.action-like-pill { flex: 1.2; display: flex; align-items: center; justify-content: center; gap: 6rpx; background: #fef3c7; border: 2rpx solid #fde047; border-radius: 30rpx; height: 64rpx; }
	.thumb-xs { font-size: 28rpx; }
	.like-num { font-size: 24rpx; font-weight: 900; color: #d97706; }
	.gift-btn-sm { flex: 1; display: flex; align-items: center; justify-content: center; gap: 4rpx; background: #fff7ed; border: 1rpx solid #ffedd5; border-radius: 30rpx; height: 64rpx; }
	.g-emo { font-size: 24rpx; }
	.g-txt { font-size: 18rpx; font-weight: 900; color: #d97706; }
	.btn-next-round { width: 100%; background: linear-gradient(135deg, #10b981, #059669); color: #ffffff; font-size: 28rpx; font-weight: 900; height: 80rpx; line-height: 80rpx; border-radius: 40rpx; border: none; box-shadow: 0 8rpx 20rpx rgba(16, 185, 129, 0.3); }

	.final-rank-list { width: 100%; display: flex; flex-direction: column; gap: 14rpx; margin-bottom: 28rpx; }
	.final-rank-row { display: flex; align-items: center; gap: 14rpx; background: #f8fafc; padding: 14rpx 20rpx; border-radius: 20rpx; }
	.final-rank-no { font-size: 28rpx; font-weight: 900; width: 48rpx; text-align: center; }
	.final-rank-avatar { width: 52rpx; height: 52rpx; border-radius: 50%; }
	.final-rank-name { flex: 1; font-size: 26rpx; font-weight: bold; color: #0f172a; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.final-ready-tag { font-size: 18rpx; font-weight: 900; padding: 3rpx 12rpx; border-radius: 12rpx; flex-shrink: 0; }
	.final-ready-tag.is-ready { background: #dcfce7; color: #059669; }
	.final-ready-tag.is-wait { background: #fef3c7; color: #b45309; }
	.final-rank-score { font-size: 28rpx; font-weight: 900; color: #10b981; flex-shrink: 0; }
	.btn-rematch-primary { width: 100%; background: linear-gradient(135deg, #10b981, #059669); color: #ffffff; font-size: 26rpx; font-weight: 900; height: 82rpx; line-height: 82rpx; border-radius: 41rpx; border: none; box-shadow: 0 8rpx 20rpx rgba(16, 185, 129, 0.3); margin-bottom: 16rpx; }
	.btn-rematch-primary.is-waiting { background: linear-gradient(135deg, #f59e0b, #d97706); box-shadow: 0 8rpx 20rpx rgba(245, 158, 11, 0.28); }
	.end-secondary-actions { width: 100%; display: flex; gap: 12rpx; }
	.btn-end-sub { flex: 1; height: 68rpx; line-height: 68rpx; border-radius: 34rpx; font-size: 22rpx; font-weight: 900; background: #f1f5f9; color: #334155; border: 1.5rpx solid #e2e8f0; margin: 0; padding: 0 8rpx; }
	.btn-end-quit { background: #fff1f2; color: #e11d48; border-color: #fecdd3; }

	.quit-confirm-modal-card { width: 80%; background: #ffffff; border-radius: 40rpx; padding: 44rpx 36rpx; display: flex; flex-direction: column; align-items: center; box-shadow: 0 24rpx 60rpx rgba(0, 0, 0, 0.35); }
	.quit-modal-content-text { font-size: 32rpx; font-weight: 900; color: #1e293b; text-align: center; line-height: 1.5; margin-bottom: 40rpx; padding: 0 10rpx; }
	.quit-modal-btn-row { width: 100%; display: flex; gap: 20rpx; }
	.btn-quit-confirm { flex: 1; height: 84rpx; line-height: 84rpx; border-radius: 42rpx; font-size: 28rpx; font-weight: 900; margin: 0; }
	.btn-leave-firm { background: #ffffff; color: #10b981; border: 3rpx solid #10b981; }
	.btn-stay-think { background: #10b981; color: #ffffff; border: none; box-shadow: 0 8rpx 20rpx rgba(16, 185, 129, 0.3); }

	.settings-rich-modal-card { width: 84%; max-height: 90vh; overflow-y: auto; box-sizing: border-box; background: #ffffff; border-radius: 40rpx; padding: 40rpx 32rpx; display: flex; flex-direction: column; box-shadow: 0 24rpx 60rpx rgba(0, 0, 0, 0.35); }
	.modal-title-rich { font-size: 32rpx; font-weight: 900; color: #0f172a; text-align: center; margin-bottom: 30rpx; display: block; }
	.setting-item-row { display: flex; justify-content: space-between; align-items: center; padding: 22rpx 0; border-bottom: 1rpx solid #f1f5f9; }
	.setting-label-meta { display: flex; align-items: center; gap: 12rpx; }
	.s-icon { font-size: 32rpx; }
	.s-title { font-size: 26rpx; font-weight: bold; color: #334155; }
	.setting-report-btn-card { margin-top: 24rpx; display: flex; align-items: center; justify-content: space-between; background: #fef2f2; border: 2rpx solid #fecaca; padding: 20rpx 24rpx; border-radius: 24rpx; }
	.report-btn-left { display: flex; align-items: center; gap: 14rpx; }
	.report-btn-icon { font-size: 36rpx; }
	.report-btn-titles { display: flex; flex-direction: column; }
	.r-main-title { font-size: 26rpx; font-weight: 900; color: #dc2626; }
	.r-sub-title { font-size: 18rpx; color: #ef4444; margin-top: 2rpx; }
	.report-arrow { font-size: 24rpx; color: #dc2626; font-weight: bold; }
	.btn-save-settings { flex-shrink: 0; margin-top: 30rpx; width: 100%; background: linear-gradient(135deg, #10b981, #059669); color: #ffffff; font-size: 28rpx; font-weight: 900; height: 76rpx; line-height: 76rpx; border-radius: 38rpx; border: none; }

	.report-full-modal-card { width: 86%; background: #ffffff; border-radius: 40rpx; padding: 36rpx 28rpx; display: flex; flex-direction: column; box-shadow: 0 24rpx 60rpx rgba(0, 0, 0, 0.35); }
	.report-section-label { font-size: 24rpx; font-weight: 900; color: #334155; margin-top: 16rpx; margin-bottom: 12rpx; }
	.report-player-select-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12rpx; margin-bottom: 10rpx; }
	.report-player-chip { display: flex; align-items: center; gap: 8rpx; background: #f8fafc; border: 2rpx solid #e2e8f0; padding: 8rpx 12rpx; border-radius: 20rpx; }
	.report-player-chip.selected { background: #fef2f2; border-color: #ef4444; }
	.report-p-avatar { width: 36rpx; height: 36rpx; border-radius: 50%; }
	.report-p-name { font-size: 20rpx; font-weight: bold; color: #1e293b; max-width: 100rpx; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.report-reason-list { display: flex; flex-direction: column; gap: 10rpx; margin-bottom: 10rpx; }
	.report-reason-radio-item { display: flex; align-items: center; gap: 10rpx; background: #f8fafc; padding: 12rpx 20rpx; border-radius: 16rpx; border: 1rpx solid #e2e8f0; }
	.report-reason-radio-item.selected { background: #fff1f2; border-color: #fca5a5; }
	.radio-circle { font-size: 24rpx; }
	.reason-txt { font-size: 22rpx; color: #334155; font-weight: bold; }
	.report-detail-input { background: #f8fafc; border: 1rpx solid #cbd5e1; border-radius: 18rpx; height: 64rpx; padding: 0 20rpx; font-size: 22rpx; color: #0f172a; margin-bottom: 24rpx; }
	.report-error { display: block; color: #ac2222; font-size: 24rpx; margin: 0 0 12rpx; }
	.btn-report-submit[disabled] { opacity: .55; }
	.report-modal-actions-row { display: flex; gap: 16rpx; }
	.btn-report-cancel { flex: 1; background: #f1f5f9; color: #64748b; font-size: 26rpx; font-weight: bold; height: 72rpx; line-height: 72rpx; border-radius: 36rpx; border: none; }
	.btn-report-submit { flex: 1.2; background: linear-gradient(135deg, #ef4444, #dc2626); color: #ffffff; font-size: 26rpx; font-weight: 900; height: 72rpx; line-height: 72rpx; border-radius: 36rpx; border: none; }

	.modal-mask { position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.65); display: flex; justify-content: center; align-items: center; z-index: 999; }
	.modal-card { width: 80%; max-width: 480px; max-height: 88vh; overflow-y: auto; background: #ffffff; color: #0f172a; border-radius: 32rpx; padding: 36rpx; box-sizing: border-box; }

	.custom-toast-container { pointer-events: none; position: fixed; top: 45%; left: 50%; transform: translate(-50%, -50%); display: flex; flex-direction: row; align-items: center; justify-content: center; gap: 12rpx; padding: 20rpx 44rpx; border-radius: 50rpx; z-index: 10000; backdrop-filter: blur(12px); animation: toastPopIn 0.35s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards; width: max-content; max-width: 85vw; box-sizing: border-box; }
	.custom-toast-icon { font-size: 36rpx; flex-shrink: 0; }
	.custom-toast-text { font-size: 28rpx; font-weight: 900; letter-spacing: 1rpx; white-space: nowrap; word-break: keep-all; flex-shrink: 0; }
	.toast-error { color: #a22620; background: #fff5f2; }
	.toast-success, .toast-save { background: rgba(255, 255, 255, 0.96); border: 2rpx solid #6ee7b7; color: #059669; box-shadow: 0 16rpx 40rpx rgba(0, 0, 0, 0.2); }
	@keyframes toastPopIn { 0% { opacity: 0; transform: translate(-50%, -40%) scale(0.7); } 100% { opacity: 1; transform: translate(-50%, -50%) scale(1); } }

	/* #ifdef H5 */
	/* PC 桌面 / 笔记本横屏（>= 768px）双栏专业画室模式：适配 125%/150%/175% DPI 笔记本与大屏显示器，零竖条、零缩放即一屏全显 */
	@media screen and (min-width: 768px) {
		.bg-mobile-only { display: none !important; }
		.bg-pc-only { display: block !important; }
		.bg-pc-only > div,
		.bg-pc-only img {
			background-size: cover !important;
			background-position: center center !important;
			object-fit: cover !important;
			transform: none;
		}
		.game-container {
			max-width: 1320px;
			width: 100%;
			margin: 0 auto;
			padding: 12px 24px 14px 24px !important;
			gap: 10px;
		}
		.game-main-workspace {
			display: grid;
			grid-template-columns: minmax(0, 1fr) minmax(260px, 340px);
			gap: 18px;
			align-items: stretch;
			padding-top: 4px;
		}
		.game-left-stage {
			min-height: 0;
			height: 100%;
			justify-content: flex-start;
		}
		.canvas-viewport-card {
			flex: 1;
			height: auto;
			min-height: 240px;
			margin: 0 0 10px 0;
			border-radius: 24px;
		}
		.drawer-toolbar-container {
			margin-bottom: 6px;
			border-radius: 18px;
			padding: 6px 14px;
		}
		.pc-shortcut-bar {
			display: flex;
			align-items: center;
			justify-content: center;
			gap: 10px;
			padding: 5px 12px;
			border-radius: 14px;
			background: rgba(15, 23, 42, 0.24);
			backdrop-filter: blur(8px);
		}
		.pc-shortcut-item,
		.pc-shortcut-dot {
			font-size: 12px;
			font-weight: 700;
			color: rgba(255, 255, 255, 0.9);
		}
		.game-right-sidebar {
			background: rgba(15, 23, 42, 0.32);
			backdrop-filter: blur(14px);
			border: 1.5px solid rgba(255, 255, 255, 0.32);
			border-radius: 24px;
			padding: 14px;
			gap: 10px;
			box-shadow: 0 16px 40px rgba(0, 0, 0, 0.14);
		}
		.players-dock-section {
			order: 1;
			padding-top: 16px;
			padding-bottom: 8px;
			border-bottom: 1px solid rgba(255, 255, 255, 0.18);
		}
		.player-avatar-row {
			display: grid;
			grid-template-columns: repeat(4, 1fr);
			gap: 12px 6px;
			padding: 0;
		}
		.player-avatar-row.is-compact-seats .seat-avatar-wrap,
		.player-avatar-row.is-compact-seats .seat-avatar-img {
			width: 44px;
			height: 44px;
		}
		.game-chat-feed-section {
			order: 2;
			background: rgba(15, 23, 42, 0.18);
			border-radius: 16px;
			padding: 10px 12px;
			margin-bottom: 0;
		}
		.chat-input-bar-wrap {
			order: 3;
			padding: 0;
		}
	}
	/* #endif */
</style>
