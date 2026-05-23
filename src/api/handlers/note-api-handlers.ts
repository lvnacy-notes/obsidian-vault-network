/**
 * ============================================================================
 * NOTE API HANDLERS
 * ============================================================================
 * 
 * REST API handlers for note operations. Enables vaults to sync notes via HTTP.
 * 
 * ROLE IN SYSTEM:
 * These handlers expose note storage operations via HTTP endpoints. When a remote
 * vault wants to sync a note, it POST to /api/notes. When pulling notes, it
 * GET from /api/notes with query filters.
 * 
 * ENDPOINTS PROVIDED:
 * 
 * POST /api/notes
 * - Create or update a note
 * - Body: NetworkNote
 * - Returns: Success/error response
 * 
 * GET /api/notes
 * - Query notes with filters
 * - Query params: typeName, moduleId, since, limit
 * - Returns: Array of NetworkNote
 * 
 * GET /api/notes/:id
 * - Get specific note by ID
 * - Returns: NetworkNote or 404
 * 
 * DELETE /api/notes/:id
 * - Delete a note
 * - Returns: Success/error response
 * 
 * SECURITY:
 * - Validates note structure
 * - Checks required fields
 * - Prevents invalid data
 * - TODO: Add authentication (Phase 3.5)
 * 
 * DEPENDENCIES:
 * - ArchiveInterface - Note storage operations
 * 
 * USAGE:
 * ```typescript
 * const handlers = new NoteAPIHandlers(archive);
 * 
 * router.post('/api/notes', handlers.handleCreateNote);
 * router.get('/api/notes', handlers.handleQueryNotes);
 * router.get('/api/notes/:id', handlers.handleGetNote);
 * router.delete('/api/notes/:id', handlers.handleDeleteNote);
 * ```
 * 
 * @module note-api-handlers
 * @category API/Handlers
 */

import {
    APIRequest,
    APIResponse,
    ArchiveInterface,
    NetworkNote,
    NoteQueryOptions
} from '../../types';

export class NoteAPIHandlers {
    constructor(private archive: ArchiveInterface) {}
    
    /**
     * POST /api/notes
     * Create or update a note
     */
    async handleCreateNote(req: APIRequest): Promise<APIResponse> {
        try {
            const note = req.body as NetworkNote;
            
            // Validate note structure
            this.validateNote(note);
            
            // Check if note exists
            const existing = await this.archive.read(note.id);
            
            if (existing) {
                // Update existing note
                await this.archive.update(note.id, note);
                
                return {
                    status: 'success',
                    message: 'Note updated',
                    data: note,
                    timestamp: new Date().toISOString()
                };
            } else {
                // Create new note
                await this.archive.create(note);
                
                return {
                    status: 'success',
                    message: 'Note created',
                    data: note,
                    timestamp: new Date().toISOString()
                };
            }
        } catch (error) {
            return {
                status: 'error',
                error: error instanceof Error ? error.message : 'Unknown error',
                timestamp: new Date().toISOString()
            };
        }
    }
    
    /**
     * GET /api/notes
     * Query notes with filters
     */
    async handleQueryNotes(req: APIRequest): Promise<APIResponse> {
        try {
            const options: NoteQueryOptions = {};
            
            // Extract query parameters
            if (req.query?.typeName) {
                options.typeName = req.query.typeName;
            }
            
            if (req.query?.moduleId) {
                options.moduleId = req.query.moduleId;
            }
            
            if (req.query?.since) {
                options.since = req.query.since;
            }
            
            if (req.query?.limit) {
                options.limit = parseInt(req.query.limit, 10);
            }
            
            // Query notes
            const notes = await this.archive.query(options);
            
            return {
                status: 'success',
                data: notes,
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
     * GET /api/notes/:id
     * Get specific note by ID
     */
    async handleGetNote(req: APIRequest): Promise<APIResponse> {
        try {
            const noteId = req.params?.id;
            
            if (!noteId) {
                return {
                    status: 'error',
                    error: 'Note ID required',
                    timestamp: new Date().toISOString()
                };
            }
            
            const note = await this.archive.read(noteId);
            
            if (!note) {
                return {
                    status: 'error',
                    error: 'Note not found',
                    timestamp: new Date().toISOString()
                };
            }
            
            return {
                status: 'success',
                data: note,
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
     * DELETE /api/notes/:id
     * Delete a note
     */
    async handleDeleteNote(req: APIRequest): Promise<APIResponse> {
        try {
            const noteId = req.params?.id;
            
            if (!noteId) {
                return {
                    status: 'error',
                    error: 'Note ID required',
                    timestamp: new Date().toISOString()
                };
            }
            
            // Check if note exists
            const note = await this.archive.read(noteId);
            
            if (!note) {
                return {
                    status: 'error',
                    error: 'Note not found',
                    timestamp: new Date().toISOString()
                };
            }
            
            // Delete note
            await this.archive.delete(noteId);
            
            return {
                status: 'success',
                message: 'Note deleted',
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
     * Validate note has required fields
     */
    private validateNote(note: NetworkNote): void {
        const requiredFields = [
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
            if (!(field in note) || note[field as keyof NetworkNote] === undefined) {
                throw new Error(`Missing required field: ${field}`);
            }
        }
        
        // Validate types
        if (typeof note.id !== 'string') {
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
}