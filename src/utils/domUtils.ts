import type { AssetKind } from '../types/studio';

/**
 * Escapes untrusted strings before interpolating into HTML template literals.
 */
export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Infers the Studio AssetKind from file extension and MIME type.
 */
export function inferAssetKind(file: File): AssetKind {
  const lower = file.name.toLowerCase();
  if (
    lower.endsWith('.mp3') ||
    lower.endsWith('.wav') ||
    lower.endsWith('.ogg') ||
    lower.endsWith('.m4a') ||
    lower.endsWith('.flac') ||
    file.type.startsWith('audio/')
  ) {
    return 'audio-track';
  }
  if (lower.endsWith('.mp4') || lower.endsWith('.webm') || file.type.startsWith('video/')) {
    return 'scene-video';
  }
  if (lower.endsWith('.hdr') || lower.endsWith('.exr')) {
    return 'skybox';
  }
  if (
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    file.type.startsWith('image/')
  ) {
    return 'scene-image';
  }
  if (lower.includes('avatar') || lower.includes('dj') || lower.includes('char')) {
    return 'avatar-glb';
  }
  return 'stage-glb';
}

/**
 * Copies text to the system clipboard with a safe fallback for restricted iframe contexts.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const temp = document.createElement('textarea');
    temp.value = text;
    temp.style.position = 'fixed';
    temp.style.opacity = '0';
    document.body.appendChild(temp);
    temp.select();
    const ok = document.execCommand('copy');
    temp.remove();
    return ok;
  }
}
