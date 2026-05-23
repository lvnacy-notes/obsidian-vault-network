# TLS Implementation Strategies for Obsidian Plugins

## The Challenge

Obsidian plugins run in a sandboxed Electron environment and cannot:
- Import Node.js built-in modules (`https`, `tls`, `crypto`)
- Access the Node.js TLS agent directly
- Configure certificate validation at the HTTP client level
- Use standard mTLS (mutual TLS) authentication

## Strategy 1: Proxy Service (Recommended for Production)

### Architecture
```
[Obsidian Plugin] --HTTPS--> [TLS Proxy Service] --mTLS--> [Target API]
```

### Implementation

**Proxy Service (Node.js/Deno/Bun):**
```typescript
// proxy-server.ts
import https from 'https';
import express from 'express';
import fs from 'fs';

const app = express();

// Load client certificates for mTLS
const httpsAgent = new https.Agent({
    cert: fs.readFileSync('./client-cert.pem'),
    key: fs.readFileSync('./client-key.pem'),
    ca: fs.readFileSync('./ca-cert.pem'),
    rejectUnauthorized: true,
});

// Proxy endpoint
app.post('/proxy', async (req, res) => {
    const { url, method, headers, body } = req.body;
    
    // Validate request (API key, rate limiting, etc.)
    const apiKey = req.headers['x-api-key'];
    if (!isValidApiKey(apiKey)) {
        return res.status(401).json({ error: 'Unauthorized' });
    }
    
    try {
        // Forward request with mTLS
        const response = await fetch(url, {
            method,
            headers,
            body,
            agent: httpsAgent,
        });
        
        const data = await response.text();
        res.status(response.status).send(data);
    } catch (error) {
        res.status(502).json({ error: 'Proxy error' });
    }
});

app.listen(3000);
```

**Plugin Client:**
```typescript
// In your Obsidian plugin
async function callSecureAPI(endpoint: string, data: any): Promise<any> {
    const proxyUrl = 'https://your-proxy.example.com/proxy';
    
    const response = await fetchWithTimeout(proxyUrl, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-API-Key': await getProxyApiKey(), // Stored securely
        },
        body: JSON.stringify({
            url: `https://secure-api.example.com${endpoint}`,
            method: 'POST',
            body: JSON.stringify(data),
        }),
    });
    
    return response.json;
}
```

### Pros
- ✅ Full TLS control (mTLS, custom CA, certificate pinning)
- ✅ Can update certificates without plugin updates
- ✅ Centralized security management
- ✅ Rate limiting and logging
- ✅ Works across all platforms

### Cons
- ❌ Additional infrastructure to maintain
- ❌ Single point of failure (mitigate with load balancing)
- ❌ Network hop adds latency
- ❌ Proxy needs to be highly available

## Strategy 2: Electron IPC Bridge (Desktop Only)

### Architecture
```
[Obsidian Plugin] --IPC--> [Main Process] --Node.js TLS--> [Target API]
```

### Implementation

**Main Process Handler (requires Obsidian cooperation):**
```typescript
// This would need to be added to Obsidian's main process
// Currently NOT POSSIBLE without modifying Obsidian itself

import { ipcMain } from 'electron';
import https from 'https';
import fs from 'fs';

ipcMain.handle('secure-request', async (event, options) => {
    const { url, method, headers, body, certPath, keyPath } = options;
    
    const agent = new https.Agent({
        cert: fs.readFileSync(certPath),
        key: fs.readFileSync(keyPath),
    });
    
    return new Promise((resolve, reject) => {
        const req = https.request(url, { method, headers, agent }, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => resolve({ status: res.statusCode, data }));
        });
        
        req.on('error', reject);
        if (body) req.write(body);
        req.end();
    });
});
```

**Plugin Client:**
```typescript
// In Obsidian plugin (if IPC bridge existed)
async function callSecureAPI(url: string): Promise<any> {
    const electron = require('electron');
    const response = await electron.ipcRenderer.invoke('secure-request', {
        url,
        certPath: '/path/to/cert.pem',
        keyPath: '/path/to/key.pem',
    });
    return JSON.parse(response.data);
}
```

### Pros
- ✅ No external infrastructure
- ✅ Native Node.js TLS support
- ✅ Low latency

### Cons
- ❌ **NOT CURRENTLY POSSIBLE** - requires Obsidian core changes
- ❌ Desktop only (no mobile support)
- ❌ Security risk if not properly sandboxed
- ❌ Certificate management on each client

## Strategy 3: WebCrypto API + Custom Protocol

### Architecture
```
[Obsidian Plugin] --WebCrypto--> [Custom Auth] --HTTPS--> [Target API]
```

### Implementation

Instead of using TLS client certificates, use application-level authentication with WebCrypto:

```typescript
// Generate key pair (one-time setup)
async function generateKeyPair(): Promise<CryptoKeyPair> {
    return await crypto.subtle.generateKey(
        {
            name: 'ECDSA',
            namedCurve: 'P-256',
        },
        true,
        ['sign', 'verify']
    );
}

// Sign request
async function signRequest(
    privateKey: CryptoKey,
    method: string,
    url: string,
    body: string
): Promise<string> {
    const message = `${method}:${url}:${body}`;
    const encoder = new TextEncoder();
    const data = encoder.encode(message);
    
    const signature = await crypto.subtle.sign(
        {
            name: 'ECDSA',
            hash: 'SHA-256',
        },
        privateKey,
        data
    );
    
    return btoa(String.fromCharCode(...new Uint8Array(signature)));
}

// Make authenticated request
async function callSecureAPI(endpoint: string, data: any): Promise<any> {
    const privateKey = await loadPrivateKey(); // From secure storage
    const publicKeyId = await getPublicKeyId(); // Registered with server
    
    const body = JSON.stringify(data);
    const signature = await signRequest(privateKey, 'POST', endpoint, body);
    
    const response = await fetchWithTimeout(endpoint, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-Public-Key-Id': publicKeyId,
            'X-Signature': signature,
            'X-Timestamp': Date.now().toString(),
        },
        body,
    });
    
    return response.json;
}
```

**Server-side verification:**
```typescript
// API server
app.post('/api/secure', async (req, res) => {
    const publicKeyId = req.headers['x-public-key-id'];
    const signature = req.headers['x-signature'];
    const timestamp = req.headers['x-timestamp'];
    
    // Check timestamp to prevent replay attacks
    if (Math.abs(Date.now() - parseInt(timestamp)) > 300000) { // 5 minutes
        return res.status(401).json({ error: 'Request expired' });
    }
    
    // Load public key from database
    const publicKey = await getPublicKey(publicKeyId);
    
    // Verify signature
    const message = `${req.method}:${req.path}:${JSON.stringify(req.body)}`;
    const isValid = await verifySignature(publicKey, message, signature);
    
    if (!isValid) {
        return res.status(401).json({ error: 'Invalid signature' });
    }
    
    // Process request
    res.json({ success: true });
});
```

### Pros
- ✅ Works in Obsidian sandbox
- ✅ No external infrastructure required
- ✅ Cross-platform (desktop + mobile)
- ✅ WebCrypto is well-supported

### Cons
- ❌ Custom protocol (not standard mTLS)
- ❌ Requires server-side changes
- ❌ Key management complexity
- ❌ Not transparent to existing APIs

## Strategy 4: Certificate-in-Header (Workaround)

### Implementation

For APIs that support it, pass certificate data in headers:

```typescript
async function callAPIWithCertHeader(url: string, cert: string): Promise<any> {
    const response = await fetchWithTimeout(url, {
        headers: {
            'X-Client-Certificate': cert, // PEM-encoded certificate
            'X-Client-Key-Signature': await signWithKey(url, cert),
        },
    });
    
    return response.json;
}
```

### Pros
- ✅ Simple implementation
- ✅ Works in Obsidian

### Cons
- ❌ Not standard TLS
- ❌ Requires custom server support
- ❌ Less secure (cert in headers)
- ❌ Not widely supported

## Recommendation Matrix

| Use Case | Recommended Strategy | Rationale |
|----------|---------------------|-----------|
| Production P2P sync | **Strategy 1: Proxy** | Most secure, manageable |
| Internal company use | **Strategy 1: Proxy** | Centralized cert management |
| Open-source project | **Strategy 3: WebCrypto** | No infrastructure dependency |
| Simple authentication | **Standard OAuth/JWT** | Use existing web standards |
| Desktop-only enterprise | **Request Electron IPC** | If Obsidian adds support |

## Implementation Recommendation for Vault Network

For your Vault Network project, I recommend:

### Phase 1: Development (Current)
- Use standard HTTPS with API keys
- No mTLS during development
- Focus on protocol and sync logic

### Phase 2: Production (Future)
- **Primary**: Deploy TLS proxy service (Strategy 1)
  - Use AWS API Gateway or Cloudflare Workers
  - Managed certificates via AWS Certificate Manager
  - API key authentication to proxy
  - Proxy handles mTLS to peer vaults

- **Fallback**: WebCrypto authentication (Strategy 3)
  - For P2P connections without infrastructure
  - Request signing for each API call
  - Public key registry in discovery service

### Example Hybrid Architecture

```typescript
// config.ts
export const TLS_CONFIG = {
    useProxy: true, // Toggle for development/production
    proxyUrl: 'https://vault-proxy.your-domain.com',
    fallbackToWebCrypto: true,
};

// vault-client.ts
async function syncWithPeer(peerId: string, data: any): Promise<any> {
    if (TLS_CONFIG.useProxy) {
        return syncViaProxy(peerId, data);
    } else if (TLS_CONFIG.fallbackToWebCrypto) {
        return syncWithWebCrypto(peerId, data);
    } else {
        return syncDirect(peerId, data); // Development only
    }
}
```

## Security Considerations

1. **Key Storage**: Use Obsidian's secure storage (localStorage is encrypted at rest)
2. **Key Rotation**: Implement periodic key rotation
3. **Certificate Revocation**: Monitor and revoke compromised certificates
4. **Audit Logging**: Log all security-related events
5. **Rate Limiting**: Prevent abuse at proxy or application level

## Next Steps

1. Start with simple HTTPS + API keys
2. Plan proxy infrastructure architecture
3. Implement WebCrypto fallback
4. Test thoroughly before enabling mTLS
5. Document security model for users