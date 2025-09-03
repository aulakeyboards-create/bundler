import React, {useMemo} from 'react';
import {Box, Text} from 'ink';
import {useWallets} from '../contexts/WalletContext.js';

export default function HomeView() {
    const {wallets, solPrice} = useWallets();

    const {totalSol, totalUsd} = useMemo(() => {
        const aggregateSol = wallets.reduce((sum, wallet) => sum + wallet.balance.sol, 0);
        const aggregateUsd = typeof solPrice === 'number' ? aggregateSol * solPrice : null;
        return {totalSol: aggregateSol, totalUsd: aggregateUsd};
    }, [wallets, solPrice]);

    const solText = new Intl.NumberFormat('en-US', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 4,
    }).format(totalSol);

    const usdText =
        totalUsd === null
            ? '—'
            : new Intl.NumberFormat('en-US', {
                    style: 'currency',
                    currency: 'USD',
                    minimumFractionDigits: 0,
                    maximumFractionDigits: 2,
              }).format(totalUsd);

    return (
        <Box flexDirection="column" width="100%">
            <Box marginBottom={1}>
                <Text bold>Portfolio Summary</Text>
            </Box>
            {wallets.length === 0 ? (
                <Text dimColor>No wallets yet. Go to Wallets to add or import.</Text>
            ) : (
                <>
                    <Box>
                        <Text>Total wallets: {wallets.length}</Text>
                    </Box>
                    <Box>
                        <Text>Total SOL: {solText} SOL</Text>
                    </Box>
                    <Box>
                        <Text>Total USD: {usdText}</Text>
                    </Box>
                </>
            )}
        </Box>
    );
}


