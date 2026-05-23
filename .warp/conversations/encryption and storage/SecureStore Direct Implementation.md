# SecureStore Direct Usage - Proper Implementation

## The Problem with Adapters

**Original flawed approach:**
```typescript
// BAD: Trying to shoehorn SecureStore into StorageAdapter
class SecureStoreAdapter implements StorageAdapter {
    async getItem(key: string): Promise<string | null>
    async setItem(key: string, value: string): Promise<void>
    async removeItem(key: string): Promise<void>
}

// BAD: Trying to pack everything into one call
await this.secureStore.setItem(
    'namespace',
    'key',
    JSON.stringify({ publicKeyJwk, privateKeyJwk, publicKeyId })
);
```

**Problems:**
- ❌ SecureStore doesn't have namespaces - it's already namespaced!
- ❌ Unnecessary adapter overhead
- ❌ Wrong method signatures
- ❌ Trying to pack multiple values into one stringified blob

## The Right Approach

**Use SecureStore directly with individual keys:**

```typescript
// GOOD: Store each piece separately
await this.secureStore.store('auth-public-key-jwk', JSON.stringify(publicKeyJwk));
await this.secureStore.store('auth-private-key-jwk', JSON.stringify(privateKeyJwk));
await this.secureStore.store('auth-public-key-id', publicKeyId);
```

**Benefits:**
- ✅ Each key stored individually
- ✅ Easy to retrieve specific pieces
- ✅ Easy to update individual parts
- ✅ Proper use of SecureStore API
- ✅ No unnecessary adapters

## Implementation Details

### VaultAuthManager Keys

```typescript
private static readonly KEYS = {
    PUBLIC_KEY_JWK: 'auth-public-key-jwk',
    PRIVATE_KEY_JWK: 'auth-private-key-jwk',
    PUBLIC_KEY_ID: 'auth-public-key-id',
};
```

**Storage:**
```typescript
// Store key pair
await this.secureStore.store(
    VaultAuthManager.KEYS.PUBLIC_KEY_JWK,
    JSON.stringify(publicKeyJwk)
);

await this.secureStore.store(
    VaultAuthManager.KEYS.PRIVATE_KEY_JWK,
    JSON.stringify(privateKeyJwk)
);

await this.secureStore.store(
    VaultAuthManager.KEYS.PUBLIC_KEY_ID,
    publicKeyId
);
```

**Retrieval:**
```typescript
// Load key pair
const publicKeyJwkStr = await this.secureStore.retrieve(
    VaultAuthManager.KEYS.PUBLIC_KEY_JWK
);
const privateKeyJwkStr = await this.secureStore.retrieve(
    VaultAuthManager.KEYS.PRIVATE_KEY_JWK
);
const publicKeyId = await this.secureStore.retrieve(
    VaultAuthManager.KEYS.PUBLIC_KEY_ID
);

if (!publicKeyJwkStr || !privateKeyJwkStr || !publicKeyId) {
    return null; // No keys stored yet
}

const publicKeyJwk = JSON.parse(publicKeyJwkStr);
const privateKeyJwk = JSON.parse(privateKeyJwkStr);
```

### VaultEncryptionManager Keys

```typescript
private static readonly KEYS = {
    PUBLIC_KEY_JWK: 'enc-public-key-jwk',
    PRIVATE_KEY_JWK: 'enc-private-key-jwk',
};
```

**Storage:**
```typescript
await this.secureStore.store(
    VaultEncryptionManager.KEYS.PUBLIC_KEY_JWK,
    JSON.stringify(publicKeyJwk)
);

await this.secureStore.store(
    VaultEncryptionManager.KEYS.PRIVATE_KEY_JWK,
    JSON.stringify(privateKeyJwk)
);
```

### Peer Keys Storage

**Authentication keys:**
```typescript
// Store peer's auth public key
const keyName = `peer-auth-key:${publicKeyId}`;
await this.secureStore.store(keyName, JSON.stringify(publicKeyJwk));

// Retrieve peer's auth public key
const jwkString = await this.secureStore.retrieve(`peer-auth-key:${publicKeyId}`);
const jwk = JSON.parse(jwkString);
```

**Encryption keys:**
```typescript
// Store peer's encryption public key
const keyName = `peer-enc-key:${vaultId}`;
await this.secureStore.store(keyName, JSON.stringify(publicKeyJwk));

// Retrieve peer's encryption public key
const stored = await this.secureStore.retrieve(`peer-enc-key:${vaultId}`);
const jwk = JSON.parse(stored);
```

## Key Naming Conventions

All keys stored in SecureStore use clear, prefixed names:

| Purpose | Key Name | Example |
|---------|----------|---------|
| Own auth public key | `auth-public-key-jwk` | Single instance |
| Own auth private key | `auth-private-key-jwk` | Single instance |
| Own auth key ID | `auth-public-key-id` | Single instance |
| Own encryption public key | `enc-public-key-jwk` | Single instance |
| Own encryption private key | `enc-private-key-jwk` | Single instance |
| Peer auth key | `peer-auth-key:{publicKeyId}` | One per peer |
| Peer encryption key | `peer-enc-key:{vaultId}` | One per peer |

## VaultClient Integration (No Adapter!)

```typescript
export class VaultClient {
    private secureStore: SecureStoreManager | null = null;
    private authManager: VaultAuthManager | null = null;
    private encryptionManager: VaultEncryptionManager | null = null;
    
    constructor(deps: VaultClientDependencies) {
        this.secureStore = deps.secureStore || null;
        
        // Initialize security if SecureStore provided
        if (this.secureStore) {
            this.initializeSecurity();
        }
    }
    
    private initializeSecurity(): void {
        if (!this.secureStore) return;
        
        // Pass SecureStore directly - no adapter needed!
        this.authManager = new VaultAuthManager(this.secureStore);
        this.encryptionManager = new VaultEncryptionManager(this.secureStore);
        this.authenticatedHttp = new AuthenticatedHttpClient(this.authManager);
    }
}
```

## SecureStore Namespace

The SecureStore is already namespaced to `vault-network` when created:

```typescript
// In SecureStoreManager initialization
this.keyStore = await secureStorePlugin.createStore(
    'vault-network'  // ← Namespace is here
);
```

So all keys stored via `this.secureStore.store(key, value)` are automatically in the `vault-network` namespace. No need to include namespace in individual keys!

## Comparison: Old vs New

### Old (Flawed) Approach

```typescript
// ❌ Trying to use generic StorageAdapter pattern
class SecureStoreAdapter implements StorageAdapter {
    async getItem(key: string): Promise<string | null> {
        return await this.secureStore.retrieve(key);
    }
    async setItem(key: string, value: string): Promise<void> {
        await this.secureStore.store(key, value);
    }
    async removeItem(key: string): Promise<void> {
        await this.secureStore.remove(key);
    }
}

// ❌ Confusing method call with wrong signature
await this.secureStore.setItem(
    'namespace',
    'key-pair',
    JSON.stringify({ publicKeyJwk, privateKeyJwk, publicKeyId })
);
```

### New (Correct) Approach

```typescript
// ✅ Use SecureStore directly
this.authManager = new VaultAuthManager(this.secureStore);

// ✅ Store each piece individually
await this.secureStore.store('auth-public-key-jwk', JSON.stringify(publicKeyJwk));
await this.secureStore.store('auth-private-key-jwk', JSON.stringify(privateKeyJwk));
await this.secureStore.store('auth-public-key-id', publicKeyId);
```

## Benefits of Direct Approach

1. **Simpler Code**: No unnecessary adapter layer
2. **Clearer Intent**: Each store call is explicit
3. **Easier Updates**: Can update individual keys without touching others
4. **Proper API Usage**: Uses SecureStore as designed
5. **Better Error Handling**: Failures are more granular
6. **Performance**: No adapter overhead

## Migration Checklist

- [x] Remove `SecureStoreAdapter` class
- [x] Update `VaultAuthManager` to use SecureStore directly
- [x] Update `VaultEncryptionManager` to use SecureStore directly
- [x] Update `VaultClient` to pass SecureStore without adapter
- [x] Store each key piece individually
- [x] Use consistent key naming conventions
- [x] Add console logs for key operations

## Testing

```typescript
// Test auth manager
const secureStore = new SecureStoreManager(app);
await secureStore.initialize();

const authManager = new VaultAuthManager(secureStore);
await authManager.initialize();

const keys = await authManager.getPublicKeyInfo();
console.log('Auth Key ID:', keys.publicKeyId);

// Test encryption manager
const encManager = new VaultEncryptionManager(secureStore);
await encManager.initialize();

const encKey = await encManager.getPublicKey();
console.log('Encryption Key:', encKey);

// Test peer key storage
await authManager.registerPeerPublicKey('peer-123', peerAuthKey);
await encManager.storePeerPublicKey('vault-456', peerEncKey);

// Verify keys are retrievable
const peerAuthKey = await authManager.getPublicKeyForPeer('peer-123');
const peerEncKey = await encManager.getPeerPublicKey('vault-456');
```

## Summary

✅ **No adapters needed** - SecureStore used directly
✅ **Individual keys** - Each piece stored separately  
✅ **Clear naming** - Consistent key name conventions
✅ **Proper API** - Uses SecureStore as designed
✅ **Simple code** - Less complexity, fewer layers

The direct approach is cleaner, simpler, and properly uses the SecureStore API!