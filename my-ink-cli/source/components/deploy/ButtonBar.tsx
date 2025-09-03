import React from 'react';
import {Box, Text} from 'ink';

export default function ButtonBar() {
    return (
        <Box borderStyle="round" paddingX={1} width="100%" justifyContent="space-between">
            <Text>Upload to IPFS</Text>
            <Text>Preview</Text>
            <Text>Simulate</Text>
            <Text>Send</Text>
        </Box>
    );
}


