/* HTTP client wrapper with timeout and retry support for Obsidian plugins */

import {
	requestUrl,
	RequestUrlParam,
	RequestUrlResponse
} from 'obsidian';
import type { FetchOptions } from '../types';

/**
 * Delay utility for retry backoff
 */
function delay(ms: number): Promise<void> {
	return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Convert FetchOptions to Obsidian's RequestUrlParam
 */
function toRequestUrlParam(
	url: string,
	opts: FetchOptions
): RequestUrlParam {
	const param: RequestUrlParam = {
		url,
		method: opts.method ?? 'GET',
		headers: opts.headers as Record<string, string> | undefined,
		body: opts.body as string | ArrayBuffer | undefined,
		throw: false, // We'll handle errors ourselves
	};

	return param;
}

/**
 * Fetch with retry logic and exponential backoff
 * 
 * @param url - The URL to fetch
 * @param opts - Fetch options (method, headers, body, etc.)
 * @param retries - Number of retry attempts (default: 2)
 * @param backoffBaseMs - Base delay for exponential backoff (default: 200ms)
 * @returns RequestUrlResponse from Obsidian
 * @throws Error if all retry attempts fail
 */
export async function fetchWithRetry(
	url: string,
	opts: FetchOptions = {},
	retries = 2,
	backoffBaseMs = 200
): Promise<RequestUrlResponse> {
	let attempt = 0;
	const timeout = opts.timeoutMs ?? 5000;
	let lastError: Error;

	while (attempt <= retries) {
		try {
			return await fetchWithTimeout(url, opts, timeout);
		} catch (err) {
			lastError = err instanceof Error ? err : new Error(String(err));
			attempt++;

			// Don't retry on final attempt
			if (attempt > retries) {
				break;
			}

			// Calculate exponential backoff
			const backoff = backoffBaseMs * Math.pow(2, attempt - 1);
			await delay(backoff);
		}
	}

	throw lastError;
}

/**
 * Fetch with timeout using Obsidian's requestUrl
 * 
 * Note: Obsidian's requestUrl doesn't support AbortController,
 * so timeout is implemented via Promise.race
 * 
 * @param url - The URL to fetch
 * @param opts - Fetch options (method, headers, body, etc.)
 * @param timeoutMs - Timeout in milliseconds (default: 5000)
 * @returns RequestUrlResponse from Obsidian
 * @throws Error if request times out or returns status >= 400
 */
export async function fetchWithTimeout(
	url: string,
	opts: FetchOptions = {},
	timeoutMs = 5000
): Promise<RequestUrlResponse> {
	const requestPromise = requestUrl(toRequestUrlParam(url, opts));

	const timeoutPromise = new Promise<never>((_, reject) => {
		setTimeout(() => {
			reject(new Error(`Request timeout after ${timeoutMs}ms for ${url}`));
		}, timeoutMs);
	});

	const response = await Promise.race([requestPromise, timeoutPromise]);

	// Check if request was successful
	if (response.status >= 400) {
		const errorBody = response.text || response.json || 'Request failed';
		throw new Error(
			`HTTP ${response.status}: ${typeof errorBody === 'string' ? errorBody : JSON.stringify(errorBody)}`
		);
	}

	return response;
}

/**
 * Helper to check if a URL uses HTTPS
 * 
 * @param url - The URL to check
 * @returns true if URL starts with https://
 */
export function isSecureUrl(url: string): boolean {
	return url.startsWith('https://');
}

/**
 * Helper to extract hostname from URL
 * 
 * @param url - The URL to parse
 * @returns hostname or null if parsing fails
 */
export function getHostname(url: string): string | null {
	try {
		const match = url.match(/^https?:\/\/([^/:?#]+)/);
		return match ? match[1] : null;
	} catch {
		return null;
	}
}

/**
 * Helper to build query string from parameters
 * 
 * @param params - Object with query parameters
 * @returns URL-encoded query string (without leading '?')
 */
export function buildQueryString(params: Record<string, string | number | boolean>): string {
	return Object.entries(params)
		.filter(([_, value]) => value !== undefined && value !== null)
		.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
		.join('&');
}

/**
 * Helper to parse response headers case-insensitively
 * 
 * @param headers - Response headers from RequestUrlResponse
 * @param headerName - Header name to find (case-insensitive)
 * @returns header value or undefined if not found
 */
export function getHeader(headers: Record<string, string>, headerName: string): string | undefined {
	const lowerName = headerName.toLowerCase();
	
	for (const [key, value] of Object.entries(headers)) {
		if (key.toLowerCase() === lowerName) {
			return value;
		}
	}
	
	return undefined;
}