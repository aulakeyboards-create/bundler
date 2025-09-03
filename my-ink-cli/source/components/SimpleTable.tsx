import React, {useMemo} from 'react';
import {Box, Text} from 'ink';

export type SimpleTableProps<T extends Record<string, any> = any> = {
	data: T[];
	columns: Record<string, string> | string[];
	maxColumnWidths?: Partial<Record<string, number>>;
	selectedIndex?: number;
	isFocused?: boolean;
};

function pad(str: string, width: number): string {
	if (str.length === width) return str;
	if (str.length < width) return str + ' '.repeat(width - str.length);
	// truncate with ellipsis
	if (width <= 1) return str.slice(0, width);
	return str.slice(0, Math.max(0, width - 1)) + '…';
}

export default function SimpleTable({data, columns, maxColumnWidths, selectedIndex, isFocused = true}: SimpleTableProps) {
	const columnDefs = useMemo(() => {
		if (Array.isArray(columns)) {
			return columns.map(key => ({key, label: key}));
		}
		return Object.entries(columns).map(([key, label]) => ({key, label}));
	}, [columns]);

	const widths = useMemo(() => {
		const result: Record<string, number> = {};
		for (const {key, label} of columnDefs) {
			const maxContent = data.reduce((m, row) => {
				const val = row?.[key];
				const s = val === undefined || val === null ? '' : String(val);
				return Math.max(m, s.length);
			}, label.length);
			const cap = maxColumnWidths?.[key] ?? Infinity;
			result[key] = Math.min(maxContent, cap);
		}
		return result;
	}, [columnDefs, data, maxColumnWidths]);

	return (
		<Box flexDirection="column">
			{/* Header */}
			<Text>
				{columnDefs
					.map(({key, label}) => pad(label, widths[key] ?? label.length))
					.join('  ')}
			</Text>
			{/* Divider */}
			<Text dimColor>
				{columnDefs
					.map(({key, label}) => '-'.repeat(widths[key] ?? label.length))
					.join('  ')}
			</Text>
			{/* Rows */}
			{data.map((row, i) => {
				const line = columnDefs
					.map(({key, label}) => pad(String(row?.[key] ?? ''), widths[key] ?? label.length))
					.join('  ');
				const isSelected = i === (selectedIndex ?? -1);
				return (
					<Text key={i} inverse={isSelected && isFocused} dimColor={!isFocused && isSelected}>
						{line}
					</Text>
				);
			})}
		</Box>
	);
}
