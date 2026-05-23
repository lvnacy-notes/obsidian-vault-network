export async function httpFetch(
	endpoint: string,
	path: string,
	options?: {
		method?: string;
		headers?: Record<string, string>;
		body?: string;
	}
): Promise<{ status: string; data?: unknown; error?: string }> {
	try {
		const url = `${endpoint}${path}`;
		const response = await fetch(url, {
			method: options?.method ?? 'GET',
			headers: {
				'Content-Type': 'application/json',
				...options?.headers
			},
			body: options?.body
		});
		
		const data = await response.json();
		
		return {
			status: response.ok ? 'success' : 'error',
			data: response.ok ? data : undefined,
			error: response.ok ? undefined : data.error || 'Request failed'
		};
	} catch (error) {
		return {
			status: 'error',
			error: error instanceof Error ? error.message : 'Unknown error'
		};
	}
}