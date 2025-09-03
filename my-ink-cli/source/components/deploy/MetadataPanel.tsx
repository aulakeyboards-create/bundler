import React from 'react';
import {Box, Text} from 'ink';
import {useDeploy} from '../../contexts/DeployContext.js';
import InputModal from '../InputModal.js';

type FieldKey = 'name' | 'symbol' | 'description' | 'imagePath' | 'twitterUrl' | 'telegramUrl';

export default function MetadataPanel() {
    const {metadata, setMetadata} = useDeploy();
    const [editing, setEditing] = React.useState<FieldKey | null>(null);
    const [value, setValue] = React.useState('');

    // Edit open helper is triggered by parent keybinds later

    function submit(val: string) {
        if (editing) setMetadata({[editing]: val} as any);
        setEditing(null);
        setValue('');
    }

    function cancel() {
        setEditing(null);
        setValue('');
    }

    const rows: Array<{label: string; key: FieldKey; placeholder?: string}> = [
        {label: 'Name', key: 'name'},
        {label: 'Symbol', key: 'symbol'},
        {label: 'Description', key: 'description'},
        {label: 'Image Path', key: 'imagePath', placeholder: './public/logo.png'},
        {label: 'Twitter URL', key: 'twitterUrl'},
        {label: 'Telegram URL', key: 'telegramUrl'},
    ];

    return (
        <Box flexDirection="column" width="100%" borderStyle="round" paddingX={1}>
            <Box marginBottom={1}>
                <Text bold>Metadata</Text>
            </Box>
            {rows.map(row => {
                const val = (metadata as any)[row.key] as string | undefined;
                return (
                    <Box key={row.key} justifyContent="space-between">
                        <Text dimColor>{row.label}</Text>
                        <Text>
                            {val && val.length > 0 ? (
                                <Text color="white"> {val} </Text>
                            ) : (
                                <Text dimColor>[Click to set]</Text>
                            )}
                            <Text color="cyan">
                                {''}
                            </Text>
                        </Text>
                    </Box>
                );
            })}
            {/* Click-to-set simulation: open editor when component mounts with a keybind or external click handler later */}
            {/* For now, allow editing via focused first field if needed in future; we'll add key handling in DeployView */}

            <InputModal
                visible={editing !== null}
                title={`Set ${editing ?? ''}`}
                value={value}
                onChange={setValue}
                onSubmit={submit}
                onCancel={cancel}
            />
        </Box>
    );
}

 