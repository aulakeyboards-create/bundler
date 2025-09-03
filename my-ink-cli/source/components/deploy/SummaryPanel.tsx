import React from 'react';
import {Box, Text} from 'ink';
import {useDeploy} from '../../contexts/DeployContext.js';

export default function SummaryPanel() {
    const {derived, devBuy} = useDeploy();
    return (
        <Box flexDirection="column" width="100%" borderStyle="round" paddingX={1}>
            <Box marginBottom={1}>
                <Text bold>Summary</Text>
            </Box>
            <Text>
                Payer: <Text color="cyan">{devBuy.payerPublicKey ? `${devBuy.payerPublicKey.slice(0, 4)}…${devBuy.payerPublicKey.slice(-4)}` : '—'}</Text>
            </Text>
            <Text>
                Dev buy: <Text color="cyan">{devBuy.amountSol.toFixed(2)} SOL</Text>
            </Text>
            <Text>
                Extra wallets: <Text color="cyan">{derived.extraWallets}</Text>
            </Text>
            <Text>
                Extra buys: <Text color="cyan">{derived.extraBuysSol.toFixed(2)} SOL</Text>
            </Text>
            <Text>
                Total SOL: <Text color="cyan">{derived.totalSol.toFixed(2)} SOL</Text>
            </Text>
            <Text>
                Bundle txs: <Text color="cyan">{derived.bundleTxCount}</Text>
            </Text>
            <Text>
                IPFS: <Text color={derived.ipfsStatus === 'uploaded' ? 'green' : derived.ipfsStatus === 'uploading' ? 'yellow' : 'red'}>{derived.ipfsStatus.replace('_', ' ')}</Text>
            </Text>
        </Box>
    );
}


