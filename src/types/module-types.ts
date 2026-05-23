/**
 * ============================================================================
 * MODULE
 * ============================================================================
 * 
 * Module and Type system types
 * 
 * Index of exports:
 * - ModuleAnnouncement - basic info announced about a module
 * - ModuleCapabilities - capabilities of a module
 * - ModuleConfig - configuration settings for a module
 * - ModuleFilters - filtering options for module sync
 * - ModuleInfo - detailed info about a module
 * - ModuleOperation - types of operations a module can perform
 * - ModuleRegistrationRequest - request structure for registering a module
 * - ModuleRegistrationResponse - response structure after registering a module
 * - ModuleRegistryByID	- mapping of module IDs to ModuleInfo
 * - ModuleRegistryGetAll - interface to get all modules
 * - ModuleStatus - current status of a module
 * - RetentionPolicy - data retention settings for a module
 * - SyncDirection - directions for data synchronization
 */

import { ConflictResolutionStrategy } from './network-types';
import { TypeInfo } from './type-types';

export interface ModuleAnnouncement {
	moduleId: string;				// UUID, unique within vault
	moduleName: string;				// User-defined name (e.g., "Personal Changelog")
	typeName: string;				// Type this module belongs to (e.g., "changelog")
	capabilities: ModuleCapabilities;
}

export interface ModuleCapabilities {
	canRead?: boolean;
	canWrite?: boolean;
	canQuery?: boolean;
	canSync?: boolean;
	canDelete?: boolean;
	supportedOperations?: ModuleOperation[];
}

export interface ModuleConfig {
	autoSync: boolean;
	syncDirection: SyncDirection;
	conflictResolution: ConflictResolutionStrategy;
	filters?: ModuleFilters;
	retention?: RetentionPolicy;
}

export interface ModuleFilters {
	includeTags?: string[];			// Only sync notes with these tags
	excludeTags?: string[];			// Don't sync notes with these tags
	dateRange?: {
		start?: string;				// ISO timestamp
		end?: string;
	};
	sizeLimit?: number;				// Max note size in bytes
}

export interface ModuleInfo extends ModuleAnnouncement {
	vaultId?: string;				// Which vault this module belongs to
	config?: ModuleConfig;
	status?: ModuleStatus;
	createdAt?: string;
	updatedAt?: string;
}

export type ModuleOperation = 
	| 'create'
	| 'read'
	| 'update'
	| 'delete'
	| 'sync'
	| 'search'
	| 'export'
	| 'import';

export interface ModuleRegistrationRequest {
	moduleName: string;
	typeName: string;
	vaultId: string;
	capabilities?: Partial<ModuleCapabilities>;
	config?: Partial<ModuleConfig>;
}

export interface ModuleRegistrationResponse {
	moduleId: string;
	typeName: string;
	typeInfo: TypeInfo;
	otherInstances: number;        // How many other modules of this type exist
}

export interface ModuleRegistryByID {
	[moduleId: string]: ModuleInfo;
}

export interface ModuleRegistryGetAll {
	getAllModules(): ModuleInfo[];
}

export interface ModuleStatus {
	active: boolean;
	noteCount?: number;
	lastSync?: string;
	syncStatus?: 'idle' | 'syncing' | 'error';
	errorMessage?: string;
}

export interface RetentionPolicy {
	maxAge?: number;               // Days to keep notes
	maxCount?: number;             // Max number of notes to keep
	archiveOld: boolean;           // Archive vs delete old notes
}

export type SyncDirection = 
	| 'push-only'
	| 'pull-only'
	| 'bidirectional';