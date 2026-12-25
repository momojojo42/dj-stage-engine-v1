import type { CrowdWaveMode, EpisodeId, LedVisualMode, SkyMode } from '../types/stage';

export interface ShowMacroDefinition {
  id: string;
  label: string;
  hotkey: string;
  summary: string;
  accent: 'cyan' | 'amber' | 'rose' | 'emerald';
  action: {
    episode?: EpisodeId;
    skyMode?: SkyMode;
    ledMode?: LedVisualMode;
    crowdWave?: CrowdWaveMode;
    camera?: string;
    autoCam?: boolean;
    orbitEnabled?: boolean;
    nextAct?: boolean;
    fireworksVolley?: number;
    sparksSec?: number;
  };
}

export const SHOW_MACRO_PADS: readonly ShowMacroDefinition[] = [
  {
    id: 'drop-climax',
    label: 'Drop Climax',
    hotkey: 'Shift+1',
    summary: 'Pit POV + Mosh Wave + Fireworks + Sparks',
    accent: 'rose',
    action: {
      camera: 'Pit POV',
      autoCam: false,
      crowdWave: 'drop-mosh',
      fireworksVolley: 6,
      sparksSec: 4.0
    }
  },
  {
    id: 'vocal-spotlight',
    label: 'Vocal Moment',
    hotkey: 'Shift+2',
    summary: 'Booth Close-Up + Phone Sway',
    accent: 'amber',
    action: {
      camera: 'Booth Close-Up',
      autoCam: false,
      crowdWave: 'phone-sway'
    }
  },
  {
    id: 'sunset-anthem',
    label: 'Sunset Anthem',
    hotkey: 'Shift+3',
    summary: 'Golden Sunset + High Wide + Stadium Wave',
    accent: 'amber',
    action: {
      skyMode: 'sunset',
      camera: 'High Wide',
      autoCam: false,
      crowdWave: 'stadium-wave',
      sparksSec: 3.0
    }
  },
  {
    id: 'neon-heart',
    label: 'Neon Heart',
    hotkey: 'Shift+4',
    summary: 'Night Sky + Crowd Faces + Heart Wave',
    accent: 'rose',
    action: {
      skyMode: 'night',
      camera: 'Crowd Faces',
      autoCam: false,
      crowdWave: 'neon-heart'
    }
  },
  {
    id: 'coaster-rush',
    label: '3D Coaster Rush',
    hotkey: 'Shift+5',
    summary: '3D Coaster LED + Auto-Cam + Star Spiral',
    accent: 'cyan',
    action: {
      ledMode: 'coaster-3d',
      autoCam: true,
      crowdWave: 'star-spiral'
    }
  },
  {
    id: 'mecha-act',
    label: 'Mecha Next Act',
    hotkey: 'Shift+6',
    summary: 'EP.07 Video + Next Act + Fireworks',
    accent: 'cyan',
    action: {
      episode: 'ep07',
      ledMode: 'video',
      nextAct: true,
      fireworksVolley: 5
    }
  },
  {
    id: 'cloud-cat-break',
    label: 'Cloud Cat Break',
    hotkey: 'Shift+7',
    summary: 'EP.08 World + Sunset + Radial Ripple',
    accent: 'emerald',
    action: {
      episode: 'ep08',
      skyMode: 'sunset',
      camera: 'Hero',
      autoCam: false,
      crowdWave: 'radial-ripple'
    }
  },
  {
    id: 'reset-hero',
    label: 'Reset Hero',
    hotkey: 'Shift+8',
    summary: 'Hero Cam + Auto Wave + Orbit On',
    accent: 'emerald',
    action: {
      camera: 'Hero',
      autoCam: false,
      orbitEnabled: true,
      crowdWave: 'auto'
    }
  }
];
