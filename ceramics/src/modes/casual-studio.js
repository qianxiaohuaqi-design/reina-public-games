import "../styles/casual-studio.css";
import { evaluatePotteryAgainstPrompt, readPotteryChallenge, CLASSIC_PRACTICE_CHALLENGES } from "./sketch-analyzer.js";

export function initCasualStudio({ engine }) {
  const button = document.getElementById("casualModeBtn");
  const modal = document.createElement("div");
  modal.className = "casual-modal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-labelledby", "practiceTitle");
  modal.innerHTML = `
    <div class="casual-card">
      <div class="casual-head">
        <h3 id="practiceTitle">陶艺练习</h3>
        <button type="button" class="btn small ghost" id="closePractice">关闭</button>
      </div>
      <div class="casual-body">
        <div class="prompt-preview-box">
          <img class="prompt-preview-img" alt="练习参考图"/>
          <div class="prompt-preview-meta">
            <h4></h4><p></p>
            <div class="prompt-pill-row"><span class="prompt-pill"></span></div>
          </div>
        </div>
        <p class="casual-intro" role="status"></p>
        <div class="practice-actions">
          <button type="button" class="btn ghost" id="nextPractice">换一题</button>
          <button type="button" class="btn ghost" id="scorePractice">对照打分</button>
          <button type="button" class="btn primary" id="tryPractice">继续做陶</button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(modal);
  const el = selector => modal.querySelector(selector);
  const status = el(".casual-intro");
  let index = 0;
  let target;
  let previous;
  function preview() {
    target = readPotteryChallenge(CLASSIC_PRACTICE_CHALLENGES[index]);
    el("img").src = target.image;
    el("h4").textContent = target.title;
    el(".prompt-preview-meta p").textContent = target.desc + "，" + target.patternHint + "。";
    el(".prompt-pill").textContent = "参考釉色 · " + target.glazeHint;
    status.textContent = "照着图样做陶，再点「练习」给当前作品打分。换题不会重置陶坯，也不影响委托。";
  }
  el("#scorePractice").onclick = () => {
    const snapshot = engine.getStateSnapshot();
    if (snapshot.firing >= 0) {
      status.textContent = "窑火正旺，等出窑后再来打分吧。";
      return;
    }
    const r = evaluatePotteryAgainstPrompt(snapshot, target, target.sampleProfile);
    status.textContent = `${r.grade} · ${r.total} 分　器型 ${r.shapeScore}/45　釉色 ${r.glazeScore}/30　工艺 ${r.craftScore}/25。${r.summary}`;
  };
  el("#nextPractice").onclick = () => {
    index = (index + 1) % CLASSIC_PRACTICE_CHALLENGES.length;
    preview();
  };
  function close() {
    modal.classList.remove("show");
    previous?.focus({preventScroll:true});
  }
  el("#closePractice").onclick = el("#tryPractice").onclick = close;
  modal.onkeydown = event => {
    if (event.key === "Escape") { event.stopPropagation(); close(); }
  };
  modal.onclick = event => { if (event.target === modal) close(); };
  button.addEventListener("click", () => {
    previous = document.activeElement;
    preview();
    modal.classList.add("show");
    el("#tryPractice").focus();
  });
}
