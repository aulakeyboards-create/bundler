export const LAMPORTS_PER_SOL = 1_000_000_000;

export function lamportsToSol(lamports: number): number {
	return lamports / LAMPORTS_PER_SOL;
}

export function formatSol(sol: number, maximumFractionDigits = 4): string {
	const formatter = new Intl.NumberFormat('en-US', {
		minimumFractionDigits: 0,
		maximumFractionDigits,
	});
	return `${formatter.format(sol)} SOL`;
}

export function formatLamports(lamports: number, maximumFractionDigits = 4): string {
	return formatSol(lamportsToSol(lamports), maximumFractionDigits);
}


