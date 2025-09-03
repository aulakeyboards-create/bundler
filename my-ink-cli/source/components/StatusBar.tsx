import React from 'react';
import {Box, Text} from 'ink';

export type ConnectionStatus = 'connected' | 'idle' | 'error';

export type StatusBarProps = {
	appName: string;
	version: string;
	networkLabel: string;
	wsStatus?: ConnectionStatus;
	wsOpen?: boolean; // backward-compat boolean
	rpcLabel: string;
	solUsd: string;
	onRefresh?: () => void;
	refreshing?: boolean;
	refreshTick?: number;
};

export default function StatusBar(props: StatusBarProps) {
	const {appName, version, networkLabel, wsStatus, wsOpen, rpcLabel, solUsd, onRefresh, refreshing, refreshTick} = props;

	const status: ConnectionStatus = wsStatus ?? (wsOpen === true ? 'connected' : 'idle');

	const wsIcon = (
		<Text color={status === 'connected' ? 'green' : status === 'idle' ? 'yellow' : 'red'}>
			{status === 'connected' ? '●' : status === 'idle' ? '○' : '×'}
		</Text>
	);

	const frames = ['⠋','⠙','⠹','⠸','⠼','⠴','⠦','⠧','⠇','⠏'] as const;
	const spin = refreshing ? frames[(refreshTick ?? 0) % frames.length] : '⟳';
	return (
		<Box width="100%" borderStyle="round" paddingX={1} justifyContent="space-between">
			{/* Left */}
			<Box>
				<Text>
					{appName} v{version}
				</Text>
			</Box>
			{/* Middle */}
			<Box>
				<Text>
					Network: {networkLabel} | WS: {wsIcon} | RPC: {rpcLabel}
				</Text>
			</Box>
			{/* Right */}
			<Box>
				<Text>
					SOL/USD: {solUsd} {onRefresh ? spin : ''}
				</Text>
			</Box>
		</Box>
	);
}


