import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import bs58 from 'bs58';
import {Keypair} from '@solana/web3.js';

export type StoredWallet = {
	label: string;
	publicKey: string; // base58 encoded
	secretKey: string; // base58 encoded
};

export type WalletStore = {
	version: number;
	wallets: StoredWallet[];
};

const WALLET_FILE_NAME = 'wallets.json';
let memoryStore: WalletStore | null = null;
function getDataDir(): string {
	const envDir = process.env['INKY_DATA_DIR'];
	if (envDir && envDir.trim().length > 0) {
		return envDir;
	}
	return path.join(os.homedir(), '.inky');
}

export function getWalletsFilePath(): string {
	return path.join(getDataDir(), WALLET_FILE_NAME);
}

export function ensureDataDirExists(): void {
	const dir = getDataDir();
	if (!fs.existsSync(dir)) {
		fs.mkdirSync(dir, {recursive: true});
	}
}

function loadWalletStoreFromDisk(): WalletStore {
	ensureDataDirExists();
	const file = getWalletsFilePath();
	if (!fs.existsSync(file)) {
		const initial: WalletStore = {version: 1, wallets: []};
		fs.writeFileSync(file, JSON.stringify(initial, null, 2), 'utf8');
		return initial;
	}
	const raw = fs.readFileSync(file, 'utf8');
	try {
		const parsed: WalletStore = JSON.parse(raw);
		if (!parsed.version) parsed.version = 1;
		if (!Array.isArray(parsed.wallets)) parsed.wallets = [];
		return parsed;
	} catch {
		const fallback: WalletStore = {version: 1, wallets: []};
		fs.writeFileSync(file, JSON.stringify(fallback, null, 2), 'utf8');
		return fallback;
	}
}

function ensureLoaded(): void {
	if (memoryStore === null) {
		memoryStore = loadWalletStoreFromDisk();
	}
}

export function initWalletStore(): void {
	ensureLoaded();
}

export function readWalletStore(): WalletStore {
	ensureLoaded();
	// Return the in-memory reference (read-only use suggested)
	return memoryStore as WalletStore;
}

export function writeWalletStore(store: WalletStore): void {
	ensureDataDirExists();
	const file = getWalletsFilePath();
	fs.writeFileSync(file, JSON.stringify(store, null, 2), 'utf8');
	memoryStore = store;
}

export function importWalletFromSecretKeyBase58(label: string, secretKeyBase58: string): StoredWallet {
	ensureLoaded();
	const secretKeyBytes = bs58.decode(secretKeyBase58);
	if (!(secretKeyBytes instanceof Uint8Array)) {
		throw new Error('Invalid secret key bytes');
	}
	if (secretKeyBytes.length !== 64) {
		throw new Error('Expected 64-byte secret key (ed25519)');
	}
	// For Solana ed25519 keypairs, the 64-byte secret key is [32-byte secret][32-byte public]
	const publicKeyBytes = secretKeyBytes.slice(32);
	const publicKeyBase58 = bs58.encode(publicKeyBytes);

	const wallet: StoredWallet = {
		label,
		publicKey: publicKeyBase58,
		secretKey: secretKeyBase58,
	};

	const store = readWalletStore();
	const existingIndex = store.wallets.findIndex(w => w.publicKey === wallet.publicKey);
	if (existingIndex >= 0) {
		store.wallets[existingIndex] = wallet;
	} else {
		store.wallets.push(wallet);
	}
	writeWalletStore(store);
	return wallet;
}

export function listWallets(): StoredWallet[] {
	ensureLoaded();
	return (memoryStore as WalletStore).wallets;
}

export function getWalletByLabel(label: string): StoredWallet | undefined {
	ensureLoaded();
	return (memoryStore as WalletStore).wallets.find(w => w.label === label);
}

export function deleteWalletByPublicKey(publicKeyBase58: string): boolean {
	ensureLoaded();
	const store = readWalletStore();
	const before = store.wallets.length;
	store.wallets = store.wallets.filter(w => w.publicKey !== publicKeyBase58);
	const changed = store.wallets.length !== before;
	if (changed) {
		writeWalletStore(store);
	}
	return changed;
}

export function renameWallet(publicKeyBase58: string, newLabel: string): boolean {
	ensureLoaded();
	const store = readWalletStore();
	const wallet = store.wallets.find(w => w.publicKey === publicKeyBase58);
	if (!wallet) return false;
	wallet.label = newLabel;
	writeWalletStore(store);
	return true;
}

export function getNextDefaultWalletLabel(): string {
	ensureLoaded();
	const store = readWalletStore();
	const base = 'Wallet';
	let index = 1;
	const labels = new Set(store.wallets.map(w => w.label));
	while (labels.has(`${base} ${index}`)) {
		index++;
	}
	return `${base} ${index}`;
}

export function generateNewWallet(label?: string): StoredWallet {
	ensureLoaded();
	const kp = Keypair.generate();
	const secretKeyBase58 = bs58.encode(kp.secretKey);
	const publicKeyBase58 = kp.publicKey.toBase58();
	const finalLabel = label && label.trim().length > 0 ? label.trim() : getNextDefaultWalletLabel();

	const wallet: StoredWallet = {
		label: finalLabel,
		publicKey: publicKeyBase58,
		secretKey: secretKeyBase58,
	};

	const store = readWalletStore();
	store.wallets.push(wallet);
	writeWalletStore(store);
	return wallet;
}
