/**
 * ============================================================================
 * VAULT API HANDLERS
 * ============================================================================
 * 
 * REST API handlers for vault operations. Provides vault information and
 * status to remote vaults for discovery and coordination.
 * 
 * ROLE IN SYSTEM:
 * These handlers expose vault metadata and status. Used by discovery system
 * when vaults query each other for information.
 * 
 * ENDPOINTS PROVIDED:
 * 
 * GET /api/vaults/info
 * - Returns this vault's information
 * - Used by manual peer discovery
 * - Returns: VaultInfo
 * 
 * GET /api/vaults/status
 * - Returns vault status and health
 * - Used for monitoring
 * - Returns: VaultStatus
 * 
 * GET /api/vaults/modules
 * - Returns all modules in this vault
 * - Used for capability discovery
 * - Returns: ModuleInfo[]
 * 
 * DEPENDENCIES:
 * - VaultClient - Vault state and configuration
 * - ModuleRegistryService - Module information
 * 
 * USAGE:
 * ```typescript
 * const handlers = new VaultAPIHandlers(vaultClient, moduleRegistry);
 * 
 * router.get('/api/vaults/info', handlers.handleGetInfo);
 * router.get('/api/vaults/status', handlers.handleGetStatus);
 * router.get('/api/vaults/modules', handlers.handleGetModules);
 * ```
 * 
 * @module vault-api-handlers
 * @category API/Handlers
 */

import {
    APIRequest,
    APIResponse,
    ModuleRegistryGetAll,
    VaultClientInterface,
    VaultInfo
} from '../../types';

/**
 * Vault API handlers
 */
export class VaultAPIHandlers {
    constructor(
        private vaultClient: VaultClientInterface,
        private moduleRegistry: ModuleRegistryGetAll,
        private getLocalEndpoint: () => string
    ) {}
    
    /**
     * GET /api/vaults/info
     * Get vault information
     */
    async handleGetInfo(req: APIRequest): Promise<APIResponse> {
        try {
            const vaultId = this.vaultClient.getVaultId();
            const vaultName = this.vaultClient.getVaultName();
            
            if (!vaultId || !vaultName) {
                return {
                    status: 'error',
                    error: 'Vault not registered',
                    timestamp: new Date().toISOString()
                };
            }
            
            const networkInfo = this.vaultClient.getNetworkInfo();
            const modules = this.moduleRegistry.getAllModules();
            const connectionStatus = this.vaultClient.getConnectionStatus();
            
            const vaultInfo: VaultInfo = {
                vaultId,
                vaultName,
                networkId: networkInfo.networkId,
                endpoint: this.getLocalEndpoint(),
                modules,
                capabilities: {
                    canSync: true,
                    canRelay: false,
                    canCreateTypes: false,
                    supportedProtocols: ['http', 'https'],
                    maxNoteSize: 10485760 // 10MB
                },
                status: {
                    online: true,
                    lastSeen: new Date().toISOString(),
                    discoveredVia: 'manual',
                    connectivity: 'local',
                    syncStatus: 'idle'
                },
                metadata: {
                    obsidianVersion: '1.0.0',
                    pluginVersion: '2.0.0',
                    platform: 'desktop',
                    registeredAt: new Date().toISOString()
                }
            };
            
            return {
                status: 'success',
                data: vaultInfo,
                timestamp: new Date().toISOString()
            };
        } catch (error) {
            return {
                status: 'error',
                error: error instanceof Error ? error.message : 'Unknown error',
                timestamp: new Date().toISOString()
            };
        }
    }
    
    /**
     * GET /api/vaults/status
     * Get vault status
     */
    async handleGetStatus(req: APIRequest): Promise<APIResponse> {
        try {
            const vaultId = this.vaultClient.getVaultId();
            const vaultName = this.vaultClient.getVaultName();
            
            if (!vaultId || !vaultName) {
                return {
                    status: 'error',
                    error: 'Vault not registered',
                    timestamp: new Date().toISOString()
                };
            }
            
            const connectionStatus = this.vaultClient.getConnectionStatus();
            const discoveryStats = this.vaultClient.getDiscoveryStats();
            const modules = this.moduleRegistry.getAllModules();
            
            const statusData = {
                vaultId,
                vaultName,
                online: true,
                connected: connectionStatus.connected,
                peerCount: connectionStatus.peerCount,
                health: connectionStatus.health,
                moduleCount: modules.length,
                timestamp: new Date().toISOString()
            };
            
            return {
                status: 'success',
                data: statusData,
                timestamp: new Date().toISOString()
            };
        } catch (error) {
            return {
                status: 'error',
                error: error instanceof Error ? error.message : 'Unknown error',
                timestamp: new Date().toISOString()
            };
        }
    }
    
    /**
     * GET /api/vaults/modules
     * Get all modules in this vault
     */
    async handleGetModules(req: APIRequest): Promise<APIResponse> {
        try {
            const modules = this.moduleRegistry.getAllModules();
            
            return {
                status: 'success',
                data: modules,
                timestamp: new Date().toISOString()
            };
        } catch (error) {
            return {
                status: 'error',
                error: error instanceof Error ? error.message : 'Unknown error',
                timestamp: new Date().toISOString()
            };
        }
    }
    
    /**
     * GET /api/vaults/health
     * Health check endpoint
     */
    async handleHealthCheck(req: APIRequest): Promise<APIResponse> {
        try {
            const isRegistered = this.vaultClient.isRegistered();
            const connectionStatus = this.vaultClient.getConnectionStatus();
            
            return {
                status: 'success',
                data: {
                    healthy: isRegistered,
                    registered: isRegistered,
                    connected: connectionStatus.connected,
                    health: connectionStatus.health
                },
                timestamp: new Date().toISOString()
            };
        } catch (error) {
            return {
                status: 'error',
                error: error instanceof Error ? error.message : 'Unknown error',
                timestamp: new Date().toISOString()
            };
        }
    }
}