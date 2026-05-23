import {
	Notice,
	Plugin,
	Vault
} from 'obsidian';
import { VaultClient } from '../network/vault-client';
import { httpFetch } from '../network/network-utils/http-fetch';
import { getLocalEndpoint } from '../api';
import type {
	ArchiveInterface,
	NetworkConfig,
	StorageAdapter
} from '../types';
import { VaultNetworkSettings } from '../settings';

export function getPlatform(): string {
	return (this.app as any).isMobile ? 'mobile' : 'desktop';
}

export async function initializeVaultClient(
	plugin: Plugin,
	archive: ArchiveInterface,
	storage: StorageAdapter,
	settings: VaultNetworkSettings,
	vaultClient: VaultClient | null
): Promise<void> {
	try {
		const config = buildNetworkConfig(plugin.app.vault, settings);
		
		vaultClient = new VaultClient(
			config,
			storage,
			httpFetch.bind(plugin),
			archive,
			() => getLocalEndpoint()
		);
		
		await vaultClient.initialize();
		
		// If not registered, show notice
		if (!vaultClient.isRegistered()) {
			new Notice('Vault Network: register your vault in settings');
		} else {
			const vaultName = vaultClient.getVaultName();
			new Notice(`Vault Network: Connected as ${vaultName}`);
			
			// Start auto-sync if enabled
			if (settings.autoSync) {
				vaultClient.startAutoSync(settings.syncInterval);
			}
		}
	} catch (error) {
		console.error('Failed to initialize vault client:', error);
		new Notice('Vault Network: initialization failed');
	}
}

function buildNetworkConfig(
	vault: Vault,
	settings: VaultNetworkSettings
): NetworkConfig {
	return {
		identity: {
			networkId: settings.networkId,
			networkName: settings.networkName || 'My Network',
			createdAt: new Date().toISOString(),
			createdBy: vault.getName()
		},
		discovery: {
			localDiscovery: {
				enabled: settings.localDiscovery,
				multicastAddress: '239.255.42.1',
				port: 6789,
				announceInterval: 30000,
				ttl: 128
			},
			bridgeMode: settings.bridgeMode
		},
		security: {
			requireAuthentication: false,
			encryptionEnabled: false
		},
		sync: {
			autoSync: settings.autoSync,
			syncInterval: settings.syncInterval,
			conflictResolution: 'last-write-wins',
			retryAttempts: 3,
			retryDelayMs: 1000
		}
	};
}