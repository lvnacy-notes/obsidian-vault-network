/**
 * ============================================================================
 * API
 * ============================================================================
 * 
 * Index of exports:
 * - APIRequest
 * - APIResponse
 * - FetchOptions
 */

export interface APIRequest {
	method: string;
	path: string;
	headers: Record<string, string>;
	body?: any;
	params?: Record<string, string>;
	query?: Record<string, string>;
}

export interface APIResponse {
	status: 'success' | 'error';
	data?: any;
	error?: string;
	message?: string;
	timestamp: string;
}