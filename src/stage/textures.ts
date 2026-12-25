import * as THREE from 'three';

export {
  createDdj400FrontBrandTexture,
  createDdj400TopTexture,
  createDjLaptopScreenTexture,
  createSpeakerGrilleTexture
} from './gearTextures';

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2d(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2d(ix, iy);
  const b = hash2d(ix + 1, iy);
  const c = hash2d(ix, iy + 1);
  const d = hash2d(ix + 1, iy + 1);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2d(x: number, y: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * valueNoise2d(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

/**
 * Crisp ultra-sharp geometric sans-serif DJ booth front signage texture (2048x512).
 * Automatically adapts font size and tracking for any custom DJ stage name.
 */
export function createBoothLogoTexture(rawLabel = 'RANDOM.JO'): THREE.CanvasTexture {
  const width = 2048;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, width, height);

  const text = (rawLabel.trim() || 'RANDOM.JO').slice(0, 32).toUpperCase();
  const maxTextWidth = width - 160;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let fontSize = text.length <= 10 ? 192 : text.length <= 16 ? 152 : 116;
  let letterSpacing = text.length <= 10 ? 26 : text.length <= 16 ? 16 : 9;

  const measureGlyphs = () => {
    ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", "Avenir Next", "Montserrat", "Helvetica Neue", sans-serif`;
    const glyphs = text.split('');
    const widths = glyphs.map((ch) => (ch === '.' ? Math.round(fontSize * 0.23) : ctx.measureText(ch).width));
    const total = widths.reduce((sum, w) => sum + w, 0) + letterSpacing * Math.max(0, glyphs.length - 1);
    return { glyphs, widths, total };
  };

  let measured = measureGlyphs();
  while (measured.total > maxTextWidth && fontSize > 64) {
    fontSize = Math.max(64, Math.floor(fontSize * 0.9));
    letterSpacing = Math.max(4, Math.floor(letterSpacing * 0.85));
    measured = measureGlyphs();
  }

  const { glyphs, widths, total: totalWidth } = measured;
  const dotRadius = Math.max(7, Math.round(fontSize * 0.075));
  const dotYOffset = Math.round(fontSize * 0.2);

  const drawLogoPass = (fillStyle: string, shadowColor: string, shadowBlur: number) => {
    ctx.save();
    ctx.fillStyle = fillStyle;
    ctx.shadowColor = shadowColor;
    ctx.shadowBlur = shadowBlur;
    let cursorX = (width - totalWidth) * 0.5;
    const centerY = height * 0.5;

    for (let i = 0; i < glyphs.length; i++) {
      const ch = glyphs[i];
      const w = widths[i];
      if (ch === '.') {
        ctx.beginPath();
        ctx.arc(cursorX + w * 0.5, centerY + dotYOffset, dotRadius, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillText(ch, cursorX + w * 0.5, centerY);
      }
      cursorX += w + letterSpacing;
    }
    ctx.restore();
  };

  // Neutral-white luminance mask so booth shader tints cleanly for EP.07, EP.08, or custom DJ signage colors
  drawLogoPass('#B8EFFF', '#7AD8FF', 8);
  drawLogoPass('#E4F8FF', '#B8EFFF', 2);
  drawLogoPass('#FFFFFF', 'transparent', 0);

  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;
  texture.needsUpdate = true;
  return texture;
}

export function createRandomJoLogoTexture(): THREE.CanvasTexture {
  return createBoothLogoTexture('RANDOM.JO');
}

/**
 * Brushed dark anodized gunmetal roughness/bump texture for the architectural DJ booth & flight cases.
 */
export function createBrushedMetalTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#888888';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const streak = 115 + Math.floor(hash2d(y * 0.7, 3.1) * 42);
    ctx.fillStyle = `rgb(${streak},${streak},${streak})`;
    ctx.fillRect(0, y, size, 1);
  }

  for (let i = 0; i < 400; i++) {
    const x = Math.floor(hash2d(i, 1.3) * size);
    const y = Math.floor(hash2d(i, 7.9) * size);
    const w = 24 + Math.floor(hash2d(i, 4.2) * 90);
    const v = 100 + Math.floor(hash2d(i, 9.5) * 60);
    ctx.fillStyle = `rgba(${v},${v},${v},0.22)`;
    ctx.fillRect(x, y, w, 1);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 1.5);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Procedural wet concert stage deck mask (512x512):
 * R = puddle glossiness, G = interlocking panel seam lines, B = fine dark grip grit.
 */
export function createWetDeckMaskTexture(): THREE.DataTexture {
  const size = 512;
  const data = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;

      const n1 = fbm2d(u * 5.0 + 1.3, v * 4.0 + 2.7, 4);
      const n2 = fbm2d(u * 13.0 + 5.1, v * 11.0 + 3.4, 3);
      const puddleRaw = n1 * 0.72 + n2 * 0.28;
      const puddle = Math.max(0, Math.min(1, (puddleRaw - 0.34) / 0.34));

      const gx = (u * 16.0) % 1.0;
      const gy = (v * 8.0) % 1.0;
      const seamX = gx < 0.018 || gx > 0.982 ? 1.0 : 0.0;
      const seamY = gy < 0.022 || gy > 0.978 ? 1.0 : 0.0;
      const seam = Math.max(seamX, seamY);

      const grit = valueNoise2d(u * 80.0, v * 80.0);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(puddle * 255);
      data[idx + 1] = Math.round(seam * 255);
      data[idx + 2] = Math.round(grit * 255);
      data[idx + 3] = 255;
    }
  }

  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Soft billowing multi-octave atmospheric haze puff texture (256x256).
 */
export function createHazePuffTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x / (size - 1)) * 2 - 1;
      const ny = (y / (size - 1)) * 2 - 1;
      const distSq = nx * nx + ny * ny;
      const radial = Math.max(0, 1 - distSq);
      const softRadial = Math.pow(radial, 2.45);
      const cloud = fbm2d((nx + 1.5) * 2.6, (ny + 1.5) * 2.2, 4);
      const alpha = Math.max(0, Math.min(1, softRadial * (0.34 + cloud * 0.78)));

      const idx = (y * size + x) * 4;
      img.data[idx] = 255;
      img.data[idx + 1] = 255;
      img.data[idx + 2] = 255;
      img.data[idx + 3] = Math.round(alpha * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Crisp electric-cyan / white strobe halation flare texture for side towers & front-barrier bar.
 */
export function createCyanStrobeGlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cx = size * 0.5;
  const cy = size * 0.5;

  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, cx);
  grad.addColorStop(0.0, 'rgba(240, 254, 255, 1.0)');
  grad.addColorStop(0.18, 'rgba(118, 245, 255, 0.88)');
  grad.addColorStop(0.45, 'rgba(32, 196, 255, 0.30)');
  grad.addColorStop(0.78, 'rgba(16, 110, 210, 0.06)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const streak = ctx.createLinearGradient(0, cy, size, cy);
  streak.addColorStop(0.0, 'rgba(56, 242, 255, 0.0)');
  streak.addColorStop(0.32, 'rgba(120, 244, 255, 0.25)');
  streak.addColorStop(0.5, 'rgba(235, 254, 255, 0.65)');
  streak.addColorStop(0.68, 'rgba(120, 244, 255, 0.25)');
  streak.addColorStop(1.0, 'rgba(56, 242, 255, 0.0)');
  ctx.fillStyle = streak;
  ctx.fillRect(0, cy - 12, size, 24);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Soft studio lightbank falloff texture used inside the PMREM festival environment scene
 * so metallic reflections show smooth softbox highlights rather than hard-edged quads.
 */
function createSoftboxFalloffTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const ny = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const nx = (x / (size - 1)) * 2 - 1;
      const edgeX = Math.max(0, 1 - nx * nx);
      const edgeY = Math.max(0, 1 - ny * ny);
      const soft = Math.pow(edgeX * edgeY, 0.72);
      const v = Math.round(soft * 255);
      const idx = (y * size + x) * 4;
      img.data[idx] = v;
      img.data[idx + 1] = v;
      img.data[idx + 2] = v;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a rich multi-lobe HDR studio festival PMREM reflection environment:
 * - Overhead cyan & molten-gold stage light banks
 * - Warm golden-peach sunset horizon wrap
 * - Crisp white specular truss strip highlights
 * - Subtle dark wet-floor specular bounce
 * Ensures every metallic rail, DDJ-400 platter, truss chord, headphone yoke,
 * glossy character eye, and silk hair highlight reflects authentic concert light.
 */
export function createFestivalEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x050914);

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const softboxTex = createSoftboxFalloffTexture();

  // 1. Seamless HDR Festival Sky + Warm Golden-Peach Sunset Horizon + Wet-Floor Bounce Dome
  const domeGeo = new THREE.SphereGeometry(32, 32, 20);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float y = d.y;

        // Upper sky: deep midnight-indigo zenith -> twilight violet -> warm golden-peach horizon band
        float skyT = clamp(y, 0.0, 1.0);
        vec3 zenith = vec3(0.035, 0.072, 0.165);
        vec3 midSky = vec3(0.10, 0.14, 0.28);
        vec3 horizonPeach = vec3(1.18, 0.62, 0.36);
        vec3 horizonGold = vec3(1.68, 1.08, 0.56);

        vec3 skyCol = mix(midSky, zenith, pow(max(1e-4, skyT), 0.62));
        float horizonBand = exp(-pow(max(1e-4, abs(y - 0.055) / 0.17), 1.65));
        float backSunBias = smoothstep(-0.35, 0.85, -d.z);
        vec3 sunsetGlow = mix(horizonPeach, horizonGold, backSunBias * 0.72);
        skyCol += sunsetGlow * horizonBand * (0.62 + 0.58 * backSunBias);

        // Subtle cool-cyan vs warm-coral lateral stage wash around upper hemisphere
        float sideCyan = smoothstep(-0.1, -0.85, d.x) * exp(-pow(max(1e-4, abs(y - 0.28) / 0.32), 2.0));
        float sideWarm = smoothstep(0.1, 0.85, d.x) * exp(-pow(max(1e-4, abs(y - 0.26) / 0.32), 2.0));
        skyCol += vec3(0.14, 0.78, 0.96) * sideCyan * 0.45;
        skyCol += vec3(0.96, 0.46, 0.24) * sideWarm * 0.38;

        // Lower hemisphere: subtle dark wet-floor mirror bounce (prevents dead-black metallic undersides)
        float floorMask = smoothstep(0.02, -0.08, y);
        float floorRim = exp(-pow(max(1e-4, abs(y + 0.14) / 0.24), 1.8));
        vec3 wetBase = vec3(0.026, 0.046, 0.088);
        vec3 wetBounce = mix(vec3(0.08, 0.28, 0.38), vec3(0.32, 0.18, 0.09), smoothstep(-0.6, 0.6, d.x));
        vec3 floorCol = wetBase + wetBounce * floorRim * 0.82;

        vec3 finalCol = mix(skyCol, floorCol, floorMask);
        gl_FragColor = vec4(finalCol, 1.0);
      }
    `
  });
  disposableGeos.push(domeGeo);
  disposableMats.push(domeMat);
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  const addLightPanel = (
    width: number,
    height: number,
    pos: [number, number, number],
    lookTarget: [number, number, number],
    hexColor: number,
    intensity: number,
    useSoftbox = true
  ) => {
    const geo = new THREE.PlaneGeometry(width, height);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(hexColor).multiplyScalar(intensity),
      map: useSoftbox ? softboxTex : null,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false
    });
    disposableGeos.push(geo);
    disposableMats.push(mat);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(lookTarget[0], lookTarget[1], lookTarget[2]);
    envScene.add(mesh);
  };

  // 2. Overhead Cyan & Gold Stage Light Banks
  addLightPanel(18, 9, [-13.5, 11.5, -10.0], [0, 2.5, 0], 0x22eeff, 2.35);
  addLightPanel(16, 8, [0.0, 14.5, -9.5], [0, 2.0, 0], 0xffcf6e, 2.55);
  addLightPanel(18, 9, [13.5, 11.5, -10.0], [0, 2.5, 0], 0xff8842, 1.95);
  addLightPanel(15, 6, [0.0, 15.8, 7.5], [0, 2.0, -1.5], 0x9ce8ff, 1.65);

  // 3. Warm Golden-Peach Sunset Horizon Reflection Ribbons
  addLightPanel(26, 4.8, [-9.0, 3.2, -17.5], [0, 2.2, 0], 0xffa860, 1.75);
  addLightPanel(26, 4.8, [9.0, 3.2, -17.5], [0, 2.2, 0], 0xff8b58, 1.55);
  addLightPanel(18, 4.2, [0.0, 2.4, 17.5], [0, 2.0, 0], 0xffb878, 1.15);

  // 4. Crisp White Specular Truss Strip Highlights (sharp concert glints on rails, platters & eyes)
  addLightPanel(24.0, 1.15, [0.0, 16.5, -2.5], [0, 1.5, -1.0], 0xf6fbff, 3.25);
  addLightPanel(14.0, 0.95, [-14.0, 8.2, 10.5], [0, 2.0, -1.0], 0xd8f8ff, 2.85);
  addLightPanel(14.0, 0.95, [14.0, 8.2, 10.5], [0, 2.0, -1.0], 0xfff0d8, 2.65);
  addLightPanel(1.2, 12.0, [-17.0, 7.5, -4.0], [0, 3.0, 0], 0x7ef6ff, 2.25);
  addLightPanel(1.2, 12.0, [17.0, 7.5, -4.0], [0, 3.0, 0], 0xffc67c, 2.1);

  // 5. Subtle Dark Wet-Floor Bounce Cards (illuminates underside chamfers & bevels softly)
  addLightPanel(20, 14, [-8.5, -10.5, -3.0], [0, 2.0, 0], 0x1ca8cc, 0.58);
  addLightPanel(20, 14, [8.5, -10.5, -3.0], [0, 2.0, 0], 0xd88442, 0.48);

  const envRT = pmrem.fromScene(envScene, 0.032);

  for (const geo of disposableGeos) geo.dispose();
  for (const mat of disposableMats) mat.dispose();
  softboxTex.dispose();
  pmrem.dispose();

  return envRT.texture;
}
