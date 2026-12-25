import * as THREE from 'three';

export interface ActLightingPalette {
  center: number;
  left: number;
  right: number;
  tint: number;
  highlightTrim: number;
}

export const ACT_BOUNCE_PALETTES: readonly ActLightingPalette[] = [
  // Scene 1: Distant Signals — Midnight cyan
  { center: 0x66ebff, left: 0x16d0ff, right: 0x387cff, tint: 0xf4fbff, highlightTrim: 0.0 },
  // Scene 2: Behind The Glass — Tense cyan-to-crimson glass tension
  { center: 0xff6680, left: 0x22e4ff, right: 0xff284c, tint: 0xfbf4f8, highlightTrim: 0.0 },
  // Scene 3: Teaming Up — Intense crimson red-alert firewall
  { center: 0xff4054, left: 0xff1638, right: 0xff6e38, tint: 0xfff3f5, highlightTrim: 0.0 },
  // Scene 4: Breaking Free — Explosive turquoise + molten-gold drop
  { center: 0xfff2c8, left: 0x20f8ff, right: 0xffb438, tint: 0xfffdf6, highlightTrim: 0.0 },
  // Scene 5: Fingertip Union — Radiant golden sunrise (highlight shoulder trim preserves rich sunrise clouds)
  { center: 0xffe296, left: 0xffb446, right: 0xffcf6a, tint: 0xfff8ea, highlightTrim: 0.05 },
  // Scene 6: Shared Horizon — Twilight dusk cooling back into midnight cyan
  { center: 0x9ad4ff, left: 0x38c2ff, right: 0xd888ff, tint: 0xf5f7ff, highlightTrim: 0.0 }
];

export const EP08_PALETTE: ActLightingPalette = {
  center: 0xfff0dc,
  left: 0x5ce1ff,
  right: 0xff7eb8,
  tint: 0xffffff,
  highlightTrim: 0.0
};

export function getPaletteForAct(actIndex: number): ActLightingPalette {
  const count = ACT_BOUNCE_PALETTES.length;
  const safe = ((Math.round(actIndex) % count) + count) % count;
  return ACT_BOUNCE_PALETTES[safe];
}

export function clampActIndex(actIndex: number, totalActs: number): number {
  if (!Number.isFinite(actIndex) || totalActs <= 0) return 0;
  return THREE.MathUtils.clamp(Math.round(actIndex), 0, totalActs - 1);
}
