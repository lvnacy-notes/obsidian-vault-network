/**
 * ============================================================================
 * ARCHIVE
 * ============================================================================
 * 
 * Index of exports:
 * - ArchiveBase
 * - ArchiveBatchResult
 * - ArchiveInterface
 * - ArchiveStats
 */

import {
	NetworkNote,
	NoteQueryOptions
} from './note-types';

export interface ArchiveBase {
	create(note: NetworkNote): Promise<void>;
	read(id: string): Promise<NetworkNote | null>;
	query(options: NoteQueryOptions): Promise<NetworkNote[]>;
	update(id: string, updates: Partial<NetworkNote>): Promise<void>;
	delete(id: string): Promise<void>;
}

export interface ArchiveBatchResult {
	successful: string[]; // IDs of successful operations
	failed: Array<{
		id: string;
		error: string;
	}>;
}

/**
 * ============================================================================
 * MAIN ARCHIVE INTERFACE
 * ============================================================================
 */
export interface ArchiveInterface extends ArchiveBase {
	readonly name: string;
	
	// Batch operations
	bulkCreate(notes: NetworkNote[]): Promise<ArchiveBatchResult>;
	bulkUpdate(updates: Array<{ id: string; updates: Partial<NetworkNote> }>): Promise<ArchiveBatchResult>;
	bulkDelete(ids: string[]): Promise<ArchiveBatchResult>;
	
	// Maintenance
	stats(): Promise<ArchiveStats>;
	clear(): Promise<void>;
	cleanup(): Promise<void>;
	
	// Optional features
	initialize?(): Promise<void>;
	createIndex?(field: keyof NetworkNote): Promise<void>;
	dropIndex?(field: keyof NetworkNote): Promise<void>;
}

export interface ArchiveStats {
	totalRecords: number;
	notesByType: Record<string, number>;
	notesByModule: Record<string, number>;
	oldestRecord?: string; // ISO timestamp
	newestRecord?: string; // ISO timestamp
	storageSize?: number;  // bytes (if available)
}