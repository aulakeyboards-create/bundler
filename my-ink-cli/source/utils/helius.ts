import {Connection, PublicKey} from '@solana/web3.js';
import {formatLamports, lamportsToSol} from './format.js';

export type HeliusConfig = {
	endpoint?: string; // optional custom helius endpoint
	apiKey?: string; // if not encoded in endpoint
};

export function createHeliusConnection(config?: HeliusConfig): Connection {
	const apiKeyEnv = process.env['HELIUS_API_KEY'] ?? '';
	const base = config?.endpoint ?? process.env['HELIUS_RPC_URL'] ?? 'https://mainnet.helius-rpc.com';
	
	// If no API key is available and using default Helius endpoint, fall back to public RPC
	if (!config?.apiKey && !apiKeyEnv && base.includes('helius-rpc.com')) {
		// Use public Solana mainnet RPC
		const publicUrl = 'https://api.mainnet-beta.solana.com';
		return new Connection(publicUrl, 'confirmed');
	}
	
	let url = base;
	if (!/api\.helius-?rpc\.com/.test(base) && /helius/.test(base)) {
		url = base;
	} else if (base.includes('helius-rpc.com')) {
		const key = config?.apiKey ?? apiKeyEnv;
		url = key ? `${base}/?api-key=${key}` : base;
	}
	return new Connection(url, 'confirmed');
}

export type UiBalance = {
	lamports: number;
	sol: number;
	formatted: string;
};

export async function fetchSolBalanceUi(
	publicKeyBase58: string,
	config?: HeliusConfig,
): Promise<UiBalance> {
	const connection = createHeliusConnection(config);
	const pubkey = new PublicKey(publicKeyBase58);
	const lamports = await connection.getBalance(pubkey, 'confirmed');
	const sol = lamportsToSol(lamports);
	return {lamports, sol, formatted: formatLamports(lamports)};
}

export type OwnedTokenAccount = {
	mint: string;
	amount: string; // raw amount as string
	decimals: number;
	uiAmount: number;
	uiAmountString: string;
	owner: string;
};

// Uses Helius getAssetsByOwner for broader coverage (including compressed NFTs),
// but for fungible tokens, fall back to getParsedTokenAccountsByOwner.
export async function fetchFungibleTokensByOwner(
	ownerBase58: string,
	config?: HeliusConfig,
): Promise<OwnedTokenAccount[]> {
	const connection = createHeliusConnection(config);
	const owner = new PublicKey(ownerBase58);
	const resp = await connection.getParsedTokenAccountsByOwner(owner, {programId: new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')});
	const tokens: OwnedTokenAccount[] = [];
	for (const {account} of resp.value) {
		const data: any = account.data;
		const parsed = data?.parsed?.info;
		if (!parsed) continue;
		const tokenAmount = parsed?.tokenAmount;
		if (!tokenAmount) continue;
		const decimals: number = Number(tokenAmount.decimals ?? 0);
		const amountStr: string = tokenAmount.amount;
		const uiAmount: number = Number(tokenAmount.uiAmount ?? 0);
		const uiAmountString: string = tokenAmount.uiAmountString ?? (uiAmount.toString());
		const mint: string = parsed.mint;
		if (Number(amountStr) === 0) continue;
		tokens.push({
			mint,
			amount: amountStr,
			decimals,
			uiAmount,
			uiAmountString,
			owner: ownerBase58,
		});
	}
	return tokens;
}


