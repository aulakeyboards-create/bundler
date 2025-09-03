import React from 'react';
import {Box, Text} from 'ink';
import WalletsView from './WalletsView.js';
import HomeView from './HomeView.js';
import DeployView from './deploy/DeployView.js';

export type MainContentProps = {
	view: string;
	onKeybindsChange?: (text: string) => void;
	onRequestSidebarFocus?: () => void;
	contentFocused?: boolean;
};

const Placeholder = ({title}: {title: string}) => (
	<Box flexDirection="column">
		<Text bold>{title}</Text>
		<Text dimColor>Content will appear here.</Text>
	</Box>
);

export default function MainContent({view, onKeybindsChange, onRequestSidebarFocus, contentFocused}: MainContentProps) {
	if (view === 'wallets') {
		return <WalletsView onKeybindsChange={onKeybindsChange} onRequestSidebarFocus={onRequestSidebarFocus} contentFocused={!!contentFocused} />;
	}
	switch (view) {
		case 'home':
			return <HomeView />;
		case 'deploy':
			return <DeployView onKeybindsChange={onKeybindsChange} contentFocused={!!contentFocused} />;
		case 'trade':
			return <Placeholder title="Trade" />;
		case 'settings':
			return <Placeholder title="Settings" />;
		default:
			return <Placeholder title="Unknown" />;
	}
}


