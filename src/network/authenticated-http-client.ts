/* Authenticated HTTP client with WebCrypto signing */

import { RequestUrlResponse } from 'obsidian';
import { fetchWithTimeout, fetchWithRetry } from './http-client';
import { VaultAuthManager } from '../auth/vault-auth-manager';
import type { FetchOptions } from '../types';

/**
 * HTTP client with automatic request signing
 */
export class AuthenticatedHttpClient {
	constructor(private authManager: VaultAuthManager) {}
	
	/**
	 * Make an authenticated request with automatic signing
	 */
	async request(
		url: string,
		options: FetchOptions = {}
	): Promise<RequestUrlResponse> {
		// Sign the request
		const authHeaders = await this.authManager.signRequest(
			options.method || 'GET',
			url,
			options.body
		);
		
		// Merge auth headers with existing headers
		const headers = {
			...options.headers,
			...authHeaders,
		};
		
		return fetchWithTimeout(url, { ...options, headers });
	}
	
	/**
	 * Make an authenticated request with retry logic
	 */
	async requestWithRetry(
		url: string,
		options: FetchOptions = {},
		retries = 2,
		backoffBaseMs = 200
	): Promise<RequestUrlResponse> {
		// Sign the request
		const authHeaders = await this.authManager.signRequest(
			options.method || 'GET',
			url,
			options.body
		);
		
		// Merge auth headers with existing headers
		const headers = {
			...options.headers,
			...authHeaders,
		};
		
		return fetchWithRetry(url, { ...options, headers }, retries, backoffBaseMs);
	}
	
	/**
	 * GET request with authentication
	 */
	async get(url: string, options: FetchOptions = {}): Promise<RequestUrlResponse> {
		return this.request(url, { ...options, method: 'GET' });
	}
	
	/**
	 * POST request with authentication
	 */
	async post(
		url: string,
		body: string | ArrayBuffer,
		options: FetchOptions = {}
	): Promise<RequestUrlResponse> {
		return this.request(url, { ...options, method: 'POST', body });
	}
	
	/**
	 * PUT request with authentication
	 */
	async put(
		url: string,
		body: string | ArrayBuffer,
		options: FetchOptions = {}
	): Promise<RequestUrlResponse> {
		return this.request(url, { ...options, method: 'PUT', body });
	}
	
	/**
	 * DELETE request with authentication
	 */
	async delete(url: string, options: FetchOptions = {}): Promise<RequestUrlResponse> {
		return this.request(url, { ...options, method: 'DELETE' });
	}
	
	/**
	 * POST JSON with authentication
	 */
	async postJson<T>(url: string, data: T, options: FetchOptions = {}): Promise<RequestUrlResponse> {
		return this.post(url, JSON.stringify(data), {
			...options,
			headers: {
				'Content-Type': 'application/json',
				...options.headers,
			},
		});
	}
	
	/**
	 * PUT JSON with authentication
	 */
	async putJson<T>(url: string, data: T, options: FetchOptions = {}): Promise<RequestUrlResponse> {
		return this.put(url, JSON.stringify(data), {
			...options,
			headers: {
				'Content-Type': 'application/json',
				...options.headers,
			},
		});
	}
}