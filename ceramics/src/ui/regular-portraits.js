// Small illustrated portraits for the shop book. Colours come from the same
// character records as the visitor models. All paths are local artwork.
const colour = value => "#" + Number(value).toString(16).padStart(6,"0");
const hairstyles = {
  grandma_lin: "M17 33 Q12 18 27 15 Q44 5 54 21 Q61 28 53 37 L50 29 Q41 29 31 20 Q28 28 20 30 L18 37Z",
  miss_hanami: "M15 36 Q9 10 36 11 Q58 9 55 41 Q50 39 47 26 Q37 31 28 24 Q23 33 15 36",
  xiaoman: "M14 41 Q8 12 34 12 Q57 12 55 41 L49 33 L46 27 L43 31 L34 31 L32 25 L29 31 L22 31 L20 36Z",
  luchuan: "M15 35 L12 26 L15 24 Q12 16 30 15 L28 11 Q41 9 48 16 L54 16 L53 22 Q59 30 53 37 L50 35 L46 25 Q31 32 25 26 L21 26 L19 36Z",
  azhe: "M15 37 Q10 21 20 18 C22 9 33 14 36 12 Q49 9 51 19 Q59 22 54 37 L50 34 L46 26 Q38 33 34 28 Q30 34 22 27 L19 35Z",
  kazama: "M14 39 Q9 14 34 13 Q60 10 54 42 L49 32 L48 25 Q36 32 24 29 L20 35 L19 44Z"
};
export function portrait(npc) {
  if (!npc?.appearance || !Object.hasOwn(hairstyles,npc.id)) return "";
  const hair=colour(npc.appearance.hairColor), coat=colour(npc.appearance.coatColor);
  const old=npc.id==="grandma_lin", artist=npc.id==="xiaoman", florist=npc.id==="miss_hanami";
  const glasses=old || npc.id==="luchuan";
  return `<svg class="customer-face" viewBox="0 0 70 72" aria-hidden="true" stroke="#583a2d" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">
    <circle cx="35" cy="37" r="32" fill="#f5deb3" stroke="#dfc59c"/>
    <circle cx="35" cy="37" r="28" fill="#fff1ce" stroke="none"/>
    ${old?'<path d="M26 15C19-1 54-3 43 16" fill="#ece8db"/><path d="M27 14Q34 11 44 14" stroke="#927352" stroke-width="4"/>':""}
    ${florist||artist?'<path d="M17 25Q18 40 10 49Q14 60 32 55H45Q58 54 60 48Q54 41 54 26" fill="'+hair+'"/>':""}
    <path d="M14 60 Q15 49 34 49 Q54 48 56 60 Q37 78 14 60Z" fill="${coat}"/>
    <path d="M26 52L35 64L44 52" fill="#fff4d9"/>
    <path d="M18 35 Q11 32 14 40 Q14 43 19 43 Q23 54 35 54 Q47 54 51 43 Q57 42 56 37 Q56 34 52 35 Q53 17 35 17 Q17 17 18 35Z" fill="#ffe0bd"/>
    <path d="${hairstyles[npc.id]}" fill="${hair}"/>
    <path d="M24 20Q31 14 41 17" fill="none" stroke="#fff7df" opacity=".5" stroke-width="2.4"/>
    <path d="M22 42h4M44 42h4" stroke="#ed9984" stroke-width="3.5" opacity=".72"/>
    <path d="M26 33q2-2 5 0M39 33q3-2 5 0M32 45q3 3 6 0" fill="none"/>
    ${old?'<path d="M26 39q2-3 4 0M40 39q2-3 4 0" fill="none"/>':'<path d="M28 37v2M42 37v2" stroke-width="3"/>'}
    ${glasses?'<g fill="none" stroke-width="1.3"><circle cx="28" cy="39" r="5.2"/><circle cx="42" cy="39" r="5.2"/><path d="M33 38q2-2 4 0M22 38l-4-2M48 38l4-2"/></g>':""}
    ${florist?'<path d="M49 21c-5-7 5-9 5-3 7-4 8 5 2 5 3 6-5 8-6 2-6 2-7-4-1-4" fill="#ffe4db"/><circle cx="52" cy="22" r="2" fill="#ffbd75"/>':""}
    ${artist?'<path d="M12 25Q9 10 30 8L30 4L35 4L35 8Q56 9 57 22Q32 14 12 25" fill="#af553e"/>':""}
    ${npc.id==="kazama"?'<path d="M15 20L20 9Q24 6 35 9Q49 5 52 14L54 20" fill="#ab835f"/><path d="M8 21Q34 15 62 21Q71 28 34 25Q2 29 8 21" fill="#c99e76"/>':""}
    <path d="M9 33v6m-3-3h6M60 43v6m-3-3h6" stroke="#bd803c" stroke-width="1.5"/>
  </svg>`;
}
