import {
    App,
    Notice,
    TFile
} from 'obsidian';
import { v4 as uuidv4 } from 'uuid';
import { VaultClient } from '../network/vault-client';
import { NetworkNote } from '../types';

export async function syncCurrentNote(
    app: App,
    vaultClient: VaultClient | null
): Promise<void> {
    if (!vaultClient) {
        new Notice('Vault not initialized');
        return;
    }
    
    const activeFile = app.workspace.getActiveFile();

    if (!activeFile) {
        new Notice('No active file');
        return;
    }
    
    try {
        const note = await fileToNetworkNote(activeFile);
        const result = await vaultClient.syncNote(note);
        
        new Notice(
            `Note synced to ${result.syncedToVaults.length} vault(s)`
        );
    } catch (error) {
        console.error('Failed to sync note:', error);
        new Notice('Failed to sync note');
    }
}

/**
 * Convert TFile to NetworkNote
 */
async function fileToNetworkNote(file: TFile): Promise<NetworkNote> {
    const content = await this.app.vault.read(file);
    const vaultId = this.vaultClient?.getVaultId();
    
    if (!vaultId) {
        throw new Error('Vault not registered');
    }
    
    return {
        id: uuidv4(),
        vaultId,
        moduleId: 'default', // TODO: Determine from file location
        typeName: 'note',    // TODO: Determine from file type
        title: file.basename,
        content,
        metadata: {
            filePath: file.path
        },
        syncInfo: {
            version: 1,
            syncStatus: 'local-only',
            syncedToVaults: []
        },
        createdAt: new Date(file.stat.ctime).toISOString(),
        updatedAt: new Date(file.stat.mtime).toISOString()
    };
}