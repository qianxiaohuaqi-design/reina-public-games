import { decorateMenu, initAtelier } from "./ui/atelier.js";
import { initPotteryCore } from "./core/pottery-core.js";
import { initCottageArchitecture } from "./core/cottage-architecture.js";
import { initGlbLoader } from "./core/glb-loader.js";
import { initCottageProps } from "./core/cottage-props-loader.js";
import { initCasualStudio } from "./modes/casual-studio.js";
import { initShopTycoon } from "./modes/shop-tycoon.js";

decorateMenu();
document.getElementById("hubHomeBtn").href = "/";
const bootRetry = document.getElementById("bootRetry");
bootRetry.addEventListener("click", () => window.location.reload());

function showStartupError() {
  const title = document.getElementById("titleScreen");
  title.classList.remove("ts-live");
  title.classList.add("boot-error");
  document.getElementById("bootLoaderText").textContent = "3D 场景启动失败。请重新加载，或返回游戏大厅。";
  bootRetry.hidden = false;
}

try {
  initPotteryCore();
  const engine = window.__ceramicsEngine;
  if (engine?.getThreeContext().threeOK) {
    initCottageArchitecture();
    const glbCtrl = initGlbLoader();
    // 角色先加载，家具分批请求。
    Promise.resolve(glbCtrl?.readyPromise)
      .finally(() => initCottageProps().catch((err) => console.warn("[cottage-props] init failed:", err)));
    initCasualStudio({engine});
    initShopTycoon({engine});
    initAtelier(engine);
  } else {
    showStartupError();
  }
} catch (err) {
  console.error("[ceramics] startup failed", err);
  showStartupError();
}
