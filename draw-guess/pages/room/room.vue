<template>
	<view class="page-bg-shell" :class="{ 'is-relay-theme': roomInfo.gameMode === 'relay' }">
		<!-- 手机竖屏与电脑 16:9 横屏双背景图自适应（静态 src 以便 Vite 正确重写 /draw/static/ 路径） -->
		<template v-if="roomInfo.gameMode === 'relay'">
			<image class="page-fixed-bg-img bg-mobile-only" src="/static/bg_relay_prep.jpg" mode="aspectFill" />
			<image class="page-fixed-bg-img bg-pc-only" src="/static/bg_relay_prep_pc.jpg" mode="aspectFill" />
		</template>
		<template v-else>
			<image class="page-fixed-bg-img bg-mobile-only" src="/static/bg_room_prep.jpg" mode="aspectFill" />
			<image class="page-fixed-bg-img bg-pc-only" src="/static/bg_room_prep_pc.jpg" mode="aspectFill" />
		</template>
		<view class="room-container" :style="{ paddingTop: navTopPx + 'px' }">

		<!-- 1. 1:1 复刻官方顶栏 (动态刘海屏 + 微信胶囊安全区精准适配) -->
		<view class="room-top-nav" :style="navExtraStyle">
			<view class="nav-left-icons">
				<text class="nav-btn-icon" @click="handleGoBack">≡</text>
				<text class="nav-btn-icon" @click="showSettingsModal = true">⏰</text>
			</view>

			<view class="nav-center-title">
				<text class="room-game-title">{{ roomInfo.gameMode === 'relay' ? '🔗 绘画接龙' : '🎨 你画我猜' }}</text>
				<text class="room-code-sub">房号{{ roomInfo.roomCode || '同步中' }} · {{ players.length }}/{{ effectiveMaxPlayers }}人</text>
			</view>

			<view class="nav-right-icons" :style="capsuleRightStyle">
				<text class="nav-btn-icon" @click="showSettingsModal = true">⚙️</text>
			</view>
		</view>

		<!-- 2. 房间内实时聊天提示气泡条 -->
		<view v-if="roomChatLogs.length" class="room-chat-overlay">
			<view v-for="(c, idx) in roomChatLogs" :key="idx" class="room-chat-pill">
				<text class="rc-name">{{ c.fromName }}:</text>
				<text class="rc-msg">{{ c.message }}</text>
			</view>
		</view>

		<!-- 3. 中央核心区：左【邀请】右【准备】果冻大胶囊 -->
		<view class="room-center-hero-group">
			<view class="center-action-buttons">
				<button class="btn-jelly-hero btn-invite" :class="{ 'btn-invite-relay': roomInfo.gameMode === 'relay' }" @click="handleInvite">
					邀请
				</button>

				<button
					class="btn-jelly-hero btn-ready"
					:class="{ 'btn-is-ready': isMyReady, 'btn-ready-relay': roomInfo.gameMode === 'relay' && !isMyReady }"
					@click="toggleReady"
				>
					{{ readyBtnLabel }}
				</button>
			</view>

		</view>

		<!-- 4. 底部 2~8 动态横排麦位 + 最底端聊天 Bar -->
		<view class="bottom-players-section">
			<view class="player-avatar-row" :class="{ 'is-compact-seats': seatSlots.length > 6 }">
				<view
					v-for="(p, idx) in seatSlots"
					:key="p ? p.uid : 'empty-' + idx"
					class="player-seat-cell"
				>
					<template v-if="p">
						<view class="seat-avatar-wrap">
							<image class="seat-avatar-img" :src="p.avatarUrl || defaultAvatar" mode="aspectFill" />
							<view v-if="p.uid === currentUid && p.ready" class="seat-tag-badge ready-tag">已准备</view>
							<view v-else-if="p.uid === currentUid" class="seat-tag-badge my-tag">我</view>
							<view v-else-if="p.ready" class="seat-tag-badge ready-tag">已准备</view>
						</view>
						<text class="seat-player-nick">{{ p.uid === roomInfo.creatorId ? '房主 · ' : '' }}{{ p.userName }}</text>
					</template>
					<template v-else>
						<view class="empty-seat-clickable" @click="handleInvite">
							<view class="seat-avatar-wrap empty-wrap">
								<text class="plus-icon">+</text>
							</view>
							<text class="seat-player-nick empty-nick">邀请好友</text>
						</view>
					</template>
				</view>
			</view>

			<!-- 5. 最底端聊天 Bar -->
			<view class="chat-input-bar-wrap">
				<view class="chat-input-pill">
					<input
						class="bottom-chat-field"
						v-model="inputText"
						placeholder="请在此输入聊天内容"
						placeholder-style="color: #94a3b8;"
						@confirm="sendChatMessage"
					/>
				</view>
				<view class="emoji-btn-circle" @click="sendChatMessage">
					<text class="emoji-icon">🥳</text>
				</view>
			</view>
		</view>

		<!-- 6. 果冻 Custom Toast -->
		<view v-if="toastInfo.show" class="custom-toast-container" :class="'toast-' + toastInfo.type">
			<text class="custom-toast-icon">{{ toastInfo.icon }}</text>
			<text class="custom-toast-text">{{ toastInfo.text }}</text>
		</view>

		<!-- 7. 房间配置 Modal -->
		<view v-if="showSettingsModal" class="modal-mask">
			<view class="modal-card room-settings-card">
				<text class="modal-title">⚙️ 房间配置信息</text>
				<view class="modal-info-list">
					<view class="info-row-item">
						<text class="info-label">画室名称：</text>
						<text class="info-val">{{ roomInfo.roomName || '你画我猜房间' }}</text>
					</view>
					<view class="info-row-item">
						<text class="info-label">房间代码：</text>
						<text class="info-val highlight-val">{{ roomInfo.roomCode || '同步中' }}</text>
					</view>
					<view class="info-row-item">
						<text class="info-label">房间人数：</text>
						<text class="info-val">{{ roomInfo.maxPlayers || 6 }} 人房</text>
					</view>
					<view class="info-row-item">
						<text class="info-label">作画时长：</text>
						<text class="info-val">{{ roomInfo.roundTime || 60 }} 秒/轮</text>
					</view>
					<view class="info-row-item">
						<text class="info-label">词库组合：</text>
						<text class="info-val">{{ roomInfo.wordSummary || roomInfo.difficulty || '全词库随机' }}</text>
					</view>
					<view class="info-row-item">
						<text class="info-label">当前模式：</text>
						<text class="info-val highlight-val">{{ roomConnected ? '实时联机' : '等待连接' }}</text>
					</view>
				</view>
				<view class="modal-actions">
					<button class="btn-close-setting" @click="showSettingsModal = false">关闭</button>
				</view>
			</view>
		</view>

		</view>
		<RoomConnection :room-id="roomId" @availability="roomConnected = $event" />
	</view>
</template>

<script>
	import RoomConnection from '../../components/RoomConnection.vue';
	import { getRoomInfo, leaveRoom } from '../../api/room.js';
	import { getCachedUser } from '../../utils/request.js';
	import { getSafeNavMetrics } from '../../utils/safeArea.js';
	import gameSocket from '../../utils/websocket.js';


	export default {
		components: { RoomConnection },
		data() {
			const safe = getSafeNavMetrics();
			return {
				navTopPx: safe.navTopPx,
				capsulePaddingRightPx: safe.capsuleRightPx,
				roomId: '',
				roomConnected: false,
				roomInfo: {
					roomName: '你画我猜房间',
					roomCode: '',
					creatorId: '',
					maxPlayers: 6,
					roundTime: 60
				},
				currentUid: '',
				defaultAvatar: '/static/avatars/av_1.png',
				players: [],
				roomChatLogs: [],
				inputText: '',
				isMyReady: false,
				navigatingToGame: false,
				showSettingsModal: false,
				toastInfo: { show: false, type: 'success', icon: '✨', text: '', timer: null }
			};
		},
		computed: {
			effectiveMaxPlayers() {
				return Math.max(2, Math.min(8, Number(this.roomInfo.maxPlayers) || 6));
			},
			seatSlots() {
				const count = this.effectiveMaxPlayers;
				const slots = [];
				for (let i = 0; i < count; i++) {
					slots.push(this.players[i] || null);
				}
				return slots;
			},
			readyBtnLabel() {
				if (this.roomInfo.status === 'PLAYING') return '回到对局';
				if (!this.isMyReady) return '准备';
				if (this.players.length < 2) return '等待好友';
				return '已准备';
			},
			navExtraStyle() {
				return {};
			},
			capsuleRightStyle() {
				if (this.capsulePaddingRightPx > 0) {
					return { marginRight: `${this.capsulePaddingRightPx}px` };
				}
				return {};
			},
			inviteCode() {
				const code = String(this.roomInfo.roomCode || '').trim();
				return /^\d{6}$/.test(code) ? code : '';
			},
		},
		onLoad(options) {
			const me = getCachedUser();
			this.currentUid = me.uid || me.userId || 'u_me';
			this.measureCapsuleSafeGap();

			if (options) {
				if (options.roomId) this.roomId = decodeURIComponent(options.roomId);
				if (options.roomCode) this.roomInfo.roomCode = decodeURIComponent(options.roomCode);
				if (options.roomName) this.roomInfo.roomName = decodeURIComponent(options.roomName);
				if (options.maxPlayers) this.roomInfo.maxPlayers = Number(options.maxPlayers) || 6;
				if (options.roundTime) this.roomInfo.roundTime = Number(options.roundTime) || 60;
				if (options.gameMode) this.roomInfo.gameMode = decodeURIComponent(options.gameMode);
				if (options.wordSummary) this.roomInfo.wordSummary = decodeURIComponent(options.wordSummary);
			}

			this.players = [{
				uid: this.currentUid,
				userName: me.userName || '薄荷画师',
				avatarUrl: me.avatarUrl || this.defaultAvatar,
				ready: false
			}];

			this.bindSocketEvents();
			this.fetchRoomDetails();
			if (this.roomId) {
				if (gameSocket.getConnectionStatus().roomId === this.roomId) {
					const snapshot = gameSocket.getSnapshot().roomInfo;
					if (snapshot?.roomId === this.roomId) this.applyRoomSnapshot(snapshot);
				}
				gameSocket.connect(this.roomId, 'draw');
			}
		},
		onShow() {
			this.navigatingToGame = false;
		},
		onUnload() {
			this.unbindSocketEvents();
			if (!this.navigatingToGame) {
				if (this.roomId && !['closed', 'denied'].includes(gameSocket.getConnectionStatus().state)) leaveRoom(this.roomId).catch(() => {});
				gameSocket.close();
			}
		},
		methods: {
			measureCapsuleSafeGap() {
				const safe = getSafeNavMetrics();
				this.navTopPx = safe.navTopPx;
				this.capsulePaddingRightPx = safe.capsuleRightPx;
			},
			bindSocketEvents() {
				this._onRoomSync = (room) => {
					if (!room) return;
					this.receivedRoomSync = true;
					this.applyRoomSnapshot(room);
				};
				this._onChat = (msg) => {
					if (!msg || !msg.message) return;
					this.roomChatLogs.push({
						fromName: msg.fromName || '玩家',
						message: msg.message
					});
					if (this.roomChatLogs.length > 3) this.roomChatLogs.shift();
				};
				this._onGameStart = () => {
					this.jumpToGameDirectly('classic');
				};
				this._onRelayStart = state => {
					if (state?.stage !== 'RELAY_REVEAL') this.jumpToGameDirectly('relay');
				};
				this._onError = (errText) => {
					if (errText) this.showCustomToast(String(errText), '⚠️', 'success');
				};

				gameSocket.on('PLAYER_JOIN', this._onRoomSync);
				gameSocket.on('PLAYER_LEAVE', this._onRoomSync);
				gameSocket.on('PLAYER_READY', this._onRoomSync);
				gameSocket.on('CHAT', this._onChat);
				gameSocket.on('GAME_STATE', this._onGameStart);
				gameSocket.on('DRAW_STATE_SYNC', this._onGameStart);
				gameSocket.on('RELAY_STATE', this._onRelayStart);
				gameSocket.on('ERROR', this._onError);
			},
			unbindSocketEvents() {
				gameSocket.off('PLAYER_JOIN', this._onRoomSync);
				gameSocket.off('PLAYER_LEAVE', this._onRoomSync);
				gameSocket.off('PLAYER_READY', this._onRoomSync);
				gameSocket.off('CHAT', this._onChat);
				gameSocket.off('GAME_STATE', this._onGameStart);
				gameSocket.off('DRAW_STATE_SYNC', this._onGameStart);
				gameSocket.off('RELAY_STATE', this._onRelayStart);
				gameSocket.off('ERROR', this._onError);
			},
			applyRoomSnapshot(room) {
				this.roomInfo = { ...this.roomInfo, ...room };
				if (Array.isArray(room.players) && room.players.length > 0) {
					this.players = room.players;
					const mine = room.players.find(p => p.uid === this.currentUid);
					if (mine) this.isMyReady = Boolean(mine.ready);
				}
			},
			showCustomToast(text, icon = '✨', type = 'success') {
				if (this.toastInfo.timer) clearTimeout(this.toastInfo.timer);
				this.toastInfo = { show: true, type, icon, text, timer: null };
				this.toastInfo.timer = setTimeout(() => {
					this.toastInfo.show = false;
				}, 1800);
			},
			handleGoBack() {
				if (getCurrentPages().length < 2) return uni.reLaunch({ url: '/pages/index/index' });
				uni.navigateBack({
					fail: () => {
						uni.redirectTo({ url: '/pages/index/index' });
					}
				});
			},
			async fetchRoomDetails() {
				if (!this.roomId) return;
				try {
					const res = await getRoomInfo(this.roomId);
					// 等待期间的实时房间广播优先于较早发出的查询。
					if (res && res.roomCode && !this.receivedRoomSync) {
						this.applyRoomSnapshot(res);
					}
				} catch (err) {}
			},
			handleInvite() {
				const code = this.inviteCode;
				if (!code) return this.showCustomToast('正在同步房号，请稍候再邀请', '⏳', 'error');
				const modeLabel = this.roomInfo.gameMode === 'relay' ? '绘画接龙' : '你画我猜';
				let shareText = `快来和我玩【${modeLabel}】，房间号：${code}`;
				// #ifdef H5
				if (typeof window !== 'undefined' && window.location) {
					const basePrefix = window.location.pathname && window.location.pathname.startsWith('/draw') ? '/draw/' : '/';
					shareText = `${window.location.origin}${basePrefix}#/?joinCode=${code} （${modeLabel} · 房间号：${code}）`;
				}
				// #endif
				uni.setClipboardData({
					data: shareText,
					success: () => {
						this.showCustomToast(`房间口令 [${code}] 已复制`, '📋', 'success');
					},
					fail: () => {
						this.showCustomToast(`复制失败，请手动分享房号 ${code}`, '📋', 'error');
					}
				});
			},
			switchRoomMode(nextMode) {
				const target = nextMode === 'relay' ? 'relay' : 'classic';
				if ((this.roomInfo.gameMode || 'classic') === target) return;
				gameSocket.send({ type: 'CHANGE_ROOM_MODE', data: { gameMode: target } });
			},
			toggleReady() {
				if (!this.roomConnected) return;
				if (this.roomInfo.status === 'PLAYING') return this.jumpToGameDirectly();
				gameSocket.send({ type: 'PLAYER_READY', data: null });
			},
			jumpToGameDirectly(forceMode = '') {
				if (this.navigatingToGame) return;
				this.navigatingToGame = true;
				const mode = forceMode || this.roomInfo.gameMode || 'classic';
				const targetPage = mode === 'relay' ? '/pages/relay/relay' : '/pages/game/game';
				uni.redirectTo({
					url: `${targetPage}?roomId=${encodeURIComponent(this.roomId)}&roomCode=${encodeURIComponent(this.roomInfo.roomCode)}&roundTime=${this.roomInfo.roundTime || 60}`
				});
			},
			sendChatMessage() {
				const text = this.inputText.trim();
				if (!text) return;
				gameSocket.send({ type: 'CHAT', data: text });
				this.inputText = '';
			},
		}
	};
</script>

<style>
	.page-bg-shell {
		position: relative;
		min-height: 100vh;
	}

	.page-fixed-bg-img {
		position: fixed;
		top: 0;
		left: 0;
		width: 100vw;
		height: 100vh;
		z-index: 0;
		pointer-events: none;
	}
	.bg-pc-only { display: none; }
	.bg-mobile-only { display: block; }

	page {
		background-color: #dcfce7;
		min-height: 100vh;
		color: #ffffff;
		font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
	}

	.room-container {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		height: 100vh;
		padding: calc(env(safe-area-inset-top, 24px) + 20rpx) 20rpx 24rpx 20rpx;
		box-sizing: border-box;
		justify-content: space-between;
	}

	.room-top-nav {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 4rpx 10rpx;
	}

	.nav-left-icons, .nav-right-icons {
		display: flex;
		gap: 20rpx;
		align-items: center;
	}

	/* #ifdef MP-WEIXIN */
	.nav-right-icons {
		margin-right: 170rpx;
	}
	/* #endif */

	.nav-btn-icon {
		font-size: 52rpx;
		color: #ffffff;
		font-weight: bold;
		text-shadow: 0 2rpx 4rpx rgba(0, 0, 0, 0.2);
	}

	.nav-center-title {
		display: flex;
		flex-direction: column;
		align-items: center;
		background: rgba(15, 23, 42, 0.28);
		backdrop-filter: blur(8px);
		padding: 6rpx 26rpx;
		border-radius: 30rpx;
		border: 1rpx solid rgba(255, 255, 255, 0.35);
	}

	.room-game-title {
		font-size: 40rpx;
		font-weight: 900;
		color: #ffffff;
		letter-spacing: 1rpx;
		text-shadow: 0 2rpx 6rpx rgba(0, 0, 0, 0.2);
	}

	.room-code-sub {
		font-size: 24rpx;
		color: rgba(255, 255, 255, 0.92);
		margin-top: 1rpx;
	}

	.room-chat-overlay {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 8rpx;
		padding: 8rpx 12rpx;
	}

	.room-chat-pill {
		background: rgba(15, 23, 42, 0.45);
		backdrop-filter: blur(8px);
		border-radius: 24rpx;
		padding: 8rpx 20rpx;
		font-size: 24rpx;
		display: flex;
		gap: 8rpx;
	}

	.rc-name { color: #fde047; font-weight: 900; }
	.rc-msg { color: #ffffff; }

	.room-center-hero-group {
		flex: 1;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		align-items: center;
		padding-bottom: 84rpx;
		gap: 24rpx;
	}

	.center-action-buttons {
		display: flex;
		justify-content: center;
		gap: 28rpx;
		width: 100%;
		padding: 0 20rpx;
	}

	.btn-jelly-hero {
		width: 232rpx;
		height: 84rpx;
		line-height: 84rpx;
		border-radius: 42rpx;
		font-size: 28rpx;
		font-weight: 900;
		color: #ffffff;
		border: 3rpx solid rgba(255, 255, 255, 0.9);
		box-shadow: 0 8rpx 20rpx rgba(0, 0, 0, 0.14);
		margin: 0;
		letter-spacing: 2rpx;
	}

	.btn-invite {
		background: linear-gradient(180deg, #ffc83b 0%, #ff9800 100%);
		text-shadow: 0 2rpx 4rpx rgba(180, 83, 9, 0.5);
	}

	.btn-ready {
		background: linear-gradient(180deg, #ff7e5f 0%, #feb47b 100%);
		text-shadow: 0 2rpx 4rpx rgba(194, 65, 12, 0.5);
	}

	.btn-is-ready {
		background: linear-gradient(180deg, #10b981 0%, #059669 100%);
		text-shadow: 0 2rpx 4rpx rgba(4, 120, 87, 0.5);
	}

	.bottom-players-section {
		display: flex;
		flex-direction: column;
		gap: 12rpx;
		padding-bottom: 8rpx;
	}

	.player-avatar-row {
		display: flex;
		justify-content: space-around;
		align-items: center;
		padding: 0 10rpx;
	}

	.player-avatar-row.is-compact-seats {
		padding: 0 2rpx;
	}
	.player-avatar-row.is-compact-seats .seat-avatar-wrap,
	.player-avatar-row.is-compact-seats .seat-avatar-img {
		width: 68rpx;
		height: 68rpx;
	}
	.player-avatar-row.is-compact-seats .seat-player-nick {
		font-size: 18rpx;
		max-width: 78rpx;
	}

	.player-seat-cell {
		display: flex;
		flex-direction: column;
		align-items: center;
	}

	.seat-avatar-wrap {
		position: relative;
		width: 84rpx;
		height: 84rpx;
		margin-bottom: 6rpx;
	}

	.seat-avatar-img {
		width: 84rpx;
		height: 84rpx;
		border-radius: 50%;
		border: 3rpx solid #ffffff;
		box-shadow: 0 4rpx 10rpx rgba(0, 0, 0, 0.15);
	}

	.empty-wrap {
		background: rgba(255, 255, 255, 0.25);
		border-radius: 50%;
		display: flex;
		justify-content: center;
		align-items: center;
		border: 2rpx dashed rgba(255, 255, 255, 0.8);
	}

	.plus-icon { font-size: 40rpx; color: #ffffff; }

	.seat-tag-badge {
		position: absolute;
		bottom: -6rpx;
		left: 50%;
		transform: translateX(-50%);
		font-size: 16rpx;
		font-weight: 900;
		padding: 2rpx 10rpx;
		border-radius: 10rpx;
		white-space: nowrap;
		box-shadow: 0 2rpx 6rpx rgba(0, 0, 0, 0.2);
	}

	.ready-tag { background: #22c55e; color: #ffffff; }
	.my-tag { background: #f97316; color: #ffffff; }

	.seat-player-nick {
		font-size: 22rpx;
		font-weight: bold;
		color: #ffffff;
		max-width: 104rpx;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		text-shadow: 0 2rpx 4rpx rgba(0, 0, 0, 0.3);
	}

	.empty-nick { opacity: 0.7; }

	.chat-input-bar-wrap {
		display: flex;
		align-items: center;
		gap: 16rpx;
		padding: 0 10rpx;
	}

	.chat-input-pill {
		flex: 1;
		background: rgba(255, 255, 255, 0.85);
		border-radius: 40rpx;
		padding: 0 28rpx;
		backdrop-filter: blur(10px);
	}

	.bottom-chat-field { height: 68rpx; font-size: 26rpx; color: #1e293b; }

	.emoji-btn-circle {
		width: 68rpx;
		height: 68rpx;
		border-radius: 50%;
		background: rgba(255, 255, 255, 0.95);
		display: flex;
		align-items: center;
		justify-content: center;
		box-shadow: 0 4rpx 12rpx rgba(0, 0, 0, 0.15);
	}

	.emoji-icon { font-size: 38rpx; }

	.modal-mask { position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.65); display: flex; justify-content: center; align-items: center; z-index: 999; }
	.room-settings-card { width: 80%; background: #ffffff; color: #0f172a; border-radius: 36rpx; padding: 36rpx; }
	.modal-title { font-size: 32rpx; font-weight: 900; color: #0f172a; text-align: center; margin-bottom: 24rpx; display: block; }
	.modal-info-list { display: flex; flex-direction: column; gap: 16rpx; margin-bottom: 28rpx; }
	.info-row-item { display: flex; justify-content: space-between; font-size: 26rpx; }
	.info-label { color: #64748b; font-weight: bold; }
	.info-val { color: #0f172a; font-weight: 900; }
	.highlight-val { color: #10b981; }
	.btn-close-setting { width: 100%; background: #10b981; color: #ffffff; font-size: 28rpx; font-weight: 900; height: 72rpx; line-height: 72rpx; border-radius: 36rpx; border: none; }

	.empty-seat-clickable {
		cursor: pointer;
		display: flex;
		flex-direction: column;
		align-items: center;
	}

	.custom-toast-container { position: fixed; top: 45%; left: 50%; transform: translate(-50%, -50%); display: flex; flex-direction: row; align-items: center; justify-content: center; gap: 12rpx; padding: 20rpx 44rpx; border-radius: 50rpx; z-index: 10000; backdrop-filter: blur(12px); animation: toastPopIn 0.35s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards; width: max-content; max-width: 85vw; box-sizing: border-box; }
	.custom-toast-icon { font-size: 36rpx; flex-shrink: 0; }
	.custom-toast-text { font-size: 28rpx; font-weight: 900; letter-spacing: 1rpx; white-space: nowrap; word-break: keep-all; flex-shrink: 0; }
	.toast-success { background: rgba(255, 255, 255, 0.96); border: 2rpx solid #6ee7b7; color: #059669; box-shadow: 0 16rpx 40rpx rgba(0, 0, 0, 0.2); }
	@keyframes toastPopIn { 0% { opacity: 0; transform: translate(-50%, -40%) scale(0.7); } 100% { opacity: 1; transform: translate(-50%, -50%) scale(1); } }

	/* #ifdef H5 */
	@media screen and (min-width: 768px) {
		.page-bg-shell {
			background: linear-gradient(180deg, #98e3db 0%, #c6f2cd 58%, #dcf3b3 100%);
		}
		/* 电脑横屏切换为专属 16:9 扩展宽屏插画，全屏无裁切铺满 */
		.bg-mobile-only { display: none !important; }
		.bg-pc-only {
			display: block !important;
			width: 100vw !important;
			max-width: 100vw !important;
			height: 100vh !important;
			left: 0 !important;
			top: 0 !important;
			transform: none !important;
		}
		.bg-pc-only > div,
		.bg-pc-only img {
			background-size: cover !important;
			background-position: center center !important;
			object-fit: cover !important;
		}
		.room-container {
			max-width: 1240px;
			width: 100%;
			margin: 0 auto;
			padding: 16px 32px 18px 32px !important;
		}
		.room-center-hero-group {
			padding-bottom: 14px;
			gap: 10px;
		}
		.center-action-buttons {
			gap: 14px;
		}
		.btn-jelly-hero {
			width: 132px;
			height: 44px;
			line-height: 44px;
			border-radius: 22px;
			font-size: 16px;
			cursor: pointer;
			transition: transform 0.14s ease;
		}
		.btn-jelly-hero:hover {
			transform: translateY(-2px);
		}
		.modal-card {
			max-width: 520px;
			max-height: 86vh;
			overflow-y: auto;
		}
		.room-chat-overlay {
			max-width: 680px;
			margin: 0 auto;
			width: 100%;
		}
		.bottom-players-section {
			max-width: 860px;
			width: 100%;
			margin: 0 auto;
			gap: 12px;
		}
		.player-avatar-row {
			background: rgba(15, 23, 42, 0.24);
			backdrop-filter: blur(10px);
			border: 1px solid rgba(255, 255, 255, 0.35);
			border-radius: 24px;
			padding: 12px 18px;
		}
		.player-avatar-row.is-compact-seats .seat-avatar-wrap,
		.player-avatar-row.is-compact-seats .seat-avatar-img {
			width: 54px;
			height: 54px;
		}
		.chat-input-bar-wrap {
			max-width: 680px;
			width: 100%;
			margin: 0 auto;
		}
	}
	/* #endif */

	/* 会玩同款：画猜接龙主题按键配色 */
	.is-relay-theme {
		background: linear-gradient(180deg, #8495ee 0%, #a8b9fa 100%);
	}
	.btn-invite-relay {
		background: linear-gradient(135deg, #60a5fa, #3b82f6) !important;
		border-color: rgba(255, 255, 255, 0.78) !important;
		box-shadow: 0 8px 18px rgba(37, 99, 235, 0.32) !important;
	}
	.btn-ready-relay {
		background: linear-gradient(135deg, #fbbf24, #f97316) !important;
		border-color: rgba(255, 255, 255, 0.78) !important;
		box-shadow: 0 8px 18px rgba(234, 88, 12, 0.34) !important;
	}
</style>
