import React, {createContext, useContext, useMemo, useState, useCallback} from 'react';
import {useWallets} from './WalletContext.js';

export type DeployMetadata = {
    name?: string;
    symbol?: string;
    description?: string;
    imagePath?: string;
    twitterUrl?: string;
    telegramUrl?: string;
};

export type BundleWallet = {
    publicKey: string;
    label: string;
    balanceSol: number;
    include: boolean;
    buyAmountSol: number;
};

export type DevBuy = {
    payerPublicKey?: string;
    amountSol: number;
};

export type DeployDerived = {
    extraWallets: number;
    extraBuysSol: number;
    totalSol: number;
    bundleTxCount: number;
    ipfsStatus: 'not_uploaded' | 'uploaded' | 'uploading' | 'error';
};

export type DeployContextValue = {
    metadata: DeployMetadata;
    wallets: BundleWallet[];
    devBuy: DevBuy;
    derived: DeployDerived;
    setMetadata: (partial: Partial<DeployMetadata>) => void;
    setDevBuy: (partial: Partial<DevBuy>) => void;
    setWalletBuyAmount: (publicKey: string, amountSol: number) => void;
    toggleIncludeWallet: (publicKey: string) => void;
};

const DeployContext = createContext<DeployContextValue | undefined>(undefined);

export function DeployProvider({children}: {children: React.ReactNode}) {
    const {wallets: sourceWallets} = useWallets();

    const [metadata, setMetadataState] = useState<DeployMetadata>({});
    const [devBuy, setDevBuyState] = useState<DevBuy>({amountSol: 0});
    const [bundleWallets, setBundleWallets] = useState<Record<string, BundleWallet>>(() => {
        const init: Record<string, BundleWallet> = {};
        for (const w of sourceWallets) {
            init[w.publicKey] = {
                publicKey: w.publicKey,
                label: w.label,
                balanceSol: w.balance.sol,
                include: false,
                buyAmountSol: 0,
            };
        }
        return init;
    });

    // Keep bundle state in sync when wallets list changes
    React.useEffect(() => {
        setBundleWallets(prev => {
            const next: Record<string, BundleWallet> = {...prev};
            for (const w of sourceWallets) {
                const existing = next[w.publicKey];
                next[w.publicKey] = {
                    publicKey: w.publicKey,
                    label: w.label,
                    balanceSol: w.balance.sol,
                    include: existing?.include ?? false,
                    buyAmountSol: existing?.buyAmountSol ?? 0,
                };
            }
            // Remove wallets that no longer exist
            for (const k of Object.keys(next)) {
                if (!sourceWallets.find(w => w.publicKey === k)) delete next[k];
            }
            return next;
        });
    }, [sourceWallets]);

    const setMetadata = useCallback((partial: Partial<DeployMetadata>) => {
        setMetadataState(prev => ({...prev, ...partial}));
    }, []);

    const setDevBuy = useCallback((partial: Partial<DevBuy>) => {
        setDevBuyState(prev => ({...prev, ...partial}));
    }, []);

    const setWalletBuyAmount = useCallback((publicKey: string, amountSol: number) => {
        setBundleWallets(prev => {
            const current = prev[publicKey];
            if (!current) return prev;
            return {
                ...prev,
                [publicKey]: {...current, buyAmountSol: Math.max(0, amountSol)},
            };
        });
    }, []);

    const toggleIncludeWallet = useCallback((publicKey: string) => {
        setBundleWallets(prev => {
            const current = prev[publicKey];
            if (!current) return prev;
            return {
                ...prev,
                [publicKey]: {...current, include: !current.include},
            };
        });
    }, []);

    const wallets = useMemo(() => Object.values(bundleWallets), [bundleWallets]);

    const derived: DeployDerived = useMemo(() => {
        const included = wallets.filter(w => w.include);
        const extraWallets = Math.max(0, included.length - 1);
        const extraBuysSol = included.reduce((s, w) => s + (w.buyAmountSol || 0), 0);
        const totalSol = (devBuy.amountSol || 0) + extraBuysSol;
        const bundleTxCount = included.length > 0 ? 1 : 0;
        return {
            extraWallets,
            extraBuysSol,
            totalSol,
            bundleTxCount,
            ipfsStatus: 'not_uploaded',
        };
    }, [wallets, devBuy.amountSol]);

    const value: DeployContextValue = {
        metadata,
        wallets,
        devBuy,
        derived,
        setMetadata,
        setDevBuy,
        setWalletBuyAmount,
        toggleIncludeWallet,
    };

    return <DeployContext.Provider value={value}>{children}</DeployContext.Provider>;
}

export function useDeploy(): DeployContextValue {
    const ctx = useContext(DeployContext);
    if (!ctx) throw new Error('useDeploy must be used within DeployProvider');
    return ctx;
}

 