import * as THREE from 'three';
import { charById } from '../shared/characters.js';

// All textures are generated on a 512x512 canvas at boot. No image files are shipped.
const cache = new Map();
const SIZE = 512;

function make(key, draw, repeat = [2, 2]) {
  if (cache.has(key)) return cache.get(key);
  const cv = document.createElement('canvas');
  cv.width = cv.height = SIZE;
  const g = cv.getContext('2d');
  draw(g, SIZE);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 1;
  tex.generateMipmaps = true;
  cache.set(key, tex);
  return tex;
}

function noise(g, size, amount, alpha, light = true) {
  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amount;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
    if (light) d[i + 3] = alpha === undefined ? d[i + 3] : alpha;
  }
  g.putImageData(img, 0, 0);
}

function plaster(base) {
  return (g, s) => {
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 120; i++) {
      g.fillStyle = `rgba(0,0,0,${Math.random() * 0.07})`;
      g.beginPath();
      g.arc(Math.random() * s, Math.random() * s, 4 + Math.random() * 40, 0, 7);
      g.fill();
    }
    // grime streaks and cracks
    for (let i = 0; i < 14; i++) {
      g.strokeStyle = `rgba(10,8,6,${0.2 + Math.random() * 0.35})`;
      g.lineWidth = 1 + Math.random() * 2;
      g.beginPath();
      let x = Math.random() * s, y = Math.random() * s;
      g.moveTo(x, y);
      for (let k = 0; k < 5; k++) { x += (Math.random() - 0.5) * 40; y += Math.random() * 45; g.lineTo(x, y); }
      g.stroke();
    }
    noise(g, s, 26);
  };
}

function planks(base, dark) {
  return (g, s) => {
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    const rows = 8, h = s / rows;
    for (let i = 0; i < rows; i++) {
      g.fillStyle = `rgba(0,0,0,${0.06 + Math.random() * 0.15})`;
      g.fillRect(0, i * h, s, h - 1);
      g.strokeStyle = dark;
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, i * h); g.lineTo(s, i * h); g.stroke();
      for (let k = 0; k < 6; k++) {
        g.strokeStyle = `rgba(0,0,0,0.12)`;
        g.beginPath();
        const y = i * h + Math.random() * h;
        g.moveTo(0, y); g.bezierCurveTo(s * 0.3, y + 3, s * 0.6, y - 3, s, y);
        g.stroke();
      }
    }
    noise(g, s, 22);
  };
}

function tiles() {
  return (g, s) => {
    g.fillStyle = '#3a3f40';
    g.fillRect(0, 0, s, s);
    const n = 4, w = s / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      g.fillStyle = `hsl(${190 + Math.random() * 20},6%,${18 + Math.random() * 12}%)`;
      g.fillRect(x * w + 2, y * w + 2, w - 4, w - 4);
    }
    g.strokeStyle = '#141718'; g.lineWidth = 3;
    for (let i = 0; i <= n; i++) {
      g.beginPath(); g.moveTo(i * w, 0); g.lineTo(i * w, s); g.stroke();
      g.beginPath(); g.moveTo(0, i * w); g.lineTo(s, i * w); g.stroke();
    }
    noise(g, s, 18);
  };
}

function concrete() {
  return (g, s) => {
    g.fillStyle = '#2b2a27';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 200; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,240,220'},${Math.random() * 0.06})`;
      g.beginPath(); g.arc(Math.random() * s, Math.random() * s, 2 + Math.random() * 18, 0, 7); g.fill();
    }
    noise(g, s, 34);
  };
}

function rustyMetal() {
  return (g, s) => {
    g.fillStyle = '#3a2a22';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = `rgba(${120 + Math.random() * 60 | 0},${50 + Math.random() * 40 | 0},20,${0.15 + Math.random() * 0.4})`;
      g.beginPath(); g.arc(Math.random() * s, Math.random() * s, 2 + Math.random() * 26, 0, 7); g.fill();
    }
    noise(g, s, 30);
  };
}

export const textures = {
  wall: () => make('wall', plaster('#4a443c'), [2, 1.5]),
  wall2: () => make('wall2', plaster('#3c3a42'), [2, 1.5]),
  basement: () => make('basement', plaster('#33302c'), [2, 1.5]),
  fence: () => make('fence', rustyMetal(), [4, 1]),
  door: () => make('door', planks('#5b3f28', '#241709'), [1, 1]),
  floorWood: () => make('floorWood', planks('#4a3826', '#221708'), [3, 3]),
  floorTile: () => make('floorTile', tiles(), [3, 3]),
  floorConcrete: () => make('floorConcrete', concrete(), [3, 3]),
  fabric: () => make('fabric', (g, s) => {
    g.fillStyle = '#3d2c3f'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 400; i++) {
      g.fillStyle = `rgba(0,0,0,${Math.random() * 0.1})`;
      g.fillRect(Math.random() * s, Math.random() * s, 2, 2);
    }
    noise(g, s, 20);
  }, [1, 1])
};

// ---------------------------------------------------------------- characters
// The outfit is painted on the body (top above, skirt or trousers below).
function printMark(g, kind, at, size, color) {
  g.save();
  g.translate(at[0], at[1]);
  g.fillStyle = color;
  g.strokeStyle = color;
  g.lineWidth = Math.max(2, size * 0.12);
  const s = size;
  switch (kind) {
    case 'butterfly':
      for (const sx of [-1, 1]) {
        g.beginPath();
        g.ellipse(sx * s * 0.34, -s * 0.16, s * 0.32, s * 0.42, sx * 0.5, 0, 7);
        g.fill();
        g.beginPath();
        g.ellipse(sx * s * 0.26, s * 0.3, s * 0.2, s * 0.28, sx * 0.7, 0, 7);
        g.fill();
      }
      g.fillRect(-s * 0.05, -s * 0.4, s * 0.1, s * 0.9);
      break;
    case 'skull':
      g.beginPath(); g.ellipse(0, -s * 0.06, s * 0.4, s * 0.44, 0, 0, 7); g.fill();
      g.fillRect(-s * 0.22, s * 0.28, s * 0.44, s * 0.3);
      g.fillStyle = '#0b0a0d';
      for (const ex of [-0.16, 0.16]) { g.beginPath(); g.ellipse(ex * s, -s * 0.1, s * 0.1, s * 0.13, 0, 0, 7); g.fill(); }
      g.fillRect(-s * 0.12, s * 0.34, s * 0.24, s * 0.16);
      break;
    case 'emblem':
    case 'wings':
      for (let i = 0; i < 4; i++) {
        const w = s * (0.5 - i * 0.09), y = -s * 0.28 + i * s * 0.2;
        g.beginPath(); g.moveTo(0, y); g.lineTo(w, y - s * 0.12); g.lineTo(w * 0.9, y + s * 0.1); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(0, y); g.lineTo(-w, y - s * 0.12); g.lineTo(-w * 0.9, y + s * 0.1); g.closePath(); g.fill();
      }
      g.beginPath(); g.ellipse(0, s * 0.18, s * 0.1, s * 0.26, 0, 0, 7); g.fill();
      break;
    case 'rings':
      g.lineWidth = Math.max(2, s * 0.08);
      for (const r of [0.42, 0.28]) { g.beginPath(); g.arc(0, 0, s * r, 0, 7); g.stroke(); }
      break;
    case 'bow':
      for (const sx of [-1, 1]) {
        g.beginPath();
        g.moveTo(0, 0); g.lineTo(sx * s * 0.5, -s * 0.22); g.lineTo(sx * s * 0.5, s * 0.22);
        g.closePath(); g.fill();
      }
      g.beginPath(); g.arc(0, 0, s * 0.14, 0, 7); g.fill();
      break;
  }
  g.restore();
}

function drawOutfit(g, d, s) {
  const split = Math.round(s * 0.62);       // top above, lower half below
  g.fillStyle = d.top;
  g.fillRect(0, 0, s, split);
  g.fillStyle = d.bottom;
  g.fillRect(0, split, s, s - split);
  // neckline and shoulder shading
  g.fillStyle = 'rgba(0,0,0,0.22)';
  g.fillRect(0, 0, s, s * 0.1);
  g.beginPath(); g.ellipse(s / 2, 0, s * 0.18, s * 0.1, 0, 0, 7); g.fill();
  // waist band
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.fillRect(0, split - s * 0.03, s, s * 0.06);
  if (d.lower === 'skirt') {
    g.strokeStyle = 'rgba(0,0,0,0.35)';
    g.lineWidth = Math.max(1, s * 0.01);
    for (let x = 0; x < s; x += s * 0.06) {
      g.beginPath(); g.moveTo(x, split); g.lineTo(x + s * 0.02, s); g.stroke();
    }
  } else {
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.fillRect(s / 2 - s * 0.01, split, s * 0.02, s - split);
    g.fillStyle = 'rgba(255,255,255,0.06)';
    g.fillRect(0, split + s * 0.02, s, s * 0.02);
  }
  // shirt print, once on the front of the body
  if (d.print && d.print !== 'none') printMark(g, d.print, [s / 2, split * 0.55], s * 0.16, d.accent);
  // cloth grain
  for (let i = 0; i < 240; i++) {
    g.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`;
    g.fillRect(Math.random() * s, Math.random() * s, 2, 2);
  }
}

const portraits = new Map();

// Body texture for the 3D character.
export function charTexture(def) {
  const key = 'char_' + def.id;
  if (cache.has(key)) return cache.get(key);
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  drawOutfit(cv.getContext('2d'), def, 256);
  const tex = new THREE.CanvasTexture(cv);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  // The body cylinder has u = 0 at its front, so shift the print to the chest.
  tex.wrapS = THREE.RepeatWrapping;
  tex.offset.x = 0.5;
  cache.set(key, tex);
  return tex;
}

// Card picture for the menu, drawn from the same colours.
export function charPortrait(id) {
  if (portraits.has(id)) return portraits.get(id);
  const d = charById(id);
  const cv = document.createElement('canvas');
  cv.width = 120; cv.height = 150;
  const g = cv.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, 150);
  bg.addColorStop(0, d.girl ? '#2a1a22' : '#1a2028');
  bg.addColorStop(1, '#0a0a0e');
  g.fillStyle = bg; g.fillRect(0, 0, 120, 150);
  // floor shadow
  g.fillStyle = 'rgba(0,0,0,0.45)';
  g.beginPath(); g.ellipse(60, 143, 38, 7, 0, 0, 7); g.fill();
  // legs and shoes
  g.fillStyle = d.skin;
  g.fillRect(48, 104, 9, 30); g.fillRect(63, 104, 9, 30);
  g.fillStyle = d.shoes;
  g.fillRect(45, 132, 14, 9); g.fillRect(61, 132, 14, 9);
  if (d.lower === 'skirt') {
    g.fillStyle = d.bottom;
    g.beginPath(); g.moveTo(44, 92); g.lineTo(76, 92); g.lineTo(84, 114); g.lineTo(36, 114); g.closePath(); g.fill();
  } else if (d.lower === 'shorts') {
    g.fillStyle = d.bottom; g.fillRect(44, 92, 32, 16);
  } else {
    g.fillStyle = d.bottom; g.fillRect(45, 92, 13, 42); g.fillRect(61, 92, 13, 42);
  }
  // torso (same colours as the body texture)
  g.fillStyle = d.top;
  g.beginPath();
  g.moveTo(44, 58); g.lineTo(76, 58); g.lineTo(78, 94); g.lineTo(42, 94); g.closePath(); g.fill();
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.fillRect(42, 90, 36, 5);
  // arms
  g.fillStyle = d.skin;
  g.fillRect(36, 60, 8, 32); g.fillRect(76, 60, 8, 32);
  if (d.print && d.print !== 'none') printMark(g, d.print, [60, 74], 9, d.accent);
  // head
  g.fillStyle = d.skin;
  g.beginPath(); g.ellipse(60, 44, 14, 16, 0, 0, 7); g.fill();
  // hair
  g.fillStyle = d.hair;
  g.beginPath();
  g.ellipse(60, 36, 16, 12, 0, Math.PI, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(60, 40, 16, 16, 0, Math.PI * 1.05, Math.PI * 1.95);
  g.fill();
  if (d.long) { g.fillRect(44, 36, 6, 34); g.fillRect(70, 36, 6, 34); }
  // eyes
  g.fillStyle = '#0a0a0e';
  g.beginPath(); g.arc(55, 44, 2, 0, 7); g.arc(65, 44, 2, 0, 7); g.fill();
  const url = cv.toDataURL('image/png');
  portraits.set(id, url);
  return url;
}

// Grotesque ghost face, drawn to a data URL for the jumpscare overlay.
export function ghostFaceDataURL() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 512;
  const g = cv.getContext('2d');
  g.fillStyle = '#0a0708';
  g.fillRect(0, 0, 512, 512);
  const grd = g.createRadialGradient(256, 230, 30, 256, 256, 300);
  grd.addColorStop(0, '#cdd3c8');
  grd.addColorStop(0.55, '#8d9489');
  grd.addColorStop(1, 'rgba(10,8,10,0)');
  g.fillStyle = grd;
  g.beginPath();
  g.ellipse(256, 250, 150, 205, 0, 0, 7);
  g.fill();
  // eyes
  for (const ex of [196, 316]) {
    g.fillStyle = '#07050a';
    g.beginPath(); g.ellipse(ex, 200, 34, 46, 0, 0, 7); g.fill();
    g.fillStyle = '#ff2a2a';
    g.beginPath(); g.arc(ex, 205, 7, 0, 7); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.7)'; g.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      g.beginPath(); g.moveTo(ex - 30 + i * 12, 160); g.lineTo(ex - 20 + i * 12, 170); g.stroke();
    }
  }
  // screaming mouth
  g.fillStyle = '#0a0406';
  g.beginPath();
  g.ellipse(256, 350, 62, 88, 0, 0, 7);
  g.fill();
  g.fillStyle = '#e9e3d3';
  for (let i = 0; i < 9; i++) {
    g.save();
    g.translate(200 + i * 14, 292);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(7, 34); g.lineTo(14, 0); g.fill();
    g.restore();
    g.save();
    g.translate(200 + i * 14, 410);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(7, -30); g.lineTo(14, 0); g.fill();
    g.restore();
  }
  // blood streaks
  for (let i = 0; i < 24; i++) {
    g.fillStyle = `rgba(${90 + Math.random() * 60 | 0},0,0,${0.3 + Math.random() * 0.5})`;
    const x = 120 + Math.random() * 290;
    g.fillRect(x, 130 + Math.random() * 120, 3 + Math.random() * 5, 60 + Math.random() * 190);
  }
  return cv.toDataURL('image/png');
}
