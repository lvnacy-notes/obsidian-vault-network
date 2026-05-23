/**
 * ============================================================================
 * API ROUTER
 * ============================================================================
 * 
 * Central router for all REST API endpoints. Registers routes with the Local
 * REST API plugin and dispatches requests to appropriate handlers.
 * 
 * ROLE IN SYSTEM:
 * This router is the entry point for all HTTP requests to the vault. It maps
 * URL paths to handler methods and manages the request/response lifecycle.
 * 
 * ROUTE CATEGORIES:
 * 
 * 1. Note Endpoints (/api/notes/*)
 *    - Create, query, get, delete notes
 *    - Used by note sync operations
 * 
 * 2. Vault Endpoints (/api/vaults/*)
 *    - Vault info, status, modules
 *    - Used by discovery and monitoring
 * 
 * 3. Module Endpoints (/api/modules/*)
 *    - Module registration and queries
 *    - Type discovery
 * 
 * 4. Discovery Endpoints (/api/discovery/*)
 *    - Peer lists, registration, heartbeat
 *    - Used by discovery coordinator
 * 
 * INTEGRATION:
 * Works with obsidian-local-rest-api plugin to expose endpoints:
 * - Plugin provides HTTP server
 * - Router registers callback functions
 * - Router dispatches to handlers
 * - Handlers return responses
 * 
 * DEPENDENCIES:
 * - Local REST API plugin (obsidian-local-rest-api)
 * - All handler classes (Note, Vault, Module, Discovery)
 * 
 * USAGE:
 * ```typescript
 * const router = new APIRouter(
 *     noteHandlers,
 *     vaultHandlers,
 *     moduleHandlers,
 *     discoveryHandlers
 * );
 * 
 * // Register with Local REST API plugin
 * await router.registerRoutes(localRestApiPlugin);
 * 
 * // Cleanup on shutdown
 * await router.unregisterRoutes();
 * ```
 * 
 * @module api-router
 * @category API
 */

import { NoteAPIHandlers } from './handlers/note-api-handlers';
import { VaultAPIHandlers } from './handlers/vault-api-handlers';
import { ModuleAPIHandlers } from './handlers/module-api-handlers';
import { DiscoveryAPIHandlers } from './handlers/discovery-api-handlers';
import {
    APIRequest,
    APIResponse
} from '../types';

/**
 * Route handler function
 */
type RouteHandler = (req: APIRequest) => Promise<APIResponse>;

/**
 * Route definition
 */
interface Route {
    method: 'GET' | 'POST' | 'PUT' | 'DELETE';
    path: string;
    handler: RouteHandler;
}

/**
 * Local REST API plugin interface
 */
interface LocalRestAPIPlugin {
    app: {
        plugins: {
            plugins: Record<string, unknown>;
        };
    };
    registerRoute?: (method: string, path: string, handler: RouteHandler) => void;
    unregisterRoute?: (method: string, path: string) => void;
}

/**
 * API router for registering and dispatching routes
 */
export class APIRouter {
    private routes: Route[] = [];
    private registeredWithPlugin = false;
    
    constructor(
        private noteHandlers: NoteAPIHandlers,
        private vaultHandlers: VaultAPIHandlers,
        private moduleHandlers: ModuleAPIHandlers,
        private discoveryHandlers: DiscoveryAPIHandlers
    ) {
        this.defineRoutes();
    }
    
    /**
     * Define all API routes
     */
    private defineRoutes(): void {
        // Note endpoints
        this.addRoute('POST', '/api/notes', (req) =>
            this.noteHandlers.handleCreateNote(req)
        );
        this.addRoute('GET', '/api/notes', (req) =>
            this.noteHandlers.handleQueryNotes(req)
        );
        this.addRoute('GET', '/api/notes/:id', (req) =>
            this.noteHandlers.handleGetNote(req)
        );
        this.addRoute('DELETE', '/api/notes/:id', (req) =>
            this.noteHandlers.handleDeleteNote(req)
        );
        
        // Vault endpoints
        this.addRoute('GET', '/api/vaults/info', (req) =>
            this.vaultHandlers.handleGetInfo(req)
        );
        this.addRoute('GET', '/api/vaults/status', (req) =>
            this.vaultHandlers.handleGetStatus(req)
        );
        this.addRoute('GET', '/api/vaults/modules', (req) =>
            this.vaultHandlers.handleGetModules(req)
        );
        this.addRoute('GET', '/api/vaults/health', (req) =>
            this.vaultHandlers.handleHealthCheck(req)
        );
        
        // Module endpoints
        this.addRoute('GET', '/api/modules', (req) =>
            this.moduleHandlers.handleGetModules(req)
        );
        this.addRoute('GET', '/api/modules/:id', (req) =>
            this.moduleHandlers.handleGetModule(req)
        );
        this.addRoute('POST', '/api/modules', (req) =>
            this.moduleHandlers.handleRegisterModule(req)
        );
        this.addRoute('DELETE', '/api/modules/:id', (req) =>
            this.moduleHandlers.handleUnregisterModule(req)
        );
        
        // Type endpoints
        this.addRoute('GET', '/api/types', (req) =>
            this.moduleHandlers.handleGetTypes(req)
        );
        this.addRoute('GET', '/api/types/:name', (req) =>
            this.moduleHandlers.handleGetType(req)
        );
        
        // Discovery endpoints
        this.addRoute('GET', '/api/discovery/peers', (req) =>
            this.discoveryHandlers.handleGetPeers(req)
        );
        this.addRoute('POST', '/api/discovery/register', (req) =>
            this.discoveryHandlers.handleRegisterPeer(req)
        );
        this.addRoute('POST', '/api/discovery/heartbeat', (req) =>
            this.discoveryHandlers.handleHeartbeat(req)
        );
        this.addRoute('GET', '/api/discovery/stats', (req) =>
            this.discoveryHandlers.handleGetStats()
        );
        this.addRoute('GET', '/api/discovery/peer/:vaultId', (req) =>
            this.discoveryHandlers.handleGetPeer(req)
        );
    }
    
    /**
     * Add a route
     */
    private addRoute(
        method: 'GET' | 'POST' | 'PUT' | 'DELETE',
        path: string,
        handler: RouteHandler
    ): void {
        this.routes.push({ method, path, handler });
    }
    
    /**
     * Register routes with Local REST API plugin
     */
    async registerRoutes(plugin: LocalRestAPIPlugin): Promise<void> {
        if (this.registeredWithPlugin) {
            console.warn('Routes already registered');
            return;
        }
        
        if (!plugin.registerRoute) {
            console.error('Plugin does not support route registration');
            return;
        }
        
        console.log(`Registering ${this.routes.length} API routes...`);
        
        for (const route of this.routes) {
            try {
                plugin.registerRoute(route.method, route.path, route.handler);
                console.log(`✓ ${route.method} ${route.path}`);
            } catch (error) {
                console.error(`Failed to register ${route.method} ${route.path}:`, error);
            }
        }
        
        this.registeredWithPlugin = true;
        console.log('API routes registered successfully');
    }
    
    /**
     * Unregister routes from plugin
     */
    async unregisterRoutes(plugin?: LocalRestAPIPlugin): Promise<void> {
        if (!this.registeredWithPlugin) {
            return;
        }
        
        if (!plugin || !plugin.unregisterRoute) {
            console.warn('Cannot unregister routes - plugin not available');
            return;
        }
        
        console.log('Unregistering API routes...');
        
        for (const route of this.routes) {
            try {
                plugin.unregisterRoute(route.method, route.path);
            } catch (error) {
                console.error(`Failed to unregister ${route.method} ${route.path}:`, error);
            }
        }
        
        this.registeredWithPlugin = false;
        console.log('API routes unregistered');
    }
    
    /**
     * Get all registered routes
     */
    getRoutes(): Array<{ method: string; path: string }> {
        return this.routes.map(r => ({
            method: r.method,
            path: r.path
        }));
    }
    
    /**
     * Check if routes are registered
     */
    isRegistered(): boolean {
        return this.registeredWithPlugin;
    }
    
    /**
     * Handle a request (for testing or custom server)
     */
    async handleRequest(req: APIRequest): Promise<APIResponse> {
        // Find matching route
        for (const route of this.routes) {
            if (route.method !== req.method) {
                continue;
            }
            
            const match = this.matchPath(route.path, req.path);
            if (match) {
                req.params = match.params;
                return route.handler(req);
            }
        }
        
        // No route found
        return {
            status: 'error',
            error: 'Route not found',
            timestamp: new Date().toISOString()
        };
    }
    
    /**
     * Match URL path against route pattern
     */
    private matchPath(
        pattern: string,
        path: string
    ): { params: Record<string, string> } | null {
        const patternParts = pattern.split('/');
        const pathParts = path.split('/');
        
        if (patternParts.length !== pathParts.length) {
            return null;
        }
        
        const params: Record<string, string> = {};
        
        for (let i = 0; i < patternParts.length; i++) {
            const patternPart = patternParts[i];
            const pathPart = pathParts[i];
            
            if (patternPart.startsWith(':')) {
                // Parameter
                const paramName = patternPart.substring(1);
                params[paramName] = pathPart;
            } else if (patternPart !== pathPart) {
                // Mismatch
                return null;
            }
        }
        
        return { params };
    }
}