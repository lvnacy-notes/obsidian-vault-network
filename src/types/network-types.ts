/**
 * ============================================================================
 * NETWORK CORE
 * ============================================================================
 * 
 * Core network identity and configuration types
 * Location: src/types/network-core.ts
 * 
 * Index of exports:
 * - BridgeModeConfig
 * - ConflictResolutionStrategy
 * - ConnectionStatus
 * - FetchResponse
 * - HTTPFetch
 * - ManualPeerConfig
 * - NetworkConfig
 * - NetworkHealth
 * - NetworkIdentity
 * - NetworkInvitation
 * - NetworkStatus
 * - RequestOptions
 * - SecurityConfig
 * - SyncConfig
 * - SyncStatus
 */

import { DiscoveryConfig } from './discovery-types';

/**
 * Bridge mode for cross-internet discovery
 */
export interface BridgeModeConfig {
	actAsBridge: boolean;       // Is this vault publicly accessible?
	publicEndpoint?: string;    // e.g., "https://vault.example.com"
	relayEnabled: boolean;      // Relay messages for NAT'd vaults
	allowedRelayVaults?: string[]; // Whitelist of vaults allowed to relay through
}

/**
 * Conflict resolution strategies
 */
export type ConflictResolutionStrategy = 
	| 'last-write-wins'           // Most recent timestamp wins
	| 'first-write-wins'          // Original write preserved
	| 'manual'                    // User resolves conflicts
	| 'merge';                    // Attempt automatic merge

export interface ConnectionStatus {
	connected: boolean;
	peerCount: number;
	lastSync: string;
	health: NetworkHealth;
}

export interface FetchResponse {
	status: string;
	data?: unknown;
	error?: string;
}

/**
 * HTTP fetch function signature
 */
export type HTTPFetch = (
	endpoint: string,
	path: string,
	options?: {
		method?: string;
		headers?: Record<string, string>;
		body?: string;
	}
) => Promise<{
	status: string;
	data?: unknown;
	error?: string;
}>;

export interface ManualPeerConfig {
	vaultId: string;            // Known vault ID
	endpoint: string;           // HTTP/HTTPS endpoint
	description?: string;       // Optional note (e.g., "Home Vault")
}

export interface NetworkConfig {
	identity: NetworkIdentity;
	discovery: DiscoveryConfig;
	security: SecurityConfig;
	sync: SyncConfig;
}

export type NetworkHealth = 
	| 'healthy'      // All systems operational
	| 'degraded'     // Some peers unreachable
	| 'offline';     // No peers reachable

/**
 * Network identity - the top-level network container
 */
export interface NetworkIdentity {
	networkId: string;           // UUID for this network
	networkName: string;         // Human-readable name (e.g., "Personal Knowledge Network")
	createdAt: string;          // ISO timestamp
	createdBy: string;          // First vault ID that created network
}

export interface NetworkInvitation {
	inviteCode: string;            // Short code (e.g., "VAULT-ABC123")
	networkId: string;             // Full network UUID
	networkName: string;           // Network name
	bootstrapEndpoints: string[];  // Initial endpoints to connect to
	expiresAt?: string;           // Optional expiration
	createdBy: string;            // Vault ID that created invite
}

export interface NetworkStatus {
	networkId: string;
	connected: boolean;
	peerCount: number;
	lastSync: string;
	health: NetworkHealth;
}

export interface RequestOptions {
	method?: string;
	headers?: Record<string, string>;
	body?: string;
}

export interface SecurityConfig {
	requireAuthentication: boolean;     // Require auth for all operations
	allowedVaultIds?: string[];        // Whitelist (empty = all allowed)
	networkSecret?: string;            // Shared secret for network membership
	encryptionEnabled: boolean;        // Encrypt sync data
}

export interface SyncConfig {
	autoSync: boolean;              // Auto-sync when changes detected
	syncInterval: number;           // Milliseconds between syncs, default: 60000
	conflictResolution: ConflictResolutionStrategy;
	retryAttempts: number;         // Number of retries for failed syncs
	retryDelayMs: number;          // Delay between retries
}

export type SyncStatus = 
	| 'idle'                       // No sync in progress
	| 'syncing'                    // Currently syncing
	| 'error'                      // Sync failed
	| 'conflict';                  // Conflict detected