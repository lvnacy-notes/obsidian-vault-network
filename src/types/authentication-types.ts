/**
 * ============================================================================
 * AUTHENTICATION
 * ============================================================================
 * 
 * Index of exports:
 * - EncryptedPayload
 * - SignedRequestHeaders
 * - VaultKeyPair
 * - VAULT_AUTH_CONSTANTS
 */

export interface EncryptedPayload {
	version: string;
	algorithm: string;
	iv: string; // Base64 encoded initialization vector
	data: string; // Base64 encoded encrypted data
	publicKeyId: string; // ID of the public key used
}

export interface SignedRequestHeaders {
	'X-Vault-Public-Key-Id': string;
	'X-Vault-Signature': string;
	'X-Vault-Timestamp': string;
	'X-Vault-Nonce': string;
}

export interface VaultKeyPair {
	publicKey: CryptoKey;
	privateKey: CryptoKey;
	publicKeyId: string; // Hash of public key for identification
	publicKeyJwk: JsonWebKey; // For sharing with peers
}

export const VAULT_AUTH_CONSTANTS = {
	/** 🔑 Backstage pass prefix (API keys) */
	NETWORK_PREFIX: 'network_sk_',
	/** 🔄 Refresh token prefix */
	REFRESH_TOKEN_PREFIX: 'network_rt_',
	/** 🎟️ Performance ticket prefix (JWT) */
	PERFORMANCE_TICKET_PREFIX: 'Bearer',
	/** 📏 Key length (base64url encoded, 32 bytes = 43 chars) */
	KEY_LENGTH: 43,
	/** ⏰ Default JWT expiration (24 hours) */
	DEFAULT_JWT_EXPIRATION_HOURS: 24,
	/** 🔄 Default refresh token TTL (30 days) */
	DEFAULT_REFRESH_TOKEN_TTL_DAYS: 30,
	/** ⏱️ Webhook timestamp tolerance (5 minutes) */
	WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS: 300,
	/** 🔢 Nonce cache TTL (5 minutes) */
	NONCE_CACHE_TTL_SECONDS: 300,
	/** 📊 Secure Store namespace */
	SECURE_STORE_NAMESPACE: 'vault-network',
	/** 🗂️ Secure Store keys */
	SECURE_STORE_KEYS: {
		NETWORK_KEYS: 'network_keys',
		JWT_SECRET: 'jwt_secret',
		REFRESH_TOKENS: 'refresh_tokens',
		WEBHOOK_SECRETS: 'webhook_secrets',
		NONCE_CACHE: 'nonce_cache',
	}
} as const;