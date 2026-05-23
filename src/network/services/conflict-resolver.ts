/**
 * ============================================================================
 * CONFLICT RESOLVER SERVICE
 * ============================================================================
 * 
 * Handles conflict detection and resolution when the same note is modified
 * simultaneously on different vaults.
 * 
 * ROLE IN SYSTEM:
 * When two vaults edit the same note at the same time, this service detects
 * the conflict and resolves it according to configured strategy.
 * 
 * RESPONSIBILITIES:
 * 1. Conflict Detection - Identify when notes conflict
 * 2. Strategy Application - Apply resolution strategy
 * 3. Merge Operations - Attempt automatic merging
 * 4. Manual Resolution - Support user-driven resolution
 * 
 * CONFLICT TYPES:
 * 1. Concurrent Edit - Both vaults modified same note
 * 2. Delete-Modify - One deleted, other modified
 * 3. Schema Mismatch - Different type schemas
 * 4. Content Divergence - Content has diverged significantly
 * 
 * RESOLUTION STRATEGIES:
 * 1. Last-Write-Wins - Keep note with latest timestamp
 * 2. First-Write-Wins - Keep original version
 * 3. Manual - Present both versions to user
 * 4. Merge - Attempt automatic content merge
 * 
 * MERGE ALGORITHM:
 * For text content:
 * - Line-by-line comparison
 * - Keep unique lines from both versions
 * - Mark conflicts with markers
 * - User can manually edit result
 * 
 * DEPENDENCIES:
 * - ArchiveInterface - Read/update notes
 * 
 * USAGE:
 * ```typescript
 * const resolver = new ConflictResolverService(archive);
 * 
 * // Detect conflict
 * const conflict = resolver.detectConflict(localNote, remoteNote);
 * 
 * if (conflict) {
 *     // Resolve with strategy
 *     const resolved = await resolver.resolveConflict(
 *         conflict,
 *         'last-write-wins'
 *     );
 *     
 *     // Update local note
 *     await archive.update(resolved.id, resolved);
 * }
 * ```
 * 
 * @module conflict-resolver
 * @category Network/Services
 */

import {
	ArchiveBase,
	ConflictType,
	ConflictResolutionStrategy,
	NetworkNote,
	NoteConflict
} from '../../types';

export class ConflictResolver {
	constructor(
		private archive: ArchiveBase
	) {}
	
	/**
	 * Detect if two notes conflict
	 */
	detectConflict(
		localNote: NetworkNote,
		remoteNote: NetworkNote
	): NoteConflict | null {
		// Must be same note ID
		if (localNote.id !== remoteNote.id) {
			return null;
		}
		
		// If timestamps match exactly, no conflict
		if (localNote.updatedAt === remoteNote.updatedAt) {
			return null;
		}
		
		// Determine conflict type
		const conflictType = this.determineConflictType(localNote, remoteNote);
		
		return {
			noteId: localNote.id,
			localVersion: localNote,
			remoteVersion: remoteNote,
			conflictType,
			detectedAt: new Date().toISOString(),
			resolution: undefined
		};
	}
	
	/**
	 * Resolve conflict using strategy
	 */
	async resolveConflict(
		conflict: NoteConflict,
		strategy: ConflictResolutionStrategy
	): Promise<NetworkNote> {
		let resolved: NetworkNote;
		
		switch (strategy) {
			case 'last-write-wins':
				resolved = this.resolveLastWriteWins(conflict);
				break;
				
			case 'first-write-wins':
				resolved = this.resolveFirstWriteWins(conflict);
				break;
				
			case 'merge':
				resolved = this.resolveMerge(conflict);
				break;
				
			case 'manual':
				// Return both versions for user to resolve
				throw new Error('Manual resolution required');
				
			default:
				resolved = this.resolveLastWriteWins(conflict);
		}
		
		// Update note with resolution
		resolved.syncInfo = {
			...resolved.syncInfo,
			syncStatus: 'synced'
		};
		
		// Save to archive
		await this.archive.update(resolved.id, resolved);
		
		return resolved;
	}
	
	/**
	 * Resolve using last-write-wins strategy
	 */
	private resolveLastWriteWins(conflict: NoteConflict): NetworkNote {
		const local = conflict.localVersion;
		const remote = conflict.remoteVersion;
		
		// Compare updatedAt timestamps
		if (remote.updatedAt > local.updatedAt) {
			return remote;
		} else {
			return local;
		}
	}
	
	/**
	 * Resolve using first-write-wins strategy
	 */
	private resolveFirstWriteWins(conflict: NoteConflict): NetworkNote {
		const local = conflict.localVersion;
		const remote = conflict.remoteVersion;
		
		// Compare createdAt timestamps
		if (remote.createdAt < local.createdAt) {
			return remote;
		} else {
			return local;
		}
	}
	
	/**
	 * Resolve using automatic merge
	 */
	private resolveMerge(conflict: NoteConflict): NetworkNote {
		const local = conflict.localVersion;
		const remote = conflict.remoteVersion;
		
		// Merge content
		const mergedContent = this.mergeContent(
			local.content,
			remote.content
		);
		
		// Merge metadata
		const mergedMetadata = {
			...local.metadata,
			...remote.metadata
		};
		
		// Use latest timestamps
		const mergedNote: NetworkNote = {
			...local,
			content: mergedContent,
			metadata: mergedMetadata,
			updatedAt: new Date().toISOString()
		};
		
		return mergedNote;
	}
	
	/**
	 * Merge content from two versions
	 * Simple line-based merge with conflict markers
	 */
	private mergeContent(
		localContent: string,
		remoteContent: string
	): string {
		// If content is identical, return as-is
		if (localContent === remoteContent) {
			return localContent;
		}
		
		// Split into lines
		const localLines = localContent.split('\n');
		const remoteLines = remoteContent.split('\n');
		
		// Simple merge: keep unique lines from both
		const mergedLines: string[] = [];
		const seen = new Set<string>();
		
		// Add all local lines
		for (const line of localLines) {
			if (!seen.has(line)) {
				mergedLines.push(line);
				seen.add(line);
			}
		}
		
		// Add unique remote lines
		for (const line of remoteLines) {
			if (!seen.has(line)) {
				mergedLines.push(line);
				seen.add(line);
			}
		}
		
		// If contents differ significantly, add conflict markers
		if (localLines.length !== remoteLines.length) {
			return this.addConflictMarkers(localContent, remoteContent);
		}
		
		return mergedLines.join('\n');
	}
	
	/**
	 * Add conflict markers to content
	 */
	private addConflictMarkers(
		localContent: string,
		remoteContent: string
	): string {
		return [
			'<<<<<<< LOCAL',
			localContent,
			'=======',
			remoteContent,
			'>>>>>>> REMOTE'
		].join('\n');
	}
	
	/**
	 * Determine type of conflict
	 */
	private determineConflictType(
		local: NetworkNote,
		remote: NetworkNote
	): ConflictType {
		// Check if content diverged significantly
		const localLines = local.content.split('\n').length;
		const remoteLines = remote.content.split('\n').length;
		const sizeDiff = Math.abs(localLines - remoteLines);
		
		if (sizeDiff > Math.max(localLines, remoteLines) * 0.5) {
			return 'content-divergence';
		}
		
		// Check if types differ
		if (local.typeName !== remote.typeName) {
			return 'schema-mismatch';
		}
		
		// Default to concurrent edit
		return 'concurrent-edit';
	}
	
	/**
	 * Get conflict summary
	 */
	getConflictSummary(conflict: NoteConflict): string {
		const local = conflict.localVersion;
		const remote = conflict.remoteVersion;
		
		return [
			`Conflict detected for note: ${local.title}`,
			`Type: ${conflict.conflictType}`,
			`Local version: ${local.updatedAt}`,
			`Remote version: ${remote.updatedAt}`,
			`Detected: ${conflict.detectedAt}`
		].join('\n');
	}
	
	/**
	 * Check if conflict can be auto-resolved
	 */
	canAutoResolve(conflict: NoteConflict): boolean {
		// Schema mismatches need manual resolution
		if (conflict.conflictType === 'schema-mismatch') {
			return false;
		}
		
		// Large content divergence needs manual resolution
		if (conflict.conflictType === 'content-divergence') {
			return false;
		}
		
		// Concurrent edits and delete-modify can be auto-resolved
		return true;
	}
}