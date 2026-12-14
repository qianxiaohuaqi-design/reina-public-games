<template>
	<view class="page-bg-shell">
		<!-- 微信小程序与 Web 通用 100% 高保真背景图加载节点 -->
		<image class="page-fixed-bg-img" src="/static/bg_lobby.jpg" mode="aspectFill" />
		<view class="lobby-container" :style="{ paddingTop: navTopPx + 'px' }">

		<!-- 1. 顶栏 Logo + 实时联机状态徽标 -->
		<view class="top-header-bar-left" :style="capsuleRightStyle">
			<image class="app-logo-img-left" src="/static/btn_logo.png" mode="aspectFit" />
			<view class="top-header-right-pills">
				<!-- #ifdef H5 -->
				<view class="hub-back-pill" @click="goToPlayHub">
					<text class="hub-back-text">🏠 游戏大厅</text>
				</view>
				<!-- #endif -->
				<view class="conn-status-pill" :class="connMode === 'online' ? 'is-online' : 'is-offline'">
					<text class="conn-dot">{{ connMode === 'online' ? '🟢' : '🟡' }}</text>
					<text class="conn-text">{{ connMode === 'online' ? '实时联机' : '连接失败' }}</text>
				</view>
			</view>
		</view>

		<!-- 主体双端响应式栅格（移动端单列垂直流 / PC 桌面 >=960px 左右双栏画室大厅） -->
		<view class="lobby-main-grid">
			<view class="lobby-col-left">
				<!-- 2. 个人卡片（零门槛随机萌系昵称秒进，支持一键改名换头像） -->
				<view class="user-profile-card-vertical">
					<view class="profile-top-row" @click="openProfileModal">
						<view class="avatar-ring">
							<image class="avatar-img-circle" :src="userInfo.avatarUrl || '/static/avatars/av_1.png'" mode="aspectFill" />
						</view>
						<view class="user-meta">
							<text class="user-nickname">{{ userInfo.userName || '薄荷画师' }}</text>
							<view class="user-sub-badges">
								<text class="level-badge">Lv.{{ userInfo.level || 1 }}</text>
								<text class="edit-nick-tip">✏️ 改昵称</text>
							</view>
						</view>
					</view>

					<view class="profile-bottom-actions-row">
						<image class="action-btn-gallery" src="/static/btn_my_gallery.png" mode="aspectFit" @click="navToGallery" />
						<image class="action-btn-leaderboard" src="/static/btn_leaderboard.png" mode="aspectFit" @click="navToRanking" />
					</view>
				</view>

				<!-- 3. 双英雄入口（100% 原始比例防形变） -->
				<view class="hero-double-grid">
					<image class="hero-btn-image" src="/static/sprite_2.png" mode="widthFix" @click="enterRandomRoom" />
					<image class="hero-btn-image" src="/static/sprite_3.png" mode="widthFix" @click="openCreateRoomModal" />
				</view>

				<!-- 4. 晶莹搜房 Bar -->
				<view class="search-room-bar">
					<image class="search-icon-img" src="/static/icon_search.png" mode="aspectFit" />
					<input
						class="search-bar-input"
						v-model="inputRoomCode"
						placeholder="输入 6 位房间号搜房..."
						type="number"
						maxlength="6"
						@confirm="handleJoinByCode"
					/>
					<button class="btn-search-go" @click="handleJoinByCode">进入</button>
				</view>
			</view>

			<view class="lobby-col-right">
				<!-- 5. 推荐房间大厅（实时拉取服务端公开房间，支持双窗互见） -->
				<view class="public-rooms-section">
					<view class="section-header">
						<view class="header-title-wrap">
							<text class="title-dot">🟢</text>
							<text class="section-title">推荐房间大厅</text>
						</view>
						<button class="pill-refresh-btn" @click="handleRefreshRooms">
							<text class="refresh-icon-circle" :class="{ 'spin-anim': isRefreshing }">↻</text>
							<text class="refresh-btn-text">刷新列表</text>
						</button>
					</view>

					<view v-if="publicRooms.length" class="room-cards-grid">
						<view v-for="room in publicRooms" :key="room.roomId" class="room-card-item">
							<view class="room-info-left">
								<image class="key-icon-img" src="/static/icon_key.png" mode="aspectFit" />
								<view class="room-meta-col">
									<view class="room-code-line">
										<text class="room-code-text">房号: {{ room.roomCode }}</text>
										<text class="room-mode-chip" :class="room.gameMode === 'relay' ? 'mode-relay' : 'mode-classic'">
											{{ room.gameMode === 'relay' ? '🔗 接龙' : '🎨 经典' }}
										</text>
									</view>
									<text class="room-name-sub">{{ room.roomName || '你画我猜画室' }}</text>
								</view>
							</view>
							<view class="room-action-right">
								<text class="player-count-tag">👥 {{ room.currentPlayers || room.playerCount || 1 }}/{{ room.maxPlayers || 6 }}</text>
								<image class="enter-btn-img" src="/static/btn_enter.png" mode="aspectFit" @click="joinRoomByObj(room)" />
							</view>
						</view>
					</view>
					<view v-else class="empty-rooms-box">
						<text class="empty-rooms-tip">当前暂无公开房间，点上方「快捷建房」当房主吧 ✨</text>
					</view>
				</view>

				<!-- 6. 大厅频道 -->
				<view class="channel-section-card">
					<view class="channel-header-bar">
						<text class="channel-icon">💬</text>
						<text class="channel-title">开局小贴士</text>
					</view>
					<view class="channel-msg-list">
						<view v-for="(msg, idx) in channelMessages" :key="idx" class="channel-msg-item">
							<image class="channel-avatar" :src="msg.avatar" />
							<view class="channel-msg-content">
								<text class="channel-username">{{ msg.userName }}:</text>
								<text class="channel-text">{{ msg.text }}</text>
							</view>
						</view>
					</view>
				</view>
			</view>
		</view>

		<!-- 7. 【🏠 创建房间参数配置 Modal】 -->
		<view v-if="showCreateModal" class="modal-mask" @click.self="showCreateModal = false">
			<view class="modal-card create-room-modal-card">
				<text class="modal-create-title">🏠 创建画室参数设置</text>

				<view class="modal-scroll-body">
				<view class="form-item-group">
					<text class="form-label">游戏模式：</text>
					<view class="mode-picker-row">
						<view
							class="mode-card-chip"
							:class="{ selected: createForm.gameMode === 'classic' }"
							@click="selectCreateMode('classic')"
						>
							<text class="mode-card-title">🎨 经典你画我猜</text>
							<text class="mode-card-desc">1人画 · 全员实时抢猜</text>
						</view>
						<view
							class="mode-card-chip"
							:class="{ selected: createForm.gameMode === 'relay' }"
							@click="selectCreateMode('relay')"
						>
							<text class="mode-card-title">🔗 绘画接龙</text>
							<text class="mode-card-desc">传画本接力 · 爆笑复盘</text>
						</view>
					</view>
				</view>

				<view class="form-item-group">
					<text class="form-label">房间名称：</text>
					<input
						class="form-input-text"
						v-model="createForm.roomName"
						placeholder="请输入房间名..."
					/>
				</view>

				<view class="form-item-group">
					<text class="form-label">房间号：</text>
					<view class="room-code-badge-wrap">
						<text class="code-badge-txt">{{ createForm.roomCode }}</text>
						<text class="code-refresh-btn" @click="generateNewRoomCode">↻ 换一个</text>
					</view>
				</view>

				<view class="form-item-group">
					<text class="form-label">玩家人数（2~8 任意人数）：</text>
					<view class="options-grid-7">
						<view
							v-for="pCount in [2, 3, 4, 5, 6, 7, 8]"
							:key="pCount"
							class="option-pill-chip compact-chip"
							:class="{ selected: createForm.maxPlayers === pCount }"
							@click="createForm.maxPlayers = pCount"
						>
							{{ pCount }}人
						</view>
					</view>
				</view>

				<view class="form-item-group">
					<text class="form-label">公开属性：</text>
					<view class="options-row">
						<view
							class="option-pill-chip"
							:class="{ selected: createForm.isPublic }"
							@click="createForm.isPublic = true"
						>
							🌐 大厅公开
						</view>
						<view
							class="option-pill-chip"
							:class="{ selected: !createForm.isPublic }"
							@click="createForm.isPublic = false"
						>
							🔒 凭房号进
						</view>
					</view>
				</view>

				<view class="form-item-group">
					<text class="form-label">作画时长：</text>
					<view class="options-row">
						<view
							v-for="tSec in [45, 60, 90]"
							:key="tSec"
							class="option-pill-chip"
							:class="{ selected: createForm.roundTime === tSec }"
							@click="createForm.roundTime = tSec"
						>
							{{ tSec }}秒
						</view>
					</view>
				</view>

				<view class="form-item-group">
					<view class="wb-header-row">
						<text class="form-label">词库自由组合（支持多选）：</text>
						<view class="wb-quick-pills">
							<text class="wb-q-pill" @click="applyWordPreset('default')">🎯 推荐</text>
							<text class="wb-q-pill" @click="applyWordPreset('all')">🎲 全选</text>
							<text class="wb-q-pill" @click="applyWordPreset('clear')">清空</text>
						</view>
					</view>

					<view class="wb-summary-bar">
						<text class="wb-sum-txt">{{ wordSelectionSummary.label }}</text>
						<text class="wb-sum-cnt">{{ createForm.selectedSubIds.length }}/{{ allSubCount }}小类</text>
					</view>

					<view class="wb-group-list">
						<view
							v-for="grp in wordTaxonomy"
							:key="grp.id"
							class="wb-group-card"
							:class="'state-' + getGroupCheckState(grp)"
						>
							<view class="wb-group-head">
								<view class="wb-group-check-area" @click="togglePrimaryGroup(grp)">
									<view class="wb-checkbox" :class="'cb-' + getGroupCheckState(grp)">
										<text class="wb-cb-ico">
											{{ getGroupCheckState(grp) === 'all' ? '✓' : (getGroupCheckState(grp) === 'partial' ? '−' : '') }}
										</text>
									</view>
									<text class="wb-grp-icon">{{ grp.icon }}</text>
									<text class="wb-grp-name">{{ grp.name }}</text>
									<text class="wb-grp-count">({{ getGroupSelectedCount(grp) }}/{{ grp.children.length }} · {{ grp.count }}题)</text>
								</view>
								<view class="wb-expand-btn" @click="toggleGroupExpand(grp.id)">
									<text class="wb-expand-txt">{{ expandedGroups[grp.id] ? '收起 ▴' : '展开小类 ▾' }}</text>
								</view>
							</view>

							<view v-if="expandedGroups[grp.id]" class="wb-sub-grid">
								<view
									v-for="sub in grp.children"
									:key="sub.id"
									class="wb-sub-chip"
									:class="{ selected: isSubSelected(sub.id) }"
									@click="toggleSubCategory(sub.id)"
								>
									<text class="wb-sub-name">{{ sub.name }}</text>
									<text class="wb-sub-cnt">{{ sub.count }}</text>
								</view>
							</view>
						</view>
					</view>
				</view>
				</view>

				<view class="create-modal-actions">
					<button class="btn-modal-cancel" @click="showCreateModal = false">取消</button>
					<button class="btn-modal-confirm" :disabled="creatingRoom" @click="confirmCreateRoom()">{{ creatingRoom ? '正在创建…' : '确认创建并进入' }}</button>
				</view>
			</view>
		</view>

		<!-- 8. 轻量修改昵称与头像 Modal -->
		<view v-if="showProfileModal" class="modal-mask">
			<view class="modal-card create-room-modal-card">
				<text class="modal-create-title">✨ 自定义画手名片</text>
				<view class="form-item-group">
					<text class="form-label">我的昵称：</text>
					<input
						class="form-input-text"
						v-model="profileForm.userName"
						maxlength="12"
						placeholder="输入你的萌系昵称..."
					/>
				</view>
				<view class="form-item-group">
					<text class="form-label">选择头像：</text>
					<view class="avatar-picker-grid">
						<view
							v-for="(av, idx) in avatarChoices"
							:key="idx"
							class="avatar-choice-item"
							:class="{ selected: profileForm.avatarUrl === av }"
							@click="profileForm.avatarUrl = av"
						>
							<image class="avatar-choice-img" :src="av" mode="aspectFill" />
						</view>
					</view>
				</view>
				<view class="create-modal-actions">
					<button class="btn-modal-cancel" @click="showProfileModal = false">取消</button>
					<button class="btn-modal-confirm" @click="saveProfileChanges">保存名片</button>
				</view>
			</view>
		</view>

		<!-- 9. 果冻 Custom Toast -->
		<view v-if="toastInfo.show" class="custom-toast-container" :class="'toast-' + toastInfo.type">
			<text class="custom-toast-icon">{{ toastInfo.icon }}</text>
			<text class="custom-toast-text">{{ toastInfo.text }}</text>
		</view>
		</view>
	</view>
</template>

<script>
	import gameSocket from '../../utils/websocket.js';
	import { createRoom, joinRoom, getPublicRooms, leaveRoom } from '../../api/room.js';
	import { getGameUserInfo, updateUserProfile } from '../../api/user.js';
	import { getConnectionMode, getCachedUser, prepareLobbyIdentity, writeSessionValue } from '../../utils/request.js';
	import { getSafeNavMetrics } from '../../utils/safeArea.js';
	import {
		WORD_TAXONOMY,
		ALL_SUBCATEGORY_IDS,
		getDefaultSelectedSubIds,
		summarizeWordSelection
	} from '../../utils/wordTaxonomy.js';

	export default {
		data() {
			const safe = getSafeNavMetrics();
			return {
				navTopPx: safe.navTopPx,
				capsuleRightPx: safe.capsuleRightPx,
				connMode: 'online',
				isRefreshing: false,
				creatingRoom: false,
				userInfo: getCachedUser(),
				publicRooms: [],
				channelMessages: [
					{ avatar: '/static/avatars/av_3.png', userName: '邀请好友', text: '创建房间后，点击邀请或空座位，把链接发给好友。支持 2 至 8 人一起玩。' },
					{ avatar: '/static/avatars/av_4.png', userName: '绘画接龙', text: '看词作画，再看画猜词。最后一起揭晓每一步，看看谁把题目带跑了！' },
					{ avatar: '/static/avatars/av_2.png', userName: '作品收藏', text: '在接龙复盘中收藏喜欢的画作，随时到「我的作品集」回放。' }
				],
				inputRoomCode: '',

				showCreateModal: false,
				wordTaxonomy: WORD_TAXONOMY,
				allSubCount: ALL_SUBCATEGORY_IDS.length,
				expandedGroups: { '基础事物': true, '趣味绘画接龙': false },
				createForm: {
					gameMode: 'classic',
					roomName: '',
					roomCode: '384240',
					maxPlayers: 6,
					isPublic: true,
					roundTime: 60,
					selectedSubIds: getDefaultSelectedSubIds('classic')
				},

				showProfileModal: false,
				avatarChoices: [
					'/static/avatars/av_1.png',
					'/static/avatars/av_2.png',
					'/static/avatars/av_3.png',
					'/static/avatars/av_4.png',
					'/static/avatars/av_5.png',
					'/static/avatars/av_6.png'
				],
				profileForm: {
					userName: '',
					avatarUrl: '/static/avatars/av_1.png'
				},

				toastInfo: {
					show: false,
					type: 'success',
					icon: '✨',
					text: '',
					timer: null
				}
			};
		},
		computed: {
			capsuleRightStyle() {
				return this.capsuleRightPx > 0 ? { paddingRight: this.capsuleRightPx + 'px' } : {};
			},
			wordSelectionSummary() {
				if (!this.createForm.selectedSubIds || !this.createForm.selectedSubIds.length) {
					return { label: '尚未选择分类（请至少勾选 1 项）', totalWords: 0, selectedSubCount: 0 };
				}
				return summarizeWordSelection(this.createForm.selectedSubIds);
			}
		},
		onLoad(options) {
			this.initLobby(options);
		},
		onShow() {
			// 浏览器后退不会触发游戏里的离开按钮。只在真正回到大厅时释放连接，刷新对局仍可重连。
			const link = gameSocket.getConnectionStatus();
			if (link.roomId) {
				gameSocket.close();
				if (link.state !== 'denied') leaveRoom(link.roomId).catch(() => {});
			}
			this.fetchUserInfo();
			this.fetchPublicRoomList(true);
		},
		methods: {
			async initLobby(options) {
				await this.fetchUserInfo();
				await this.fetchPublicRoomList(true);
				// 支持带分享邀请参数 ?joinCode=123456 直达房间
				if (options && options.joinCode) {
					this.inputRoomCode = String(options.joinCode).slice(0, 6);
					this.handleJoinByCode();
				}
			},
			showCustomToast(text, icon = '✨', type = 'success') {
				if (this.toastInfo.timer) clearTimeout(this.toastInfo.timer);
				this.toastInfo = { show: true, type, icon, text, timer: null };
				this.toastInfo.timer = setTimeout(() => {
					this.toastInfo.show = false;
				}, 1800);
			},
			navToRanking() {
				uni.navigateTo({ url: '/pages/ranking/ranking' });
			},
			navToGallery() {
				uni.navigateTo({ url: '/pages/gallery/gallery' });
			},
			async fetchUserInfo() {
				try {
					await prepareLobbyIdentity();
					const res = await getGameUserInfo();
					if (res && res.userName) {
						this.userInfo = res;
						writeSessionValue('current_user', res);
					}
				} catch (err) {}
				this.connMode = getConnectionMode();
			},
			async fetchPublicRoomList(silent = false) {
				try {
					const list = await getPublicRooms('draw', 1, 10);
					if (Array.isArray(list)) {
						this.publicRooms = list;
					}
				} catch (err) {
					this.connMode = 'offline';
					if (!silent) this.showCustomToast('刷新失败，请稍后重试', '⚠️', 'error');
					return false;
				}
				this.connMode = getConnectionMode();
				if (!silent) {
					this.showCustomToast(
						this.publicRooms.length ? `已刷新 ${this.publicRooms.length} 个活跃画室` : '暂无公开房间，快去建一个吧',
						'✨',
						'success'
					);
				}
				return true;
			},
			openProfileModal() {
				this.profileForm = {
					userName: this.userInfo.userName || '',
					avatarUrl: this.userInfo.avatarUrl || '/static/avatars/av_1.png'
				};
				this.showProfileModal = true;
			},
			async saveProfileChanges() {
				const clean = this.profileForm.userName.trim();
				if (!clean) {
					this.showCustomToast('昵称不能为空哦', '⚠️', 'success');
					return;
				}
				try {
					const updated = await updateUserProfile({
						userName: clean,
						avatarUrl: this.profileForm.avatarUrl
					});
					if (updated) {
						this.userInfo = { ...this.userInfo, ...updated };
						writeSessionValue('current_user', this.userInfo);
						writeSessionValue('auth_bound_hub_nick', clean);
						// #ifdef H5
						try {
							if (typeof window !== 'undefined' && window.localStorage) {
								const raw = window.localStorage.getItem('reina_public_hub_v1');
								if (raw) {
									const hub = JSON.parse(raw);
									if (hub?.auth?.username && updated.uid === 'hub_' + String(hub.auth.username).toLowerCase()) {
										hub.auth = { ...(hub.auth || {}), nickname: clean };
										window.localStorage.setItem('reina_public_hub_v1', JSON.stringify(hub));
									}
								}
							}
						} catch (e) {}
						// #endif
					}
					this.showProfileModal = false;
					this.showCustomToast(`你好，${clean}！名片已更新`, '🎨', 'success');
				} catch (err) {
					this.showCustomToast(err.message || '更新失败', '⚠️', 'success');
				}
			},
			selectCreateMode(mode) {
				this.createForm.gameMode = mode === 'relay' ? 'relay' : 'classic';
				this.createForm.selectedSubIds = getDefaultSelectedSubIds(this.createForm.gameMode);
				if (this.createForm.gameMode === 'relay') {
					this.expandedGroups = { '趣味绘画接龙': true };
				} else {
					this.expandedGroups = { '基础事物': true };
				}
			},
			isSubSelected(subId) {
				return (this.createForm.selectedSubIds || []).includes(subId);
			},
			getGroupSelectedCount(grp) {
				const set = new Set(this.createForm.selectedSubIds || []);
				return (grp.children || []).filter(c => set.has(c.id)).length;
			},
			getGroupCheckState(grp) {
				const total = (grp.children || []).length;
				const cnt = this.getGroupSelectedCount(grp);
				if (cnt === 0) return 'none';
				if (cnt >= total) return 'all';
				return 'partial';
			},
			toggleGroupExpand(grpId) {
				this.$set(this.expandedGroups, grpId, !this.expandedGroups[grpId]);
			},
			togglePrimaryGroup(grp) {
				const childIds = (grp.children || []).map(c => c.id);
				const state = this.getGroupCheckState(grp);
				const set = new Set(this.createForm.selectedSubIds || []);
				if (state === 'all') {
					childIds.forEach(id => set.delete(id));
				} else {
					childIds.forEach(id => set.add(id));
				}
				this.createForm.selectedSubIds = Array.from(set);
			},
			toggleSubCategory(subId) {
				const set = new Set(this.createForm.selectedSubIds || []);
				if (set.has(subId)) set.delete(subId);
				else set.add(subId);
				this.createForm.selectedSubIds = Array.from(set);
			},
			applyWordPreset(preset) {
				if (preset === 'all') {
					this.createForm.selectedSubIds = ALL_SUBCATEGORY_IDS.slice();
				} else if (preset === 'clear') {
					this.createForm.selectedSubIds = [];
				} else {
					this.createForm.selectedSubIds = getDefaultSelectedSubIds(this.createForm.gameMode);
				}
			},
			buildCompactCategoryPayload(form) {
				const ids = form.selectedSubIds || [];
				if (!ids.length || ids.length >= ALL_SUBCATEGORY_IDS.length) {
					return { difficulty: '随机', wordCategories: [] };
				}
				// 若某一级大类全选，压缩传一级大类名；否则传具体「一级/二级」
				const set = new Set(ids);
				const tokens = [];
				for (const g of this.wordTaxonomy) {
					const matched = g.children.filter(c => set.has(c.id));
					if (!matched.length) continue;
					if (matched.length === g.children.length) tokens.push(g.id);
					else matched.forEach(c => tokens.push(c.id));
				}
				return { difficulty: tokens.join(','), wordCategories: tokens };
			},
			openCreateRoomModal() {
				this.generateNewRoomCode();
				this.createForm.roomName = `${this.userInfo.userName || '薄荷画师'}的开心画室`;
				this.showCreateModal = true;
			},
			generateNewRoomCode() {
				this.createForm.roomCode = Math.floor(100000 + Math.random() * 900000).toString();
			},
			async confirmCreateRoom(form = this.createForm) {
				if (this.creatingRoom) return;
				if (!form.roomName.trim()) {
					this.showCustomToast('房间名称不能为空', '⚠️', 'success');
					return;
				}
				if (!form.selectedSubIds || !form.selectedSubIds.length) {
					this.showCustomToast('请至少勾选 1 个词库分类哦', '📚', 'success');
					return;
				}

				this.creatingRoom = true;
				this.showCustomToast('正在创建画室...', '🏠', 'success');

				try {
					const catPayload = this.buildCompactCategoryPayload(form);
					const room = await createRoom({
						gameCode: 'draw',
						gameMode: form.gameMode,
						roomName: form.roomName.trim(),
						roomCode: form.roomCode,
						maxPlayers: form.maxPlayers,
						roundTime: form.roundTime,
						difficulty: catPayload.difficulty,
						wordCategories: catPayload.wordCategories,
						isPublic: form.isPublic
					});
					if (!room?.roomId || !room.roomCode) throw new Error('未收到房间信息，请重试');
					this.showCreateModal = false;
					const roomId = room.roomId;
					const roomCode = (room && room.roomCode) || form.roomCode;
					const gameMode = (room && room.gameMode) || form.gameMode || 'classic';
					const wordSummary = summarizeWordSelection(form.selectedSubIds).label;
					const queryStr = `roomId=${encodeURIComponent(roomId)}&roomCode=${encodeURIComponent(roomCode)}&roomName=${encodeURIComponent(form.roomName.trim())}&maxPlayers=${form.maxPlayers}&isPublic=${form.isPublic}&roundTime=${form.roundTime}&gameMode=${encodeURIComponent(gameMode)}&wordSummary=${encodeURIComponent(wordSummary)}`;
					uni.navigateTo({ url: `/pages/room/room?${queryStr}` });
				} catch (err) {
					this.showCustomToast(err.message || '创建失败，请重试', '⚠️', 'error');
				} finally {
					this.creatingRoom = false;
				}
			},
			async handleJoinByCode() {
				const code = this.inputRoomCode.trim();
				if (!code || code.length < 6) {
					this.showCustomToast('请输入完整的 6 位房间号', '💡', 'success');
					return;
				}
				try {
					const room = await joinRoom(code);
					if (!room?.roomId) throw new Error('未收到有效房间信息');
					const roomId = room.roomId;
					const roomName = (room && room.roomName) || '你画我猜画室';
					this.showCustomToast(`已找到房间 [${code}]，进入准备大厅...`, '🔍', 'success');
					setTimeout(() => {
						uni.navigateTo({
							url: `/pages/room/room?roomId=${encodeURIComponent(roomId)}&roomCode=${encodeURIComponent(code)}&roomName=${encodeURIComponent(roomName)}`
						});
					}, 260);
				} catch (err) {
					this.showCustomToast(err.message || '未找到该房间号', '❌', 'success');
				}
			},
			async handleRefreshRooms() {
				if (this.isRefreshing) return;
				this.isRefreshing = true;
				await this.fetchPublicRoomList(false);
				setTimeout(() => {
					this.isRefreshing = false;
				}, 350);
			},
			async enterRandomRoom() {
				// 优先加入当前等待中的活跃公开房间，若无则秒建一间新画室开局
				if (!(await this.fetchPublicRoomList(true))) {
					return this.showCustomToast('暂时无法匹配，请稍后重试', '⚠️', 'error');
				}
				const waiting = this.publicRooms.find(r => r.status === 'WAITING' && (r.currentPlayers || r.playerCount || 0) < (r.maxPlayers || 6));
				if (waiting) {
					this.joinRoomByObj(waiting);
					return;
				}
				return this.confirmCreateRoom({
					gameMode: 'classic',
					roomName: (this.userInfo.userName || '薄荷画师') + '的极速画室',
					roomCode: Math.floor(100000 + Math.random() * 900000).toString(),
					maxPlayers: 6, isPublic: true, roundTime: 60,
					selectedSubIds: getDefaultSelectedSubIds('classic')
				});
			},
			async joinRoomByObj(room) {
				if (!room) return;
				try {
					const joined = room.roomCode ? await joinRoom(room.roomCode) : room;
					if (!joined?.roomId) throw new Error('未收到有效房间信息');
					const roomId = joined.roomId;
					const roomCode = (joined && joined.roomCode) || room.roomCode;
					const roomName = (joined && joined.roomName) || room.roomName || '你画我猜画室';
					uni.navigateTo({
						url: `/pages/room/room?roomId=${encodeURIComponent(roomId)}&roomCode=${encodeURIComponent(roomCode)}&roomName=${encodeURIComponent(roomName)}`
					});
				} catch (err) {
					this.showCustomToast(err.message || '房间已满或已解散', '⚠️', 'success');
					this.fetchPublicRoomList(true);
				}
			},
			goToPlayHub() {
				// #ifdef H5
				if (typeof window !== 'undefined') {
					window.location.href = '/';
				}
				// #endif
			}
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

	page {
		background-color: #dcfce7;
		min-height: 100vh;
		font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
	}

	.lobby-container {
		position: relative;
		z-index: 1;
		padding: calc(env(safe-area-inset-top, 20px) + 20rpx) 28rpx 40rpx 28rpx;
		display: flex;
		flex-direction: column;
		gap: 20rpx;
	}

	/* 1. 顶栏 Logo 与在线状态徽标 */
	.top-header-bar-left {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 10rpx 0 6rpx 0;
	}

	/* #ifdef MP-WEIXIN */
	.top-header-bar-left {
		padding-right: 170rpx;
	}
	/* #endif */

	.app-logo-img-left {
		height: 86rpx;
		width: 320rpx;
	}

	.top-header-right-pills {
		display: flex;
		align-items: center;
		gap: 10rpx;
	}

	.hub-back-pill {
		display: flex;
		align-items: center;
		padding: 6rpx 16rpx;
		border-radius: 28rpx;
		background: rgba(255, 250, 242, 0.92);
		border: 1.5rpx solid #e6c6a8;
		box-shadow: 0 4rpx 12rpx rgba(180, 100, 50, 0.12);
		cursor: pointer;
	}

	.hub-back-text {
		font-size: 20rpx;
		font-weight: 900;
		color: #9a4a24;
	}

	.conn-status-pill {
		display: flex;
		align-items: center;
		gap: 6rpx;
		padding: 6rpx 16rpx;
		border-radius: 28rpx;
		background: rgba(255, 255, 255, 0.88);
		border: 1.5rpx solid #a7f3d0;
		box-shadow: 0 4rpx 12rpx rgba(16, 185, 129, 0.12);
	}
	.conn-status-pill.is-offline {
		border-color: #fde68a;
	}
	.conn-dot { font-size: 16rpx; }
	.conn-text { font-size: 20rpx; font-weight: 900; color: #047857; }

	/* 2. 个人卡片 */
	.user-profile-card-vertical {
		background: rgba(255, 255, 255, 0.88);
		backdrop-filter: blur(12px);
		border-radius: 36rpx;
		padding: 24rpx 28rpx;
		box-shadow: 0 12rpx 30rpx rgba(16, 185, 129, 0.08);
		border: 2rpx solid #ffffff;
		display: flex;
		flex-direction: column;
		gap: 20rpx;
	}

	.profile-top-row {
		display: flex;
		align-items: center;
		gap: 18rpx;
	}

	.avatar-ring {
		width: 84rpx;
		height: 84rpx;
		border-radius: 50%;
		background: #d1fae5;
		display: flex;
		align-items: center;
		justify-content: center;
		border: 3rpx solid #10b981;
		overflow: hidden;
		flex-shrink: 0;
	}

	.avatar-img-circle {
		width: 100%;
		height: 100%;
	}

	.user-meta {
		display: flex;
		flex-direction: column;
		gap: 6rpx;
		flex: 1;
	}

	.user-nickname { font-size: 32rpx; font-weight: 900; color: #0f172a; }
	.user-sub-badges { display: flex; align-items: center; gap: 12rpx; }
	.level-badge { font-size: 20rpx; font-weight: 900; color: #059669; background: #d1fae5; padding: 2rpx 12rpx; border-radius: 12rpx; }
	.edit-nick-tip { font-size: 20rpx; color: #64748b; font-weight: bold; }

	.profile-bottom-actions-row {
		display: flex;
		align-items: center;
		justify-content: space-around;
		padding-top: 14rpx;
		border-top: 1.5rpx dashed #e2e8f0;
	}

	.action-btn-gallery { height: 68rpx; width: 230rpx; }
	.action-btn-leaderboard { height: 68rpx; width: 230rpx; transform: scale(1.04); }

	/* 3. 双英雄入口 */
	.hero-double-grid { display: flex; gap: 0rpx; margin: -16rpx 0rpx; }
	.hero-btn-image { flex: 1; }

	/* 4. 搜索 Bar */
	.search-room-bar {
		background: #ffffff;
		border-radius: 40rpx;
		padding: 8rpx 12rpx 8rpx 24rpx;
		display: flex;
		align-items: center;
		gap: 14rpx;
		box-shadow: 0 8rpx 20rpx rgba(0, 0, 0, 0.04);
		border: 2rpx solid #e2e8f0;
	}

	.search-icon-img { width: 36rpx; height: 36rpx; }
	.search-bar-input { flex: 1; height: 64rpx; font-size: 26rpx; color: #0f172a; }

	.btn-search-go {
		background: #10b981;
		color: #ffffff;
		font-size: 26rpx;
		font-weight: 900;
		height: 64rpx;
		line-height: 64rpx;
		padding: 0 32rpx;
		border-radius: 32rpx;
		border: none;
		margin: 0;
	}

	/* 5. 推荐房间大厅 */
	.public-rooms-section {
		background: #ffffff;
		border-radius: 36rpx;
		padding: 24rpx;
		box-shadow: 0 10rpx 28rpx rgba(0, 0, 0, 0.04);
		border: 2rpx solid #f1f5f9;
	}

	.section-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20rpx; }
	.header-title-wrap { display: flex; align-items: center; gap: 8rpx; }
	.title-dot { font-size: 20rpx; }
	.section-title { font-size: 28rpx; font-weight: 900; color: #0f172a; }

	.pill-refresh-btn {
		display: flex;
		align-items: center;
		gap: 6rpx;
		background: #ecfdf5;
		color: #059669;
		border: 1rpx solid #a7f3d0;
		border-radius: 30rpx;
		padding: 4rpx 16rpx;
		margin: 0;
		line-height: 1;
	}

	.refresh-icon-circle { font-size: 24rpx; font-weight: 900; display: inline-block; }
	.spin-anim { animation: rotateCircle 0.6s linear infinite; }

	@keyframes rotateCircle {
		0% { transform: rotate(0deg); }
		100% { transform: rotate(360deg); }
	}

	.refresh-btn-text { font-size: 22rpx; font-weight: 900; }

	.room-cards-grid { display: flex; flex-direction: column; gap: 16rpx; }

	.room-card-item {
		display: flex;
		justify-content: space-between;
		align-items: center;
		background: #f8fafc;
		padding: 16rpx 20rpx;
		border-radius: 24rpx;
		border: 1rpx solid #f1f5f9;
	}

	.room-info-left { display: flex; align-items: center; gap: 12rpx; min-width: 0; flex: 1; }
	.room-meta-col { display: flex; flex-direction: column; min-width: 0; }
	.key-icon-img { width: 32rpx; height: 32rpx; flex-shrink: 0; }
	.room-code-text { font-size: 26rpx; font-weight: 900; color: #334155; }
	.room-name-sub { font-size: 20rpx; color: #64748b; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 260rpx; }

	.room-action-right { display: flex; align-items: center; gap: 14rpx; flex-shrink: 0; }
	.player-count-tag { font-size: 22rpx; font-weight: bold; color: #059669; background: #e6f4ea; padding: 4rpx 12rpx; border-radius: 12rpx; }
	.enter-btn-img { width: 120rpx; height: 50rpx; }

	.empty-rooms-box { padding: 28rpx 16rpx; text-align: center; background: #f8fafc; border-radius: 20rpx; }
	.empty-rooms-tip { font-size: 24rpx; color: #64748b; font-weight: bold; }

	/* 6. 频道 */
	.channel-section-card {
		background: #ffffff;
		border-radius: 36rpx;
		padding: 24rpx;
		box-shadow: 0 10rpx 28rpx rgba(0, 0, 0, 0.04);
		border: 2rpx solid #f1f5f9;
	}

	.channel-header-bar { display: flex; align-items: center; gap: 10rpx; margin-bottom: 16rpx; }
	.channel-icon { font-size: 30rpx; }
	.channel-title { font-size: 28rpx; font-weight: 900; color: #0f172a; }

	.channel-msg-list { display: flex; flex-direction: column; gap: 14rpx; }
	.channel-msg-item { display: flex; align-items: center; gap: 12rpx; font-size: 22rpx; }
	.channel-avatar { width: 44rpx; height: 44rpx; border-radius: 50%; border: 1rpx solid #e2e8f0; flex-shrink: 0; }
	.channel-msg-content { display: flex; gap: 8rpx; flex: 1; min-width: 0; }
	.channel-username { color: #059669; font-weight: 900; flex-shrink: 0; }
	.channel-text { color: #475569; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

	/* 7. Modal（限高可滚动，首尾常驻绝不截断） */
	.create-room-modal-card {
		width: min(92vw, 520px);
		max-height: 86vh;
		background: #ffffff;
		border-radius: 28rpx;
		padding: 28rpx 26rpx 24rpx;
		display: flex;
		flex-direction: column;
		box-sizing: border-box;
		overflow: hidden;
		box-shadow: 0 24rpx 60rpx rgba(0, 0, 0, 0.35);
	}

	.modal-scroll-body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		-webkit-overflow-scrolling: touch;
		padding-right: 4rpx;
	}

	.modal-create-title { font-size: 30rpx; font-weight: 900; color: #0f172a; text-align: center; margin-bottom: 18rpx; flex-shrink: 0; }
	.form-item-group { display: flex; flex-direction: column; gap: 6rpx; margin-bottom: 14rpx; }
	.form-label { font-size: 22rpx; font-weight: 900; color: #334155; }
	.form-input-text { background: #f8fafc; border: 1.5rpx solid #cbd5e1; border-radius: 16rpx; height: 64rpx; padding: 0 18rpx; font-size: 24rpx; color: #0f172a; }
	.room-code-badge-wrap { display: flex; align-items: center; justify-content: space-between; background: #ecfdf5; border: 1.5rpx solid #a7f3d0; border-radius: 16rpx; height: 64rpx; padding: 0 20rpx; }
	.code-badge-txt { font-size: 28rpx; font-weight: 900; color: #059669; letter-spacing: 4rpx; }
	.code-refresh-btn { font-size: 22rpx; font-weight: bold; color: #16a34a; }
	.options-row { display: flex; gap: 12rpx; }
	.options-grid-7 { display: grid; grid-template-columns: repeat(7, 1fr); gap: 8rpx; }
	.option-pill-chip { flex: 1; text-align: center; height: 56rpx; line-height: 56rpx; background: #f8fafc; border: 1.5rpx solid #e2e8f0; border-radius: 16rpx; font-size: 22rpx; font-weight: bold; color: #475569; cursor: pointer; }
	.option-pill-chip.compact-chip { height: 54rpx; line-height: 54rpx; border-radius: 14rpx; font-size: 22rpx; padding: 0; }
	.option-pill-chip.selected { background: #d1fae5; border-color: #10b981; color: #047857; font-weight: 900; }
	.create-modal-actions { display: flex; gap: 14rpx; margin-top: 14rpx; padding-top: 14rpx; border-top: 1px solid #f1f5f9; flex-shrink: 0; }
	.btn-modal-cancel { flex: 1; background: #f1f5f9; color: #64748b; font-size: 24rpx; font-weight: bold; height: 68rpx; line-height: 68rpx; border-radius: 34rpx; border: none; margin: 0; }
	.btn-modal-confirm { flex: 1.5; background: linear-gradient(135deg, #10b981, #059669); color: #ffffff; font-size: 24rpx; font-weight: 900; height: 68rpx; line-height: 68rpx; border-radius: 34rpx; border: none; margin: 0; box-shadow: 0 8rpx 20rpx rgba(16, 185, 129, 0.3); }

	.avatar-picker-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 12rpx; }
	.avatar-choice-item { width: 84rpx; height: 84rpx; border-radius: 50%; padding: 4rpx; border: 3rpx solid transparent; overflow: hidden; }
	.avatar-choice-item.selected { border-color: #10b981; background: #d1fae5; transform: scale(1.08); }
	.avatar-choice-img { width: 100%; height: 100%; border-radius: 50%; }

	.room-code-line { display: flex; align-items: center; gap: 10rpx; flex-wrap: wrap; }
	.room-mode-chip { font-size: 20rpx; font-weight: 800; padding: 3rpx 12rpx; border-radius: 999rpx; }
	.room-mode-chip.mode-classic { background: #ecfdf5; color: #059669; border: 1rpx solid #a7f3d0; }
	.room-mode-chip.mode-relay { background: #eff6ff; color: #2563eb; border: 1rpx solid #bfdbfe; }
	.mode-picker-row { display: grid; grid-template-columns: repeat(2, 1fr); gap: 14rpx; }
	.mode-card-chip { display: flex; flex-direction: column; gap: 6rpx; padding: 16rpx 14rpx; border-radius: 20rpx; background: #f8fafc; border: 3rpx solid #e2e8f0; transition: all 0.15s ease; }
	.mode-card-chip.selected { background: linear-gradient(135deg, #ecfdf5, #eff6ff); border-color: #10b981; box-shadow: 0 6rpx 16rpx rgba(16, 185, 129, 0.16); }
	.mode-card-title { font-size: 26rpx; font-weight: 900; color: #0f172a; }
	.mode-card-desc { font-size: 20rpx; color: #64748b; }
	.options-wrap-grid { display: flex; flex-wrap: wrap; gap: 10rpx; }
	.compact-cat-chip { padding: 10rpx 16rpx !important; font-size: 22rpx !important; flex: none !important; }

	.modal-mask { position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.65); display: flex; justify-content: center; align-items: center; z-index: 999; }

	.lobby-main-grid {
		display: flex;
		flex-direction: column;
		gap: 20rpx;
	}
	.lobby-col-left,
	.lobby-col-right {
		display: flex;
		flex-direction: column;
		gap: 20rpx;
	}

	/* Toast */
	.custom-toast-container { pointer-events: none; position: fixed; top: 45%; left: 50%; transform: translate(-50%, -50%); display: flex; flex-direction: row; align-items: center; justify-content: center; gap: 12rpx; padding: 20rpx 44rpx; border-radius: 50rpx; z-index: 10000; backdrop-filter: blur(12px); animation: toastPopIn 0.35s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards; width: max-content; max-width: 85vw; box-sizing: border-box; }
	.custom-toast-icon { font-size: 36rpx; flex-shrink: 0; }
	.custom-toast-text { font-size: 28rpx; font-weight: 900; letter-spacing: 1rpx; white-space: normal; overflow-wrap: anywhere; }
	.toast-error { color: #a22620; background: #fff5f2; }
	.toast-success { background: rgba(255, 255, 255, 0.96); border: 2rpx solid #6ee7b7; color: #059669; box-shadow: 0 16rpx 40rpx rgba(0, 0, 0, 0.2); }
	@keyframes toastPopIn { 0% { opacity: 0; transform: translate(-50%, -40%) scale(0.7); } 100% { opacity: 1; transform: translate(-50%, -50%) scale(1); } }

	/* #ifdef H5 */
	@media screen and (min-width: 768px) {
		.lobby-container {
			max-width: 1180px;
			width: 100%;
			margin: 0 auto;
			box-sizing: border-box;
			padding: 18px 28px 28px 28px !important;
			gap: 16px;
		}
		.lobby-main-grid {
			display: grid;
			grid-template-columns: minmax(300px, 360px) minmax(0, 1fr);
			gap: 20px;
			align-items: start;
		}
		.lobby-col-left,
		.lobby-col-right {
			gap: 14px;
		}
		.action-btn-gallery,
		.action-btn-leaderboard {
			height: 36px;
			width: 128px;
			transform: none;
		}
		.hero-double-grid {
			gap: 12px;
			margin: 0;
		}
		.hero-btn-image {
			max-height: 104px;
			cursor: pointer;
			transition: transform 0.16s ease;
		}
		.hero-btn-image:hover {
			transform: translateY(-2px);
		}
		.search-room-bar {
			padding: 5px 8px 5px 14px;
		}
		.search-bar-input {
			height: 34px;
			font-size: 13px;
		}
		.btn-search-go {
			height: 34px;
			line-height: 34px;
			font-size: 13px;
			padding: 0 18px;
		}
		.enter-btn-img {
			width: 72px;
			height: 30px;
		}
		.create-room-modal-card {
			border-radius: 22px;
			padding: 20px 22px 18px;
		}
		.modal-create-title {
			font-size: 18px;
			margin-bottom: 12px;
		}
		.form-item-group {
			gap: 5px;
			margin-bottom: 10px;
		}
		.form-label {
			font-size: 13px;
		}
		.form-input-text,
		.room-code-badge-wrap {
			height: 38px;
			border-radius: 10px;
			font-size: 14px;
		}
		.code-badge-txt {
			font-size: 16px;
		}
		.mode-card-chip {
			padding: 10px 12px;
			border-radius: 12px;
		}
		.mode-card-title {
			font-size: 14px;
		}
		.mode-card-desc {
			font-size: 11.5px;
		}
		.option-pill-chip,
		.option-pill-chip.compact-chip {
			height: 34px;
			line-height: 34px;
			font-size: 13px;
			border-radius: 10px;
		}
		.compact-cat-chip {
			padding: 0 12px !important;
			font-size: 12.5px !important;
		}
		.btn-modal-cancel,
		.btn-modal-confirm {
			height: 40px;
			line-height: 40px;
			font-size: 14px;
			border-radius: 20px;
			cursor: pointer;
		}
		.room-cards-grid {
			display: grid;
			grid-template-columns: 1fr;
			gap: 10px;
		}
		.room-name-sub {
			max-width: 240px;
		}
		.channel-text {
			white-space: normal;
			line-height: 1.45;
		}
	}
	@media screen and (min-width: 1100px) {
		.room-cards-grid {
			grid-template-columns: repeat(2, 1fr);
		}
		.room-name-sub {
			max-width: 190px;
		}
	}
	/* #endif */
	.wb-header-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
	.wb-quick-pills { display: flex; gap: 6px; }
	.wb-q-pill { font-size: 11px; font-weight: 800; color: #059669; background: #ecfdf5; border: 1px solid #a7f3d0; padding: 3px 9px; border-radius: 999px; cursor: pointer; }
	.wb-summary-bar { display: flex; justify-content: space-between; align-items: center; gap: 8px; background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 12px; padding: 7px 12px; }
	.wb-sum-txt { font-size: 12px; font-weight: 900; color: #047857; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.wb-sum-cnt { font-size: 11px; font-weight: 800; color: #10b981; flex-shrink: 0; }

	.wb-group-list { display: flex; flex-direction: column; gap: 8px; }
	.wb-group-card { border: 1.5px solid #e2e8f0; border-radius: 14px; background: #f8fafc; overflow: hidden; transition: border-color 0.15s ease; }
	.wb-group-card.state-all { border-color: #34d399; background: #f0fdf4; }
	.wb-group-card.state-partial { border-color: #93c5fd; background: #eff6ff; }
	.wb-group-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 8px 10px; }
	.wb-group-check-area { display: flex; align-items: center; gap: 6px; flex: 1; min-width: 0; cursor: pointer; }
	.wb-checkbox { width: 18px; height: 18px; border-radius: 5px; border: 1.5px solid #cbd5e1; background: #ffffff; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
	.wb-checkbox.cb-all { background: #10b981; border-color: #10b981; }
	.wb-checkbox.cb-partial { background: #3b82f6; border-color: #3b82f6; }
	.wb-cb-ico { font-size: 12px; font-weight: 900; color: #ffffff; line-height: 1; }
	.wb-grp-icon { font-size: 15px; flex-shrink: 0; }
	.wb-grp-name { font-size: 13px; font-weight: 900; color: #1e293b; flex-shrink: 0; }
	.wb-grp-count { font-size: 11px; font-weight: 700; color: #64748b; white-space: nowrap; }
	.wb-expand-btn { padding: 3px 8px; border-radius: 999px; background: rgba(255, 255, 255, 0.9); border: 1px solid #e2e8f0; cursor: pointer; flex-shrink: 0; }
	.wb-expand-txt { font-size: 11px; font-weight: 800; color: #475569; }

	.wb-sub-grid { display: flex; flex-wrap: wrap; gap: 6px; padding: 2px 10px 10px 10px; border-top: 1px dashed rgba(148, 163, 184, 0.35); padding-top: 8px; }
	.wb-sub-chip { display: inline-flex; align-items: center; gap: 4px; padding: 5px 10px; border-radius: 999px; background: #ffffff; border: 1.5px solid #e2e8f0; cursor: pointer; }
	.wb-sub-chip.selected { background: #dcfce7; border-color: #10b981; }
	.wb-sub-name { font-size: 12px; font-weight: 800; color: #334155; }
	.wb-sub-chip.selected .wb-sub-name { color: #047857; }
	.wb-sub-cnt { font-size: 10px; font-weight: 700; color: #94a3b8; }
	.wb-sub-chip.selected .wb-sub-cnt { color: #059669; }

</style>
