import React, {createContext, useContext, useState, useEffect, useCallback, useRef} from 'react';
import {
	StoredWallet,
	listWallets,
	generateNewWallet,
	importWalletFromSecretKeyBase58,
	deleteWalletByPublicKey,
	renameWallet,
	initWalletStore,
} from '../utils/wallets.js';
import {fetchSolBalanceUi} from '../utils/helius.js';
import {fetchSolUsdPrice} from '../utils/prices.js';

export type WalletBalance = {
	sol: number;
	usd: number | null;
	lastUpdated: number;
	isLoading: boolean;
	error?: string;
};

export type EnrichedWallet = StoredWallet & {
	balance: WalletBalance;
};

export type WalletContextValue = {
	wallets: EnrichedWallet[];
	solPrice: number | null;
	isInitialized: boolean;
	
	// Wallet operations
	addWallet: (label: string) => void;
	importWallet: (label: string, secretKey: string) => void;
	removeWallet: (publicKey: string) => void;
	updateWalletLabel: (publicKey: string, newLabel: string) => void;
	generateWallets: (count: number, prefix: string) => void;
	
	// Balance operations
	refreshBalance: (publicKey: string) => Promise<void>;
	refreshAllBalances: () => Promise<void>;
	refreshSolPrice: () => Promise<void>;
	
	// Cache status
	getBalanceAge: (publicKey: string) => number;
	isBalanceStale: (publicKey: string) => boolean;
};

const WalletContext = createContext<WalletContextValue | undefined>(undefined);

const BALANCE_CACHE_TTL = 30000; // 30 seconds

export function WalletProvider({children}: {children: React.ReactNode}) {
	const [wallets, setWallets] = useState<EnrichedWallet[]>([]);
	const [solPrice, setSolPrice] = useState<number | null>(null);
	const [isInitialized, setIsInitialized] = useState(false);
	const priceLastUpdated = useRef<number>(0);
	const balanceCache = useRef<Map<string, WalletBalance>>(new Map());
	
	// Initialize wallet store and load wallets on mount
	useEffect(() => {
		const init = async () => {
			// Initialize the wallet store (loads from disk once)
			initWalletStore();
			
			// Load wallets from memory store
			const storedWallets = listWallets();
			
			// Initialize wallets with cached or empty balance data
			const enrichedWallets = storedWallets.map(wallet => {
				const cachedBalance = balanceCache.current.get(wallet.publicKey);
				return {
					...wallet,
					balance: cachedBalance || {
						sol: 0,
						usd: null,
						lastUpdated: 0,
						isLoading: false,
					},
				};
			});
			
			setWallets(enrichedWallets);
			setIsInitialized(true);
			
			// Fetch price and balances in background (non-blocking)
			void fetchPriceInBackground();
			void refreshAllBalancesInBackground(enrichedWallets);
		};
		
		void init();
	}, []);
	
	const fetchPriceInBackground = async () => {
		try {
			const price = await fetchSolUsdPrice();
			setSolPrice(price);
			priceLastUpdated.current = Date.now();
			
			// Update USD values for all wallets
			setWallets(prev => prev.map(wallet => ({
				...wallet,
				balance: {
					...wallet.balance,
					usd: price ? wallet.balance.sol * price : null,
				},
			})));
		} catch (error) {
			console.error('Failed to fetch SOL price:', error);
		}
	};
	
	const refreshAllBalancesInBackground = async (walletsToRefresh: EnrichedWallet[]) => {
		// Fetch all balances in parallel
		const balancePromises = walletsToRefresh.map(async wallet => {
			try {
				const balanceData = await fetchSolBalanceUi(wallet.publicKey);
				const newBalance: WalletBalance = {
					sol: balanceData.sol,
					usd: solPrice ? balanceData.sol * solPrice : null,
					lastUpdated: Date.now(),
					isLoading: false,
				};
				balanceCache.current.set(wallet.publicKey, newBalance);
				return {publicKey: wallet.publicKey, balance: newBalance};
			} catch (error) {
				// Log error for debugging but don't show "error" in UI for network issues
				console.warn(`Failed to fetch balance for ${wallet.publicKey.slice(0, 8)}...`, error);
				const errorBalance: WalletBalance = {
					sol: 0,
					usd: null,
					lastUpdated: Date.now(),
					isLoading: false,
					// Don't set error field - let it show as 0 SOL instead of "error"
				};
				balanceCache.current.set(wallet.publicKey, errorBalance);
				return {publicKey: wallet.publicKey, balance: errorBalance};
			}
		});
		
		const results = await Promise.all(balancePromises);
		
		// Update all wallets with new balances
		setWallets(prev => prev.map(wallet => {
			const result = results.find(r => r.publicKey === wallet.publicKey);
			return result ? {...wallet, balance: result.balance} : wallet;
		}));
	};
	
	const refreshBalance = useCallback(async (publicKey: string) => {
		// Mark as loading
		setWallets(prev => prev.map(wallet => 
			wallet.publicKey === publicKey 
				? {...wallet, balance: {...wallet.balance, isLoading: true}}
				: wallet
		));
		
		try {
			const balanceData = await fetchSolBalanceUi(publicKey);
			const newBalance: WalletBalance = {
				sol: balanceData.sol,
				usd: solPrice ? balanceData.sol * solPrice : null,
				lastUpdated: Date.now(),
				isLoading: false,
			};
			
			balanceCache.current.set(publicKey, newBalance);
			
			setWallets(prev => prev.map(wallet => 
				wallet.publicKey === publicKey 
					? {...wallet, balance: newBalance}
					: wallet
			));
		} catch (error) {
			console.warn(`Failed to fetch balance for ${publicKey.slice(0, 8)}...`, error);
			setWallets(prev => prev.map(wallet => 
				wallet.publicKey === publicKey 
					? {
						...wallet, 
						balance: {
							sol: 0,
							usd: null,
							isLoading: false,
							lastUpdated: Date.now(),
						}
					}
					: wallet
			));
		}
	}, [solPrice]);
	
	const refreshAllBalances = useCallback(async () => {
		await refreshAllBalancesInBackground(wallets);
	}, [wallets, solPrice]);
	
	const refreshSolPrice = useCallback(async () => {
		await fetchPriceInBackground();
	}, []);
	
	const addWallet = useCallback((label: string) => {
		const newWallet = generateNewWallet(label);
		const enrichedWallet: EnrichedWallet = {
			...newWallet,
			balance: {
				sol: 0,
				usd: null,
				lastUpdated: 0,
				isLoading: false,
			},
		};
		
		setWallets(prev => [...prev, enrichedWallet]);
		
		// Fetch balance in background
		void refreshBalance(newWallet.publicKey);
	}, [refreshBalance]);
	
	const generateWallets = useCallback((count: number, prefix: string) => {
		const newWallets: EnrichedWallet[] = [];
		for (let i = 0; i < count; i++) {
			const wallet = generateNewWallet(`${prefix} ${i + 1}`);
			newWallets.push({
				...wallet,
				balance: {
					sol: 0,
					usd: null,
					lastUpdated: 0,
					isLoading: false,
				},
			});
		}
		
		setWallets(prev => [...prev, ...newWallets]);
		
		// Fetch balances in background
		newWallets.forEach(wallet => {
			void refreshBalance(wallet.publicKey);
		});
	}, [refreshBalance]);
	
	const importWallet = useCallback((label: string, secretKey: string) => {
		try {
			const newWallet = importWalletFromSecretKeyBase58(label, secretKey);
			const enrichedWallet: EnrichedWallet = {
				...newWallet,
				balance: {
					sol: 0,
					usd: null,
					lastUpdated: 0,
					isLoading: false,
				},
			};
			
			setWallets(prev => {
				// Check if wallet already exists
				const existing = prev.findIndex(w => w.publicKey === newWallet.publicKey);
				if (existing >= 0) {
					const updated = [...prev];
					updated[existing] = enrichedWallet;
					return updated;
				}
				return [...prev, enrichedWallet];
			});
			
			// Fetch balance in background
			void refreshBalance(newWallet.publicKey);
		} catch (error) {
			console.error('Failed to import wallet:', error);
			throw error;
		}
	}, [refreshBalance]);
	
	const removeWallet = useCallback((publicKey: string) => {
		const deleted = deleteWalletByPublicKey(publicKey);
		if (deleted) {
			setWallets(prev => prev.filter(w => w.publicKey !== publicKey));
			balanceCache.current.delete(publicKey);
		}
	}, []);
	
	const updateWalletLabel = useCallback((publicKey: string, newLabel: string) => {
		const updated = renameWallet(publicKey, newLabel);
		if (updated) {
			setWallets(prev => prev.map(wallet => 
				wallet.publicKey === publicKey 
					? {...wallet, label: newLabel}
					: wallet
			));
		}
	}, []);
	
	const getBalanceAge = useCallback((publicKey: string): number => {
		const wallet = wallets.find(w => w.publicKey === publicKey);
		if (!wallet) return Infinity;
		return Date.now() - wallet.balance.lastUpdated;
	}, [wallets]);
	
	const isBalanceStale = useCallback((publicKey: string): boolean => {
		return getBalanceAge(publicKey) > BALANCE_CACHE_TTL;
	}, [getBalanceAge]);
	
	const value: WalletContextValue = {
		wallets,
		solPrice,
		isInitialized,
		addWallet,
		importWallet,
		removeWallet,
		updateWalletLabel,
		generateWallets,
		refreshBalance,
		refreshAllBalances,
		refreshSolPrice,
		getBalanceAge,
		isBalanceStale,
	};
	
	return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallets(): WalletContextValue {
	const ctx = useContext(WalletContext);
	if (!ctx) throw new Error('useWallets must be used within WalletProvider');
	return ctx;
}
