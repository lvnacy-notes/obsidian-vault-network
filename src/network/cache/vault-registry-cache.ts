/**
 * ============================================================================
 * VAULT REGISTRY CACHE
 * ============================================================================
 * 
 * Provides persistent storage for the peer registry. Saves peer list to disk
 * so discovered peers survive vault restarts.
 * 
 * DUAL ACCESS PATTERNS:
 * 1. Bulk operations (save/load entire registry) - Original design
 * 2. Individual entry access (get/set/delete) - For CacheArchive
 * 
 * ROLE IN SYSTEM:
 * Without cache, peers must be rediscovered on every startup (30-60s delay).
 * With cache, peers are immediately available from previous session.
 * Also serves as a simple key-value store for CacheArchive fallback.
 * 
 * CACHE STRATEGY:
 * 1. On discovery startup: Load cached peers from disk
 * 2. Every 2 minutes: Save current peer registry to disk
 * 3. On discovery shutdown: Final save to disk
 * 4. Next startup: Peers immediately available from cache
 * 5. Cache validated by network ID (reject mismatched network)
 * 
 * CACHE INVALIDATION:
 * - Cache age tracked via lastUpdated timestamp
 * - Cache considered stale after 5 minutes (configurable)
 * - Stale cache still loaded but peers re-verified
 * - Network ID mismatch causes cache rejection
 * 
 * STORAGE FORMAT:
 * ```json
 * {
 *   "networkId": "uuid-1234",
 *   "localVaultId": "vault-abc",
 *   "peers": [
 *     {
 *       "vaultId": "vault-xyz",
 *       "vaultName": "Work Vault",
 *       "endpoint": "http://192.168.1.100:27124",
 *       "modules": [...],
 *       "discoveredVia": "local-broadcast",
 *       ...
 *     }
 *   ],
 *   "lastUpdated": "2025-01-24T12:00:00Z"
 * }
 * ```
 * 
 * DEPENDENCIES:
 * - Storage interface (Obsidian vault adapter)
 * - Network ID (to validate cache)
 * 
 * USAGE:
 * ```typescript
 * const cache = new VaultRegistryCache(networkId, storage);
 * 
 * // Load on startup
 * const cached = await cache.load();
 * if (cached) {
 *     // Restore peers to registry
 *     for (const peer of cached.peers) {
 *         registry.addOrUpdatePeer(peer, ...);
 *     }
 * }
 * 
 * // Save periodically (every 2 min)
 * await cache.save(localVaultId, peers);
 * 
 * // Check cache age
 * const age = await cache.getCacheAge();
 * const isStale = await cache.isStale();
 * 
 * // Clear cache
 * await cache.clear();
 * ```
 * 
 * @module vault-registry-cache
 * @category Network/Cache
 */

import {
	PeerRegistryEntry,
	Storage,
	VaultInfo,
	VaultRegistryCacheData
} from '../../types';

export class VaultRegistryCache {
	private cacheKey: string;
	private memoryCache: Map<string, VaultInfo> = new Map();	// In-memory cache for fast access
	private cacheLoaded: boolean = false;
	
	constructor(
		private networkId: string,
		private storage: Storage
	) {
		this.cacheKey = `vault:registry:${ networkId }`;
	}

	// ========================================================================
	// BULK OPERATIONS (Original Design)
	// ========================================================================
	
	/**
	 * Save registry to cache
	 */
	async save(localVaultId: string, peers: PeerRegistryEntry[]): Promise<void> {
		try {
			const cacheData: VaultRegistryCacheData = {
				networkId: this.networkId,
				localVaultId,
				peers,
				lastUpdated: new Date().toISOString()
			};
			
			const serialized = JSON.stringify(cacheData);
			await this.storage.setItem(this.cacheKey, serialized);
			
			console.log(`Saved ${peers.length} peers to cache`);
		} catch (error) {
			console.error('Failed to save vault registry cache:', error);
		}
	}
	
	async load(): Promise<VaultRegistryCacheData | null> {
		try {
			const cached = await this.storage.getItem(this.cacheKey);
			
			if (!cached) {
				return null;
			}
			
			const cacheData = JSON.parse(cached) as VaultRegistryCacheData;
			
			// Validate cache data
			if (cacheData.networkId !== this.networkId) {
				console.warn('Cache network ID mismatch, ignoring cache');
				return null;
			}
			
			console.log(`Loaded ${cacheData.peers.length} peers from cache`);
			return cacheData;
			
		} catch (error) {
			console.error('Failed to load vault registry cache:', error);
			return null;
		}
	}
	
	async clear(): Promise<void> {
		try {
			await this.storage.removeItem(this.cacheKey);
			console.log('Vault registry cache cleared');
		} catch (error) {
			console.error('Failed to clear cache:', error);
		}
	}

	async getCacheAge(): Promise<number | null> {
		const cached = await this.load();
		
		if (!cached) {
			return null;
		}
		
		const lastUpdated = new Date(cached.lastUpdated).getTime();
		const now = Date.now();
		
		return now - lastUpdated;
	}

	async isStale(maxAgeMs: number = 300000): Promise<boolean> {
		const age = await this.getCacheAge();
		
		if (age === null) {
			return true; // No cache = stale
		}
		
		return age > maxAgeMs;
	}

	// ========================================================================
	// INDIVIDUAL ENTRY OPERATIONS (For CacheArchive)
	// ========================================================================
	
	/**
	 * Get a single vault by ID
	 * Uses in-memory cache for fast access
	 */
	get(vaultId: string): VaultInfo | null {
		// Lazy load cache on first access
		if (!this.cacheLoaded) {
			// Note: This is synchronous, so we can't await load()
			// The cache should be loaded during initialization
			console.warn('⚠️ Cache not loaded, call await cache.load() first');
			return null;
		}
		
		return this.memoryCache.get(vaultId) ?? null;
	}
	
	/**
	 * Set a single vault entry
	 * Updates both memory cache and persists to disk
	 */
	async set(vaultId: string, vaultInfo: VaultInfo): Promise<void> {
		// Ensure cache is loaded
		if (!this.cacheLoaded) {
			await this.load();
		}
		
		// Update memory cache
		this.memoryCache.set(vaultId, vaultInfo);
		
		// Persist to disk
		await this.persistMemoryCache();
		
		console.log(`💾 Set vault ${vaultId} in cache`);
	}
	
	/**
	 * Delete a single vault entry
	 * Removes from both memory cache and disk
	 */
	async delete(vaultId: string): Promise<boolean> {
		// Ensure cache is loaded
		if (!this.cacheLoaded) {
			await this.load();
		}
		
		const existed = this.memoryCache.delete(vaultId);
		
		if (existed) {
			// Persist to disk
			await this.persistMemoryCache();
			console.log(`🗑️ Deleted vault ${vaultId} from cache`);
		}
		
		return existed;
	}
	
	/**
	 * Check if vault exists in cache
	 */
	has(vaultId: string): boolean {
		if (!this.cacheLoaded) {
			console.warn('⚠️ Cache not loaded, call await cache.load() first');
			return false;
		}
		
		return this.memoryCache.has(vaultId);
	}
	
	/**
	 * Get all cached vault IDs
	 */
	keys(): string[] {
		if (!this.cacheLoaded) {
			console.warn('⚠️ Cache not loaded, call await cache.load() first');
			return [];
		}
		
		return Array.from(this.memoryCache.keys());
	}
	
	/**
	 * Get all cached vaults
	 */
	values(): VaultInfo[] {
		if (!this.cacheLoaded) {
			console.warn('⚠️ Cache not loaded, call await cache.load() first');
			return [];
		}
		
		return Array.from(this.memoryCache.values());
	}
	
	/**
	 * Get cache size
	 */
	size(): number {
		return this.memoryCache.size;
	}
	
	/**
	 * ========================================================================
	 * PRIVATE HELPERS
	 * ========================================================================
	 */
	
	/**
	 * Persist current memory cache to disk
	 * Used by set() and delete() operations
	 */
	private async persistMemoryCache(): Promise<void> {
		try {
			const peers = Array.from(this.memoryCache.values()).map(vault => 
				this.vaultInfoToPeer(vault)
			);
			
			const cacheData: VaultRegistryCacheData = {
				networkId: this.networkId,
				localVaultId: '', // Not available in individual operations
				peers,
				lastUpdated: new Date().toISOString()
			};
			
			const serialized = JSON.stringify(cacheData);
			await this.storage.setItem(this.cacheKey, serialized);
			
		} catch (error) {
			console.error('Failed to persist memory cache:', error);
		}
	}
	
	/**
	 * Convert PeerRegistryEntry to VaultInfo
	 * 
	 * Maps discovery peer format to vault information format
	 */
	private peerToVaultInfo(peer: PeerRegistryEntry): VaultInfo {
		return {
			vaultId: peer.vaultId,
			vaultName: peer.vaultName,
			networkId: peer.networkId,
			endpoint: peer.endpoint,
			modules: peer.modules,
			capabilities: {
				canSync: true,                          // Assume true if in registry
				canRelay: false,                        // Unknown from peer entry
				canCreateTypes: false,                  // Unknown from peer entry
				supportedProtocols: ['http'],           // Default to HTTP
				maxNoteSize: 10 * 1024 * 1024          // Default 10MB
			},
			status: {
				online: peer.isOnline,
				lastSeen: peer.lastSeen,
				discoveredVia: peer.discoveredVia,
				connectivity: peer.connectivity,
				syncStatus: 'idle'                      // Default to idle
			},
			metadata: {
				obsidianVersion: '0.0.0',               // Unknown from peer entry
				pluginVersion: '2.0.0',                 // Unknown from peer entry
				platform: 'unknown',                    // Unknown from peer entry
				registeredAt: peer.firstSeen,           // Use first seen as registration
				tags: []                                // No tags in peer entry
			}
		};
	}
	
	/**
	 * Convert VaultInfo to PeerRegistryEntry
	 * 
	 * Maps vault information format to discovery peer format
	 */
	private vaultInfoToPeer(vault: VaultInfo): PeerRegistryEntry {
		return {
			vaultId: vault.vaultId,
			vaultName: vault.vaultName,
			networkId: vault.networkId,
			endpoint: vault.endpoint ?? '',             // Default to empty if undefined
			modules: vault.modules,
			discoveredVia: vault.status.discoveredVia,
			discoveredFrom: undefined,                  // Not tracked in VaultInfo
			connectivity: vault.status.connectivity,
			firstSeen: vault.metadata.registeredAt,     // Use registration as first seen
			lastSeen: vault.status.lastSeen,
			lastHeartbeat: vault.status.lastSeen,       // Assume lastSeen = lastHeartbeat
			isOnline: vault.status.online
		};
	}
}