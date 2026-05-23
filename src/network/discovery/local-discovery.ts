/**
 * ============================================================================
 * LOCAL DISCOVERY
 * ============================================================================
 * 
 * Handles automatic vault discovery on the same local network using UDP multicast.
 * Vaults broadcast their presence and listen for announcements from other vaults.
 * 
 * ROLE IN SYSTEM:
 * This is the primary discovery mechanism for vaults on the same LAN or VPN.
 * Works automatically without any configuration - vaults just find each other.
 * 
 * HOW IT WORKS:
 * 1. UDP multicast on 239.255.42.1:6789 (configurable)
 * 2. Every 30 seconds, broadcasts vault info (ID, name, endpoint, modules)
 * 3. Listens for broadcasts from other vaults on same network
 * 4. Deduplicates messages (same message can arrive multiple times)
 * 5. Filters by network ID (only discovers vaults in same network)
 * 6. Calls callback when new vault discovered
 * 
 * NETWORK COMPATIBILITY:
 * - Works on same physical LAN
 * - Works on VPNs (Tailscale, ZeroTier, WireGuard)
 * - Does NOT work across internet without VPN
 * - Blocked by some corporate firewalls
 * 
 * DEPENDENCIES:
 * - Node.js dgram module (UDP sockets)
 * - Network must allow UDP multicast
 * - Firewall must allow port 6789 (default)
 * 
 * USAGE:
 * ```typescript
 * const service = new LocalDiscovery(
 *     config,
 *     localVaultId,
 *     localVaultName,
 *     networkId,
 *     () => 'http://192.168.1.100:27124', // endpoint
 *     () => modules,                       // current modules
 *     (announcement) => handlePeer(announcement)
 * );
 * 
 * await service.start();
 * // Announcements sent every 30s, listening for others
 * 
 * await service.stop();
 * ```
 * 
 * @module local-discovery
 * @category Network/Discovery
 */

import * as dgram from 'dgram';
import { v4 as uuidv4 } from 'uuid';
import {
	PeerAnnouncement,
	ModuleAnnouncement,
	LocalDiscoveryConfig
} from '../../types';

/**
 * Local network discovery via UDP multicast
 * Automatically discovers vaults on same LAN/VPN
 */
export class LocalDiscovery {
	private socket: dgram.Socket | null = null;
	private announceTimer: NodeJS.Timeout | null = null;
	private isRunning = false;
	private seenMessages = new Set<string>();
	
	constructor(
		private config: LocalDiscoveryConfig,
		private localVaultId: string,
		private localVaultName: string,
		private networkId: string,
		private getLocalEndpoint: () => string,
		private getLocalModules: () => ModuleAnnouncement[],
		private onPeerDiscovered: (announcement: PeerAnnouncement) => void
	) {}
	
	async start(): Promise<void> {
		if (this.isRunning) {
			return;
		}
		
		this.socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
		
		this.socket.on('error', (err) => {
			console.error('UDP socket error:', err);
		});
		
		this.socket.on('message', (msg, rinfo) => {
			this.handleIncomingMessage(msg, rinfo);
		});
		
		await new Promise<void>((resolve, reject) => {
			this.socket?.bind(this.config.port, () => {
				try {
					this.socket?.addMembership(this.config.multicastAddress);
					this.socket?.setMulticastTTL(128);
					this.isRunning = true;
					resolve();
				} catch (err) {
					reject(err);
				}
			});
		});
		
		// Start announcing presence
		this.startAnnouncing();
		
		console.log(`Local discovery started on ${this.config.multicastAddress}:${this.config.port}`);
	}
	
	async stop(): Promise<void> {
		if (!this.isRunning) {
			return;
		}
		
		if (this.announceTimer) {
			clearInterval(this.announceTimer);
			this.announceTimer = null;
		}
		
		if (this.socket) {
			this.socket.close();
			this.socket = null;
		}
		
		this.isRunning = false;
		this.seenMessages.clear();
		
		console.log('Local discovery stopped');
	}
	
	private startAnnouncing(): void {
		// Announce immediately
		this.announce();
		
		// Then announce periodically
		this.announceTimer = setInterval(() => {
			this.announce();
		}, this.config.announceInterval);
	}
	
	private announce(): void {
		const announcement: PeerAnnouncement = {
			messageType: 'announcement',
			messageId: uuidv4(),
			networkId: this.networkId,
			vaultId: this.localVaultId,
			vaultName: this.localVaultName,
			endpoint: this.getLocalEndpoint(),
			modules: this.getLocalModules(),
			timestamp: new Date().toISOString(),
			capabilities: {
				canRelay: false, // Set based on config
				canSync: true,
				supportedProtocols: ['http', 'https']
			}
		};
		
		const message = Buffer.from(JSON.stringify(announcement));
		
		this.socket?.send(
			message,
			0,
			message.length,
			this.config.port,
			this.config.multicastAddress,
			(err) => {
				if (err) {
					console.error('Failed to send announcement:', err);
				}
			}
		);
	}
	
	private handleIncomingMessage(msg: Buffer, rinfo: dgram.RemoteInfo): void {
		try {
			const announcement = JSON.parse(msg.toString()) as PeerAnnouncement;
			
			// Ignore our own announcements
			if (announcement.vaultId === this.localVaultId) {
				return;
			}
			
			// Ignore wrong network
			if (announcement.networkId !== this.networkId) {
				return;
			}
			
			// Deduplicate (same message can be received multiple times)
			if (this.seenMessages.has(announcement.messageId)) {
				return;
			}
			
			this.seenMessages.add(announcement.messageId);
			
			// Prune old messages from set (keep last 1000)
			if (this.seenMessages.size > 1000) {
				const oldest = Array.from(this.seenMessages).slice(0, 100);
				oldest.forEach(id => this.seenMessages.delete(id));
			}
			
			// Notify coordinator
			this.onPeerDiscovered(announcement);
			
		} catch (err) {
			console.error('Failed to parse announcement:', err);
		}
	}
	
	isActive(): boolean {
		return this.isRunning;
	}
}