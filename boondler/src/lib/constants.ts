export const WSOL_MINT = "So11111111111111111111111111111111111111112"
export const JUP_PRICE_API = "https://lite-api.jup.ag/price/v3"

// Shared cache TTLs for fast builders and UI
export const BLOCKHASH_TTL_MS = 1500
export const DEFAULT_CACHE_TTL_MS = 1000

// Units and scales
export const LAMPORTS_PER_SOL = 1_000_000_000
export const LAMPORTS_PER_SOL_BIGINT = BigInt(1_000_000_000)
export const MICRO_LAMPORTS_PER_LAMPORT = 1_000_000
export const TOKEN_DECIMALS_DEFAULT = 6
export const TOKEN_RAW_PER_TOKEN_DEFAULT = 1_000_000

// Compute budget
export const COMPUTE_UNITS_DEFAULT = 200_000

// JSON-RPC
export const DEFAULT_JSONRPC_ID_NUM = 1
export const DEFAULT_JSONRPC_ID_STR = "1"

// Fees and rent estimates
export const DEFAULT_EST_NETWORK_FEE_LAMPORTS = 5_000
export const DEFAULT_ATA_RENT_LAMPORTS = 2_100_000
export const MIN_TRANSFER_LAMPORTS = 1
export const DEFAULT_BASE_FEE_LAMPORTS = 5_000

// Intervals / timeouts
export const AUTO_REFRESH_SOL_PRICE_INTERVAL_MS = 30_000
export const PORTFOLIO_AUTO_REFRESH_TTL_MS = 60_000
export const TX_SEND_TIMEOUT_MS = 60_000

// Trading defaults
export const DEFAULT_TRADING_QUICK_SOL_AMOUNTS = [0.1, 0.25, 0.5] as const
export const DEFAULT_TRADING_QUICK_PERCENTS = [25, 50, 75] as const
export const DEFAULT_TRADING_SLIPPAGE_PERCENT = 1
export const DEFAULT_TRANSACTION_BRIBE_SOL = 0.001
export const DEFAULT_TRANSACTION_FEE_SOL = 0.0001
export const TRADING_HISTORY_MAX = 100

// UI sliders and formatting
export const SLIDER_MIN_PERCENT = 0
export const SLIDER_MAX_PERCENT = 100
export const SLIDER_STEP_PERCENT_DEFAULT = 1
export const SLIPPAGE_SLIDER_MIN = 0
export const SLIPPAGE_SLIDER_MAX = 10
export const SLIPPAGE_SLIDER_STEP = 0.1
export const SETTINGS_SLIPPAGE_SLIDER_STEP = 0.05
export const SOL_DISPLAY_DECIMALS = 4
export const TOKEN_BALANCE_DISPLAY_DECIMALS = 6
export const USD_DISPLAY_DECIMALS = 2
export const LAMPORTS_DISPLAY_DECIMALS = 4
export const PROGRESS_DISPLAY_DECIMALS = 1

// UI embeds / layout
export const DEFAULT_CHART_HEIGHT = 320
export const GECKO_EMBED_HEIGHT = 560

// GeckoTerminal embed
export const GECKOTERMINAL_POOLS_BASE = "https://www.geckoterminal.com/solana/pools/"
export const GECKOTERMINAL_TOKENS_BASE = "https://www.geckoterminal.com/solana/tokens/"
export const GECKOTERMINAL_PARAMS = "?embed=1&info=0&swaps=0&light_chart=0&chart_type=market_cap&resolution=5m&bg_color=111827"

// Misc UI constants
export const WSOL_LOGO_URL = "/sol.png"
export const ADDRESS_PREVIEW_PREFIX = 4
export const ADDRESS_PREVIEW_SUFFIX = 4
export const ADDRESS_SHORT_PREFIX = 6
export const SYMBOL_FALLBACK_LEN = 2

// Derived math helpers
// Price scale when converting (lamports per SOL) and (raw units per token) → SOL per token
export const PRICE_SCALE_LAMPORTS_PER_TOKEN_RAW = LAMPORTS_PER_SOL / TOKEN_RAW_PER_TOKEN_DEFAULT // 1e9/1e6 = 1e3

// Defaults/placeholder where needed in UI
export const PLACEHOLDER_SOL_MARKETCAP_USD = 90_000_000_000

// Supply defaults
export const DEFAULT_TOTAL_SUPPLY_TOKENS = 1_000_000_000

// Form/input steps
export const INPUT_STEP_SOL_MEDIUM = 0.01
export const INPUT_STEP_SOL_SMALL = 0.001
export const INPUT_STEP_PERCENT = 1

// App meta
export const APP_VERSION = "1.0.0"

// Helius Sender / Jito tip settings
export const SENDER_GLOBAL_HTTPS_ENDPOINT = "https://sender.helius-rpc.com/fast"
export const SENDER_MIN_TIP_SOL = 0.001
export const SENDER_TIP_ACCOUNTS = [
  "4ACfpUFoaSD9bfPdeu6DBt89gB6ENTeHBXCAi87NhDEE",
  "D2L6yPZ2FmmmTKPgzaMKdhu6EWZcTpLy1Vhx8uvZe7NZ",
  "9bnz4RShgq1hAnLnZbP8kbgBg1kEmcJBYQq3gQbmnSta",
  "5VY91ws6B2hMmBFRsXkoAAdsPHBJwRfBht4DXox3xkwn",
  "2nyhqdwKcJZR2vcqCyrYsaPVdAnFoJjiksCXJ7hfEYgD",
  "2q5pghRs6arqVjRvT5gfgWfWcHWmw1ZuCzphgd5KfWGJ",
  "wyvPkWjVZz1M8fHQnMMCDTQDbkManefNNhweYk5WkcF",
  "3KCKozbAaF75qEU33jtzozcJ29yJuaLJTy2jFdzUY8bT",
  "4vieeGHPYPG2MmyPRcYjdiDmmhN3ww7hsFNap8pVN3Ey",
  "4TQLFNWK8AovT1gFvda5jfw2oJeRMKEmw7aH6MGBJ3or",
]