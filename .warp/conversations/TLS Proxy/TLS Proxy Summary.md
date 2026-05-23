# Vault Network TLS Proxy - Focused Summary

## Problem Statement

Obsidian plugins run in a sandboxed Electron environment and cannot:
- Import Node.js built-in modules (`https`, `tls`, `crypto`)
- Create TLS agents
- Configure certificate validation
- Use client certificates for mTLS (mutual TLS)

**Traditional mTLS is impossible in Obsidian plugins.**

---

## Solution: Optional Proxy Server

A lightweight Node.js proxy that acts as an intermediary between Obsidian plugins and backend services requiring mTLS.

### Architecture

```
┌─────────────────┐         ┌──────────────┐         ┌─────────────┐
│ Obsidian Plugin │────────>│  TLS Proxy   │────────>│  Peer Vault │
│   (Desktop/     │  HTTPS  │   Service    │  mTLS   │     API     │
│    Mobile)      │<────────│ (Node.js)    │<────────│             │
└─────────────────┘         └──────────────┘         └─────────────┘
     Standard HTTPS           Certificate            Optional mTLS
     + Request Signing        Verification           to backends
```

---

## Key Design Principles

### 1. End-to-End Encryption Maintained
- Plugin encrypts notes BEFORE sending to proxy
- Proxy cannot decrypt payload (only routes it)
- Only sender and receiver can read content

### 2. Request Authentication
- Plugin signs requests with WebCrypto (ECDSA)
- Proxy verifies signature before forwarding
- Prevents unauthorized proxy usage

### 3. Optional Feature
- Direct P2P mode works without proxy
- Proxy only needed for:
  - Legacy systems requiring mTLS
  - Centralized rate limiting
  - Cross-NAT communication
  - Enterprise compliance

---

## Proxy Server Implementation

### Technology Stack
- **Runtime:** Node.js 20+
- **Framework:** Express.js
- **Features:**
  - Request signature verification
  - E2EE payload passthrough
  - Optional mTLS to backends
  - Rate limiting (100 req/15min per IP)
  - Health monitoring

### Core Endpoints

#### `/register` (POST)
Register vault's public key with proxy.

**Request:**
```json
{
  "publicKeyId": "abc123...",
  "publicKeyJwk": {
    "kty": "EC",
    "crv": "P-256",
    "x": "...",
    "y": "..."
  }
}
```

**Response:**
```json
{
  "success": true,
  "message": "Public key registered successfully"
}
```

#### `/proxy` (POST)
Forward request with optional mTLS.

**Request Headers:**
- `X-Vault-Public-Key-Id`: Sender's public key ID
- `X-Vault-Signature`: Request signature
- `X-Vault-Timestamp`: Unix timestamp
- `X-Vault-Nonce`: Random nonce

**Request Body:**
```json
{
  "url": "https://peer.example.com/api/notes/sync",
  "method": "POST",
  "headers": {
    "Content-Type": "application/json+encrypted"
  },
  "data": "{\"version\":\"1.0\",\"iv\":\"...\",\"data\":\"...\"}"
}
```

**Response:**
```json
{
  "status": 200,
  "statusText": "OK",
  "headers": {},
  "data": "..."
}
```

#### `/health` (GET)
Health check endpoint.

**Response:**
```json
{
  "status": "healthy",
  "mtls": false,
  "uptime": 12345,
  "timestamp": "2025-01-27T12:00:00Z"
}
```

---

## Deployment Options

### Option 1: Managed Service (You Host)

**Architecture:**
```
your-vault-proxy.example.com
├── Free tier: 1000 requests/day
├── Pro tier: $5/month unlimited
└── Enterprise: Self-hosted assistance
```

**Pros:**
- ✅ Users just configure API key
- ✅ You control updates
- ✅ Works on mobile immediately
- ✅ Simple user experience

**Cons:**
- ❌ Infrastructure costs (~$5-75/month)
- ❌ Central point (trust + reliability)
- ❌ Privacy concerns (you see traffic metadata)

**Cost Estimate:**
- Cloudflare Workers: Free (100k req/day)
- AWS Lambda: ~$0.20 per million requests
- Railway/Fly.io: ~$5-20/month
- DigitalOcean: ~$5/month VPS

### Option 2: Self-Hosted (Users Deploy)

**Architecture:**
```
User deploys to:
├── Railway (1-click)
├── Fly.io (CLI)
├── DigitalOcean App Platform
├── Self-hosted VPS
└── Docker container
```

**Pros:**
- ✅ No infrastructure costs for you
- ✅ Users control their data
- ✅ No central failure point
- ✅ Privacy-focused

**Cons:**
- ❌ High barrier for non-technical users
- ❌ Users manage infrastructure
- ❌ Support burden
- ❌ Version fragmentation

### Option 3: Hybrid (Recommended)

**Architecture:**
```
Settings:
├── Mode: Direct (default)
├── Mode: Managed Proxy (easy)
└── Mode: Self-Hosted Proxy (advanced)
```

**Pros:**
- ✅ Easy default for most users
- ✅ Advanced users can self-host
- ✅ Monetization via managed tier
- ✅ Reduces support burden

---

## Mobile Support

**Does the proxy work on mobile?**

### ✅ YES - Mobile is Actually Easier!

**Why:**
1. Plugin → Proxy uses standard HTTPS (works everywhere)
   - iOS: ✅ Full support
   - Android: ✅ Full support
   - Desktop: ✅ Full support

2. Proxy → Backend handles mTLS complexity
   - Proxy runs on server (has full Node.js)
   - Manages certificates centrally
   - No mobile limitations

**Mobile is simpler WITH proxy than direct P2P!**

---

## Security Model

### Layer 1: HTTPS (Plugin → Proxy)
- TLS 1.2+ encryption
- Certificate validation
- Standard web security

### Layer 2: Request Signing
- ECDSA P-256 signatures
- Timestamp + nonce (replay protection)
- Verifies sender identity

### Layer 3: End-to-End Encryption
- ECDH key exchange + AES-GCM-256
- Encrypted BEFORE reaching proxy
- Proxy cannot decrypt

### Layer 4: Optional mTLS (Proxy → Backend)
- Client certificates
- Certificate validation
- Server authentication

**Result:** Defense in depth - multiple security layers.

---

## Privacy Considerations

### What Proxy Can See:
- ❌ Source IP address
- ❌ Destination URLs
- ❌ Request timestamps
- ❌ Request sizes
- ❌ Metadata (not content)

### What Proxy Cannot See:
- ✅ Note content (E2EE encrypted)
- ✅ File attachments (E2EE encrypted)
- ✅ User credentials (signed, not sent)

### Privacy Enhancements:

#### 1. Zero-Knowledge Design
```typescript
// Only log non-sensitive metadata
await logRequest({
    timestamp: Date.now(),
    method,
    destinationDomain: new URL(url).hostname,  // Not full URL
    statusCode: response.status,
    // NO body, NO headers, NO full paths
});
```

#### 2. Open Source + Auditable
- Proxy code fully open source
- Security audits available
- Self-hosting option for paranoid users

#### 3. Ephemeral Logs
- Logs rotate every 24 hours
- No long-term storage
- Compliance-friendly

---

## Configuration

### Environment Variables

```bash
# Server
PORT=3000
NODE_ENV=production

# mTLS (optional)
ENABLE_MTLS=false
CLIENT_CERT_PATH=./certs/client-cert.pem
CLIENT_KEY_PATH=./certs/client-key.pem
CA_CERT_PATH=./certs/ca-cert.pem

# Security
ALLOWED_PUBLIC_KEYS=  # Comma-separated (empty = allow all)
LOG_REQUESTS=true

# Storage
PUBLIC_KEYS_DIR=./public-keys
```

### Plugin Settings

```typescript
interface VaultNetworkSettings {
    // Communication mode
    clientMode: 'direct' | 'proxy';
    
    // Proxy URL (if mode is 'proxy')
    proxyUrl?: string;  // e.g., 'https://vault-proxy.example.com'
    
    // Security
    enableAuth: boolean;   // Always true
    enableE2EE: boolean;   // Always true
}
```

---

## Deployment Guide (Quick Start)

### Railway (Easiest)

```bash
# 1. Install Railway CLI
npm install -g @railway/cli

# 2. Login
railway login

# 3. Deploy
railway up

# 4. Set environment variables in dashboard
# 5. Get public URL
railway domain
```

**Cost:** $5/month minimum  
**Time:** 5 minutes

### Fly.io (Free Tier)

```bash
# 1. Install flyctl
curl -L https://fly.io/install.sh | sh

# 2. Login
flyctl auth login

# 3. Launch
flyctl launch

# 4. Set secrets
flyctl secrets set ENABLE_MTLS=false

# 5. Deploy
flyctl deploy
```

**Cost:** Free tier, then $1.94/month  
**Time:** 10 minutes

### DigitalOcean App Platform

```bash
# 1. Create account at digitalocean.com
# 2. Go to Apps → Create App
# 3. Connect GitHub repository
# 4. Configure:
#    - Environment: Node.js
#    - Build: npm install && npm run build
#    - Run: npm start
# 5. Add environment variables
# 6. Deploy
```

**Cost:** $5/month  
**Time:** 15 minutes

---

## Proxy vs. Direct Mode Comparison

| Feature | Direct Mode | Proxy Mode |
|---------|-------------|------------|
| **Setup** | None | Deploy proxy server |
| **Cost** | Free | $0-$75/month |
| **Latency** | Lowest (P2P) | +50-100ms (hop) |
| **mTLS** | ❌ No | ✅ Yes (at proxy) |
| **Mobile** | ✅ Works | ✅ Works better |
| **NAT Traversal** | ⚠️ May fail | ✅ Always works |
| **Privacy** | ✅ Best | ⚠️ Proxy sees metadata |
| **Authentication** | ✅ WebCrypto | ✅ WebCrypto |
| **Encryption** | ✅ E2EE | ✅ E2EE |
| **Rate Limiting** | ❌ Client-side | ✅ Proxy enforces |

---

## Recommendation Timeline

### Phase 1: Now (v0.1-0.5)
**Ship with Direct Mode Only**
- WebCrypto authentication
- End-to-end encryption
- No proxy needed
- Simplest UX

**Why:**
- 90% of users don't need mTLS
- No infrastructure costs
- Works everywhere (mobile + desktop)
- Can add proxy later

### Phase 2: Early Adopters (v0.6-0.9)
**Add Self-Hosted Proxy Option**
- Document deployment
- Provide Docker image
- Support tech-savvy users
- Gather feedback

**Why:**
- Learn proxy usage patterns
- Find issues before managed service
- Build community
- Test scalability

### Phase 3: Production (v1.0+)
**Launch Managed Proxy Service**
- Free tier: 1000 req/day
- Pro tier: $5/month unlimited
- Enterprise: Self-hosted support

**Why:**
- Monetization strategy
- Better UX for non-technical users
- Competitive advantage
- Sustainable business model

---

## Monitoring & Maintenance

### Health Checks
```bash
# Check proxy health
curl https://your-proxy.example.com/health

# Expected response
{
  "status": "healthy",
  "mtls": false,
  "uptime": 12345
}
```

### Metrics (Optional)
```typescript
// Add Prometheus metrics
import { register, Counter, Histogram } from 'prom-client';

const requestCounter = new Counter({
    name: 'proxy_requests_total',
    help: 'Total proxy requests'
});

const requestDuration = new Histogram({
    name: 'proxy_request_duration_seconds',
    help: 'Request duration'
});
```

### Logging
```bash
# Railway
railway logs

# Fly.io
flyctl logs

# Self-hosted
pm2 logs vault-proxy
```

---

## Troubleshooting

### Issue: "Invalid signature"
**Causes:**
- Clock skew (>5 minutes)
- Public key not registered
- Request modified in transit

**Solution:**
```bash
# Sync time
sudo ntpdate -s time.nist.gov

# Re-register key
curl -X POST https://proxy.example.com/register \
  -d '{"publicKeyId": "...", "publicKeyJwk": {...}}'
```

### Issue: "Request timeout"
**Causes:**
- Target server slow/down
- Network issues
- Rate limiting

**Solution:**
- Check target health
- Increase timeout
- Check rate limits

### Issue: mTLS not working
**Causes:**
- Certificate expired
- Wrong certificate path
- CA mismatch

**Solution:**
```bash
# Verify certificate
openssl x509 -in cert.pem -text -noout
openssl verify -CAfile ca.pem cert.pem
```

---

## Cost Analysis

### Free Tier (1000 users, 100 req/day each)
- Cloudflare Workers: $0 (under limit)
- Railway: $5/month
- **Total: ~$5/month**

### Paid Tier (10,000 users)
- Cloudflare Workers: ~$25/month
- Railway: ~$50/month
- **Total: ~$75/month**

### Revenue Model
- Free: Direct mode (no proxy)
- Pro: $5/month (managed proxy)
- Enterprise: Self-hosted setup

**Break-even:** ~100 paid users

---

## Key Takeaways

### For Implementation:
1. ✅ Start with direct mode (no proxy)
2. ✅ Add proxy as optional feature later
3. ✅ E2EE ensures privacy even with proxy
4. ✅ WebCrypto provides strong authentication
5. ✅ Mobile support is excellent

### For Users:
1. Default: Direct P2P (simple, free)
2. Advanced: Self-hosted proxy (control, privacy)
3. Easy: Managed proxy (convenience, $5/month)

### For Business:
1. No infrastructure costs initially
2. Self-hosted option validates market
3. Managed service = recurring revenue
4. Enterprise tier = higher margins

---

## Conclusion

The TLS proxy design provides:
- ✅ Solution for mTLS in Obsidian constraints
- ✅ Excellent mobile support
- ✅ End-to-end encryption maintained
- ✅ Flexible deployment options
- ✅ Monetization opportunity
- ✅ Works everywhere

**Not required for launch, but enables advanced use cases and future revenue.**