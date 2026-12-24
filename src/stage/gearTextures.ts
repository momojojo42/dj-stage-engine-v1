import * as THREE from 'three';

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Dark perforated acoustic steel speaker grille texture (256x256) for angled booth wedge monitors & sub-stacks.
 */
export function createSpeakerGrilleTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#181e27';
  ctx.fillRect(0, 0, size, size);

  const wooferGrad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.58,
    8,
    size * 0.5,
    size * 0.58,
    size * 0.34
  );
  wooferGrad.addColorStop(0.0, '#07090d');
  wooferGrad.addColorStop(0.55, '#0c1017');
  wooferGrad.addColorStop(0.82, '#141a24');
  wooferGrad.addColorStop(1.0, '#181e27');
  ctx.fillStyle = wooferGrad;
  ctx.fillRect(0, 0, size, size);

  const hornGrad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.22,
    4,
    size * 0.5,
    size * 0.22,
    size * 0.16
  );
  hornGrad.addColorStop(0.0, '#06080c');
  hornGrad.addColorStop(1.0, 'rgba(24, 30, 39, 0.0)');
  ctx.fillStyle = hornGrad;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#05070a';
  const stepX = 10;
  const stepY = 9;
  for (let row = 1; row < Math.floor(size / stepY); row++) {
    const offsetX = (row % 2) * (stepX * 0.5);
    for (let col = 1; col < Math.floor(size / stepX); col++) {
      ctx.beginPath();
      ctx.arc(col * stepX + offsetX, row * stepY, 2.7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.strokeStyle = '#2e3848';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, size - 8, size - 8);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Detailed Pioneer DDJ-400 2-Channel All-in-One DJ Controller top faceplate texture (1024x512).
 */
export function createDdj400TopTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0d1016';
  ctx.fillRect(0, 0, w, h);

  const deckGrad = ctx.createLinearGradient(0, 0, w, 0);
  deckGrad.addColorStop(0.0, '#12161f');
  deckGrad.addColorStop(0.35, '#12161f');
  deckGrad.addColorStop(0.36, '#0b0e14');
  deckGrad.addColorStop(0.64, '#0b0e14');
  deckGrad.addColorStop(0.65, '#12161f');
  deckGrad.addColorStop(1.0, '#12161f');
  ctx.fillStyle = deckGrad;
  ctx.fillRect(10, 10, w - 20, h - 20);

  ctx.strokeStyle = 'rgba(175, 195, 220, 0.24)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w * 0.355, 16);
  ctx.lineTo(w * 0.355, h - 16);
  ctx.moveTo(w * 0.645, 16);
  ctx.lineTo(w * 0.645, h - 16);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(160, 180, 208, 0.28)';
  ctx.lineWidth = 3;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  for (const sx of [56, w - 56]) {
    ctx.fillStyle = '#05070a';
    ctx.fillRect(sx - 5, 175, 10, 160);
    ctx.strokeStyle = 'rgba(210, 225, 245, 0.45)';
    ctx.lineWidth = 1.5;
    for (let t = 0; t <= 10; t++) {
      const ty = 180 + t * 15;
      const tickW = t === 5 ? 16 : 9;
      ctx.beginPath();
      ctx.moveTo(sx - 10 - tickW, ty);
      ctx.lineTo(sx - 10, ty);
      ctx.moveTo(sx + 10, ty);
      ctx.lineTo(sx + 10 + tickW, ty);
      ctx.stroke();
    }
  }

  ctx.fillStyle = '#040609';
  ctx.fillRect(w * 0.5 - 74, 48, 148, 12);
  ctx.strokeStyle = 'rgba(215, 230, 250, 0.5)';
  ctx.lineWidth = 1.5;
  for (let i = -4; i <= 4; i++) {
    const cx = w * 0.5 + i * 16;
    ctx.beginPath();
    ctx.moveTo(cx, 38);
    ctx.lineTo(cx, 45);
    ctx.moveTo(cx, 63);
    ctx.lineTo(cx, 70);
    ctx.stroke();
  }

  for (const fx of [w * 0.5 - 66, w * 0.5 + 66]) {
    ctx.fillStyle = '#040609';
    ctx.fillRect(fx - 5, 96, 10, 126);
    ctx.strokeStyle = 'rgba(210, 225, 245, 0.45)';
    for (let i = 0; i <= 8; i++) {
      const fy = 100 + i * 14.5;
      ctx.beginPath();
      ctx.moveTo(fx - 18, fy);
      ctx.lineTo(fx - 9, fy);
      ctx.moveTo(fx + 9, fy);
      ctx.lineTo(fx + 18, fy);
      ctx.stroke();
    }
  }

  for (const kx of [w * 0.5 - 68, w * 0.5 + 68]) {
    for (let row = 0; row < 4; row++) {
      const ky = 268 + row * 56;
      ctx.strokeStyle = row === 0 ? 'rgba(56, 248, 255, 0.55)' : 'rgba(205, 220, 242, 0.42)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(kx, ky, 20, Math.PI * 0.25, Math.PI * 1.75);
      ctx.stroke();
    }
  }

  ctx.fillStyle = 'rgba(235, 245, 255, 0.84)';
  ctx.font = '700 18px "Avenir Next", "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Pioneer DJ', w * 0.5, 488);

  ctx.fillStyle = 'rgba(180, 205, 230, 0.58)';
  ctx.font = '600 12px "SF Mono", Menlo, monospace';
  ctx.fillText('DDJ-400', w * 0.5, 244);

  ctx.font = '700 10px "Inter", sans-serif';
  ctx.fillStyle = 'rgba(165, 210, 235, 0.55)';
  for (const px of [w * 0.2, w * 0.8]) {
    ctx.fillText('HOT CUE   PAD FX   BEAT JUMP   SAMPLER', px, 152);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Crisp front-edge Pioneer DJ branding texture (1024x128) facing the audience on the DDJ-400 chassis.
 */
export function createDdj400FrontBrandTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0c0f15';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#242d3b';
  ctx.fillRect(0, 0, w, 5);
  ctx.fillStyle = '#06080c';
  ctx.fillRect(0, h - 6, w, 6);

  ctx.fillStyle = '#eef6ff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 54px "Avenir Next", "Montserrat", "Inter", sans-serif';
  ctx.fillText('Pioneer DJ', w * 0.5, h * 0.52);

  ctx.fillStyle = '#7adfff';
  ctx.textAlign = 'left';
  ctx.font = '700 24px "Avenir Next", "Inter", sans-serif';
  ctx.fillText('rekordbox', 48, h * 0.54);

  for (const jx of [w - 130, w - 82]) {
    ctx.beginPath();
    ctx.arc(jx, h * 0.52, 13, 0, Math.PI * 2);
    ctx.fillStyle = '#040508';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#6c7a8e';
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Glowing Dual-Deck Rekordbox / Serato DJ Pro laptop screen texture (1024x640).
 */
export function createDjLaptopScreenTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 640;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0a0f1a';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#121b2c';
  ctx.fillRect(0, 0, w, 40);
  ctx.fillStyle = '#38f8ff';
  ctx.font = '800 18px "Avenir Next", "Inter", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('rekordbox // DJ PRO', 18, 20);

  ctx.fillStyle = '#ffbe6b';
  ctx.font = '700 15px "SF Mono", Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('MASTER SYNC  ·  130.0 BPM  ·  KEY 8A', w * 0.5, 20);

  ctx.fillStyle = '#52ff9b';
  ctx.textAlign = 'right';
  ctx.fillText('LIVE OUTPUT ●', w - 18, 20);

  const drawDeckPanel = (
    x0: number,
    deckNum: number,
    title: string,
    artist: string,
    timeStr: string,
    accent: string,
    needleAngle: number
  ) => {
    const pw = 492;
    const ph = 204;
    ctx.fillStyle = '#101827';
    ctx.fillRect(x0, 48, pw, ph);
    ctx.strokeStyle = 'rgba(130, 175, 220, 0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x0, 48, pw, ph);

    ctx.fillStyle = accent;
    ctx.fillRect(x0, 48, 6, 46);
    ctx.fillStyle = '#eaf6ff';
    ctx.font = '700 17px "Inter", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(title, x0 + 18, 65);
    ctx.fillStyle = '#8da7c7';
    ctx.font = '500 13px "Inter", sans-serif';
    ctx.fillText(artist, x0 + 18, 84);

    ctx.fillStyle = accent;
    ctx.font = '800 26px "SF Mono", Menlo, monospace';
    ctx.textAlign = 'right';
    ctx.fillText('130.0', x0 + pw - 14, 67);
    ctx.fillStyle = '#a2bddb';
    ctx.font = '600 12px "SF Mono", Menlo, monospace';
    ctx.fillText(timeStr, x0 + pw - 14, 86);

    const cx = deckNum === 1 ? x0 + pw - 86 : x0 + 86;
    const cy = 172;
    const r = 64;

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#090e18';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = accent;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, r - 10, 0, Math.PI * 2);
    ctx.fillStyle = '#d4e6f8';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(needleAngle) * (r - 12), cy + Math.sin(needleAngle) * (r - 12));
    ctx.lineWidth = 5;
    ctx.strokeStyle = deckNum === 1 ? '#122238' : '#e62c4a';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 22, 0, Math.PI * 2);
    ctx.fillStyle = '#0b1220';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 12px "SF Mono", Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('130', cx, cy + 1);

    const padStartX = deckNum === 1 ? x0 + 18 : x0 + 174;
    const padColors = [
      '#2bf6ff',
      '#ff3b9a',
      '#ffb84d',
      '#4dff88',
      '#687eff',
      '#ff5468',
      '#3ef2c8',
      '#ffe45e'
    ];
    for (let i = 0; i < 8; i++) {
      const col = i % 4;
      const row = Math.floor(i / 4);
      ctx.fillStyle = padColors[i];
      ctx.fillRect(padStartX + col * 72, 114 + row * 38, 62, 28);
      ctx.fillStyle = '#09101a';
      ctx.font = '800 11px "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`CUE ${i + 1}`, padStartX + col * 72 + 31, 129 + row * 38);
    }

    ctx.fillStyle = '#060a12';
    ctx.fillRect(padStartX, 196, 280, 38);
    for (let bx = 0; bx < 70; bx++) {
      const amp = 6 + Math.floor(hash2d(bx * 0.4 + deckNum * 11, 2.3) * 26);
      ctx.fillStyle = bx < 34 ? accent : 'rgba(135, 175, 220, 0.48)';
      ctx.fillRect(padStartX + bx * 4, 215 - amp * 0.5, 3, amp);
    }
  };

  drawDeckPanel(14, 1, 'BAILE SUNSET (RANDOM.JO VIP)', 'RANDOM.JO · COACHELLA EDIT', '02:14.8', '#2ef6ff', -2.35);
  drawDeckPanel(518, 2, 'GOLDEN HOUR DROP 130', 'RIO CLUB SYSTEM · EXT MIX', '01:08.2', '#ff9d42', -1.25);

  ctx.fillStyle = '#070b14';
  ctx.fillRect(14, 262, w - 28, 140);
  ctx.strokeStyle = 'rgba(120, 170, 220, 0.25)';
  ctx.strokeRect(14, 262, w - 28, 140);

  const drawWaveformLane = (yCenter: number, seedOff: number, isDeck1: boolean) => {
    for (let x = 20; x < w - 20; x += 3) {
      const nLow = hash2d(x * 0.045 + seedOff, 1.7);
      const nMid = hash2d(x * 0.14 + seedOff, 4.9);
      const beatPulse = Math.pow(Math.abs(Math.sin((x - w * 0.5) * 0.055)), 4.0);
      const hLow = 10 + nLow * 34 + beatPulse * 14;
      const hMid = 6 + nMid * 22;

      ctx.fillStyle = isDeck1 ? '#1896ff' : '#ff6838';
      ctx.fillRect(x, yCenter - hLow * 0.5, 2.4, hLow);

      ctx.fillStyle = isDeck1 ? '#62fbff' : '#ffd166';
      ctx.fillRect(x, yCenter - hMid * 0.5, 2.4, hMid);
    }
  };

  drawWaveformLane(300, 3.1, true);
  drawWaveformLane(364, 17.4, false);

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, 262);
  ctx.lineTo(w * 0.5, 402);
  ctx.stroke();

  ctx.fillStyle = '#0d1422';
  ctx.fillRect(14, 414, 210, 212);
  ctx.fillStyle = '#0f1726';
  ctx.fillRect(232, 414, w - 246, 212);

  const crates = ['★ LIVE SET 2026', 'BAILE FUNK 130', 'SUNSET OPENER', 'COACHELLA PEAK', 'AFRO HOUSE', 'ACAPELLAS'];
  ctx.textAlign = 'left';
  for (let i = 0; i < crates.length; i++) {
    const cy = 436 + i * 31;
    if (i === 0) {
      ctx.fillStyle = 'rgba(46, 246, 255, 0.22)';
      ctx.fillRect(18, cy - 13, 202, 26);
      ctx.fillStyle = '#62fbff';
    } else {
      ctx.fillStyle = '#9bb2cf';
    }
    ctx.font = '600 13px "Inter", sans-serif';
    ctx.fillText(crates[i], 28, cy);
  }

  const tracks = [
    ['01', 'BAILE SUNSET (RANDOM.JO VIP)', 'RANDOM.JO', '130.0', '8A'],
    ['02', 'GOLDEN HOUR DROP 130', 'RIO CLUB SYSTEM', '130.0', '8A'],
    ['03', 'NEON COACHELLA ANTHEM', 'RANDOM.JO × KAI', '128.0', '9A'],
    ['04', 'MIDNIGHT RAIN (FESTIVAL MIX)', 'SOLAR PULSE', '130.0', '7A'],
    ['05', 'FAVELA BASSLINE (CLUB DUB)', 'MC NOVA', '131.0', '8A'],
    ['06', 'DESERT SKYLINE OUTRO', 'RANDOM.JO', '126.0', '10B']
  ];
  for (let i = 0; i < tracks.length; i++) {
    const ry = 438 + i * 32;
    if (i === 0) {
      ctx.fillStyle = '#1878d8';
      ctx.fillRect(236, ry - 14, w - 254, 28);
      ctx.fillStyle = '#ffffff';
    } else {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'transparent';
      ctx.fillRect(236, ry - 14, w - 254, 28);
      ctx.fillStyle = '#c2d4eb';
    }
    ctx.font = '600 13px "SF Mono", Menlo, monospace';
    ctx.fillText(tracks[i][0], 248, ry);
    ctx.font = '600 13px "Inter", sans-serif';
    ctx.fillText(tracks[i][1], 286, ry);
    ctx.fillStyle = i === 0 ? '#dff8ff' : '#7f99ba';
    ctx.fillText(tracks[i][2], 620, ry);
    ctx.fillStyle = i === 0 ? '#ffffff' : '#62fbff';
    ctx.font = '700 13px "SF Mono", Menlo, monospace';
    ctx.fillText(tracks[i][3], 845, ry);
    ctx.fillStyle = i === 0 ? '#ffe599' : '#ffbe6b';
    ctx.fillText(tracks[i][4], 930, ry);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}
