import React, {useEffect, useMemo, useState} from 'react';
import {Box, Text, useInput} from 'ink';
import SimpleTable from './SimpleTable.js';
import InputModal from './InputModal.js';
import {useUI} from '../contexts/UIContext.js';
import {useWallets} from '../contexts/WalletContext.js';

export default function WalletsView({onKeybindsChange, onRequestSidebarFocus, contentFocused}: {onKeybindsChange?: (text: string) => void; onRequestSidebarFocus?: () => void; contentFocused: boolean;}) {
	const {setFooterRightText, isModalOpen} = useUI();
	const {
		wallets,
		importWallet,
		removeWallet,
		updateWalletLabel,
		generateWallets,
		refreshAllBalances,
	} = useWallets();
	
	const [selectedIndex, setSelectedIndex] = useState<number>(0);
	const [mode, setMode] = useState<'idle' | 'importSecret' | 'importLabel' | 'rename' | 'deleteConfirm' | 'genCount' | 'genPrefix'>('idle');
	const [inputValue, setInputValue] = useState<string>('');
	const [inputValue2, setInputValue2] = useState<string>('');

	const keybinds = useMemo(
		() => 'G-Generate  E-Edit  I-Import  D-Delete  R-Refresh  X-Transfer  C-Consolidate',
		[],
	);

	// Convert wallets to table rows format - this is instant since data is cached
	const rows = useMemo(() => {
		return wallets.map(wallet => ({
			label: wallet.label,
			publicKey: wallet.publicKey,
			usdTotal: wallet.balance.usd === null 
				? '—' 
				: `$${wallet.balance.usd.toFixed(2)}`,
			sol: wallet.balance.sol.toFixed(4),
		}));
	}, [wallets]);

	useEffect(() => {
		// Set keybinds footer
		setFooterRightText(keybinds);
		onKeybindsChange?.(keybinds);
		return () => {
			setFooterRightText('');
			onKeybindsChange?.('');
		};
	}, [onKeybindsChange, keybinds, setFooterRightText]);

	// Ensure selected index is valid
	useEffect(() => {
		if (selectedIndex >= rows.length && rows.length > 0) {
			setSelectedIndex(rows.length - 1);
		}
	}, [rows.length, selectedIndex]);

	useInput(async (input, key) => {
		if (mode !== 'idle') {
			if (key.escape) {
				resetPrompts();
			}
			return;
		}
		if (key.leftArrow) {
			onRequestSidebarFocus?.();
			return;
		}
		if (!contentFocused) return;
		if (key.upArrow) {
			setSelectedIndex(i => Math.max(0, i - 1));
			return;
		}
		if (key.downArrow) {
			setSelectedIndex(i => Math.min(rows.length - 1, i + 1));
			return;
		}
		const ch = input.toLowerCase();
		if (ch === 'g') {
			setMode('genCount');
			setInputValue('1');
			setInputValue2('Wallet');
			return;
		}
		if (ch === 'i') {
			setMode('importSecret');
			setInputValue('');
			return;
		}
		if (ch === 'e') {
			if (wallets[selectedIndex]) {
				setMode('rename');
				setInputValue(wallets[selectedIndex].label);
			}
			return;
		}
		if (ch === 'd') {
			if (wallets[selectedIndex]) {
				setMode('deleteConfirm');
				setInputValue('');
			}
			return;
		}
		if (ch === 'r') {
			// Refresh all balances in background
			void refreshAllBalances();
			return;
		}
	}, {isActive: contentFocused && !isModalOpen});

	function resetPrompts() {
		setMode('idle');
		setInputValue('');
		setInputValue2('');
	}

	function submitImportSecret(value: string) {
		if (!value.trim()) return;
		setInputValue(value.trim());
		setMode('importLabel');
	}

	function submitImportLabel(label: string) {
		const secret = inputValue.trim();
		if (!secret || !label.trim()) return;
		try {
			importWallet(label.trim(), secret);
		} catch (error) {
			// Could add error handling/display here
			console.error('Import failed:', error);
		}
		resetPrompts();
	}

	function submitGenCount(value: string) {
		const n = Number(value);
		if (!Number.isFinite(n) || n <= 0) return;
		setInputValue(String(Math.floor(n)));
		setMode('genPrefix');
	}

	function submitGenPrefix(prefix: string) {
		const n = Math.max(1, Math.floor(Number(inputValue) || 1));
		const base = prefix && prefix.trim().length > 0 ? prefix.trim() : 'Wallet';
		generateWallets(n, base);
		resetPrompts();
	}

	function submitRename(label: string) {
		const wallet = wallets[selectedIndex];
		if (!wallet) return;
		const name = label.trim();
		if (!name) return;
		updateWalletLabel(wallet.publicKey, name);
		resetPrompts();
	}

	function submitDelete(confirm: string) {
		const wallet = wallets[selectedIndex];
		if (!wallet) return;
		if (confirm.trim().toUpperCase() === 'DELETE') {
			removeWallet(wallet.publicKey);
		}
		resetPrompts();
	}

	return (
		<Box flexDirection="column" width="100%">
			<Box marginBottom={1}>
				<Text bold>Wallets</Text>
			</Box>
			{rows.length === 0 ? (
				<Text dimColor>No wallets yet. Press G to generate or I to import.</Text>
			) : (
				<SimpleTable
					data={rows}
					columns={{label: 'Label', publicKey: 'Public Key', usdTotal: 'USD Total', sol: 'SOL'}}
					maxColumnWidths={{label: 22, publicKey: 44, usdTotal: 12, sol: 8}}
					selectedIndex={selectedIndex}
					isFocused={contentFocused}
				/>
			)}

			<InputModal
				visible={mode === 'importSecret'}
				title="Import wallet - Enter 64-byte secret key (base58):"
				value={inputValue}
				onChange={setInputValue}
				onSubmit={submitImportSecret}
				onCancel={resetPrompts}
			/>
			<InputModal
				visible={mode === 'importLabel'}
				title="Import wallet - Enter label:"
				value={inputValue2}
				onChange={setInputValue2}
				onSubmit={submitImportLabel}
				onCancel={resetPrompts}
			/>
			<InputModal
				visible={mode === 'rename'}
				title="Rename wallet - Enter new label:"
				value={inputValue}
				onChange={setInputValue}
				onSubmit={submitRename}
				onCancel={resetPrompts}
			/>
			<InputModal
				visible={mode === 'deleteConfirm'}
				title="Type DELETE to confirm deletion:"
				value={inputValue}
				onChange={setInputValue}
				onSubmit={submitDelete}
				onCancel={resetPrompts}
			/>
			<InputModal
				visible={mode === 'genCount'}
				title="Generate wallets - How many?"
				value={inputValue}
				onChange={setInputValue}
				onSubmit={submitGenCount}
				onCancel={resetPrompts}
			/>
			<InputModal
				visible={mode === 'genPrefix'}
				title="Generate wallets - Label prefix:"
				value={inputValue2}
				onChange={setInputValue2}
				onSubmit={submitGenPrefix}
				onCancel={resetPrompts}
			/>
		</Box>
	);
}