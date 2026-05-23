/**
 * ============================================================================
 * ARCHIVE MODULE - Note Storage Abstraction
 * ============================================================================
 * 
 * Exports archive implementations and helpers:
 * - InMemoryArchive: Fast, ephemeral storage
 * - CacheArchive: Fallback layer via PersistentPerformerCache
 * - createStorage: Factory for Storage instances
 */

export { InMemoryArchive } from './in-memory-archive';
export { createStorage } from './storage';
