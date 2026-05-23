/**
 * ============================================================================
 * PEER REGISTRY
 * ============================================================================
 * 
 * Manages the in-memory registry of discovered vault peers. Handles peer
 * lifecycle (add, update, timeout, prune) and provides query operations.
 * 
 * ROLE IN SYSTEM:
 * This is the single source of truth for all known peers in the network.
 * All discovery mechanisms (local, bridge, gossip, manual) route peers here.
 * 
 * PEER LIFECYCLE:
 * 1. Discovery - Peer announced via any discovery mechanism
 * 2. Storage - Added to in-memory registry with metadata
 * 3. Updates - Endpoint, modules, status updated as announcements arrive
 * 4. Heartbeat - lastHeartbeat timestamp updated periodically
 * 5. Timeout - Peer marked offline after 90s of no heartbeat
 * 6. Pruning - Peer removed after 5 minutes offline
 * 
 * DISCOVERY METHOD PRIORITY:
 * - local-broadcast > bridge > gossip > manual
 * - If peer discovered locally, that method takes priority
 * - Ensures most direct connection route is preferred
 * 
 * RESPONSIBILITIES:
 * - Store peer information (ID, name, endpoint, modules, status)
 * - Track discovery method for each peer
 * - Update peer timestamps on heartbeats
 * - Mark peers offline after timeout (90s)
 * - Prune stale peers after extended timeout (5 min)
 * - Query peers by various criteria (type, status, etc.)
 * - Emit events on peer add/remove (optional callbacks)
 * 
 * DEPENDENCIES:
 * None - pure in-memory storage and queries
 * 
 * USAGE:
 * ```typescript
 * const registry = new PeerRegistry(
 *     networkId,
 *     (peer) => console.log('Peer added:', peer.vaultName),
 *     (vaultId) => console.log('Peer removed:', vaultId)
 * );
 * 
 * registry.start(); // Begins pruning timer
 * 
 * // Add peer from announcement
 * registry.addOrUpdatePeer(announcement, 'local-broadcast');
 * 
 * // Record heartbeat
 * registry.recordHeartbeat(vaultId);
 * 
 * // Query peers
 * const all = registry.getAllPeers();
 * const online = registry.getOnlinePeers();
 * const byType = registry.getPeersByType('changelog');
 * 
 * registry.stop(); // Stops pruning timer
 * ```
 * 
 * @module peer-registry
 * @category Network/Discovery
 */

import {
	PeerRegistryEntry,
	PeerAnnouncement,
	DiscoveryMethod,
	ConnectivityType,
	DiscoveryStats
} from '../../types';

/**
 * Manages registry of discovered peers
 * Handles peer lifecycle (add, update, timeout, prune)
 */
export class PeerRegistry {
	private peers: Map<string, PeerRegistryEntry> = new Map();
	private pruneTimer: NodeJS.Timeout | null = null;
	private readonly PEER_TIMEOUT_MS = 90000; // 90 seconds
	
	constructor(
		private networkId: string,
		private onPeerAdded?: (peer: PeerRegistryEntry) => void,
		private onPeerRemoved?: (vaultId: string) => void
	) {}
	
	start(): void {
		// Prune stale peers every 30 seconds
		this.pruneTimer = setInterval(() => {
			this.pruneStale();
		}, 30000);
	}
	
	stop(): void {
		if (this.pruneTimer) {
			clearInterval(this.pruneTimer);
			this.pruneTimer = null;
		}
	}
	
	addOrUpdatePeer(
		announcement: PeerAnnouncement,
		discoveredVia: DiscoveryMethod,
		discoveredFrom?: string
	): void {
		const existing = this.peers.get(announcement.vaultId);
		const now = new Date().toISOString();
		
		if (existing) {
			// Update existing peer
			existing.vaultName = announcement.vaultName;
			existing.endpoint = announcement.endpoint;
			existing.modules = announcement.modules;
			existing.lastSeen = now;
			existing.lastHeartbeat = now;
			existing.isOnline = true;
			
			// Update discovery method if better
			if (discoveredVia === 'local-broadcast' && existing.discoveredVia !== 'local-broadcast') {
				existing.discoveredVia = discoveredVia;
				existing.connectivity = 'local';
			}
		} else {
			// Add new peer
			const entry: PeerRegistryEntry = {
				vaultId: announcement.vaultId,
				vaultName: announcement.vaultName,
				networkId: this.networkId,
				endpoint: announcement.endpoint,
				modules: announcement.modules,
				discoveredVia,
				discoveredFrom,
				connectivity: this.determineConnectivity(discoveredVia),
				firstSeen: now,
				lastSeen: now,
				lastHeartbeat: now,
				isOnline: true
			};
			
			this.peers.set(announcement.vaultId, entry);
			
			if (this.onPeerAdded) {
				this.onPeerAdded(entry);
			}
		}
	}
	
	recordHeartbeat(vaultId: string): void {
		const peer = this.peers.get(vaultId);
		if (peer) {
			peer.lastHeartbeat = new Date().toISOString();
			peer.isOnline = true;
		}
	}
	
	getPeer(vaultId: string): PeerRegistryEntry | undefined {
		return this.peers.get(vaultId);
	}
	
	getAllPeers(): PeerRegistryEntry[] {
		return Array.from(this.peers.values());
	}
	
	getOnlinePeers(): PeerRegistryEntry[] {
		return this.getAllPeers().filter(p => p.isOnline);
	}
	
	getPeersByType(typeName: string): PeerRegistryEntry[] {
		return this.getAllPeers().filter(peer =>
			peer.modules.some(m => m.typeName === typeName)
		);
	}
	
	removePeer(vaultId: string): void {
		if (this.peers.delete(vaultId)) {
			if (this.onPeerRemoved) {
				this.onPeerRemoved(vaultId);
			}
		}
	}
	
	private pruneStale(): void {
		const now = Date.now();
		const stale: string[] = [];
		
		for (const [vaultId, peer] of this.peers.entries()) {
			const lastHeartbeat = new Date(peer.lastHeartbeat).getTime();
			const elapsed = now - lastHeartbeat;
			
			if (elapsed > this.PEER_TIMEOUT_MS) {
				peer.isOnline = false;
				
				// Remove completely after 5 minutes offline
				if (elapsed > 300000) {
					stale.push(vaultId);
				}
			}
		}
		
		// Remove stale peers
		stale.forEach(vaultId => this.removePeer(vaultId));
		
		if (stale.length > 0) {
			console.log(`Pruned ${stale.length} stale peers`);
		}
	}
	
	private determineConnectivity(method: DiscoveryMethod): ConnectivityType {
		switch (method) {
			case 'local-broadcast':
				return 'local';
			case 'bridge':
				return 'relayed';
			case 'gossip':
			case 'manual':
				return 'remote';
		}
	}
	
	getStats(): DiscoveryStats {
		const peers = this.getAllPeers();
		const methodCounts: Record<DiscoveryMethod, number> = {
			'local-broadcast': 0,
			'bridge': 0,
			'gossip': 0,
			'manual': 0
		};
		
		let localCount = 0;
		let remoteCount = 0;
		let onlineCount = 0;
		
		for (const peer of peers) {
			methodCounts[peer.discoveredVia]++;
			
			if (peer.connectivity === 'local') {
				localCount++;
			} else {
				remoteCount++;
			}
			
			if (peer.isOnline) {
				onlineCount++;
			}
		}
		
		return {
			totalPeers: peers.length,
			localPeers: localCount,
			remotePeers: remoteCount,
			onlinePeers: onlineCount,
			discoveryMethods: methodCounts
		};
	}
	
	clear(): void {
		this.peers.clear();
	}
}