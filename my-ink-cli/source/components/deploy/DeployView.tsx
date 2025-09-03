import React from 'react';
import {Box, Text} from 'ink';
import {DeployProvider} from '../../contexts/DeployContext.js';
import {FocusProvider, FocusableRegion} from '../../contexts/FocusContext.js';
import MetadataPanel from './MetadataPanel.js';
import WalletBundleTable from './WalletBundleTable.js';
import DevBuyPanel from './DevBuyPanel.js';
import SummaryPanel from './SummaryPanel.js';
import ButtonBar from './ButtonBar.js';

export default function DeployViewShell({onKeybindsChange, contentFocused = false}: {onKeybindsChange?: (text: string) => void; contentFocused?: boolean;}) {
    return (
        <DeployProvider>
            <FocusProvider active={contentFocused}>
                <DeployLayout onKeybindsChange={onKeybindsChange} />
            </FocusProvider>
        </DeployProvider>
    );
}

function DeployLayout({onKeybindsChange}: {onKeybindsChange?: (text: string) => void}) {
    React.useEffect(() => {
        const keybinds = 'Space: toggle  Enter: edit  +/-: adjust  Tab: next  Esc: back';
        onKeybindsChange?.(keybinds);
        return () => onKeybindsChange?.('');
    }, [onKeybindsChange]);

    return (
        <Box flexDirection="column" width="100%">
            <Box flexDirection="row" height="100%">
                {/* Left: Metadata */}
                <FocusableRegion id="deploy-metadata" row={0} col={0}>
                    {({isFocused: _}) => (
                        <Box flexBasis="40%" flexDirection="column">
                            <MetadataPanel />
                        </Box>
                    )}
                </FocusableRegion>

                {/* Middle: Wallet bundle table */}
                <FocusableRegion id="deploy-bundle" row={0} col={1}>
                    {({isFocused}) => (
                        <Box flexBasis="40%" borderStyle="round" paddingX={1} marginLeft={1}>
                            <Box flexDirection="column" width="100%">
                                <Box marginBottom={1}>
                                    <Text bold>Bundle Wallets</Text>
                                </Box>
                                <WalletBundleTable isFocused={isFocused} />
                            </Box>
                        </Box>
                    )}
                </FocusableRegion>

                {/* Right: Dev buy + Summary */}
                <Box flexBasis="20%" flexDirection="column" rowGap={1} marginLeft={1}>
                    <FocusableRegion id="deploy-devbuy" row={0} col={2}>
                        {({isFocused}) => (
                            <DevBuyPanel isFocused={isFocused} />
                        )}
                    </FocusableRegion>
                    <FocusableRegion id="deploy-summary" row={1} col={2}>
                        {({isFocused: _}) => (
                            <SummaryPanel />
                        )}
                    </FocusableRegion>
                </Box>
            </Box>

            {/* Bottom buttons */}
            <FocusableRegion id="deploy-buttons" row={2} col={0} colSpan={3}>
                {() => (
                    <Box marginTop={1}>
                        <ButtonBar />
                    </Box>
                )}
            </FocusableRegion>
        </Box>
    );
}

 