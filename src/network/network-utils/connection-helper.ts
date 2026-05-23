/**
 * Connection Helper
 * 
 * Resolves connection configuration based on mode and provides
 * utilities for determining the correct endpoint for sync operations.
 */

import type { VaultNetworkSettings } from '../../settings';
import type {
    PeerVault,
    ResolvedConnection
} from '../../types';

export class ConnectionHelper {
	constructor(private settings: VaultNetworkSettings) {}

	resolveConnection(peerId: string): ResolvedConnection {
		const { connectionMode, peers, localProxy, remoteProxy } = this.settings;

		switch (connectionMode) {
			case 'direct':
				return this.resolveDirect(peerId, peers);
			
			case 'local-proxy':
				return this.resolveLocalProxy(peerId, localProxy);
			
			case 'remote-proxy':
				return this.resolveRemoteProxy(peerId, remoteProxy);
			
			default:
				throw new Error(`Unknown connection mode: ${connectionMode}`);
		}
	}

	private resolveDirect(peerId: string, peers: PeerVault[]): ResolvedConnection {
		const peer = peers.find(p => p.id === peerId);
		
		if (!peer) {
			throw new Error(`Peer not found: ${peerId}`);
		}

		return {
			mode: 'direct',
			targetUrl: peer.url,
			requiresProxy: false,
		};
	}

	private resolveLocalProxy(
		peerId: string, 
		config: VaultNetworkSettings['localProxy']
	): ResolvedConnection {
		if (!config.enabled) {
			throw new Error('Local proxy is not enabled');
		}

		return {
			mode: 'local-proxy',
			targetUrl: `${config.url}/proxy`,
			proxyUrl: config.url,
			requiresProxy: true,
		};
	}

	private resolveRemoteProxy(
		peerId: string,
		config: VaultNetworkSettings['remoteProxy']
	): ResolvedConnection {
		if (!config.enabled) {
			throw new Error('Remote proxy is not enabled');
		}

		if (!config.url) {
			throw new Error('Remote proxy URL not configured');
		}

		return {
			mode: 'remote-proxy',
			targetUrl: `${config.url}/proxy`,
			proxyUrl: config.url,
			requiresProxy: true,
		};
	}

	getActiveProxyUrl(): string | null {
		const { connectionMode, localProxy, remoteProxy } = this.settings;

		if (connectionMode === 'local-proxy' && localProxy.enabled) {
			return localProxy.url;
		}

		if (connectionMode === 'remote-proxy' && remoteProxy.enabled) {
			return remoteProxy.url;
		}

		return null;
	}

	isProxyMode(): boolean {
		return this.settings.connectionMode !== 'direct';
	}

	shouldVerifySignatures(): boolean {
		const { connectionMode, localProxy, remoteProxy } = this.settings;

		if (connectionMode === 'local-proxy') {
			return localProxy.verifySignatures ?? true;
		}

		if (connectionMode === 'remote-proxy') {
			return remoteProxy.verifySignatures ?? true;
		}

		return true;
	}

	validateConfiguration(): string[] {
		const errors: string[] = [];
		const { connectionMode, peers, localProxy, remoteProxy } = this.settings;

		if (connectionMode === 'direct' && peers.length === 0) {
			errors.push('Direct mode requires at least one peer configured');
		}

		if (connectionMode === 'local-proxy') {
			if (!localProxy.enabled) {
				errors.push('Local proxy mode selected but proxy is not enabled');
			}
			if (!localProxy.url) {
				errors.push('Local proxy URL is required');
			}
		}

		if (connectionMode === 'remote-proxy') {
			if (!remoteProxy.enabled) {
				errors.push('Remote proxy mode selected but proxy is not enabled');
			}
			if (!remoteProxy.url) {
				errors.push('Remote proxy URL is required');
			}
		}

		return errors;
	}

	getConnectionSummary(): string {
		const { connectionMode, peers, localProxy, remoteProxy } = this.settings;

		switch (connectionMode) {
			case 'direct':
				return `Direct P2P (${peers.length} peer${peers.length !== 1 ? 's' : ''})`;
			
			case 'local-proxy':
				return `Local Proxy (${localProxy.url})`;
			
			case 'remote-proxy':
				return `Remote Proxy (${remoteProxy.url || 'not configured'})`;
			
			default:
				return 'Unknown';
		}
	}
}