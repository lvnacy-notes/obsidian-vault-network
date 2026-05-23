/**
 * ============================================================================
 * PROXY
 * ============================================================================
 * 
 * Proxy configuration
 * Location: src/types/proxy-types.ts
 * 
 * Index of exports:
 * - ConnectionMode
 * - PeerVault
 * - ProxyConfig
 * - ResolvedConnection
 */

export type ConnectionMode = 'direct' | 'local-proxy' | 'remote-proxy';

export interface PeerVault {
	id: string;
	name: string;
	url: string;
	publicKeyId: string;
	lastSeen?: number;
}

export interface ProxyConfig {
	url: string;
	enabled: boolean;
	verifySignatures?: boolean;
}

export interface ResolvedConnection {
	mode: 'direct' | 'local-proxy' | 'remote-proxy';
	targetUrl: string;
	proxyUrl?: string;
	requiresProxy: boolean;
}