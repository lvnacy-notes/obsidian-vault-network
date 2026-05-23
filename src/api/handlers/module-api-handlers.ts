/**
 * ============================================================================
 * MODULE API HANDLERS
 * ============================================================================
 * 
 * REST API handlers for module operations. Enables remote management and
 * querying of modules within a vault.
 * 
 * ROLE IN SYSTEM:
 * These handlers expose module registration and query operations via HTTP.
 * Used by external tools and other vaults to discover module capabilities.
 * 
 * ENDPOINTS PROVIDED:
 * 
 * GET /api/modules
 * - List all modules in vault
 * - Query params: typeName (optional filter)
 * - Returns: ModuleInfo[]
 * 
 * GET /api/modules/:id
 * - Get specific module by ID
 * - Returns: ModuleInfo or 404
 * 
 * POST /api/modules
 * - Register a new module (admin only)
 * - Body: ModuleRegistrationRequest
 * - Returns: ModuleInfo
 * 
 * DELETE /api/modules/:id
 * - Unregister a module (admin only)
 * - Returns: Success/error
 * 
 * GET /api/types
 * - List all types in network
 * - Returns: TypeSummary[]
 * 
 * GET /api/types/:name
 * - Get vaults with specific type
 * - Returns: VaultInfo[]
 * 
 * DEPENDENCIES:
 * - VaultClient - Module operations
 * - TypeDiscoveryService - Type queries
 * 
 * USAGE:
 * ```typescript
 * const handlers = new ModuleAPIHandlers(vaultClient);
 * 
 * router.get('/api/modules', handlers.handleGetModules);
 * router.get('/api/modules/:id', handlers.handleGetModule);
 * router.post('/api/modules', handlers.handleRegisterModule);
 * router.delete('/api/modules/:id', handlers.handleUnregisterModule);
 * router.get('/api/types', handlers.handleGetTypes);
 * router.get('/api/types/:name', handlers.handleGetType);
 * ```
 * 
 * @module module-api-handlers
 * @category API/Handlers
 */

import {
    APIRequest,
    APIResponse,
    TypeSummary,
    VaultClientModules
} from '../../types';

/**
 * Module API handlers
 */
export class ModuleAPIHandlers {
    constructor(private vaultClient: VaultClientModules) {}
    
    /**
     * GET /api/modules
     * List all modules, optionally filtered by type
     */
    async handleGetModules(req: APIRequest): Promise<APIResponse> {
        try {
            let modules = this.vaultClient.getRegisteredModules();
            
            // Filter by type if requested
            if (req.query?.typeName) {
                const typeName = req.query.typeName;
                modules = modules.filter(m => m.typeName === typeName);
            }
            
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
     * GET /api/modules/:id
     * Get specific module by ID
     */
    async handleGetModule(req: APIRequest): Promise<APIResponse> {
        try {
            const moduleId = req.params?.id;
            
            if (!moduleId) {
                return {
                    status: 'error',
                    error: 'Module ID required',
                    timestamp: new Date().toISOString()
                };
            }
            
            const module = this.vaultClient.getModule(moduleId);
            
            if (!module) {
                return {
                    status: 'error',
                    error: 'Module not found',
                    timestamp: new Date().toISOString()
                };
            }
            
            return {
                status: 'success',
                data: module,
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
     * POST /api/modules
     * Register a new module
     */
    async handleRegisterModule(req: APIRequest): Promise<APIResponse> {
        try {
            const request = req.body as {
                moduleId: string;
                typeName: string;
                moduleName?: string;
                capabilities?: unknown;
            };
            
            if (!request.moduleId || !request.typeName) {
                return {
                    status: 'error',
                    error: 'moduleId and typeName required',
                    timestamp: new Date().toISOString()
                };
            }
            
            // Register module
            await this.vaultClient.registerModule(
                request.moduleId,
                request.typeName,
                {
                    moduleName: request.moduleName,
                    capabilities: request.capabilities
                }
            );
            
            // Get registered module
            const module = this.vaultClient.getModule(request.moduleId);
            
            return {
                status: 'success',
                message: 'Module registered',
                data: module,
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
     * DELETE /api/modules/:id
     * Unregister a module
     */
    async handleUnregisterModule(req: APIRequest): Promise<APIResponse> {
        try {
            const moduleId = req.params?.id;
            
            if (!moduleId) {
                return {
                    status: 'error',
                    error: 'Module ID required',
                    timestamp: new Date().toISOString()
                };
            }
            
            // Check if module exists
            const module = this.vaultClient.getModule(moduleId);
            
            if (!module) {
                return {
                    status: 'error',
                    error: 'Module not found',
                    timestamp: new Date().toISOString()
                };
            }
            
            // Unregister module
            await this.vaultClient.unregisterModule(moduleId);
            
            return {
                status: 'success',
                message: 'Module unregistered',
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
     * GET /api/types
     * List all types in network
     */
    async handleGetTypes(req: APIRequest): Promise<APIResponse> {
        try {
            const typeMap = await this.vaultClient.getAllTypes();
            
            // Convert to type summaries
            const typeSummaries: TypeSummary[] = [];
            
            for (const [typeName, vaults] of typeMap.entries()) {
                const moduleCount = vaults.reduce(
                    (sum, vault) => sum + vault.modules.filter(m => m.typeName === typeName).length,
                    0
                );
                
                typeSummaries.push({
                    typeName,
                    displayName: typeName,
                    vaultCount: vaults.length,
                    moduleCount
                });
            }
            
            return {
                status: 'success',
                data: typeSummaries,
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
     * GET /api/types/:name
     * Get all vaults with specific type
     */
    async handleGetType(req: APIRequest): Promise<APIResponse> {
        try {
            const typeName = req.params?.name;
            
            if (!typeName) {
                return {
                    status: 'error',
                    error: 'Type name required',
                    timestamp: new Date().toISOString()
                };
            }
            
            const vaults = await this.vaultClient.discoverType(typeName);
            
            return {
                status: 'success',
                data: vaults,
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