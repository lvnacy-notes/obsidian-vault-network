/**
 * ============================================================================
 * LOGGING
 * ============================================================================
 * 
 * Index of exports:
 * - LogConfig
 * - LogContext - Log context for structured logging
 * - LogEntry
 */

/**
 * Logger configuration
 */
export interface LogConfig {
	format: 'simple' | 'json' | 'structured';
	minLevel: number;
	enableBuffer: boolean;
}

/**
 * Log context for structured logging
 */
export interface LogContext {
	context: string;
	path: string;
}

/**
 * Log entry with structured data
 */
export interface LogEntry {
	timestamp: string;
	level: 'debug' | 'info' | 'warning' | 'error' | 'trace';
	component: string;
	message: string;
	data?: any;
	error?: any;
}