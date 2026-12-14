<template>
	<view class="page-bg-shell">
		<!-- 微信小程序与 Web 浏览器通用 100% 渲染背景图节点 -->
		<image class="page-fixed-bg-img" src="/static/bg_lobby.jpg" mode="aspectFill" />
		<view class="ranking-container" :style="{ paddingTop: navTopPx + 'px' }">

		<!-- 1. 顶栏导航 -->
		<view class="top-nav-bar-ranking" :style="capsuleRightStyle">
			<button class="back-pill-btn" @click="handleGoBack">
				<text class="back-icon">❮</text>
				<text class="back-text">返回大厅</text>
			</button>
			<view class="page-title-wrap">
				<text class="page-title-text">{{ currentTabTitle }}</text>
			</view>
		</view>

		<!-- 2. 三榜分类 Tab 切换（对接真实数据库排序） -->
		<view class="rank-tabs-bar">
			<view
				v-for="(tab, idx) in tabs"
				:key="idx"
				class="rank-tab-item"
				:class="{ active: currentTab === idx }"
				@click="switchTab(idx)"
			>
				<text class="tab-text">{{ tab.name }}</text>
				<view v-if="currentTab === idx" class="tab-active-indicator"></view>
			</view>
		</view>

		<!-- 3. 3D 果冻拟物领奖台（前三名饱满展示，支持头像渲染） -->
		<view class="podium-stage-card">
			<!-- 亚军 (NO.2) -->
			<view class="podium-column silver-col">
				<view class="avatar-wrap">
					<view class="empty-avatar-circle silver-border">
						<image v-if="currentTopThree[1] && currentTopThree[1].avatarUrl" class="podium-avatar-img" :src="currentTopThree[1].avatarUrl" mode="aspectFill" />
						<text v-else class="empty-avatar-icon">🥈</text>
					</view>
					<text class="rank-badge silver-bg">NO.2</text>
				</view>
				<text class="user-nickname">{{ currentTopThree[1] ? currentTopThree[1].userName : '虚位以待' }}</text>
				<text class="user-points">{{ currentTopThree[1] ? currentTopThree[1].scoreText : '0 ' + currentUnit }}</text>
				<view class="stage-pedestal silver-stage">2</view>
			</view>

			<!-- 冠军 (NO.1) -->
			<view class="podium-column gold-col">
				<text class="crown-top-icon">👑</text>
				<view class="avatar-wrap main-champion">
					<view class="empty-avatar-circle gold-border">
						<image v-if="currentTopThree[0] && currentTopThree[0].avatarUrl" class="podium-avatar-img" :src="currentTopThree[0].avatarUrl" mode="aspectFill" />
						<text v-else class="empty-avatar-icon">🥇</text>
					</view>
					<text class="rank-badge gold-bg">NO.1</text>
				</view>
				<text class="user-nickname champion-nick">{{ currentTopThree[0] ? currentTopThree[0].userName : '虚位以待' }}</text>
				<text class="user-points champion-pts">{{ currentTopThree[0] ? currentTopThree[0].scoreText : '0 ' + currentUnit }}</text>
				<view class="stage-pedestal gold-stage">1</view>
			</view>

			<!-- 季军 (NO.3) -->
			<view class="podium-column bronze-col">
				<view class="avatar-wrap">
					<view class="empty-avatar-circle bronze-border">
						<image v-if="currentTopThree[2] && currentTopThree[2].avatarUrl" class="podium-avatar-img" :src="currentTopThree[2].avatarUrl" mode="aspectFill" />
						<text v-else class="empty-avatar-icon">🥉</text>
					</view>
					<text class="rank-badge bronze-bg">NO.3</text>
				</view>
				<text class="user-nickname">{{ currentTopThree[2] ? currentTopThree[2].userName : '虚位以待' }}</text>
				<text class="user-points">{{ currentTopThree[2] ? currentTopThree[2].scoreText : '0 ' + currentUnit }}</text>
				<view class="stage-pedestal bronze-stage">3</view>
			</view>
		</view>

		<!-- 4. 4~20 名列表 -->
		<scroll-view scroll-y class="rank-list-scroll">
			<view v-if="currentRestList.length" class="rank-cards-group">
				<view
					v-for="item in currentRestList"
					:key="item.rank"
					class="rank-card-row"
				>
					<view class="rank-num-badge" :class="'rank-tag-' + (item.rank <= 6 ? item.rank : 'default')">
						<text class="rank-num-text">NO.{{ item.rank }}</text>
					</view>
					<view class="rank-avatar-wrap">
						<image class="rank-avatar-img" :src="item.avatarUrl || '/static/avatars/av_1.png'" mode="aspectFill" />
					</view>
					<view class="rank-user-info">
						<text class="rank-user-name">{{ item.userName }}</text>
						<text class="rank-user-sub">{{ item.subText }}</text>
					</view>
					<view class="rank-score-tag">
						<text class="score-val">{{ item.scoreNum }}</text>
						<text class="score-unit">{{ currentUnit }}</text>
					</view>
				</view>
			</view>
		</scroll-view>

		<!-- 5. 吸底【我的专属动态排名卡片】 -->
		<view class="my-sticky-rank-card">
			<view class="my-card-left">
				<view class="my-rank-badge-box">
					<text class="my-rank-label">我的排名</text>
					<text class="my-rank-num">第 {{ myInfo.rank }} 名</text>
				</view>
				<view class="my-avatar-wrap">
					<image class="my-avatar-img" :src="myInfo.avatarUrl || '/static/avatars/av_1.png'" mode="aspectFill" />
				</view>
				<view class="my-user-meta">
					<text class="my-name-text">{{ myInfo.userName }}</text>
					<text class="my-win-rate">{{ myInfo.subText }}</text>
				</view>
			</view>
			<view class="my-card-right">
				<text class="my-score-title">{{ myInfo.label }}</text>
				<text class="my-score-val">{{ myInfo.scoreNum }} <text class="my-unit">{{ currentUnit }}</text></text>
			</view>
		</view>
		</view>
	</view>
</template>

<script>
	import { getTopRanking, getMyRanking } from '../../api/ranking.js';
	import { getSafeNavMetrics } from '../../utils/safeArea.js';

	export default {
		data() {
			const safe = getSafeNavMetrics();
			return {
				navTopPx: safe.navTopPx,
				capsuleRightPx: safe.capsuleRightPx,
				currentTab: 0,
				tabs: [
					{ name: '👑 积分总榜', type: 'score', unit: '分', label: '当前积分' },
					{ name: '🎨 灵魂画手', type: 'draw', unit: '幅', label: '创作画作' },
					{ name: '💡 猜词达人', type: 'guess', unit: '词', label: '成功猜对' }
				],
				topList: [],
				myInfo: {
					rank: 11,
					userName: '薄荷画师',
					avatarUrl: '/static/avatars/av_1.png',
					subText: '快去开局冲击前十吧！',
					label: '当前积分',
					scoreNum: 0
				}
			};
		},
		computed: {
			capsuleRightStyle() {
				return this.capsuleRightPx > 0 ? { paddingRight: this.capsuleRightPx + 'px' } : {};
			},
			activeTabMeta() {
				return this.tabs[this.currentTab] || this.tabs[0];
			},
			currentTabTitle() {
				return this.activeTabMeta.name;
			},
			currentUnit() {
				return this.activeTabMeta.unit;
			},
			currentTopThree() {
				return this.topList.slice(0, 3);
			},
			currentRestList() {
				return this.topList.slice(3);
			}
		},
		onShow() {
			this.loadRankingData();
		},
		methods: {
			formatEntry(raw, idx) {
				const type = this.activeTabMeta.type;
				const unit = this.activeTabMeta.unit;
				let scoreNum = raw.totalScore || 0;
				let subText = `胜场: ${raw.winCount || 0}局 | 总局数 ${raw.gameCount || 0}`;

				if (type === 'draw') {
					scoreNum = raw.drawCount || 0;
					subText = `获赞数: ${raw.totalLikes || 0}次 | 灵魂神韵`;
				} else if (type === 'guess') {
					scoreNum = raw.guessCorrectCount || 0;
					const sec = raw.fastestGuessMs > 0 ? (raw.fastestGuessMs / 1000).toFixed(1) : '2.0';
					subText = `最快秒猜: ${sec}秒 | 火眼金睛`;
				}

				return {
					rank: raw.rank || (idx + 1),
					userId: raw.userId || raw.uid,
					userName: raw.userName || '神秘画手',
					avatarUrl: raw.avatarUrl || `/static/avatars/av_${(idx % 6) + 1}.png`,
					scoreNum,
					scoreText: `${scoreNum} ${unit}`,
					subText,
					label: this.activeTabMeta.label
				};
			},
			async loadRankingData() {
				const type = this.activeTabMeta.type;
				try {
					const [listRes, myRes] = await Promise.all([
						getTopRanking(type, 15),
						getMyRanking(type)
					]);
					if (Array.isArray(listRes)) {
						this.topList = listRes.map((item, idx) => this.formatEntry(item, idx));
					}
					if (myRes) {
						this.myInfo = this.formatEntry(myRes, (myRes.rank || 1) - 1);
					}
				} catch (err) {}
			},
			handleGoBack() {
				if (getCurrentPages().length < 2) {
					return uni.reLaunch({ url: '/pages/index/index' });
				}
				uni.navigateBack({
					fail: () => uni.redirectTo({ url: '/pages/index/index' })
				});
			},
			switchTab(idx) {
				if (this.currentTab === idx) return;
				this.currentTab = idx;
				this.loadRankingData();
			}
		}
	};
</script>

<style>
	.page-bg-shell { position: relative; min-height: 100vh; }
	.page-fixed-bg-img { position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; z-index: 0; pointer-events: none; }
	page { background-color: #dcfce7; min-height: 100vh; color: #1e293b; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
	.ranking-container { position: relative; z-index: 1; display: flex; flex-direction: column; height: 100vh; padding: calc(env(safe-area-inset-top, 20px) + 20rpx) 24rpx 30rpx 24rpx; box-sizing: border-box; }

	.top-nav-bar-ranking { display: flex; align-items: center; justify-content: space-between; margin-bottom: 20rpx; }
	.back-pill-btn { display: flex; align-items: center; background: rgba(255, 255, 255, 0.92); padding: 0 24rpx; height: 60rpx; line-height: 60rpx; border-radius: 36rpx; border: 1rpx solid #a7f3d0; box-shadow: 0 4rpx 14rpx rgba(16, 185, 129, 0.15); margin: 0; }
	.back-icon { font-size: 24rpx; color: #10b981; font-weight: bold; margin-right: 8rpx; }
	.back-text { font-size: 24rpx; color: #047857; font-weight: bold; }
	.page-title-wrap { display: flex; align-items: center; gap: 8rpx; }
	.page-title-text { font-size: 36rpx; font-weight: 900; color: #0f172a; }

	.rank-tabs-bar { display: flex; justify-content: space-around; background: rgba(255, 255, 255, 0.9); border-radius: 32rpx; padding: 10rpx 0; margin-bottom: 20rpx; box-shadow: 0 8rpx 24rpx rgba(16, 185, 129, 0.12); }
	.rank-tab-item { position: relative; padding: 10rpx 24rpx; }
	.tab-text { font-size: 28rpx; font-weight: bold; color: #64748b; }
	.rank-tab-item.active .tab-text { color: #10b981; font-weight: 900; }
	.tab-active-indicator { position: absolute; bottom: 0; left: 15%; right: 15%; height: 6rpx; background: #10b981; border-radius: 3rpx; }

	.podium-stage-card { display: flex; justify-content: space-around; align-items: flex-end; padding: 24rpx 20rpx 0 20rpx; background: rgba(255, 255, 255, 0.95); border-radius: 36rpx; margin-bottom: 20rpx; box-shadow: 0 10rpx 30rpx rgba(16, 185, 129, 0.1); }
	.podium-column { display: flex; flex-direction: column; align-items: center; width: 31%; }
	.avatar-wrap { position: relative; margin-bottom: 10rpx; }
	.empty-avatar-circle { width: 92rpx; height: 92rpx; border-radius: 50%; display: flex; align-items: center; justify-content: center; overflow: hidden; }
	.podium-avatar-img { width: 100%; height: 100%; border-radius: 50%; }
	.gold-border { width: 112rpx; height: 112rpx; background: linear-gradient(135deg, #fffbebe6, #fef3c7); border: 4rpx solid #f59e0b; box-shadow: 0 0 24rpx rgba(245, 158, 11, 0.35); }
	.silver-border { background: linear-gradient(135deg, #f8fafc, #e2e8f0); border: 4rpx solid #94a3b8; }
	.bronze-border { background: linear-gradient(135deg, #fff7ed, #ffedd5); border: 4rpx solid #d97706; }
	.empty-avatar-icon { font-size: 44rpx; }
	.crown-top-icon { font-size: 44rpx; margin-bottom: -18rpx; z-index: 2; }
	.rank-badge { position: absolute; bottom: -8rpx; left: 50%; transform: translateX(-50%); font-size: 18rpx; font-weight: 900; padding: 2rpx 14rpx; border-radius: 12rpx; color: #ffffff; box-shadow: 0 4rpx 10rpx rgba(0, 0, 0, 0.15); }
	.gold-bg { background: linear-gradient(135deg, #f59e0b, #d97706); }
	.silver-bg { background: linear-gradient(135deg, #94a3b8, #64748b); }
	.bronze-bg { background: linear-gradient(135deg, #d97706, #b45309); }
	.user-nickname { font-size: 22rpx; font-weight: bold; color: #475569; margin-bottom: 2rpx; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.champion-nick { font-size: 26rpx; color: #d97706; font-weight: 900; }
	.user-points { font-size: 20rpx; color: #10b981; font-weight: bold; margin-bottom: 12rpx; }
	.stage-pedestal { width: 100%; text-align: center; font-size: 28rpx; font-weight: 900; padding: 8rpx 0; border-radius: 16rpx 16rpx 0 0; color: #ffffff; box-shadow: inset 0 2rpx 6rpx rgba(255, 255, 255, 0.4); }
	.gold-stage { background: linear-gradient(180deg, #fbbf24, #d97706); height: 80rpx; line-height: 80rpx; }
	.silver-stage { background: linear-gradient(180deg, #cbd5e1, #64748b); height: 60rpx; line-height: 60rpx; }
	.bronze-stage { background: linear-gradient(180deg, #fb923c, #b45309); height: 48rpx; line-height: 48rpx; }

	.rank-list-scroll { flex: 1; margin-bottom: 20rpx; overflow: hidden; }
	.rank-cards-group { display: flex; flex-direction: column; gap: 14rpx; }
	.rank-card-row { display: flex; align-items: center; background: rgba(255, 255, 255, 0.95); padding: 18rpx 24rpx; border-radius: 28rpx; box-shadow: 0 4rpx 16rpx rgba(0, 0, 0, 0.04); }
	.rank-num-badge { padding: 4rpx 16rpx; border-radius: 16rpx; margin-right: 16rpx; }
	.rank-num-text { font-size: 24rpx; font-weight: 900; }
	.rank-tag-4 { background: #fef3c7; color: #d97706; }
	.rank-tag-5 { background: #e0f2fe; color: #0284c7; }
	.rank-tag-6 { background: #dcfce7; color: #16a34a; }
	.rank-tag-default { background: #f1f5f9; color: #64748b; }
	.rank-avatar-wrap { width: 68rpx; height: 68rpx; margin-right: 20rpx; flex-shrink: 0; }
	.rank-avatar-img { width: 100%; height: 100%; border-radius: 50%; }
	.rank-user-info { flex: 1; min-width: 0; }
	.rank-user-name { font-size: 26rpx; font-weight: bold; color: #0f172a; display: block; }
	.rank-user-sub { font-size: 20rpx; color: #64748b; margin-top: 2rpx; display: block; }
	.rank-score-tag { display: flex; align-items: baseline; gap: 4rpx; }
	.score-val { font-size: 32rpx; font-weight: 900; color: #10b981; }
	.score-unit { font-size: 20rpx; color: #059669; font-weight: bold; }

	.my-sticky-rank-card { background: linear-gradient(135deg, #059669, #10b981); border-radius: 36rpx; padding: 22rpx 30rpx; display: flex; justify-content: space-between; align-items: center; box-shadow: 0 12rpx 32rpx rgba(16, 185, 129, 0.35); color: #ffffff; }
	.my-card-left { display: flex; align-items: center; gap: 20rpx; }
	.my-rank-badge-box { display: flex; flex-direction: column; align-items: center; background: rgba(255, 255, 255, 0.22); padding: 8rpx 16rpx; border-radius: 20rpx; }
	.my-rank-label { font-size: 18rpx; opacity: 0.9; }
	.my-rank-num { font-size: 26rpx; font-weight: 900; color: #fde047; }
	.my-avatar-wrap { width: 72rpx; height: 72rpx; }
	.my-avatar-img { width: 100%; height: 100%; border-radius: 50%; border: 2rpx solid #ffffff; }
	.my-user-meta { display: flex; flex-direction: column; }
	.my-name-text { font-size: 26rpx; font-weight: 900; }
	.my-win-rate { font-size: 20rpx; opacity: 0.85; margin-top: 2rpx; }
	.my-card-right { display: flex; flex-direction: column; align-items: flex-end; }
	.my-score-title { font-size: 20rpx; opacity: 0.85; }
	.my-score-val { font-size: 36rpx; font-weight: 900; color: #fde047; }
	.my-unit { font-size: 22rpx; color: #ffffff; margin-left: 4rpx; }

	/* #ifdef H5 */
	@media screen and (min-width: 768px) {
		.ranking-container {
			max-width: 860px;
			margin: 0 auto;
			width: 100%;
			padding: 20px 32px 24px 32px !important;
		}
	}
	/* #endif */
</style>
