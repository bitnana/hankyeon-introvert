// 동물 아바타(그림 파일 없이 SVG로 직접 그림)와 형용사+동물 닉네임 재료
// 모든 그림은 100×100 칸 안에 그린다: 동그란 바탕 → 귀 → 얼굴 → 목도리.

const INK = '#3e2f25';
const eyes = (y = 52, dx = 13, r = 3.4) => `<g fill="${INK}"><circle cx="${50 - dx}" cy="${y}" r="${r}"/><circle cx="${50 + dx}" cy="${y}" r="${r}"/></g><g fill="#fff"><circle cx="${50 - dx + 1.2}" cy="${y - 1.3}" r="1.1"/><circle cx="${50 + dx + 1.2}" cy="${y - 1.3}" r="1.1"/></g>`;
const blush = (y = 61, dx = 21) => `<g fill="#f2a097" opacity=".6"><ellipse cx="${50 - dx}" cy="${y}" rx="5" ry="3.2"/><ellipse cx="${50 + dx}" cy="${y}" rx="5" ry="3.2"/></g>`;
const smile = (y = 63, w = 5) => `<path d="M${50 - w} ${y}Q${50 - w / 2} ${y + 4} 50 ${y}Q${50 + w / 2} ${y + 4} ${50 + w} ${y}" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>`;
const scarf = (c, c2) => `<path d="M26 79Q50 90 74 79L77 88Q50 99 23 88Z" fill="${c}"/><path d="M60 86l11-3 4 12-9 2z" fill="${c2}"/>`;
const bg = (c) => `<circle cx="50" cy="50" r="48" fill="${c}"/>`;

const DRAW = {
  otter: () => `${bg('#dbe7ea')}
    <circle cx="25" cy="36" r="7.5" fill="#8a6549"/><circle cx="75" cy="36" r="7.5" fill="#8a6549"/>
    <ellipse cx="50" cy="55" rx="30" ry="26" fill="#a17a5b"/>
    <ellipse cx="50" cy="64" rx="18" ry="13" fill="#f1dfc8"/>
    ${eyes(51, 14)}<ellipse cx="50" cy="59" rx="5.2" ry="3.6" fill="${INK}"/>${smile(64, 5)}
    <g fill="${INK}" opacity=".45"><circle cx="38" cy="66" r="1"/><circle cx="35" cy="63" r="1"/><circle cx="62" cy="66" r="1"/><circle cx="65" cy="63" r="1"/></g>
    ${blush(60, 24)}${scarf('#c9744a', '#b0603a')}`,
  cat: () => `${bg('#f3e3cf')}
    <path d="M22 44 24 16 44 32Z" fill="#eeb074"/><path d="M78 44 76 16 56 32Z" fill="#eeb074"/>
    <path d="M27 37 28 23 38 31Z" fill="#f7c9bd"/><path d="M73 37 72 23 62 31Z" fill="#f7c9bd"/>
    <ellipse cx="50" cy="55" rx="30" ry="26" fill="#eeb074"/>
    <path d="M44 31v9M50 30v11M56 31v9" stroke="#d58f4f" stroke-width="2.6" stroke-linecap="round"/>
    <ellipse cx="50" cy="65" rx="14" ry="10" fill="#fff6ea"/>
    ${eyes(52, 14)}<path d="M47 60h6l-3 3.4z" fill="#e58f8a"/>${smile(64, 5)}
    <path d="M30 62l-9-2M30 66l-9 2M70 62l9-2M70 66l9 2" stroke="${INK}" stroke-width="1.2" stroke-linecap="round" opacity=".5"/>
    ${blush(61, 23)}${scarf('#7d97a8', '#66808f')}`,
  bear: () => `${bg('#e3ecdc')}
    <circle cx="24" cy="32" r="11" fill="#b78a5f"/><circle cx="76" cy="32" r="11" fill="#b78a5f"/>
    <circle cx="24" cy="32" r="5.5" fill="#e9c9a3"/><circle cx="76" cy="32" r="5.5" fill="#e9c9a3"/>
    <ellipse cx="50" cy="55" rx="31" ry="27" fill="#b78a5f"/>
    <ellipse cx="50" cy="64" rx="14" ry="11" fill="#f0dcc0"/>
    ${eyes(51, 14)}<ellipse cx="50" cy="59.500" rx="5" ry="3.600" fill="${INK}"/>${smile(64.5, 4.5)}
    ${blush(61, 24)}${scarf('#b0524a', '#96423b')}`,
  rabbit: () => `${bg('#f5e1e3')}
    <ellipse cx="36" cy="24" rx="8.5" ry="21" fill="#fffaf3" transform="rotate(-8 36 24)"/><ellipse cx="64" cy="24" rx="8.5" ry="21" fill="#fffaf3" transform="rotate(8 64 24)"/>
    <ellipse cx="36" cy="25" rx="4" ry="14" fill="#f6c3c0" transform="rotate(-8 36 25)"/><ellipse cx="64" cy="25" rx="4" ry="14" fill="#f6c3c0" transform="rotate(8 64 25)"/>
    <ellipse cx="50" cy="58" rx="29" ry="25" fill="#fffaf3"/>
    ${eyes(55, 13)}<path d="M47.500 62h5l-2.500 3z" fill="#e58f8a"/>${smile(66, 4.5)}
    ${blush(64, 22)}${scarf('#8fa58a', '#788f73')}`,
  fox: () => `${bg('#dfe9f0')}
    <path d="M18 46 20 14 44 32Z" fill="#e58a4c"/><path d="M82 46 80 14 56 32Z" fill="#e58a4c"/>
    <path d="M24 36 25 22 36 31Z" fill="${INK}"/><path d="M76 36 75 22 64 31Z" fill="${INK}"/>
    <ellipse cx="50" cy="55" rx="31" ry="26" fill="#e58a4c"/>
    <path d="M19 58Q33 56 50 68 67 56 81 58 74 82 50 81 26 82 19 58Z" fill="#fff6ea"/>
    ${eyes(51, 14)}<ellipse cx="50" cy="65" rx="4.200" ry="3.200" fill="${INK}"/>${smile(69.5, 4)}
    ${blush(63, 23)}${scarf('#5f7f6c', '#4c6a59')}`,
  penguin: () => `${bg('#dde6f1')}
    <ellipse cx="50" cy="54" rx="31" ry="29" fill="#414d5f"/>
    <circle cx="38" cy="53" r="14.500" fill="#fffaf3"/><circle cx="62" cy="53" r="14.500" fill="#fffaf3"/><ellipse cx="50" cy="66" rx="20" ry="14" fill="#fffaf3"/>
    ${eyes(53, 12.500)}<path d="M44 60h12l-6 7z" fill="#f2a341"/>
    ${blush(64, 21)}${scarf('#d9a441', '#bf8a2c')}`,
  hamster: () => `${bg('#f6ead0')}
    <circle cx="27" cy="30" r="9" fill="#e6b377"/><circle cx="73" cy="30" r="9" fill="#e6b377"/>
    <circle cx="27" cy="30" r="4.500" fill="#f6c3c0"/><circle cx="73" cy="30" r="4.500" fill="#f6c3c0"/>
    <ellipse cx="50" cy="56" rx="33" ry="27" fill="#f3cd97"/>
    <path d="M18 60Q34 52 50 60 66 52 82 60 78 83 50 82 22 83 18 60Z" fill="#fffaf3"/>
    ${eyes(52, 13)}<ellipse cx="50" cy="60" rx="3" ry="2.200" fill="#e58f8a"/>
    <path d="M50 62v3" stroke="${INK}" stroke-width="1.600" stroke-linecap="round"/><rect x="47.200" y="65" width="5.600" height="4.600" rx="1" fill="#fff" stroke="${INK}" stroke-width="1"/>
    ${blush(64, 24)}${scarf('#c9744a', '#b0603a')}`,
  owl: () => `${bg('#e8e0ee')}
    <path d="M22 40 22 16 40 30Z" fill="#8a6b58"/><path d="M78 40 78 16 60 30Z" fill="#8a6b58"/>
    <ellipse cx="50" cy="55" rx="30" ry="28" fill="#8a6b58"/>
    <ellipse cx="50" cy="70" rx="18" ry="11" fill="#d9c2a5"/>
    <circle cx="37" cy="50" r="12.500" fill="#fffaf3"/><circle cx="63" cy="50" r="12.500" fill="#fffaf3"/>
    <circle cx="38" cy="51" r="5" fill="${INK}"/><circle cx="62" cy="51" r="5" fill="${INK}"/><circle cx="39.600" cy="49.200" r="1.600" fill="#fff"/><circle cx="63.600" cy="49.200" r="1.600" fill="#fff"/>
    <path d="M45.500 59h9l-4.500 7z" fill="#f2a341"/>
    <path d="M42 72q3 3 6 0M52 72q3 3 6 0" fill="none" stroke="#8a6b58" stroke-width="1.600" stroke-linecap="round"/>
    ${scarf('#7d97a8', '#66808f')}`,
  dog: () => `${bg('#e6ecdf')}
    <ellipse cx="50" cy="55" rx="29" ry="26" fill="#f4e2c6"/>
    <ellipse cx="21" cy="50" rx="9.500" ry="19" fill="#a9795a" transform="rotate(12 21 50)"/><ellipse cx="79" cy="50" rx="9.500" ry="19" fill="#a9795a" transform="rotate(-12 79 50)"/>
    <ellipse cx="36.500" cy="50" rx="8.500" ry="9.500" fill="#d9b48c"/>
    <ellipse cx="50" cy="65" rx="13" ry="10" fill="#fffaf3"/>
    ${eyes(51, 13.500)}<ellipse cx="50" cy="60" rx="5" ry="3.600" fill="${INK}"/>${smile(65, 4.5)}
    <path d="M47.300 68.500h5.400v3.500a2.700 2.700 0 0 1-5.400 0z" fill="#ee8f8f"/>
    ${blush(62, 23)}${scarf('#b0524a', '#96423b')}`,
  panda: () => `${bg('#e0ece6')}
    <circle cx="25" cy="31" r="10.500" fill="${INK}"/><circle cx="75" cy="31" r="10.500" fill="${INK}"/>
    <ellipse cx="50" cy="55" rx="31" ry="27" fill="#fffaf3"/>
    <ellipse cx="36" cy="52" rx="8" ry="10" fill="${INK}" transform="rotate(18 36 52)"/><ellipse cx="64" cy="52" rx="8" ry="10" fill="${INK}" transform="rotate(-18 64 52)"/>
    <circle cx="37" cy="52" r="3.200" fill="#fff"/><circle cx="63" cy="52" r="3.200" fill="#fff"/><circle cx="37.500" cy="52.500" r="1.700" fill="${INK}"/><circle cx="62.500" cy="52.500" r="1.700" fill="${INK}"/>
    <ellipse cx="50" cy="62" rx="4.200" ry="3" fill="${INK}"/>${smile(66.5, 4.5)}
    ${blush(65, 22)}${scarf('#8fa58a', '#788f73')}`,
  hedgehog: () => `${bg('#f2e4d6')}
    <path d="M50 14l6 9 9-6 2 11 11-2-3 11 10 3-7 8 8 7-10 4 4 10-11-1-1 11-9-6-9 7-9-7-9 6-1-11-11 1 4-10-10-4 8-7-7-8 10-3-3-11 11 2 2-11 9 6z" fill="#7d5f4b"/>
    <ellipse cx="50" cy="60" rx="24" ry="21" fill="#f4dfc3"/>
    <circle cx="29" cy="46" r="5" fill="#e6c9a6"/><circle cx="71" cy="46" r="5" fill="#e6c9a6"/>
    ${eyes(57, 11)}<ellipse cx="50" cy="65" rx="4" ry="3" fill="${INK}"/>${smile(69.5, 4)}
    ${blush(66, 18)}${scarf('#d9a441', '#bf8a2c')}`,
  frog: () => `${bg('#e5f0d9')}
    <circle cx="31" cy="34" r="13" fill="#9cc67c"/><circle cx="69" cy="34" r="13" fill="#9cc67c"/>
    <ellipse cx="50" cy="58" rx="32" ry="25" fill="#9cc67c"/>
    <circle cx="31" cy="34" r="8" fill="#fffaf3"/><circle cx="69" cy="34" r="8" fill="#fffaf3"/>
    <circle cx="32" cy="35" r="4" fill="${INK}"/><circle cx="68" cy="35" r="4" fill="${INK}"/><circle cx="33.400" cy="33.500" r="1.300" fill="#fff"/><circle cx="69.400" cy="33.500" r="1.300" fill="#fff"/>
    <path d="M32 62Q50 76 68 62" fill="none" stroke="${INK}" stroke-width="2.200" stroke-linecap="round"/>
    <circle cx="46" cy="52" r="1" fill="${INK}" opacity=".5"/><circle cx="54" cy="52" r="1" fill="${INK}" opacity=".5"/>
    ${blush(63, 25)}${scarf('#c9744a', '#b0603a')}`,
};

/** 고를 수 있는 동물들. name 은 닉네임 뒤에 붙는 이름. */
export const ANIMALS = [
  { id: 'otter', name: '수달' },
  { id: 'cat', name: '고양이' },
  { id: 'bear', name: '곰' },
  { id: 'rabbit', name: '토끼' },
  { id: 'fox', name: '여우' },
  { id: 'penguin', name: '펭귄' },
  { id: 'hamster', name: '햄스터' },
  { id: 'owl', name: '부엉이' },
  { id: 'dog', name: '강아지' },
  { id: 'panda', name: '판다' },
  { id: 'hedgehog', name: '고슴도치' },
  { id: 'frog', name: '개구리' },
];
export const isAnimal = (id) => Object.prototype.hasOwnProperty.call(DRAW, id);

/** 닉네임 앞에 붙는 말(내향인 공감 톤) */
export const ADJS = [
  '조용한', '구석자리', '이불 속', '느긋한', '수줍은', '말랑한', '포근한', '졸린', '담요 두른', '창가의',
  '귤 까는', '코코아 든', '살금살금', '소곤소곤', '집이 좋은', '낮잠 자는', '멍때리는', '뜨끈한', '충전 중인', '사부작',
];

const cache = {};
/** 아바타 SVG. cls 로 크기를 정한다(글자 크기에 맞춰 1em 기준). */
export function avatar(id, cls = '') {
  const key = isAnimal(id) ? id : 'otter';
  const inner = cache[key] || (cache[key] = DRAW[key]().replace(/\s*\n\s*/g, ''));
  return `<svg class="av ${cls}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">${inner}</svg>`;
}
