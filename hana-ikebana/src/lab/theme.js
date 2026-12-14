export const css = `
#sh-photo {
  width:min(924px,calc(100vw - 26px));max-width:none;max-height:calc(100dvh - 30px);
  padding:0;border:0;margin:auto;box-sizing:border-box;
  background:#fdfbf6;color:#292e27;border-radius:15px;
  box-shadow:0 24px 80px #17221738;overflow:auto;overscroll-behavior:contain;
  text-align:left;line-height:1.5;font:14px/1.5 "Microsoft Yahei",sans-serif;
  --lab-accent:#394f3d;--lab-muted:#62695e;--lab-line:#dcdcd1;
}
#sh-photo::backdrop{background:#17211661;backdrop-filter:blur(5px)}
#sh-photo *{box-sizing:border-box;letter-spacing:normal}
#sh-photo [hidden]{display:none!important}
#sh-photo :is(button,input,select){font:inherit;color:inherit;min-width:0;box-shadow:none}
#sh-photo button{display:inline-flex;align-items:center;justify-content:center;min-height:44px;width:auto;padding:5px 12px;border:0;border-radius:7px;cursor:pointer;background:transparent;white-space:nowrap}
#sh-photo button:hover{background:#e9ede4}
#sh-photo button[aria-pressed="true"]{background:#e0e7db;color:#29442c;font-weight:600}
#sh-photo button:disabled{opacity:.4;cursor:default}
#sh-photo :focus-visible{outline:2px solid #6e8b6f;outline-offset:2px}
#sh-photo .ph-bar,#sh-photo .ph-end,#sh-photo .ph-row{display:flex;align-items:center;justify-content:space-between;gap:8px}
#sh-photo .ph-bar{padding:15px 21px 11px 26px;border-bottom:1px solid var(--lab-line)}
#sh-photo .ph-title{font:500 23px/1.5 'Songti SC','SimSun',serif;letter-spacing:.1em}
#sh-photo .ph-close{font:300 26px/1 Arial;min-width:44px}
#sh-photo .ph-main{padding:20px 26px;display:grid;grid-template-columns:minmax(0,1fr) minmax(210px,30%);gap:24px}
#sh-photo .ph-figure{min-width:0}
#sh-photo .ph-mount{display:flex;align-items:center;justify-content:center;border-radius:7px;background:#efede6;min-height:300px;height:min(44dvh,430px);overflow:hidden}
#sh-photo canvas{position:static;display:block;max-width:100%;max-height:100%;touch-action:none;user-select:none;width:auto;height:auto;pointer-events:auto}
#sh-photo .ph-camera{cursor:crosshair;outline-offset:-3px}
#sh-photo .ph-tools{display:flex;align-items:center;flex-wrap:wrap;padding-top:9px;gap:2px}
#sh-photo .ph-space{flex:1}
#sh-photo .ph-adjust{display:flex;align-items:center;gap:11px;color:var(--lab-muted);font-size:13px;min-height:41px}
#sh-photo input[type=range]{flex:1;width:auto;accent-color:var(--lab-accent);cursor:pointer;margin:0;height:36px}
#sh-photo .ph-tools button{min-width:44px}
#sh-photo .ph-side{display:flex;flex-direction:column;gap:10px}
#sh-photo .ph-preview{background:#f1efe9;background-image:repeating-conic-gradient(#e6e5dc 0% 25%,transparent 0% 50%);background-size:18px 18px;border-radius:7px;display:flex;align-items:center;justify-content:center;min-height:116px;height:min(20dvh,185px);padding:10px;overflow:hidden}
#sh-photo .ph-side label{display:flex;flex-direction:column;align-items:flex-start;gap:5px;flex:1;min-width:0;color:var(--lab-muted);font-size:13px}
#sh-photo .ph-side :is(input,select){display:block;width:100%;height:43px;background:#fffefa;padding:0 9px;border:1px solid var(--lab-line);border-radius:6px;color:#2e362c;font-size:15px;appearance:auto;user-select:text}
#sh-photo .ph-side .ph-paint{flex:0 0 58px}
#sh-photo input[type=color]{cursor:pointer;padding:4px}
#sh-photo .ph-note{font-size:13px;color:var(--lab-muted)}
#sh-photo .ph-advice{min-height:38px;padding-top:2px}
#sh-photo .ph-end{padding:11px 26px 14px;gap:16px;border-top:1px solid var(--lab-line)}
#sh-photo .ph-ok{background:var(--lab-accent);color:#fff;padding:7px 22px}
#sh-photo .ph-ok:hover{background:#243d2b}
@media(max-width:730px){
  #sh-photo{width:min(500px,100vw - 18px);max-height:calc(100dvh - 18px)}
  #sh-photo .ph-bar{padding:6px 10px 5px 16px}
  #sh-photo .ph-title{font-size:19px}
  #sh-photo .ph-main{display:flex;flex-direction:column;padding:12px 14px;gap:9px}
  #sh-photo .ph-mount{height:min(34dvh,360px);min-height:166px}
  #sh-photo .ph-side{display:grid;grid-template-columns:32% minmax(0,1fr);gap:8px 12px}
  #sh-photo .ph-preview{grid-row:1/3;height:144px}
  #sh-photo .ph-side :is(input,select){font-size:16px;height:41px}
  #sh-photo .ph-tools{gap:0;padding-top:6px}
  #sh-photo .ph-tools button{padding-inline:5px;font-size:13px}
  #sh-photo .ph-adjust{min-height:32px}
  #sh-photo .ph-side .ph-paint{flex-basis:49px}
  #sh-photo .ph-tip{grid-column:1/3}
  #sh-photo .ph-advice{min-height:19px}
  #sh-photo .ph-end{padding:9px 14px;position:sticky;bottom:0;background:#fdfbf6}
  #sh-photo .ph-ok{padding:6px 14px}
  #sh-photo .ph-note{font-size:12px}
}
`
