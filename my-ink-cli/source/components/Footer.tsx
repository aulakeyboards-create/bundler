import React from 'react';
import {Box, Text} from 'ink';
import {useUI} from '../contexts/UIContext.js';

export type FooterProps = {
	leftText?: string;
};

export default function Footer({leftText}: FooterProps) {
	const {footerRightText} = useUI();
	return (
		<Box width="100%" justifyContent="space-between">
			<Box>
				<Text dimColor>{leftText ?? ''}</Text>
			</Box>
			<Box>
				<Text dimColor>{footerRightText ?? ''}</Text>
			</Box>
		</Box>
	);
}


