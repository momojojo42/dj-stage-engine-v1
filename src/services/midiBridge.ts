import { SHOW_MACRO_PADS } from '../config/showMacros';

export interface MidiBridgeState {
  supported: boolean;
  connected: boolean;
  deviceNames: string[];
  learningMacroId: string | null;
  lastMessageLabel: string;
  mappings: Record<string, number>;
}

export interface MidiBridgeController {
  connect: () => Promise<MidiBridgeState>;
  disconnect: () => void;
  startLearn: (macroId: string | null) => MidiBridgeState;
  resetMappings: () => MidiBridgeState;
  getState: () => MidiBridgeState;
  dispose: () => void;
}

const MIDI_STORAGE_KEY = 'rj_stage_midi_mappings_v1';

const DEFAULT_NOTE_MAPPINGS: Record<string, number> = Object.fromEntries(
  SHOW_MACRO_PADS.map((pad, idx) => [pad.id, 36 + idx])
);

function loadPersistedMappings(): Record<string, number> {
  try {
    const raw = localStorage.getItem(MIDI_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_NOTE_MAPPINGS };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const merged: Record<string, number> = { ...DEFAULT_NOTE_MAPPINGS };
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 127) {
        merged[k] = Math.round(v);
      }
    }
    return merged;
  } catch {
    return { ...DEFAULT_NOTE_MAPPINGS };
  }
}

function savePersistedMappings(mappings: Record<string, number>): void {
  try {
    localStorage.setItem(MIDI_STORAGE_KEY, JSON.stringify(mappings));
  } catch {
    // Ignore storage quota errors
  }
}

export function createMidiBridge(
  onTriggerMacro: (macroId: string) => void,
  onStateChange: (state: MidiBridgeState) => void
): MidiBridgeController {
  const supported = typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
  let access: MIDIAccess | null = null;
  const mappings: Record<string, number> = loadPersistedMappings();
  let learningMacroId: string | null = null;
  let lastMessageLabel = 'No MIDI signal yet';

  const getDeviceNames = (): string[] => {
    if (!access) return [];
    const names: string[] = [];
    access.inputs.forEach((input) => {
      if (input.state === 'connected') {
        names.push(input.name || 'MIDI Controller');
      }
    });
    return names;
  };

  const getState = (): MidiBridgeState => {
    const deviceNames = getDeviceNames();
    return {
      supported,
      connected: Boolean(access),
      deviceNames,
      learningMacroId,
      lastMessageLabel,
      mappings: { ...mappings }
    };
  };

  const emit = () => onStateChange(getState());

  const handleMidiMessage = (event: MIDIMessageEvent) => {
    const data = event.data;
    if (!data || data.length < 2) return;
    const status = data[0] & 0xf0;
    const noteOrCc = data[1];
    const velocity = data.length > 2 ? data[2] : 127;

    // Trigger on Note On (0x90, vel > 0) or CC high press (0xB0, val >= 64)
    const isPress = (status === 0x90 && velocity > 0) || (status === 0xb0 && velocity >= 64);
    if (!isPress) return;

    const kindLabel = status === 0x90 ? 'Note' : 'CC';
    lastMessageLabel = `${kindLabel} ${noteOrCc} (vel ${velocity})`;

    if (learningMacroId) {
      mappings[learningMacroId] = noteOrCc;
      savePersistedMappings(mappings);
      learningMacroId = null;
      emit();
      return;
    }

    for (const [macroId, mappedNote] of Object.entries(mappings)) {
      if (mappedNote === noteOrCc) {
        onTriggerMacro(macroId);
        break;
      }
    }
    emit();
  };

  const bindInputs = () => {
    if (!access) return;
    access.inputs.forEach((input) => {
      input.onmidimessage = handleMidiMessage;
    });
    emit();
  };

  const connect = async (): Promise<MidiBridgeState> => {
    if (!supported) {
      lastMessageLabel = 'Web MIDI API is not supported in this browser';
      emit();
      return getState();
    }
    access = await navigator.requestMIDIAccess({ sysex: false });
    access.onstatechange = () => bindInputs();
    bindInputs();
    return getState();
  };

  const disconnect = () => {
    if (access) {
      access.inputs.forEach((input) => {
        input.onmidimessage = null;
      });
      access.onstatechange = null;
      access = null;
    }
    learningMacroId = null;
    lastMessageLabel = 'Disconnected';
    emit();
  };

  const startLearn = (macroId: string | null): MidiBridgeState => {
    learningMacroId = learningMacroId === macroId ? null : macroId;
    emit();
    return getState();
  };

  const resetMappings = (): MidiBridgeState => {
    Object.assign(mappings, DEFAULT_NOTE_MAPPINGS);
    savePersistedMappings(mappings);
    learningMacroId = null;
    emit();
    return getState();
  };

  return {
    connect,
    disconnect,
    startLearn,
    resetMappings,
    getState,
    dispose: disconnect
  };
}
