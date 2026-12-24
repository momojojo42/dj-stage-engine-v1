import * as THREE from 'three';
import { ASSETS } from '../config/assets';
import { STAGE_BOUNDS } from '../config/constants';
import { mergeGeometriesSafe } from '../core/GeometryOptimizer';
import type { AudioFrameState, CueAct, CueSheetData, EpisodeId } from '../types/stage';

export type { CueAct, CueSheetData };

export interface ShowDirectorCallbacks {
  onPyroBurst?: () => void;
  onActChanged?: (actLabel: string, actIndex: number) => void;
  onRequestCameraShot?: (shotName: string) => void;
}

export interface SetActOptions {
  triggerFx?: boolean;
  lockPermanent?: boolean;
  requestCameraShot?: boolean;
}

export interface ShowDirectorController {
  group: THREE.Group;
  ready: Promise<void>;
  setEpisode: (episode: EpisodeId) => void;
  getActiveActLabel: () => string;
  getActiveActIndex: () => number;
  setAct: (actIndex: number, options?: SetActOptions) => string;
  triggerNextAct: () => string;
  triggerShockwave: () => void;
  update: (time: number, dt: number, audio?: AudioFrameState) => void;
}

const DEFAULT_CUE_SHEET: CueSheetData = {
  version: '1.0',
  bpm: 130,
  episodes: {
    ep07: {
      label: 'EP.07 // BREAK THE CHAINS',
      acts: [
        {
          act: 'SCENE 1',
          title: 'DISTANT SIGNALS',
          subtitle: 'TWO MECHAS AWAKEN // 130 BPM',
          startSec: 0,
          cameraShot: 'Hero Crane Sweep',
          firewallIntensity: 0.08,
          pyroBurst: false
        },
        {
          act: 'SCENE 2',
          title: 'BEHIND THE GLASS',
          subtitle: 'GLASS BARRIER // SIGNAL LOCK',
          startSec: 10,
          cameraShot: 'Booth Close-Up',
          firewallIntensity: 0.65,
          pyroBurst: false
        },
        {
          act: 'SCENE 3',
          title: 'TEAMING UP',
          subtitle: 'CRIMSON FIREWALL // SYNCHRONIZED',
          startSec: 20,
          cameraShot: 'Left Broadcast',
          firewallIntensity: 1.0,
          pyroBurst: false
        },
        {
          act: 'SCENE 4',
          title: 'BREAKING FREE',
          subtitle: 'OVERDRIVE DROP // FULL PYRO RELEASE',
          startSec: 30,
          cameraShot: 'Drop Push-In',
          firewallIntensity: 0.95,
          pyroBurst: true
        },
        {
          act: 'SCENE 5',
          title: 'FINGERTIP UNION',
          subtitle: 'GOLDEN SUNRISE // SKYLINE CLIMAX',
          startSec: 40,
          cameraShot: 'High Aerial Fireworks',
          firewallIntensity: 0.3,
          pyroBurst: true
        },
        {
          act: 'SCENE 6',
          title: 'SHARED HORIZON',
          subtitle: 'TWILIGHT LOOP // RETURN TO SIGNALS',
          startSec: 50,
          cameraShot: 'Right Broadcast',
          firewallIntensity: 0.1,
          pyroBurst: false
        }
      ]
    },
    ep08: {
      label: 'EP.08 // CLOUD CAT CAFE',
      acts: [
        {
          act: 'ACT I',
          title: 'CLOUD BAKERY OPENS',
          subtitle: 'SUNLIT SKY STAGE // BAILE FUNK 130 BPM',
          startSec: 0,
          cameraShot: 'Hero Crane Sweep',
          firewallIntensity: 0.0,
          pyroBurst: false
        },
        {
          act: 'ACT II',
          title: 'STAR-SUGAR SPILL!',
          subtitle: '3D PASTRY OVERFLOW // SWEET DROP',
          startSec: 22,
          cameraShot: 'Right Broadcast',
          firewallIntensity: 0.0,
          pyroBurst: true
        },
        {
          act: 'ACT III',
          title: 'HOVER-SKATE RAINBOW CHASE',
          subtitle: 'PASTEL CAT-CHEFS AT FULL SPEED',
          startSec: 46,
          cameraShot: 'Drop Push-In',
          firewallIntensity: 0.0,
          pyroBurst: true
        },
        {
          act: 'ACT IV',
          title: 'SUNSET CLOUD PICNIC',
          subtitle: 'PASTEL SKY FINALE // RANDOM.JO LIVE',
          startSec: 72,
          cameraShot: 'High Aerial Fireworks',
          firewallIntensity: 0.0,
          pyroBurst: true
        }
      ]
    }
  }
};

function createFirewallChainArcs(): {
  group: THREE.Group;
  uniforms: Record<string, THREE.IUniform>;
} {
  const arcGroup = new THREE.Group();
  arcGroup.name = 'Ep07CrimsonFirewallChains';

  const uniforms: Record<string, THREE.IUniform> = {
    uTime: { value: 0 },
    uKick: { value: 0.25 },
    uIntensity: { value: 0.08 }
  };

  const beamMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vec3 wn = mat3(modelMatrix) * normal;
        float wnLen = length(wn);
        vNormalWorld = wnLen > 1e-4 ? wn / wnLen : vec3(0.0, 1.0, 0.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uKick;
      uniform float uIntensity;

      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;

      void main() {
        vec3 N = normalize(vNormalWorld);
        vec3 toCam = cameraPosition - vWorldPos;
        float camDist = max(1e-4, length(toCam));
        vec3 V = toCam / camDist;
        float coreEdge = pow(max(1e-4, abs(dot(N, V))), 1.45);

        float pulse1 = 0.55 + 0.45 * sin(vUv.x * 26.0 - uTime * 7.5);
        float pulse2 = 0.65 + 0.35 * sin(vUv.x * 58.0 + uTime * 11.2);
        float endFade = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.88, vUv.x);

        vec3 col = mix(vec3(1.0, 0.09, 0.22), vec3(1.0, 0.46, 0.20), coreEdge * pulse1 * 0.65);
        float energy = (0.55 + uKick * 0.62) * uIntensity * pulse1 * pulse2;
        float alpha = clamp(coreEdge * endFade * energy, 0.0, 1.0);
        if (alpha < 0.004) discard;

        gl_FragColor = vec4(col * (1.28 * alpha), alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const linkGeo = new THREE.TorusGeometry(0.42, 0.055, 6, 6);
  const linkMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0xff1e3c).multiplyScalar(1.35),
    transparent: true,
    opacity: 0.12,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const LINKS_PER_ARC = 10;
  const linkInst = new THREE.InstancedMesh(linkGeo, linkMat, LINKS_PER_ARC * 2);
  linkInst.renderOrder = 8;

  const dummy = new THREE.Object3D();
  const zAxis = new THREE.Vector3(0, 0, 1);
  const tubeGeos: THREE.BufferGeometry[] = [];
  let linkIdx = 0;

  for (const side of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 15.8, 11.8, -13.0),
      new THREE.Vector3(side * 17.6, 9.6, -8.2),
      new THREE.Vector3(side * 18.8, 6.2, -2.6),
      new THREE.Vector3(side * 19.6, 2.4, 2.6)
    ]);

    tubeGeos.push(new THREE.TubeGeometry(curve, 36, 0.14, 8, false));
    tubeGeos.push(new THREE.TubeGeometry(curve, 36, 0.34, 8, false));

    for (let k = 0; k < LINKS_PER_ARC; k++) {
      const t = (k + 0.6) / (LINKS_PER_ARC + 0.4);
      const pt = curve.getPointAt(t);
      const tan = curve.getTangentAt(t);
      dummy.position.copy(pt);
      dummy.quaternion.setFromUnitVectors(zAxis, tan);
      dummy.rotateZ(k * 0.65);
      dummy.scale.setScalar(0.85 + 0.25 * Math.sin(t * Math.PI));
      dummy.updateMatrix();
      linkInst.setMatrixAt(linkIdx++, dummy.matrix);
    }
  }

  // Merge all 4 chain tubes into 1 single draw call!
  const mergedTubes = mergeGeometriesSafe(tubeGeos);
  for (const g of tubeGeos) g.dispose();
  const tubeMesh = new THREE.Mesh(mergedTubes, beamMat);
  tubeMesh.renderOrder = 8;
  arcGroup.add(tubeMesh);

  linkInst.instanceMatrix.needsUpdate = true;
  arcGroup.add(linkInst);

  // Store linkMat reference on group userData so intensity scales chain-link glow cleanly too
  arcGroup.userData.linkMat = linkMat;
  return { group: arcGroup, uniforms };
}

function createDropShockwaveRing(): {
  mesh: THREE.Mesh;
  uniforms: Record<string, THREE.IUniform>;
} {
  const uniforms: Record<string, THREE.IUniform> = {
    uProgress: { value: 1.0 },
    uCyan: { value: new THREE.Color(0x28f8ff) },
    uGold: { value: new THREE.Color(0xffc956) }
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uProgress;
      uniform vec3 uCyan;
      uniform vec3 uGold;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      void main() {
        if (uProgress <= 0.001 || uProgress >= 0.999) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        float split = smoothstep(-0.35, 0.35, cos(atan(p.y, p.x)));
        vec3 baseCol = mix(uCyan, uGold, split);

        float ringPos = 0.84;
        float d = (r - ringPos) / 0.032;
        float sharpFront = exp(-(d * d));
        float dtTrail = max(0.0, ringPos - r) / 0.16;
        float softTrail = exp(-(dtTrail * dtTrail)) * step(r, ringPos + 0.03);

        float fadeIn = smoothstep(0.0, 0.08, uProgress);
        float fadeOut = pow(max(1e-4, 1.0 - uProgress), 1.45);
        float edgeClip = 1.0 - smoothstep(0.90, 1.0, r);
        float camFade = smoothstep(3.0, 11.0, length(cameraPosition - vWorldPos));

        float energy = (sharpFront * 1.15 + softTrail * 0.38) * fadeIn * fadeOut * edgeClip * camFade;
        if (energy < 0.004) discard;

        vec3 col = mix(baseCol, vec3(1.0, 0.99, 0.96), sharpFront * 0.55);
        gl_FragColor = vec4(col * energy * 1.18, clamp(energy, 0.0, 1.0));
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.name = 'Ep07DropShockwaveRing';
  mesh.position.set(0, STAGE_BOUNDS.haloY, STAGE_BOUNDS.haloZ);
  mesh.visible = false;
  mesh.renderOrder = 9;
  return { mesh, uniforms };
}

export function createShowDirector(callbacks: ShowDirectorCallbacks = {}): ShowDirectorController {
  const group = new THREE.Group();
  group.name = 'ShowDirectorGroup';

  let cueSheet: CueSheetData = DEFAULT_CUE_SHEET;
  let currentEpisode: EpisodeId = 'ep07';
  let currentActIndex = 0;

  // EP.07 3D Drop Spillover FX ONLY (ZERO floating 3D Act text cards!)
  const ep07SpilloverGroup = new THREE.Group();
  ep07SpilloverGroup.name = 'Ep07SpilloverFxGroup';
  group.add(ep07SpilloverGroup);

  const firewallChains = createFirewallChainArcs();
  ep07SpilloverGroup.add(firewallChains.group);

  const shockwave = createDropShockwaveRing();
  ep07SpilloverGroup.add(shockwave.mesh);

  let shockwaveAge = 99;
  const shockwaveDuration = 1.65;

  const triggerShockwave = () => {
    if (currentEpisode !== 'ep07') return;
    shockwaveAge = 0;
    shockwave.mesh.visible = true;
  };

  let timelineLastActIdx = 0;
  let timelineOffsetSec = 0;
  let timelineLockUntilSec = 0;
  let lastTimeSec = 0;

  const applyActTransition = (idx: number, triggerFx: boolean): string => {
    const acts = cueSheet.episodes[currentEpisode].acts;
    const safeIdx = ((idx % acts.length) + acts.length) % acts.length;
    currentActIndex = safeIdx;
    const act = acts[safeIdx];

    const label = `${act.act} // ${act.title}`;
    callbacks.onActChanged?.(label, safeIdx);

    if (triggerFx) {
      if (currentEpisode === 'ep07') {
        triggerShockwave();
      }
      if (act.pyroBurst) {
        callbacks.onPyroBurst?.();
      }
    }
    return label;
  };

  const setAct = (actIndex: number, options: SetActOptions = {}): string => {
    const acts = cueSheet.episodes[currentEpisode].acts;
    const safeIdx = THREE.MathUtils.clamp(
      Number.isFinite(actIndex) ? Math.round(actIndex) : 0,
      0,
      acts.length - 1
    );
    const act = acts[safeIdx];
    timelineLastActIdx = safeIdx;
    timelineOffsetSec = act.startSec - lastTimeSec;
    const defaultLockSec = currentEpisode === 'ep07' ? 11.5 : 15.0;
    timelineLockUntilSec = options.lockPermanent
      ? Number.POSITIVE_INFINITY
      : lastTimeSec + defaultLockSec;

    const label = applyActTransition(safeIdx, options.triggerFx ?? false);
    if (options.requestCameraShot) {
      callbacks.onRequestCameraShot?.(act.cameraShot);
    }
    return label;
  };

  const triggerNextAct = (): string => {
    const acts = cueSheet.episodes[currentEpisode].acts;
    const nextIdx = (currentActIndex + 1) % acts.length;
    return setAct(nextIdx, { triggerFx: true, requestCameraShot: true });
  };

  const setEpisode = (episode: EpisodeId) => {
    currentEpisode = episode;
    const isEp08 = episode === 'ep08';
    ep07SpilloverGroup.visible = !isEp08;
    if (isEp08) {
      shockwave.mesh.visible = false;
    }
    currentActIndex = 0;
    timelineLastActIdx = 0;
    timelineOffsetSec = -lastTimeSec;
    timelineLockUntilSec = 0;
  };

  const ready = fetch(ASSETS.cues.cueSheet)
    .then((res) => (res.ok ? res.json() : null))
    .then((json) => {
      if (json && json.episodes && json.episodes.ep07 && json.episodes.ep08) {
        cueSheet = json as CueSheetData;
      }
    })
    .catch((err) => {
      console.warn('[ShowDirector] Using default cue sheet:', err);
    });

  let smoothFirewall = 0.08;

  const update = (time: number, dt: number, audio?: AudioFrameState) => {
    const safeDt = Math.max(0.0001, Math.min(0.06, dt));
    lastTimeSec = time;
    const kick = audio ? audio.kick : 0.25;

    // Automatic cue_sheet.json scene progression (60s cycle for EP.07 6x10s scenes, 96s for EP.08)
    const acts = cueSheet.episodes[currentEpisode].acts;
    const cycleSec = currentEpisode === 'ep07' ? Math.max(10, acts.length * 10) : 96.0;
    const loopSec = (((time + timelineOffsetSec) % cycleSec) + cycleSec) % cycleSec;
    let cueIdx = 0;
    for (let i = acts.length - 1; i >= 0; i--) {
      if (loopSec >= acts[i].startSec) {
        cueIdx = i;
        break;
      }
    }
    if (time >= timelineLockUntilSec && cueIdx !== timelineLastActIdx && time > 1.5) {
      timelineLastActIdx = cueIdx;
      applyActTransition(cueIdx, true);
      callbacks.onRequestCameraShot?.(acts[cueIdx].cameraShot);
    }

    // EP.07 3D Drop Spillover FX: Crimson Firewall Chains follow exact cue_sheet.json intensity curve
    if (currentEpisode === 'ep07') {
      const targetFirewall = acts[currentActIndex]?.firewallIntensity ?? 0.08;
      smoothFirewall += (targetFirewall - smoothFirewall) * (1 - Math.exp(-safeDt * 3.0));
      firewallChains.uniforms.uTime.value = time;
      firewallChains.uniforms.uKick.value = kick;
      firewallChains.uniforms.uIntensity.value = smoothFirewall;

      const linkMat = firewallChains.group.userData.linkMat as THREE.MeshBasicMaterial | undefined;
      if (linkMat) {
        linkMat.opacity = Math.min(0.85, smoothFirewall * 0.85);
      }

      if (audio?.dropTrigger && shockwaveAge > 0.75) {
        triggerShockwave();
      }

      if (shockwaveAge < shockwaveDuration) {
        shockwaveAge += safeDt;
        const p = THREE.MathUtils.clamp(shockwaveAge / shockwaveDuration, 0, 1);
        if (p >= 1) {
          shockwave.mesh.visible = false;
          shockwave.uniforms.uProgress.value = 1.0;
        } else {
          shockwave.mesh.visible = true;
          shockwave.uniforms.uProgress.value = p;
          const easeOut = 1 - Math.pow(1 - p, 2.2);
          const radius = THREE.MathUtils.lerp(4.0, 26.0, easeOut);
          shockwave.mesh.scale.set(radius * 2, radius * 2, 1);
          shockwave.mesh.position.set(
            0,
            THREE.MathUtils.lerp(STAGE_BOUNDS.haloY, 6.5, easeOut),
            THREE.MathUtils.lerp(STAGE_BOUNDS.haloZ, 14.5, easeOut)
          );
        }
      }
    }
  };

  return {
    group,
    ready,
    setEpisode,
    getActiveActLabel: () => {
      const act = cueSheet.episodes[currentEpisode].acts[currentActIndex];
      return `${act.act} // ${act.title}`;
    },
    getActiveActIndex: () => currentActIndex,
    setAct,
    triggerNextAct,
    triggerShockwave,
    update
  };
}
