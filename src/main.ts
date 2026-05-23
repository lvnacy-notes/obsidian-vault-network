/**
 * ============================================================================
 * VAULT NETWORK PLUGIN - MAIN ENTRY POINT
 * ============================================================================
 * 
 * Main plugin class that integrates all Vault Network components. Manages
 * plugin lifecycle, settings, commands, and UI elements.
 * 
 * RESPONSIBILITIES:
 * 1. Plugin Lifecycle - Load, initialize, cleanup
 * 2. Settings Management - Load, save, provide defaults
 * 3. VaultClient Creation - Initialize network client
 * 4. API Registration - Register REST endpoints
 * 5. Commands - Register Obsidian commands
 * 6. Status Bar - Show network status
 * 7. Storage - Provide archive implementation
 * 
 * INITIALIZATION FLOW:
 * 1. onload() called by Obsidian
 * 2. Load settings from disk
 * 3. Create storage adapters
 * 4. Create archive (note storage)
 * 5. Initialize VaultClient
 * 6. Create API handlers
 * 7. Register API routes
 * 8. Add commands and UI
 * 9. Start auto-sync if enabled
 * 
 * @module main
 * @category Plugin
 */

import { Plugin } from 'obsidian';
import { VaultClient } from './network/vault-client';
import {
	APIRouter,
	registerAPIRoutes,
	unregisterAPIRoutes
} from './api';
import {
	createStorage,
	InMemoryArchive
} from './archive';
import { VaultNetworkSettings, DEFAULT_SETTINGS } from './settings';
import { VaultNetworkSettingsTab } from './ui/settings-tab';
import { StatusBarItem } from './ui/status-bar';
import {
	performFullSync,
	registerVault,
	showNetworkStatus,
	syncCurrentNote
} from './commands';
import {
	initializeVaultClient
} from './utils/client-utils';
import type {
	ArchiveInterface,
	StorageAdapter
} from './types';

/**
 * Main plugin class
 */
export default class VaultNetworkPlugin extends Plugin {
	settings: VaultNetworkSettings;
	vaultClient: VaultClient | null = null;
	apiRouter: APIRouter | null = null;
	archive: ArchiveInterface;
	storage: StorageAdapter | null = null;
	statusBar: StatusBarItem | null = null;
	
	/**
	 * Plugin load - called when plugin is enabled
	 */
	async onload(): Promise<void> {
		console.log('Loading Vault Network Plugin...');
		
		await this.loadSettings();
		
		// Create storage adapter (for cache/persistence)
		this.storage = await createStorage(this.app);
		console.log('✅ Storage adapter initialized');
		
		// Create archive with persistence
		this.archive = new InMemoryArchive(
			this.storage,
			`vault:notes:${ this.settings.networkId }`,
			this.app.vault.configDir
		);
		
		// Initialize vault client if network is configured
		if (this.settings.networkId) {
			await initializeVaultClient(
				this,
				this.archive,
				this.storage,
				this.settings,
				this.vaultClient
			);
		} else {
			console.log('Network not configured - run setup wizard');
		}
		
		this.addSettingTab(new VaultNetworkSettingsTab(this.app, this));
		
		this.registerCommands();
		
		this.addStatusBar();
		
		await registerAPIRoutes(this.archive, this.settings, this.vaultClient);
		
		console.log('Vault Network Plugin loaded successfully');
	}
	
	/**
	 * Plugin unload - called when plugin is disabled
	 */
	async onunload(): Promise<void> {
		console.log('Unloading Vault Network Plugin...');
		
		// Stop auto-sync
		if (this.vaultClient) {
			this.vaultClient.stopAutoSync();
		}
		
		// Unregister API routes
		await unregisterAPIRoutes();
		
		// Cleanup vault client
		if (this.vaultClient) {
			await this.vaultClient.unregister();
		}
		
		// Remove status bar
		if (this.statusBar) {
			this.statusBar.remove();
		}
		
		console.log('Vault Network Plugin unloaded');
	}

	async loadSettings(): Promise<void> {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}
	
	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}
	
	private registerCommands(): void {
		
		this.addCommand({
			id: 'sync-current-note',
			name: 'Sync current note',
			callback: async () => {
				await syncCurrentNote(this.app, this.vaultClient);
			}
		});
		
		this.addCommand({
			id: 'full-sync',
			name: 'Full sync all modules',
			callback: async () => {
				await performFullSync(this.vaultClient);
			}
		});
		
		this.addCommand({
			id: 'show-network-status',
			name: 'Show network status',
			callback: () => {
				showNetworkStatus(this.vaultClient);
			}
		});
		
		this.addCommand({
			id: 'register-vault',
			name: 'Register vault with network',
			callback: async () => {
				await registerVault(this.app, this.vaultClient);
			}
		});
	}
	
	/**
	 * Add status bar item
	 */
	private addStatusBar(): void {
		const statusBarEl = this.addStatusBarItem();
		this.statusBar = new StatusBarItem(statusBarEl, this.vaultClient);
		
		// Update every 5 seconds
		this.registerInterval(
			window.setInterval(() => {
				if (this.statusBar) {
					this.statusBar.update();
				}
			}, 5000)
		);
	}
}