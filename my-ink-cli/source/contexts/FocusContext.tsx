import React, {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react';
import {useInput} from 'ink';
import {useUI} from './UIContext.js';

export type FocusDirection = 'left' | 'right' | 'up' | 'down';

export type FocusRegion = {
	id: string;
	row: number;
	col: number;
	rowSpan?: number;
	colSpan?: number;
	order?: number;
};

export type FocusManager = {
	setFocus: (id: string) => void;
	moveFocus: (direction: FocusDirection) => void;
	isFocused: (id: string) => boolean;
	getFocusedId: () => string | null;
	registerRegion: (region: FocusRegion) => () => void;
};

const FocusContext = createContext<FocusManager | undefined>(undefined);

function pickNextRegion(current: FocusRegion | null, regions: FocusRegion[], direction: FocusDirection): FocusRegion | null {
	if (regions.length === 0) return null;
	if (!current) {
		// Default: top-left (min row, then min col, then order)
		const sorted = [...regions].sort((a, b) => a.row - b.row || a.col - b.col || (a.order ?? 0) - (b.order ?? 0));
		const first: FocusRegion | undefined = sorted[0];
		return first ?? null;
	}

	const curLeft = current.col;
	const curRight = current.col + (current.colSpan ?? 1) - 1;
	const curTop = current.row;
	const curBottom = current.row + (current.rowSpan ?? 1) - 1;

	function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number) {
		return Math.max(aStart, bStart) <= Math.min(aEnd, bEnd);
	}

	let candidates: Array<{r: FocusRegion; primary: number; secondary: number}> = [];

	for (const r of regions) {
		if (r.id === current.id) continue;
		const left = r.col;
		const right = r.col + (r.colSpan ?? 1) - 1;
		const top = r.row;
		const bottom = r.row + (r.rowSpan ?? 1) - 1;

		if (direction === 'right') {
			if (left > curRight && overlaps(top, bottom, curTop, curBottom)) {
				candidates.push({r, primary: left - curRight, secondary: Math.abs(top - curTop)});
			}
		} else if (direction === 'left') {
			if (right < curLeft && overlaps(top, bottom, curTop, curBottom)) {
				candidates.push({r, primary: curLeft - right, secondary: Math.abs(top - curTop)});
			}
		} else if (direction === 'down') {
			if (top > curBottom && overlaps(left, right, curLeft, curRight)) {
				candidates.push({r, primary: top - curBottom, secondary: Math.abs(left - curLeft)});
			}
		} else if (direction === 'up') {
			if (bottom < curTop && overlaps(left, right, curLeft, curRight)) {
				candidates.push({r, primary: curTop - bottom, secondary: Math.abs(left - curLeft)});
			}
		}
	}

	if (candidates.length === 0) return null;
	candidates.sort((a, b) => a.primary - b.primary || a.secondary - b.secondary || (a.r.order ?? 0) - (b.r.order ?? 0));
	const firstCandidate = candidates[0];
	return firstCandidate ? firstCandidate.r : null;
}

export function FocusProvider({children, active = true}: {children: React.ReactNode; active?: boolean}) {
	const {isModalOpen} = useUI();
	const regionsRef = useRef<Map<string, FocusRegion>>(new Map());
	const [focusedId, setFocusedId] = useState<string | null>(null);

	const setFocus = useCallback((id: string) => {
		if (!regionsRef.current.has(id)) return;
		setFocusedId(id);
	}, []);

	const moveFocus = useCallback((direction: FocusDirection) => {
		const regions = Array.from(regionsRef.current.values());
		const current = focusedId ? regionsRef.current.get(focusedId) ?? null : null;
		const next = pickNextRegion(current, regions, direction);
		if (next) setFocusedId(next.id);
	}, [focusedId]);

	const registerRegion = useCallback((region: FocusRegion) => {
		regionsRef.current.set(region.id, region);
		// Initialize focus if needed
		if (focusedId === null) {
			const initial = pickNextRegion(null, Array.from(regionsRef.current.values()), 'right');
			if (initial) setFocusedId(initial.id);
		}
		return () => {
			regionsRef.current.delete(region.id);
			if (focusedId === region.id) {
				const remaining = Array.from(regionsRef.current.values());
				const fallback = pickNextRegion(null, remaining, 'right');
				setFocusedId(fallback ? fallback.id : null);
			}
		};
	}, [focusedId]);

	const isFocused = useCallback((id: string) => focusedId === id, [focusedId]);
	const getFocusedId = useCallback(() => focusedId, [focusedId]);

	useInput((_input, key) => {
		if (key.leftArrow) {
			moveFocus('left');
			return;
		}
		if (key.rightArrow) {
			moveFocus('right');
			return;
		}
	}, {isActive: active && !isModalOpen});

	const value = useMemo<FocusManager>(() => ({setFocus, moveFocus, isFocused, getFocusedId, registerRegion}), [getFocusedId, isFocused, moveFocus, registerRegion, setFocus]);

	return <FocusContext.Provider value={value}>{children}</FocusContext.Provider>;
}

export function useFocusManager(): FocusManager {
	const ctx = useContext(FocusContext);
	if (!ctx) throw new Error('useFocusManager must be used within FocusProvider');
	return ctx;
}

export function FocusableRegion({id, row, col, rowSpan, colSpan, children}: {id: string; row: number; col: number; rowSpan?: number; colSpan?: number; children: (args: {isFocused: boolean}) => React.ReactNode;}) {
	const fm = useFocusManager();
	useEffect(() => fm.registerRegion({id, row, col, rowSpan, colSpan}), [fm, id, row, col, rowSpan, colSpan]);
	const focused = fm.isFocused(id);
	return <>{children({isFocused: focused})}</>;
}

