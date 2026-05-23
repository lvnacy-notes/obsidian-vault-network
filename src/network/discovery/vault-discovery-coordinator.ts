/**
 * ============================================================================
 * VAULT DISCOVERY COORDINATOR
 * ============================================================================
 * 
 * The main entry point for the vault discovery system. Orchestrates all peer
 * discovery mechanisms and maintains the peer registry.
 * 
 * ROLE IN SYSTEM:
 * This coordinator manages four discovery mechanisms:
 * 1. Local Discovery - UDP multicast for same-network vaults
 * 2. Bridge Mode - HTTP-based discovery for cross-internet vaults
 * 3. Manual Peers - User-configured vault endpoints
 * 4. Gossip Protocol - Transitive peer discovery
 * 
 * ARCHITECTURE:
 * ┌─────────────────────────────────────────┐
 * │  VaultDiscoveryCoordinator              │
 * │                                         │
 * │  - Starts/stops discovery services      │
 * │  - Manages peer registry lifecycle      │
 * │  - Handles cache persistence            │
 * │  - Provides peer query API              │
 * └─────────────┬───────────────────────────┘
 *               │
 *               ├─> LocalDiscoveryService (UDP multicast)
 *               ├─> PeerRegistryService (storage & queries)
 *               ├─> GossipProtocolService (transitive discovery)
 *               └─> VaultRegistryCache (persistence)
 * 
 * RESPONSIBILITIES:
 * 
 * 1. Discovery Lifecycle:
 *    - Initialize all configured discovery methods
 *    - Start UDP multicast if enabled
 *    - Connect to bridge vaults if configured
 *    - Connect to manual peer endpoints
 *    - Start gossip protocol for transitive discovery
 *    - Clean shutdown and cache save
 * 
 * 2. Peer Registry:
 *    - Route peer announcements to registry
 *    - Maintain peer online/offline status
 *    - Prune stale peers (no heartbeat)
 *    - Query peers by type, status, etc.
 * 
 * 3. Cache Management:
 *    - Load cached peers on startup
 *    - Periodically save peer registry to cache (every 2 minutes)
 *    - Restore network state across restarts
 *    - Validate cache by network ID
 * 
 * 4. Bridge Coordination:
 *    - Connect to publicly accessible bridge vaults
 *    - Register this vault with bridge
 *    - Retrieve peer lists from bridge
 *    - Enable cross-internet discovery
 * 
 * 5. Manual Peer Connection:
 *    - Connect to user-configured endpoints
 *    - Query vault info from manual peers
 *    - Add to registry with 'manual' discovery method
 * 
 * DISCOVERY FLOW:
 * 
 * On Startup:
 * 1. Load cached peers from disk (immediate availability)
 * 2. Start local discovery (UDP multicast announcements)
 * 3. Connect to bridge vaults (if configured)
 * 4. Connect to manual peers (if configured)
 * 5. Start gossip protocol (transitive discovery)
 * 6. Begin periodic cache saves (every 2 min)
 * 
 * During Operation:
 * - Local discoveries → added to registry as 'local-broadcast'
 * - Bridge discoveries → added as 'bridge'
 * - Gossip discoveries → added as 'gossip'
 * - Manual connections → added as 'manual'
 * - Heartbeats update peer lastHeartbeat timestamp
 * - Stale peers pruned automatically (90s timeout)
 * 
 * On Shutdown:
 * 1. Stop UDP multicast
 * 2. Stop gossip protocol
 * 3. Stop peer registry pruning
 * 4. Final cache save to disk
 * 5. Clean shutdown
 * 
 * DEPENDENCIES:
 * - LocalDiscoveryService - UDP multicast discovery
 * - PeerRegistryService - Peer storage and queries
 * - GossipProtocolService - Peer-to-peer gossip
 * - VaultRegistryCache - Persistent storage
 * - httpFetch - Network requests (provided by caller)
 * - Storage - File system access (provided by Obsidian)
 * 
 * CALLBACKS:
 * - onPeerAdded(peer) - Called when new peer discovered
 * - onPeerRemoved(vaultId) - Called when peer pruned
 * 
 * USAGE:
 * ```typescript
 * const coordinator = new VaultDiscoveryCoordinator(
 *     config,
 *     localVaultId,
 *     localVaultName,
 *     networkId,
 *     () => getEndpoint(),       // Local HTTP endpoint
 *     () => getModules(),         // Current modules
 *     httpFetch,                  // Network request function
 *     storage                     // File system storage
 * );
 * 
 * await coordinator.startDiscovery();
 * 
 * // Query peers
 * const allPeers = coordinator.getAllPeers();
 * const onlinePeers = coordinator.getOnlinePeers();
 * const changelogPeers = coordinator.getPeersByType('changelog');
 * const specificPeer = coordinator.getPeer(vaultId);
 * 
 * // Record heartbeat
 * coordinator.recordHeartbeat(vaultId);
 * 
 * // Get statistics
 * const stats = coordinator.getStats();
 * 
 * // Share peer list (for gossip)
 * const peers = await coordinator.sharePeerList(requestingVaultId);
 * 
 * await coordinator.stopDiscovery();
 * ```
 * 
 * CONFIGURATION:
 * ```typescript
 * const config: DiscoveryConfig = {
 *     localDiscovery: {
 *         enabled: true,
 *         multicastAddress: '239.255.42.1',
 *         port: 6789,
 *         announceInterval: 30000,  // 30 seconds
 *         ttl: 128
 *     },
 *     bridgeMode: {
 *         actAsBridge: false,
 *         publicEndpoint: undefined,
 *         relayEnabled: false
 *     },
 *     knownPeers: [
 *         { vaultId: 'vault-123', endpoint: 'https://vault.example.com' }
 *     ]
 * };
 * ```
 * 
 * @module vault-discovery-coordinator
 * @category Network/Discovery
 */

import { LocalDiscovery } from './local-discovery';
import { PeerRegistry } from './peer-registry';
import { GossipProtocol } from './gossip-protocol';
import { VaultRegistryCache } from '../cache/vault-registry-cache';
import {
	DiscoveryConfig,
	DiscoveryStats,
	FetchResponse,
	ModuleAnnouncement,
	PeerAnnouncement,
	PeerRegistryEntry,
	RequestOptions,
	StorageAdapter,
	VaultInfo
} from '../../types';

/**
 * Coordinates all discovery mechanisms
 * Main entry point for vault discovery system
 */
export class VaultDiscoveryCoordinator {
	private cacheTimer: NodeJS.Timeout | null = null;
	private isRunning = false;
	private gossipProtocol: GossipProtocol;
	private localDiscovery: LocalDiscovery | null = null;
	private peerRegistry: PeerRegistry;
	private registryCache: VaultRegistryCache;
	
	constructor(
		config: DiscoveryConfig,
		localVaultId: string,
		localVaultName: string,
		networkId: string,
		getLocalEndpoint: () => string,
		getLocalModules: () => ModuleAnnouncement[],
		httpFetch: (endpoint: string, path: string, options?: RequestOptions) => Promise<FetchResponse>,
		storage: StorageAdapter
	) {
		// Initialize peer registry
		this.peerRegistry = new PeerRegistry(
			networkId,
			(peer) => this.onPeerAdded(peer),
			(vaultId) => this.onPeerRemoved(vaultId)
		);

		// Initialize registry cache
		this.registryCache = new VaultRegistryCache(networkId, storage);
		
		// Initialize gossip protocol
		this.gossipProtocol = new GossipProtocol(
			this.peerRegistry,
			localVaultId,
			networkId,
			httpFetch
		);
	}
	
	async startDiscovery(): Promise<void> {
		if (this.isRunning) {
			return;
		}
		
		console.log('Starting vault discovery...');

		// Load cached peers first
		await this.loadCachedPeers();
		
		// Start peer registry
		this.peerRegistry.start();
		
		// Start local discovery if enabled
		if (this.config.localDiscovery.enabled) {
			this.localDiscovery = new LocalDiscovery(
				this.config.localDiscovery,
				this.localVaultId,
				this.localVaultName,
				this.networkId,
				getLocalEndpoint,
				getLocalModules,
				(announcement) => this.handlePeerAnnouncement(announcement)
			);
			
			await this.localDiscovery.start();
		}
		
		// Start gossip protocol
		this.gossipProtocol.start();

		// Start periodic cache saves
		this.startCacheSync();
		
		// Connect to manual peers if configured
		if (this.config.knownPeers && this.config.knownPeers.length > 0) {
			await this.connectToManualPeers();
		}
		
		// Connect to bridge vaults if configured
		if (this.config.bridgeMode?.actAsBridge === false && this.config.bridgeMode?.publicEndpoint) {
			await this.connectToBridge(this.config.bridgeMode.publicEndpoint);
		}
		
		this.isRunning = true;
		console.log('Vault discovery started');
	}
	
	async stopDiscovery(): Promise<void> {
		if (!this.isRunning) {
			return;
		}
		
		console.log('Stopping vault discovery...');
		
		if (this.localDiscovery) {
			await this.localDiscovery.stop();
			this.localDiscovery = null;
		}
		
		this.gossipProtocol.stop();
		this.peerRegistry.stop();

		// Stop cache sync
		if (this.cacheTimer) {
			clearInterval(this.cacheTimer);
			this.cacheTimer = null;
		}
		
		// Save final state to cache
		await this.savePeersToCache();
		
		this.isRunning = false;
		console.log('Vault discovery stopped');
	}

	private async loadCachedPeers(): Promise<void> {
		const cached = await this.registryCache.load();
		
		if (!cached?.peers) {
			console.log('No cached peers found');
			return;
		}
		
		// Restore peers to registry
		for (const peer of cached.peers) {
			this.peerRegistry.addOrUpdatePeer(
				{
					messageType: 'announcement',
					messageId: '',
					networkId: this.networkId,
					vaultId: peer.vaultId,
					vaultName: peer.vaultName,
					endpoint: peer.endpoint,
					modules: peer.modules,
					timestamp: peer.lastSeen,
					capabilities: {
						canRelay: false,
						canSync: true,
						supportedProtocols: ['http', 'https']
					}
				},
				peer.discoveredVia,
				peer.discoveredFrom
			);
		}
		
		console.log(`Restored ${cached.peers.length} peers from cache`);
	}
	
	private async savePeersToCache(): Promise<void> {
		const peers = this.peerRegistry.getAllPeers();
		await this.registryCache.save(this.localVaultId, peers);
	}
	
	private startCacheSync(): void {
		// Save peers to cache every 2 minutes
		this.cacheTimer = setInterval(() => {
			this.savePeersToCache().catch(error => {
				console.error('Error saving peers to cache', error);
			});
		}, 120000);
	}
	
	private handlePeerAnnouncement(announcement: PeerAnnouncement): void {
		this.peerRegistry.addOrUpdatePeer(
			announcement,
			'local-broadcast'
		);
	}
	
	private async connectToManualPeers(): Promise<void> {
		if (!this.config.knownPeers) {
			throw new Error('Known Peers data is empty');
		}

		for (const peer of this.config.knownPeers) {
			try {
				// Query peer for their info
				const response = await this.httpFetch(peer.endpoint, '/api/vaults/info');
				
				if (response.status === 'success') {
					const vaultInfo: VaultInfo = response.data;
					
					this.peerRegistry.addOrUpdatePeer(
						{
							messageType: 'announcement',
							messageId: '',
							networkId: this.networkId,
							vaultId: vaultInfo.vaultId,
							vaultName: vaultInfo.vaultName,
							endpoint: peer.endpoint,
							modules: vaultInfo.modules ?? [],
							timestamp: new Date().toISOString(),
							capabilities: {
								canRelay: false,
								canSync: true,
								supportedProtocols: ['http', 'https']
							}
						},
						'manual'
					);
				}
			} catch (err) {
				console.error(`Failed to connect to manual peer ${peer.endpoint}:`, err);
			}
		}
	}
	
	private async connectToBridge(bridgeEndpoint: string): Promise<void> {
		try {
			// Register ourselves with bridge
			await this.httpFetch(bridgeEndpoint, '/api/discovery/register', {
				method: 'POST',
				body: JSON.stringify({
					vaultId: this.localVaultId,
					vaultName: this.localVaultName,
					networkId: this.networkId,
					endpoint: this.getLocalEndpoint(),
					modules: this.getLocalModules()
				})
			});
			
			// Get peers from bridge
			const peerList = await this.gossipProtocol.queryPeerList(bridgeEndpoint);
			
			for (const peer of peerList) {
				if (peer.vaultId !== this.localVaultId) {
					this.peerRegistry.addOrUpdatePeer(
						{
							messageType: 'announcement',
							messageId: '',
							networkId: this.networkId,
							vaultId: peer.vaultId,
							vaultName: peer.vaultName,
							endpoint: peer.endpoint,
							modules: peer.modules,
							timestamp: new Date().toISOString(),
							capabilities: {
								canRelay: false,
								canSync: true,
								supportedProtocols: ['http', 'https']
							}
						},
						'bridge'
					);
				}
			}
			
			console.log(`Connected to bridge at ${bridgeEndpoint}`);
		} catch (err) {
			console.error(`Failed to connect to bridge ${bridgeEndpoint}:`, err);
		}
	}
	
	private onPeerAdded(peer: PeerRegistryEntry): void {
		console.log(`Peer added: ${peer.vaultName} (${peer.vaultId}) via ${peer.discoveredVia}`);
	}
	
	private onPeerRemoved(vaultId: string): void {
		console.log(`Peer removed: ${vaultId}`);
	}
	
	// Public API
	
	getAllPeers(): PeerRegistryEntry[] {
		return this.peerRegistry.getAllPeers();
	}
	
	getOnlinePeers(): PeerRegistryEntry[] {
		return this.peerRegistry.getOnlinePeers();
	}
	
	getPeersByType(typeName: string): PeerRegistryEntry[] {
		return this.peerRegistry.getPeersByType(typeName);
	}
	
	getPeer(vaultId: string): PeerRegistryEntry | undefined {
		return this.peerRegistry.getPeer(vaultId);
	}
	
	recordHeartbeat(vaultId: string): void {
		this.peerRegistry.recordHeartbeat(vaultId);
	}
	
	getStats(): DiscoveryStats {
		return this.peerRegistry.getStats();
	}
	
	async sharePeerList(requestingVaultId: string): Promise<PeerRegistryEntry[]> {
		return await this.gossipProtocol.sharePeerList(requestingVaultId);
	}

	/**
	 * Get peer registry (for API handlers)
	 */
	getPeerRegistry(): PeerRegistry {
		return this.peerRegistry;
	}
	
	/**
	 * Get cache instance
	 */
	getCache(): VaultRegistryCache {
		return this.registryCache;
	}
}