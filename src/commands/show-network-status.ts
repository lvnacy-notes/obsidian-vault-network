import { Notice } from 'obsidian';
import { VaultClient } from '../network/vault-client';

export function showNetworkStatus(vaultClient: VaultClient | null): void {
    if (!vaultClient) {
        new Notice('Vault not initialized');
        return;
    }
    
    const status = vaultClient.getConnectionStatus();
    const stats = vaultClient.getDiscoveryStats();
    
    const message = [
        `Network Status: ${status.health}`,
        `Connected: ${status.connected ? 'Yes' : 'No'}`,
        `Peers: ${status.peerCount} online, ${stats.totalPeers} total`,
        `Last sync: ${status.lastSync}`
    ].join('\n');
    
    new Notice(message, 5000);
}