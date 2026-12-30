import * as THREE from 'three';
import { palmFabric } from './character';

// Cloth drawn on a canvas, one square of about 30 cm, that repeats without a seam.

export type Fabric = 'palm' | 'stripes' | 'hoops' | 'check' | 'pin' | 'denim' | 'batik' | 'batikgreen' | 'camo' | 'sarong';
const made = new Map<Fabric, THREE.Texture>();

export function fabric(kind: Fabric): THREE.Texture {
  let t = made.get(kind);
  if (t) return t;
  if (kind === 'palm') t = palmFabric().clone();
  else {
    const c = document.createElement('canvas'), S = 256;
    c.width = c.height = S;
    const g = c.getContext('2d')!;
    let seed = 11;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const fill = (s: string, x = 0, y = 0, w = S, h = S) => { g.fillStyle = s; g.fillRect(x, y, w, h); };
    /** drawn on every side as well, so that it runs over the edges */
    const wrap = (f: () => void) => { for (const x of [-S, 0, S]) for (const y of [-S, 0, S]) { g.save(); g.translate(x, y); f(); g.restore(); } };
    fill('#ffffff');
    if (kind === 'stripes') for (let i = 0; i < 4; i++) fill('#24427c', i * 64, 0, 26, S);
    else if (kind === 'hoops') for (let i = 0; i < 3; i++) fill('#b3202c', 0, i * 85.33, S, 42);
    else if (kind === 'check') { fill('#f3efe4'); for (let i = 0; i < 4; i++) { g.globalAlpha = 0.55; fill('#a8342b', i * 64, 0, 24, S); fill('#a8342b', 0, i * 64, S, 24); fill('#20324f', i * 64 + 38, 0, 6, S); fill('#20324f', 0, i * 64 + 38, S, 6); } g.globalAlpha = 1; }
    else if (kind === 'pin') { fill('#2b2e36'); for (let i = 0; i < 10; i++) fill('#666c7a', i * 25.6, 0, 2, S); }
    else if (kind === 'denim') { fill('#ffffff'); for (let i = 0; i < 2600; i++) { g.globalAlpha = 0.16; fill(r() < 0.5 ? '#000' : '#cfdcff', r() * S, r() * S, 1.5, 7); } g.globalAlpha = 1; }
    else if (kind === 'batik' || kind === 'batikgreen') {
      const [a, b, d] = kind === 'batik' ? ['#1c3f78', '#e6b045', '#f4e7c8'] : ['#1d5a45', '#d9793a', '#f0e6c4'];
      fill(a);
      for (const [x, y, q] of [[64, 64, 1], [192, 192, 1], [192, 64, 0.55], [64, 192, 0.55]]) wrap(() => {
        g.translate(x, y); g.scale(q, q);
        for (let i = 0; i < 8; i++) { g.save(); g.rotate((i * Math.PI) / 4); g.fillStyle = i % 2 ? b : d; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(20, 24, 0, 56); g.quadraticCurveTo(-20, 24, 0, 0); g.fill(); g.restore(); }
        g.fillStyle = a; g.beginPath(); g.arc(0, 0, 10, 0, 7); g.fill(); g.fillStyle = b; g.beginPath(); g.arc(0, 0, 5, 0, 7); g.fill();
      });
      // the fine cracks of the wax
      g.strokeStyle = d; g.globalAlpha = 0.25; g.lineWidth = 0.8;
      for (let i = 0; i < 30; i++) { const x = r() * S, y = r() * S, p = r() * 60 - 30, q = r() * 60 - 30; wrap(() => { g.beginPath(); g.moveTo(x, y); g.lineTo(x + p, y + q); g.stroke(); }); }
      g.globalAlpha = 1;
    } else if (kind === 'camo') {
      fill('#7a7a55');
      for (let i = 0; i < 34; i++) { const x = r() * S, y = r() * S, w = 14 + r() * 26, h = 9 + r() * 14, a = r() * 3, col = ['#45492f', '#a39a70', '#2c2e22'][i % 3]; wrap(() => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, w, h, a, 0, 7); g.ellipse(x + w * 0.6, y + h * 0.7, w * 0.6, h * 0.8, a + 1, 0, 7); g.fill(); }); }
    } else { fill('#5b1f3f'); for (let i = 0; i < 4; i++) { fill('#e0b64c', 0, i * 64, S, 5); fill('#274a78', 0, i * 64 + 20, S, 16); fill('#f2ead6', 0, i * 64 + 44, S, 2); } }
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
  }
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.setScalar(3.4); // the cloth's own coordinates are in metres
  t.anisotropy = 4;
  made.set(kind, t);
  return t;
}
