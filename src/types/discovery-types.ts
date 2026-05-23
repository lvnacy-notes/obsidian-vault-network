/**
 * ============================================================================
 * DISCOVERY
 * ============================================================================
 * 
 * Discovery protocol types for vault network
 * 
 * Index of exports:
 * - BridgeModeConfig
 * - ConnectivityType
 * - DiscoveryConfig
 * - DiscoveryMethod
 * - DiscoveryStats
 * - Gossip
 * - Heartbeat
 * - LocalDiscoveryConfig
 * - ModuleAnnouncement
 * - PeerAnnouncement
 * - PeerRegistryEntry
 */

import { ModuleInfo } from './module-types';
import { BridgeModeConfig } from './network-types';

export type ConnectivityType = 
	| 'local'
	| 'remote'
	| 'relayed';

export interface DiscoveryConfig {
	localDiscovery: LocalDiscoveryConfig;
	bridgeMode?: BridgeModeConfig;
	knownPeers?: Array<{
		vaultId: string;
		endpoint: string;
	}>;
}

export type DiscoveryMethod = 
	| 'local-broadcast'
	| 'bridge'
	| 'gossip'
	| 'manual';

export interface DiscoveryStats {
	totalPeers: number;
	localPeers: number;
	remotePeers: number;
	onlinePeers: number;
	discoveryMethods: Record<DiscoveryMethod, number>;
}

export interface Gossip {
	messageType: 'gossip';
	messageId: string;
	fromVaultId: string;
	networkId: string;
	peers: PeerRegistryEntry[];
	timestamp: string;
}

export interface Heartbeat {
	messageType: 'heartbeat';
	vaultId: string;
	networkId: string;
	timestamp: string;
}

export interface LocalDiscoveryConfig {
	enabled: boolean;           // Default: true
	multicastAddress: string;   // Default: '239.255.42.1'
	port: number;               // Default: 6789
	announceInterval: number;   // Milliseconds, default: 30000
	ttl: number;                // Time-to-live, default: 128
}

export interface PeerAnnouncement {
	messageType: 'announcement';
	messageId: string;
	networkId: string;
	vaultId: string;
	vaultName: string;
	endpoint: string;
	modules: ModuleInfo[];
	timestamp: string;
	capabilities: {
		canRelay: boolean;
		canSync: boolean;
		supportedProtocols: string[];
	};
}

export interface PeerInfo {
	vaultId: string;
	endpoint: string;
	authPublicKeyId: string;
	authPublicKeyJwk: JsonWebKey;
	encryptionPublicKeyJwk?: JsonWebKey;
}

export interface PeerRegistryEntry {
	vaultId: string;
	vaultName: string;
	networkId: string;
	endpoint: string;
	modules: ModuleInfo[];
	discoveredVia: DiscoveryMethod;
	discoveredFrom?: string;
	connectivity: ConnectivityType;
	firstSeen: string;
	lastSeen: string;
	lastHeartbeat: string;
	isOnline: boolean;
}