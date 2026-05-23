import { Notice } from 'obsidian';
import { VaultClient } from '../network/vault-client';

export async function performFullSync(vaultClient: VaultClient | null): Promise<void> {
    if (!vaultClient) {
        new Notice('Vault not initialized');
        return;
    }
    
    try {
        new Notice('Starting full sync...');
        
        const result = await vaultClient.fullSync();
        
        new Notice(
            `Full sync complete: ${result.syncedNotes}/${result.totalNotes} notes synced`
        );
    } catch (error) {
        console.error('Full sync failed:', error);
        new Notice('Full sync failed');
    }
}