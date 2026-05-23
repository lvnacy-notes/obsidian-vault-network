/**
 * ============================================================================
 * HTTP CLIENT
 * ============================================================================
 * 
 * Index of exports:
 * - HTTPRequestOptions - Options for making an HTTP request
 * - HTTPResponse - Structure of an HTTP response
 * - TLSConfig - TLS configuration options
 */

export type FetchOptions = RequestInit & { 
	timeoutMs?: number; 
	tlsConfig?: TLSConfig;
};

export interface HTTPRequestOptions {
	method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
	headers?: Record<string, string>;
	body?: unknown;
	timeoutMs?: number;
	tlsConfig?: TLSConfig;
}

export interface HTTPResponse {
	ok: boolean;
	status: number;
	statusText: string;
	headers: Record<string, string>;
	data?: unknown;
}

export interface TLSConfig {
	/** Enable TLS (default true for HTTPS endpoints) */
	enabled?: boolean;
	/** Path to CA certificate for validation (optional) */
	caCertPath?: string;
	/** CA certificate content (alternative to path) */
	caCertContent?: string;
	/** Path to client certificate for mTLS (optional) */
	clientCertPath?: string;
	/** Client certificate content (alternative to path) */
	clientCertContent?: string;
	/** Path to client private key for mTLS (optional) */
	clientKeyPath?: string;
	/** Client private key content (alternative to path) */
	clientKeyContent?: string;
	/** Allow self-signed certificates (default false) */
	allowSelfSigned?: boolean;
	/** Enforce certificate validation (default true) */
	validateCert?: boolean;
	/** Custom server name for SNI (optional) */
	serverName?: string;
}