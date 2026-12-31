import { ItemView, Notice, TFile, WorkspaceLeaf } from 'obsidian';
import type KurotsukiSyncPlugin from '../main';
import { PeerAwarenessState } from '../types';
import { normalizePath } from '../utils';

export const VIEW_TYPE_KUROTSUKI_PEERS = 'kurotsuki-peer-view';

export class KurotsukiPeerSidebarView extends ItemView {
  private plugin: KurotsukiSyncPlugin;
  private unsubscribeAwareness: (() => void) | null = null;
  private unsubscribeLatency: (() => void) | null = null;
  private unsubscribeRole: (() => void) | null = null;

  constructor(leaf: WorkspaceLeaf, plugin: KurotsukiSyncPlugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType(): string {
    return VIEW_TYPE_KUROTSUKI_PEERS;
  }

  getDisplayText(): string {
    return 'Kurotsuki Collaborators';
  }

  getIcon(): string {
    return 'users';
  }

  async onOpen(): Promise<void> {
    this.unsubscribeAwareness = this.plugin.awareness.subscribe(() => {
      this.render();
    });

    this.unsubscribeLatency = this.plugin.wsClient.onLatencyChange(() => {
      this.renderHeaderStats();
    });

    this.unsubscribeRole = this.plugin.wsClient.onRoleChange(() => {
      this.render();
    });

    this.render();
  }

  async onClose(): Promise<void> {
    if (this.unsubscribeAwareness) {
      this.unsubscribeAwareness();
      this.unsubscribeAwareness = null;
    }
    if (this.unsubscribeLatency) {
      this.unsubscribeLatency();
      this.unsubscribeLatency = null;
    }
    if (this.unsubscribeRole) {
      this.unsubscribeRole();
      this.unsubscribeRole = null;
    }
  }

  private render(): void {
    const container = this.containerEl.children[1] as HTMLElement;
    if (!container) return;
    container.empty();
    container.addClass('kurotsuki-sidebar-view');

    // 1. Header card
    const headerEl = container.createDiv({ cls: 'kurotsuki-sidebar-header' });
    this.renderHeaderContent(headerEl);

    // 2. Peer count title
    const allPeers = this.plugin.awareness.getAllPeers();
    const countEl = container.createDiv({ cls: 'kurotsuki-sidebar-section-title' });
    countEl.createSpan({ text: `Online Collaborators (${allPeers.length + 1})` });

    // 3. Peer list
    const listEl = container.createDiv({ cls: 'kurotsuki-sidebar-peer-list' });

    // Local user first
    const localUser = this.plugin.awareness.getLocalState();
    this.renderPeerItem(listEl, localUser, true);

    // Remote peers
    for (const peer of allPeers) {
      this.renderPeerItem(listEl, peer, false);
    }
  }

  private renderHeaderStats(): void {
    const statPill = this.containerEl.querySelector('.kurotsuki-header-latency');
    if (statPill) {
      const latency = this.plugin.wsClient.getLatency();
      statPill.textContent = latency !== null ? `${latency}ms` : '--';
    }
  }

  private renderHeaderContent(headerEl: HTMLElement): void {
    headerEl.empty();

    const titleRow = headerEl.createDiv({ cls: 'kurotsuki-sidebar-room-row' });
    const roomSpan = titleRow.createDiv({ cls: 'kurotsuki-room-info' });
    roomSpan.createSpan({ text: '🌙 ' });
    roomSpan.createEl('strong', { text: this.plugin.settings.vaultId });

    // Role badge
    const role = this.plugin.wsClient.getCurrentRole();
    titleRow.createSpan({
      cls: `kurotsuki-role-badge kurotsuki-role-${role}`,
      text: role.toUpperCase(),
    });

    // Subtext: Status & Latency
    const metaRow = headerEl.createDiv({ cls: 'kurotsuki-sidebar-meta-row' });
    const status = this.plugin.wsClient.getStatus();
    const latency = this.plugin.wsClient.getLatency();

    const statusPill = metaRow.createSpan({ cls: 'kurotsuki-meta-pill' });
    statusPill.createSpan({ cls: `kurotsuki-status-dot kurotsuki-status-${status}` });
    statusPill.createSpan({ text: status === 'connected' ? 'Connected' : status });

    const latencyPill = metaRow.createSpan({ cls: 'kurotsuki-meta-pill' });
    latencyPill.createSpan({ text: '📶 ' });
    latencyPill.createSpan({
      cls: 'kurotsuki-header-latency',
      text: latency !== null ? `${latency}ms` : '--',
    });
  }

  private renderPeerItem(container: HTMLElement, state: PeerAwarenessState, isSelf: boolean): void {
    const card = container.createDiv({
      cls: `kurotsuki-peer-sidebar-card ${isSelf ? 'kurotsuki-peer-self' : ''}`,
    });

    // Avatar with user color
    const avatar = card.createDiv({ cls: 'kurotsuki-peer-sidebar-avatar' });
    avatar.setCssStyles({ backgroundColor: state.user.color || '#3b82f6' });
    avatar.textContent = (state.user.name || '?').charAt(0).toUpperCase();

    // Info body
    const body = card.createDiv({ cls: 'kurotsuki-peer-sidebar-body' });
    const nameRow = body.createDiv({ cls: 'kurotsuki-peer-name-row' });
    nameRow.createEl('strong', { cls: 'kurotsuki-peer-name', text: state.user.name });

    if (isSelf) {
      nameRow.createSpan({ cls: 'kurotsuki-badge-self', text: 'You' });
    }

    if (state.user.role) {
      nameRow.createSpan({
        cls: `kurotsuki-role-badge kurotsuki-role-${state.user.role}`,
        text: state.user.role.toUpperCase(),
      });
    }

    const isLive = Date.now() - state.lastActive < 8000;
    if (isLive) {
      nameRow.createSpan({ cls: 'kurotsuki-peer-live-pill', text: '⚡ Direct' });
    }

    // Active Note Link
    const noteRow = body.createDiv({ cls: 'kurotsuki-peer-note-row' });
    const currentActivePath = this.app.workspace.getActiveFile()?.path;
    const cleanCurrentActive = currentActivePath ? normalizePath(currentActivePath) : null;

    if (state.activeFile) {
      const cleanPeerFile = normalizePath(state.activeFile);
      const isSameDoc = cleanCurrentActive === cleanPeerFile;

      const fileLink = noteRow.createEl('a', {
        cls: `kurotsuki-note-link ${isSameDoc ? 'kurotsuki-note-same' : ''}`,
        text: `📝 ${cleanPeerFile}`,
        attr: { title: `Cliquer pour ouvrir : ${cleanPeerFile}` },
      });

      fileLink.onclick = async (e) => {
        e.preventDefault();
        if (!cleanPeerFile) return;
        const existingFile = this.app.vault.getAbstractFileByPath(cleanPeerFile);
        if (existingFile instanceof TFile) {
          await this.app.workspace.getLeaf(false).openFile(existingFile);
        } else {
          // Avoid Obsidian 1.16+ openLinkText auto-creating a templated note before sync arrives
          this.plugin.wsClient.send({ type: 'doc_request', path: cleanPeerFile });
          new Notice(`⏳ Synchronisation de "${cleanPeerFile}" en cours…`);
        }
      };

      if (isSameDoc) {
        noteRow.createSpan({ cls: 'kurotsuki-badge-here', text: '🟢 Avec vous' });
      }
    } else {
      noteRow.createSpan({ cls: 'kurotsuki-peer-idle', text: '💤 Inactif / Aucun document' });
    }

    // Cursor position & text selection details
    if (state.cursor) {
      const cursorRow = body.createDiv({ cls: 'kurotsuki-peer-cursor-info' });
      const selLen = Math.abs(state.cursor.head - state.cursor.anchor);

      let lineText = '';
      let snippetFull = '';
      let snippetDisplay = '';

      if (state.activeFile) {
        const cleanFile = normalizePath(state.activeFile);
        const doc = this.plugin.syncEngine.getDoc(cleanFile);
        if (doc) {
          const content = doc.getText('content').toString();
          const head = Math.max(0, Math.min(state.cursor.head, content.length));
          const before = content.substring(0, head);
          const lines = before.split('\n');
          const lineNum = lines.length;
          const colNum = lines[lines.length - 1].length + 1;
          lineText = `L${lineNum}:C${colNum}`;

          if (selLen > 0) {
            const from = Math.min(state.cursor.anchor, state.cursor.head);
            const to = Math.max(state.cursor.anchor, state.cursor.head);
            const rawSnippet = content.substring(Math.max(0, from), Math.min(content.length, to)).replace(/\s+/g, ' ').trim();
            if (rawSnippet) {
              snippetFull = rawSnippet;
              snippetDisplay = rawSnippet.length > 20 ? rawSnippet.substring(0, 20) + '…' : rawSnippet;
            }
          }
        }
      }

      const posLabel = lineText ? `${lineText} (#${state.cursor.head})` : `#${state.cursor.head}`;

      cursorRow.empty();
      cursorRow.createSpan({ text: '📍 ' });
      cursorRow.createSpan({ cls: 'kurotsuki-cursor-pos', text: posLabel });

      if (selLen > 0) {
        const from = Math.min(state.cursor.anchor, state.cursor.head);
        const to = Math.max(state.cursor.anchor, state.cursor.head);
        const badge = cursorRow.createSpan({
          cls: 'kurotsuki-selection-badge',
          text: `✂️ ${selLen} car. (${from}→${to})`,
        });
        badge.setCssStyles({ backgroundColor: state.user.color || '#3b82f6' });

        if (snippetDisplay) {
          cursorRow.createSpan({
            cls: 'kurotsuki-cursor-snippet',
            text: ` "${snippetDisplay}"`,
            attr: { title: snippetFull },
          });
        }
      }
    }
  }
}
