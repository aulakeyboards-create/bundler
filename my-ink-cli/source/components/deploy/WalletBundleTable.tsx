import React from 'react';
import {Box, Text, useInput} from 'ink';
import SimpleTable from '../SimpleTable.js';
import InputModal from '../InputModal.js';
import {useDeploy} from '../../contexts/DeployContext.js';
import {useUI} from '../../contexts/UIContext.js';

export default function WalletBundleTable({isFocused}: {isFocused: boolean}) {
    const {wallets, toggleIncludeWallet, setWalletBuyAmount, devBuy} = useDeploy();
    const [selectedIndex, setSelectedIndex] = React.useState(0);
    const [editing, setEditing] = React.useState(false);
    const [value, setValue] = React.useState('0');
    const {isModalOpen} = useUI();

    const visibleWallets = React.useMemo(() => {
        const payer = devBuy.payerPublicKey;
        return payer ? wallets.filter(w => w.publicKey !== payer) : wallets;
    }, [wallets, devBuy.payerPublicKey]);

    const rows = React.useMemo(() => {
        return visibleWallets.map(w => ({
            include: w.include ? '[x]' : '[ ]',
            balance: `${w.balanceSol.toFixed(4)} SOL`,
            label: w.label,
            publicKey: `${w.publicKey.slice(0, 4)}…${w.publicKey.slice(-4)}`,
            buyAmount: `${w.buyAmountSol.toFixed(2)} SOL`,
        }));
    }, [visibleWallets]);

    React.useEffect(() => {
        setSelectedIndex(i => {
            if (rows.length === 0) return 0;
            return Math.min(Math.max(0, i), rows.length - 1);
        });
    }, [rows.length]);

    useInput((input, key) => {
        if (!isFocused || editing) return;
        if (key.upArrow) {
            setSelectedIndex(i => Math.max(0, i - 1));
            return;
        }
        if (key.downArrow) {
            setSelectedIndex(i => Math.min(rows.length - 1, i + 1));
            return;
        }
        if (key.return) {
            const w = visibleWallets[selectedIndex];
            if (w) {
                setValue(String(w.buyAmountSol));
                setEditing(true);
            }
            return;
        }
        if (input === ' ') {
            const w = visibleWallets[selectedIndex];
            if (w) toggleIncludeWallet(w.publicKey);
            return;
        }
        if (input === '+') {
            const w = visibleWallets[selectedIndex];
            if (w) setWalletBuyAmount(w.publicKey, w.buyAmountSol + 0.01);
            return;
        }
        if (input === '-') {
            const w = visibleWallets[selectedIndex];
            if (w) setWalletBuyAmount(w.publicKey, Math.max(0, w.buyAmountSol - 0.01));
            return;
        }
    }, {isActive: isFocused && !editing && !isModalOpen});

    function submit(val: string) {
        const num = Number(val);
        const w = visibleWallets[selectedIndex];
        if (w && Number.isFinite(num)) setWalletBuyAmount(w.publicKey, Math.max(0, num));
        setEditing(false);
    }

    function cancel() {
        setEditing(false);
    }

    return (
        <Box flexDirection="column" width="100%">
            {rows.length === 0 ? (
                <Text dimColor>No wallets available</Text>
            ) : (
                <SimpleTable
                    data={rows}
                    columns={{include: 'Inc', balance: 'Balance', label: 'Wallet', publicKey: 'Pubkey', buyAmount: 'Buy Amount'}}
                    maxColumnWidths={{include: 5, balance: 12, label: 14, publicKey: 14, buyAmount: 22}}
                    selectedIndex={selectedIndex}
                    isFocused={isFocused}
                />
            )}

            <InputModal
                visible={editing}
                title="Set buy amount (SOL):"
                value={value}
                onChange={setValue}
                onSubmit={submit}
                onCancel={cancel}
            />
        </Box>
    );
}


