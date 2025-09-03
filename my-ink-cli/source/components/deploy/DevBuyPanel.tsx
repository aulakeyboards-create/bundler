import React from 'react';
import {Box, Text, useInput} from 'ink';
import {useDeploy} from '../../contexts/DeployContext.js';
import {useUI} from '../../contexts/UIContext.js';
import InputModal from '../InputModal.js';
import PayerWalletSelect from './PayerWalletSelect.js';

export default function DevBuyPanel({isFocused = false}: {isFocused?: boolean}) {
    const {devBuy, setDevBuy} = useDeploy();
    const [editing, setEditing] = React.useState(false);
    const [value, setValue] = React.useState('0');

    function onChange(pubkey: string) {
        setDevBuy({payerPublicKey: pubkey});
    }

    const {isModalOpen} = useUI();

    // Open modal to edit amount when focused and user presses "s"
    useInput((input) => {
        if (input.toLowerCase() === 's') {
            setValue(String(devBuy.amountSol));
            setEditing(true);
        }
    }, {isActive: isFocused && !editing && !isModalOpen});

    function submit(val: string) {
        const num = Number(val);
        if (Number.isFinite(num)) setDevBuy({amountSol: Math.max(0, num)});
        setEditing(false);
    }

    function cancel() {
        setEditing(false);
    }

    return (
        <Box flexDirection="column" width="100%" borderStyle="round" paddingX={1}>
            <Box marginBottom={1}>
                <Text bold>Dev Buy</Text>
            </Box>
            <Box flexDirection="column" rowGap={1}>
                <PayerWalletSelect
                    isFocused={isFocused}
                    selectedPublicKey={devBuy.payerPublicKey}
                    onChange={onChange}
                />
                <Box justifyContent="flex-start">
                    <Text dimColor>Buy amount: </Text>
                    <Text color="cyan">
                        {devBuy.amountSol.toFixed(2)} SOL (s to set)
                    </Text>
                </Box>
            </Box>

            <InputModal visible={editing} title="Set dev buy amount (SOL):" value={value} onChange={setValue} onSubmit={submit} onCancel={cancel} />
        </Box>
    );
}

 