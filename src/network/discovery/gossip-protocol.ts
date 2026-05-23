/**
 * ============================================================================
 * GOSSIP PROTOCOL
 * ============================================================================
 * 
 * Implements peer-to-peer gossip protocol for transitive peer discovery.
 * Learns about new peers by asking existing peers who they know.
 * 
 * ROLE IN SYSTEM:
 * Enables discovery of peers not directly reachable via local discovery or bridges.
 * Example: Vault A knows B, B knows C. Gossip lets A discover C through B.
 * 
 * HOW IT WORKS:
 * 1. Every 60 seconds, pick a random known peer
 * 2. Ask that peer: "Who do you know?" (GET /api/discovery/peers)
 * 3. Peer responds with their peer list
 * 4. Add any new peers to our registry (discovered via 'gossip')
 * 5. Repeat with different peers over time
 * 6. Eventually, full network topology is mapped
 * 
 * GOSSIP ROUNDS:
 * - Round interval: 60 seconds (configurable)
 * - Target: 1 random peer per round
 * - Strategy: Random selection ensures all peers gossiped eventually
 * - Convergence: Full network mapped within N rounds (N = peer count)
 * 
 * TRANSITIVE DISCOVERY EXAMPLE:
 * ```
 * Network state:
 * - Vault A knows: [B] (via local discovery)
 * - Vault B knows: [A, C] (local + bridge)
 * - Vault C knows: [B] (via bridge)
 * 
 * Gossip round 1:
 * - A asks B: "Who do you know?"
 * - B responds: [A, C]
 * - A adds C to registry (via gossip from B)
 * 
 * Result: A now knows [B, C] without direct connection to C
 * ```
 * 
 * DEPENDENCIES:
 * - PeerRegistry - Gets online peers, adds discovered peers
 * - httpFetch - Makes HTTP requests to peer endpoints
 * 
 * USAGE:
 * ```typescript
 * const gossip = new GossipProtocol(
 *     registry,
 *     localVaultId,
 *     networkId,
 *     httpFetch
 * );
 * 
 * gossip.start(); // Begins gossip rounds every 60s
 * 
 * // Manual operations
 * const peers = await gossip.queryPeerList(endpoint);
 * const shared = await gossip.sharePeerList(requestingVaultId);
 * 
 * gossip.stop(); // Stops gossip rounds
 * ```
 * 
 * @module gossip-protocol
 * @category Network/Discovery
 */

import { v4 as uuidv4 } from 'uuid';
import {
	PeerRegistryEntry,
	Gossip
} from '../../types';
import { PeerRegistry } from './peer-registry';

/**
 * Gossip protocol for transitive peer discovery
 * Learns about peers through other peers
 */
export class GossipProtocol {
	private gossipTimer: NodeJS.Timeout | null = null;
	private readonly GOSSIP_INTERVAL_MS = 60000; // 1 minute
	
	constructor(
		private registry: PeerRegistry,
		private localVaultId: string,
		private networkId: string,
		private httpFetch: (endpoint: string, path: string, options?: any) => Promise<any>
	) {}
	
	start(): void {
		// Start gossip rounds
		this.gossipTimer = setInterval(() => {
			this.performGossipRound();
		}, this.GOSSIP_INTERVAL_MS);
		
		// Perform initial gossip immediately
		setTimeout(() => this.performGossipRound(), 5000);
	}
	
	stop(): void {
		if (this.gossipTimer) {
			clearInterval(this.gossipTimer);
			this.gossipTimer = null;
		}
	}
	
	private async performGossipRound(): Promise<void> {
		const peers = this.registry.getOnlinePeers();
		
		if (peers.length === 0) {
			return;
		}
		
		// Pick random peer to gossip with
		const peer = peers[Math.floor(Math.random() * peers.length)];
		
		try {
			// Ask peer for their peer list
			const theirPeers = await this.queryPeerList(peer.endpoint);
			
			// Add any new peers we don't know about
			for (const remotePeer of theirPeers) {
				if (remotePeer.vaultId === this.localVaultId) {
					continue; // Skip ourselves
				}
				
				if (!this.registry.getPeer(remotePeer.vaultId)) {
					// New peer discovered via gossip
					this.registry.addOrUpdatePeer(
						{
							messageType: 'announcement',
							messageId: uuidv4(),
							networkId: this.networkId,
							vaultId: remotePeer.vaultId,
							vaultName: remotePeer.vaultName,
							endpoint: remotePeer.endpoint,
							modules: remotePeer.modules,
							timestamp: new Date().toISOString(),
							capabilities: {
								canRelay: false,
								canSync: true,
								supportedProtocols: ['http', 'https']
							}
						},
						'gossip',
						peer.vaultId
					);
					
					console.log(`Discovered peer ${remotePeer.vaultName} via gossip from ${peer.vaultName}`);
				}
			}
			
		} catch (err) {
			console.error(`Gossip with ${peer.vaultName} failed:`, err);
		}
	}
	
	async queryPeerList(endpoint: string): Promise<PeerRegistryEntry[]> {
		try {
			const response = await this.httpFetch(endpoint, '/api/discovery/peers');
			
			if (response.status === 'success' && Array.isArray(response.data)) {
				return response.data;
			}
			
			return [];
		} catch (err) {
			throw new Error(`Failed to query peer list: ${err}`);
		}
	}
	
	async sharePeerList(requestingVaultId: string): Promise<PeerRegistryEntry[]> {
		// Return our peer list (excluding the requester)
		return this.registry.getAllPeers().filter(
			p => p.vaultId !== requestingVaultId
		);
	}
	
	createGossipMessage(peers: PeerRegistryEntry[]): Gossip {
		return {
			messageType: 'gossip',
			messageId: uuidv4(),
			fromVaultId: this.localVaultId,
			networkId: this.networkId,
			peers,
			timestamp: new Date().toISOString()
		};
	}
}