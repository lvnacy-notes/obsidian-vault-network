/**
 * ============================================================================
 * NOTE SYNC SERVICE
 * ============================================================================
 * 
 * Handles synchronization of notes between vaults. Pushes notes to peers with
 * matching module types and pulls notes from the network.
 * 
 * ROLE IN SYSTEM:
 * This is the core data synchronization engine. Takes notes from local modules
 * and distributes them to remote vaults, and retrieves notes from remote vaults.
 * 
 * RESPONSIBILITIES:
 * 1. Push Operations - Send note to all vaults with matching type
 * 2. Pull Operations - Retrieve notes from network by type
 * 3. Broadcast - Send note to specific vaults
 * 4. Deduplication - Prevent duplicate notes (by ID)
 * 5. Error Handling - Graceful failure for offline vaults
 * 
 * SYNC FLOW (Push):
 * 1. Receive note from local module
 * 2. Validate note has required fields
 * 3. Query discovery for vaults with matching type
 * 4. Filter to vaults with sync capability
 * 5. HTTP POST note to each vault's endpoint
 * 6. Collect results (success/failure per vault)
 * 7. Return sync result with statistics
 * 
 * SYNC FLOW (Pull):
 * 1. Query discovery for vaults with matching type
 * 2. HTTP GET notes from each vault's endpoint
 * 3. Merge notes from all vaults
 * 4. Deduplicate by note ID
 * 5. Sort by timestamp
 * 6. Return combined note list
 * 
 * DEDUPLICATION:
 * Notes are deduplicated by ID. If same note ID appears from multiple vaults,
 * the version with the latest updatedAt timestamp is kept.
 * 
 * ERROR HANDLING:
 * - Individual vault failures don't stop the sync
 * - Failed syncs recorded in result
 * - Offline vaults skipped gracefully
 * - Network errors logged but don't throw
 * 
 * DEPENDENCIES:
 * - VaultDiscoveryCoordinator - Find peers by type
 * - ArchiveInterface - Local storage of notes
 * - httpFetch - Network requests
 * 
 * USAGE:
 * ```typescript
 * const syncService = new NoteSyncService(
 *     discoveryCoordinator,
 *     archive,
 *     httpFetch,
 *     localVaultId
 * );
 * 
 * // Push note to network
 * const result = await syncService.pushToType(note);
 * console.log(`Synced to ${result.syncedToVaults.length} vaults`);
 * 
 * // Pull notes from network
 * const notes = await syncService.pullFromType(
 *     'changelog',
 *     '2025-01-01T00:00:00Z' // since timestamp
 * );
 * ```
 * 
 * @module note-sync-service
 * @category Network/Services
 */

import { VaultDiscoveryCoordinator } from '../discovery/vault-discovery-coordinator';
import {
	ArchiveBase,
	HTTPFetch,
	NetworkNote,
	SyncResult,
	SyncFailure
} from '../../types';

export class NoteSyncService {
	constructor(
		private discoveryCoordinator: VaultDiscoveryCoordinator,
		private archive: ArchiveBase,
		private httpFetch: HTTPFetch,
		private localVaultId: string
	) {}
	
	/**
	 * Push note to all vaults with matching type
	 */
	async pushToType(note: NetworkNote): Promise<SyncResult> {
		
		// Validate note
		this.validateNote(note);
		
		// Store locally first
		await this.archive.create(note);
		
		// Find target vaults
		const peers = this.discoveryCoordinator.getPeersByType(note.typeName);
		
		// Filter to online peers with sync capability
		const targets = peers.filter(peer => {
			// Don't sync to ourselves
			if (peer.vaultId === this.localVaultId) {
				return false;
			}
			
			// Must be online
			if (!peer.isOnline) {
				return false;
			}
			
			// Must have module with sync capability
			const hasSync = peer.modules.some(m =>
				m.typeName === note.typeName &&
				m.capabilities.canSync === true
			);
			
			return hasSync;
		});
		
		// Broadcast to targets
		const syncedTo: string[] = [];
		const failed: SyncFailure[] = [];
		
		for (const peer of targets) {
			try {
				await this.sendNoteToPeer(peer.endpoint, note);
				syncedTo.push(peer.vaultId);
			} catch (error) {
				failed.push({
					vaultId: peer.vaultId,
					vaultName: peer.vaultName,
					reason: error instanceof Error ? error.message : 'Unknown error',
					retryable: this.isRetryableError(error)
				});
			}
		}
		
		// Update note sync info
		await this.archive.update(note.id, {
			syncInfo: {
				...note.syncInfo,
				syncStatus: failed.length === 0 ? 'synced' : 'error',
				lastSyncedAt: new Date().toISOString(),
				syncedToVaults: syncedTo
			}
		});
		
		return {
			noteId: note.id,
			success: failed.length === 0,
			syncedToVaults: syncedTo,
			failedVaults: failed,
			conflicts: [],
			timestamp: new Date().toISOString()
		};
	}
	
	/**
	 * Push note to specific vault
	 */
	async pushToVault(
		vaultId: string,
		note: NetworkNote
	): Promise<void> {
		const peer = this.discoveryCoordinator.getPeer(vaultId);
		
		if (!peer) {
			throw new Error(`Vault ${vaultId} not found`);
		}
		
		if (!peer.isOnline) {
			throw new Error(`Vault ${vaultId} is offline`);
		}
		
		await this.sendNoteToPeer(peer.endpoint, note);
	}
	
	/**
	 * Pull notes from all vaults with matching type
	 */
	async pullFromType(
		typeName: string,
		since?: string
	): Promise<NetworkNote[]> {
		const peers = this.discoveryCoordinator.getPeersByType(typeName);
		
		// Filter to online peers
		const onlinePeers = peers.filter(peer =>
			peer.vaultId !== this.localVaultId && peer.isOnline
		);
		
		// Fetch notes from each peer
		const notesPerPeer = await Promise.allSettled(
			onlinePeers.map(peer =>
				this.fetchNotesFromPeer(peer.endpoint, typeName, since)
			)
		);
		
		// Collect successful results
		const allNotes: NetworkNote[] = [];
		
		for (const result of notesPerPeer) {
			if (result.status === 'fulfilled') {
				allNotes.push(...result.value);
			} else {
				console.error('Failed to fetch notes from peer:', result.reason);
			}
		}
		
		// Deduplicate by note ID (keep latest version)
		const deduped = this.deduplicateNotes(allNotes);
		
		// Sort by creation date
		deduped.sort((a, b) =>
			a.createdAt.localeCompare(b.createdAt)
		);
		
		return deduped;
	}
	
	/**
	 * Pull notes from specific vault
	 */
	async pullFromVault(
		vaultId: string,
		typeName: string,
		since?: string
	): Promise<NetworkNote[]> {
		const peer = this.discoveryCoordinator.getPeer(vaultId);
		
		if (!peer) {
			throw new Error(`Vault ${vaultId} not found`);
		}
		
		if (!peer.isOnline) {
			throw new Error(`Vault ${vaultId} is offline`);
		}
		
		return await this.fetchNotesFromPeer(peer.endpoint, typeName, since);
	}
	
	/**
	 * Send note to peer endpoint
	 */
	private async sendNoteToPeer(
		endpoint: string,
		note: NetworkNote
	): Promise<void> {
		const response = await this.httpFetch(
			endpoint,
			'/api/notes',
			{
				method: 'POST',
				headers: {
					'Content-Type': 'application/json'
				},
				body: JSON.stringify(note)
			}
		);
		
		if (response.status !== 'success') {
			throw new Error(response.error ?? 'Failed to send note');
		}
	}
	
	/**
	 * Fetch notes from peer endpoint
	 */
	private async fetchNotesFromPeer(
		endpoint: string,
		typeName: string,
		since?: string
	): Promise<NetworkNote[]> {
		const queryParams = new URLSearchParams({
			typeName
		});
		
		if (since) {
			queryParams.set('since', since);
		}
		
		const response = await this.httpFetch(
			endpoint,
			`/api/notes?${queryParams.toString()}`
		);
		
		if (response.status !== 'success') {
			throw new Error(response.error ?? 'Failed to fetch notes');
		}
		
		return response.data as NetworkNote[];
	}
	
	/**
	 * Deduplicate notes by ID, keeping latest version
	 */
	private deduplicateNotes(notes: NetworkNote[]): NetworkNote[] {
		const noteMap = new Map<string, NetworkNote>();
		
		for (const note of notes) {
			const existing = noteMap.get(note.id);
			
			if (!existing) {
				noteMap.set(note.id, note);
			} else {
				// Keep the one with latest updatedAt
				if (note.updatedAt > existing.updatedAt) {
					noteMap.set(note.id, note);
				}
			}
		}
		
		return Array.from(noteMap.values());
	}
	
	/**
	 * Validate note has required fields
	 */
	private validateNote(note: NetworkNote): void {
		if (!note.id) {
			throw new Error('Note missing ID');
		}
		
		if (!note.vaultId) {
			throw new Error('Note missing vaultId');
		}
		
		if (!note.moduleId) {
			throw new Error('Note missing moduleId');
		}
		
		if (!note.typeName) {
			throw new Error('Note missing typeName');
		}
		
		if (!note.content) {
			throw new Error('Note missing content');
		}
	}
	
	/**
	 * Check if error is retryable
	 */
	private isRetryableError(error: unknown): boolean {
		if (error instanceof Error) {
			const message = error.message.toLowerCase();
			
			// Network errors are retryable
			if (message.includes('timeout') ||
				message.includes('network') ||
				message.includes('econnrefused')) {
				return true;
			}
			
			// Offline is retryable
			if (message.includes('offline')) {
				return true;
			}
		}
		
		return false;
	}
}