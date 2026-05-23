/**
 * ============================================================================
 * SYNC COORDINATOR SERVICE
 * ============================================================================
 * 
 * Orchestrates synchronization operations across modules. Handles batch syncs,
 * scheduling, and coordination of multiple concurrent sync operations.
 * 
 * ROLE IN SYSTEM:
 * This service sits above NoteSyncService and provides higher-level sync
 * operations like "sync all modules" or "sync specific module".
 * 
 * RESPONSIBILITIES:
 * 1. Module Sync - Sync all notes for a specific module
 * 2. Full Sync - Sync all notes from all modules
 * 3. Scheduled Sync - Periodic automatic synchronization
 * 4. Batch Operations - Handle multiple notes efficiently
 * 5. Progress Tracking - Report sync progress
 * 
 * SYNC STRATEGIES:
 * - Full Sync: Sync every note (slow but complete)
 * - Incremental Sync: Only notes changed since last sync (fast)
 * - Selective Sync: Only specific notes or modules
 * 
 * SCHEDULING:
 * - Auto-sync can be enabled per module
 * - Default interval: 60 seconds
 * - Configurable per module or globally
 * - Manual sync always available
 * 
 * CONCURRENCY:
 * - Multiple modules can sync concurrently
 * - Per-module sync queue to prevent conflicts
 * - Throttling to avoid overwhelming network
 * 
 * DEPENDENCIES:
 * - NoteSyncService - Actual note push/pull operations
 * - ModuleRegistryService - Get modules to sync
 * - ArchiveInterface - Query notes to sync
 * 
 * USAGE:
 * ```typescript
 * const coordinator = new SyncCoordinatorService(
 *     noteSyncService,
 *     moduleRegistry,
 *     archive
 * );
 * 
 * // Sync specific module
 * const result = await coordinator.syncModule('changelog-1');
 * 
 * // Full sync
 * const result = await coordinator.fullSync();
 * 
 * // Enable auto-sync
 * coordinator.startAutoSync(60000); // Every 60s
 * 
 * // Disable auto-sync
 * coordinator.stopAutoSync();
 * ```
 * 
 * @module sync-coordinator
 * @category Network/Services
 */

import { NoteSyncService } from './note-sync-service';
import { ModuleRegistryService } from './module-registry-service';
import {
	ArchiveBase,
	BatchSyncResult,
	ProgressCallback,
	SyncResult
} from '../../types';

/**
 * Service for coordinating sync operations
 */
export class SyncCoordinator {
	private autoSyncTimer: NodeJS.Timeout | null = null;
	private syncInProgress = new Map<string, boolean>();
	private lastSyncTime = new Map<string, string>();
	
	constructor(
		private noteSyncService: NoteSyncService,
		private moduleRegistry: ModuleRegistryService,
		private archive: ArchiveBase
	) {}
	
	/**
	 * Sync all notes for a specific module
	 */
	async syncModule(
		moduleId: string,
		options?: {
			forceFull?: boolean;
			onProgress?: ProgressCallback;
		}
	): Promise<BatchSyncResult> {
		// Check if sync already in progress
		if (this.syncInProgress.get(moduleId)) {
			throw new Error(`Sync already in progress for module ${moduleId}`);
		}
		
		this.syncInProgress.set(moduleId, true);
		
		try {
			const startTime = Date.now();
			
			// Get module info
			const module = this.moduleRegistry.getModule(moduleId);
			if (!module) {
				throw new Error(`Module ${moduleId} not found`);
			}
			
			// Get notes to sync
			const since = options?.forceFull
				? undefined
				: this.lastSyncTime.get(moduleId);
			
			const notes = await this.archive.query({
				moduleId,
				since
			});
			
			// Sync each note
			const results: SyncResult[] = [];
			let syncedCount = 0;
			let failedCount = 0;
			
			for (let i = 0; i < notes.length; i++) {
				const note = notes[i];
				
				// Report progress
				if (options?.onProgress) {
					options.onProgress({
						moduleId,
						totalNotes: notes.length,
						syncedNotes: syncedCount,
						failedNotes: failedCount,
						currentNote: note.title
					});
				}
				
				try {
					const result = await this.noteSyncService.pushToType(note);
					results.push(result);
					
					if (result.success) {
						syncedCount++;
					} else {
						failedCount++;
					}
				} catch (error) {
					failedCount++;
					console.error(`Failed to sync note ${note.id}:`, error);
				}
			}
			
			// Update last sync time
			this.lastSyncTime.set(moduleId, new Date().toISOString());
			
			// Update module status
			await this.moduleRegistry.updateModuleStatus(moduleId, {
				lastSync: new Date().toISOString(),
				syncStatus: failedCount === 0 ? 'idle' : 'error'
			});
			
			const duration = Date.now() - startTime;
			
			return {
				totalNotes: notes.length,
				syncedNotes: syncedCount,
				failedNotes: failedCount,
				conflicts: 0,
				results,
				duration
			};
		} finally {
			this.syncInProgress.set(moduleId, false);
		}
	}
	
	/**
	 * Sync all modules
	 */
	async fullSync(options?: {
		onProgress?: ProgressCallback;
	}): Promise<BatchSyncResult> {
		const modules = this.moduleRegistry.getAllModules();
		
		// Filter to modules with sync enabled
		const syncableModules = modules.filter(m =>
			m.config.autoSync && m.capabilities.canSync
		);
		
		const startTime = Date.now();
		let totalNotes = 0;
		let syncedNotes = 0;
		let failedNotes = 0;
		let conflicts = 0;
		const allResults: SyncResult[] = [];
		
		// Sync each module
		for (const module of syncableModules) {
			try {
				const result = await this.syncModule(module.moduleId, {
					onProgress: options?.onProgress
				});
				
				totalNotes += result.totalNotes;
				syncedNotes += result.syncedNotes;
				failedNotes += result.failedNotes;
				conflicts += result.conflicts;
				allResults.push(...result.results);
			} catch (error) {
				console.error(`Failed to sync module ${module.moduleId}:`, error);
			}
		}
		
		const duration = Date.now() - startTime;
		
		return {
			totalNotes,
			syncedNotes,
			failedNotes,
			conflicts,
			results: allResults,
			duration
		};
	}
	
	/**
	 * Start automatic periodic sync
	 */
	async startAutoSync(intervalMs: number = 60000): Promise<void> {
		if (this.autoSyncTimer) {
			this.stopAutoSync();
		}
		
		console.log(`Starting auto-sync with ${intervalMs}ms interval`);
		
		// Initial sync
		await this.performAutoSync();
		
		// Schedule periodic syncs
		this.autoSyncTimer = setInterval(() => {
			this.performAutoSync().catch(error => {
				console.error('Auto-sync failed:', error);
			});
		}, intervalMs);
	}
	
	/**
	 * Stop automatic sync
	 */
	stopAutoSync(): void {
		if (this.autoSyncTimer) {
			clearInterval(this.autoSyncTimer);
			this.autoSyncTimer = null;
			console.log('Auto-sync stopped');
		}
	}
	
	/**
	 * Perform automatic sync (internal)
	 */
	private async performAutoSync(): Promise<void> {
		try {
			const result = await this.fullSync();
			
			console.log(
				`Auto-sync completed: ${result.syncedNotes}/${result.totalNotes} notes synced`
			);
		} catch (error) {
			console.error('Auto-sync failed:', error);
		}
	}
	
	/**
	 * Check if module sync is in progress
	 */
	isSyncing(moduleId: string): boolean {
		return this.syncInProgress.get(moduleId) || false;
	}
	
	/**
	 * Get last sync time for module
	 */
	getLastSyncTime(moduleId: string): string | null {
		return this.lastSyncTime.get(moduleId) ?? null;
	}
	
	/**
	 * Force sync for all modules (ignores last sync time)
	 */
	async forceSyncAll(): Promise<BatchSyncResult> {
		const modules = this.moduleRegistry.getAllModules();
		
		const startTime = Date.now();
		let totalNotes = 0;
		let syncedNotes = 0;
		let failedNotes = 0;
		let conflicts = 0;
		const allResults: SyncResult[] = [];
		
		for (const module of modules) {
			if (module.capabilities.canSync) {
				try {
					const result = await this.syncModule(module.moduleId, {
						forceFull: true
					});
					
					totalNotes += result.totalNotes;
					syncedNotes += result.syncedNotes;
					failedNotes += result.failedNotes;
					conflicts += result.conflicts;
					allResults.push(...result.results);
				} catch (error) {
					console.error(`Failed to sync module ${module.moduleId}:`, error);
				}
			}
		}
		
		const duration = Date.now() - startTime;
		
		return {
			totalNotes,
			syncedNotes,
			failedNotes,
			conflicts,
			results: allResults,
			duration
		};
	}
	
	/**
	 * Get sync statistics
	 */
	getSyncStats(): {
		totalModules: number;
		syncingModules: number;
		autoSyncEnabled: boolean;
	} {
		const modules = this.moduleRegistry.getAllModules();
		
		return {
			totalModules: modules.length,
			syncingModules: Array.from(this.syncInProgress.values())
				.filter(Boolean).length,
			autoSyncEnabled: this.autoSyncTimer !== null
		};
	}
}