# Migration Mapping: Carnival Network → Vault Network

**Version:** 2.0.0  
**Purpose:** Reference guide for translating old concepts to new system  
**Status:** Week 1 Complete

---

## Core Concept Mapping

| Old Concept (Carnival) | New Concept (Vault Network) | Rationale |
|------------------------|----------------------------|-----------|
| Performer | Vault | Direct: A vault is the network node |
| Territory | Type | Clear: Type categorizes modules across vaults |
| Act | Note | Simple: Notes are what get synced |
| Troupe | Network | Accurate: Collection of vaults |
| Ring | Module | Specific: Functional unit within vault |

---

## Type System Mapping

### Old: Carnival Types → New: Network Types

```typescript
// OLD
CarnivalAct → NetworkNote
CarnivalPerformer → VaultInfo
CarnivalPerformerInterface → VaultClient (class)
Territory → typeName (string field)
ActService → NoteSyncService
HttpRegistryService → VaultDiscoveryCoordinator
```

### File Location Mapping

| Old File | New File | Status |
|----------|----------|--------|
| `src/types/public/acts-types.ts` | `src/types/note-types.ts` | ✅ Created |
| `src/types/public/carnival-client-types.ts` | `src/types/vault-types.ts` | ✅ Created |
| `src/types/public/carnival-grounds-types.ts` | `src/types/module-types.ts` | ✅ Created |
| `src/network/carnival-performer.ts` | `src/network/vault-client.ts` | 🔜 Week 3 |
| `src/network/services/act-service.ts` | `src/network/services/note-sync-service.ts` | 🔜 Week 4 |
| `src/network/services/http-registry-service.ts` | `src/network/discovery/vault-discovery-coordinator.ts` | ✅ Created |

---

## Method Mapping

### Lifecycle Methods

| Old Method | New Method | Notes |
|------------|------------|-------|
| `joinCarnival(performerId, ...)` | `registerVault(vaultName)` | Returns VaultClient instance |
| `leaveRing()` | `unregister()` | Clean disconnect from network |
| `establishTerritory(territory)` | `registerModule(moduleId, typeName)` | Type-based instead of territory |
| `scoutTerritories(territory)` | `discoverType(typeName)` | Find vaults with type |

### Data Operations

| Old Method | New Method | Notes |
|------------|------------|-------|
| `createAct(params)` | `createNote(request)` | Simplified parameters |
| `broadcastAct(act)` | `syncNote(note)` | Clearer intent |
| `queryActs(options)` | `queryNotes(options)` | Same filtering capability |
| `countActs(options)` | `countNotes(options)` | Count with filters |
| `performSearch(options)` | `searchNotes(query)` | Full-text search |

### Network Operations

| Old Method | New Method | Notes |
|------------|------------|-------|
| `getCarnivalTopology()` | `getNetworkInfo()` | Network structure |
| `getConnectedPerformersCount()` | `getPeerCount()` | Active vaults |
| `getRecentActivity(hours)` | `getRecentNotes(since)` | Time-based query |
| `generateAnalytics()` | `getNetworkStats()` | Network statistics |

---

## Data Structure Mapping

### Act → Note

```typescript
// OLD: CarnivalAct
interface CarnivalAct {
    id: string;
    title: string;
    territory: string;           // ❌ Removed
    actType: 'changelog' | 'conversation'; // ❌ Limited types
    content: string;
    metadata: Record<string, unknown>;
    createdAt: string;
    status: 'active' | 'archived' | 'deleted';
    syncPreferences: {...};
}

// NEW: NetworkNote
interface NetworkNote {
    id: string;
    vaultId: string;            // ✅ Origin tracking
    moduleId: string;           // ✅ Source module
    typeName: string;           // ✅ Open-ended types
    title: string;
    content: string;
    metadata: NoteMetadata;     // ✅ Structured metadata
    syncInfo: NoteSyncInfo;     // ✅ Detailed sync tracking
    createdAt: string;
    updatedAt: string;          // ✅ Update tracking
}
```

### Performer → Vault

```typescript
// OLD: CarnivalPerformer (internal state)
class CarnivalPerformer {
    private performerId: string;
    private territory: string;   // ❌ Single territory
    private actService: ActService;
    private queryService: CarnivalQueryService;
    private performerCache: PersistentPerformerCache;
}

// NEW: VaultInfo (data) + VaultClient (operations)
interface VaultInfo {
    vaultId: string;
    vaultName: string;
    networkId: string;          // ✅ Network membership
    endpoint?: string;
    modules: ModuleInfo[];      // ✅ Multiple modules
    capabilities: VaultCapabilities;
    status: VaultStatus;
    metadata: VaultMetadata;
}

class VaultClient {
    // Simplified, single-purpose client
    async registerVault(name: string): Promise<string>
    async registerModule(moduleId: string, typeName: string): Promise<void>
    async syncNote(note: NetworkNote): Promise<SyncResult>
    async pullNotes(typeName: string): Promise<NetworkNote[]>
}
```

---

## Configuration Mapping

### Old: Carnival Configuration

```typescript
interface CarnivalConfig {
    territories: string[];       // ❌ Pre-defined territories
    performer: {
        id: string;
        capabilities: string[];
    };
    registry: {
        endpoint: string;        // ❌ Central registry
    };
}
```

### New: Network Configuration

```typescript
interface NetworkConfig {
    identity: {
        networkId: string;       // ✅ Network identity
        networkName: string;
    };
    discovery: {
        localDiscovery: {...};   // ✅ Decentralized discovery
        bridgeMode?: {...};
    };
    security: {...};
    sync: {...};
}
```

---

## API Endpoint Mapping

### Old Carnival API → New Vault API

| Old Endpoint | New Endpoint | Change |
|-------------|--------------|--------|
| `GET /api/acts` | `GET /api/notes` | Renamed |
| `POST /api/acts` | `POST /api/notes` | Renamed |
| `GET /api/acts/:id` | `GET /api/notes/:id` | Renamed |
| `GET /api/territories` | `GET /api/types` | Renamed concept |
| `GET /api/carnival/status` | `GET /api/network/status` | Renamed |
| `POST /api/search` | `POST /api/notes/search` | More specific path |
| `GET /api/analytics` | `GET /api/network/stats` | Renamed |
| ❌ No equivalent | `POST /api/vaults/register` | ✅ New |
| ❌ No equivalent | `POST /api/modules/register` | ✅ New |
| ❌ No equivalent | `GET /api/discovery/peers` | ✅ New |

---

## Storage/Cache Mapping

### Old: Carnival Storage Keys

```
carnival:performer:{id}
carnival:territory:{name}
carnival:acts:{territory}
carnival:cache:performers
```

### New: Vault Storage Keys

```
vault:network:{networkId}
vault:info:{vaultId}
vault:modules:{vaultId}
vault:notes:{moduleId}
vault:peers:registry
vault:sync:state
```

---

## Event/Metric Names

### Old Carnival Metrics → New Vault Metrics

| Old Metric | New Metric | Type |
|-----------|------------|------|
| `carnival.acts.created` | `vault.notes.created` | Counter |
| `carnival.acts.broadcast` | `vault.notes.synced` | Counter |
| `carnival.territories.established` | `vault.modules.registered` | Counter |
| `carnival.performers.connected` | `vault.peers.connected` | Gauge |
| `carnival.network.requests` | `vault.network.requests` | Counter |

---

## Migration Checklist for Week 1

### Type System ✅ Complete
- [x] Created `network-core.ts` - Network identity and configuration
- [x] Created `vault-types.ts` - Vault information and status
- [x] Created `module-types.ts` - Module and Type definitions
- [x] Created `note-types.ts` - Note and sync types
- [x] Created `discovery-types.ts` - Discovery protocol types
- [x] Created `MIGRATION-MAPPING.md` - This document

### Validation ✅ Complete
- [x] All types compile without errors
- [x] No circular dependencies
- [x] Consistent naming conventions
- [x] Complete documentation in types
- [x] Migration mapping documented

### Next Steps (Week 2)
- [ ] Implement VaultDiscoveryCoordinator
- [ ] Implement LocalDiscoveryService
- [ ] Implement PeerRegistryService
- [ ] Implement GossipProtocolService
- [ ] Test discovery between two vaults

---

## Quick Reference: Common Translations

When updating code, use these quick translations:

```typescript
// FIND & REPLACE PATTERNS

// Classes
CarnivalPerformer → VaultClient
ActService → NoteSyncService
CarnivalQueryService → (Remove - functionality distributed)

// Types
CarnivalAct → NetworkNote
Territory → typeName
performer → vault
act → note

// Methods
joinCarnival → registerVault
establishTerritory → registerModule
broadcastAct → syncNote
scoutTerritories → discoverType

// Imports
import { CarnivalAct } from './carnival-types'
→ import { NetworkNote } from './note-types'

import { CarnivalPerformer } from './carnival-performer'
→ import { VaultClient } from './vault-client'
```

---

## Notes for Developers

### Key Differences to Remember

1. **No Central Registry**: Old system had HTTP registry. New system uses peer-to-peer discovery.

2. **Multiple Modules per Vault**: Old system: one performer = one territory. New system: one vault can have many modules of different types.

3. **Type-Based Organization**: Old system grouped by "territories" (opaque). New system uses "types" (explicit categorization).

4. **Simplified Client**: Old `CarnivalPerformer` had 5+ services. New `VaultClient` is lean with clear responsibilities.

5. **Explicit Sync**: Old system auto-broadcast. New system requires explicit sync operations.

### Migration Safety

- All old code remains in codebase until Week 6
- No deletion of working code until new system verified
- Each week builds incrementally
- Can rollback to previous week if needed

---

**Document Status:** Week 1 Complete ✅  
**Last Updated:** 2025-01-24  
**Next Review:** Week 2 Start