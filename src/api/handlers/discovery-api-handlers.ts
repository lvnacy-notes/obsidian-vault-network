/**
 * ============================================================================
 * DISCOVERY API HANDLERS
 * ============================================================================
 * 
 * REST API handlers for discovery endpoints. Allows external clients and
 * other vaults to interact with the discovery system via HTTP.
 * 
 * ROLE IN SYSTEM:
 * Provides HTTP interface to discovery operations. Used by:
 * - Other vaults (peer list sharing for gossip)
 * - Bridge vaults (remote peer registration)
 * - External monitoring tools
 * - Debug/admin interfaces
 * 
 * ENDPOINTS PROVIDED:
 * 
 * GET /api/discovery/peers
 * - Returns list of all known peers
 * - Query params: ?online=true, ?type=changelog
 * - Used by gossip protocol to share peer lists
 * 
 * POST /api/discovery/register
 * - Registers a remote peer with this vault
 * - Used when this vault acts as a bridge
 * - Validates network ID matches
 * 
 * POST /api/discovery/heartbeat
 * - Records heartbeat from remote peer
 * - Keeps peer marked as online
 * - Validates network ID
 * 
 * GET /api/discovery/stats
 * - Returns discovery statistics
 * - Peer counts, discovery methods, connectivity types
 * 
 * GET /api/discovery/peer/:vaultId
 * - Returns specific peer information
 * - Detailed peer metadata
 * 
 * SECURITY:
 * - Network ID validation on all operations
 * - Prevents cross-network contamination
 * - TODO: Add authentication (Phase 3.5)
 * 
 * DEPENDENCIES:
 * - VaultDiscoveryCoordinator - Discovery system access
 * - PeerRegistryService - Peer storage (via coordinator)
 * 
 * USAGE:
 * ```typescript
 * const handlers = new DiscoveryAPIHandlers(
 *     discoveryCoordinator,
 *     localVaultId,
 *     networkId
 * );
 * 
 * // Register with API router
 * router.get('/api/discovery/peers', handlers.handleGetPeers);
 * router.post('/api/discovery/register', handlers.handleRegisterPeer);
 * router.post('/api/discovery/heartbeat', handlers.handleHeartbeat);
 * router.get('/api/discovery/stats', handlers.handleGetStats);
 * router.get('/api/discovery/peer/:vaultId', handlers.handleGetPeer);
 * ```
 * 
 * @module discovery-api-handlers
 * @category API/Handlers
 */

import { VaultDiscoveryCoordinator } from '../../network/discovery/vault-discovery-coordinator';
import {
	APIRequest,
	APIResponse,
	PeerRegistryEntry
} from '../../types';

/**
 * Discovery API handler
 */
export class DiscoveryAPIHandlers {
	constructor(
		private discoveryCoordinator: VaultDiscoveryCoordinator,
		private networkId: string
	) {}
	
	/**
	 * GET /api/discovery/peers
	 * Returns list of all known peers
	 */
	async handleGetPeers(req: APIRequest): Promise<APIResponse> {
		try {
			const onlineOnly = req.query?.online === 'true';
			const typeName = req.query?.type;
			
			let peers: PeerRegistryEntry[];
			
			if (typeName) {
				peers = this.discoveryCoordinator.getPeersByType(typeName);
			} else if (onlineOnly) {
				peers = this.discoveryCoordinator.getOnlinePeers();
			} else {
				peers = this.discoveryCoordinator.getAllPeers();
			}
			
			return Promise.resolve({
				status: 'success',
				data: peers,
				timestamp: new Date().toISOString()
			});
		} catch (error) {
			return {
				status: 'error',
				error: error instanceof Error ? error.message : 'Unknown error',
				timestamp: new Date().toISOString()
			};
		}
	}
	
	/**
	 * POST /api/discovery/register
	 * Register a peer with this vault (used by remote vaults)
	 */
	async handleRegisterPeer(req: APIRequest): Promise<APIResponse> {
		try {
			const {
				vaultId,
				vaultName,
				networkId,
				endpoint,
				modules
			} = req.body;
			
			// Validate network ID
			if (networkId !== this.networkId) {
				return Promise.resolve({
					status: 'error',
					error: 'Network ID mismatch',
					message: `Expected ${this.networkId}, got ${networkId}`,
					timestamp: new Date().toISOString()
				});
			}
			
			// Add peer to registry
			this.discoveryCoordinator.getPeerRegistry().addOrUpdatePeer(
				{
					messageType: 'announcement',
					messageId: '',
					networkId,
					vaultId,
					vaultName,
					endpoint,
					modules: modules ?? [],
					timestamp: new Date().toISOString(),
					capabilities: {
						canRelay: false,
						canSync: true,
						supportedProtocols: ['http', 'https']
					}
				},
				'manual'
			);
			
			return Promise.resolve({
				status: 'success',
				message: `Peer ${vaultName} registered successfully`,
				timestamp: new Date().toISOString()
			});
		} catch (error) {
			return {
				status: 'error',
				error: error instanceof Error ? error.message : 'Unknown error',
				timestamp: new Date().toISOString()
			};
		}
	}
	
	/**
	 * POST /api/discovery/heartbeat
	 * Record heartbeat from peer
	 */
	async handleHeartbeat(req: APIRequest): Promise<APIResponse> {
		try {
			const {
				vaultId,
				networkId
			} = req.body;
			
			if (networkId !== this.networkId) {
				return Promise.resolve({
					status: 'error',
					error: 'Network ID mismatch',
					timestamp: new Date().toISOString()
				});
			}
			
			this.discoveryCoordinator.recordHeartbeat(vaultId);
			
			return Promise.resolve({
				status: 'success',
				timestamp: new Date().toISOString()
			});
		} catch (error) {
			return {
				status: 'error',
				error: error instanceof Error ? error.message : 'Unknown error',
				timestamp: new Date().toISOString()
			};
		}
	}
	
	/**
	 * GET /api/discovery/stats
	 * Get discovery statistics
	 */
	async handleGetStats(): Promise<APIResponse> {
		try {
			const stats = this.discoveryCoordinator.getStats();
			
			return Promise.resolve({
				status: 'success',
				data: stats,
				timestamp: new Date().toISOString()
			});
		} catch (error) {
			return {
				status: 'error',
				error: error instanceof Error ? error.message : 'Unknown error',
				timestamp: new Date().toISOString()
			};
		}
	}
	
	/**
	 * GET /api/discovery/peer/:vaultId
	 * Get specific peer info
	 */
	async handleGetPeer(req: APIRequest): Promise<APIResponse> {
		try {
			const vaultId = req.params?.vaultId;
			
			if (!vaultId) {
				return Promise.resolve({
					status: 'error',
					error: 'Vault ID required',
					timestamp: new Date().toISOString()
				});
			}
			
			const peer = this.discoveryCoordinator.getPeer(vaultId);
			
			if (!peer) {
				return Promise.resolve({
					status: 'error',
					error: 'Peer not found',
					timestamp: new Date().toISOString()
				});
			}
			
			return Promise.resolve({
				status: 'success',
				data: peer,
				timestamp: new Date().toISOString()
			});
		} catch (error) {
			return {
				status: 'error',
				error: error instanceof Error ? error.message : 'Unknown error',
				timestamp: new Date().toISOString()
			};
		}
	}
}