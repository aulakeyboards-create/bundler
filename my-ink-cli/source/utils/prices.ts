type JupiterPriceV3Response = Record<
	string,
	{
		usdPrice: number;
		blockId?: number;
		decimals?: number;
		priceChange24h?: number;
	}
>;

const SOL_MINT = 'So11111111111111111111111111111111111111112';

function extractUsdPrice(json: JupiterPriceV3Response, mint: string): number | undefined {
	const value = json?.[mint]?.usdPrice;
	return typeof value === 'number' ? value : undefined;
}

async function fetchWithFetchApi(url: URL, mint: string): Promise<number> {
	const fetchFn = (globalThis as any).fetch as undefined | ((input: string, init?: any) => Promise<any>);
	if (!fetchFn) throw new Error('fetch not available');
	const response = await fetchFn(url.toString(), {
		method: 'GET',
		headers: {accept: 'application/json'},
		redirect: 'follow',
		cache: 'no-store',
	});
	if (!response || !response.ok) {
		throw new Error(`HTTP ${response?.status ?? 'unknown'}`);
	}
	const json = (await response.json()) as JupiterPriceV3Response;
	const price = extractUsdPrice(json, mint);
	if (price === undefined) throw new Error('Invalid price schema');
	return price;
}

export async function fetchSolUsdPrice(): Promise<number> {
	const liteUrl = new URL(`https://lite-api.jup.ag/price/v3?ids=${SOL_MINT}`);
	return await fetchWithFetchApi(liteUrl, SOL_MINT);
}
