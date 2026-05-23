/* End-to-end encryption for network communications */

import { SecureStoreManager } from '../utils/secure-store-manager';
import type {
	EncryptedPayload,
	NetworkNote
} from '../types';

/**
 * Key pair for encryption
 */
interface EncryptionKeyPair {
	publicKey: CryptoKey;
	privateKey: CryptoKey;
	publicKeyJwk: JsonWebKey;
}

/**
 * End-to-end encryption manager
 * Uses ECDH for key exchange and AES-GCM for symmetric encryption
 * Uses SecureStore directly for proper key storage
 */
export class VaultEncryptionManager {
	private static readonly VERSION = '1.0';
	private static readonly ALGORITHM = 'AES-GCM-256';

	// Key names in SecureStore
	private static readonly KEYS = {
		PUBLIC_KEY_JWK: 'enc-public-key-jwk',
		PRIVATE_KEY_JWK: 'enc-private-key-jwk',
	};
	
	constructor(private secureStore: SecureStoreManager) {}
	
	/**
	 * Initialize encryption (generate or load key pair)
	 */
	async initialize(): Promise<void> {
		const existing = await this.loadKeyPair();
		if (!existing) {
			await this.generateKeyPair();
		}
	}
	
	/**
	 * Generate ECDH key pair for key exchange
	 */
	private async generateKeyPair(): Promise<EncryptionKeyPair> {
		const keyPair = await crypto.subtle.generateKey(
			{
				name: 'ECDH',
				namedCurve: 'P-256',
			},
			true,
			['deriveKey', 'deriveBits']
		);
		
		// Export keys for storage
		const publicKeyJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
		const privateKeyJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
		
		// Store in Secure Store
		await this.secureStore.store(
			VaultEncryptionManager.KEYS.PUBLIC_KEY_JWK,
			JSON.stringify(publicKeyJwk)
		);
		
		await this.secureStore.store(
			VaultEncryptionManager.KEYS.PRIVATE_KEY_JWK,
			JSON.stringify(privateKeyJwk)
		);
		
		return {
			publicKey: keyPair.publicKey,
			privateKey: keyPair.privateKey,
			publicKeyJwk,
		};
	}
	
	private async loadKeyPair(): Promise<EncryptionKeyPair | null> {
		try {
			const publicKeyJwkStr = await this.secureStore.retrieve(
				VaultEncryptionManager.KEYS.PUBLIC_KEY_JWK
			);
			const privateKeyJwkStr = await this.secureStore.retrieve(
				VaultEncryptionManager.KEYS.PRIVATE_KEY_JWK
			);
			
			if (!publicKeyJwkStr || !privateKeyJwkStr) {
				return null;
			}

			const publicKeyJwk = JSON.parse(publicKeyJwkStr);
			const privateKeyJwk = JSON.parse(privateKeyJwkStr);
			
			const publicKey = await crypto.subtle.importKey(
				'jwk',
				publicKeyJwk,
				{ name: 'ECDH', namedCurve: 'P-256' },
				true,
				[]
			);
			
			const privateKey = await crypto.subtle.importKey(
				'jwk',
				privateKeyJwk,
				{ name: 'ECDH', namedCurve: 'P-256' },
				true,
				['deriveKey', 'deriveBits']
			);
			
			return { publicKey, privateKey, publicKeyJwk };
		} catch (error) {
			console.error('Failed to load encryption key pair:', error);
			return null;
		}
	}

	private async deriveSharedKey(
		peerPublicKeyJwk: JsonWebKey
	): Promise<CryptoKey> {
		const keyPair = await this.loadKeyPair();
		if (!keyPair) {
			throw new Error('No encryption key pair available');
		}
		
		// Import peer's public key
		const peerPublicKey = await crypto.subtle.importKey(
			'jwk',
			peerPublicKeyJwk,
			{ name: 'ECDH', namedCurve: 'P-256' },
			false,
			[]
		);
		
		// Derive shared AES key
		return await crypto.subtle.deriveKey(
			{
				name: 'ECDH',
				public: peerPublicKey,
			},
			keyPair.privateKey,
			{
				name: 'AES-GCM',
				length: 256,
			},
			false,
			['encrypt', 'decrypt']
		);
	}
	
	async encrypt(
		data: string | ArrayBuffer,
		peerPublicKeyJwk: JsonWebKey,
		publicKeyId: string
	): Promise<EncryptedPayload> {
		// Derive shared key with peer
		const sharedKey = await this.deriveSharedKey(peerPublicKeyJwk);
		
		// Generate random IV
		const iv = crypto.getRandomValues(new Uint8Array(12));
		
		// Convert data to ArrayBuffer if needed
		const encoder = new TextEncoder();
		const dataBuffer = typeof data === 'string' ? encoder.encode(data) : data;
		
		// Encrypt
		const encrypted = await crypto.subtle.encrypt(
			{
				name: 'AES-GCM',
				iv,
			},
			sharedKey,
			dataBuffer
		);
		
		// Encode to base64
		const ivBase64 = btoa(String.fromCharCode(...iv));
		const dataBase64 = btoa(String.fromCharCode(...new Uint8Array(encrypted)));
		
		return {
			version: VaultEncryptionManager.VERSION,
			algorithm: VaultEncryptionManager.ALGORITHM,
			iv: ivBase64,
			data: dataBase64,
			publicKeyId,
		};
	}
	
	async decrypt(
		payload: EncryptedPayload,
		peerPublicKeyJwk: JsonWebKey
	): Promise<string> {
		// Validate version
		if (payload.version !== VaultEncryptionManager.VERSION) {
			throw new Error(`Unsupported encryption version: ${payload.version}`);
		}
		
		// Derive shared key with peer
		const sharedKey = await this.deriveSharedKey(peerPublicKeyJwk);
		
		// Decode from base64
		const iv = Uint8Array.from(atob(payload.iv), c => c.charCodeAt(0));
		const data = Uint8Array.from(atob(payload.data), c => c.charCodeAt(0));
		
		// Decrypt
		const decrypted = await crypto.subtle.decrypt(
			{
				name: 'AES-GCM',
				iv,
			},
			sharedKey,
			data
		);
		
		// Decode to string
		const decoder = new TextDecoder();
		return decoder.decode(decrypted);
	}
	
	async encryptNote(
		note: NetworkNote,
		peerPublicKeyJwk: JsonWebKey,
		publicKeyId: string
	): Promise<EncryptedPayload> {
		const noteJson = JSON.stringify(note);
		return this.encrypt(noteJson, peerPublicKeyJwk, publicKeyId);
	}
	
	async decryptNote(
		payload: EncryptedPayload,
		peerPublicKeyJwk: JsonWebKey
	): Promise<NetworkNote> {
		const noteJson = await this.decrypt(payload, peerPublicKeyJwk);
		return JSON.parse(noteJson);
	}
	
	async getPublicKey(): Promise<JsonWebKey> {
		const keyPair = await this.loadKeyPair();
		if (!keyPair) {
			throw new Error('No encryption key pair available');
		}
		return keyPair.publicKeyJwk;
	}
	
	/**
	 * Store a peer's public key for encryption
	 */
	async storePeerPublicKey(publicKeyId: string, publicKeyJwk: JsonWebKey): Promise<void> {
		const keyName = `peer-enc-key:${publicKeyId}`;
		await this.secureStore.store(keyName, JSON.stringify(publicKeyJwk));
		console.log(`🔐 Registered peer encryption key: ${publicKeyId}`);
	}
	
	async getPeerPublicKey(publicKeyId: string): Promise<JsonWebKey | null> {
		try {
			const keyName = `peer-enc-key:${publicKeyId}`;
			const stored = await this.secureStore.retrieve(keyName);
			
			if (!stored) {
				return null;
			}
			
			return JSON.parse(stored);
		} catch (error) {
			console.error('Failed to load peer public key:', error);
			return null;
		}
	}
	
	async rotateKeyPair(): Promise<void> {
		await this.secureStore.remove(VaultEncryptionManager.KEYS.PUBLIC_KEY_JWK);
		await this.secureStore.remove(VaultEncryptionManager.KEYS.PRIVATE_KEY_JWK);
		
		console.log('🔄 Rotating encryption key pair...');
		
		await this.generateKeyPair();
	}
}