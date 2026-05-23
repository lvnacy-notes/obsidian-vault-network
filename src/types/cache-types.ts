/**
 * ============================================================================
 * CACHE TYPES
 * ============================================================================
 * 
 * Type definitions for cache and storage systems.
 * 
 * IMPORTANT: This file contains TYPE DEFINITIONS only, not implementations.
 * 
 * Index of exports:
 * - CacheRecord         - Type for cached vault info
 * - StorageAdapter      - Interface for general data persistence
 * - VaultRegistryCacheData - Type for peer registry cache structure
 * 
 * @module types/cache-types
 * @category Types
 */

import { PeerRegistryEntry } from './discovery-types';
import { NetworkNote } from './note-types';
import { VaultInfo } from './vault-types';

/**
 * Internal cache record wrapping VaultInfo
 */
export interface CacheRecord {
	vaultInfo: VaultInfo;      // ← Changed from 'performer'
	asNote: NetworkNote;       // ← Changed from 'asRecord'
	createdAt: Date;
}

/**
 * Storage interface for general cache and data persistence
 * 
 * PURPOSE:
 * Provides a standard interface for reading/writing persistent data to disk.
 * This is for NON-SENSITIVE data like peer cache, module registry, etc.
 * 
 * IMPLEMENTATION:
 * - Implemented by: archive/create-storage.ts → createStorage()
 * - Storage location: .obsidian/plugins/vault-network/*.json
 * - Format: Plain JSON files (NOT encrypted)
 * - Platform: Uses Obsidian's vault.adapter API
 * 
 * USED BY:
 * - VaultClient (main storage for cache/persistence)
 * - VaultDiscoveryCoordinator (peer registry cache)
 * - ModuleRegistryService (module persistence)
 * - VaultRegistryCache (peer cache operations)
 * - InMemoryArchive (note cache, if persistence enabled)
 * 
 * DO NOT USE FOR:
 * - Encryption keys (use SecureStoreManager instead)
 * - API tokens (use SecureStoreManager instead)
 * - Passwords (use SecureStoreManager instead)
 * - Any sensitive credentials (use SecureStoreManager instead)
 * 
 * EXAMPLE USAGE:
 * ```typescript
 * import { createStorage } from './archive';
 * 
 * const storage = createStorage(app);
 * 
 * // Save peer cache
 * await storage.setItem('peer-cache', JSON.stringify(peers));
 * 
 * // Load peer cache
 * const cached = await storage.getItem('peer-cache');
 * const peers = cached ? JSON.parse(cached) : [];
 * 
 * // Remove cache
 * await storage.removeItem('peer-cache');
 * ```
 * 
 * FILES CREATED:
 * - .obsidian/plugins/vault-network/peer-cache.json
 * - .obsidian/plugins/vault-network/modules.json
 * - .obsidian/plugins/vault-network/vault:registry:network-id.json
 * - .obsidian/plugins/vault-network/vault:notes:network-id.json
 */
export interface StorageAdapter {
    getItem(key: string): Promise<string | null>;
    setItem(key: string, value: string): Promise<void>;
    removeItem(key: string): Promise<void>;
}

export interface VaultRegistryCacheData {
	networkId: string;
	localVaultId: string;
	peers: PeerRegistryEntry[];
	lastUpdated: string;
}