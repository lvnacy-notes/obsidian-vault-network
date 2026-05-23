/* WebCrypto-based request authentication using Secure Store */

import { SecureStoreManager } from '../utils/secure-store-manager';
import type {
	SignedRequestHeaders,
	VaultKeyPair
} from '../types/authentication-types';

/**
 * Request signature payload
 */
interface SignaturePayload {
	method: string;
	url: string;
	timestamp: number;
	nonce: string;
	bodyHash?: string;
}

/**
 * WebCrypto authentication manager
 * Handles key generation, request signing, and signature verification
 */
export class VaultAuthManager {
	private static readonly SIGNATURE_VALID_DURATION = 300000; // 5 minutes

	// Key names in SecureStore
	private static readonly KEYS = {
		PUBLIC_KEY_JWK: 'auth-public-key-jwk',
		PRIVATE_KEY_JWK: 'auth-private-key-jwk',
		PUBLIC_KEY_ID: 'auth-public-key-id',
	};
	
	constructor(private secureStore: SecureStoreManager) {}
	
	/**
	 * Initialize or retrieve the vault's key pair
	 */
	async initialize(): Promise<VaultKeyPair> {
		// Try to load existing key pair
		const existingPair = await this.loadKeyPair();
		if (existingPair) {
			return existingPair;
		}
		
		// Generate new key pair
		return await this.generateKeyPair();
	}
	
	/**
	 * Generate a new ECDSA key pair for signing
	 */
	private async generateKeyPair(): Promise<VaultKeyPair> {
		const keyPair = await crypto.subtle.generateKey(
			{
				name: 'ECDSA',
				namedCurve: 'P-256',
			},
			true, // extractable
			['sign', 'verify']
		);
		
		// Export public key to JWK for sharing
		const publicKeyJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
		
		// Generate public key ID (hash of public key)
		const publicKeyId = await this.generatePublicKeyId(publicKeyJwk);
		
		// Export private key for store
		const privateKeyJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
		
		// Store in Secure Store
		await this.secureStore.store(
			VaultAuthManager.KEYS.PUBLIC_KEY_JWK,
			JSON.stringify(publicKeyJwk)
		);
		
		await this.secureStore.store(
			VaultAuthManager.KEYS.PRIVATE_KEY_JWK,
			JSON.stringify(privateKeyJwk)
		);
		
		await this.secureStore.store(
			VaultAuthManager.KEYS.PUBLIC_KEY_ID,
			publicKeyId
		);
		
		return {
			publicKey: keyPair.publicKey,
			privateKey: keyPair.privateKey,
			publicKeyId,
			publicKeyJwk,
		};
	}
	
	/**
	 * Load existing key pair from Secure Store
	 */
	private async loadKeyPair(): Promise<VaultKeyPair | null> {
		try {
			const publicKeyJwkStr = await this.secureStore.retrieve(
				VaultAuthManager.KEYS.PUBLIC_KEY_JWK
			);
			const privateKeyJwkStr = await this.secureStore.retrieve(
				VaultAuthManager.KEYS.PRIVATE_KEY_JWK
			);
			const publicKeyId = await this.secureStore.retrieve(
				VaultAuthManager.KEYS.PUBLIC_KEY_ID
			);

			if (!publicKeyJwkStr || !privateKeyJwkStr || !publicKeyId) {
				return null;
			}
			
			const publicKeyJwk = JSON.parse(publicKeyJwkStr);
			const privateKeyJwk = JSON.parse(privateKeyJwkStr);
			
			// Import keys from JWK
			const publicKey = await crypto.subtle.importKey(
				'jwk',
				publicKeyJwk,
				{ name: 'ECDSA', namedCurve: 'P-256' },
				true,
				['verify']
			);
			
			const privateKey = await crypto.subtle.importKey(
				'jwk',
				privateKeyJwk,
				{ name: 'ECDSA', namedCurve: 'P-256' },
				true,
				['sign']
			);
			
			return {
				publicKey,
				privateKey,
				publicKeyId,
				publicKeyJwk,
			};
		} catch (error) {
			console.error('Failed to load key pair:', error);
			return null;
		}
	}
	
	/**
	 * Generate a unique ID for a public key (SHA-256 hash)
	 */
	private async generatePublicKeyId(publicKeyJwk: JsonWebKey): Promise<string> {
		const keyString = JSON.stringify(publicKeyJwk);
		const encoder = new TextEncoder();
		const data = encoder.encode(keyString);
		const hashBuffer = await crypto.subtle.digest('SHA-256', data);
		
		// Convert to hex string
		return Array.from(new Uint8Array(hashBuffer))
			.map(b => b.toString(16).padStart(2, '0'))
			.join('');
	}
	
	private generateNonce(): string {
		const array = new Uint8Array(16);
		crypto.getRandomValues(array);
		return Array.from(array)
			.map(b => b.toString(16).padStart(2, '0'))
			.join('');
	}
	
	private async hashBody(body: string | ArrayBuffer | undefined): Promise<string | undefined> {
		if (!body) {
			return undefined;
		}
		
		const encoder = new TextEncoder();
		const data = typeof body === 'string' ? encoder.encode(body) : body;
		const hashBuffer = await crypto.subtle.digest('SHA-256', data);
		
		return Array.from(new Uint8Array(hashBuffer))
			.map(b => b.toString(16).padStart(2, '0'))
			.join('');
	}
	
	async signRequest(
		method: string,
		url: string,
		body?: string | ArrayBuffer
	): Promise<SignedRequestHeaders> {
		const keyPair = await this.loadKeyPair();
		if (!keyPair) {
			throw new Error('No key pair available. Call initialize() first.');
		}
		
		const timestamp = Date.now();
		const nonce = this.generateNonce();
		const bodyHash = await this.hashBody(body);
		
		// Create signature payload
		const payload: SignaturePayload = {
			method: method.toUpperCase(),
			url,
			timestamp,
			nonce,
			bodyHash,
		};
		
		// Sign the payload
		const payloadString = JSON.stringify(payload);
		const encoder = new TextEncoder();
		const data = encoder.encode(payloadString);
		
		const signature = await crypto.subtle.sign(
			{
				name: 'ECDSA',
				hash: 'SHA-256',
			},
			keyPair.privateKey,
			data
		);
		
		// Encode signature as base64
		const signatureBase64 = btoa(String.fromCharCode(...new Uint8Array(signature)));
		
		return {
			'X-Vault-Public-Key-Id': keyPair.publicKeyId,
			'X-Vault-Signature': signatureBase64,
			'X-Vault-Timestamp': timestamp.toString(),
			'X-Vault-Nonce': nonce,
		};
	}

	async verifyRequest(
		method: string,
		url: string,
		headers: Record<string, string>,
		body?: string | ArrayBuffer
	): Promise<{
		valid: boolean;
		publicKeyId: string;
		error?: string
	}> {
		try {
			const publicKeyId = headers['x-vault-public-key-id'];
			const signature = headers['x-vault-signature'];
			const timestamp = headers['x-vault-timestamp'];
			const nonce = headers['x-vault-nonce'];
			
			if (!publicKeyId || !signature || !timestamp || !nonce) {
				return { valid: false, publicKeyId: '', error: 'Missing authentication headers' };
			}
			
			// Check timestamp (prevent replay attacks)
			const requestTime = parseInt(timestamp);
			const now = Date.now();
			if (Math.abs(now - requestTime) > VaultAuthManager.SIGNATURE_VALID_DURATION) {
				return { valid: false, publicKeyId, error: 'Request expired' };
			}
			
			// Get public key for this peer
			const publicKey = await this.getPublicKeyForPeer(publicKeyId);
			if (!publicKey) {
				return { valid: false, publicKeyId, error: 'Unknown public key' };
			}
			
			// Reconstruct signature payload
			const bodyHash = await this.hashBody(body);
			const payload: SignaturePayload = {
				method: method.toUpperCase(),
				url,
				timestamp: requestTime,
				nonce,
				bodyHash,
			};
			
			// Verify signature
			const payloadString = JSON.stringify(payload);
			const encoder = new TextEncoder();
			const data = encoder.encode(payloadString);
			
			// Decode signature from base64
			const signatureBytes = Uint8Array.from(atob(signature), c => c.charCodeAt(0));
			
			const isValid = await crypto.subtle.verify(
				{
					name: 'ECDSA',
					hash: 'SHA-256',
				},
				publicKey,
				signatureBytes,
				data
			);
			
			return { valid: isValid, publicKeyId };
		} catch (error) {
			return {
				valid: false,
				publicKeyId: headers['x-vault-public-key-id'] || '',
				error: error instanceof Error ? error.message : 'Verification failed',
			};
		}
	}
	
	/**
	 * Get public key for a peer (from peer registry)
	 * This should be integrated with your peer discovery system
	 */
	private async getPublicKeyForPeer(publicKeyId: string): Promise<CryptoKey | null> {
		try {
			const keyName = `peer-auth-key:${publicKeyId}`;
			const jwkString = await this.secureStore.retrieve(keyName);
			
			if (!jwkString) {
				return null;
			}
			
			const jwk = JSON.parse(jwkString);
			
			return await crypto.subtle.importKey(
				'jwk',
				jwk,
				{ name: 'ECDSA', namedCurve: 'P-256' },
				false,
				['verify']
			);
		} catch (error) {
			console.error('Failed to load peer public key:', error);
			return null;
		}
	}
	
	/**
	 * Register a peer's public key
	 */
	async registerPeerPublicKey(publicKeyId: string, publicKeyJwk: JsonWebKey): Promise<void> {
		const keyName = `peer-auth-key:${publicKeyId}`;
		await this.secureStore.store(keyName, JSON.stringify(publicKeyJwk));
		console.log(`🔑 Registered peer auth key: ${publicKeyId}`);
	}
	
	/**
	 * Get our public key for sharing with peers
	 */
	async getPublicKeyInfo(): Promise<{ publicKeyId: string; publicKeyJwk: JsonWebKey }> {
		const keyPair = await this.loadKeyPair();
		if (!keyPair) {
			throw new Error('No key pair available. Call initialize() first.');
		}
		
		return {
			publicKeyId: keyPair.publicKeyId,
			publicKeyJwk: keyPair.publicKeyJwk,
		};
	}
	
	/**
	 * Rotate key pair (generate new keys)
	 */
	async rotateKeyPair(): Promise<VaultKeyPair> {
		// Delete old key pair
		await this.secureStore.remove(VaultAuthManager.KEYS.PUBLIC_KEY_JWK);
		await this.secureStore.remove(VaultAuthManager.KEYS.PRIVATE_KEY_JWK);
		await this.secureStore.remove(VaultAuthManager.KEYS.PUBLIC_KEY_ID);
		
		console.log('🔄 Rotating authentication key pair...');
		
		// Generate new key pair
		return await this.generateKeyPair();
	}
}