/**
 * 全端安全区与微信小程序右上角胶囊精准适配工具
 * 解决微信小程序 WXSS 中 env(safe-area-inset-top) 在部分 iPhone 机型返回 0 导致顶栏被刘海遮挡的问题。
 */
export function getSafeNavMetrics() {
  const result = {
    statusBarHeight: 0,
    navTopPx: 14,
    navHeightPx: 40,
    capsuleRightPx: 0
  };

  // #ifdef MP-WEIXIN
  try {
    const sys = uni.getSystemInfoSync();
    const statusBar = (sys && sys.statusBarHeight) ? sys.statusBarHeight : 44;
    let menu = null;
    if (typeof uni.getMenuButtonBoundingClientRect === 'function') {
      menu = uni.getMenuButtonBoundingClientRect();
    }
    result.statusBarHeight = statusBar;
    if (menu && menu.top > 0) {
      // 让顶栏与微信右上角原生胶囊完美齐平，100% 避开 iPhone 刘海/灵动岛
      result.navTopPx = Math.max(statusBar + 4, menu.top);
      result.navHeightPx = Math.max(32, menu.height);
      if (sys && sys.windowWidth && menu.left > 0) {
        result.capsuleRightPx = Math.max(88, Math.ceil(sys.windowWidth - menu.left + 8));
      }
    } else {
      result.navTopPx = statusBar + 8;
      result.capsuleRightPx = 96;
    }
  } catch (e) {
    result.navTopPx = 48;
    result.capsuleRightPx = 96;
  }
  // #endif

  return result;
}
