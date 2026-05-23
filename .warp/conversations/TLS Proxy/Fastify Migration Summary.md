# Vault Network TLS Proxy - Fastify Migration Summary

## Project Context

The Vault Network TLS Proxy is a self-hosted intermediary server for Obsidian plugins that:
- Accepts HTTPS requests from Obsidian plugins (which cannot use Node.js TLS modules)
- Validates request signatures using WebCrypto authentication
- Forwards requests with optional mTLS to backend services
- Maintains end-to-end encryption (E2EE) as a passthrough
- Provides rate limiting and security features

## Migration Completed

Successfully migrated from **Express** (barely maintained) to **Fastify** (actively maintained, performance-focused).

## Project Structure

```
vault-tls-proxy/
├── src/
│   ├── app.ts                 # Main Fastify app with plugins
│   ├── server.ts              # Server startup & graceful shutdown
│   ├── types.ts               # All TypeScript type definitions
│   ├── credential-utils.ts    # Signature verification & key management
│   ├── plugins/
│   │   └── config.ts          # Configuration plugin (loads env, sets up mTLS)
│   └── routes/
│       ├── proxy.ts           # POST /proxy - Main forwarding endpoint
│       ├── health.ts          # GET /health - Health check
│       └── register.ts        # POST /register - Public key registration
├── package.json
└── tsconfig.json
```

## Core Files

### `src/types.ts`
- Contains all exported interfaces and types
- Extends Fastify's types with custom decorators (`config`, `httpsAgent`)
- Defines request/response shapes for all endpoints

### `src/app.ts`
- Configures Fastify with security plugins: `helmet`, `cors`, `rate-limit`
- Uses `@fastify/autoload` to automatically load plugins and routes
- Rate limit: 100 requests per 15 minutes

### `src/server.ts`
- Initializes Fastify instance with Pino logger
- Starts server and handles graceful shutdown (SIGTERM/SIGINT)
- Displays startup banner with configuration

### `src/plugins/config.ts`
- Loads configuration from environment variables
- Creates HTTPS agent for mTLS if enabled
- Decorates Fastify instance with `config` and `httpsAgent`

### `src/routes/proxy.ts`
- Main endpoint: `POST /proxy`
- Verifies request signatures before forwarding
- Forwards requests with optional mTLS agent
- Returns proxied response with status, headers, and data

### `src/routes/health.ts`
- Health check endpoint: `GET /health`
- Returns status, mTLS state, uptime, timestamp

### `src/routes/register.ts`
- Public key registration: `POST /register`
- Validates JWK format
- Stores keys in filesystem (production should use database)

### `src/credential-utils.ts`
- `jwkToPem()` - Converts ECDSA P-256 JWK to PEM format
- `loadPublicKey()` - Loads registered public keys from filesystem
- `verifySignature()` - Verifies ECDSA signatures with replay attack prevention

## Key Features

### Security
- **WebCrypto Authentication**: ECDSA P-256 signatures
- **Replay Attack Prevention**: 5-minute timestamp window + nonce
- **Public Key Whitelist**: Optional allowlist via `ALLOWED_PUBLIC_KEYS`
- **Rate Limiting**: 100 req/15min per IP
- **Security Headers**: Via `@fastify/helmet`
- **CORS**: Configurable origins

### mTLS Support
- Optional mutual TLS to backend services
- Configurable via environment variables
- Certificates loaded at startup

### End-to-End Encryption
- Proxy acts as passthrough only
- Cannot decrypt payload (encrypted before reaching proxy)
- Maintains E2EE between plugin and peer vaults

### Logging
- Pino logger (Fastify built-in)
- Optional pretty printing in development
- Logs verification success, request duration, errors
- Does not log sensitive data (headers, bodies)

## Environment Variables

```bash
# Server
PORT=3000
HOST=0.0.0.0
NODE_ENV=production
LOG_LEVEL=info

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

## API Endpoints

### `POST /proxy`
Forward request with signature verification and optional mTLS.

**Request Headers:**
- `X-Vault-Public-Key-Id`: Sender's public key ID
- `X-Vault-Signature`: ECDSA signature (base64)
- `X-Vault-Timestamp`: Unix timestamp (ms)
- `X-Vault-Nonce`: Random nonce

**Request Body:**
```json
{
  "url": "https://peer.example.com/api/sync",
  "method": "POST",
  "headers": { "Content-Type": "application/json" },
  "data": "{\"encrypted\":\"...\"}"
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

### `GET /health`
Health check endpoint.

**Response:**
```json
{
  "status": "healthy",
  "mtls": false,
  "uptime": 12345,
  "timestamp": "2025-12-01T00:00:00Z"
}
```

### `POST /register`
Register public key with proxy.

**Request Body:**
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
  "publicKeyId": "abc123...",
  "message": "Public key registered successfully"
}
```

## Deployment

### Local Development
```bash
npm install
npm run dev
```

### Production Build
```bash
npm run build
npm start
```

### Deployment Targets
- Railway (recommended)
- Fly.io
- DigitalOcean App Platform
- AWS Lambda (via adapter)
- Self-hosted VPS

## Code Standards

The project follows strict TypeScript standards:
- ✅ No `require` (ESM only)
- ✅ No `any` types
- ✅ Minimal comments (self-documenting code)
- ✅ Built-in functionality over external packages
- ✅ Module headers for documentation
- ✅ Types exported in `types.ts`
- ✅ Concise but thorough

## Dependencies

### Production
- `fastify` - Web framework
- `@fastify/autoload` - Auto-load plugins/routes
- `@fastify/cors` - CORS support
- `@fastify/helmet` - Security headers
- `@fastify/rate-limit` - Rate limiting
- `fastify-plugin` - Plugin helper

### Development
- `typescript` - Type checking
- `tsx` - TypeScript execution
- `pino-pretty` - Pretty logging
- `@types/node` - Node.js types

## Technical Decisions

### Why Fastify?
- **Active Maintenance**: Express is barely maintained
- **Performance**: Faster than Express
- **TypeScript-First**: Better type definitions
- **Modern**: Async/await, promises throughout
- **Plugin Architecture**: Better code organization
- **Schema Validation**: Built-in (future enhancement)

### Why Autoload?
- Conventional file-based routing
- Automatic plugin registration
- Cleaner `app.ts` file
- Easier to add new routes

### Why Pino?
- Built into Fastify
- High performance
- Structured logging
- Production-ready

## Future Enhancements

### Potential Improvements
1. **Database Storage**: Replace filesystem with Redis/Postgres for public keys
2. **Schema Validation**: Add JSON schema validation to routes
3. **Metrics**: Add Prometheus metrics endpoint
4. **Tests**: Add unit and integration tests
5. **Docker**: Add Dockerfile and docker-compose
6. **CI/CD**: Add GitHub Actions workflow
7. **Documentation**: Add OpenAPI/Swagger docs

### Not Implemented (Yet)
- Persistent storage (uses filesystem)
- Request/response caching
- WebSocket support
- Multi-region deployment
- Automatic certificate rotation

## Known Limitations

1. **Public Key Storage**: Uses filesystem (not production-ready at scale)
2. **No Caching**: Every request hits backend
3. **Single Region**: No multi-region support
4. **No Retry Logic**: Failed requests don't retry
5. **No Circuit Breaker**: No protection against cascading failures

## Testing Locally

```bash
# Start server
npm run dev

# Test health endpoint
curl http://localhost:3000/health

# Test registration (requires valid JWK)
curl -X POST http://localhost:3000/register \
  -H "Content-Type: application/json" \
  -d '{"publicKeyId":"test","publicKeyJwk":{...}}'

# Test proxy (requires valid signature)
curl -X POST http://localhost:3000/proxy \
  -H "Content-Type: application/json" \
  -H "X-Vault-Public-Key-Id: test" \
  -H "X-Vault-Signature: ..." \
  -H "X-Vault-Timestamp: ..." \
  -H "X-Vault-Nonce: ..." \
  -d '{"url":"https://example.com","method":"GET"}'
```

## Integration with Obsidian Plugin

The plugin should:
1. Generate ECDSA P-256 key pair (WebCrypto)
2. Register public key: `POST /register`
3. Sign requests with private key
4. Send requests: `POST /proxy` with signature headers
5. Receive proxied responses

## Security Model

### Defense in Depth
1. **Layer 1**: HTTPS (Plugin → Proxy)
2. **Layer 2**: Request Signing (ECDSA)
3. **Layer 3**: End-to-End Encryption (E2EE)
4. **Layer 4**: Optional mTLS (Proxy → Backend)

### What Proxy Can See
- ❌ Source IP, destination URLs, request metadata
- ✅ Cannot see: Note content (E2EE encrypted)

### Privacy Considerations
- Open source (auditable)
- Self-hosting option (full control)
- Minimal logging (no bodies/headers)
- Ephemeral logs (rotate frequently)

## Conclusion

The migration from Express to Fastify is complete. The proxy server is production-ready for basic use, with clear paths for scaling and enhancement. The code follows modern TypeScript best practices and Fastify conventions.

**Next Steps**: Deploy to a platform (Railway recommended), add monitoring, and integrate with the Obsidian plugin.