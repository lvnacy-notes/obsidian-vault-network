# RequestUrlResponse Migration Guide

## API Differences

### Standard Fetch Response
```typescript
const response: Response = await fetch(url);

// Methods
const text = await response.text();
const json = await response.json();
const blob = await response.blob();
const buffer = await response.arrayBuffer();

// Properties
response.ok;           // boolean
response.status;       // number
response.statusText;   // string
response.headers;      // Headers object (iterable)
```

### Obsidian RequestUrlResponse
```typescript
const response: RequestUrlResponse = await requestUrl({ url });

// Direct properties (no await needed!)
const text = response.text;           // string
const json = response.json;           // any (parsed JSON)
const buffer = response.arrayBuffer;  // ArrayBuffer

// Properties
response.status;       // number
response.headers;      // Record<string, string>
```

## Migration Examples

### Example 1: Simple GET Request

**Before (fetch):**
```typescript
async function getVaultInfo(url: string): Promise<VaultInfo> {
    const response = await fetch(url);
    
    if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    
    const data = await response.json();
    return data as VaultInfo;
}
```

**After (requestUrl):**
```typescript
async function getVaultInfo(url: string): Promise<VaultInfo> {
    const response = await fetchWithTimeout(url);
    
    // response.status >= 400 already throws in fetchWithTimeout
    // but you can add additional checks if needed
    
    return response.json as VaultInfo;
}
```

### Example 2: POST with JSON Body

**Before (fetch):**
```typescript
async function syncNote(url: string, note: NetworkNote): Promise<void> {
    const response = await fetch(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(note),
    });
    
    if (!response.ok) {
        const error = await response.text();
        throw new Error(`Sync failed: ${error}`);
    }
}
```

**After (requestUrl):**
```typescript
async function syncNote(url: string, note: NetworkNote): Promise<void> {
    const response = await fetchWithTimeout(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(note),
    });
    
    // Error handling is done in fetchWithTimeout
    // response.text is available directly if needed
}
```

### Example 3: Handling Headers

**Before (fetch):**
```typescript
async function checkAuth(url: string, token: string): Promise<boolean> {
    const response = await fetch(url, {
        headers: {
            'Authorization': `Bearer ${token}`,
        },
    });
    
    // Headers is an iterable object
    const rateLimit = response.headers.get('X-RateLimit-Remaining');
    return response.ok;
}
```

**After (requestUrl):**
```typescript
async function checkAuth(url: string, token: string): Promise<boolean> {
    const response = await fetchWithTimeout(url, {
        headers: {
            'Authorization': `Bearer ${token}`,
        },
    });
    
    // Headers is a plain object
    const rateLimit = response.headers['x-ratelimit-remaining'];
    return response.status < 400;
}
```

### Example 4: Binary Data (File Upload)

**Before (fetch):**
```typescript
async function uploadFile(url: string, file: ArrayBuffer): Promise<string> {
    const response = await fetch(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/octet-stream',
        },
        body: file,
    });
    
    const result = await response.json();
    return result.fileId;
}
```

**After (requestUrl):**
```typescript
async function uploadFile(url: string, file: ArrayBuffer): Promise<string> {
    const response = await fetchWithTimeout(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/octet-stream',
        },
        body: file,
    });
    
    // JSON already parsed
    return response.json.fileId;
}
```

### Example 5: Error Handling with Retry

**Before (fetch):**
```typescript
async function fetchWithRetry(url: string, retries = 3): Promise<any> {
    for (let i = 0; i < retries; i++) {
        try {
            const response = await fetch(url);
            if (response.ok) {
                return await response.json();
            }
            
            if (response.status >= 500) {
                // Server error, retry
                continue;
            }
            
            // Client error, don't retry
            throw new Error(`HTTP ${response.status}`);
        } catch (error) {
            if (i === retries - 1) throw error;
        }
    }
}
```

**After (requestUrl):**
```typescript
async function fetchWithRetry(url: string, retries = 3): Promise<any> {
    for (let i = 0; i < retries; i++) {
        try {
            const response = await fetchWithTimeout(url);
            return response.json;
        } catch (error) {
            // fetchWithTimeout throws for status >= 400
            // Parse error to check if it's retriable
            const errorMsg = error instanceof Error ? error.message : String(error);
            
            if (errorMsg.includes('HTTP 5') || errorMsg.includes('timeout')) {
                // Server error or timeout, retry
                if (i < retries - 1) continue;
            }
            
            throw error;
        }
    }
}
```

## Common Patterns

### Pattern: Response Validation

```typescript
interface ApiResponse<T> {
    success: boolean;
    data?: T;
    error?: string;
}

async function callApi<T>(url: string): Promise<T> {
    const response = await fetchWithTimeout(url);
    const apiResponse = response.json as ApiResponse<T>;
    
    if (!apiResponse.success) {
        throw new Error(apiResponse.error || 'API request failed');
    }
    
    if (!apiResponse.data) {
        throw new Error('Missing data in API response');
    }
    
    return apiResponse.data;
}
```

### Pattern: Streaming Large Responses

**Note:** RequestUrlResponse loads entire response into memory. For large files, consider:

```typescript
async function downloadLargeFile(url: string): Promise<ArrayBuffer> {
    // RequestUrlResponse automatically handles this
    const response = await fetchWithTimeout(url, {}, 30000); // 30s timeout
    return response.arrayBuffer;
}

// If file is too large, you may need to implement chunking at the server level
// Obsidian's requestUrl doesn't support streaming
```

## Type Safety Improvements

```typescript
// Create a typed wrapper for your API
interface VaultNetworkAPI {
    getVault(id: string): Promise<VaultInfo>;
    syncNote(note: NetworkNote): Promise<SyncResult>;
    discover(): Promise<VaultInfo[]>;
}

class VaultNetworkClient implements VaultNetworkAPI {
    constructor(private baseUrl: string, private apiKey: string) {}
    
    private async request<T>(
        endpoint: string,
        options: FetchOptions = {}
    ): Promise<T> {
        const url = `${this.baseUrl}${endpoint}`;
        const response = await fetchWithTimeout(url, {
            ...options,
            headers: {
                'Authorization': `Bearer ${this.apiKey}`,
                'Content-Type': 'application/json',
                ...options.headers,
            },
        });
        
        return response.json as T;
    }
    
    async getVault(id: string): Promise<VaultInfo> {
        return this.request<VaultInfo>(`/vaults/${id}`);
    }
    
    async syncNote(note: NetworkNote): Promise<SyncResult> {
        return this.request<SyncResult>('/notes/sync', {
            method: 'POST',
            body: JSON.stringify(note),
        });
    }
    
    async discover(): Promise<VaultInfo[]> {
        return this.request<VaultInfo[]>('/discover');
    }
}
```

## Key Takeaways

1. **No async for response body**: `response.json`, `response.text`, and `response.arrayBuffer` are already resolved
2. **Headers are plain objects**: Use bracket notation instead of `.get()`
3. **Error handling is simpler**: Status >= 400 throws automatically in our wrapper
4. **Type safety**: Cast `response.json` to your expected type
5. **No streaming**: Entire response loaded into memory