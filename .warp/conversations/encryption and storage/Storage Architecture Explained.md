# Storage Architecture Explained

## Two Separate Storage Systems

### 1. StorageAdapter (General Cache/Persistence)

**Purpose:** Store non-sensitive data that needs to persist

**Location:** `.obsidian/plugins/vault-network/` (JSON files)

**Encryption:** ❌ No (plain text JSON)

**API:**
```typescript
interface StorageAdapter {
    getItem(key: string): Promise<string | null>;
    setItem(key: string, value: string): Promise<void>;
    removeItem(key: string): Promise<void>;
}
```

**Used By:**
- `VaultDiscoveryCoordinator` - Peer registry cache
- `ModuleRegistryService` - Module persistence
- `VaultRegistryCache` - Peer cache
- `InMemoryArchive` - Note cache (if persistence enabled)

**Example Data:**
```json
// .obsidian/plugins/vault-network/peer-cache.json
{
  "networkId": "abc-123",
  "peers": [
    {
      "vaultId": "vault-456",
      "vaultName": "Work Vault",
      "endpoint": "http://192.168.1.100:27124",
      "modules": [...]
    }
  ]
}
```

**Created By:**
```typescript
// archive/storage.ts
import { Vault } from 'obsidian';

export function createStorage(app: App): StorageAdapter {
    const adapter = app.vault.adapter;
    const configDir = app.vault.configDir;
    
    return {
        async getItem(key: string): Promise<string | null> {
            const path = `${configDir}/plugins/vault-network/${key}.json`;
            try {
                return await adapter.read(path);
            } catch {
                return null;
            }
        },
        
        async setItem(key: string, value: string): Promise<void> {
            const path = `${configDir}/plugins/vault-network/${key}.json`;
            await adapter.write(path, value);
        },
        
        async removeItem(key: string): Promise<void> {
            const path = `${configDir}/plugins/vault-network/${key}.json`;
            await adapter.remove(path);
        }
    };
}
```

---

### 2. SecureStoreManager (Encrypted Credentials)

**Purpose:** Store sensitive data (keys, secrets, tokens)

**Location:** Managed by Secure Store plugin (encrypted database)

**Encryption:** ✅ Yes (AES-256-GCM via Secure Store plugin)

**API:**
```typescript
class SecureStoreManager {
    async store(key: string, value: string): Promise<void>;
    async retrieve(key: string): Promise<string | null>;
    async remove(key: string): Promise<void>;
}
```

**Used By:**
- `VaultAuthManager` - Auth key pairs
- `VaultEncryptionManager` - Encryption key pairs

**Example Data (encrypted):**
```typescript
// Stored encrypted in Secure Store
secureStore.store('auth-public-key-jwk', JSON.stringify({
    kty: 'EC',
    crv: 'P-256',
    x: '...',
    y: '...'
}));

secureStore.store('auth-private-key-jwk', JSON.stringify({
    kty: 'EC',
    crv: 'P-256',
    x: '...',
    y: '...',
    d: '...'  // Private component - encrypted!
}));
```

---

## Architecture Diagram

```
┌────────────────────────────────────────────────────────────┐
│                     VaultClient                            │
│                                                            │
│  ┌──────────────────────┐  ┌────────────────────────────┐  │
│  │   General Storage    │  │   Secure Credentials       │  │
│  │   (StorageAdapter)   │  │   (SecureStoreManager)     │  │
│  └──────────┬───────────┘  └─────────────┬──────────────┘  │
└─────────────┼────────────────────────────┼─────────────────┘
              │                            │
              ↓                            ↓
    ┌─────────────────────┐    ┌──────────────────────┐
    │  Obsidian Vault     │    │  Secure Store Plugin │
    │  (Plain JSON files) │    │  (Encrypted DB)      │
    └─────────────────────┘    └──────────────────────┘
              │                            │
              ↓                            ↓
    ┌─────────────────────┐    ┌──────────────────────┐
    │ .obsidian/plugins/  │    │  Encrypted storage   │
    │ vault-network/      │    │  (AES-256-GCM)       │
    │ ├─ peer-cache.json  │    │                      │
    │ ├─ modules.json     │    │  Keys stored:        │
    │ └─ notes-cache.json │    │  • auth keys         │
    └─────────────────────┘    │  • encryption keys   │
                               │  • peer keys         │
                               └──────────────────────┘
```

---

## Data Flow Examples

### Example 1: Discovery (Uses StorageAdapter)

```typescript
// VaultDiscoveryCoordinator
constructor(
    config: DiscoveryConfig,
    storage: StorageAdapter,  // ← General cache storage
    // ... other params
) {
    this.registryCache = new VaultRegistryCache(networkId, storage);
}

// Load cached peers on startup
async startDiscovery() {
    // Reads from .obsidian/plugins/vault-network/peer-cache.json
    const cached = await this.registryCache.load();
    
    if (cached) {
        // Restore peers to in-memory registry
        for (const peer of cached.peers) {
            this.peerRegistry.addOrUpdatePeer(peer);
        }
    }
}

// Save peers periodically
async savePeers() {
    const peers = this.peerRegistry.getAllPeers();
    // Writes to .obsidian/plugins/vault-network/peer-cache.json
    await this.registryCache.save(this.vaultId, peers);
}
```

### Example 2: Authentication (Uses SecureStoreManager)

```typescript
// VaultAuthManager
constructor(private secureStore: SecureStoreManager) {}  // ← Encrypted storage

async generateKeyPair() {
    const keyPair = await crypto.subtle.generateKey(...);
    
    const publicKeyJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
    const privateKeyJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
    
    // Store in encrypted Secure Store
    await this.secureStore.store(
        'auth-public-key-jwk',
        JSON.stringify(publicKeyJwk)
    );
    
    await this.secureStore.store(
        'auth-private-key-jwk',
        JSON.stringify(privateKeyJwk)  // ← Private key encrypted!
    );
}
```

---

## VaultClient Usage

```typescript
// In client-utils.ts
export async function initializeVaultClient(
    plugin: VaultNetworkPlugin,
    archive: ArchiveInterface,
    settings: VaultNetworkSettings
): Promise<VaultClient> {
    
    // 1. Create general storage (cache/persistence)
    const storage = createStorage(plugin.app);  // ← StorageAdapter
    
    // 2. Create secure storage (credentials) - optional
    let secureStore: SecureStoreManager | undefined;
    if (settings.enableAuth || settings.enableE2EE) {
        secureStore = new SecureStoreManager(plugin.app);
        await secureStore.initialize();
    }
    
    // 3. Create vault client
    const client = new VaultClient({
        networkConfig: buildNetworkConfig(settings),
        clientConfig: buildClientConfig(settings),
        archive,
        storage,        // ← StorageAdapter (cache)
        httpFetch: createHttpFetch(plugin.app),
        getLocalEndpoint: createGetLocalEndpoint(settings),
        secureStore,    // ← SecureStoreManager (encrypted)
    });
    
    await client.initialize();
    return client;
}
```

---

## Summary

| Aspect | StorageAdapter | SecureStoreManager |
|--------|----------------|-------------------|
| **Purpose** | Cache & persistence | Encrypted credentials |
| **Location** | Vault files (`.obsidian/`) | Secure Store plugin DB |
| **Encrypted** | ❌ No | ✅ Yes (AES-256-GCM) |
| **API** | `getItem/setItem/removeItem` | `store/retrieve/remove` |
| **Data** | Peer cache, modules, notes | Keys, secrets, tokens |
| **Used By** | Discovery, sync, modules | Auth manager, encryption manager |
| **Optional** | ❌ Required | ✅ Optional |

---

## Your VaultClient Fix

Change this line:

```typescript
// WRONG
private storage: SecureStoreAdapter;

// CORRECT
private storage: StorageAdapter;
```

And make sure your types import:

```typescript
import {
    StorageAdapter,     // ← For cache/persistence
    // ... other types
} from '../types';

import { SecureStoreManager } from '../utils/secure-store-manager';  // ← For credentials
```

The confusion was mixing up these two separate storage systems!