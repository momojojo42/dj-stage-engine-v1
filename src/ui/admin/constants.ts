import type { AvatarStyleConfig, BoothFinishId, CrowdWaveMode } from '../../types/stage';
import type {
  AdminSectionId,
  AssetKind,
  MilestoneCategory,
  MilestoneStatus
} from '../../types/studio';

export interface SectionMeta {
  id: AdminSectionId;
  label: string;
  shortLabel: string;
  subtitle: string;
}

export const ADMIN_SECTIONS: readonly SectionMeta[] = [
  {
    id: 'overview',
    label: 'Overview & Live Sync',
    shortLabel: 'Overview',
    subtitle: 'Live stage monitor, booth identity, show console, and saved stage presets.'
  },
  {
    id: 'progress',
    label: 'Progress Log',
    shortLabel: 'Progress Log',
    subtitle: 'Engineering gates, studio milestones, and dual-bucket cloud credit ledger.'
  },
  {
    id: 'assets',
    label: 'Media Library',
    shortLabel: 'Media Library',
    subtitle: 'Local browser files and external HTTPS links — loaded on demand with zero startup slowdown.'
  },
  {
    id: 'avatar',
    label: 'DJ Performer & Webcam',
    shortLabel: 'DJ / Webcam',
    subtitle: 'Switch between 3D Avatar, Live Webcam green-screen PIP behind the booth, or custom GLB rigs.'
  },
  {
    id: 'stage-models',
    label: 'Stage & 3D Models',
    shortLabel: 'Stage & Models',
    subtitle: 'Booth logo & finishes, custom 3D stage models, LED media, skyboxes, and Scene Packs.'
  },
  {
    id: 'audio',
    label: 'Audio & Live Input',
    shortLabel: 'Audio Reactor',
    subtitle: 'Demo, Preload, and Live USB/Rekordbox audio routing, 5-band meters, and Tap BPM.'
  },
  {
    id: 'recording',
    label: 'Camera & Recording',
    shortLabel: 'Camera & Rec',
    subtitle: '1080p60 MP4 recorder, Track ID overlay, GPU tiers, Show Macro Pads, and saved Web MIDI.'
  }
];

export const SIGNAGE_PALETTES: readonly { label: string; primary: string; secondary: string }[] = [
  { label: 'Touring Cyan', primary: '#38f8ff', secondary: '#ff7eb8' },
  { label: 'Sunset Amber', primary: '#ffb347', secondary: '#ff4f7b' },
  { label: 'Emerald Pulse', primary: '#34d399', secondary: '#22d3ee' },
  { label: 'Vermilion Heat', primary: '#ff4d24', secondary: '#facc15' },
  { label: 'Studio Ivory', primary: '#f8fafc', secondary: '#38bdf8' }
];

export const AVATAR_LOOK_PRESETS: readonly { label: string; style: Omit<AvatarStyleConfig, 'scale'> }[] = [
  {
    label: 'Frost Signature',
    style: { hairColor: '#c8d2e0', topColor: '#c4ced9', pantsColor: '#1a202b', accentColor: '#2ef6ff', headphoneColor: '#1b212d' }
  },
  {
    label: 'Obsidian Cyber',
    style: { hairColor: '#161d2b', topColor: '#151a24', pantsColor: '#283244', accentColor: '#38f8ff', headphoneColor: '#dce6f4' }
  },
  {
    label: 'Sakura Tokyo',
    style: { hairColor: '#e2b8cb', topColor: '#d4cdd6', pantsColor: '#232032', accentColor: '#ff7eb8', headphoneColor: '#f0e6ef' }
  },
  {
    label: 'Solar Baile',
    style: { hairColor: '#d9c6a5', topColor: '#26211d', pantsColor: '#1e242c', accentColor: '#f59e0b', headphoneColor: '#d4a24e' }
  },
  {
    label: 'Emerald Bass',
    style: { hairColor: '#a8d5cc', topColor: '#1b2626', pantsColor: '#141c21', accentColor: '#34d399', headphoneColor: '#263838' }
  }
];

export const BOOTH_FINISH_OPTIONS: readonly { id: BoothFinishId; label: string }[] = [
  { id: 'touring-carbon', label: 'Touring Carbon' },
  { id: 'brushed-titanium', label: 'Brushed Titanium' },
  { id: 'obsidian-gold', label: 'Obsidian Gold' },
  { id: 'studio-slate', label: 'Studio Slate' }
];

export const CROWD_WAVE_OPTIONS: readonly [CrowdWaveMode, string][] = [
  ['auto', 'Auto'],
  ['stadium-wave', 'Stadium'],
  ['neon-heart', 'Heart'],
  ['radial-ripple', 'Ripple'],
  ['star-spiral', 'Spiral'],
  ['phone-sway', 'Phones'],
  ['drop-mosh', 'Mosh']
];

export const ASSET_KIND_LABELS: Record<AssetKind, string> = {
  'avatar-glb': 'Avatar GLB',
  'stage-glb': 'Stage GLB',
  'scene-video': 'LED Video',
  'scene-image': 'LED Plate',
  skybox: 'Skybox HDR',
  'audio-track': 'Audio Track'
};

export const CATEGORY_LABELS: Record<MilestoneCategory, string> = {
  engine: 'Engine',
  stage: 'Stage',
  audio: 'Audio',
  recording: 'Recording',
  'mix-practice': 'Mix Practice'
};

export const STATUS_LABELS: Record<MilestoneStatus, string> = {
  planned: 'Planned',
  'in-progress': 'In Progress',
  completed: 'Completed',
  archived: 'Archived'
};

export const STATUS_NEXT: Record<MilestoneStatus, MilestoneStatus> = {
  planned: 'in-progress',
  'in-progress': 'completed',
  completed: 'archived',
  archived: 'planned'
};
