import React from 'react';
import {Box, Text} from 'ink';
import SelectInput from 'ink-select-input';
import {useUI} from '../contexts/UIContext.js';

export type MenuItem = {
	label: string;
	value: string;
};

export type SidebarProps = {
	items: MenuItem[];
	selected: string;
	onSelect: (item: MenuItem) => void;
	height?: number | string;
	isFocused?: boolean;
};

export default function Sidebar({items, selected, onSelect, height, isFocused = true}: SidebarProps) {
	const {isModalOpen} = useUI();
	const effectiveFocus = isFocused && !isModalOpen;
	const options = items.map(item => ({label: item.label, value: item.value, key: item.value}));

	const Indicator = ({isSelected}: {isSelected: boolean}) => (
		<Text color="cyan">{effectiveFocus && isSelected ? '❯' : ' '}</Text>
	);

	const Item = ({isSelected, label}: {isSelected: boolean; label: string}) => {
		if (effectiveFocus && isSelected) return <Text color="cyan">{label}</Text>;
		if (!effectiveFocus) return <Text dimColor>{label}</Text>;
		return <Text>{label}</Text>;
	};

	return (
		<Box flexDirection="column" paddingRight={1} borderStyle="round" width={20} height={height as any}>
			<Text color="cyan" bold>
				Menu
			</Text>
			<Box marginTop={1}>
				<SelectInput
					items={options as any}
					initialIndex={Math.max(0, items.findIndex(i => i.value === selected))}
					onSelect={(selectedItem: any) => {
						// Only process selection if we're actually focused and no modal is open
						if (!effectiveFocus || isModalOpen) return;
						const match = items.find(i => i.value === selectedItem.value);
						if (match) onSelect(match);
					}}
					isFocused={effectiveFocus}
					indicatorComponent={Indicator as any}
					itemComponent={Item as any}
				/>
			</Box>
		</Box>
	);
}


