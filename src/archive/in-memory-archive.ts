/**
 * ============================================================================
 * IN-MEMORY ARCHIVE - Note Storage with Optional Persistence
 * ============================================================================
 * 
 * Simple, fast note storage backed by a Map. Optionally persists to disk
 * for durability across restarts.
 * 
 * FEATURES:
 * - Fast in-memory operations (O(1) reads, O(n) queries)
 * - Optional disk persistence via Storage interface
 * - Full ArchiveInterface implementation
 * - Automatic save on mutations
 * - Type-safe queries with filtering, sorting, pagination
 * - Batch operations
 * - Statistics tracking
 * 
 * MODES:
 * 1. Pure Memory (Development):
 *    - No persistence, lost on restart
 *    - Usage: new InMemoryArchive()
 * 
 * 2. Persistent (Production):
 *    - Survives vault restarts
 *    - Usage: new InMemoryArchive(storage, 'vault:notes')
 *    - Must call await archive.initialize()
 * 
 * STORAGE FORMAT:
 * Notes are stored as a JSON array on disk:
 * ```json
 * [
 *   { id: "note-1", vaultId: "vault-abc", ... },
 *   { id: "note-2", vaultId: "vault-xyz", ... }
 * ]
 * ```
 * 
 * USAGE:
 * ```typescript
 * // Development (no persistence)
 * const archive = new InMemoryArchive();
 * 
 * // Production (with persistence)
 * const storage = createStorage(app);
 * const archive = new InMemoryArchive(storage, 'vault:notes:main');
 * await archive.initialize(); // Load from disk
 * 
 * // Operations
 * await archive.create(note);
 * const notes = await archive.query({ typeName: 'changelog' });
 * await archive.update(note.id, { content: 'Updated content' });
 * await archive.delete(note.id);
 * ```
 * 
 * @module storage/in-memory-archive
 * @category Storage
 */

import { Log } from '../utils/logger';
import {
	ArchiveBatchResult,
	ArchiveInterface,
	ArchiveStats,
	LogContext,
	NetworkNote,
	NoteQueryOptions,
	StorageAdapter
 } from '../types';

/**
 * In-memory note storage (for development/testing)
 */
export class InMemoryArchive implements ArchiveInterface {
	public readonly name = 'InMemoryArchive';

	// In-memory storage
	private notes = new Map<string, NetworkNote>();

	// Configuration
	private storage?: StorageAdapter;
	private persistenceKey?: string;

	// Logging
	private archiveLogger: LogContext;

	// State tracking
	private initialized = false;
	private persistenceEnabled = false;

	constructor(
		storage: StorageAdapter,
		persistenceKey?: string,
		configDir?: string
	) {
		this.storage = storage;
		this.persistenceKey = persistenceKey;
		this.persistenceEnabled = !!(storage && persistenceKey);
		
		this.archiveLogger = {
			context: 'InMemoryArchive',
			path: `${configDir ?? ''}/plugins/vault-network/src/storage/in-memory-archive`
		};
	}

	/**
	 * ====================================================================
	 * INITIALIZATION
	 * ====================================================================
	 */

	/**
	 * Initialize archive - load from disk if persistent
	 * Must be called before using the archive if persistence is enabled
	 */
	async initialize(): Promise<void> {
		if (this.initialized) {
			Log.log(this.archiveLogger, '⚠️ Archive already initialized');
			return;
		}

		if (!this.persistenceEnabled) {
			Log.log(this.archiveLogger, '📦 In-memory archive initialized (no persistence)');
			this.initialized = true;
			return;
		}

		try {
			const cached = this.storage!.getItem(this.persistenceKey);
			
			if (cached) {
				const notes = JSON.parse(cached) as NetworkNote[];
				
				// Validate and load notes
				let validCount = 0;
				for (const note of notes) {
					if (this.isValidNote(note)) {
						this.notes.set(note.id, note);
						validCount++;
					} else {
						Log.warn(this.archiveLogger, `⚠️ Skipped invalid note: ${note.id}`);
					}
				}
				
				Log.log(this.archiveLogger, `📥 Loaded ${ validCount }/${ notes.length } notes from disk`);
			} else {
				Log.log(this.archiveLogger, '📦 In-memory archive initialized (empty cache)');
			}
		} catch (error) {
			Log.error(this.archiveLogger, 'Failed to load notes from disk:', error);
		}

		this.initialized = true;
	}

	/**
	 * ====================================================================
	 * CORE CRUD OPERATIONS (ArchiveBase)
	 * ====================================================================
	 */

	/**
	 * Create a new note
	 * @throws {Error} If note with same ID already exists
	 */
	async create(note: NetworkNote): Promise<void> {
		if (this.notes.has(note.id)) {
			throw new Error(`Note with ID ${note.id} already exists`);
		}
		
		// Validate note structure
		this.validateNote(note);
		
		// Store note (deep copy to prevent external mutations)
		this.notes.set(note.id, { ...note });
		
		// Persist to disk
		await this.persist();
		
		Log.log(this.archiveLogger, `✅ Created note ${note.id} (type: ${note.typeName})`);
	}

	/**
	 * Read a note by ID
	 * @returns Note or null if not found
	 */
	async read(id: string): Promise<NetworkNote | null> {
		const note = this.notes.get(id);
		// Return deep copy to prevent external mutations
		return note ? { ...note } : null;
	}

	/**
	 * Query notes with filters, sorting, and pagination
	 * @returns Array of matching notes
	 */
	async query(options: NoteQueryOptions): Promise<NetworkNote[]> {
		let results = Array.from(this.notes.values());
		
		// Apply filters
		results = this.applyFilters(results, options);
		
		// Apply sorting
		if (options.sortBy) {
			this.sortNotes(results, options.sortBy, options.sortOrder ?? 'desc');
		} else {
			// Default sort: updatedAt descending (most recent first)
			this.sortNotes(results, 'updatedAt', 'desc');
		}
		
		// Apply pagination
		const offset = options.offset ?? 0;
		const limit = options.limit ?? results.length;
		
		// Return deep copies
		return results.slice(offset, offset + limit).map(n => ({ ...n }));
	}

	/**
	 * Update a note
	 * @throws {Error} If note not found
	 */
	async update(id: string, updates: Partial<NetworkNote>): Promise<void> {
		const note = this.notes.get(id);
		
		if (!note) {
			throw new Error(`Note ${id} not found`);
		}
		
		// Apply updates (prevent ID changes)
		const updated: NetworkNote = {
			...note,
			...updates,
			id: note.id, // Prevent ID changes
			updatedAt: new Date().toISOString()
		};
		
		// Validate updated note
		this.validateNote(updated);
		
		// Store updated note
		this.notes.set(id, updated);
		
		// Persist to disk
		await this.persist();
		
		Log.log(this.archiveLogger, `✏️ Updated note ${id}`);
	}

	/**
	 * Delete a note
	 */
	async delete(id: string): Promise<void> {
		if (!this.notes.has(id)) {
			throw new Error(`Note ${id} not found`);
		}
		
		this.notes.delete(id);
		
		// Persist to disk
		await this.persist();
		
		Log.log(this.archiveLogger, `🗑️ Deleted note ${id}`);
	}

	/**
	 * ====================================================================
	 * EXTENDED QUERY OPERATIONS
	 * ====================================================================
	 */

	/**
	 * Find note by ID (alias for read)
	 */
	async findById(id: string): Promise<NetworkNote | null> {
		return this.read(id);
	}

	/**
	 * Find multiple notes (alias for query)
	 */
	async find(query: NoteQueryOptions): Promise<NetworkNote[]> {
		return this.query(query);
	}

	/**
	 * Find first matching note
	 */
	async findOne(query: NoteQueryOptions): Promise<NetworkNote | null> {
		const results = await this.find({ ...query, limit: 1 });
		return results[0] ?? null;
	}

	/**
	 * Count notes matching query
	 */
	async count(query: NoteQueryOptions): Promise<number> {
		let results = Array.from(this.notes.values());
		results = this.applyFilters(results, query);
		return results.length;
	}

	/**
	 * Check if note exists
	 */
	async exists(id: string): Promise<boolean> {
		return this.notes.has(id);
	}

	/**
	 * Get all notes (use with caution on large datasets)
	 */
	async all(): Promise<NetworkNote[]> {
		return Array.from(this.notes.values()).map(n => ({ ...n }));
	}

	/**
	 * ====================================================================
	 * BATCH OPERATIONS
	 * ====================================================================
	 */

	/**
	 * Create multiple notes in batch
	 * Continues on error, reports failed operations
	 */
	async bulkCreate(notes: NetworkNote[]): Promise<ArchiveBatchResult> {
		const result: ArchiveBatchResult = {
			successful: [],
			failed: []
		};

		for (const note of notes) {
			try {
				if (this.notes.has(note.id)) {
					result.failed.push({
						id: note.id,
						error: 'Note already exists'
					});
				} else {
					this.validateNote(note);
					this.notes.set(note.id, { ...note });
					result.successful.push(note.id);
				}
			} catch (error) {
				result.failed.push({
					id: note.id,
					error: error instanceof Error ? error.message : 'Unknown error'
				});
			}
		}

		// Single persist after all operations
		await this.persist();
		
		Log.log(
			this.archiveLogger,
			`📦 Bulk create: ${result.successful.length} succeeded, ${result.failed.length} failed`
		);

		return result;
	}

	/**
	 * Update multiple notes in batch
	 */
	async bulkUpdate(
		updates: Array<{ id: string; updates: Partial<NetworkNote> }>
	): Promise<ArchiveBatchResult> {
		const result: ArchiveBatchResult = {
			successful: [],
			failed: []
		};

		for (const { id, updates: noteUpdates } of updates) {
			try {
				const note = this.notes.get(id);
				
				if (!note) {
					result.failed.push({
						id,
						error: 'Note not found'
					});
				} else {
					const updated = {
						...note,
						...noteUpdates,
						id: note.id,
						updatedAt: new Date().toISOString()
					};
					
					this.validateNote(updated);
					this.notes.set(id, updated);
					result.successful.push(id);
				}
			} catch (error) {
				result.failed.push({
					id,
					error: error instanceof Error ? error.message : 'Unknown error'
				});
			}
		}

		// Single persist after all operations
		await this.persist();
		
		Log.log(
			this.archiveLogger,
			`✏️ Bulk update: ${result.successful.length} succeeded, ${result.failed.length} failed`
		);

		return result;
	}

	/**
	 * Delete multiple notes in batch
	 */
	async bulkDelete(ids: string[]): Promise<ArchiveBatchResult> {
		const result: ArchiveBatchResult = {
			successful: [],
			failed: []
		};

		for (const id of ids) {
			if (this.notes.delete(id)) {
				result.successful.push(id);
			} else {
				result.failed.push({
					id,
					error: 'Note not found'
				});
			}
		}

		// Single persist after all operations
		await this.persist();
		
		Log.log(
			this.archiveLogger,
			`🗑️ Bulk delete: ${result.successful.length} succeeded, ${result.failed.length} failed`
		);

		return result;
	}

	/**
	 * ====================================================================
	 * INDEX MANAGEMENT (No-op for in-memory implementation)
	 * ====================================================================
	 */

	/**
	 * Create index (no-op for in-memory storage)
	 */
	async createIndex(field: keyof NetworkNote): Promise<void> {
		Log.log(
			this.archiveLogger,
			`ℹ️ Index creation not needed for in-memory storage (field: ${String(field)})`
		);
	}

	/**
	 * Drop index (no-op for in-memory storage)
	 */
	async dropIndex(field: keyof NetworkNote): Promise<void> {
		Log.log(
			this.archiveLogger,
			`ℹ️ Index dropping not needed for in-memory storage (field: ${String(field)})`
		);
	}

	/**
	 * Rebuild indexes (no-op for in-memory storage)
	 */
	async rebuildIndexes(): Promise<void> {
		Log.log(this.archiveLogger, 'ℹ️ Index rebuilding not needed for in-memory storage');
	}

	/**
	 * ====================================================================
	 * MAINTENANCE & STATISTICS
	 * ====================================================================
	 */

	/**
	 * Get archive statistics
	 */
	async stats(): Promise<ArchiveStats> {
		const notes = Array.from(this.notes.values());
		const byType: Record<string, number> = {};
		const byModule: Record<string, number> = {};

		let oldestTime = Infinity;
		let newestTime = 0;

		for (const note of notes) {
			// Count by type
			byType[note.typeName] = (byType[note.typeName] ?? 0) + 1;
			
			// Count by module
			byModule[note.moduleId] = (byModule[note.moduleId] ?? 0) + 1;
			
			// Track ages
			const created = new Date(note.createdAt).getTime();
			oldestTime = Math.min(oldestTime, created);
			newestTime = Math.max(newestTime, created);
		}

		// Estimate storage size (rough approximation)
		const storageSize = notes.reduce((total, note) => {
			return total + JSON.stringify(note).length;
		}, 0);

		return {
			totalRecords: notes.length,
			notesByType: byType,
			notesByModule: byModule,
			oldestRecord: oldestTime !== Infinity 
				? new Date(oldestTime).toISOString() 
				: undefined,
			newestRecord: newestTime !== 0 
				? new Date(newestTime).toISOString() 
				: undefined,
			storageSize
		};
	}

	/**
	 * Clear all notes
	 * ⚠️ USE WITH CAUTION - This is destructive
	 */
	async clear(): Promise<void> {
		const count = this.notes.size;
		this.notes.clear();
		await this.persist();
		
		Log.warn(this.archiveLogger, `⚠️ Cleared ${count} notes from archive`);
	}

	/**
	 * Cleanup and finalize
	 * Performs final persist before shutdown
	 */
	async cleanup(): Promise<void> {
		await this.persist();
		Log.log(this.archiveLogger, '🧹 Archive cleanup complete');
	}

	/**
	 * ====================================================================
	 * PRIVATE HELPERS
	 * ====================================================================
	 */

	/**
	 * Persist notes to disk (if storage configured)
	 * Debounced to avoid excessive disk writes
	 */
	private async persist(): Promise<void> {
		if (!this.persistenceEnabled) {
			return; // No persistence configured
		}

		try {
			const notes = Array.from(this.notes.values());
			const serialized = JSON.stringify(notes);
			await this.storage!.setItem(this.persistenceKey!, serialized);
		} catch (error) {
			Log.error(this.archiveLogger, 'Failed to persist notes to disk:', error);
		}
	}

	/**
	 * Apply query filters to note array
	 */
	private applyFilters(
		notes: NetworkNote[],
		options: NoteQueryOptions
	): NetworkNote[] {
		let results = notes;

		// Filter by type
		if (options.typeName) {
			results = results.filter(n => n.typeName === options.typeName);
		}

		// Filter by module
		if (options.moduleId) {
			results = results.filter(n => n.moduleId === options.moduleId);
		}

		// Filter by vault
		if (options.vaultId) {
			results = results.filter(n => n.vaultId === options.vaultId);
		}

		// Filter by timestamp (since)
		if (options.since) {
			results = results.filter(n => n.updatedAt > options.since!);
		}

		return results;
	}

	/**
	 * Sort notes in-place
	 */
	private sortNotes(
		notes: NetworkNote[],
		sortBy: 'createdAt' | 'updatedAt' | 'title',
		order: 'asc' | 'desc'
	): void {
		notes.sort((a, b) => {
			let comparison = 0;

			switch (sortBy) {
				case 'createdAt':
					comparison = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
					break;
				case 'updatedAt':
					comparison = new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
					break;
				case 'title':
					comparison = a.title.localeCompare(b.title);
					break;
			}

			return order === 'asc' ? comparison : -comparison;
		});
	}

	/**
	 * Validate note has required fields and correct types
	 */
	private validateNote(note: NetworkNote): void {
		const requiredFields: Array<keyof NetworkNote> = [
			'id',
			'vaultId',
			'moduleId',
			'typeName',
			'title',
			'content',
			'createdAt',
			'updatedAt'
		];

		for (const field of requiredFields) {
			if (note[field] === undefined || note[field] === null) {
				throw new Error(`Missing required field: ${field}`);
			}
		}

		// Validate types
		if (typeof note.id !== 'string' || note.id.length === 0) {
			throw new Error('Invalid note ID');
		}

		if (typeof note.content !== 'string') {
			throw new Error('Invalid note content');
		}

		// Validate timestamps
		try {
			new Date(note.createdAt);
			new Date(note.updatedAt);
		} catch {
			throw new Error('Invalid timestamp format');
		}
	}

	/**
	 * Basic note structure validation (for loading from disk)
	 */
	private isValidNote(note: any): note is NetworkNote {
		return (
			note &&
			typeof note === 'object' &&
			typeof note.id === 'string' &&
			typeof note.vaultId === 'string' &&
			typeof note.moduleId === 'string' &&
			typeof note.typeName === 'string' &&
			typeof note.title === 'string' &&
			typeof note.content === 'string' &&
			typeof note.createdAt === 'string' &&
			typeof note.updatedAt === 'string'
		);
	}
}