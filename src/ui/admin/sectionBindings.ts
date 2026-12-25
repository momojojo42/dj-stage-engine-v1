import type {
  AvatarStyleConfig,
  CustomStageTransform,
  TrackIdOverlayConfig,
  WebcamPipConfig
} from '../../types/stage';
import type { AssetKind, MilestoneCategory, MilestoneStatus } from '../../types/studio';

export interface SectionBindingActions {
  onApplyStageName: (rawName: string) => string;
  onApplySignageColors: (primary: string, secondary: string) => void;
  onUploadBoothLogo: (file: File) => Promise<void>;
  onSavePreset: (name: string) => Promise<void>;
  onProgressSearchChange: (value: string, cursor: number) => void;
  onToggleProgressComposer: () => void;
  onSubmitProgressLog: (entry: {
    gateCode: string;
    title: string;
    category: MilestoneCategory;
    status: Exclude<MilestoneStatus, 'archived'>;
    metricLabel: string;
    notes: string;
  }) => Promise<void>;
  onVaultUpload: (file: File, requestedKind: string) => Promise<void>;
  onRegisterExternalAsset: (entry: {
    label: string;
    kind: AssetKind;
    externalUrl: string;
  }) => Promise<void>;
  onToggleAudioPlay: () => Promise<void>;
  onLoadLocalAudioFile: (file: File) => Promise<void>;
  onAudioDeviceSelect: (deviceId: string) => void;
  onRefreshAudioDevices: () => Promise<void>;
  onStartLiveAudio: (kind: 'mic' | 'system') => Promise<void>;
  onStopLiveAudio: () => void;
  onSeekAudio: (sec: number) => void;
  onAudioReactivityPatch: (patch: Partial<import('../../types/stage').AudioReactivityConfig>) => void;
  onResetAudioReactivity: () => void;
  onTapBpm: () => void;
  onAdjustBpm: (delta: number) => void;
  onNudgePhase: (deltaRad: number) => void;
  onAvatarStylePatch: (patch: Partial<AvatarStyleConfig>) => void;
  onWebcamConfigPatch: (patch: Partial<WebcamPipConfig>) => void;
  onDirectUploadAndActivate: (file: File, kind: AssetKind) => Promise<void>;
  onCustomStageTransformPatch: (patch: Partial<CustomStageTransform>) => void;
  onImportScenePackFile: (file: File) => Promise<void>;
  onToggleAutoCam: () => void;
  onToggleOrbit: () => void;
  onCopyObsUrl: () => void;
  onToggleRecording: () => Promise<void>;
  onToggleRecordingAutoDirector: () => void;
  onToggleFramingGuide: () => void;
  onTrackIdPatch: (patch: Partial<TrackIdOverlayConfig>) => void;
  onToggleMidiConnection: () => Promise<void>;
  onResetMidiMappings: () => void;
  notifyToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

/**
 * Binds form submissions, file inputs, color pickers, and range sliders inside the
 * currently rendered Admin section container.
 */
export function bindAdminSectionHandlers(
  contentEl: HTMLElement,
  actions: SectionBindingActions
): void {
  // Stage branding form & signage pickers (Overview + Stage Models)
  const brandingForm = contentEl.querySelector<HTMLFormElement>('#overview-branding-form');
  const stageNameInput = contentEl.querySelector<HTMLInputElement>('#stage-name-input');
  const primaryInput = contentEl.querySelector<HTMLInputElement>('#signage-primary-input');
  const secondaryInput = contentEl.querySelector<HTMLInputElement>('#signage-secondary-input');
  const primaryHexEl = contentEl.querySelector<HTMLElement>('#signage-primary-hex');
  const secondaryHexEl = contentEl.querySelector<HTMLElement>('#signage-secondary-hex');

  brandingForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!stageNameInput) return;
    const applied = actions.onApplyStageName(stageNameInput.value);
    stageNameInput.value = applied;
    actions.notifyToast(`Stage name updated to "${applied}"`, 'success');
  });

  const handleColorChange = () => {
    if (!primaryInput || !secondaryInput) return;
    if (primaryHexEl) primaryHexEl.textContent = primaryInput.value.toUpperCase();
    if (secondaryHexEl) secondaryHexEl.textContent = secondaryInput.value.toUpperCase();
    actions.onApplySignageColors(primaryInput.value, secondaryInput.value);
  };
  primaryInput?.addEventListener('input', handleColorChange);
  secondaryInput?.addEventListener('input', handleColorChange);

  contentEl.querySelectorAll<HTMLButtonElement>('[data-palette-primary]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = btn.dataset.palettePrimary!;
      const s = btn.dataset.paletteSecondary!;
      if (primaryInput) primaryInput.value = p;
      if (secondaryInput) secondaryInput.value = s;
      if (primaryHexEl) primaryHexEl.textContent = p.toUpperCase();
      if (secondaryHexEl) secondaryHexEl.textContent = s.toUpperCase();
      actions.onApplySignageColors(p, s);
      actions.notifyToast('Applied signage lighting palette', 'info');
    });
  });

  // Save stage preset
  const savePresetForm = contentEl.querySelector<HTMLFormElement>('#save-preset-form');
  savePresetForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = contentEl.querySelector<HTMLInputElement>('#preset-name-input');
    const name = input?.value.trim() || '';
    if (name) {
      await actions.onSavePreset(name);
    }
  });

  // Progress search & composer
  const progressSearchInput = contentEl.querySelector<HTMLInputElement>('#progress-search-input');
  progressSearchInput?.addEventListener('input', () => {
    const cursor = progressSearchInput.selectionStart ?? progressSearchInput.value.length;
    actions.onProgressSearchChange(progressSearchInput.value, cursor);
  });

  contentEl
    .querySelector<HTMLButtonElement>('#toggle-log-composer-btn')
    ?.addEventListener('click', actions.onToggleProgressComposer);

  const progressLogForm = contentEl.querySelector<HTMLFormElement>('#progress-log-form');
  progressLogForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(progressLogForm);
    await actions.onSubmitProgressLog({
      gateCode: String(fd.get('gateCode') || 'LOG'),
      title: String(fd.get('title') || ''),
      category: String(fd.get('category') || 'stage') as MilestoneCategory,
      status: String(fd.get('status') || 'in-progress') as Exclude<MilestoneStatus, 'archived'>,
      metricLabel: String(fd.get('metricLabel') || ''),
      notes: String(fd.get('notes') || '')
    });
  });

  // Asset Vault dropzone & picker
  const vaultDropzone = contentEl.querySelector<HTMLElement>('#vault-dropzone');
  const vaultFileInput = contentEl.querySelector<HTMLInputElement>('#vault-file-input');
  const vaultKindSelect = contentEl.querySelector<HTMLSelectElement>('#vault-upload-kind');

  contentEl
    .querySelector<HTMLButtonElement>('#vault-pick-file-btn')
    ?.addEventListener('click', () => vaultFileInput?.click());

  vaultFileInput?.addEventListener('change', async () => {
    const file = vaultFileInput.files?.[0];
    if (file) {
      await actions.onVaultUpload(file, vaultKindSelect?.value || 'auto');
    }
    vaultFileInput.value = '';
  });

  vaultDropzone?.addEventListener('dragover', (e) => {
    e.preventDefault();
    vaultDropzone.classList.add('is-dragover');
  });
  vaultDropzone?.addEventListener('dragleave', () => {
    vaultDropzone.classList.remove('is-dragover');
  });
  vaultDropzone?.addEventListener('drop', async (e) => {
    e.preventDefault();
    vaultDropzone.classList.remove('is-dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      await actions.onVaultUpload(file, vaultKindSelect?.value || 'auto');
    }
  });

  // External HTTPS asset form
  const externalAssetForm = contentEl.querySelector<HTMLFormElement>('#external-asset-form');
  externalAssetForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(externalAssetForm);
    await actions.onRegisterExternalAsset({
      label: String(fd.get('label') || ''),
      kind: String(fd.get('kind') || 'stage-glb') as AssetKind,
      externalUrl: String(fd.get('externalUrl') || '')
    });
  });

  // Audio Deck & 5-Band Reactor controls
  contentEl
    .querySelector<HTMLButtonElement>('#admin-audio-play-btn')
    ?.addEventListener('click', () => void actions.onToggleAudioPlay());

  const audioFileInput = contentEl.querySelector<HTMLInputElement>('#admin-audio-file-input');
  contentEl
    .querySelector<HTMLButtonElement>('#admin-audio-load-btn')
    ?.addEventListener('click', () => audioFileInput?.click());
  audioFileInput?.addEventListener('change', async () => {
    const file = audioFileInput.files?.[0];
    if (file) {
      await actions.onLoadLocalAudioFile(file);
    }
    audioFileInput.value = '';
  });

  const audioDeviceSelect = contentEl.querySelector<HTMLSelectElement>('#audio-device-select');
  audioDeviceSelect?.addEventListener('change', () => {
    actions.onAudioDeviceSelect(audioDeviceSelect.value);
  });

  contentEl
    .querySelector<HTMLButtonElement>('#audio-refresh-devices-btn')
    ?.addEventListener('click', () => void actions.onRefreshAudioDevices());
  contentEl
    .querySelector<HTMLButtonElement>('#audio-start-mic-btn')
    ?.addEventListener('click', () => void actions.onStartLiveAudio('mic'));
  contentEl
    .querySelector<HTMLButtonElement>('#audio-start-system-btn')
    ?.addEventListener('click', () => void actions.onStartLiveAudio('system'));
  contentEl
    .querySelector<HTMLButtonElement>('#audio-stop-live-btn')
    ?.addEventListener('click', () => actions.onStopLiveAudio());

  const audioSeekRange = contentEl.querySelector<HTMLInputElement>('#audio-seek-range');
  audioSeekRange?.addEventListener('input', () => {
    actions.onSeekAudio(Number(audioSeekRange.value));
  });

  contentEl.querySelectorAll<HTMLInputElement>('[data-audio-gain]').forEach((slider) => {
    slider.addEventListener('input', () => {
      const key = slider.dataset.audioGain as keyof import('../../types/stage').AudioReactivityConfig;
      const value = Number(slider.value);
      const labelSpan = slider.closest('.field-label')?.querySelector('span');
      if (labelSpan) {
        const base = labelSpan.textContent?.replace(/\s*\([^)]*\)$/, '') || '';
        labelSpan.textContent = `${base} (${value.toFixed(2)}x)`;
      }
      actions.onAudioReactivityPatch({ [key]: value });
    });
  });

  contentEl
    .querySelector<HTMLButtonElement>('#audio-tap-bpm-btn')
    ?.addEventListener('click', () => actions.onTapBpm());
  contentEl
    .querySelector<HTMLButtonElement>('#audio-bpm-down-btn')
    ?.addEventListener('click', () => actions.onAdjustBpm(-1));
  contentEl
    .querySelector<HTMLButtonElement>('#audio-bpm-up-btn')
    ?.addEventListener('click', () => actions.onAdjustBpm(1));
  contentEl
    .querySelector<HTMLButtonElement>('#audio-nudge-back-btn')
    ?.addEventListener('click', () => actions.onNudgePhase(-0.35));
  contentEl
    .querySelector<HTMLButtonElement>('#audio-nudge-fwd-btn')
    ?.addEventListener('click', () => actions.onNudgePhase(0.35));
  contentEl
    .querySelector<HTMLButtonElement>('#audio-reset-gains-btn')
    ?.addEventListener('click', () => actions.onResetAudioReactivity());

  // DJ Avatar PBR color pickers, scale slider, and direct GLB upload
  contentEl.querySelectorAll<HTMLInputElement>('[data-avatar-color]').forEach((input) => {
    input.addEventListener('input', () => {
      const key = input.dataset.avatarColor as keyof Omit<AvatarStyleConfig, 'scale'>;
      const val = input.value;
      const hexSpan = input.parentElement?.querySelector('.mono-value');
      if (hexSpan) hexSpan.textContent = val.toUpperCase();
      actions.onAvatarStylePatch({ [key]: val } as Partial<AvatarStyleConfig>);
    });
  });

  const avatarScaleRange = contentEl.querySelector<HTMLInputElement>('#avatar-scale-range');
  avatarScaleRange?.addEventListener('input', () => {
    const scale = Number(avatarScaleRange.value);
    const labelSpan = avatarScaleRange.closest('.field-label')?.querySelector('span');
    if (labelSpan) labelSpan.textContent = `Avatar Scale (${scale.toFixed(2)}x)`;
    actions.onAvatarStylePatch({ scale });
  });

  const bindFileButton = (
    buttonId: string,
    inputId: string,
    handler: (file: File) => Promise<void>
  ) => {
    const input = contentEl.querySelector<HTMLInputElement>(`#${inputId}`);
    contentEl
      .querySelector<HTMLButtonElement>(`#${buttonId}`)
      ?.addEventListener('click', () => input?.click());
    input?.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (file) await handler(file);
      input.value = '';
    });
  };

  bindFileButton('direct-avatar-upload-btn', 'direct-avatar-file-input', (file) =>
    actions.onDirectUploadAndActivate(file, 'avatar-glb')
  );
  bindFileButton('direct-stage-upload-btn', 'direct-stage-file-input', (file) =>
    actions.onDirectUploadAndActivate(file, 'stage-glb')
  );
  bindFileButton('direct-led-upload-btn', 'direct-led-file-input', (file) => {
    const isVideo = file.type.startsWith('video/') || /\.(mp4|webm)$/i.test(file.name);
    return actions.onDirectUploadAndActivate(file, isVideo ? 'scene-video' : 'scene-image');
  });
  bindFileButton('direct-skybox-upload-btn', 'direct-skybox-file-input', (file) =>
    actions.onDirectUploadAndActivate(file, 'skybox')
  );
  bindFileButton(
    'booth-logo-upload-btn',
    'booth-logo-file-input',
    actions.onUploadBoothLogo
  );
  bindFileButton(
    'import-scene-pack-btn',
    'import-scene-pack-input',
    actions.onImportScenePackFile
  );

  // Live Webcam PIP scale/offset/chroma-key controls
  contentEl.querySelectorAll<HTMLInputElement>('[data-webcam-range]').forEach((slider) => {
    slider.addEventListener('input', () => {
      const key = slider.dataset.webcamRange as
        | 'scale'
        | 'offsetY'
        | 'chromaTolerance'
        | 'chromaSmoothness';
      const value = Number(slider.value);
      const labelSpan = slider.closest('.field-label')?.querySelector('span');
      if (labelSpan) {
        if (key === 'scale') labelSpan.textContent = `Webcam Scale (${value.toFixed(2)}x)`;
        else if (key === 'offsetY')
          labelSpan.textContent = `Vertical Height (${value >= 0 ? '+' : ''}${value.toFixed(2)}m)`;
        else if (key === 'chromaTolerance')
          labelSpan.textContent = `Key Tolerance (${value.toFixed(2)})`;
        else if (key === 'chromaSmoothness')
          labelSpan.textContent = `Edge Smoothness (${value.toFixed(2)})`;
      }
      actions.onWebcamConfigPatch({ [key]: value });
    });
  });

  const webcamKeyColor = contentEl.querySelector<HTMLInputElement>('#webcam-key-color');
  const webcamKeyHex = contentEl.querySelector<HTMLElement>('#webcam-key-color-hex');
  webcamKeyColor?.addEventListener('input', () => {
    if (webcamKeyHex) webcamKeyHex.textContent = webcamKeyColor.value.toUpperCase();
    actions.onWebcamConfigPatch({ chromaKeyColor: webcamKeyColor.value });
  });

  // Track ID / Now Playing broadcast overlay inputs
  const trackIdTitle = contentEl.querySelector<HTMLInputElement>('#track-id-title-input');
  const trackIdArtist = contentEl.querySelector<HTMLInputElement>('#track-id-artist-input');
  trackIdTitle?.addEventListener('input', () => {
    actions.onTrackIdPatch({ title: trackIdTitle.value });
  });
  trackIdArtist?.addEventListener('input', () => {
    actions.onTrackIdPatch({ artist: trackIdArtist.value });
  });

  // Custom 3D Stage transform sliders
  contentEl.querySelectorAll<HTMLInputElement>('[data-stage-range]').forEach((input) => {
    input.addEventListener('input', () => {
      const key = input.dataset.stageRange as keyof Pick<
        CustomStageTransform,
        'scale' | 'offsetX' | 'offsetY' | 'offsetZ' | 'rotationYDeg'
      >;
      const value = Number(input.value);
      actions.onCustomStageTransformPatch({ [key]: value } as Partial<CustomStageTransform>);
      const labelSpan = input.closest('.field-label')?.querySelector('span');
      if (labelSpan) {
        if (key === 'scale') labelSpan.textContent = `Scale (${value.toFixed(2)}x)`;
        else if (key === 'rotationYDeg') labelSpan.textContent = `Rotate Y (${Math.round(value)}°)`;
        else if (key === 'offsetX') labelSpan.textContent = `Offset X (${value.toFixed(1)}m)`;
        else if (key === 'offsetY') labelSpan.textContent = `Offset Y (${value.toFixed(1)}m)`;
        else if (key === 'offsetZ') labelSpan.textContent = `Offset Z (${value.toFixed(1)}m)`;
      }
    });
  });

  // Recording, Framing Guide & MIDI section buttons
  contentEl
    .querySelector<HTMLButtonElement>('#rec-autocam-btn')
    ?.addEventListener('click', actions.onToggleAutoCam);
  contentEl
    .querySelector<HTMLButtonElement>('#rec-orbit-btn')
    ?.addEventListener('click', actions.onToggleOrbit);
  contentEl
    .querySelector<HTMLButtonElement>('#rec-copy-obs-btn')
    ?.addEventListener('click', actions.onCopyObsUrl);
  contentEl
    .querySelector<HTMLButtonElement>('#rec-toggle-btn')
    ?.addEventListener('click', () => void actions.onToggleRecording());
  contentEl
    .querySelector<HTMLButtonElement>('#rec-auto-director-btn')
    ?.addEventListener('click', actions.onToggleRecordingAutoDirector);
  contentEl
    .querySelector<HTMLButtonElement>('#rec-framing-guide-btn')
    ?.addEventListener('click', actions.onToggleFramingGuide);
  contentEl
    .querySelector<HTMLButtonElement>('#midi-connect-btn')
    ?.addEventListener('click', () => void actions.onToggleMidiConnection());
  contentEl
    .querySelector<HTMLButtonElement>('#midi-reset-btn')
    ?.addEventListener('click', actions.onResetMidiMappings);
}
