/**
 * ============================================================================
 * VAULT CLIENT
 * ============================================================================
 * 
 * The main client interface for interacting with the Vault Network. Provides
 * a simplified API for vault registration, module management, and peer discovery.
 * 
 * ROLE IN SYSTEM:
 * This is the primary entry point for plugins to join and interact with the
 * network. Replaces the complex CarnivalPerformer with a clean, focused API.
 * 
 * RESPONSIBILITIES:
 * 1. Vault Registration - Register vault with network, get vault ID
 * 2. Module Management - Register modules, assign to types
 * 3. Peer Discovery - Discover other vaults, query by type
 * 4. Network Status - Connection status, peer counts, health
 * 
 * ARCHITECTURE:
 * ┌────────────────────────────────────┐
 * │         VaultClient                │
 * │                                    │
 * │  - Vault lifecycle                 │
 * │  - Module registry                 │
 * │  - Discovery coordination          │
 * │  - Network queries                 │
 * └────────┬───────────────────────────┘
 *          │
 *          ├─> VaultDiscoveryCoordinator (peer discovery)
 *          ├─> ModuleRegistry (module management)
 *          └─> TypeDiscovery (type queries)
 * 
 * SIMPLIFIED FROM CARNIVAL:
 * - No Territory service (modules assign to types directly)
 * - No Act service (handled by NoteSyncService in Week 4)
 * - No Query service (functionality distributed)
 * - Single focused client with clear responsibilities
 * 
 * USAGE:
 * ```typescript
 * const client = new VaultClient(
 *     networkConfig,
 *     storage,
 *     httpFetch
 * );
 * 
 * // Initialize and register vault
 * await client.initialize();
 * const vaultId = await client.registerVault('My Vault');
 * 
 * // Register modules
 * await client.registerModule('changelog-1', 'changelog');
 * await client.registerModule('tasks-1', 'tasks');
 * 
 * // Discover peers
 * const peers = await client.discoverType('changelog');
 * const allTypes = await client.getAllTypes();
 * 
 * // Network status
 * const status = client.getConnectionStatus();
 * const peerCount = client.getPeerCount();
 * 
 * // Cleanup
 * await client.unregister();
 * ```
 * 
 * @module vault-client
 * @category Network/Client
 */

// Core imports
import { v4 as uuidv4 } from 'uuid';

// Authentication & Encryption
import { SecureStoreManager } from '../utils/secure-store-manager';
import { VaultAuthManager } from '../auth/vault-auth-manager';
import { VaultEncryptionManager } from '../auth/vault-encryption-manager';
import { AuthenticatedHttpClient } from './authenticated-http-client';

// Discovery
import { VaultDiscoveryCoordinator } from './discovery/vault-discovery-coordinator';
import { PeerRegistry } from './discovery/peer-registry';
import { ModuleRegistryService } from './services/module-registry-service';
import { TypeDiscoveryService } from './services/type-discovery-service';
import { SyncCoordinator } from './services/sync-coordinator';

// Note Sync
import { NoteSyncService } from './services/note-sync-service';
import { ConflictResolver } from './services/conflict-resolver';

// Types
import {
	ArchiveInterface,
	BatchSyncResult,
	ConnectionStatus,
	DiscoveryStats,
	EncryptedPayload,
	HTTPFetch,
	ModuleAnnouncement,
	ModuleInfo,
	ModuleRegistrationRequest,
	ModuleCapabilities,
	NetworkConfig,
	NetworkHealth,
	NetworkNote,
	PeerRegistryEntry,
	StorageAdapter,
	SyncResult,
	VaultInfo,
	VaultCapabilities,
	VaultClientConfig,
	VaultClientDependencies,
	VaultMetadata,
	NetworkIdentity,
} from '../types';

/**
 * Main vault client for network interaction
 */
export class VaultClient {
	// Configuration
	private networkConfig: NetworkConfig;
	private clientConfig: VaultClientConfig;
	private archive: ArchiveInterface;
	private storage: StorageAdapter;
	private httpFetch: HTTPFetch;
	private getLocalEndpoint: () => string;

	// Discovery components
	private discoveryCoordinator: VaultDiscoveryCoordinator;
	private moduleRegistry: ModuleRegistryService;
	private peerRegistry: PeerRegistry;
	private syncCoordinator: SyncCoordinator;
	private typeDiscovery: TypeDiscoveryService;

	// Note sync
	private noteSync: NoteSyncService;
	private conflictResolver: ConflictResolver;

	// State
	private vaultId: string | null = null;
	private vaultName: string | null = null;
	private initialized = false;

	// Security components (optional)
	private secureStore: SecureStoreManager | null = null;
	private authManager: VaultAuthManager | null = null;
	private encryptionManager: VaultEncryptionManager | null = null;
	private authenticatedHTTP: AuthenticatedHttpClient | null = null;
	
	constructor(deps: VaultClientDependencies) {
		// Store dependencies
		this.networkConfig = deps.networkConfig;
		this.clientConfig = deps.clientConfig;
		this.archive = deps.archive;
		this.storage = deps.storage;
		this.httpFetch = deps.httpFetch;
		this.getLocalEndpoint = deps.getLocalEndpoint;
		this.secureStore = deps.secureStore || null;

		// Initialize security if SecureStore provided and auth enabled
		// Initialize security if SecureStore provided
		if (this.secureStore) {
			this.initializeSecurity();
		}
		
		// Initialize module registry
		this.moduleRegistry = new ModuleRegistryService(this.storage);

		// Initialize Conflict Resolver
		this.conflictResolver = new ConflictResolver(this.archive);
	}

	private initializeSecurity(): void {
		if (!this.secureStore) return;
		
		// Initialize auth and encryption managers directly with SecureStore
		this.authManager = new VaultAuthManager(this.secureStore);
		this.encryptionManager = new VaultEncryptionManager(this.secureStore);
		this.authenticatedHTTP = new AuthenticatedHttpClient(this.authManager);
		
		console.log('🔐 Security components initialized');
	}
	
	// ========================================================================
	// LIFECYCLE
	// ========================================================================
	
	/**
	 * Initialize the vault client
	 * Starts discovery system and loads saved state
	 */
	async initialize(): Promise<void> {
		if (this.initialized) {
			return;
		}

		// Initialize security first (if available)
		if (this.authManager && this.encryptionManager) {
			await this.authManager.initialize();
			await this.encryptionManager.initialize();
			
			// Register with proxy if in proxy mode
			if (this.clientConfig.mode === 'proxy' && this.clientConfig.proxyUrl) {
				await this.registerWithProxy();
			}
		}
		
		// Load saved vault ID if exists
		const savedVaultId = await this.storage.getItem('vault:id');
		const savedVaultName = await this.storage.getItem('vault:name');
		
		if (savedVaultId && savedVaultName) {
			this.vaultId = savedVaultId;
			this.vaultName = savedVaultName;
		}

		// Initialize peer registry
		this.peerRegistry = new PeerRegistry(
			this.networkConfig.identity.networkId,
			(peer) => this.onPeerAdded(peer),
			(vaultId) => this.onPeerRemoved(vaultId)
		);
		
		// Initialize discovery coordinator
		this.discoveryCoordinator = new VaultDiscoveryCoordinator(
			this.networkConfig.discovery,
			this.vaultId ?? `temp-${ uuidv4() }`,
			this.vaultName ?? 'Unregistered',
			this.networkConfig.identity.networkId,
			this.getLocalEndpoint,
			() => this.getModuleAnnouncements(),
			this.httpFetch,
			this.storage
		);
		
		// Initialize type discovery
		this.typeDiscovery = new TypeDiscoveryService(
			this.discoveryCoordinator
		);

		// Initialize note sync
		this.noteSync = new NoteSyncService(
			this.discoveryCoordinator,
			this.archive,
			this.httpFetch,
			this.vaultId ?? `temp-${ uuidv4() }`
		);

		// Initialize sync coordinator
		this.syncCoordinator = new SyncCoordinator(
			this.noteSync,
			this.moduleRegistry,
			this.archive
		);
		
		// Load modules from storage
		await this.moduleRegistry.initialize();
		
		// Start discovery if vault is registered
		if (this.vaultId) {
			await this.discoveryCoordinator.startDiscovery();
		}
		
		this.initialized = true;
	}

	private async registerWithProxy(): Promise<void> {
		if (!this.clientConfig.proxyUrl || !this.authManager) {
			throw new Error('Proxy URL and auth manager required');
		}
		
		const { publicKeyId, publicKeyJwk } = await this.authManager.getPublicKeyInfo();
		
		// Use basic fetch for registration (no auth needed for registration endpoint)
		const { fetchWithTimeout } = await import('./http-client');
		const response = await fetchWithTimeout(
			`${this.clientConfig.proxyUrl}/register`,
			{
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ publicKeyId, publicKeyJwk }),
			}
		);
		
		if (response.status >= 400) {
			throw new Error(`Failed to register with proxy: ${response.text}`);
		}
		
		console.log('✅ Registered with proxy server');
	}
	
	/**
	 * Register vault with network
	 * Generates vault ID and starts discovery
	 */
	async registerVault(vaultName: string): Promise<string> {
		if (!this.initialized) {
			throw new Error('Client not initialized. Call initialize() first.');
		}
		
		if (this.vaultId) {
			throw new Error('Vault already registered');
		}
		
		// Generate vault ID
		this.vaultId = uuidv4();
		this.vaultName = vaultName;
		
		// Save to storage
		await this.storage.setItem('vault:id', this.vaultId);
		await this.storage.setItem('vault:name', vaultName);
		
		// Start discovery
		await this.discoveryCoordinator.startDiscovery();
		
		return this.vaultId;
	}
	
	/**
	 * Unregister vault from network
	 * Stops discovery and clears state
	 */
	async unregister(): Promise<void> {
		if (!this.vaultId) {
			return;
		}
		
		// Stop discovery
		await this.discoveryCoordinator.stopDiscovery();
		
		// Clear state
		this.vaultId = null;
		this.vaultName = null;
		
		// Clear storage
		await this.storage.removeItem('vault:id');
		await this.storage.removeItem('vault:name');
		
		// Clear modules
		await this.moduleRegistry.clear();
	}
	
	// ========================================================================
	// MODULE MANAGEMENT
	// ========================================================================
	
	async registerModule(
		moduleId: string,
		typeName: string,
		options?: {
			moduleName?: string;
			capabilities?: Partial<ModuleCapabilities>;
		}
	): Promise<void> {
		if (!this.vaultId) {
			throw new Error('Vault not registered. Call registerVault() first.');
		}
		
		const request: ModuleRegistrationRequest = {
			moduleName: options?.moduleName ?? moduleId,
			typeName,
			vaultId: this.vaultId,
			capabilities: options?.capabilities
		};
		
		await this.moduleRegistry.registerModule(moduleId, request);
	}
	
	async unregisterModule(moduleId: string): Promise<void> {
		await this.moduleRegistry.unregisterModule(moduleId);
	}
	
	getRegisteredModules(): ModuleInfo[] {
		return this.moduleRegistry.getAllModules();
	}
	
	/**
	 * Get module by ID
	 */
	getModule(moduleId: string): ModuleInfo | null {
		return this.moduleRegistry.getModule(moduleId);
	}
	
	private getModuleAnnouncements(): ModuleAnnouncement[] {
		const modules = this.moduleRegistry.getAllModules();
		
		return modules.map(m => ({
			moduleId: m.moduleId,
			moduleName: m.moduleName,
			typeName: m.typeName,
			capabilities: m.capabilities
		}));
	}

	/*
	 * ========================================================================
	 * PEER MANAGEMENT (NEW - Enhanced with security keys)
	 * ========================================================================
	 */

	async registerPeer(peerInfo: {
		vaultId: string;
		vaultName: string;
		endpoint: string;
		modules: ModuleInfo[];
		authPublicKeyId?: string;
		authPublicKeyJwk?: JsonWebKey;
		encryptionPublicKeyJwk?: JsonWebKey;
	}): Promise<void> {
		// Register peer in peer registry (existing functionality)
		this.peerRegistry.addOrUpdatePeer(
			{
				messageType: 'announcement',
				messageId: uuidv4(),
				networkId: this.networkConfig.identity.networkId,
				vaultId: peerInfo.vaultId,
				vaultName: peerInfo.vaultName,
				endpoint: peerInfo.endpoint,
				modules: peerInfo.modules,
				timestamp: new Date().toISOString(),
				capabilities: {
					canRelay: false,
					canSync: true,
					supportedProtocols: ['http', 'https']
				}
			},
			'manual'
		);
		
		// Store security keys if provided (NEW)
		if (this.authManager && peerInfo.authPublicKeyId && peerInfo.authPublicKeyJwk) {
			await this.authManager.registerPeerPublicKey(
				peerInfo.authPublicKeyId,
				peerInfo.authPublicKeyJwk
			);
		}
		
		if (this.encryptionManager && peerInfo.encryptionPublicKeyJwk) {
			await this.encryptionManager.storePeerPublicKey(
				peerInfo.vaultId,
				peerInfo.encryptionPublicKeyJwk
			);
		}
		
		console.log(`✅ Registered peer: ${ peerInfo.vaultName } (${ peerInfo.vaultId })`);
	}

	private onPeerAdded(peer: PeerRegistryEntry): void {
		console.log(`Peer added: ${peer.vaultName} (${peer.vaultId}) via ${peer.discoveredVia}`);
	}
	
	private onPeerRemoved(vaultId: string): void {
		console.log(`Peer removed: ${vaultId}`);
	}
	
	/**
	 * ========================================================================
	 * TYPE DISCOVERY
	 * ========================================================================
	 */ 
	
	async discoverType(typeName: string): Promise<VaultInfo[]> {
		const peers = this.discoveryCoordinator.getPeersByType(typeName);
		return await Promise.resolve(peers.map(peer => this.peerToVaultInfo(peer)));
	}
	
	getAllTypes(): Promise<Map<string, VaultInfo[]>> {
		return Promise.resolve(this.typeDiscovery.discoverAllTypes());
	}
	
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
				capabilities: {
					canRead: m.capabilities.canRead,
					canWrite: m.capabilities.canWrite,
					canSync: m.capabilities.canSync,
					canDelete: m.capabilities.canDelete,
					supportedOperations: m.capabilities.supportedOperations || []
				},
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
				maxNoteSize: 10485760
			},
			status: {
				online: peer.isOnline,
				lastSeen: peer.lastSeen,
				discoveredVia: peer.discoveredVia,
				connectivity: peer.connectivity,
				syncStatus: 'idle'
			},
			metadata: {
				obsidianVersion: '0.0.0',
				pluginVersion: '2.0.0',
				platform: 'unknown',
				registeredAt: peer.firstSeen
			}
		};
	}
	
	/*
	 * ========================================================================
	 * NETWORK STATUS
	 * ========================================================================
	 */

	getNetworkInfo(): NetworkIdentity {
		return this.networkConfig.identity;
	}
	
	getPeerCount(): number {
		return this.discoveryCoordinator.getOnlinePeers().length;
	}
	
	getConnectionStatus(): ConnectionStatus {
		const stats = this.discoveryCoordinator.getStats();
		const health = this.determineHealth(stats);
		
		return {
			connected: stats.onlinePeers > 0,
			peerCount: stats.onlinePeers,
			lastSync: new Date().toISOString(),
			health
		};
	}
	
	private determineHealth(stats: DiscoveryStats): NetworkHealth {
		if (stats.onlinePeers === 0) {
			return 'offline';
		}
		
		if (stats.onlinePeers < stats.totalPeers * 0.5) {
			return 'degraded';
		}
		
		return 'healthy';
	}
	
	getDiscoveryStats(): DiscoveryStats {
		return this.discoveryCoordinator.getStats();
	}
	
	getVaultId(): string | null {
		return this.vaultId;
	}
	
	getVaultName(): string | null {
		return this.vaultName;
	}
	
	isRegistered(): boolean {
		return this.vaultId !== null;
	}

	getVaultInfo(): VaultInfo {
		const vaultInfo: VaultInfo = {
			vaultId: this.vaultId ?? 'unregistered',
			vaultName: this.vaultName ?? 'Unregistered',
			networkId: this.networkConfig.identity.networkId,
			endpoint: this.getLocalEndpoint(),
			modules: this.moduleRegistry.getAllModules(),
			capabilities: {
				canSync: true,
				canRelay: false,
				canCreateTypes: false,
				supportedProtocols: ['http', 'https'],
				maxNoteSize: 10485760
			},
			status: {
				online: true,
				lastSeen: new Date().toISOString(),
				discoveredVia: 'local-broadcast',
				connectivity: 'local',
				syncStatus: 'idle'
			},
			metadata: {
				obsidianVersion: '0.0.0',
				pluginVersion: '2.0.0',
				platform: 'desktop',
				registeredAt: new Date().toISOString()
			}
		};
		
		return vaultInfo;
	}

	/*
	 * ========================================================================
	 * NOTE SYNCHRONIZATION
	 * ========================================================================
	 */
	
	/**
	 * Sync a note to all vaults with matching type
	 */
	async syncNote(note: NetworkNote): Promise<SyncResult> {
		if (!this.vaultId) {
			throw new Error('Vault not registered');
		}
		
		return await this.noteSync.pushToType(note);
	}

	async syncNoteToPeer(peerId: string, note: NetworkNote): Promise<SyncResult> {
		const peer = this.peerRegistry.getPeer(peerId);
		if (!peer) {
			throw new Error(`Unknown peer: ${peerId}`);
		}
		
		// Determine target URL
		const targetUrl = this.buildTargetUrl(peer.endpoint, '/api/notes/sync');
		
		// Prepare payload
		let payload: string | EncryptedPayload;
		let contentType = 'application/json';
		
		// Encrypt if E2EE enabled and peer has encryption key
		if (this.clientConfig.enableE2EE && this.encryptionManager) {
			const peerEncKey = await this.encryptionManager.getPeerPublicKey(peerId);
			if (peerEncKey) {
				payload = await this.encryptionManager.encryptNote(note, peerEncKey, peerId);
				contentType = 'application/json+encrypted';
			} else {
				payload = JSON.stringify(note);
			}
		} else {
			payload = JSON.stringify(note);
		}
		
		// Send request
		const response = await this.sendRequest(targetUrl, {
			method: 'POST',
			headers: { 'Content-Type': contentType },
			body: JSON.stringify(payload),
		});
		
		return response.json as SyncResult;
	}
	
	/**
	 * Pull notes from network by type
	 */
	async pullNotes(
		typeName: string,
		since?: string
	): Promise<NetworkNote[]> {
		if (!this.vaultId) {
			throw new Error('Vault not registered');
		}
		
		return await this.noteSync.pullFromType(typeName, since);
	}
	
	/**
	 * Sync all notes for a module
	 */
	async syncModule(moduleId: string): Promise<BatchSyncResult> {
		if (!this.vaultId) {
			throw new Error('Vault not registered');
		}
		
		return await this.syncCoordinator.syncModule(moduleId);
	}
	
	/**
	 * Sync all modules (full sync)
	 */
	async fullSync(): Promise<BatchSyncResult> {
		if (!this.vaultId) {
			throw new Error('Vault not registered');
		}
		
		return await this.syncCoordinator.fullSync();
	}

	private buildTargetUrl(peerEndpoint: string, path: string): string {
		if (this.clientConfig.mode === 'proxy' && this.clientConfig.proxyUrl) {
			return this.clientConfig.proxyUrl;
		}
		return `${peerEndpoint}${path}`;
	}

	private async sendRequest(
		url: string,
		options: {
			method: string;
			headers?: Record<string, string>;
			body?: string;
		}
	): Promise<any> {
		// If auth enabled, use authenticated HTTP
		if (this.authenticatedHTTP) {
			if (this.clientConfig.mode === 'proxy' && this.clientConfig.proxyUrl) {
				// Proxy mode: wrap request
				return await this.authenticatedHTTP.postJson(
					`${this.clientConfig.proxyUrl}/proxy`,
					{
						url,
						method: options.method,
						headers: options.headers,
						data: options.body,
					}
				);
			} else {
				// Direct mode: send authenticated request
				return await this.authenticatedHTTP.request(url, options);
			}
		}
		
		// Fallback: no auth (backward compatibility)
		const { fetchWithTimeout } = await import('./http-client');
		return await fetchWithTimeout(url, options);
	}

	/**
	 * ========================================================================
	 * AUTO-SYNC
	 * ========================================================================
	 */
	
	startAutoSync(intervalMs: number = 60000): void {
		this.syncCoordinator.startAutoSync(intervalMs);
	}
	
	stopAutoSync(): void {
		this.syncCoordinator.stopAutoSync();
	}
	
	isSyncing(moduleId: string): boolean {
		return this.syncCoordinator.isSyncing(moduleId);
	}
	
	getSyncStats(): {
		totalModules: number;
		syncingModules: number;
		autoSyncEnabled: boolean;
	} {
		return this.syncCoordinator.getSyncStats();
	}
}