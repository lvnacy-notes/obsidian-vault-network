/**
 * ============================================================================
 * TYPE DISCOVERY SERVICE
 * ============================================================================
 * 
 * Discovers and aggregates type information across the network. Provides
 * queries for finding vaults by type and analyzing type distribution.
 * 
 * ROLE IN SYSTEM:
 * This service wraps the discovery coordinator to provide type-focused queries.
 * It aggregates peer information by module type for easier discovery.
 * 
 * RESPONSIBILITIES:
 * 1. Type Queries - Find all vaults with specific type
 * 2. Type Aggregation - Build map of types to vaults
 * 3. Type Statistics - Count modules per type
 * 
 * HOW IT WORKS:
 * 1. Queries discovery coordinator for all peers
 * 2. Extracts module information from each peer
 * 3. Groups peers by module type
 * 4. Returns aggregated type→vaults mapping
 * 
 * DEPENDENCIES:
 * - VaultDiscoveryCoordinator - Peer registry access
 * 
 * USAGE:
 * ```typescript
 * const typeDiscovery = new TypeDiscoveryService(coordinator);
 * 
 * // Find vaults with 'changelog' type
 * const changelogVaults = typeDiscovery.discoverType('changelog');
 * 
 * // Get all types in network
 * const allTypes = typeDiscovery.discoverAllTypes();
 * // Returns: Map<'changelog', [vault1, vault2]>
 * //          Map<'tasks', [vault1, vault3]>
 * 
 * // Get type statistics
 * const stats = typeDiscovery.getTypeStats();
 * // Returns: { changelog: 3, tasks: 2, notes: 5 }
 * ```
 * 
 * @module type-discovery-service
 * @category Network/Services
 */

import { VaultDiscoveryCoordinator } from '../discovery/vault-discovery-coordinator';
import { VaultInfo } from '../../types/vault-types';
import {
	PeerRegistryEntry,
	TypeStats
} from '../../types';

/**
 * Service for type-based network queries
 */
export class TypeDiscoveryService {
	constructor(
		private discoveryCoordinator: VaultDiscoveryCoordinator
	) {}
	
	/**
	 * Discover vaults with specific type
	 */
	discoverType(typeName: string): VaultInfo[] {
		const peers = this.discoveryCoordinator.getPeersByType(typeName);
		return peers.map(peer => this.peerToVaultInfo(peer));
	}
	
	/**
	 * Discover all types in network
	 * Returns map of type → vaults
	 */
	discoverAllTypes(): Map<string, VaultInfo[]> {
		const allPeers = this.discoveryCoordinator.getAllPeers();
		const typeMap = new Map<string, VaultInfo[]>();
		
		for (const peer of allPeers) {
			// Extract types from peer's modules
			const types = new Set(peer.modules.map(m => m.typeName));
			
			// Add peer to each type's vault list
			for (const type of types) {
				if (!typeMap.has(type)) {
					typeMap.set(type, []);
				}
				
				typeMap.get(type).push(this.peerToVaultInfo(peer));
			}
		}
		
		return typeMap;
	}
	
	/**
	 * Get type statistics
	 */
	getTypeStats(): TypeStats {
		const allPeers = this.discoveryCoordinator.getAllPeers();
		const stats: TypeStats = {};
		
		for (const peer of allPeers) {
			for (const module of peer.modules) {
				if (!stats[module.typeName]) {
					stats[module.typeName] = {
						vaultCount: 0,
						moduleCount: 0
					};
				}
				
				stats[module.typeName].moduleCount++;
			}
		}
		
		// Count unique vaults per type
		const typeMap = this.discoverAllTypes();
		for (const [typeName, vaults] of typeMap.entries()) {
			if (stats[typeName]) {
				stats[typeName].vaultCount = vaults.length;
			}
		}
		
		return stats;
	}
	
	/**
	 * Get all known type names
	 */
	getAllTypeNames(): string[] {
		const types = new Set<string>();
		const allPeers = this.discoveryCoordinator.getAllPeers();
		
		for (const peer of allPeers) {
			for (const module of peer.modules) {
				types.add(module.typeName);
			}
		}
		
		return Array.from(types).sort();
	}
	
	/**
	 * Check if type exists in network
	 */
	typeExists(typeName: string): boolean {
		const peers = this.discoveryCoordinator.getPeersByType(typeName);
		return peers.length > 0;
	}
	
	/**
	 * Convert peer to vault info
	 * (Helper method - could be shared utility)
	 */
	private peerToVaultInfo(peer: PeerRegistryEntry): VaultInfo {
		return {
			vaultId: peer.vaultId,
			vaultName: peer.vaultName,
			networkId: peer.networkId,
			endpoint: peer.endpoint,
			modules: peer.modules.map(m => ({
				moduleId: m.moduleId,
				moduleName: m.moduleName,
				typeName: m.typeName,
				vaultId: peer.vaultId,
				capabilities: m.capabilities,
				config: {
					autoSync: true,
					syncDirection: 'bidirectional',
					conflictResolution: 'last-write-wins'
				},
				status: {
					active: peer.isOnline,
					noteCount: 0,
					lastSync: peer.lastSeen,
					syncStatus: 'idle'
				},
				createdAt: peer.firstSeen,
				updatedAt: peer.lastSeen
			})),
			capabilities: {
				canSync: true,
				canRelay: false,
				canCreateTypes: false,
				supportedProtocols: ['http', 'https'],
				maxNoteSize: 10485760 // 10MB
			},
			status: {
				online: peer.isOnline,
				lastSeen: peer.lastSeen,
				discoveredVia: peer.discoveredVia,
				connectivity: peer.connectivity,
				syncStatus: 'idle'
			},
			metadata: {
				obsidianVersion: '1.0.0',
				pluginVersion: '2.0.0',
				platform: 'desktop',
				registeredAt: peer.firstSeen
			}
		};
	}
}