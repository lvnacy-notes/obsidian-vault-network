import {
	App,
	Notice
} from 'obsidian';
import type { VaultClient } from '../network/vault-client';

export async function registerVault(
	app: App,
	vaultClient: VaultClient | null
): Promise<void> {
	if (!vaultClient) {
		new Notice('Initialize network first');
		return;
	}
	
	if (vaultClient.isRegistered()) {
		new Notice('Vault already registered');
		return;
	}
	
	try {
		const vaultName = app.vault.getName();
		const vaultId = await vaultClient.registerVault(vaultName);
		
		new Notice(`Vault registered: ${ vaultName } (${ vaultId })`);
	} catch (error) {
		console.error('Failed to register vault:', error);
		new Notice('Failed to register vault');
	}
}