/**
 * ============================================================================
 * STATUS BAR COMPONENT
 * ============================================================================
 * 
 * Status bar indicator showing network connection and sync status.
 * 
 * @module ui/status-bar
 * @category UI
 */

import { VaultClient } from '../network/vault-client';

/**
 * Status bar item for network status
 */
export class StatusBarItem {
	constructor(
		private element: HTMLElement,
		private vaultClient: VaultClient | null
	) {
		this.element.addClass('vault-network-status-bar');
		this.update();
	}
	
	/**
	 * Update status bar display
	 */
	update(): void {
		if (!this.vaultClient?.isRegistered()) {
			this.element.setText('🌐 Network: not registered');
			this.element.className = 'vault-network-status-bar status-offline';
			return;
		}
		
		const status = this.vaultClient.getConnectionStatus();
		const stats = this.vaultClient.getDiscoveryStats();
		
		let icon = '🌐';
		let className = 'vault-network-status-bar';
		
		switch (status.health) {
			case 'healthy':
				icon = '✓';
				className += ' status-healthy';
				break;
			case 'degraded':
				icon = '⚠';
				className += ' status-degraded';
				break;
			case 'offline':
				icon = '✗';
				className += ' status-offline';
				break;
		}
		
		this.element.setText(
			`${icon} Network: ${stats.onlinePeers} peer${stats.onlinePeers !== 1 ? 's' : ''}`
		);
		this.element.className = className;
		
		// Tooltip
		this.element.setAttribute(
			'title',
			[
				`Health: ${status.health}`,
				`Peers: ${stats.onlinePeers} online, ${stats.totalPeers} total`,
				`Last sync: ${new Date(status.lastSync).toLocaleTimeString()}`
			].join('\n')
		);
	}
	
	/**
	 * Remove status bar item
	 */
	remove(): void {
		this.element.remove();
	}
}