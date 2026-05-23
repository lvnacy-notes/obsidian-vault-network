import { VaultAPIHandlers } from '../api/handlers/vault-api-handlers';
import { DiscoveryAPIHandlers } from '../api/handlers/discovery-api-handlers';
import { ModuleAPIHandlers } from '../api/handlers/module-api-handlers';
import { NoteAPIHandlers } from '../api/handlers/note-api-handlers';
import { APIRouter } from '../api/api-router';
import { VaultClient } from '../network/vault-client';
import { CacheArchive } from '../archive';
import { getPlugin } from '../utils/plugin-utils';
import type { VaultNetworkSettings } from '../settings';
import type { LocalRestAPIPlugin } from '../types';

export async function registerAPIRoutes(
    archive: CacheArchive,
    settings: VaultNetworkSettings,
    vaultClient: VaultClient | null
): Promise<void> {
	if (!vaultClient) {
		return;
	}
	
	try {
		// Create handlers
		const noteHandlers = new NoteAPIHandlers(archive);
		
		const vaultHandlers = new VaultAPIHandlers(
			vaultClient,
			vaultClient['moduleRegistry'], // Access private field
			() => getLocalEndpoint()
		);
		
		const moduleHandlers = new ModuleAPIHandlers(vaultClient);
		
		const discoveryHandlers = new DiscoveryAPIHandlers(
			vaultClient['discoveryCoordinator'], // Access private field
			settings.networkId
		);
		
		// Create router
		this.apiRouter = new APIRouter(
			noteHandlers,
			vaultHandlers,
			moduleHandlers,
			discoveryHandlers
		);
		
		// Register with Local REST API plugin
		const localRestApi = getPlugin(this.app, 'obsidian-local-rest-api');
		if (localRestApi) {
			await this.apiRouter.registerRoutes(localRestApi);
			console.log('API routes registered');
		} else {
			console.warn('Local REST API plugin not available');
		}
	} catch (error) {
		console.error('Failed to register API routes:', error);
	}
}

export async function unregisterAPIRoutes(): Promise<void> {
	if (!this.apiRouter) {
		return;
	}
	
	const localRestApi = getPlugin(this.app, 'obsidian-local-rest-api');
	if (localRestApi) {
		await this.apiRouter.unregisterRoutes(localRestApi);
	}
}

export function getLocalEndpoint(): string {
	const localRestApi = getPlugin<LocalRestAPIPlugin>(this.app, 'obsidian-local-rest-api');
	if (localRestApi && localRestApi.settings) {
		const port = localRestApi.settings.port || 27124;
		return `http://localhost:${port}`;
	}
	return 'http://localhost:27124';
}