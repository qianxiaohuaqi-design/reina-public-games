<script>
	import gameSocket from './utils/websocket.js';

	export default {
		onLaunch: function() {
			// #ifdef H5
			window.addEventListener('offline', () => gameSocket.networkChanged(false));
			window.addEventListener('online', () => gameSocket.networkChanged(true));
			// #endif
			// #ifndef H5
			uni.onNetworkStatusChange(({ isConnected }) => gameSocket.networkChanged(isConnected));
			// #endif
		},
		onShow: function() {
			gameSocket.retryNow();
		},
		onHide: function() {}
	}
</script>

<style>
	/* 全局页面公共 CSS 与全端安全区适配 */
	page {
		background: linear-gradient(180deg, #dcfce7 0%, #f0fdf4 100%);
		color: #1e293b;
		font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
		box-sizing: border-box;
	}

	/* 异形屏全端 Safe Area 适配 Helper */
	.safe-area-top {
		padding-top: max(70rpx, env(safe-area-inset-top));
	}

	.safe-area-bottom {
		padding-bottom: max(20rpx, env(safe-area-inset-bottom));
	}

	/* 按钮微缩果冻缩放反馈效果 */
	button:active, .pill-btn:active, .hero-mode-card:active {
		transform: scale(0.97);
		transition: transform 0.1s ease;
	}

	/* #ifdef H5 */
	/* 页面使用自绘导航，不需要 uni-app 延后预取的远程滑动阴影。 */
	body::after { animation: none !important; }
	html, body {
		overflow-x: hidden;
		max-width: 100vw;
		width: 100%;
		margin: 0;
		padding: 0;
	}
	uni-app,
	uni-page-wrapper,
	uni-page-body {
		width: 100%;
		max-width: 100vw;
		min-height: 100vh;
		overflow-x: hidden;
	}

	/* PC 桌面 / 平板横屏（>= 768px）：全幅铺满背景 + 内部容器流体居中（彻底告别 430px 竖条框） */
	@media screen and (min-width: 768px) {
		html, body {
			background: linear-gradient(180deg, #a7e8dc 0%, #dcfce7 55%, #f0fdf4 100%);
		}
		.page-fixed-bg-img {
			width: 100vw !important;
			max-width: 100vw !important;
			height: 100vh !important;
			left: 0 !important;
			top: 0 !important;
			transform: none !important;
		}
		.modal-mask {
			width: 100vw !important;
			max-width: 100vw !important;
			left: 0 !important;
			right: 0 !important;
			transform: none !important;
		}
		.modal-card {
			max-width: 480px !important;
		}
		button, .option-pill-chip, .persona-card, .room-card-item, .tool-btn-icon-wrap,
		.seat-avatar-wrap, .emoji-btn-circle, .gift-bubble-item,
		.pill-refresh-btn, .hero-btn-image, .action-btn-gallery, .action-btn-leaderboard,
		.enter-btn-img, .btn-replay-pill, .finish-draw-pill, .empty-seat-clickable {
			cursor: pointer;
		}
	}
	/* #endif */
</style>
