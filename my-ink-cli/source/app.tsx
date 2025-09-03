import React, {useEffect, useState} from 'react';
import {Box, useInput, useStdout} from 'ink';
import StatusBar from './components/StatusBar.js';
import type {ConnectionStatus} from './components/StatusBar.js';
import Sidebar, {MenuItem} from './components/Sidebar.js';
import MainContent from './components/MainContent.js';
import Footer from './components/Footer.js';
import {UIProvider, useUI} from './contexts/UIContext.js';
import {WalletProvider, useWallets} from './contexts/WalletContext.js';
import {FocusProvider, FocusableRegion, useFocusManager} from './contexts/FocusContext.js';

type Props = Record<string, never>;

const MENU: MenuItem[] = [
	{label: 'Home', value: 'home'},
	{label: 'Deploy', value: 'deploy'},
	{label: 'Trade', value: 'trade'},
	{label: 'Wallets', value: 'wallets'},
	{label: 'Settings', value: 'settings'},
	{label: 'Exit', value: 'exit'},
];

export default function App(_: Props) {
	return (
		<WalletProvider>
			<UIProvider>
				<AppShell />
			</UIProvider>
		</WalletProvider>
	);
}

function AppShell() {
	const [view, setView] = useState<string>('home');
	const [refreshing, setRefreshing] = useState<boolean>(false);
	const [tick, setTick] = useState<number>(0);
	const [wsStatus] = useState<ConnectionStatus>('idle');
	const {stdout} = useStdout();
	const {isModalOpen} = useUI();
	const {solPrice, refreshSolPrice} = useWallets();

	const refreshPrice = async () => {
		setRefreshing(true);
		try {
			await refreshSolPrice();
		} finally {
			setRefreshing(false);
		}
	};

	useEffect(() => {
		// Initial price refresh is handled by WalletContext
		// We can optionally trigger a refresh here if needed
	}, []);

	useEffect(() => {
		if (!refreshing) return;
		const id = setInterval(() => setTick(t => t + 1), 80);
		return () => clearInterval(id);
	}, [refreshing]);

	useInput((input, key) => {
		if (input.toLowerCase() === 'r') {
			void refreshPrice();
		}
		if (key.escape) {
			if (isModalOpen) return;
			if (view !== 'home') {
				setView('home');
				return;
			}
			process.exit(0);
		}
		if (input.toLowerCase() === 'q' || view === 'exit') {
			process.exit(0);
		}
	}, {isActive: !isModalOpen});

	const totalRows = stdout?.rows ?? 24;
	const statusBarHeight = 3; // rounded border box ~3 lines
	const footerHeight = 1;
	const bodyHeight = Math.max(5, totalRows - statusBarHeight - footerHeight - 3); // -2 for margins

	function FocusBody({view, setView, bodyHeight}: {view: string; setView: (v: string) => void; bodyHeight: number}) {
		const fm = useFocusManager();
		return (
			<Box height={bodyHeight}>
				<FocusableRegion id="sidebar-root" row={0} col={0}>
					{({isFocused}) => (
						<Box width={22}>
							<Sidebar
								items={MENU}
								selected={view}
								onSelect={item => {
									setView(item.value);
								}}
								height={bodyHeight}
								isFocused={isFocused}
							/>
						</Box>
					)}
				</FocusableRegion>
				<FocusableRegion id="main-root" row={0} col={1}>
					{({isFocused}) => (
						<Box flexGrow={1} borderStyle="round" paddingX={1} height="100%">
							<MainContent
								view={view}
								onKeybindsChange={() => {}}
								onRequestSidebarFocus={() => fm.setFocus('sidebar-root')}
								contentFocused={isFocused}
							/>
						</Box>
					)}
				</FocusableRegion>
			</Box>
		);
	}

	return (
		<Box flexDirection="column" width="100%">
			<Box marginTop={1} marginBottom={1}>
				<StatusBar
					appName="Fidget Boondler"
					version="0.1.0"
					networkLabel="Mainnet"
					wsStatus={wsStatus}
					rpcLabel="Helius"
					solUsd={solPrice ? `$${solPrice.toFixed(2)}` : '—'}
					refreshing={refreshing}
					refreshTick={tick}
					onRefresh={refreshPrice}
				/>
			</Box>
			<FocusProvider>
				<FocusBody view={view} setView={setView} bodyHeight={bodyHeight} />
			</FocusProvider>
			<Box marginTop={1}>
				<Footer leftText="Tip: Press R to refresh price, Q/Esc to exit." />
			</Box>
		</Box>
	);
}
