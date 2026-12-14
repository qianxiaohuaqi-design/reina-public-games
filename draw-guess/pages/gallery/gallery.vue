<template>
	<view class="page-bg-shell">
		<!-- 微信小程序与 Web 浏览器通用 100% 渲染背景图节点 -->
		<image class="page-fixed-bg-img" src="/static/bg_lobby.jpg" mode="aspectFill" />
		<view class="gallery-container" :style="{ paddingTop: navTopPx + 'px' }">

		<!-- 1. 顶栏导航 -->
		<view class="top-nav-bar" :style="capsuleRightStyle">
			<button class="pill-back-btn" @click="handleGoBack">
				<text class="back-arrow">❮</text> 返回大厅
			</button>
			<view class="nav-title-wrap">
				<text class="nav-emoji">🖼️</text>
				<text class="nav-title-text">我的作品集</text>
			</view>
		</view>

		<!-- 2. 作品统计面板 -->
		<view class="stats-overview-card">
			<view class="stats-item">
				<text class="stats-num">{{ myCreatedCount }}</text>
				<text class="stats-label">🎨 我的画作</text>
			</view>
			<view class="stats-divider"></view>
			<view class="stats-item">
				<text class="stats-num">{{ favoriteTotal }}</text>
				<text class="stats-label">☆ 我的收藏</text>
			</view>
			<view class="stats-divider"></view>
			<view class="stats-item">
				<text class="stats-num">{{ totalLikesCount }}</text>
				<text class="stats-label">❤️ 获赞总数</text>
			</view>
		</view>

		<!-- 3. 个人创作、精选和个人收藏 -->
		<view class="category-tabs">
			<view
				v-for="(tab, idx) in tabs"
				:key="idx"
				class="tab-item"
				:class="{ active: currentTab === idx }"
				@click="switchTab(idx)"
			>
				<text class="tab-text">{{ tab.name }}</text>
				<text class="tab-count">{{ getTabCount(idx) }}</text>
				<view v-if="currentTab === idx" class="tab-line"></view>
			</view>
		</view>

		<!-- 4. 作品画廊网格列表 -->
		<scroll-view scroll-y class="gallery-scroll-area">
			<view v-if="currentTab === 2 && favoritePages > 1" class="favorite-pager">
				<button :disabled="favoritePage <= 1 || favoriteLoading" @click="loadFavorites(favoritePage - 1)">上一页</button>
				<text>{{ favoritePage }} / {{ favoritePages }}</text>
				<button :disabled="favoritePage >= favoritePages || favoriteLoading" @click="loadFavorites(favoritePage + 1)">下一页</button>
			</view>
			<view v-if="!galleryReady" class="empty-state">
				<text class="empty-text">{{ galleryFailed ? '未能读取作品集' : '正在读取作品集…' }}</text>
				<button v-if="galleryFailed" class="btn-replay-pill" @click="checkGalleryIdentity()">重试</button>
			</view>
			<view v-else-if="currentTab === 2 && (favoriteLoading || favoriteError)" class="empty-state">
				<text class="empty-text">{{ favoriteLoading ? '正在读取收藏…' : '未能读取收藏' }}</text>
				<button v-if="favoriteError" class="btn-replay-pill" @click="loadFavorites(favoritePage)">重试</button>
			</view>
			<view v-else-if="activeWorksList.length" class="works-grid">
				<view v-for="item in activeWorksList" :key="item.id" class="work-card">
					<view class="work-card-header">
						<view class="work-title-wrap">
							<text class="work-title">《{{ item.word }}》</text>
						</view>
						<view class="header-right-actions">
							<view class="work-likes">
								<text class="heart-icon">❤️</text>
								<text class="likes-count">{{ item.likes }}</text>
							</view>
							<button class="favorite-btn" :class="{ collected: item.isFavorite }"
								:disabled="!!favoritePending || favoriteLoading"
								:aria-label="item.isFavorite ? '取消收藏' : '收藏'"
								@click.stop="toggleFavorite(item)">
								{{ item.isFavorite ? '★ 取消收藏' : '☆ 收藏' }}
							</button>
							<text v-if="item.category === 0" class="delete-btn" @click.stop="handleDeleteWork(item)">🗑️</text>
						</view>
					</view>

					<view class="work-canvas-preview" @click="openReplayModal(item)">
						<canvas
							v-if="!showReplayModal && !showDeleteModal"
							:canvas-id="'prev_canvas_' + item.id"
							:id="'prev_canvas_' + item.id"
							class="preview-canvas"
							disable-scroll
						></canvas>
					</view>

					<view class="work-card-footer">
						<text class="create-time">{{ item.painterName ? item.painterName + ' · ' : '' }}{{ item.date }}</text>
						<button class="btn-replay-pill" @click.stop="openReplayModal(item)">
							<text class="film-icon">🎬</text> 播放笔迹
						</button>
					</view>
				</view>
			</view>
			<view v-else class="empty-state">
				<text class="empty-emoji">{{ currentTab === 2 ? '☆' : '🎨' }}</text>
				<text class="empty-text">{{ tabs[currentTab].empty }}</text>
			</view>
		</scroll-view>

		<!-- 5. 笔迹回放 Modal（接入 PaintReplayEngine，支持暂停/断点续播/实时变速/进度条） -->
		<view v-if="showReplayModal" class="modal-mask">
			<!-- 使用独立画布导出完整作品，回放暂停、倍速、播放进度都不受影响。 -->
			<canvas canvas-id="exportArtworkCanvas" id="exportArtworkCanvas"
				style="position: fixed; left: -800px; top: 0; pointer-events: none;"
				:style="{ width: exportSize.width + 'px', height: exportSize.height + 'px' }"></canvas>
			<view class="modal-card replay-modal-card">
				<view class="modal-header-bar">
					<text class="replay-modal-title">🎬 笔迹回放：《{{ activeItem ? activeItem.word : '' }}》</text>
					<text class="close-x-btn" @click="closeReplayModal">✖</text>
				</view>

				<view class="live-replay-canvas-wrap">
					<canvas canvas-id="replayLiveCanvas" id="replayLiveCanvas" class="replay-live-canvas" disable-scroll></canvas>
				</view>

				<!-- 回放进度条 -->
				<view class="replay-progress-row">
					<view class="progress-track">
						<view class="progress-fill" :style="{ width: replayProgress + '%' }"></view>
					</view>
					<text class="progress-pct">{{ replayProgress }}%</text>
				</view>

				<view class="replay-controls-row">
					<button class="ctrl-btn" @click="togglePlay">
						{{ isPlaying ? '⏸️ 暂停' : (replayProgress > 0 && replayProgress < 100 ? '▶️ 继续' : '▶️ 播放') }}
					</button>
					<button class="ctrl-btn" @click="changeSpeed">
						⏩ {{ speed }}x 倍速
					</button>
					<button class="ctrl-btn" @click="restartReplay">
						🔄 重播
					</button>
				</view>

				<view class="replay-actions-footer">
					<button class="action-btn-like" :disabled="liking" @click="handleLikeActive">
						❤️ 赞一个 ({{ activeItem ? activeItem.likes : 0 }})
					</button>
					<button class="action-btn-save" @click="handleSaveImage">
						💾 导出画作
					</button>
				</view>
			</view>
		</view>

		<!-- 6. 自定义删除确认 Modal -->
		<view v-if="showDeleteModal" class="modal-mask delete-modal-mask">
			<view class="modal-card delete-modal-card">
				<view class="delete-icon-badge">🗑️</view>
				<text class="delete-modal-title">管理画作</text>
				<view class="delete-modal-desc-wrap">
					<text class="delete-modal-desc">确定要删除作品 </text>
					<text class="highlight-word">《{{ itemToDelete ? itemToDelete.word : '' }}》</text>
					<text class="delete-modal-desc"> 吗？</text>
				</view>
				<text class="delete-modal-subdesc">删除原画后，所有收藏这幅画的人都将无法回放。</text>
				<view class="delete-actions-row">
					<button class="btn-cancel-custom" @click="cancelDeleteWork">取消</button>
					<button class="btn-confirm-delete" @click="confirmDeleteWork">确定删除</button>
				</view>
			</view>
		</view>

		<!-- 7. Custom Toast -->
		<view v-if="toastInfo.show" class="custom-toast-container" :class="'toast-' + toastInfo.type">
			<text class="custom-toast-icon">{{ toastInfo.icon }}</text>
			<text class="custom-toast-text">{{ toastInfo.text }}</text>
		</view>
		</view>
	</view>
</template>

<script>
	import { getMyPaintings, getFavorites, setPaintingFavorite, likePainting, deletePainting } from '../../api/draw.js';
	import { ensureAccessToken, getCachedUser, getGameLoginKey } from '../../utils/request.js';
	import { PaintReplayEngine, renderStaticArtwork } from '../../utils/replay.js';
	import { fitPaper } from '../../utils/strokeStack.js';
	import { getSafeNavMetrics } from '../../utils/safeArea.js';

	const FAVORITES_PER_PAGE = 12;

	function galleryWork(p, category) {
		const id = p.paintId || p.id;
		return {
			id, paintId: id, category,
			word: p.wordName || p.word || '无题',
			painterUid: p.painterUid,
			painterName: p.painterName || (category === 0 ? '我' : '画手'),
			isFavorite: !!p.isFavorite,
			likes: p.likes ?? p.likesCount ?? 0,
			date: p.date || (p.createdAt || '').slice(0, 10) || '刚刚',
			strokes: p.strokes || []
		};
	}

	export default {
		data() {
			const safe = getSafeNavMetrics();
			return {
				navTopPx: safe.navTopPx,
				capsuleRightPx: safe.capsuleRightPx,
				currentTab: 0,
				tabs: [
					{ name: '我的画作', empty: '你还没有画作，画完一局会自动存入这里。' },
					{ name: '精选画廊', empty: '暂无精选画作' },
					{ name: '我的收藏', empty: '在接龙复盘或画廊里点「☆ 收藏」，就能在这里回看。' }
				],
				worksList: [],
				galleryReady: false,
				galleryFailed: false,
				favorites: [],
				favoritePage: 1,
				favoriteTotal: 0,
				favoriteLoading: false,
				favoriteError: false,
				favoritePending: '',
				showReplayModal: false,
				showDeleteModal: false,
				itemToDelete: null,
				activeItem: null,
				liking: false,
				myLikes: 0,
				replayEngine: null,
				isPlaying: false,
				speed: 1,
				replayProgress: 0,
				toastInfo: { show: false, type: 'like', icon: '💖', text: '', timer: null }
			};
		},
		computed: {
			exportSize() {
				const paper = fitPaper(720, 720, this.activeItem?.strokes?.[0]?.aspect || 1);
				return { width: Math.max(1, Math.round(paper.width)), height: Math.max(1, Math.round(paper.height)) };
			},
			capsuleRightStyle() {
				return this.capsuleRightPx > 0 ? { paddingRight: this.capsuleRightPx + 'px' } : {};
			},
			favoritePages() {
				return Math.max(1, Math.ceil(this.favoriteTotal / FAVORITES_PER_PAGE));
			},
			activeWorksList() {
				if (this.currentTab === 2) return this.favorites;
				const byTab = this.worksList.filter(item => item.category === this.currentTab);
				return byTab;
			},
			myCreatedCount() {
				return this.worksList.filter(item => item.category === 0).length;
			},
			totalLikesCount() {
				return this.myLikes;
			}
		},
		onLoad() {
			// #ifdef H5
			this._storageChanged = event => {
				if (!event.key || event.key === 'reina_public_hub_v1') this.checkGalleryIdentity();
			};
			this._checkAccount = () => this.checkGalleryIdentity();
			window.addEventListener('storage', this._storageChanged);
			window.addEventListener('pageshow', this._checkAccount);
			window.addEventListener('focus', this._checkAccount);
			document.addEventListener('visibilitychange', this._checkAccount);
			// #endif
		},
		onShow() {
			this.checkGalleryIdentity();
		},
		onResize() {
			clearTimeout(this._resizeTimer);
			this._resizeTimer = setTimeout(() => {
				if (!this.showReplayModal) {
					if (!this.showDeleteModal) this.renderPreviews();
					return;
				}
				uni.createSelectorQuery().in(this).select('#replayLiveCanvas').boundingClientRect(rect => {
					if (rect && this.showReplayModal && this.replayEngine) {
						this.replayEngine.resize(this.activeItem.strokes || [], rect.width, rect.height);
					}
				}).exec();
			}, 120);
		},
		onUnload() {
			this._galleryGone = true;
			this._gallerySession = null;
			// #ifdef H5
			window.removeEventListener('storage', this._storageChanged);
			window.removeEventListener('pageshow', this._checkAccount);
			window.removeEventListener('focus', this._checkAccount);
			document.removeEventListener('visibilitychange', this._checkAccount);
			// #endif
			clearTimeout(this._resizeTimer);
			clearTimeout(this._previewTimer);
			clearTimeout(this.toastInfo.timer);
			if (this.replayEngine) this.replayEngine.stop();
		},
		methods: {
			checkGalleryIdentity(session = this._gallerySession) {
				if (this._galleryGone || session !== this._gallerySession) return false;
				if (session?.()) return true;
				// 先销毁旧画作，再异步读取新身份；迟到的旧请求不能写回新页面。
				clearTimeout(this._previewTimer);
				clearTimeout(this._resizeTimer);
				clearTimeout(this.toastInfo.timer);
				this.toastInfo.show = false;
				this.replayEngine?.stop();
				this.replayEngine = null;
				this.showReplayModal = this.showDeleteModal = this.isPlaying = false;
				this.activeItem = this.itemToDelete = null;
				this.favorites = [];
				this.worksList = [];
				this.currentTab = this.myLikes = this.favoriteTotal = this.replayProgress = 0;
				this.favoritePending = '';
				this.favoritePage = 1;
				this.favoriteError = this.favoriteLoading = this.liking = false;
				this.galleryReady = this.galleryFailed = false;
				this.loadPaintings();
				return false;
			},
			async loadPaintings() {
				// 首次登录时玩家 UID 尚未分配。校验登录来源，取到作品后再绑定完整身份。
				// 仅在闭包里比较，不将登录信息写入响应式数据、缓存或日志。
				const login = getGameLoginKey(false);
				let owner;
				const session = () => owner ? getGameLoginKey() === owner : getGameLoginKey(false) === login;
				this._gallerySession = session;
				try {
					const res = await getMyPaintings(1, 30);
					if (!this.checkGalleryIdentity(session)) return;
					owner = getGameLoginKey();
					this.galleryReady = true;
					const myItems = res.myPaintings || [];
					const featuredItems = res.featuredPaintings || [];
					this.worksList = [
						...myItems.map(p => galleryWork(p, 0)),
						...featuredItems.map(p => galleryWork(p, 1))
					];
					this.favoriteTotal = res.favoriteTotal || 0;
					this.myLikes = res.myLikes ?? myItems.reduce((sum, item) => sum + (item.likes || 0), 0);
					if (!myItems.length && this.currentTab === 0) {
						if (this.favoriteTotal > 0) this.currentTab = 2;
						else if (featuredItems.length > 0) this.currentTab = 1;
					}
					if (this.currentTab === 2) return this.loadFavorites(this.favoritePage);
					this.schedulePreviews();
				} catch (err) {
					if (!this.checkGalleryIdentity(session)) return;
					this._gallerySession = null;
					this.galleryReady = false;
					this.galleryFailed = true;
				}
			},
			async loadFavorites(page = 1) {
				if (!this.checkGalleryIdentity() || !this.galleryReady || this.favoriteLoading) return;
				const session = this._gallerySession;
				this.favoriteLoading = true;
				this.favoriteError = false;
				try {
					const result = await getFavorites(page, FAVORITES_PER_PAGE);
					if (!this.checkGalleryIdentity(session)) return;
					if (!Array.isArray(result?.records)) throw new Error('未能读取收藏');
					this.favoriteTotal = result.total;
					this.favorites = result.records.map(p => galleryWork(p, 2));
					this.favoritePage = Math.min(page, this.favoritePages);
				} catch (err) {
					if (!this.checkGalleryIdentity(session)) return;
					this.favorites = [];
					this.favoriteError = true;
				} finally {
					if (session === this._gallerySession) this.favoriteLoading = false;
				}
				if (!this.favoriteError && page > this.favoritePages) return this.loadFavorites(this.favoritePages);
				if (this.currentTab === 2) this.schedulePreviews();
			},
			async toggleFavorite(item) {
				if (!this.checkGalleryIdentity() || !this.activeWorksList.includes(item)) return;
				if (this.favoritePending || this.favoriteLoading) return;
				const session = this._gallerySession;
				this.favoritePending = item.paintId;
				const favorite = !item.isFavorite;
				try {
					// 访客续登失败时可能分配新 UID，必须在实际发出写请求前再次确认。
					await ensureAccessToken();
					if (!this.checkGalleryIdentity(session)) return;
					const result = await setPaintingFavorite(item.paintId, favorite);
					if (!this.checkGalleryIdentity(session)) return;
					if (result?.isFavorite !== favorite) throw new Error('收藏未确认，请重试');
					for (const work of this.worksList) {
						if (work.id === item.id) work.isFavorite = favorite;
					}
					this.favoriteTotal = result.favoriteTotal ?? Math.max(0, this.favoriteTotal + (favorite ? 1 : -1));
					this.showCustomToast(favorite ? '已加入我的收藏' : '已取消收藏', favorite ? '★' : '☆', 'save');
					if (this.currentTab === 2) await this.loadFavorites(Math.min(this.favoritePage, this.favoritePages));
				} catch (err) {
					if (!this.checkGalleryIdentity(session)) return;
					this.showCustomToast('收藏未确认，请重试', '⚠️', 'error');
				} finally {
					if (session === this._gallerySession) this.favoritePending = '';
				}
			},
			schedulePreviews() {
				clearTimeout(this._previewTimer);
				this.$nextTick(() => {
					this._previewTimer = setTimeout(() => this.renderPreviews(), 80);
				});
			},
			handleGoBack() {
				if (getCurrentPages().length < 2) {
					return uni.reLaunch({ url: '/pages/index/index' });
				}
				uni.navigateBack({
					fail: () => uni.redirectTo({ url: '/pages/index/index' })
				});
			},
			getTabCount(tabIdx) {
				if (tabIdx === 2) return this.favoriteTotal;
				return this.worksList.filter(item => item.category === tabIdx).length;
			},
			switchTab(tabIdx) {
				if (!this.checkGalleryIdentity() || !this.galleryReady || this.favoritePending) return;
				this.currentTab = tabIdx;
				if (tabIdx === 2) return this.loadFavorites();
				this.schedulePreviews();
			},
			handleDeleteWork(item) {
				if (!this.checkGalleryIdentity() || !this.activeWorksList.includes(item) || this.favoritePending) return;
				this.itemToDelete = item;
				this.showDeleteModal = true;
			},
			cancelDeleteWork() {
				this.showDeleteModal = false;
				this.itemToDelete = null;
				this.$nextTick(() => setTimeout(() => this.renderPreviews(), 60));
			},
			showCustomToast(text, icon = '✨', type = 'like') {
				if (this.toastInfo.timer) clearTimeout(this.toastInfo.timer);
				this.toastInfo = { show: true, type, icon, text, timer: null };
				this.toastInfo.timer = setTimeout(() => {
					this.toastInfo.show = false;
				}, 1800);
			},
			async confirmDeleteWork() {
				if (!this.checkGalleryIdentity() || !this.itemToDelete) return;
				const session = this._gallerySession;
				const target = this.itemToDelete;
				try {
					await ensureAccessToken();
					if (!this.checkGalleryIdentity(session)) return;
					await deletePainting(target.paintId);
					if (!this.checkGalleryIdentity(session)) return;
					this.worksList = this.worksList.filter(w => w.id !== target.id);
					if (target.isFavorite) this.favoriteTotal = Math.max(0, this.favoriteTotal - 1);
					if (target.category === 0) this.myLikes = Math.max(0, this.myLikes - target.likes);
					this.showCustomToast('已成功删除画作！', '🗑️', 'delete');
				} catch (err) {
					if (!this.checkGalleryIdentity(session)) return;
					this.showCustomToast(err.message || '删除失败', '⚠️', 'delete');
				}
				this.showDeleteModal = false;
				this.itemToDelete = null;
				this.$nextTick(() => setTimeout(() => this.renderPreviews(), 80));
			},
			renderPreviews() {
				if (this.showDeleteModal || this.showReplayModal || !this.activeWorksList.length) return;
				const session = this._gallerySession;
				const query = uni.createSelectorQuery().in(this);
				this.activeWorksList.forEach(item => {
					query.select('#prev_canvas_' + item.id).boundingClientRect(rect => {
						if (!rect || session !== this._gallerySession || this.showReplayModal || this.showDeleteModal) return;
						const w = (rect && rect.width) || 300;
						const h = (rect && rect.height) || 150;
						const ctx = uni.createCanvasContext('prev_canvas_' + item.id, this);
						renderStaticArtwork(ctx, item.strokes, w, h, '#ffffff');
					});
				});
				query.exec();
			},
			openReplayModal(item) {
				if (!this.checkGalleryIdentity() || !this.activeWorksList.includes(item)) return;
				this.activeItem = item;
				this.replayProgress = 0;
				this.showReplayModal = true;
				this.$nextTick(() => {
					setTimeout(() => this.initAndStartReplay(), 100);
				});
			},
			initAndStartReplay() {
				if (!this.activeItem || !this.showReplayModal || !this.checkGalleryIdentity()) return;
				const item = this.activeItem;
				if (this.replayEngine) this.replayEngine.stop();

				const query = uni.createSelectorQuery().in(this);
				query.select('#replayLiveCanvas').boundingClientRect(rect => {
					if (!rect || !this.showReplayModal || item !== this.activeItem) return;
					const w = (rect && rect.width) || 280;
					const h = (rect && rect.height) || 190;
					const ctx = uni.createCanvasContext('replayLiveCanvas', this);
					const engine = new PaintReplayEngine(ctx, w, h, { baseIntervalMs: 42 });
					engine.setSpeed(this.speed);
					engine.loadStrokes(this.activeItem.strokes || []);
					this.replayEngine = engine;
					this.isPlaying = true;
					engine.play(
						(pct) => { this.replayProgress = pct; },
						() => { this.isPlaying = false; }
					);
				}).exec();
			},
			closeReplayModal() {
				this.showReplayModal = false;
				if (this.replayEngine) this.replayEngine.stop();
				this.isPlaying = false;
				this.$nextTick(() => setTimeout(() => this.renderPreviews(), 60));
			},
			togglePlay() {
				if (!this.replayEngine) {
					this.initAndStartReplay();
					return;
				}
				if (this.isPlaying) {
					this.replayEngine.pause();
					this.isPlaying = false;
				} else {
					this.isPlaying = true;
					this.replayEngine.resume();
				}
			},
			changeSpeed() {
				const speeds = [1, 2, 4];
				this.speed = speeds[(speeds.indexOf(this.speed) + 1) % speeds.length];
				if (this.replayEngine) {
					this.replayEngine.setSpeed(this.speed);
				}
			},
			restartReplay() {
				if (!this.replayEngine) {
					this.initAndStartReplay();
					return;
				}
				this.isPlaying = true;
				this.replayProgress = 0;
				this.replayEngine.restart();
			},
			async handleLikeActive() {
				if (!this.checkGalleryIdentity()) return;
				const session = this._gallerySession;
				const target = this.activeItem;
				if (!target || this.liking) return;
				this.liking = true;
				try {
					await ensureAccessToken();
					if (!this.checkGalleryIdentity(session)) return;
					const res = await likePainting(target.paintId);
					if (!this.checkGalleryIdentity(session)) return;
					if (!Number.isFinite(res?.likes)) throw new Error('点赞未确认，请重试');
					if (target.category === 0 || target.painterUid === getCachedUser().uid) this.myLikes += res.likes - target.likes;
					for (const work of [...this.worksList, ...this.favorites]) {
						if (work.id === target.id) work.likes = res.likes;
					}
					this.showCustomToast('点赞成功', '💖', 'like');
				} catch (err) {
					if (!this.checkGalleryIdentity(session)) return;
					this.showCustomToast('点赞未确认，请重试', '⚠️', 'error');
				} finally {
					if (session === this._gallerySession) this.liking = false;
				}
			},
			handleSaveImage() {
				if (!this.checkGalleryIdentity()) return;
				const session = this._gallerySession;
				const item = this.activeItem;
				if (!item || !item.strokes?.length) {
					this.showCustomToast('没有可导出的笔迹', '⚠️', 'delete');
					return;
				}
				const ctx = uni.createCanvasContext('exportArtworkCanvas', this);
				const { width, height } = this.exportSize;
				renderStaticArtwork(ctx, item.strokes, width, height, '#ffffff', () => {
					if (this.checkGalleryIdentity(session)) this.exportArtwork(item.word, session);
				});
			},
			exportArtwork(word, session) {
				const fail = () => this.checkGalleryIdentity(session) && this.showCustomToast('画作导出失败，请重试', '⚠️', 'delete');
				uni.canvasToTempFilePath({
					canvasId: 'exportArtworkCanvas',
					success: (res) => {
						if (!this.checkGalleryIdentity(session)) return;
						if (!res.tempFilePath) return fail();
						// #ifdef H5
						const a = document.createElement('a');
						a.href = res.tempFilePath;
						a.download = `${word || 'artwork'}.png`;
						a.click();
						this.showCustomToast('已发起图片下载', '💾', 'save');
						// #endif
						// #ifndef H5
						uni.saveImageToPhotosAlbum({
							filePath: res.tempFilePath,
							success: () => this.showCustomToast('画作已存入相册', '💾', 'save'),
							fail
						});
						// #endif
					},
					fail
				}, this);
			}
		}
	};
</script>

<style>
	.page-bg-shell { position: relative; min-height: 100vh; }
	.page-fixed-bg-img { position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; z-index: 0; pointer-events: none; }
	page { background-color: #dcfce7; min-height: 100vh; color: #1e293b; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
	.gallery-container { position: relative; z-index: 1; display: flex; flex-direction: column; min-height: 100vh; padding: calc(env(safe-area-inset-top, 20px) + 20rpx) 24rpx 40rpx 24rpx; box-sizing: border-box; }

	.top-nav-bar { display: flex; align-items: center; justify-content: space-between; margin-bottom: 24rpx; }
	.pill-back-btn { background: rgba(255, 255, 255, 0.9); border-radius: 36rpx; padding: 0 24rpx; height: 60rpx; line-height: 60rpx; font-size: 24rpx; font-weight: bold; color: #047857; box-shadow: 0 4rpx 14rpx rgba(16, 185, 129, 0.15); border: 1rpx solid #a7f3d0; margin: 0; }
	.nav-title-wrap { display: flex; align-items: center; gap: 8rpx; }
	.nav-emoji { font-size: 36rpx; }
	.nav-title-text { font-size: 36rpx; font-weight: 900; color: #0f172a; }

	.stats-overview-card { background: rgba(255, 255, 255, 0.92); border-radius: 32rpx; padding: 24rpx; display: flex; justify-content: space-around; align-items: center; box-shadow: 0 8rpx 24rpx rgba(16, 185, 129, 0.1); margin-bottom: 24rpx; backdrop-filter: blur(10px); }
	.stats-item { display: flex; flex-direction: column; align-items: center; }
	.stats-num { font-size: 36rpx; font-weight: 900; color: #10b981; }
	.stats-badge { font-size: 24rpx; font-weight: 900; color: #f59e0b; }
	.stats-label { font-size: 20rpx; color: #64748b; margin-top: 4rpx; }
	.stats-divider { width: 1rpx; height: 40rpx; background: #cbd5e1; }

	.category-tabs { display: flex; justify-content: space-around; margin-bottom: 18rpx; background: rgba(255, 255, 255, 0.88); border-radius: 28rpx; padding: 12rpx 8rpx; }
	.category-tabs .tab-item { position: relative; padding: 14rpx 0; display: flex; align-items: center; justify-content: center; gap: 6rpx; flex: 1; white-space: nowrap; cursor: pointer; }
	.category-tabs .tab-text { font-size: 25rpx; font-weight: bold; color: #475569; }
	.category-tabs .tab-count { font-size: 22rpx; color: #475569; padding: 0 6rpx; border-radius: 14rpx; background: #eef2f6; }
	.tab-item.active .tab-count { background: #d1fae5; color: #065f46; }
	.tab-item.active .tab-text { color: #047857; font-weight: 900; }
	.tab-line { position: absolute; bottom: 0; left: 20%; right: 20%; height: 6rpx; background: #10b981; border-radius: 3rpx; }


	.gallery-scroll-area { flex: 1; }
	.works-grid { display: flex; flex-direction: column; gap: 20rpx; }
	.work-card { background: rgba(255, 255, 255, 0.95); border-radius: 32rpx; padding: 24rpx; box-shadow: 0 8rpx 24rpx rgba(0, 0, 0, 0.06); }
	.work-card-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16rpx; }
	.work-title-wrap { display: flex; align-items: center; gap: 10rpx; min-width: 0; }
	.work-title { font-size: 30rpx; font-weight: 900; color: #0f172a; word-break: break-all; }
	.header-right-actions { display: flex; align-items: center; gap: 10rpx; flex-shrink: 0; }
	.favorite-btn, .favorite-pager button { white-space: nowrap; border-radius: 30rpx; margin: 0; font-size: 24rpx; line-height: 62rpx; padding: 0 16rpx; background: #ecfdf5; color: #047857; font-weight: bold; }
	.favorite-btn.collected { color: #92400e; background: #fef3c7; }
	.favorite-pager { display: flex; align-items: center; justify-content: center; gap: 28rpx; font-weight: bold; margin-bottom: 18rpx; font-size: 24rpx; color: #334155; }
	.work-likes { display: flex; align-items: center; gap: 6rpx; }
	.likes-count { font-size: 24rpx; font-weight: bold; color: #ef4444; }
	.delete-btn { font-size: 28rpx; padding: 4rpx 10rpx; }

	.work-canvas-preview { width: 100%; height: 320rpx; background: #ffffff; border-radius: 20rpx; overflow: hidden; margin-bottom: 16rpx; border: 1rpx solid #e2e8f0; }
	.preview-canvas { width: 100%; height: 100%; }

	.work-card-footer { display: flex; justify-content: space-between; align-items: center; }
	.create-time { font-size: 24rpx; color: #64748b; word-break: break-all; }
	.btn-replay-pill { flex-shrink: 0; background: #047857; color: #ffffff; font-size: 24rpx; font-weight: bold; padding: 0 20rpx; height: 62rpx; line-height: 62rpx; border-radius: 32rpx; margin: 0; }

	.empty-state { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 100rpx 20rpx; text-align: center; }
	.empty-emoji { font-size: 80rpx; margin-bottom: 16rpx; }
	.empty-text { font-size: 26rpx; color: #64748b; }

	.modal-mask { position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0, 0, 0, 0.65); display: flex; justify-content: center; align-items: center; z-index: 999; }
	.replay-modal-card { width: 88%; background: #ffffff; border-radius: 36rpx; padding: 32rpx; display: flex; flex-direction: column; box-shadow: 0 20rpx 50rpx rgba(0, 0, 0, 0.2); }
	.modal-header-bar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16rpx; }
	.replay-modal-title { font-size: 30rpx; font-weight: 900; color: #0f172a; }
	.close-x-btn { font-size: 36rpx; color: #64748b; padding: 10rpx; font-weight: bold; }
	.live-replay-canvas-wrap { width: 100%; height: 380rpx; background: #ffffff; border-radius: 24rpx; border: 2rpx solid #a7f3d0; overflow: hidden; margin-bottom: 16rpx; }
	.replay-live-canvas { width: 100%; height: 100%; }

	.replay-progress-row { display: flex; align-items: center; gap: 12rpx; margin-bottom: 16rpx; }
	.progress-track { flex: 1; height: 10rpx; background: #e2e8f0; border-radius: 6rpx; overflow: hidden; }
	.progress-fill { height: 100%; background: linear-gradient(90deg, #10b981, #34d399); transition: width 0.1s linear; }
	.progress-pct { font-size: 20rpx; font-weight: 900; color: #059669; width: 64rpx; text-align: right; }

	.replay-controls-row { display: flex; gap: 12rpx; margin-bottom: 20rpx; }
	.ctrl-btn { flex: 1; background: #f1f5f9; color: #334155; font-size: 22rpx; font-weight: bold; height: 56rpx; line-height: 56rpx; border-radius: 28rpx; border: none; }
	.replay-actions-footer { display: flex; gap: 16rpx; }
	.action-btn-like { flex: 1; background: #fee2e2; color: #ef4444; font-size: 24rpx; font-weight: bold; height: 64rpx; line-height: 64rpx; border-radius: 32rpx; }
	.action-btn-save { flex: 1; background: #dcfce7; color: #10b981; font-size: 24rpx; font-weight: bold; height: 64rpx; line-height: 64rpx; border-radius: 32rpx; }

	.delete-modal-card { width: 78%; background: #ffffff; border-radius: 40rpx; padding: 40rpx 32rpx 32rpx 32rpx; display: flex; flex-direction: column; align-items: center; box-shadow: 0 24rpx 60rpx rgba(0, 0, 0, 0.25); }
	.delete-icon-badge { width: 100rpx; height: 100rpx; background: #fee2e2; border-radius: 50rpx; display: flex; align-items: center; justify-content: center; font-size: 48rpx; margin-bottom: 20rpx; }
	.delete-modal-title { font-size: 34rpx; font-weight: 900; color: #0f172a; margin-bottom: 16rpx; }
	.delete-modal-desc-wrap { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; margin-bottom: 8rpx; }
	.delete-modal-desc { font-size: 26rpx; color: #475569; }
	.highlight-word { font-size: 28rpx; font-weight: 900; color: #ef4444; }
	.delete-modal-subdesc { font-size: 22rpx; color: #94a3b8; margin-bottom: 28rpx; }
	.delete-actions-row { display: flex; gap: 16rpx; width: 100%; }
	.btn-cancel-custom { flex: 1; background: #f1f5f9; color: #64748b; font-size: 26rpx; font-weight: bold; height: 72rpx; line-height: 72rpx; border-radius: 36rpx; border: none; }
	.btn-confirm-delete { flex: 1; background: linear-gradient(135deg, #ef4444, #dc2626); color: #ffffff; font-size: 26rpx; font-weight: 900; height: 72rpx; line-height: 72rpx; border-radius: 36rpx; border: none; }

	.custom-toast-container { pointer-events: none; position: fixed; top: 45%; left: 50%; transform: translate(-50%, -50%); display: flex; flex-direction: row; align-items: center; justify-content: center; gap: 12rpx; padding: 20rpx 44rpx; border-radius: 50rpx; z-index: 10000; backdrop-filter: blur(12px); animation: toastPopIn 0.35s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards; width: max-content; max-width: 85vw; box-sizing: border-box; }
	.custom-toast-icon { font-size: 36rpx; flex-shrink: 0; }
	.custom-toast-text { font-size: 28rpx; font-weight: 900; letter-spacing: 1rpx; white-space: nowrap; word-break: keep-all; flex-shrink: 0; }
	.toast-error { color: #a22620; background: #fff5f2; }
	.toast-like, .toast-save, .toast-delete { background: rgba(255, 255, 255, 0.96); border: 2rpx solid #6ee7b7; color: #059669; box-shadow: 0 16rpx 40rpx rgba(0, 0, 0, 0.2); }
	@keyframes toastPopIn { 0% { opacity: 0; transform: translate(-50%, -40%) scale(0.7); } 100% { opacity: 1; transform: translate(-50%, -50%) scale(1); } }

	/* #ifdef H5 */
	@media screen and (min-width: 768px) {
		.work-card-header { gap: 6px; flex-wrap: wrap; }
		.header-right-actions { margin-left: auto; }
		.gallery-container {
			padding: 20px 32px 36px 32px !important;
			max-width: 1200px;
			width: 100%;
			margin: 0 auto;
		}
		.works-grid {
			display: grid;
			grid-template-columns: repeat(2, 1fr);
			gap: 18px;
		}
	}
	@media screen and (min-width: 1100px) {
		.works-grid {
			grid-template-columns: repeat(3, 1fr);
		}
	}
	/* #endif */
</style>
