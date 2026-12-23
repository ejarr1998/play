/**
 * The 20 koi people play as. Each starts from a real koi variety (its colors and markings) and
 * gets a face and one thing to wear. Drawn as SVG strings so they cost nothing to load.
 * They face right in a 240x200 box.
 */
const INK = '#0d1b3a';
type Mood = 'bold' | 'calm' | 'sly' | 'wide' | 'fierce' | 'happy';

interface Look {
  name: string;
  /** The koi variety it is based on. */
  kind: string;
  base: string;
  belly: string;
  fin: string;
  marks: string;
  mood: Mood;
  /** Long flowing fins. */
  long?: boolean;
  wear?: string;
  /** Drawn behind the body. */
  back?: string;
}

const o = `stroke="${INK}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"`;
const thin = `stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;
const p = (d: string, fill: string, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const dot = (x: number, y: number, r: number, c: string, extra = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" ${extra}/>`;

/** Rows of scales over the back half, as a net (`c` lines) with optional filled centers. */
const net = (c: string, w = 2.5, fill = 'none', top = 48, bottom = 128) => {
  let d = '';
  for (let r = 0, y = top; y < bottom; r++, y += 12) for (let x = 54 + (r % 2) * 9; x < 142; x += 18) d += `M${x} ${y - 6}q10 6 0 13`;
  return `<path d="${d}" fill="${fill}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
};
const saddle = (c: string) => p('M84 40C78 64 88 84 108 82C126 80 130 60 124 40Z', c);
const rump = (c: string) => p('M46 70C54 92 60 108 76 104C84 90 76 66 64 56Z', c);
const cap = (c: string) => p('M146 40C142 62 154 78 172 74C188 70 194 60 190 44Z', c);

export const KOI: Look[] = [
  { name: 'Ace', kind: 'Kohaku', base: '#fffaf0', belly: '#e6dcc8', fin: '#f7d9cf', mood: 'bold', marks: saddle('#e63a24') + rump('#e63a24') + cap('#e63a24'),
    wear: `<g transform="translate(-4 -9)">${p('M148 58C164 48 186 54 199 72L196 84C184 68 164 62 147 70Z', '#fff', o)}${dot(176, 63, 5.5, '#e63a24')}${p('M148 62C132 48 124 52 112 40C122 62 130 66 146 68ZM147 68C134 70 126 80 114 80C126 90 138 82 149 72Z', '#fff', o)}</g>` },
  { name: 'Sol', kind: 'Tancho', base: '#ffffff', belly: '#dfe6ee', fin: '#eef3f8', mood: 'calm', marks: dot(160, 58, 21, '#e63a24'),
    wear: p('M160 82L134 76', 'none', `stroke="${INK}" stroke-width="6" stroke-linecap="round"`) + p('M156 77H207L204 98C198 111 170 112 162 99Z', INK, o) + p('M168 84H182L172 100C167 97 167 90 168 84ZM188 84H194L184 102H179Z', '#6fa8dc') },
  { name: 'Shogun', kind: 'Showa', base: '#1c2747', belly: '#111a33', fin: '#e8e2d4', mood: 'fierce', marks: saddle('#e63a24') + p('M58 104C76 96 96 112 92 130C72 134 58 122 58 104Z', '#fffaf0') + p('M146 100C160 104 176 124 160 146L210 140V96Z', '#fffaf0'),
    wear: p('M134 78C132 40 160 26 182 38C198 48 204 62 204 76C182 64 156 66 134 78Z', '#b3202c', o) + p('M134 78C156 66 182 64 204 76L208 86C184 74 154 76 128 90Z', '#f7b733', o) + p('M176 44C160 30 160 10 146 2C140 24 150 46 172 54ZM182 44C192 32 204 26 210 12C222 32 208 52 188 56Z', '#f7b733', o) + dot(180, 52, 7, '#fffaf0', thin) + p('M130 88C120 96 116 108 120 118L138 108Z', '#b3202c', o) },
  { name: 'Duchess', kind: 'Sanke', base: '#fffaf0', belly: '#e6dcc8', fin: '#f4c9cf', mood: 'sly', marks: saddle('#e63a24') + rump('#e63a24') + dot(134, 58, 7, INK) + dot(72, 116, 6, INK) + dot(110, 100, 8, INK) + dot(92, 60, 5, INK),
    wear: p('M144 52L140 26L154 38L164 18L174 38L190 28L186 54C172 46 158 46 144 52Z', '#f7b733', o) + dot(164, 40, 4.5, '#e63a24') + [[143, 144], [152, 138], [160, 131], [166, 122]].map(([x, y]) => dot(x, y, 6, '#fff', thin)).join('') },
  { name: 'Midas', kind: 'Yamabuki Ogon', base: '#ffc93c', belly: '#e59a1c', fin: '#ffe08a', mood: 'bold', marks: net('#e08f14', 3) + p('M90 54C120 46 150 48 170 56C146 56 116 56 90 66Z', '#fff3bd'),
    wear: p('M140 54L132 16L150 30L164 8L178 30L198 20L190 58C172 46 156 46 140 54Z', '#e63a24', o) + p('M139 50C156 42 174 42 192 53L190 64C172 52 156 52 141 60Z', '#fffaf0', o) + dot(133, 15, 5, '#6fa8dc', thin) + dot(164, 8, 5, '#6fa8dc', thin) + dot(198, 19, 5, '#6fa8dc', thin) },
  { name: 'Echo', kind: 'Asagi', base: '#7ea8d6', belly: '#f0763a', fin: '#f59a5e', mood: 'happy', marks: net('#24477f', 3, '#a9c8ea') + p('M40 124C80 128 120 124 160 122C180 122 200 116 208 110V160H40Z', '#f0763a'),
    wear: `<path d="M136 92C130 44 160 32 180 44" fill="none" stroke="${INK}" stroke-width="13" stroke-linecap="round"/><path d="M136 92C130 44 160 32 180 44" fill="none" stroke="#e63a24" stroke-width="6" stroke-linecap="round"/>` + `<ellipse cx="137" cy="98" rx="14" ry="19" fill="#e63a24" ${o}/><ellipse cx="137" cy="98" rx="6" ry="10" fill="#fffaf0"/>` },
  { name: 'Riot', kind: 'Shusui', base: '#a9c4dd', belly: '#e9eef2', fin: '#f0763a', mood: 'fierce', marks: p('M60 108C90 98 130 102 150 118C120 134 80 132 60 108Z', '#f0763a') + [62, 78, 94, 110, 126].map((x, i) => dot(x, 74 - i * 4, 8, '#2b4f86')).join(''),
    back: p('M84 66L78 28L98 42L106 8L122 32L138 2L148 32L168 12L170 44L186 36L180 66Z', '#e63a24', o), wear: `<circle cx="150" cy="118" r="7" fill="none" stroke="${INK}" stroke-width="7"/><circle cx="150" cy="118" r="7" fill="none" stroke="#ffc93c" stroke-width="3.5"/>` },
  { name: 'Bandit', kind: 'Shiro Utsuri', base: '#fffaf0', belly: '#dfe3ea', fin: '#cfd8e6', mood: 'sly', marks: p('M76 40C70 70 86 90 70 128C100 130 116 104 108 82C104 66 116 54 120 40Z', INK) + p('M126 110C140 108 150 130 142 154H112C126 142 116 118 126 110Z', INK),
    wear: p('M142 74C160 66 188 68 208 84C210 102 196 112 182 106C172 112 154 110 146 100C132 104 122 98 112 104C118 92 116 86 108 80C122 82 132 80 142 74Z', '#e63a24', o) },
  { name: 'Hornet', kind: 'Ki Utsuri', base: '#ffc62e', belly: '#e59a1c', fin: '#1c2747', mood: 'bold', marks: [58, 88, 118].map((x) => p(`M${x} 36C${x + 14} 70 ${x + 10} 120 ${x - 4} 160H${x + 14}C${x + 28} 120 ${x + 30} 70 ${x + 16} 36Z`, INK)).join(''),
    wear: p('M136 84C140 76 146 70 152 70L150 104C144 102 138 96 136 84Z', '#7a4a2a', o) + `<rect x="150" y="68" width="56" height="42" rx="20" fill="#e63a24" ${o}/><rect x="157" y="75" width="42" height="28" rx="14" fill="#bfe3f7" ${thin}/>` },
  { name: 'Domino', kind: 'Bekko', base: '#fffaf0', belly: '#e6dcc8', fin: '#e8edf2', mood: 'calm', marks: [[70, 84, 9], [92, 64, 11], [100, 108, 10], [124, 84, 9], [128, 128, 8], [78, 122, 7]].map(([x, y, r]) => dot(x, y, r, INK)).join(''),
    wear: `<ellipse cx="166" cy="54" rx="42" ry="9" transform="rotate(8 166 54)" fill="${INK}" ${o}/>` + p('M140 50C136 14 162 6 178 14C194 20 196 38 192 58C174 48 158 46 140 50Z', '#24345f', o) + p('M139 42C158 38 176 42 193 50L192 58C174 50 158 46 140 50Z', '#e63a24') },
  { name: 'Oracle', kind: 'Goshiki', base: '#7d5a92', belly: '#4d3766', fin: '#c9a4d8', mood: 'calm', marks: net('#2c1d44', 3, '#a07cb4') + saddle('#c23350'),
    wear: p('M134 66C130 32 160 20 182 30C202 38 206 58 200 74C180 58 156 56 134 66Z', '#1d7f86', o) + p('M138 48C156 34 184 42 201 62M136 58C150 40 172 34 188 34', 'none', thin) + p('M184 30C180 14 188 4 196 0C202 12 200 26 192 34Z', '#ffc93c', o) + dot(186, 44, 8, '#e63a24', o) },
  { name: 'Drifter', kind: 'Chagoi', base: '#b9814f', belly: '#8d5c36', fin: '#d9ab7c', mood: 'calm', marks: net('#7d4f2b', 2.5),
    wear: p('M112 70C140 50 158 18 170 8C180 24 196 48 222 74C186 58 148 58 112 70Z', '#ecd08c', o) + p('M170 8C164 28 152 48 140 60M170 8C172 28 174 44 174 58M170 8C182 30 192 48 202 62', 'none', `stroke="#b08a3e" stroke-width="3" stroke-linecap="round"`) + p('M204 118L228 108', 'none', `stroke="${INK}" stroke-width="4" stroke-linecap="round"`) + p('M224 110C228 96 238 98 236 106C234 112 230 112 226 110Z', '#6bb37c', thin) },
  { name: 'Colonel', kind: 'Karashi', base: '#e8bd4e', belly: '#bf8f2b', fin: '#f3d88d', mood: 'wide', marks: net('#c4932c', 2.5),
    wear: `<circle cx="178" cy="90" r="22" fill="none" stroke="${INK}" stroke-width="9"/><circle cx="178" cy="90" r="22" fill="none" stroke="#ffe9a8" stroke-width="4"/>` + p('M162 106C152 124 150 134 156 146', 'none', `stroke="${INK}" stroke-width="3"`) + p('M202 112C186 106 170 114 160 126C174 130 190 130 200 122C206 130 218 130 228 122C224 112 212 106 202 112Z', '#fffaf0', o) },
  { name: 'Maple', kind: 'Ochiba', base: '#9fb0bd', belly: '#74869a', fin: '#c98a4b', mood: 'happy', marks: saddle('#a55a2c') + rump('#a55a2c') + net('#6b7c90', 2),
    wear: `<g transform="translate(160 32) rotate(18) scale(.62)">${p('M0 40L-3 16L-24 22L-20 12L-40 2L-30 -4L-36 -20L-20 -14L-14 -20L-20 -40L-8 -32L0 -52L8 -32L20 -40L14 -20L20 -14L36 -20L30 -4L40 2L20 12L24 22L3 16Z', '#e63a24', `stroke="${INK}" stroke-width="6.500" stroke-linejoin="round"`)}</g>` },
  { name: 'Plume', kind: 'Kujaku', base: '#fff3dc', belly: '#e6d3b0', fin: '#f0a04b', mood: 'sly', marks: saddle('#f0763a') + cap('#f0763a') + rump('#f0763a') + net('#3b3550', 2.5),
    back: [[-34, 92, 40], [-12, 116, 22], [12, 142, 14], [34, 168, 20]].map(([a, x, y]) => `<g transform="translate(${x} ${y + 26}) rotate(${a})">${p('M0 34C-20 14 -16 -26 0 -38C16 -26 20 14 0 34Z', '#1d8f86', o)}${dot(0, -12, 9, '#ffc93c')}${dot(0, -12, 5, '#24477f')}</g>`).join('') },
  { name: 'Ghost', kind: 'Platinum Ogon', base: '#eef3fb', belly: '#c3d0e4', fin: '#ffffff', mood: 'wide', marks: net('#c9d6ea', 2.5),
    wear: p('M130 128C150 142 176 144 198 130L202 144C178 160 148 158 126 142Z', '#6d8fd0', o) + p('M130 134C112 138 108 156 88 160C96 170 120 172 138 148Z', '#6d8fd0', o) },
  { name: 'Dragon', kind: 'Kumonryu', base: '#1a2342', belly: '#0f1730', fin: '#33457a', mood: 'fierce', marks: p('M52 96C70 74 92 92 84 108C76 120 62 112 66 102M96 60C120 50 140 66 128 82C118 94 104 86 108 76M100 124C120 108 142 118 138 134', 'none', 'stroke="#fffaf0" stroke-width="13" stroke-linecap="round"'),
    wear: p('M150 54C140 38 142 18 128 6C152 6 168 26 168 50ZM176 52C176 36 186 22 182 6C200 18 202 40 192 60Z', '#f7b733', o) + p('M202 124C222 128 226 146 214 158M196 128C208 142 202 158 188 164', 'none', `stroke="#f7b733" stroke-width="5" stroke-linecap="round"`) },
  { name: 'Silk', kind: 'Butterfly', base: '#fde4ea', belly: '#f0b7c8', fin: '#f7a8b8', long: true, mood: 'happy', marks: saddle('#e8607f') + rump('#e8607f'),
    wear: `<g transform="translate(158 40)" ${thin}>${[-60, -30, 0, 30, 60].map((a) => `<path transform="rotate(${a})" d="M0 12C-12 0 -10 -22 0 -32C10 -22 12 0 0 12Z" fill="${a % 60 ? '#fff' : '#fbc7d0'}"/>`).join('')}<circle cy="8" r="6" fill="#f7b733"/></g>` },
  { name: 'Captain', kind: 'Benigoi', base: '#d92f2a', belly: '#9d1a28', fin: '#f26a4e', mood: 'bold', marks: net('#a81e26', 2.5),
    wear: p('M116 62C120 34 136 16 160 14C190 12 210 34 220 70C200 54 176 50 156 52C142 52 128 56 116 62Z', '#17213d', o) + p('M116 62C128 56 142 52 156 52C176 50 200 54 220 70', 'none', 'stroke="#f7b733" stroke-width="5" stroke-linecap="round"') + dot(168, 32, 8, '#fffaf0') + p('M156 42L180 46M180 40L157 48', 'none', 'stroke="#fffaf0" stroke-width="4" stroke-linecap="round"') + p('M140 72L204 104', 'none', `stroke="${INK}" stroke-width="5"`) + `<ellipse cx="177" cy="91" rx="18" ry="17" fill="${INK}"/>` },
  { name: 'Jade', kind: 'Midorigoi', base: '#6bb37c', belly: '#3f8558', fin: '#a7d8a5', mood: 'fierce', marks: net('#3f8558', 2.5),
    wear: p('M132 80C130 52 158 44 180 52C194 58 202 66 205 78C184 68 158 68 132 80ZM134 104C158 114 184 114 207 104C206 134 180 152 142 151C134 138 132 120 134 104Z', '#24345f', o) + p('M134 74C116 62 108 66 94 54C102 78 114 82 132 82ZM132 82C118 84 112 96 98 96C112 108 126 98 136 88Z', '#24345f', o) },
];

/** Brow and eyelid for each mood; the eye sits at (178, 90). */
const EYES: Record<Mood, string> = {
  bold: p('M160 74C168 68 184 68 194 76', 'none', `stroke="${INK}" stroke-width="5" stroke-linecap="round"`),
  calm: p('M162 86C166 74 190 74 194 86Z', 'LID', thin),
  sly: p('M162 88L195 82C190 72 166 72 162 88Z', 'LID', thin),
  wide: '',
  fierce: p('M162 74L196 87', 'none', `stroke="${INK}" stroke-width="7" stroke-linecap="round"`),
  happy: p('M162 72C170 65 184 65 191 71', 'none', `stroke="${INK}" stroke-width="4" stroke-linecap="round"`),
};
const MOUTHS: Record<Mood, string> = {
  bold: 'M205 112C200 120 190 122 184 119', calm: 'M205 113C199 117 193 117 188 115', sly: 'M206 109C200 121 188 122 180 114',
  wide: 'M205 112q-6 9 -11 1', fierce: 'M206 116C199 111 191 112 185 117', happy: 'M206 108C202 124 188 126 181 115',
};

const BODY = 'M208 106C208 72 174 48 130 48C90 48 60 70 44 98C60 132 92 153 132 153C176 153 208 140 208 106Z';

/** One character's SVG markup. `id` keeps clip paths apart when several are on screen. */
export function koiSvg(i: number, id: string) {
  const k = KOI[i] ?? KOI[0];
  const ray = `stroke="${INK}" stroke-width="2.500" stroke-linecap="round" opacity=".55"`;
  const tail = k.long
    ? p('M56 96C44 66 28 34 -4 22C0 48 6 62 16 78C2 92 -8 122 -10 160C18 152 44 130 58 104Z', k.fin, o) + p('M46 88C34 66 20 48 8 38M44 98C30 96 24 90 18 80M46 106C30 118 12 134 2 146', 'none', ray)
    : p('M56 96C46 74 34 54 8 44C10 62 14 76 24 92C12 104 6 122 8 146C34 138 50 122 58 104Z', k.fin, o) + p('M46 88C38 72 28 62 18 56M44 98C36 97 30 95 24 92M46 106C36 116 24 128 16 134', 'none', ray);
  const dorsal = p(k.long ? 'M78 62C76 20 110 4 146 14C138 26 140 40 144 52Z' : 'M84 60C88 32 118 22 144 32C138 40 138 46 142 52Z', k.fin, o) + p(k.long ? 'M96 52L98 28M112 48L118 22' : 'M100 52L104 38M116 48L122 36', 'none', ray);
  const pec = p(k.long ? 'M134 122C112 124 86 148 82 190C112 184 140 164 148 136Z' : 'M134 122C116 122 98 138 94 164C118 164 140 152 148 134Z', k.fin, o) + p(k.long ? 'M134 134C118 144 104 160 98 174M140 138C130 150 120 160 112 168' : 'M134 132C122 138 112 146 106 154M140 136C132 144 126 148 120 154', 'none', ray);
  const pelvic = p('M88 142C78 150 72 162 72 174C86 172 98 162 104 150Z', k.fin, o);
  return `<clipPath id="${id}"><path d="${BODY}"/></clipPath>${tail}${k.back ?? dorsal}${pelvic}
<path d="${BODY}" fill="${k.base}"/><g clip-path="url(#${id})">${p('M30 118C80 140 150 140 214 112V170H30Z', k.belly)}${k.marks}</g>
<path d="M146 62C136 84 138 118 150 140" fill="none" ${thin}/><path d="${BODY}" fill="none" stroke="${INK}" stroke-width="5"/>
<path d="M198 122C202 134 214 138 222 134M188 124C188 136 196 144 204 144" fill="none" stroke="${INK}" stroke-width="3.500" stroke-linecap="round"/>
<circle cx="178" cy="90" r="16" fill="#fff" ${thin}/><circle cx="${k.mood === 'wide' ? 180 : 182}" cy="91" r="${k.mood === 'wide' ? 6 : 9}" fill="${INK}"/><circle cx="185" cy="87" r="3" fill="#fff"/>
${EYES[k.mood].replaceAll('LID', k.base)}<path d="${MOUTHS[k.mood]}" fill="none" stroke="${k.base === '#1a2342' ? '#fffaf0' : INK}" stroke-width="4" stroke-linecap="round"/>
${pec}${k.name === 'Hornet' || k.name === 'Bandit' ? '' : k.wear ?? ''}${k.name === 'Hornet' || k.name === 'Bandit' ? `${k.wear}<circle cx="178" cy="90" r="11" fill="#fff" ${thin}/><circle cx="181" cy="91" r="6.500" fill="${INK}"/><circle cx="183" cy="88" r="2.200" fill="#fff"/>` : ''}`;
}
