/**
 * ============================================================================
 * PLUGIN SETTINGS
 * ============================================================================
 * 
 * Configuration settings for the Vault Network plugin. Stored in Obsidian's
 * data.json file and editable via settings tab.
 * 
 * @module settings
 * @category Configuration
 */

import { BridgeModeConfig } from './types';
import {
	ConnectionMode,
	PeerVault,
	ProxyConfig
} from './types';

/**
 * Plugin settings interface
 */
export interface VaultNetworkSettings {
	// Network identity
	networkId: string;
	networkName: string;

	// Connection mode
	connectionMode: ConnectionMode;
	
	// Direct mode: P2P configuration
	peers: PeerVault[];

	// Local proxy configuration
	localProxy: ProxyConfig;
	
	// Remote proxy configuration  
	remoteProxy: ProxyConfig;
	
	// Discovery settings
	localDiscovery: boolean;
	bridgeMode?: BridgeModeConfig;
	
	// Sync settings
	autoSync: boolean;
	syncInterval: number; // Milliseconds
	
	// Advanced
	debugMode: boolean;
}

export const DEFAULT_SETTINGS: VaultNetworkSettings = {
	networkId: '',
	networkName: '',

	// Proxy settings
	connectionMode: 'direct',
	peers: [],
	localProxy: {
		url: 'http://localhost:8080',
		enabled: false,
		verifySignatures: true,
	},
	remoteProxy: {
		url: '',
		enabled: false,
		verifySignatures: true,
	},

	// Discover
	localDiscovery: true,
	bridgeMode: {
		actAsBridge: false,
		relayEnabled: false
	},
	autoSync: false,
	syncInterval: 60000, // 1 minute

	// Advanced
	debugMode: false
};