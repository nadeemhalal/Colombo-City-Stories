// Draws the shop signs in public/textures/signs.webp: 2 columns x 24 rows, one sign per cell.
//
//   npm run signs
//
// Shop names are invented. Sinhala and Tamil lines need fonts for those scripts on the computer that
// runs this (Nirmala UI on Windows); players need none, because the text is saved as a picture.
import { statSync } from 'node:fs';
import sharp from 'sharp';

const W = 1024, H = 128;
// [English, Sinhala, Tamil, background, text, second colour]
const SIGNS: [string, string, string, string, string, string][] = [
  ['NILMINI STORES', 'සිල්ලර කඩය', 'மளிகைக் கடை', '#c8201c', '#ffffff', '#ffe14a'],
  ['CITY VIEW PHARMACY', 'ෆාමසිය', 'மருந்தகம்', '#0f7a3f', '#ffffff', '#d8ffd0'],
  ['RAN MINI JEWELLERS', 'රන් ආභරණ', 'நகைக்கடை', '#5a0f1c', '#f4c95a', '#f4c95a'],
  ['SAGARIKA BOOKS', 'පොත්හල', 'புத்தகக் கடை', '#ffd22e', '#1a2a5a', '#b81c1c'],
  ['HOTEL SANDARU', 'හෝටලය', 'உணவகம்', '#f4f0e2', '#b81c1c', '#0f5a3a'],
  ['MALEE BAKERS', 'බේකරිය', 'பேக்கரி', '#7a3a14', '#ffe9b8', '#ffc65a'],
  ['SELVI TEXTILES', 'රෙදිපිළි', 'துணிக்கடை', '#8a1a6a', '#ffffff', '#ffd22e'],
  ['METRO MOBILE', 'ජංගම දුරකථන', 'கைப்பேசி', '#1238a0', '#ffffff', '#5ad8ff'],
  ['LAKVIN HARDWARE', 'හාඩ්වෙයාර්', 'ஹார்டுவேர்', '#e8781a', '#1a1a1a', '#ffffff'],
  ['NOOR CAFÉ', 'ආපන ශාලාව', 'உணவகம்', '#0c5a52', '#ffffff', '#ffd22e'],
  ['STYLE SALON', 'සැලෝන්', 'சலூன்', '#1a1a1e', '#ff5a9a', '#ffffff'],
  ['PRIYA TAILORS', 'ඇඳුම්', 'தையல் கடை', '#e6e0d0', '#1a3a7a', '#a82020'],
  ['OCEAN ELECTRICALS', 'විදුලි උපකරණ', 'மின்சாதனங்கள்', '#ffffff', '#c8201c', '#1238a0'],
  ['GREEN LEAF TEA', 'තේ', 'தேநீர்', '#1f6a2a', '#fff3c8', '#c8e86a'],
  ['FORT OPTICIANS', 'ඇස් කණ්ණාඩි', 'கண்ணாடிகள்', '#0f4a7a', '#ffffff', '#9ad8ff'],
  ['DILINI FRUITS', 'පලතුරු', 'பழங்கள்', '#f2b21c', '#7a1a10', '#1f5a24'],
  ['SUNIL MOTORS', 'වාහන අමතර කොටස්', 'வாகன உதிரிப்பாகங்கள்', '#20242c', '#ffd22e', '#ffffff'],
  ['ROYAL SPICE', 'කුළුබඩු', 'மசாலா', '#a8321a', '#ffe9b8', '#ffd22e'],
  ['PEARL SHOES', 'සපත්තු', 'காலணிகள்', '#e8e8ec', '#20242c', '#c8201c'],
  ['COLOMBO PRINTERS', 'මුද්‍රණ', 'அச்சகம்', '#164a9a', '#ffffff', '#ffd22e'],
  ['AMMA KITCHEN', 'බත් සහ කරි', 'சோறும் கறியும்', '#f6e2a8', '#8a2410', '#2a6a2a'],
  ['LUCKY COMMUNICATION', 'සන්නිවේදන', 'தொடர்பகம்', '#d8202a', '#ffffff', '#ffffff'],
  ['DEEPA FLOWERS', 'මල්', 'பூக்கள்', '#f4c8d8', '#7a1a5a', '#2a6a3a'],
  ['EVER BRIGHT PAINTS', 'තීන්ත', 'வண்ணப்பூச்சு', '#2a9ad0', '#ffffff', '#ffe14a'],
  ['KOTTU CORNER', 'කොත්තු', 'கொத்து', '#1a1a1a', '#ff7a1a', '#ffd22e'],
  ['SMILE DENTAL', 'දන්ත සායනය', 'பல் மருத்துவம்', '#ffffff', '#0f7a9a', '#0f7a9a'],
  ['WASANA LOTTERIES', 'ලොතරැයි', 'லாட்டரி', '#e83a8a', '#ffffff', '#ffe14a'],
  ['TOY HOUSE', 'සෙල්ලම් බඩු', 'பொம்மைகள்', '#6a2a9a', '#ffe14a', '#7affc8'],
  ['ISLAND FURNITURE', 'ගෘහ භාණ්ඩ', 'தளபாடங்கள்', '#5a3a20', '#fff3d8', '#ffc65a'],
  ['QUICK WASH', 'රෙදි සේදීම', 'சலவையகம்', '#2ab0b8', '#ffffff', '#103a5a'],
  ['HERITAGE CRAFTS', 'හස්ත කර්මාන්ත', 'கைவினைப்பொருட்கள்', '#d8b070', '#4a1a10', '#4a1a10'],
  ['SHANTHI GROCERY', 'එළවළු', 'காய்கறிகள்', '#2a8a3a', '#ffffff', '#ffe14a'],
  // Pettah
  ['SITHARA SAREES', 'සාරි', 'சேலைகள்', '#b01e4a', '#ffffff', '#ffe08a'],
  ['RAJAH SILKS', 'සේද රෙදි', 'பட்டு', '#4a1470', '#f8d060', '#ffffff'],
  ['CITY FABRICS', 'රෙදිපිළි', 'துணிகள்', '#0f6a8a', '#ffffff', '#ffe14a'],
  ['NEW FASHION PALACE', 'ඇඳුම්', 'ஆடைகள்', '#f8f4ea', '#c01a4a', '#1a2a6a'],
  ['SUVARNA GOLD HOUSE', 'රන් ආභරණ', 'தங்க நகைகள்', '#7a0f20', '#f8d060', '#f8d060'],
  ['THANGAM JEWELLERS', 'රන් ආභරණ', 'தங்க நகைகள்', '#123a2a', '#f4c95a', '#ffffff'],
  ['MANEL GEMS & GOLD', 'රන් ආභරණ', 'நகைக்கடை', '#f4d27a', '#6a1020', '#6a1020'],
  ['BRIGHT STAR ELECTRICALS', 'විදුලි භාණ්ඩ', 'மின் பொருட்கள்', '#ffd800', '#c01818', '#12308a'],
  ['VOLT CITY', 'විදුලි භාණ්ඩ', 'மின் பொருட்கள்', '#10182a', '#38d0ff', '#ffe14a'],
  ['THE BAG CENTRE', 'බෑග්', 'பைகள்', '#f07a1c', '#ffffff', '#3a1a08'],
  ['LOTUS PAPER STORES', 'කඩදාසි', 'காகிதம்', '#ffffff', '#1a4a9a', '#c01a4a'],
  ['WEDDING CARD HOUSE', 'මංගල පත්‍ර', 'திருமண அட்டைகள்', '#f2c4cc', '#8a1a3a', '#8a1a3a'],
  ['NEW MOON RICE TRADERS', 'සහල්', 'அரிசி', '#1f7a3a', '#ffffff', '#ffe14a'],
  ['CEYLON SPICE HOUSE', 'කුළුබඩු', 'மசாலா', '#d8a01e', '#5a1a0a', '#5a1a0a'],
  ['HELA HERBAL STORES', 'ආයුර්වේද', 'ஆயுர்வேதம்', '#e8efd0', '#1f5a24', '#7a4a14'],
  ['WONDER PLASTICS', 'ප්ලාස්ටික්', 'பிளாஸ்டிக்', '#18a0c8', '#ffffff', '#ffe14a'],
];

const cell = ([en, si, ta, bg, fg, alt]: (typeof SIGNS)[number], i: number) => {
  const x = (i % 2) * W, y = Math.floor(i / 2) * H, k = i % 4, mid = i % 3 === 0 || si.length > 14;
  // rough letter width of each font, so long names shrink to fit
  const big = Math.min(80, (mid ? 900 : 610) / (en.length * [0.82, 0.56, 0.74, 0.84][k])), font = ['Arial Black', 'Impact', 'Arial', 'Georgia'][k];
  const f = (s: number, t: string, tx: number, ty: number, fill: string, fam: string, a: string) =>
    `<text x="${tx}" y="${ty}" font-family="${fam}" font-size="${s}" font-weight="700" fill="${fill}" text-anchor="${a}">${t.replace(/&/g, '&amp;')}</text>`;
  const local = 'Nirmala UI, Noto Sans Sinhala, Noto Sans Tamil, sans-serif';
  const body = mid
    ? f(big * 0.82, en, W / 2, 60, fg, font, 'middle') + f(30, si, W * 0.3, 106, alt, local, 'middle') + f(28, ta, W * 0.7, 106, alt, local, 'middle')
    : f(big * 0.9, en, 40, 66 + big * 0.27, fg, font, 'start') + f(34, si, W - 170, 56, alt, local, 'middle') + f(28, ta, W - 170, 100, alt, local, 'middle');
  return `<g transform="translate(${x} ${y})"><rect width="${W}" height="${H}" fill="${bg}"/>${body}</g>`;
};
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 2}" height="${H * 24}">${SIGNS.map(cell).join('')}</svg>`;
const out = 'public/textures/signs.webp';
await sharp(Buffer.from(svg)).removeAlpha().webp({ quality: 82 }).toFile(out);
console.log(out, Math.round(statSync(out).size / 1024), 'KB');
