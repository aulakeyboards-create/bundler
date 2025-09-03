import React from 'react';
import {} from 'ink';
import TextInput from 'ink-text-input';
import CenteredModal from './CenteredModal.js';

export type InputModalProps = {
	visible: boolean;
	title: string;
	placeholder?: string;
	value: string;
	onChange: (v: string) => void;
	onSubmit: (v: string) => void;
	onCancel?: () => void;
};

export default function InputModal({visible, title, placeholder, value, onChange, onSubmit, onCancel}: InputModalProps) {
	// Avoid immediate submit from the same keypress that opened the modal
	const [armed, setArmed] = React.useState(false);
	React.useEffect(() => {
		if (visible) {
			const id = setTimeout(() => setArmed(true), 0);
			return () => {
				setArmed(false);
				clearTimeout(id as any);
			};
		}
		setArmed(false);
		return;
	}, [visible]);

	return (
		<CenteredModal visible={visible} title={title} onCancel={onCancel}>
			<TextInput value={value} placeholder={placeholder} onChange={onChange} onSubmit={armed ? onSubmit : () => {}} focus={visible} />
		</CenteredModal>
	);
}


