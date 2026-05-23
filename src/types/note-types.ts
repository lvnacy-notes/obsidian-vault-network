/**
 * ============================================================================
 * NETWORK CORE
 * ============================================================================
 * 
 * Note and synchronization types
 * 
 * Index of exports:
 * - BatchSyncRequest
 * - BatchSyncResult
 * - ConflictType
 * - ConflictResolution
 * - NetworkNote
 * - NoteMetadata
 * - NoteAttachment
 * - NoteConflict
 * - NoteCreateRequest
 * - NoteDeletionRequest
 * - NoteDeletionResult
 * - NoteQueryOptions
 * - NoteQueryResult
 * - NoteSyncInfo
 * - NoteSyncStatus
 * - NoteUpdateRequest
 * - SyncFailure
 * - SyncPreferences
 * - SyncResult
 * - VectorClock
 */

export interface BatchSyncRequest {
	moduleId: string;
	noteIds?: string[];            // Specific notes (empty = all)
	options?: {
		forceFull: boolean;        // Force full sync
		skipConflicts: boolean;    // Skip conflicted notes
	};
}

export interface BatchSyncResult {
	totalNotes: number;
	syncedNotes: number;
	failedNotes: number;
	conflicts: number;
	results: SyncResult[];
	duration: number;              // Milliseconds
}

export type ConflictType = 
	| 'concurrent-edit'            // Both vaults modified simultaneously
	| 'delete-modify'              // One deleted, other modified
	| 'schema-mismatch'            // Different type schemas
	| 'content-divergence';        // Content diverged over time

export interface ConflictResolution {
	strategy: 'last-write-wins' | 'first-write-wins' | 'manual' | 'merge';
	resolvedBy: string;            // Vault ID that resolved
	resolvedAt: string;
	mergedContent?: string;        // If merged
}

/**
 * Network note - the core data unit being synced
 */
export interface NetworkNote {
	id: string;                    // UUID
	vaultId: string;               // Origin vault
	moduleId: string;              // Source module
	typeName: string;              // Type classification
	title: string;                 // Note title
	content: string;               // Markdown content
	metadata: NoteMetadata;
	syncInfo: NoteSyncInfo;
	createdAt: string;
	updatedAt: string;
}

export interface NoteAttachment {
	id: string;
	filename: string;
	mimeType: string;
	size: number;                  // Bytes
	url?: string;                  // URL if hosted
	hash?: string;                 // Content hash
}

export interface NoteConflict {
	noteId: string;
	localVersion: NetworkNote;
	remoteVersion: NetworkNote;
	conflictType: ConflictType;
	detectedAt: string;
	resolution?: ConflictResolution;
}

export interface NoteCreateRequest {
	moduleId: string;
	title: string;
	content: string;
	metadata?: Partial<NoteMetadata>;
	syncPreferences?: SyncPreferences;
}

export interface NoteDeletionRequest {
	id: string;
	moduleId: string;
	hardDelete: boolean;           // Permanently delete vs mark as deleted
	propagateToNetwork: boolean;   // Sync deletion to other vaults
}

export interface NoteDeletionResult {
	success: boolean;
	deletedAt: string;
	propagatedTo: string[];        // Vault IDs deletion was synced to
}

export interface NoteMetadata {
	tags?: string[];
	frontmatter?: Record<string, any>;
	author?: string;
	fileHash?: string;
	filePath?: string;
	attachments?: NoteAttachment[];
	customFields?: Record<string, any>;
}

export interface NoteQueryOptions {
	vaultId?: string;
	moduleId?: string;
	typeName?: string;
	tags?: string[];
	dateRange?: {
		start?: string;
		end?: string;
	};
	searchQuery?: string;          // Full-text search
	limit?: number;
	since?: string;
	offset?: number;
	sortBy?: 'createdAt' | 'updatedAt' | 'title';
	sortOrder?: 'asc' | 'desc';
}

export interface NoteQueryResult {
	notes: NetworkNote[];
	total: number;
	hasMore: boolean;
	nextOffset?: number;
}

export interface NoteSyncInfo {
	version: number;               // Version number (increments on update)
	syncStatus: NoteSyncStatus;
	lastSyncedAt?: string;
	syncedToVaults: string[];      // Vault IDs that have this note
	conflictWith?: string[];       // Note IDs with conflicts
	vectorClock?: VectorClock;     // For causality tracking
}

export type NoteSyncStatus = 
	| 'local-only'                 // Not yet synced
	| 'syncing'                    // Sync in progress
	| 'synced'                     // Successfully synced
	| 'conflict'                   // Conflict detected
	| 'error';                     // Sync failed

export interface NoteUpdateRequest {
	id: string;
	title?: string;
	content?: string;
	metadata?: Partial<NoteMetadata>;
}

export type ProgressCallback = (progress: SyncProgress) => void;

export interface SyncFailure {
	vaultId: string;
	vaultName: string;
	reason: string;
	errorCode?: string;
	retryable: boolean;
}

export interface SyncPreferences {
	autoSync: boolean;             // Auto-sync this note
	syncToVaults?: string[];       // Specific vaults to sync to (empty = all)
	syncDirection: 'push' | 'pull' | 'bidirectional';
	requireAcknowledgment: boolean; // Wait for confirmation
}

export interface SyncProgress {
	moduleId: string;
	totalNotes: number;
	syncedNotes: number;
	failedNotes: number;
	currentNote?: string;
}

export interface SyncResult {
	noteId: string;
	success: boolean;
	syncedToVaults: string[];      // Successfully synced to these vaults
	failedVaults: SyncFailure[];   // Failed vault syncs
	conflicts: NoteConflict[];     // Detected conflicts
	timestamp: string;
}

/**
 * Vector clock for distributed causality
 */
export interface VectorClock {
	clocks: Record<string, number>; // vaultId -> clock value
}