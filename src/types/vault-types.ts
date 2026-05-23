/**
 * ============================================================================
 * VAULT
 * ============================================================================
 * 
 * Vault identity, capabilities, and status types
 * 
 * Index of exports:
 * - VaultCapabilities
 * - VaultClientConfig
 * - VaultClientMode
 * - VaultHeartbeat
 * - VaultInfo
 * - VaultMetadata
 * - VaultRegistrationRequest
 * - VaultRegistrationResponse
 * - VaultStatus
 * - VaultSummary
 */

import type { ArchiveInterface } from './archive-types';
import type { StorageAdapter } from './cache-types';
import type {
	ConnectivityType,
	DiscoveryMethod
} from './discovery-types';
import type { ModuleInfo } from './module-types';
import type {
	HTTPFetch,
	NetworkConfig,
	SyncStatus
} from './network-types';
import type { SecureStoreManager } from '../utils/secure-store-manager';

/**
 * What this vault can do
 */
export interface VaultCapabilities {
	canSync: boolean;              // Can push/pull notes
	canRelay: boolean;             // Can act as bridge for other vaults
	canCreateTypes: boolean;       // Can define new types
	supportedProtocols: string[];  // ['http', 'https']
	maxNoteSize: number;           // Bytes, default: 10MB
	storageQuota?: number;         // Total storage in bytes (optional)
}

/**
 * Vault client configuration
 */
export interface VaultClientConfig {
	mode: VaultClientMode;
	proxyUrl?: string; // Required if mode is 'proxy'
	enableE2EE: boolean; // End-to-end encryption
	timeoutMs?: number;
}

export interface VaultClientDependencies {
	networkConfig: NetworkConfig;       // Contains discovery config, identity, etc.
	clientConfig: VaultClientConfig;    // Client-specific config (mode, E2EE, etc.)
	archive: ArchiveInterface;          // Note storage
	storage: StorageAdapter;            // Cache/persistence storage
	httpFetch: HTTPFetch;               // HTTP request function
	getLocalEndpoint: () => string;     // Dynamic endpoint getter
	secureStore?: SecureStoreManager;   // Optional: enables security features
}

/**
 * Communication mode for vault client
 */
export type VaultClientMode = 'direct' | 'proxy';

/**
 * Vault heartbeat
 * Uses Pick<> to derive from VaultInfo
 */
export type VaultHeartbeat = Pick<VaultInfo, 'vaultId' | 'networkId'> & {
	timestamp: string;
	status: Pick<VaultStatus, 'online'> & {
		moduleCount: number;
		noteCount: number;
	};
};

/**
 * Core vault identity
 */
export interface VaultInfo {
	vaultId: string;
	vaultName: string;
	networkId: string;
	endpoint?: string;
	modules: ModuleInfo[];
	capabilities: VaultCapabilities;
	status: VaultStatus;
	metadata: VaultMetadata;
}

/**
 * Vault metadata
 */
export interface VaultMetadata {
	obsidianVersion: string;       // e.g., "1.4.16"
	pluginVersion: string;         // e.g., "2.0.0"
	platform: string;              // 'desktop', 'mobile', 'web'
	os?: string;                   // 'windows', 'mac', 'linux', 'ios', 'android'
	registeredAt: string;          // ISO timestamp
	tags?: string[];               // Optional user tags (e.g., ['work', 'primary'])
}

/**
 * Vault registration (subset for initial join)
 * Uses Pick<> + Partial<> to derive from VaultInfo
 */
export type VaultRegistrationRequest = Pick<VaultInfo, 'vaultName' | 'networkId'> & {
	endpoint?: string;
	capabilities?: Partial<VaultCapabilities>;
	metadata?: Partial<VaultMetadata>;
};

/**
 * Vault registration response
 */
export interface VaultRegistrationResponse {
	vaultId: string;               // Assigned vault ID
	networkInfo: {
		networkId: string;
		networkName: string;
		peerCount: number;
	};
	assignedEndpoint?: string;     // Server-assigned endpoint if applicable
}

/**
 * Current vault status
 */
export interface VaultStatus {
	online: boolean;
	lastSeen: string;              // ISO timestamp
	discoveredVia: DiscoveryMethod;
	connectivity: ConnectivityType;
	syncStatus: SyncStatus;
}

/**
 * Lightweight vault summary (for lists, UI)
 * Uses Pick<> to derive from VaultInfo
 */
export type VaultSummary = Pick<VaultInfo, 'vaultId' | 'vaultName'> & {
	online: boolean;
	moduleCount: number;
	connectivity: ConnectivityType;
};