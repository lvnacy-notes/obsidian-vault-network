/**
 * ============================================================================
 * SETTINGS TAB UI
 * ============================================================================
 * 
 * Settings interface for configuring the Vault Network plugin.
 * 
 * @module ui/settings-tab
 * @category UI
 */

import {
	App,
	Notice,
	PluginSettingTab,
	Setting
} from 'obsidian';
import VaultNetworkPlugin from '../main';
import { v4 as uuidv4 } from 'uuid';

/**
 * Settings tab for Vault Network plugin
 */
export class VaultNetworkSettingsTab extends PluginSettingTab {
	plugin: VaultNetworkPlugin;
	
	constructor(app: App, plugin: VaultNetworkPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}
	
	display(): void {
		const { containerEl } = this;
		
		containerEl.empty();
		new Setting(containerEl).setName('Welcome to the network').setHeading();
		
		// Network configuration section
		this.addNetworkSection(containerEl);
		
		// Discovery section
		this.addDiscoverySection(containerEl);
		
		// Sync section
		this.addSyncSection(containerEl);
		
		// Advanced section
		this.addAdvancedSection(containerEl);
	}
	
	/**
	 * Network configuration section
	 */
	private addNetworkSection(containerEl: HTMLElement): void {
		new Setting(containerEl).setName('Network configuration').setHeading();
		
		// Network ID
		new Setting(containerEl)
			.setName('Network ID')
			.setDesc('Unique identifier for your network')
			.addText(text => text
				.setPlaceholder('Generate or paste network ID')
				.setValue(this.plugin.settings.networkId)
				.onChange(async (value) => {
					this.plugin.settings.networkId = value;
					await this.plugin.saveSettings();
				}))
			.addButton(button => button
				.setButtonText('Generate')
				.onClick(async () => {
					this.plugin.settings.networkId = uuidv4();
					await this.plugin.saveSettings();
					this.display(); // Refresh
				}));
		
		// Network name
		new Setting(containerEl)
			.setName('Network name')
			.setDesc('Human-readable name for your network')
			.addText(text => text
				.setPlaceholder('My network')
				.setValue(this.plugin.settings.networkName)
				.onChange(async (value) => {
					this.plugin.settings.networkName = value;
					await this.plugin.saveSettings();
				}));
		
		// Vault registration status
		if (this.plugin.vaultClient) {
			const isRegistered = this.plugin.vaultClient.isRegistered();
			const vaultName = this.plugin.vaultClient.getVaultName();
			const vaultId = this.plugin.vaultClient.getVaultId();
			
			if (isRegistered) {
				containerEl.createEl('p', {
					text: `✓ Vault registered: ${vaultName} (${vaultId})`,
					cls: 'vault-network-status-success'
				});
			} else {
				containerEl.createEl('p', {
					text: '⚠ Vault not registered',
					cls: 'vault-network-status-warning'
				});
				
				new Setting(containerEl)
					.setName('Register vault')
					.setDesc('Register this vault with the network')
					.addButton(button => button
						.setButtonText('Register')
						.onClick(async () => {
							if (!this.plugin.vaultClient) {
								new Notice('Your vault client is not initialized.');
								throw new Error('VaultClient not initialized');
							}
							await this.plugin.vaultClient.registerVault(vaultName);
							this.display(); // Refresh
						}));
			}
		}
	}
	
	/**
	 * Discovery section
	 */
	private addDiscoverySection(containerEl: HTMLElement): void {
		new Setting(containerEl).setName('Vault discovery').setHeading();
		
		// Local discovery
		new Setting(containerEl)
			.setName('Local discovery')
			.setDesc('Automatically discover vaults on same network')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.localDiscovery)
				.onChange(async (value) => {
					this.plugin.settings.localDiscovery = value;
					await this.plugin.saveSettings();
				}));
		
		// Bridge mode
		new Setting(containerEl)
			.setName('Act as bridge')
			.setDesc('Allow this vault to relay connections (requires public IP)')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.bridgeMode?.actAsBridge ?? false)
				.onChange(async (value) => {
					if (!this.plugin.settings.bridgeMode) {
						this.plugin.settings.bridgeMode = {
							actAsBridge: value,
							relayEnabled: false
						};
					} else {
						this.plugin.settings.bridgeMode.actAsBridge = value;
					}
					await this.plugin.saveSettings();
				}));
		
		// Discovery stats
		if (this.plugin.vaultClient) {
			const stats = this.plugin.vaultClient.getDiscoveryStats();
			
			containerEl.createEl('p', {
				text: `Discovered peers: ${stats.onlinePeers} online, ${stats.totalPeers} total`
			});
		}
	}
	
	/**
	 * Sync section
	 */
	private addSyncSection(containerEl: HTMLElement): void {
		new Setting(containerEl).setName('Sync').setHeading();
		
		// Auto-sync
		new Setting(containerEl)
			.setName('Auto-sync')
			.setDesc('Automatically sync notes periodically')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.autoSync)
				.onChange(async (value) => {
					this.plugin.settings.autoSync = value;
					await this.plugin.saveSettings();
					
					// Start/stop auto-sync
					if (this.plugin.vaultClient) {
						if (value) {
							this.plugin.vaultClient.startAutoSync(
								this.plugin.settings.syncInterval
							);
						} else {
							this.plugin.vaultClient.stopAutoSync();
						}
					}
				}));
		
		// Sync interval
		new Setting(containerEl)
			.setName('Sync interval')
			.setDesc('How often to sync (in seconds)')
			.addText(text => text
				.setPlaceholder('60')
				.setValue(String(this.plugin.settings.syncInterval / 1000))
				.onChange(async (value) => {
					const seconds = parseInt(value) || 60;
					this.plugin.settings.syncInterval = seconds * 1000;
					await this.plugin.saveSettings();
				}));
		
		// Manual sync button
		new Setting(containerEl)
			.setName('Manual sync')
			.setDesc('Sync all modules now')
			.addButton(button => button
				.setButtonText('Sync now')
				.onClick(async () => {
					if (this.plugin.vaultClient) {
						const result = await this.plugin.vaultClient.fullSync();
						new Notice(
							`Sync complete: ${ result.syncedNotes }/${ result.totalNotes } notes synced`
						);
					}
				}));
	}
	
	/**
	 * Advanced section
	 */
	private addAdvancedSection(containerEl: HTMLElement): void {
		new Setting(containerEl).setName('Advanced').setHeading();
		
		// Debug mode
		new Setting(containerEl)
			.setName('Debug mode')
			.setDesc('Enable verbose logging')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.debugMode)
				.onChange(async (value) => {
					this.plugin.settings.debugMode = value;
					await this.plugin.saveSettings();
				}));
		
		// Network info
		if (this.plugin.vaultClient) {
			const status = this.plugin.vaultClient.getConnectionStatus();
			
			containerEl.createDiv('vault-network-info', (div) => {
				new Setting(containerEl).setName('Network status').setHeading();
				div.createEl('p', { text: `Health: ${status.health}` });
				div.createEl('p', { text: `Connected: ${status.connected}` });
				div.createEl('p', { text: `Peers: ${status.peerCount}` });
			});
		}
	}
}