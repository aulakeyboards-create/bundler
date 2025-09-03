import React, {createContext, useContext, useState} from 'react';

export type UIContextValue = {
	footerRightText: string;
	setFooterRightText: (text: string) => void;
	isModalOpen: boolean;
	setIsModalOpen: (open: boolean) => void;
};

const UIContext = createContext<UIContextValue | undefined>(undefined);

export function UIProvider({children}: {children: React.ReactNode}) {
	const [footerRightText, setFooterRightText] = useState<string>('');
	const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
	const value: UIContextValue = {footerRightText, setFooterRightText, isModalOpen, setIsModalOpen};
	return <UIContext.Provider value={value}>{children}</UIContext.Provider>;
}

export function useUI(): UIContextValue {
	const ctx = useContext(UIContext);
	if (!ctx) throw new Error('useUI must be used within UIProvider');
	return ctx;
}


