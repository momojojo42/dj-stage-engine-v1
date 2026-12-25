import type { AdminSectionId, AppViewMode, StageSyncMessage } from '../types/studio';

const CHANNEL_NAME = 'dj-stage-sync-v1';

export interface RouteState {
  view: AppViewMode;
  section: AdminSectionId;
  clean: boolean;
}

const VALID_SECTIONS: readonly AdminSectionId[] = [
  'overview',
  'progress',
  'assets',
  'avatar',
  'stage-models',
  'audio',
  'recording'
];

export function parseRouteFromLocation(): RouteState {
  const path = window.location.pathname.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  const clean = params.get('clean') === '1';

  if (path.startsWith('/admin')) {
    const rawSec = path.replace(/^\/admin\/?/, '').split('/')[0] as AdminSectionId;
    const section = VALID_SECTIONS.includes(rawSec) ? rawSec : 'overview';
    return { view: 'admin', section, clean: false };
  }

  return { view: 'stage', section: 'overview', clean };
}

export function navigateToRoute(view: AppViewMode, section: AdminSectionId = 'overview'): void {
  const targetPath =
    view === 'admin' ? (section === 'overview' ? '/admin' : `/admin/${section}`) : '/stage';
  const currentSearch = view === 'stage' ? window.location.search : '';
  const nextUrl = `${targetPath}${currentSearch}`;
  if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
    window.history.pushState({ view, section }, '', nextUrl);
  }
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type StageSyncPayload = DistributiveOmit<StageSyncMessage, 'senderId'>;

export interface StageSyncBus {
  readonly senderId: string;
  readonly isSupported: boolean;
  post: (message: StageSyncPayload) => void;
  subscribe: (handler: (message: StageSyncMessage) => void) => () => void;
  dispose: () => void;
}

export function createStageSyncBus(): StageSyncBus {
  const senderId = `tab_${Math.random().toString(36).slice(2, 10)}`;
  const isSupported = typeof BroadcastChannel !== 'undefined';
  const channel = isSupported ? new BroadcastChannel(CHANNEL_NAME) : null;
  const listeners = new Set<(message: StageSyncMessage) => void>();

  if (channel) {
    channel.onmessage = (event: MessageEvent<StageSyncMessage>) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object' || msg.senderId === senderId) return;
      for (const listener of listeners) {
        listener(msg);
      }
    };
  }

  return {
    senderId,
    isSupported,
    post: (partial) => {
      if (!channel) return;
      channel.postMessage({ ...partial, senderId } as StageSyncMessage);
    },
    subscribe: (handler) => {
      listeners.add(handler);
      return () => {
        listeners.delete(handler);
      };
    },
    dispose: () => {
      listeners.clear();
      channel?.close();
    }
  };
}
