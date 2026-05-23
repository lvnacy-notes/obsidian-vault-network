/**
 * ============================================================================
 * MODULE TYPE
 * ============================================================================
 * 
 * Index of exports:
 * - DirectoryTemplate - defines folder structure templates for modules
 * - SchemaField - definition of a field in a type schema
 * - TypeCreationRequest - request structure for creating a new type
 * - TypeInfo - detailed info about a type
 * - TypeMetadata - metadata associated with a type
 * - TypePermissions - permission settings for a type
 * - TypeSchema - schema definition for a type
 * - TypeStats - statistics about types across vaults
 * - TypeSummary - summary info about a type
 * - ValidationRules - rules for validating type data
 */

export interface DirectoryTemplate {
	folders: string[];             // Folders to create (e.g., ["Weekly", "Monthly"])
	templateFiles?: Array<{
		path: string;
		content: string;
	}>;
}

export interface SchemaField {
	name: string;
	type: 'string' | 'number' | 'boolean' | 'date' | 'array' | 'object';
	required: boolean;
	default?: any;
	description?: string;
	validation?: {
		min?: number;
		max?: number;
		pattern?: string;		// Regex pattern
		enum?: any[];			// Allowed values
	};
}

export interface TypeCreationRequest {
	typeName: string;
	displayName: string;
	description?: string;
	schema?: Partial<TypeSchema>;
	permissions?: Partial<TypePermissions>;
}

export interface TypeInfo {
	typeName: string;              // e.g., "changelog", "tasks", "notes"
	displayName: string;           // Human-readable (e.g., "Project Changelog")
	description?: string;          // Optional description
	schema?: TypeSchema;           // Optional structure enforcement
	vaultCount: number;            // How many vaults have this type
	moduleCount: number;           // Total modules of this type
	permissions: TypePermissions;
	metadata: TypeMetadata;
}

export interface TypeMetadata {
	createdBy: string;
	createdAt: string;
	updatedAt: string;
	tags?: string[];
	iconEmoji?: string;
}

export interface TypePermissions {
	anyoneCanCreate: boolean;		// Anyone can create modules of this type
	anyoneCanModifySchema: boolean;	// Anyone can change type schema
	adminVaults?: string[];			// Vault IDs with admin permissions
}

export interface TypeSchema {
	version: string;				// Schema version (e.g., "1.0.0")
	fields: SchemaField[];
	templates?: Record<string, string>;
	directoryStructure?: DirectoryTemplate;
	validation?: ValidationRules;
}

export interface TypeStats {
	[typeName: string]: {
		vaultCount: number;
		moduleCount: number;
	};
}

export interface TypeSummary {
	typeName: string;
	displayName: string;
	vaultCount: number;
	moduleCount: number;
	iconEmoji?: string;
}

export interface ValidationRules {
	maxNoteSize?: number;          // Bytes
	allowedFileTypes?: string[];   // ['.md', '.txt']
	requireTags?: string[];        // Required tags
}