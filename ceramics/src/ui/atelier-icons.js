// Enamel miniatures. All shapes are authored in a 32-unit grid with a shared ink outline.
const cream='#fff3ce', blue='#82bbce', jade='#6ab49c', fern='#407569', gold='#f7bd59', brown='#975b37', red='#dc8055';
const path = (d,fill='none') => '<path d="'+d+'" fill="'+fill+'"/>';
const dot = (x,y,r,fill) => '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'"/>';
const shine = d => '<path d="'+d+'" stroke="#fff9de" stroke-width="1.9"/>';
const icons = {
  map:path('M3 7L12 3L21 7L29 3V25L21 29L12 25L3 29Z',cream)+path('M12 3L21 7V29L12 25Z',jade)+path('M6 17L9 14M14 14L16 16M20 16L23 13')+dot(25,11,2,red),
  mail:path('M3 7H29V26H3Z',cream)+path('M3 26L15 15L29 26M3 7L16 17L29 7',gold)+dot(16,17,3,red),
  flower:path('M8 17H24L21 29H11Z',red)+path('M16 18V9L12 6M16 13Q25 14 26 7Q19 6 16 13',fern)+dot(9,7,5,cream)+dot(9,7,2,gold),
  swing:path('M3 4Q8 1 29 4M9 4L7 22M23 4L25 22')+path('M5 21H27V26H5Z',gold)+path('M12 4Q8 12 3 10Q3 3 12 4',jade),
  bench:path('M5 23V28M27 23V28M5 9V19M27 9V19')+path('M3 6H29V15H3ZM2 19H30V23H2Z',gold)+path('M5 10H27'),
  water:path('M3 19Q16 34 29 19Z',jade)+path('M2 19H30V22H2Z',cream)+path('M16 19V5M16 17Q10 3 5 11M16 17Q24 3 27 11')+dot(16,4,2,blue)+dot(5,13,2,blue)+dot(27,13,2,blue),
  clay:path('M3 22Q6 8 12 9Q22 2 28 16Q33 26 19 27Q1 28 3 22Z',red)+path('M9 16Q13 11 21 12M10 21Q14 19 15 20')+shine('M21 16L24 17'),
  bowl:path('M2 12Q5 26 16 26Q27 26 30 12Z',jade)+path('M12 26V28H20V26',cream)+path('M2 12C2 6 30 6 30 12S2 18 2 12Z',cream)+shine('M8 18L10 21'),
  vase:path('M11 3H21V7Q17 12 23 15Q30 20 23 28H9Q2 20 9 15Q15 12 11 7Z',blue)+path('M11 7H21M7 19Q16 23 25 19L25 23Q16 26 7 23Z',cream)+shine('M11 17L13 15'),
  paw:path('M6 23Q6 19 13 14Q17 11 20 15Q31 25 23 28Q20 29 16 27Q8 30 6 23Z',red)+dot(5,14,3,red)+dot(12,7,3,red)+dot(21,7,3,red)+dot(27,14,3,red),
  fire:path('M14 2Q29 10 27 19C26 34 5 32 4 19Q3 14 9 9L10 16Q16 11 14 2Z',red)+path('M17 15Q26 25 17 29Q8 27 13 20L14 22Q17 20 17 15Z',gold),
  ribbon:path('M6 24L2 29L10 28L15 22M24 23L29 30L21 28L17 22',red)+dot(16,14,12,gold)+path('M10 14L15 18L23 9'),
  smooth:path('M3 21L19 5Q23 1 28 7Q31 11 27 14L12 28Q5 29 3 21Z',gold)+path('M10 15L18 22M3 21L11 27',red)+dot(23,10,2,cream),
  close:path('M8 8L24 24M24 8L8 24'),

  cup:path('M22 12Q31 9 29 17Q28 22 22 22',gold)+path('M4 11Q3 28 12 28H18Q25 27 25 11Z',jade)+path('M4 12Q15 16 25 12Q25 7 14 7Q4 7 4 12Z',cream)+path('M9 11Q15 9 20 11',brown)+shine('M8 17q0 4 2 6m1-18l-1-3m7 3l1-3'),
  pot:path('M10 5H22L21 10Q30 15 27 23L23 28H9L5 23Q2 15 11 10Z',red)+path('M6 16Q16 19 26 16L27 22Q16 25 5 22Z',cream)+path('M8 7L9 3H23L24 7Z',gold)+shine('M9 14l2-2'),
  home:path('M6 14V28H26V14L16 6Z',cream)+path('M3 14L16 3L29 14L26 17L16 9L6 17Z',red)+path('M12 28V19Q16 15 20 19V28Z',jade),
  walk:path('M10 5L24 2V27L10 30Z',jade)+path('M10 6H5V26H10M24 26H29')+dot(19,17,1.5,gold)+path('M4 15H15M10 10L15 15L10 20',cream),
  yard:path('M5 28V18H27V28Z',cream)+path('M16 26V11M15 17Q3 18 3 7Q14 6 15 17ZM16 13Q16 2 28 3Q28 13 16 13Z',jade)+path('M7 28V18L10 15L13 18V28ZM19 28V18L22 15L25 18V28Z',gold),
  book:path('M4 4H24Q27 4 27 8V27L6 28Q3 28 3 25Z',jade)+path('M7 22H27V28H6Q2 24 7 22Z',cream)+path('M19 22V30L22 28L25 30V22Z',red)+path('M9 4V22M14 10H22M14 14H20')+shine('M6 7V17'),
  gear:path('M13 3H19L20 7L23 8L27 7L30 13L26 16V18L29 21L25 26L21 24L19 25L18 29H12L11 25L9 24L5 26L2 20L6 17V15L2 12L5 7L9 8L12 7Z',gold)+dot(16,16,7,cream)+dot(16,16,3.8,jade)+shine('M12 11L14 10'),
  medal:path('M8 18L5 30L12 27L16 31L18 19M18 18L22 30L25 27L29 28L24 15',red)+dot(16,13,11,gold)+path('M16 5L18 10L24 11L20 15L21 21L16 18L11 21L12 15L8 11L14 10Z',cream),
  shelf:path('M3 4H29V28H3ZM3 16H29',gold)+path('M8 7H14L13 10Q17 13 13 16H8Q5 13 9 10ZM19 19H24L23 22Q28 24 24 28H18Q14 25 19 22Z',jade)+path('M18 10H26Q26 16 22 16Q18 16 18 10Z',red),
  pen:path('M9 20L23 4Q27 0 30 5L15 23Z',gold)+path('M8 19Q5 19 5 23Q5 27 2 28Q13 30 15 23L11 19Z',jade)+path('M8 18L13 14L19 20L15 24Z',cream),
  sun:dot(16,16,8,gold)+path('M16 1V5M16 27V31M1 16H5M27 16H31M5 5L8 8M24 24L27 27M5 27L8 24M24 8L27 5')+shine('M11 15q0-3 3-4'),
  moon:path('M22 4C5 0 0 20 11 27Q23 33 29 21Q20 24 17 15Q16 8 22 4Z',gold)+path('M25 3L27 8L31 10L27 11L25 16L23 11L19 10L23 8Z',cream),
  camera:path('M4 9H9L11 5H21L23 9H28Q30 9 30 12V24Q30 27 27 27H5Q2 27 2 24V12Q2 9 4 9Z',jade)+dot(16,17,7,cream)+dot(16,17,4,blue)+shine('M6 12H8'),
  star:path('M16 1L20 12L30 16L20 20L16 31L12 20L2 16L12 12Z',gold),
  note:path('M11 22V7L26 3V18M11 12L26 8',gold)+dot(7,23,4.5,jade)+dot(22,20,4.5,red),
  arrow:path('M16 7L5 16L16 25V20H28V12H16Z',cream),
  reset:path('M7 10A12 12 0 1 1 5 20M5 4V13H14')+dot(16,16,3,jade),
  magnify:path('M18 21L26 29L29 26L21 18',brown)+dot(13,13,10,cream)+path('M8 13H18M13 8V18'),
  heart:path('M16 28Q1 17 3 10C4 3 13 3 16 10C19 3 28 3 29 10Q31 17 16 28Z',red)+shine('M7 11Q7 9 10 8'),
  lens:dot(16,16,10,cream)+dot(16,16,4,jade)+path('M16 2V9M16 23V30M2 16H9M23 16H30'),
  help:dot(16,16,13,cream)+path('M10 12Q10 7 16 7Q22 7 22 12Q22 15 16 17V19')+dot(16,24,1,red),
  pause:path('M6 6H13V26H6ZM19 6H26V26H19Z',gold),
  full:path('M4 12V4H12M20 4H28V12M4 20V28H12M20 28H28V20'),
};
export function icon(key) {
  return '<svg class="enamel" viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="#56392b" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+icons[key]+'</svg>';
}
