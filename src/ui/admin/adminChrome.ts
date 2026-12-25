import type { User } from 'firebase/auth';
import type { ConnectionStatus } from '../../services/firebaseClient';
import type { StageEngineStats } from '../../types/stage';
import type { AdminSectionId } from '../../types/studio';
import { escapeHtml } from '../../utils/domUtils';
import { ADMIN_SECTIONS } from './constants';

export function renderAdminShellHtml(): string {
  return `
    <div class="studio-shell">
      <aside class="studio-sidebar" aria-label="Admin Studio Navigation">
        <div class="studio-brand">
          <div class="studio-brand-mark" aria-hidden="true"></div>
          <div class="studio-brand-copy">
            <div class="studio-brand-title">Stage Studio</div>
            <div class="studio-brand-sub">Admin Control Deck</div>
          </div>
        </div>
        <nav class="studio-nav" id="studio-nav-list"></nav>
        <div class="studio-sidebar-footer" id="studio-account-box"></div>
      </aside>

      <div class="studio-workspace">
        <header class="studio-topbar">
          <div class="studio-breadcrumb">
            <span class="crumb-root">Studio</span>
            <span class="crumb-sep">/</span>
            <span class="crumb-active" id="studio-crumb-title">Overview & Live Sync</span>
          </div>
          <div class="studio-live-identity" id="studio-live-identity"></div>
          <div class="studio-topbar-actions">
            <button type="button" class="studio-btn studio-btn-ghost" id="studio-copy-obs-btn">Copy Clean OBS URL</button>
            <button type="button" class="studio-btn studio-btn-primary" id="studio-open-stage-btn">Open Live Stage</button>
          </div>
        </header>

        <div class="studio-error-banner is-hidden" id="studio-error-banner" role="alert"></div>

        <main class="studio-main" id="studio-main-scroll">
          <div class="studio-section-header">
            <h1 class="studio-section-title" id="studio-section-title">Overview & Live Sync</h1>
            <p class="studio-section-subtitle" id="studio-section-subtitle"></p>
          </div>

          <section class="studio-monitor-dock" id="studio-monitor-dock">
            <div class="monitor-frame-wrap">
              <div class="monitor-aspect" id="admin-live-monitor"></div>
              <div class="monitor-framing-guide is-hidden" id="studio-framing-guide" aria-hidden="true">
                <div class="framing-guide-box" id="studio-framing-guide-box">
                  <span class="framing-guide-label" id="studio-framing-guide-label">9:16 SAFE FRAME</span>
                </div>
              </div>
            </div>
            <div class="monitor-meta-bar">
              <div class="monitor-readout" id="studio-monitor-readout"></div>
              <div class="monitor-actions">
                <button type="button" class="studio-btn studio-btn-sm" id="monitor-play-btn">Play Mix</button>
                <button type="button" class="studio-btn studio-btn-sm" id="monitor-fireworks-btn">Fireworks</button>
                <button type="button" class="studio-btn studio-btn-sm" id="monitor-sparks-btn">Sparks</button>
                <button type="button" class="studio-btn studio-btn-sm" id="monitor-clean-stage-btn">Clean Stage Output</button>
              </div>
            </div>
          </section>

          <div class="studio-content" id="studio-content"></div>
        </main>
      </div>
    </div>
  `;
}

export function renderSidebarNavHtml(
  currentSection: AdminSectionId,
  totalProgress: number,
  assetCount: number
): string {
  return ADMIN_SECTIONS.map((sec) => {
    const activeClass = sec.id === currentSection ? 'is-active' : '';
    let counterText = '';
    if (sec.id === 'progress') counterText = `${totalProgress}`;
    if (sec.id === 'assets') counterText = `${assetCount}`;
    return `
      <button type="button" class="studio-nav-item ${activeClass}" data-admin-section="${sec.id}">
        <span class="nav-label">${escapeHtml(sec.label)}</span>
        ${counterText ? `<span class="nav-count">${escapeHtml(counterText)}</span>` : ''}
      </button>
    `;
  }).join('');
}

export function renderAccountBoxHtml(
  authReady: boolean,
  currentUser: User | null,
  connectionStatus: ConnectionStatus
): string {
  const connText =
    connectionStatus === 'connected'
      ? 'Cloud Connected'
      : connectionStatus === 'offline'
        ? 'Offline Mode'
        : 'Checking Cloud';
  const connClass =
    connectionStatus === 'connected'
      ? 'status-nominal'
      : connectionStatus === 'offline'
        ? 'status-warn'
        : 'status-muted';

  if (!authReady) {
    return `
      <div class="account-meta">
        <div class="account-status ${connClass}">${connText}</div>
        <div class="account-sub">Checking DJ account...</div>
      </div>
    `;
  }

  if (currentUser) {
    const displayName = escapeHtml(currentUser.displayName || currentUser.email || 'Signed-in DJ');
    const email = escapeHtml(currentUser.email || '');
    return `
      <div class="account-meta">
        <div class="account-status ${connClass}">${connText}</div>
        <div class="account-name">${displayName}</div>
        <div class="account-sub">${email}</div>
      </div>
      <button type="button" class="studio-btn studio-btn-ghost studio-btn-full" id="studio-signout-btn">Sign Out</button>
    `;
  }

  return `
    <div class="account-meta">
      <div class="account-status ${connClass}">${connText} · Guest Local</div>
      <div class="account-sub">Sign in with Google to sync presets, asset catalogs, and progress logs to Firestore.</div>
    </div>
    <button type="button" class="studio-btn studio-btn-primary studio-btn-full" id="studio-signin-btn">Sign In with Google</button>
  `;
}

export function renderLiveIdentityHtml(stats: StageEngineStats, activePresetName: string): string {
  const epLabel = stats.episode === 'ep08' ? 'EP.08 Cafe' : 'EP.07 Mech';
  return `
    <span class="live-id-stage">${escapeHtml(stats.stageName)}</span>
    <span class="live-id-sep">·</span>
    <span class="live-id-preset">${escapeHtml(activePresetName)}</span>
    <span class="live-id-sep">·</span>
    <span class="live-id-metrics">${escapeHtml(epLabel)} · ${stats.fps} FPS · ${stats.drawCalls} DC</span>
  `;
}

export function showStudioToast(
  toastRootEl: HTMLElement,
  message: string,
  tone: 'info' | 'success' | 'error' = 'info'
): void {
  const el = document.createElement('div');
  el.className = `studio-toast studio-toast-${tone}`;
  el.textContent = message;
  toastRootEl.appendChild(el);
  window.setTimeout(() => {
    el.classList.add('is-fading');
    window.setTimeout(() => el.remove(), 220);
  }, 3200);
}
