import React from 'react';
import {Box, Text, useInput, useStdout} from 'ink';
import {useUI} from '../contexts/UIContext.js';

export type CenteredModalProps = {
	visible: boolean;
	title?: string;
	width?: number | string;
	height?: number | string;
	children?: React.ReactNode;
	onCancel?: () => void;
};

export default function CenteredModal({visible, title, width, height, children, onCancel}: CenteredModalProps) {
	const {stdout} = useStdout();
	const {setIsModalOpen} = useUI();

	useInput((_, key) => {
		if (!visible) return;
		if (key.escape) onCancel?.();
	}, {isActive: visible});

	React.useEffect(() => {
		if (!visible) return;
		setIsModalOpen(true);
		return () => setIsModalOpen(false);
	}, [visible, setIsModalOpen]);

	if (!visible) return null as any;

	const totalCols = stdout?.columns ?? 80;
	const modalWidth = typeof width === 'number' ? Math.min(totalCols - 4, width) : width ?? '80%';

	return (
		<Box width="100%" height="100%" flexDirection="column" justifyContent="center" alignItems="center">
			<Box borderStyle="round" paddingX={1} paddingY={0} width={modalWidth} height={height as any}>
				<Box flexDirection="column" width="100%">
					{title && (
						<Box marginBottom={1}>
							<Text bold>{title}</Text>
						</Box>
					)}
					{children}
					{onCancel && (
						<Box marginTop={1}>
							<Text dimColor>Press Esc to cancel.</Text>
						</Box>
					)}
				</Box>
			</Box>
		</Box>
	);
}


