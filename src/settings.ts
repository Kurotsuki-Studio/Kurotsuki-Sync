import {
  App,
  Modal,
  Notice,
  PluginSettingTab,
  Setting,
  requestUrl,
  type SettingDefinitionItem,
} from 'obsidian';
import type KurotsukiSyncPlugin from './main';
import { VaultSwitcherModal } from './ui/vault-switcher-modal';

class PasteInviteModal extends Modal {
  private onApply: (data: {
    serverUrl?: string;
    vaultId?: string;
    authToken?: string;
    userName?: string;
  }) => Promise<void>;

  constructor(
    app: App,
    onApply: (data: {
      serverUrl?: string;
      vaultId?: string;
      authToken?: string;
      userName?: string;
    }) => Promise<void>
  ) {
    super(app);
    this.onApply = onApply;
  }

  override onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl('h2', { text: '📋 Quick Import Server Invite' });
    contentEl.createEl('p', {
      text: 'Paste the invite text copied from the Kurotsuki Sync Admin Panel (or JSON config) to auto-fill Server URL, Vault ID, and Auth Token.',
      cls: 'kurotsuki-settings-desc',
    });

    const textarea = contentEl.createEl('textarea', {
      attr: {
        rows: '6',
        placeholder: 'Server URL: wss://relay.example.com\nVault ID: my-vault\nAuth Token: kuro_...',
        style: 'width: 100%; font-family: var(--font-monospace); font-size: 12px; padding: 8px; margin-bottom: 12px;',
      },
    });

    const btnRow = contentEl.createDiv({
      attr: { style: 'display: flex; justify-content: flex-end; gap: 8px;' },
    });
    const cancelBtn = btnRow.createEl('button', { text: 'Cancel' });
    cancelBtn.addEventListener('click', () => this.close());

    const applyBtn = btnRow.createEl('button', { text: 'Apply & Connect', cls: 'mod-cta' });
    applyBtn.addEventListener('click', async () => {
      const raw = textarea.value.trim();
      if (!raw) {
        new Notice('⚠️ Please paste an invite snippet first.');
        return;
      }

      const parsed: { serverUrl?: string; vaultId?: string; authToken?: string; userName?: string } = {};
      try {
        const json = JSON.parse(raw) as Record<string, unknown>;
        if (typeof json.serverUrl === 'string') parsed.serverUrl = json.serverUrl.trim();
        if (typeof json.vaultId === 'string') parsed.vaultId = json.vaultId.trim();
        if (typeof json.token === 'string') parsed.authToken = json.token.trim();
        if (typeof json.authToken === 'string') parsed.authToken = json.authToken.trim();
      } catch {
        for (const line of raw.split(/\r?\n/)) {
          const urlMatch = line.match(/^\s*Server\s*URL\s*:\s*(.+)$/i);
          if (urlMatch) parsed.serverUrl = urlMatch[1].trim();
          const vaultMatch = line.match(/^\s*(?:Vault|Room)\s*ID\s*:\s*(.+)$/i);
          if (vaultMatch) parsed.vaultId = vaultMatch[1].trim();
          const tokenMatch = line.match(/^\s*(?:Auth\s*)?Token(?:\s*Secret)?\s*:\s*(.+)$/i);
          if (tokenMatch) parsed.authToken = tokenMatch[1].trim();
          const userMatch = line.match(/^\s*User\s*:\s*([^(\r\n]+)/i);
          if (userMatch) parsed.userName = userMatch[1].trim();
        }
      }

      if (!parsed.serverUrl && !parsed.vaultId && !parsed.authToken) {
        new Notice('❌ Could not detect Server URL, Vault ID, or Auth Token in pasted text.');
        return;
      }

      await this.onApply(parsed);
      this.close();
    });
  }
}

export class KurotsukiSettingTab extends PluginSettingTab {
  plugin: KurotsukiSyncPlugin;

  constructor(app: App, plugin: KurotsukiSyncPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  override getControlValue(key: string): unknown {
    switch (key) {
      case 'serverUrl':
        return this.plugin.settings.serverUrl;
      case 'vaultId':
        return this.plugin.settings.vaultId;
      case 'authToken':
        return this.plugin.settings.authToken;
      case 'userName':
        return this.plugin.settings.userName;
      case 'userColor':
        return this.plugin.settings.userColor;
      case 'syncMode':
        return this.plugin.settings.syncMode;
      case 'sharedFoldersText':
        return this.plugin.settings.sharedFolders.join(', ');
      case 'syncAttachments':
        return this.plugin.settings.syncAttachments;
      case 'enableLiveCursors':
        return this.plugin.settings.enableLiveCursors;
      case 'autoConnect':
        return this.plugin.settings.autoConnect;
      default:
        return super.getControlValue(key);
    }
  }

  override async setControlValue(key: string, value: unknown): Promise<void> {
    switch (key) {
      case 'serverUrl':
        this.plugin.settings.serverUrl = typeof value === 'string' ? value.trim() : '';
        await this.plugin.saveSettings();
        return;
      case 'vaultId':
        this.plugin.settings.vaultId = typeof value === 'string' ? value.trim() : '';
        await this.plugin.saveSettings();
        return;
      case 'authToken':
        this.plugin.settings.authToken = typeof value === 'string' ? value.trim() : '';
        this.plugin.settings.activeAccountId = '';
        await this.plugin.saveSettings();
        return;
      case 'userName':
        this.plugin.settings.userName =
          typeof value === 'string' && value.trim().length > 0 ? value.trim() : 'Obsidian User';
        this.plugin.awareness.updateUserProfile({ name: this.plugin.settings.userName });
        await this.plugin.saveSettings();
        return;
      case 'userColor':
        if (typeof value === 'string') {
          this.plugin.settings.userColor = value;
          this.plugin.awareness.updateUserProfile({ color: value });
          await this.plugin.saveSettings();
        }
        return;
      case 'syncMode':
        if (value === 'entire_vault' || value === 'selective') {
          this.plugin.settings.syncMode = value;
          await this.plugin.saveSettings();
          this.update();
        }
        return;
      case 'sharedFoldersText':
        this.plugin.settings.sharedFolders =
          typeof value === 'string'
            ? value
                .split(',')
                .map((f) => f.trim())
                .filter((f) => f.length > 0)
            : [];
        await this.plugin.saveSettings();
        return;
      case 'syncAttachments':
        this.plugin.settings.syncAttachments = Boolean(value);
        await this.plugin.saveSettings();
        return;
      case 'enableLiveCursors':
        this.plugin.settings.enableLiveCursors = Boolean(value);
        await this.plugin.saveSettings();
        return;
      case 'autoConnect':
        this.plugin.settings.autoConnect = Boolean(value);
        await this.plugin.saveSettings();
        return;
      default:
        await super.setControlValue(key, value);
    }
  }

  override getSettingDefinitions(): SettingDefinitionItem[] {
    const accounts = this.plugin.settings.savedAccounts ?? [];

    return [
      {
        type: 'group',
        id: 'kurotsuki-status',
        heading: '🌙 Kurotsuki Sync Status',
        items: [
          {
            name: 'Relay Connection Status',
            desc: 'Live connection status, active role, latency, and quick actions',
            searchable: false,
            render: (setting: Setting) => {
              const role = this.plugin.wsClient.getCurrentRole();
              const status = this.plugin.wsClient.getStatus();
              const latency = this.plugin.wsClient.getLatency();

              setting.nameEl.empty();
              setting.descEl.empty();

              const banner = setting.nameEl.createDiv({ cls: 'kurotsuki-settings-banner' });
              const bannerRow = banner.createDiv({ cls: 'kurotsuki-banner-row' });
              bannerRow.createSpan({ cls: `kurotsuki-status-dot kurotsuki-status-${status}` });
              bannerRow.createEl('strong', { text: `Relay Status: ${status.toUpperCase()}` });
              bannerRow.createSpan({
                cls: `kurotsuki-role-badge kurotsuki-role-${role}`,
                text: `ROLE: ${role.toUpperCase()}`,
              });
              if (latency !== null) {
                bannerRow.createSpan({ text: ` • Ping: ${latency}ms` });
              }
              if (role === 'viewer') {
                const viewerNotice = banner.createDiv({ cls: 'kurotsuki-banner-subnotice' });
                viewerNotice.textContent =
                  '🔒 Read-Only Active: Editor changes in Obsidian are locked and local saves will not overwrite the relay.';
              }

              setting.addButton((btn) =>
                btn
                  .setButtonText('🔄 Reconnect')
                  .setCta()
                  .onClick(() => {
                    this.plugin.wsClient.disconnect(false);
                    this.plugin.wsClient.connect();
                    new Notice('🔄 Reconnecting to relay...');
                    window.setTimeout(() => this.update(), 600);
                  })
              );

              setting.addButton((btn) =>
                btn.setButtonText('⚡ Sync Now').onClick(() => {
                  this.plugin.syncEngine.reconcileVault();
                  new Notice('⚡ Vault reconciliation triggered');
                })
              );
            },
          },
        ],
      },
      {
        type: 'group',
        id: 'kurotsuki-profiles',
        heading: '🗂️ Multi-Vault & Room Profiles',
        items: [
          {
            name: 'Manage Vault Profiles',
            desc: 'Configure and switch between multiple remote rooms and vaults',
            aliases: ['vaults', 'rooms', 'profiles', 'switch'],
            render: (setting: Setting) => {
              setting.addButton((btn) =>
                btn
                  .setButtonText('Switch / Edit Profiles')
                  .setCta()
                  .onClick(() => {
                    new VaultSwitcherModal(this.app, this.plugin).open();
                  })
              );
            },
          },
        ],
      },
      {
        type: 'group',
        id: 'kurotsuki-server',
        heading: '🌐 Server Connection',
        items: [
          {
            name: 'Quick Import Invite',
            desc: 'Paste the connection invite from your server admin panel to auto-fill URL, Vault ID, and Token',
            aliases: ['invite', 'import', 'paste', 'setup'],
            render: (setting: Setting) => {
              setting.addButton((btn) =>
                btn.setButtonText('📋 Paste Invite').onClick(() => {
                  new PasteInviteModal(this.app, async (parsed) => {
                    if (parsed.serverUrl) this.plugin.settings.serverUrl = parsed.serverUrl;
                    if (parsed.vaultId) this.plugin.settings.vaultId = parsed.vaultId;
                    if (parsed.authToken) {
                      this.plugin.settings.authToken = parsed.authToken;
                      this.plugin.settings.activeAccountId = '';
                    }
                    if (
                      parsed.userName &&
                      (!this.plugin.settings.userName || this.plugin.settings.userName === 'Obsidian User')
                    ) {
                      this.plugin.settings.userName = parsed.userName;
                      this.plugin.awareness.updateUserProfile({ name: parsed.userName });
                    }
                    await this.plugin.saveSettings();
                    this.plugin.wsClient.disconnect(false);
                    if (this.plugin.settings.serverUrl) {
                      this.plugin.wsClient.connect();
                    }
                    new Notice('✅ Invite applied! Connecting to relay...');
                    this.update();
                  }).open();
                })
              );
            },
          },
          {
            name: 'Relay Server URL',
            desc: 'WebSocket or HTTP URL of your self-hosted Kurotsuki Relay server (e.g. ws://localhost:3000 or wss://relay.yourdomain.com)',
            aliases: ['server', 'url', 'websocket', 'relay'],
            control: {
              type: 'text',
              key: 'serverUrl',
              placeholder: 'ws://localhost:3000',
            },
          },
          {
            name: 'Room / Vault ID',
            desc: 'Unique identifier for this vault room on the relay server',
            aliases: ['vault', 'room', 'id'],
            control: {
              type: 'text',
              key: 'vaultId',
              placeholder: 'my-obsidian-vault',
            },
          },
          {
            name: 'Account / Login Profile',
            desc: 'Choose a saved account to log in with, or save the current token as a reusable account',
            aliases: ['account', 'login', 'user', 'switch account'],
            render: (setting: Setting) => {
              setting
                .addDropdown((dropdown) => {
                  dropdown.addOption('', 'Custom / Manual Token');
                  for (const acc of accounts) {
                    dropdown.addOption(acc.id, acc.label);
                  }
                  dropdown.setValue(this.plugin.settings.activeAccountId || '');
                  dropdown.onChange(async (accId) => {
                    this.plugin.settings.activeAccountId = accId;
                    if (accId) {
                      const selected = (this.plugin.settings.savedAccounts ?? []).find((a) => a.id === accId);
                      if (selected) {
                        this.plugin.settings.authToken = selected.authToken;
                        if (selected.userName) {
                          this.plugin.settings.userName = selected.userName;
                          this.plugin.awareness.updateUserProfile({ name: selected.userName });
                        }
                      }
                    }
                    await this.plugin.saveSettings();
                    this.plugin.wsClient.disconnect(false);
                    if (this.plugin.settings.serverUrl) {
                      this.plugin.wsClient.connect();
                    }
                    this.update();
                  });
                })
                .addButton((btn) =>
                  btn.setButtonText('Save Account').onClick(async () => {
                    const token = this.plugin.settings.authToken.trim();
                    if (!token) {
                      new Notice('⚠️ Enter an Auth Token first before saving an account.');
                      return;
                    }
                    const label = this.plugin.settings.userName?.trim() || `Account ${accounts.length + 1}`;
                    const list = [...(this.plugin.settings.savedAccounts ?? [])];
                    const existing = list.find((a) => a.authToken === token);
                    if (existing) {
                      existing.label = label;
                      existing.userName = this.plugin.settings.userName;
                      this.plugin.settings.activeAccountId = existing.id;
                    } else {
                      const id = 'acc_' + Date.now().toString(36);
                      list.push({
                        id,
                        label,
                        authToken: token,
                        userName: this.plugin.settings.userName,
                      });
                      this.plugin.settings.savedAccounts = list;
                      this.plugin.settings.activeAccountId = id;
                    }
                    await this.plugin.saveSettings();
                    new Notice(`✅ Saved account "${label}"`);
                    this.update();
                  })
                )
                .addButton((btn) =>
                  btn
                    .setButtonText('Remove')
                    .setDisabled(!this.plugin.settings.activeAccountId)
                    .onClick(async () => {
                      const activeId = this.plugin.settings.activeAccountId;
                      if (!activeId) return;
                      this.plugin.settings.savedAccounts = (this.plugin.settings.savedAccounts ?? []).filter(
                        (a) => a.id !== activeId
                      );
                      this.plugin.settings.activeAccountId = '';
                      await this.plugin.saveSettings();
                      new Notice('🗑️ Removed saved account');
                      this.update();
                    })
                );
            },
          },
          {
            name: 'Auth Token / Secret',
            desc: 'Optional shared password/token for private relay rooms',
            aliases: ['token', 'secret', 'password', 'auth'],
            control: {
              type: 'text',
              key: 'authToken',
              placeholder: 'Secret token',
            },
          },
          {
            name: 'Test Server Connection',
            desc: 'Verify HTTP API reachability, token authentication, and WebSocket connectivity',
            aliases: ['test', 'ping', 'verify', 'health'],
            render: (setting: Setting) => {
              setting.addButton((btn) =>
                btn
                  .setButtonText('Test Now')
                  .setCta()
                  .onClick(async () => {
                    btn.setDisabled(true);
                    btn.setButtonText('Testing...');
                    try {
                      let httpBase = this.plugin.settings.serverUrl
                        .replace(/^ws:\/\//, 'http://')
                        .replace(/^wss:\/\//, 'https://');
                      if (!httpBase.startsWith('http://') && !httpBase.startsWith('https://')) {
                        httpBase = 'http://' + httpBase;
                      }
                      const res = await requestUrl({
                        url: `${httpBase}/api/v1/health`,
                        throw: false,
                      });
                      if (res.status !== 200) {
                        new Notice(`⚠️ Le serveur ne répond pas (HTTP ${res.status})`);
                        return;
                      }
                      const vaultId = this.plugin.settings.vaultId || 'default-vault';
                      const whoamiRes = await requestUrl({
                        url: `${httpBase}/api/v1/auth/whoami?vaultId=${encodeURIComponent(vaultId)}`,
                        headers: { Authorization: `Bearer ${this.plugin.settings.authToken}` },
                        throw: false,
                      });
                      if (whoamiRes.status === 401) {
                        new Notice(`❌ Token invalide ou accès refusé pour le vault "${vaultId}" !`);
                        return;
                      }
                      if (whoamiRes.status === 200) {
                        const info = whoamiRes.json as { accountName?: string; role?: string; vaultId?: string };
                        new Notice(
                          `✅ Connecté en tant que "${info.accountName || 'User'}" (${info.role || 'editor'} sur ${info.vaultId || vaultId}) !`
                        );
                      } else {
                        const statsRes = await requestUrl({
                          url: `${httpBase}/api/v1/stats`,
                          headers: { Authorization: `Bearer ${this.plugin.settings.authToken}` },
                          throw: false,
                        });
                        if (statsRes.status === 401) {
                          new Notice('❌ Token / Mot de passe incorrect ! Le serveur refuse la connexion.');
                          return;
                        }
                        new Notice('✅ Connexion et mot de passe validés !');
                      }
                      this.plugin.wsClient.disconnect(false);
                      this.plugin.wsClient.connect();
                      window.setTimeout(() => this.update(), 600);
                    } catch (err: unknown) {
                      const msg = err instanceof Error ? err.message : 'Cannot reach server';
                      new Notice(`❌ Connection failed: ${msg}`);
                    } finally {
                      btn.setDisabled(false);
                      btn.setButtonText('Test Now');
                    }
                  })
              );
            },
          },
        ],
      },
      {
        type: 'group',
        id: 'kurotsuki-profile',
        heading: '👤 Collaborator Profile',
        items: [
          {
            name: 'Display Name',
            desc: 'Your nickname visible to other collaborators on active notes',
            aliases: ['username', 'nickname', 'name'],
            control: {
              type: 'text',
              key: 'userName',
              placeholder: 'Your Name',
            },
          },
          {
            name: 'User Color',
            desc: 'Color of your live cursor and avatar badge',
            aliases: ['color', 'cursor', 'avatar'],
            control: {
              type: 'color',
              key: 'userColor',
            },
          },
        ],
      },
      {
        type: 'group',
        id: 'kurotsuki-scope',
        heading: '📂 Synchronization Scope',
        items: [
          {
            name: 'Sync Mode',
            desc: 'Choose whether to sync your whole vault or only designated folders (like Relay Selective Sync)',
            aliases: ['mode', 'selective', 'entire vault'],
            control: {
              type: 'dropdown',
              key: 'syncMode',
              options: {
                entire_vault: 'Entire Vault',
                selective: 'Selective Shared Folders',
              },
            },
          },
          {
            name: 'Shared Folders',
            desc: 'Comma-separated list of folder paths to synchronize (e.g. Shared, Team/Notes, Work)',
            aliases: ['folders', 'selective sync'],
            visible: () => this.plugin.settings.syncMode === 'selective',
            control: {
              type: 'textarea',
              key: 'sharedFoldersText',
              placeholder: 'Shared, Projects/Collab',
            },
          },
          {
            name: 'Sync Attachments',
            desc: 'Automatically synchronize images and media assets',
            aliases: ['attachments', 'images', 'media', 'files'],
            control: {
              type: 'toggle',
              key: 'syncAttachments',
            },
          },
          {
            name: 'Show Live Remote Cursors',
            desc: 'Display real-time cursor positions and collaborator tags in CodeMirror 6',
            aliases: ['cursors', 'awareness', 'presence'],
            control: {
              type: 'toggle',
              key: 'enableLiveCursors',
            },
          },
          {
            name: 'Auto-connect on Startup',
            desc: 'Automatically connect to the relay server when Obsidian launches',
            aliases: ['autoconnect', 'startup'],
            control: {
              type: 'toggle',
              key: 'autoConnect',
            },
          },
        ],
      },
      {
        type: 'group',
        id: 'kurotsuki-push',
        heading: '⚡ Vault Push & Cloud Sync',
        items: [
          {
            name: 'Push Entire Vault to Server',
            desc: 'Upload and synchronize all local notes, folders, and media assets to your Kurotsuki Relay server right now.',
            aliases: ['push', 'upload', 'force sync'],
            render: (setting: Setting) => {
              setting.addButton((btn) =>
                btn
                  .setButtonText('📤 Push Entire Vault Now')
                  .setCta()
                  .onClick(async () => {
                    if (this.plugin.wsClient.getStatus() !== 'connected') {
                      new Notice("⚠️ Le serveur relais n'est pas connecté. Veuillez vous connecter d'abord.");
                      return;
                    }
                    btn.setDisabled(true);
                    btn.setButtonText('Pushing...');
                    const notice = new Notice('⏳ Poussement du coffre vers le serveur relais...', 0);
                    try {
                      const res = await this.plugin.syncEngine.pushEntireVault((cur, tot, p) => {
                        notice.setMessage(`⏳ Synchronisation (${cur}/${tot}) :\n${p.split('/').pop()}`);
                      });
                      notice.hide();
                      new Notice(
                        `✅ Coffre envoyé avec succès ! (${res.success} fichiers synchronisés, ${res.failed} erreurs)`,
                        6000
                      );
                    } catch (err: unknown) {
                      notice.hide();
                      const msg = err instanceof Error ? err.message : String(err);
                      new Notice(`❌ Erreur : ${msg}`);
                    } finally {
                      btn.setDisabled(false);
                      btn.setButtonText('📤 Push Entire Vault Now');
                    }
                  })
              );
            },
          },
        ],
      },
    ];
  }
}
