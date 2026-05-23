/**
 * Sync Client - Usage Example
 * 
 * Shows how to use ConnectionHelper to handle different modes
 * transparently in your sync logic.
 */

import { ConnectionHelper } from './connection-helper';
import type { VaultNetworkSettings } from '../../settings';

interface SyncRequest {
	peerId: string;
	noteId: string;
	content: string;
	metadata: Record<string, unknown>;
}

interface SyncResponse {
	success: boolean;
	timestamp: number;
	conflicts?: string[];
}

export class SyncClient {
	private connectionHelper: ConnectionHelper;

	constructor(private settings: VaultNetworkSettings) {
		this.connectionHelper = new ConnectionHelper(settings);
	}

	async syncNote(request: SyncRequest): Promise<SyncResponse> {
		const errors = this.connectionHelper.validateConfiguration();
		if (errors.length > 0) {
			throw new Error(`Configuration invalid: ${errors.join(', ')}`);
		}

		const connection = this.connectionHelper.resolveConnection(request.peerId);

		if (connection.requiresProxy) {
			return this.syncViaProxy(connection, request);
		} else {
			return this.syncDirect(connection, request);
		}
	}

	private async syncDirect(
		connection: { targetUrl: string },
		request: SyncRequest
	): Promise<SyncResponse> {
		const signedHeaders = await this.createSignedHeaders(request);

		const response = await fetch(`${connection.targetUrl}/sync`, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				...signedHeaders,
			},
			body: JSON.stringify({
				noteId: request.noteId,
				content: request.content,
				metadata: request.metadata,
			}),
		});

		if (!response.ok) {
			throw new Error(`Direct sync failed: ${response.statusText}`);
		}

		return response.json();
	}

	private async syncViaProxy(
		connection: { proxyUrl: string; targetUrl: string },
		request: SyncRequest
	): Promise<SyncResponse> {
		const peer = this.settings.peers.find(p => p.id === request.peerId);
		if (!peer) {
			throw new Error(`Peer not found: ${request.peerId}`);
		}

		const signedHeaders = await this.createSignedHeaders(request);

		const response = await fetch(connection.targetUrl, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				...signedHeaders,
			},
			body: JSON.stringify({
				url: `${peer.url}/sync`,
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
				},
				data: JSON.stringify({
					noteId: request.noteId,
					content: request.content,
					metadata: request.metadata,
				}),
			}),
		});

		if (!response.ok) {
			throw new Error(`Proxy sync failed: ${response.statusText}`);
		}

		const proxyResponse = await response.json();
		
		if (proxyResponse.status >= 400) {
			throw new Error(`Backend sync failed: ${proxyResponse.statusText}`);
		}

		return JSON.parse(proxyResponse.data);
	}

	private async createSignedHeaders(
		request: SyncRequest
	): Promise<Record<string, string>> {
		const timestamp = Date.now().toString();
		const nonce = crypto.randomUUID();
		
		const privateKey = await this.loadPrivateKey();
		const publicKeyId = await this.getPublicKeyId();
		
		const message = `${timestamp}:${nonce}:${JSON.stringify(request)}`;
		const signature = await this.signMessage(privateKey, message);

		return {
			'X-Vault-Public-Key-Id': publicKeyId,
			'X-Vault-Signature': signature,
			'X-Vault-Timestamp': timestamp,
			'X-Vault-Nonce': nonce,
		};
	}

	private async loadPrivateKey(): Promise<CryptoKey> {
		// Load from secure storage (e.g., Secure Store plugin)
		throw new Error('Not implemented');
	}

	private async getPublicKeyId(): Promise<string> {
		// Get from settings or generate
		throw new Error('Not implemented');
	}

	private async signMessage(key: CryptoKey, message: string): Promise<string> {
		const encoder = new TextEncoder();
		const data = encoder.encode(message);

		const signature = await crypto.subtle.sign(
			{ name: 'ECDSA', hash: 'SHA-256' },
			key,
			data
		);

		return btoa(String.fromCharCode(...new Uint8Array(signature)));
	}

	getConnectionInfo(): string {
		return this.connectionHelper.getConnectionSummary();
	}

	async testConnection(peerId: string): Promise<boolean> {
		try {
			const connection = this.connectionHelper.resolveConnection(peerId);
			
			const testUrl = connection.requiresProxy 
				? `${connection.proxyUrl}/health`
				: `${connection.targetUrl}/health`;

			const response = await fetch(testUrl, {
				method: 'GET',
				signal: AbortSignal.timeout(5000),
			});

			return response.ok;
		} catch (error) {
			console.error(`Connection test failed for ${peerId}:`, error);
			return false;
		}
	}
}