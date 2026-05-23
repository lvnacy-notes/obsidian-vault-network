/**
 * ============================================================================
 * STORAGE ADAPTER IMPLEMENTATION
 * ============================================================================
 * 
 * Provides the concrete implementation of the StorageAdapter interface.
 * 
 * PURPOSE:
 * Creates a storage adapter that persists data to the Obsidian vault filesystem
 * as JSON files. This is for general cache and persistence, NOT for sensitive
 * credentials (use SecureStoreManager for that).
 * 
 * STORAGE LOCATION:
 * - Base path: .obsidian/plugins/vault-network/
 * - File format: {key}.json
 * - Example files:
 *   • peer-cache.json
 *   • modules.json
 *   • vault:registry:network-id.json
 *   • vault:notes:network-id.json
 * 
 * ARCHITECTURE:
 * 
 *   ┌──────────────────────────────────────────────┐
 *   │  StorageAdapter Interface (types)            │
 *   │  - getItem(key): Promise<string | null>      │
 *   │  - setItem(key, value): Promise<void>        │
 *   │  - removeItem(key): Promise<void>            │
 *   └──────────────────┬───────────────────────────┘
 *                      │
 *                      │ implements
 *                      │
 *   ┌──────────────────▼───────────────────────────┐
 *   │  createStorage() Implementation (this file)  │
 *   │  - Returns object implementing interface     │
 *   │  - Uses Obsidian vault.adapter API           │
 *   │  - Reads/writes JSON files                   │
 *   └──────────────────┬───────────────────────────┘
 *                      │
 *                      │ uses
 *                      │
 *   ┌──────────────────▼───────────────────────────┐
 *   │  Obsidian Vault Adapter                      │
 *   │  - app.vault.adapter.read(path)              │
 *   │  - app.vault.adapter.write(path, content)    │
 *   │  - app.vault.adapter.remove(path)            │
 *   └──────────────────────────────────────────────┘
 * 
 * USED BY:
 * - VaultClient (passed as constructor dependency)
 * - VaultDiscoveryCoordinator (peer registry persistence)
 * - ModuleRegistryService (module list persistence)
 * - VaultRegistryCache (peer cache operations)
 * - InMemoryArchive (note cache, if enabled)
 * 
 * USAGE IN MAIN.TS:
 * ```typescript
 * import { createStorage } from './archive';
 * 
 * async onload() {
 *   // Create storage adapter
 *   const storage = createStorage(this.app);
 *   
 *   // Pass to VaultClient
 *   const client = new VaultClient({
 *     storage,  // ← Used for cache/persistence
 *     // ... other deps
 *   });
 * }
 * ```
 * 
 * USAGE IN COMPONENTS:
 * ```typescript
 * // In VaultRegistryCache
 * constructor(
 *   private networkId: string,
 *   private storage: StorageAdapter  // ← Injected dependency
 * ) {}
 * 
 * async save(peers: PeerRegistryEntry[]) {
 *   const key = `vault:registry:${this.networkId}`;
 *   await this.storage.setItem(key, JSON.stringify(peers));
 *   // Writes to: .obsidian/plugins/vault-network/vault:registry:network-id.json
 * }
 * 
 * async load() {
 *   const key = `vault:registry:${this.networkId}`;
 *   const data = await this.storage.getItem(key);
 *   // Reads from: .obsidian/plugins/vault-network/vault:registry:network-id.json
 *   return data ? JSON.parse(data) : null;
 * }
 * ```
 * 
 * SECURITY NOTES:
 * ⚠️  Data stored via this adapter is NOT encrypted
 * ⚠️  Files are plain JSON visible in the vault
 * ⚠️  DO NOT store sensitive data here (keys, tokens, passwords)
 * ✅  Use SecureStoreManager for sensitive credentials
 * 
 * ERROR HANDLING:
 * - getItem: Returns null if file doesn't exist (normal behavior)
 * - setItem: Throws if write fails (disk full, permissions)
 * - removeItem: Silent success if file doesn't exist (idempotent)
 * 
 * PLATFORM COMPATIBILITY:
 * ✅ Desktop (Windows, macOS, Linux)
 * ✅ Mobile (iOS, Android)
 * ✅ All platforms using Obsidian's vault adapter
 * 
 * @module archive/storage
 * @category Storage
 */

import { App, normalizePath } from 'obsidian';
import type { StorageAdapter } from '../types';

/**
 * Obsidian vault-based storage adapter
 * 
 * Stores data as JSON files in the plugin directory:
 * .obsidian/plugins/vault-network/{key}.json
 */
class ObsidianStorageAdapter implements StorageAdapter {
	private basePath: string;
	
	constructor(private app: App) {
		// Store in plugin config directory
		this.basePath = normalizePath(
			`${app.vault.configDir}/plugins/vault-network`
		);
	}
	
	/**
	 * Initialize storage (create directory if needed)
	 */
	async initialize(): Promise<void> {
		try {
			// Check if directory exists
			const exists = await this.app.vault.adapter.exists(this.basePath);
			
			if (!exists) {
				// Create directory
				await this.app.vault.adapter.mkdir(this.basePath);
				console.log(`📁 Created storage directory: ${this.basePath}`);
			}
		} catch (error) {
			console.error('Failed to initialize storage:', error);
			throw error;
		}
	}
	
	/**
	 * Get item from storage
	 */
	async getItem(key: string): Promise<string | null> {
		const filePath = this.getFilePath(key);
		
		try {
			// Check if file exists
			const exists = await this.app.vault.adapter.exists(filePath);
			if (!exists) {
				return null;
			}
			
			// Read file
			const content = await this.app.vault.adapter.read(filePath);
			return content;
		} catch (error) {
			console.error(`Failed to read ${filePath}:`, error);
			return null;
		}
	}
	
	/**
	 * Set item in storage
	 */
	async setItem(key: string, value: string): Promise<void> {
		const filePath = this.getFilePath(key);
		
		try {
			// Ensure directory exists
			await this.ensureDirectory();
			
			// Write file
			await this.app.vault.adapter.write(filePath, value);
		} catch (error) {
			console.error(`Failed to write ${filePath}:`, error);
			throw error;
		}
	}
	
	/**
	 * Remove item from storage
	 */
	async removeItem(key: string): Promise<void> {
		const filePath = this.getFilePath(key);
		
		try {
			// Check if file exists
			const exists = await this.app.vault.adapter.exists(filePath);
			if (!exists) {
				return; // Already gone
			}
			
			// Delete file
			await this.app.vault.adapter.remove(filePath);
		} catch (error) {
			console.error(`Failed to remove ${filePath}:`, error);
			throw error;
		}
	}
	
	/**
	 * List all keys in storage
	 */
	async listKeys(): Promise<string[]> {
		try {
			const exists = await this.app.vault.adapter.exists(this.basePath);
			if (!exists) {
				return [];
			}
			
			// List all files in directory
			const files = await this.app.vault.adapter.list(this.basePath);
			
			// Extract keys from filenames (remove .json extension)
			return files.files
				.filter(f => f.endsWith('.json'))
				.map(f => {
					const name = f.split('/').pop() || '';
					return name.replace('.json', '');
				});
		} catch (error) {
			console.error('Failed to list keys:', error);
			return [];
		}
	}
	
	/**
	 * Clear all items from storage
	 */
	async clear(): Promise<void> {
		try {
			const keys = await this.listKeys();
			
			// Delete each file
			await Promise.all(
				keys.map(key => this.removeItem(key))
			);
			
			console.log(`🧹 Cleared ${keys.length} items from storage`);
		} catch (error) {
			console.error('Failed to clear storage:', error);
			throw error;
		}
	}
	
	/**
	 * Get full file path for a key
	 */
	private getFilePath(key: string): string {
		// Sanitize key (replace invalid characters)
		const sanitizedKey = key.replace(/[^a-zA-Z0-9-_:]/g, '_');
		return normalizePath(`${this.basePath}/${sanitizedKey}.json`);
	}
	
	/**
	 * Ensure base directory exists
	 */
	private async ensureDirectory(): Promise<void> {
		const exists = await this.app.vault.adapter.exists(this.basePath);
		if (!exists) {
			await this.app.vault.adapter.mkdir(this.basePath);
		}
	}
}

/**
 * Create a storage adapter instance
 * 
 * @param app - Obsidian App instance
 * @returns Initialized StorageAdapter
 */
export async function createStorage(app: App): Promise<StorageAdapter> {
	const adapter = new ObsidianStorageAdapter(app);
	await adapter.initialize();
	return adapter;
}

/**
 * Create a namespaced storage adapter
 * Useful for isolating different data stores
 * 
 * @param app - Obsidian App instance
 * @param namespace - Namespace prefix (e.g., 'peers', 'modules')
 * @returns Initialized StorageAdapter with namespace
 */
export async function createNamespacedStorage(
	app: App,
	namespace: string
): Promise<StorageAdapter> {
	const baseAdapter = await createStorage(app);
	
	// Wrap with namespace
	return {
		async getItem(key: string): Promise<string | null> {
			return baseAdapter.getItem(`${namespace}:${key}`);
		},
		
		async setItem(key: string, value: string): Promise<void> {
			return baseAdapter.setItem(`${namespace}:${key}`, value);
		},
		
		async removeItem(key: string): Promise<void> {
			return baseAdapter.removeItem(`${namespace}:${key}`);
		},
	};
}