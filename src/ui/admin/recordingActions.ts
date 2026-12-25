import type { MidiBridgeController, MidiBridgeState } from '../../services/midiBridge';
import type { StageSyncBus } from '../../services/stageSyncBus';
import type { StageRecorderController, StageRecordingStatus } from '../../services/stageRecorder';
import type { RecordingAspectId, StageEnginePublicApi } from '../../types/stage';
import { formatAudioClock } from './studioMeters';

export interface RecordingAndMidiDeps {
  engine: StageEnginePublicApi;
  syncBus: StageSyncBus;
  contentEl: HTMLElement;
  framingGuideEl: HTMLElement;
  framingGuideBoxEl: HTMLElement;
  framingGuideLabelEl: HTMLElement;
  isRecordingSectionActive: () => boolean;
  onApplyAutoCam: (enabled: boolean) => void;
  onRequestRender: () => void;
  notifyToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

export interface RecordingAndMidiController {
  readonly aspect: RecordingAspectId;
  readonly autoDirector: boolean;
  readonly showFramingGuide: boolean;
  readonly recordingStatus: StageRecordingStatus;
  readonly midiState: MidiBridgeState;
  setAspect: (aspect: RecordingAspectId) => void;
  toggleAutoDirector: () => void;
  toggleFramingGuide: () => void;
  syncFramingGuideOverlay: () => void;
  toggleRecording: () => Promise<void>;
  toggleMidiConnection: () => Promise<void>;
  startMidiLearn: (macroId: string) => void;
  resetMidiMappings: () => void;
  triggerMacro: (macroId: string) => void;
  dispose: () => void;
}

export function createRecordingAndMidiController(deps: RecordingAndMidiDeps): RecordingAndMidiController {
  const {
    engine,
    syncBus,
    contentEl,
    framingGuideEl,
    framingGuideBoxEl,
    framingGuideLabelEl,
    isRecordingSectionActive,
    onApplyAutoCam,
    onRequestRender,
    notifyToast
  } = deps;

  let aspect: RecordingAspectId = '16:9';
  let autoDirector = false;
  let showFramingGuide = true;
  let recordingStatus: StageRecordingStatus = {
    isRecording: false,
    aspect: '16:9',
    elapsedSec: 0,
    autoDirector: false,
    mimeType: '',
    formatLabel: 'MP4'
  };
  let stageRecorder: StageRecorderController | null = null;
  let midiBridge: MidiBridgeController | null = null;
  let midiState: MidiBridgeState = {
    supported: typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function',
    connected: false,
    deviceNames: [],
    learningMacroId: null,
    lastMessageLabel: 'Not connected',
    mappings: {}
  };

  const syncFramingGuideOverlay = () => {
    const visible =
      isRecordingSectionActive() &&
      showFramingGuide &&
      !recordingStatus.isRecording &&
      aspect !== '16:9';
    framingGuideEl.classList.toggle('is-hidden', !visible);
    if (visible) {
      framingGuideBoxEl.style.width = aspect === '9:16' ? '31.6%' : '42.2%';
      framingGuideLabelEl.textContent = `${aspect} SAFE FRAME`;
    }
  };

  const triggerMacro = (macroId: string) => {
    const label = engine.triggerShowMacro(macroId);
    if (label) {
      syncBus.post({ type: 'TRIGGER_SHOW_MACRO', macroId });
      notifyToast(`Macro fired: ${label}`, 'info');
    }
  };

  const ensureStageRecorder = async (): Promise<StageRecorderController> => {
    if (stageRecorder) return stageRecorder;
    const { createStageRecorder } = await import('../../services/stageRecorder');
    stageRecorder = createStageRecorder();
    return stageRecorder;
  };

  const ensureMidiBridge = async (): Promise<MidiBridgeController> => {
    if (midiBridge) return midiBridge;
    const { createMidiBridge } = await import('../../services/midiBridge');
    midiBridge = createMidiBridge(
      (macroId) => triggerMacro(macroId),
      (nextState) => {
        midiState = nextState;
        if (isRecordingSectionActive()) onRequestRender();
      }
    );
    return midiBridge;
  };

  const toggleRecording = async () => {
    const rec = await ensureStageRecorder();
    if (rec.isRecording) {
      rec.stop();
      return;
    }
    if (autoDirector && !engine.getStats().autoCam) {
      onApplyAutoCam(true);
    }
    rec.start({
      sourceCanvas: engine.getCanvasElement(),
      audioStream: engine.getRecordingAudioStream(),
      aspect,
      stageName: engine.getStats().stageName,
      autoDirector,
      onBeforeStart: (width, height, fovMultiplier) => {
        engine.setRecordingResolutionOverride(width, height, fovMultiplier);
      },
      onAfterStop: () => {
        engine.clearRecordingResolutionOverride();
      },
      onTick: (nextStatus) => {
        recordingStatus = nextStatus;
        syncFramingGuideOverlay();
        if (!isRecordingSectionActive()) return;
        const readoutEl = contentEl.querySelector<HTMLElement>('#rec-status-readout');
        const recBtnEl = contentEl.querySelector<HTMLButtonElement>('#rec-toggle-btn');
        if (readoutEl && recBtnEl) {
          if (nextStatus.isRecording) {
            readoutEl.textContent = `REC ${formatAudioClock(nextStatus.elapsedSec)} · ${nextStatus.aspect} 1080p ${nextStatus.formatLabel}`;
            readoutEl.classList.add('rec-live-tag');
            recBtnEl.textContent = `Stop & Download (${formatAudioClock(nextStatus.elapsedSec)})`;
            recBtnEl.classList.remove('studio-btn-primary');
            recBtnEl.classList.add('studio-btn-record-active');
          } else {
            onRequestRender();
          }
        }
      },
      onCompleted: (filename, sizeBytes, formatLabel) => {
        notifyToast(
          `Saved 1080p60 ${formatLabel} "${filename}" (${(sizeBytes / (1024 * 1024)).toFixed(1)} MB)`,
          'success'
        );
      },
      onError: (msg) => {
        notifyToast(msg, 'error');
        onRequestRender();
      }
    });
  };

  const toggleMidiConnection = async () => {
    try {
      const bridge = await ensureMidiBridge();
      if (bridge.getState().connected) {
        bridge.disconnect();
        notifyToast('Disconnected Web MIDI controller', 'info');
      } else {
        midiState = await bridge.connect();
        notifyToast(
          midiState.deviceNames.length > 0
            ? `Connected MIDI: ${midiState.deviceNames.join(', ')}`
            : 'Web MIDI active — plug in DDJ-400 / Launchpad to map pads',
          'success'
        );
      }
      onRequestRender();
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Unable to access Web MIDI', 'error');
    }
  };

  return {
    get aspect() {
      return aspect;
    },
    get autoDirector() {
      return autoDirector;
    },
    get showFramingGuide() {
      return showFramingGuide;
    },
    get recordingStatus() {
      return recordingStatus;
    },
    get midiState() {
      return midiState;
    },
    setAspect: (next) => {
      aspect = next;
      syncFramingGuideOverlay();
      onRequestRender();
    },
    toggleAutoDirector: () => {
      autoDirector = !autoDirector;
      onRequestRender();
    },
    toggleFramingGuide: () => {
      showFramingGuide = !showFramingGuide;
      syncFramingGuideOverlay();
      onRequestRender();
    },
    syncFramingGuideOverlay,
    toggleRecording,
    toggleMidiConnection,
    startMidiLearn: (macroId) => {
      if (!midiBridge) return;
      midiState = midiBridge.startLearn(macroId);
      onRequestRender();
    },
    resetMidiMappings: () => {
      if (!midiBridge) return;
      midiState = midiBridge.resetMappings();
      notifyToast('Reset MIDI pad mappings to defaults', 'info');
      onRequestRender();
    },
    triggerMacro,
    dispose: () => {
      stageRecorder?.dispose();
      midiBridge?.dispose();
    }
  };
}
