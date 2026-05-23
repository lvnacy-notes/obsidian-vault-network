/**
 * Integration test for discovery system
 * Run this to verify discovery system works between two vaults
 */

import { VaultDiscoveryCoordinator } from '../../src/network/discovery/vault-discovery-coordinator';
import { DiscoveryConfig, ModuleAnnouncement } from '../../src/types/discovery-types';
import { v4 as uuidv4 } from 'uuid';

class MockStorage {
	private data: Map<string, string> = new Map();
	
	async getItem(key: string): Promise<string | null> {
		return this.data.get(key) || null;
	}
	
	async setItem(key: string, value: string): Promise<void> {
		this.data.set(key, value);
	}
	
	async removeItem(key: string): Promise<void> {
		this.data.delete(key);
	}
}

async function mockHttpFetch(endpoint: string, path: string, options?: any): Promise<any> {
	// Simulate network request
	return new Promise((resolve) => {
		setTimeout(() => {
			resolve({
				status: 'success',
				data: []
			});
		}, 100);
	});
}

function createTestCoordinator(
	vaultId: string,
	vaultName: string,
	networkId: string,
	port: number
): VaultDiscoveryCoordinator {
	const config: DiscoveryConfig = {
		localDiscovery: {
			enabled: true,
			multicastAddress: '239.255.42.1',
			port: 6789,
			announceInterval: 5000, // 5 seconds for testing
			ttl: 128
		}
	};
	
	const modules: ModuleAnnouncement[] = [
		{
			moduleId: uuidv4(),
			moduleName: 'Test Module',
			typeName: 'test',
			capabilities: ['read', 'write', 'sync']
		}
	];
	
	const coordinator = new VaultDiscoveryCoordinator(
		config,
		vaultId,
		vaultName,
		networkId,
		() => `http://localhost:${port}`,
		() => modules,
		mockHttpFetch,
		new MockStorage()
	);
	
	return coordinator;
}

export async function testLocalDiscovery() {
	console.log('\n=== Test: Local Discovery ===\n');
	
	const networkId = uuidv4();
	
	// Create two vault coordinators
	const vault1 = createTestCoordinator(
		uuidv4(),
		'Vault 1',
		networkId,
		8080
	);
	
	const vault2 = createTestCoordinator(
		uuidv4(),
		'Vault 2',
		networkId,
		8081
	);
	
	// Start discovery on both
	console.log('Starting discovery on Vault 1...');
	await vault1.startDiscovery();
	
	console.log('Starting discovery on Vault 2...');
	await vault2.startDiscovery();
	
	// Wait for discovery to happen
	console.log('Waiting 10 seconds for discovery...');
	await new Promise(resolve => setTimeout(resolve, 10000));
	
	// Check if they found each other
	const vault1Peers = vault1.getAllPeers();
	const vault2Peers = vault2.getAllPeers();
	
	console.log(`\nVault 1 discovered ${vault1Peers.length} peer(s)`);
	vault1Peers.forEach(peer => {
		console.log(`  - ${peer.vaultName} (${peer.vaultId}) via ${peer.discoveredVia}`);
	});
	
	console.log(`\nVault 2 discovered ${vault2Peers.length} peer(s)`);
	vault2Peers.forEach(peer => {
		console.log(`  - ${peer.vaultName} (${peer.vaultId}) via ${peer.discoveredVia}`);
	});
	
	// Get stats
	const vault1Stats = vault1.getStats();
	const vault2Stats = vault2.getStats();
	
	console.log('\nVault 1 Stats:', JSON.stringify(vault1Stats, null, 2));
	console.log('Vault 2 Stats:', JSON.stringify(vault2Stats, null, 2));
	
	// Cleanup
	await vault1.stopDiscovery();
	await vault2.stopDiscovery();
	
	// Verify
	const success = vault1Peers.length > 0 && vault2Peers.length > 0;
	console.log(`\n✓ Test ${success ? 'PASSED' : 'FAILED'}`);
	
	return success;
}

export async function testCachePersistence() {
	console.log('\n=== Test: Cache Persistence ===\n');
	
	const networkId = uuidv4();
	const storage = new MockStorage();
	
	// Create coordinator
	const config: DiscoveryConfig = {
		localDiscovery: {
			enabled: false, // Don't actually discover
			multicastAddress: '239.255.42.1',
			port: 6789,
			announceInterval: 30000,
			ttl: 128
		}
	};
	
	const vaultId = uuidv4();
	const coordinator1 = new VaultDiscoveryCoordinator(
		config,
		vaultId,
		'Test Vault',
		networkId,
		() => 'http://localhost:8080',
		() => [],
		mockHttpFetch,
		storage
	);
	
	await coordinator1.startDiscovery();
	
	// Manually add a peer
	coordinator1.getPeerRegistry().addOrUpdatePeer(
		{
			messageType: 'announcement',
			messageId: uuidv4(),
			networkId,
			vaultId: uuidv4(),
			vaultName: 'Peer Vault',
			endpoint: 'http://localhost:8081',
			modules: [],
			timestamp: new Date().toISOString(),
			capabilities: {
				canRelay: false,
				canSync: true,
				supportedProtocols: ['http']
			}
		},
		'manual'
	);
	
	console.log('Added 1 peer to registry');
	
	// Stop (should save to cache)
	await coordinator1.stopDiscovery();
	console.log('Stopped coordinator (saved to cache)');
	
	// Create new coordinator with same storage
	const coordinator2 = new VaultDiscoveryCoordinator(
		config,
		vaultId,
		'Test Vault',
		networkId,
		() => 'http://localhost:8080',
		() => [],
		mockHttpFetch,
		storage
	);
	
	// Start (should load from cache)
	await coordinator2.startDiscovery();
	console.log('Started new coordinator');
	
	const peers = coordinator2.getAllPeers();
	console.log(`Loaded ${peers.length} peer(s) from cache`);
	
	await coordinator2.stopDiscovery();
	
	const success = peers.length === 1;
	console.log(`\n✓ Test ${success ? 'PASSED' : 'FAILED'}`);
	
	return success;
}

export async function runTests() {
	console.log('='.repeat(50));
	console.log('  VAULT DISCOVERY SYSTEM INTEGRATION TESTS');
	console.log('='.repeat(50));
	
	const results: boolean[] = [];
	
	try {
		results.push(await testLocalDiscovery());
	} catch (error) {
		console.error('Local discovery test failed:', error);
		results.push(false);
	}
	
	try {
		results.push(await testCachePersistence());
	} catch (error) {
		console.error('Cache persistence test failed:', error);
		results.push(false);
	}
	
	const passed = results.filter(r => r).length;
	const total = results.length;
	
	console.log('\n' + '='.repeat(50));
	console.log(`  RESULTS: ${passed}/${total} tests passed`);
	console.log('='.repeat(50));
	
	process.exit(passed === total ? 0 : 1);
}

// Run if executed directly
if (require.main === module) {
	runTests();
}