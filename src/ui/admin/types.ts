import type { User } from 'firebase/auth';
import type { VaultStats } from '../../services/assetVault';
import type { MidiBridgeState } from '../../services/midiBridge';
import type { StageSyncBus } from '../../services/stageSyncBus';
import type { StageRecordingStatus } from '../../services/stageRecorder';
import type {
  AudioInputDeviceOption,
  RecordingAspectId,
  StageEnginePublicApi,
  StageEngineStats
} from '../../types/stage';
import type {
  AdminSectionId,
  AssetKind,
  AssetManifestRecord,
  MilestoneStatus,
  ProgressLogRecord,
  StagePresetRecord
} from '../../types/studio';

export interface AdminStudioOptions {
  rootEl: HTMLElement;
  toastRootEl: HTMLElement;
  engine: StageEnginePublicApi;
  syncBus: StageSyncBus;
  onNavigateStage: (clean?: boolean) => void;
  onNavigateSection: (section: AdminSectionId) => void;
  onMountLiveMonitor: (slotEl: HTMLElement | null) => void;
}

export interface AdminStudioController {
  setActive: (active: boolean, section?: AdminSectionId) => void;
  setSection: (section: AdminSectionId) => void;
  getLiveMonitorSlot: () => HTMLElement | null;
  notifyToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
  dispose: () => void;
}

export interface AdminViewContext {
  stats: StageEngineStats;
  currentUser: User | null;
  presets: StagePresetRecord[];
  assets: AssetManifestRecord[];
  userLogs: ProgressLogRecord[];
  vaultStats: VaultStats;
  progressFilter: 'all' | MilestoneStatus;
  progressSearch: string;
  progressComposerOpen: boolean;
  assetKindFilter: 'all' | AssetKind;
  audioInputDevices: AudioInputDeviceOption[];
  selectedAudioDeviceId: string;
  recordingAspect: RecordingAspectId;
  recordingAutoDirector: boolean;
  showFramingGuide: boolean;
  recordingStatus: StageRecordingStatus;
  midiState: MidiBridgeState;
  firebaseProjectId: string;
  cleanObsUrl: string;
}
