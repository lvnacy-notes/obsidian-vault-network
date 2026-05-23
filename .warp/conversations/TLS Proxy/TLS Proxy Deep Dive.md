# TLS Proxy Service Deep Dive

## What is a TLS Proxy Service?

A TLS proxy is a lightweight intermediary server that:
1. Accepts standard HTTPS requests from your plugin
2. Adds TLS client certificates (mTLS)
3. Forwards requests to target APIs
4. Returns responses back to your plugin

```
┌─────────────────┐         ┌──────────────┐         ┌─────────────┐
│ Obsidian Plugin │────────>│  TLS Proxy   │────────>│  Peer Vault │
│   (Desktop/     │  HTTPS  │   Service    │  mTLS   │     API     │
│    Mobile)      │<────────│ (Node.js/etc)│<────────│             │
└─────────────────┘         └──────────────┘         └─────────────┘
```

## Deployment Options

### Option 1: Managed Service (Easiest for Users)

**You host it, users consume it:**

```
your-vault-proxy.example.com
├── Free tier: 1000 requests/day
├── Pro tier: Unlimited
└── Enterprise: Self-hosted option
```

**Pros:**
- ✅ Users just configure API key
- ✅ You control security updates
- ✅ Works on mobile out of the box
- ✅ Simplest user experience

**Cons:**
- ❌ You bear infrastructure costs
- ❌ You're a central point (trust + reliability)
- ❌ Need to scale with user growth
- ❌ Privacy concerns (you see all traffic)

**Cost Estimate:**
- Cloudflare Workers: Free tier → 100,000 requests/day
- AWS Lambda: ~$0.20 per million requests
- Railway/Fly.io: ~$5-20/month for small scale

### Option 2: Self-Hosted (Maximum Control)

**Users deploy their own proxy:**

```bash
# Your GitHub repo includes:
git clone https://github.com/your-username/vault-tls-proxy
cd vault-tls-proxy
npm install

# Configure certificates
cp .env.example .env
# Edit .env with certificate paths

# Deploy
npm run deploy  # Deploys to their chosen platform
```

**Pros:**
- ✅ No infrastructure costs for you
- ✅ Users control their data completely
- ✅ No central point of failure
- ✅ Privacy-focused

**Cons:**
- ❌ High barrier to entry for non-technical users
- ❌ Users must manage infrastructure
- ❌ Support burden ("proxy won't start")
- ❌ Version fragmentation

### Option 3: Hybrid (Best of Both Worlds)

**Default to your managed service, allow self-hosting:**

```typescript
// Plugin settings
interface VaultNetworkSettings {
    proxyMode: 'managed' | 'self-hosted' | 'direct';
    managedProxyUrl: 'https://vault-proxy.example.com';
    selfHostedProxyUrl?: string;
    apiKey: string;
}
```

**Pros:**
- ✅ Easy default for most users
- ✅ Advanced users can self-host
- ✅ Can monetize managed tier
- ✅ Reduces your support burden

**Cons:**
- ❌ Two code paths to maintain
- ❌ Still need to host managed service

## Mobile Support: YES! ✅

**The proxy works on mobile because:**

1. **Plugin → Proxy**: Standard HTTPS (works everywhere)
   - iOS: ✅ Full HTTPS support
   - Android: ✅ Full HTTPS support
   - Desktop: ✅ Full HTTPS support

2. **Proxy → Peer**: mTLS (proxy handles complexity)
   - Proxy runs on Node.js/Deno/server environment
   - Has full access to crypto libraries
   - Manages certificates centrally

**Mobile is actually easier with a proxy than without!**

## Implementation Examples

### Minimal Proxy (60 lines of code)

```typescript
// proxy-server.ts - Can run on Cloudflare Workers, Vercel, Railway, etc.
import { Hono } from 'hono';
import { cors } from 'hono/cors';

const app = new Hono();

app.use('/*', cors());

// Simple forwarding proxy
app.post('/proxy', async (c) => {
    const apiKey = c.req.header('X-Vault-API-Key');
    
    // Validate API key
    if (!await isValidApiKey(apiKey)) {
        return c.json({ error: 'Unauthorized' }, 401);
    }
    
    const body = await c.req.json();
    const { url, method, headers, data } = body;
    
    try {
        // Forward request (add mTLS here if needed)
        const response = await fetch(url, {
            method,
            headers: {
                ...headers,
                // Add client certificate headers if server supports it
                'X-Client-Cert': await getClientCert(apiKey),
            },
            body: data,
        });
        
        const responseData = await response.text();
        
        return c.json({
            status: response.status,
            headers: Object.fromEntries(response.headers),
            data: responseData,
        });
    } catch (error) {
        return c.json({ error: error.message }, 502);
    }
});

export default app;
```

### Plugin Integration

```typescript
// vault-client.ts
export class VaultClient {
    private proxyUrl: string;
    private apiKey: string;
    
    async syncWithPeer(peerId: string, note: NetworkNote): Promise<SyncResult> {
        const peerUrl = await this.getPeerUrl(peerId);
        
        // If proxy is configured, use it
        if (this.settings.proxyMode === 'managed' || this.settings.proxyMode === 'self-hosted') {
            return this.syncViaProxy(peerUrl, note);
        }
        
        // Otherwise, direct connection (development only)
        return this.syncDirect(peerUrl, note);
    }
    
    private async syncViaProxy(peerUrl: string, note: NetworkNote): Promise<SyncResult> {
        const proxyUrl = this.settings.proxyMode === 'managed' 
            ? this.settings.managedProxyUrl 
            : this.settings.selfHostedProxyUrl!;
        
        const response = await fetchWithTimeout(`${proxyUrl}/proxy`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Vault-API-Key': this.apiKey,
            },
            body: JSON.stringify({
                url: `${peerUrl}/sync`,
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                data: JSON.stringify(note),
            }),
        });
        
        const result = response.json;
        
        if (result.status >= 400) {
            throw new Error(`Sync failed: ${result.data}`);
        }
        
        return JSON.parse(result.data);
    }
}
```

## Deployment Platforms Comparison

| Platform | Free Tier | mTLS Support | Setup Difficulty | Mobile-Friendly |
|----------|-----------|--------------|------------------|-----------------|
| **Cloudflare Workers** | 100k req/day | ⚠️ Limited | Easy | ✅ Yes |
| **Vercel Edge Functions** | Generous | ⚠️ Limited | Very Easy | ✅ Yes |
| **AWS Lambda + API Gateway** | 1M req/month | ✅ Full | Medium | ✅ Yes |
| **Railway** | $5/month | ✅ Full | Easy | ✅ Yes |
| **Fly.io** | Free tier | ✅ Full | Medium | ✅ Yes |
| **Digital Ocean App Platform** | $5/month | ✅ Full | Easy | ✅ Yes |
| **Self-hosted VPS** | $5/month+ | ✅ Full | Hard | ✅ Yes |

**Recommendation: Start with Cloudflare Workers or Railway**
- Cloudflare: Best for high volume, stateless operations
- Railway: Best for full Node.js features, easier mTLS

## Privacy Considerations

### What the proxy can see:
- ❌ Source IP address
- ❌ Destination URLs
- ❌ Request/response headers
- ❌ Unencrypted request/response bodies

### What you can do about it:

#### 1. End-to-End Encryption (Recommended)
```typescript
// Plugin side
async function syncNote(note: NetworkNote): Promise<void> {
    // Encrypt note before sending to proxy
    const encrypted = await encryptNote(note, peerPublicKey);
    
    await syncViaProxy(peerUrl, encrypted);
}

// Peer side
async function receiveNote(encrypted: EncryptedNote): Promise<void> {
    // Decrypt after receiving from proxy
    const note = await decryptNote(encrypted, myPrivateKey);
}
```

**With E2EE, proxy sees:**
- ✅ Metadata (timestamps, sizes)
- ❌ Note content (encrypted)
- ❌ File attachments (encrypted)

#### 2. Zero-Knowledge Proxy Design
```typescript
// Proxy doesn't log sensitive data
app.post('/proxy', async (c) => {
    const { url, method } = body;
    
    // Log only metadata
    await logRequest({
        timestamp: Date.now(),
        method,
        destinationDomain: new URL(url).hostname, // Not full URL
        statusCode: response.status,
        // NO body, NO headers, NO full URL
    });
});
```

#### 3. Open Source + Audit
- ✅ Make proxy code open source
- ✅ Allow security audits
- ✅ Publish privacy policy
- ✅ Offer self-hosted option

## Recommendation for Vault Network

Based on your goals and constraints:

### Phase 1: Now (v0.1-0.5)
**No proxy, direct HTTPS + API keys**
```typescript
// Simple, works for development
settings: {
    proxyMode: 'direct', // Default
    apiKey: 'xxx'
}
```

### Phase 2: Early Adopters (v0.6-0.9)
**Add WebCrypto authentication (no proxy needed)**
```typescript
// Use your existing Secure Store plugin
import { SecureStore } from 'obsidian-secure-store';

async function authenticateRequest(url: string, body: string): Promise<Headers> {
    const keyPair = await SecureStore.getKeyPair('vault-network');
    const signature = await signRequest(keyPair.privateKey, url, body);
    
    return {
        'X-Public-Key-Id': keyPair.publicKeyId,
        'X-Signature': signature,
        'X-Timestamp': Date.now().toString(),
    };
}
```

**Benefits:**
- ✅ No infrastructure needed
- ✅ Works on mobile
- ✅ Integrates with Secure Store
- ✅ Strong authentication
- ✅ No proxy = no privacy concerns

### Phase 3: Production (v1.0+)
**Optional managed proxy for advanced features**
```typescript
settings: {
    proxyMode: 'direct' | 'managed' | 'self-hosted',
    managedProxyUrl: 'https://vault-proxy.example.com', // Optional
    selfHostedProxyUrl?: string, // For enterprises
}
```

**Use proxy for:**
- ✅ mTLS with legacy systems
- ✅ Rate limiting
- ✅ Analytics (anonymized)
- ✅ DDoS protection
- ✅ Certificate rotation

**But primary auth is still WebCrypto!**

## Cost Analysis

### If you host managed proxy:

**Free tier (1000 users, avg 100 req/day each):**
- Cloudflare Workers: $0 (under free tier)
- Railway: $5/month
- **Total: ~$5/month**

**Paid tier (10,000 users):**
- Cloudflare Workers: ~$25/month
- Railway: ~$50/month
- **Total: ~$75/month**

**Revenue model:**
- Free: Direct mode (no proxy)
- Pro ($5/month): Managed proxy + support
- Enterprise: Self-hosted setup assistance

## My Strong Recommendation

**Don't build the proxy service yet!**

Instead:

1. **Now**: Ship with direct HTTPS + API keys
2. **Next**: Add WebCrypto authentication (use your Secure Store!)
3. **Later**: Add optional proxy for enterprises who need mTLS

**Rationale:**
- WebCrypto authentication is 90% as secure as mTLS
- Works everywhere (desktop + mobile)
- No infrastructure costs
- No privacy concerns
- Faster time to market
- You can add proxy later without breaking changes

**When to add proxy:**
- User requests mTLS specifically
- Partnering with enterprises
- Need centralized rate limiting
- Want to monetize with managed tier

## Next Steps

Would you like me to:
1. ✅ Keep the simplified http-client.ts as-is (done!)
2. Show you how to integrate WebCrypto authentication with your Secure Store plugin?
3. Design the settings interface for future proxy support?
4. Create a mock proxy server for testing when you're ready?

Let me know which direction makes most sense for your current phase!