import React from 'react';
import {Box, Text} from 'ink';
import SelectInput from 'ink-select-input';
import {useWallets} from '../../contexts/WalletContext.js';
import {useUI} from '../../contexts/UIContext.js';

export default function PayerWalletSelect({
    isFocused,
    selectedPublicKey,
    onChange,
}: {
    isFocused: boolean;
    selectedPublicKey?: string | null;
    onChange: (pubkey: string) => void;
}) {
    const {wallets} = useWallets();
    const {isModalOpen} = useUI();
    const effectiveFocus = isFocused && !isModalOpen;

    const items = React.useMemo(() => wallets.map(w => ({
        label: `${w.label} (${w.publicKey.slice(0, 4)}…${w.publicKey.slice(-4)})`,
        value: w.publicKey,
        key: w.publicKey,
    })), [wallets]);

    // Keep the original order; do not sort or reorder items

    // Ensure we have a default selection persisted via the parent state
    React.useEffect(() => {
        if (!selectedPublicKey && wallets.length > 0) {
            const first = wallets[0]?.publicKey;
            if (first) onChange(first);
        }
    }, [selectedPublicKey, wallets, onChange]);

    const initialIndex = React.useMemo(() => {
        const idx = items.findIndex(i => i.value === selectedPublicKey);
        return Math.max(0, idx);
    }, [items, selectedPublicKey]);

    const Indicator = ({isSelected}: {isSelected: boolean}) => (
        <Text color="cyan">{effectiveFocus && isSelected ? '❯' : ' '}</Text>
    );

    const Item = ({isSelected, label}: {isSelected: boolean; label: string}) => {
        // When unfocused, keep selected bright and dim non-selected
        if (isSelected && effectiveFocus) return <Text color="cyan">{label}</Text>;
        if (!effectiveFocus) return <Text dimColor>{label}</Text>;
        return <Text>{label}</Text>;
    };

    return (
        <Box flexDirection="column">
            <Text dimColor>Payer wallet</Text>
            <SelectInput
                items={items as any}
                initialIndex={initialIndex}
                onSelect={(selectedItem: any) => {
                    // Only process selection if we're actually focused and no modal is open
                    if (!effectiveFocus || isModalOpen) return;
                    onChange(selectedItem.value as string);
                }}
                isFocused={effectiveFocus}
                indicatorComponent={Indicator as any}
                itemComponent={Item as any}
            />
        </Box>
    );
}


