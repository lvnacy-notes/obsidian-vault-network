/**
 * ============================================================================
 * MODULE REGISTRY SERVICE
 * ============================================================================
 * 
 * Manages module registration and storage within a vault. Tracks which modules
 * are registered, their types, and persists state across vault restarts.
 * 
 * ROLE IN SYSTEM:
 * This service is responsible for local module management only. It does not
 * handle network communication - that's handled by VaultClient and discovery.
 * 
 * RESPONSIBILITIES:
 * 1. Module Registration - Register new modules with validation
 * 2. Module Storage - Persist modules to disk
 * 3. Module Queries - Retrieve modules by ID, type, etc.
 * 4. Status Tracking - Track module state and activity
 * 
 * MODULE LIFECYCLE:
 * 1. Registration - Module created with ID, type, capabilities
 * 2. Storage - Saved to vault storage as JSON
 * 3. Active - Module processes notes, syncs with network
 * 4. Unregistration - Module removed from registry
 * 
 * STORAGE FORMAT:
 * ```json
 * {
 *   "module-id-123": {
 *     "moduleId": "module-id-123",
 *     "moduleName": "Personal Changelog",
 *     "typeName": "changelog",
 *     "vaultId": "vault-abc",
 *     "capabilities": {...},
 *     "config": {...},
 *     "status": {...},
 *     "createdAt": "2025-01-24T12:00:00Z",
 *     "updatedAt": "2025-01-24T12:30:00Z"
 *   }
 * }
 * ```
 * 
 * DEPENDENCIES:
 * - Storage interface (file system access)
 * 
 * USAGE:
 * ```typescript
 * const registry = new ModuleRegistryService(storage);
 * 
 * await registry.initialize();
 * 
 * // Register module
 * await registry.registerModule('changelog-1', {
 *     moduleName: 'Personal Changelog',
 *     typeName: 'changelog',
 *     vaultId: 'vault-123'
 * });
 * 
 * // Query modules
 * const all = registry.getAllModules();
 * const module = registry.getModule('changelog-1');
 * const byType = registry.getModulesByType('changelog');
 * 
 * // Unregister
 * await registry.unregisterModule('changelog-1');
 * ```
 * 
 * @module module-registry-service
 * @category Network/Services
 */

import {
	ModuleInfo,
	ModuleRegistrationRequest,
	ModuleCapabilities,
	ModuleConfig,
	ModuleRegistryByID,
	ModuleStatus,
	StorageAdapter
} from '../../types';

export class ModuleRegistryService {
	private modules: Map<string, ModuleInfo> = new Map();
	private readonly STORAGE_KEY = 'vault:modules';
	
	constructor(private storage: StorageAdapter) {}
	
	async initialize(): Promise<void> {
		const stored = await this.storage.getItem(this.STORAGE_KEY);
		
		if (stored) {
			try {
				const registry: ModuleRegistryByID = JSON.parse(stored);
				
				for (const [moduleId, moduleInfo] of Object.entries(registry)) {
					this.modules.set(moduleId, moduleInfo);
				}
				
				console.log(`Loaded ${this.modules.size} modules from storage`);
			} catch (error) {
				console.error('Failed to load modules:', error);
			}
		}
	}
	
	async registerModule(
		moduleId: string,
		request: ModuleRegistrationRequest
	): Promise<ModuleInfo> {
		// Check if already registered
		if (this.modules.has(moduleId)) {
			throw new Error(`Module ${moduleId} already registered`);
		}
		
		// Create module info
		const moduleInfo: ModuleInfo = {
			moduleId,
			moduleName: request.moduleName,
			typeName: request.typeName,
			vaultId: request.vaultId,
			capabilities: this.buildCapabilities(request.capabilities),
			config: this.buildConfig(request.config),
			status: {
				active: true,
				noteCount: 0,
				lastSync: new Date().toISOString(),
				syncStatus: 'idle'
			},
			createdAt: new Date().toISOString(),
			updatedAt: new Date().toISOString()
		};
		
		// Store in memory
		this.modules.set(moduleId, moduleInfo);
		
		// Persist to storage
		await this.save();
		
		console.log(`Module registered: ${ moduleInfo.moduleName } (${ moduleId }) -> ${ moduleInfo.typeName }`);
		
		return moduleInfo;
	}

	async unregisterModule(moduleId: string): Promise<void> {
		if (!this.modules.has(moduleId)) {
			throw new Error(`Module ${moduleId} not found`);
		}
		
		this.modules.delete(moduleId);
		await this.save();
		
		console.log(`Module unregistered: ${moduleId}`);
	}
	
	getModule(moduleId: string): ModuleInfo | null {
		return this.modules.get(moduleId) ?? null;
	}
	
	getAllModules(): ModuleInfo[] {
		return Array.from(this.modules.values());
	}
	
	getModulesByType(typeName: string): ModuleInfo[] {
		return this.getAllModules().filter(m => m.typeName === typeName);
	}
	
	async updateModuleStatus(
		moduleId: string,
		status: Partial<ModuleStatus>
	): Promise<void> {
		const module = this.modules.get(moduleId);
		
		if (!module) {
			throw new Error(`Module ${moduleId} not found`);
		}
		
		module.status = { ...module.status, ...status };
		module.updatedAt = new Date().toISOString();
		
		await this.save();
	}
	
	async clear(): Promise<void> {
		this.modules.clear();
		await this.storage.removeItem(this.STORAGE_KEY);
	}
	
	private async save(): Promise<void> {
		const registry: ModuleRegistryByID = {};
		
		for (const [moduleId, moduleInfo] of this.modules.entries()) {
			registry[moduleId] = moduleInfo;
		}
		
		await this.storage.setItem(
			this.STORAGE_KEY,
			JSON.stringify(registry, null, 2)
		);
	}
	
	private buildCapabilities(
		partial?: Partial<ModuleCapabilities>
	): ModuleCapabilities {
		return {
			canRead: partial?.canRead ?? true,
			canWrite: partial?.canWrite ?? true,
			canSync: partial?.canSync ?? true,
			canDelete: partial?.canDelete ?? false,
			supportedOperations: partial?.supportedOperations ?? [
				'create', 'read', 'update', 'sync'
			]
		};
	}
	
	private buildConfig(partial?: Partial<ModuleConfig>): ModuleConfig {
		return {
			autoSync: partial?.autoSync ?? true,
			syncDirection: partial?.syncDirection ?? 'bidirectional',
			conflictResolution: partial?.conflictResolution ?? 'last-write-wins',
			filters: partial?.filters,
			retention: partial?.retention
		};
	}
}