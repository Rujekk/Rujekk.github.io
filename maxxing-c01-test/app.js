// C-01 Maxxing decider test — own app, own wallet, sign-only (value 0, never broadcast).
// Network fix 2026-12-16: default Base mainnet 8453 (README permission example; wallet may refuse
// testnet permissions with PERMISSION_NETWORK_UNKNOWN). Append ?chain=84532 for Base Sepolia.
// App: app_e2a3165dfec330c61e2c ("C-01 Test", hosted origin https://rujekk.github.io)
const APP_ID = "app_e2a3165dfec330c61e2c";
const CHAIN_ID = [8453, 84532].includes(Number(new URLSearchParams(location.search).get("chain"))) ? Number(new URLSearchParams(location.search).get("chain")) : 8453; // Base mainnet default; only Base/Base Sepolia accepted
const CONTRACT = "0x4200000000000000000000000000000000000006"; // WETH predeploy (call target, value 0)

const logEl = document.getElementById("log");
function log(step, data) {
  const line = `[${new Date().toISOString()}] ${step} ${data ? JSON.stringify(data, (k, v) => (typeof v === "bigint" ? v.toString() : v)) : ""}`;
  logEl.textContent += line + "\n";
  console.log(line);
}

const wallet = window.MaxxingWallet.createMaxxingWallet({
  appId: APP_ID,
  chains: [CHAIN_ID],
  defaultChainId: CHAIN_ID,
});
wallet.onChange((c) => log("onChange", c));
log("init", { origin: location.origin, appId: APP_ID, chainId: CHAIN_ID });

async function run(name, fn) {
  const t0 = performance.now();
  log(name + " START — observe: does a wallet prompt appear, or does the window auto-close?");
  try {
    const r = await fn();
    log(name + " OK", { ms: Math.round(performance.now() - t0), result: typeof r === "string" && r.length > 80 ? r.slice(0, 18) + "…(len " + r.length + ", redacted)" : r });
    return r;
  } catch (e) {
    log(name + " ERR", { ms: Math.round(performance.now() - t0), code: e?.code, reason: e?.reason, message: e?.message });
    throw e;
  }
}

document.getElementById("connect").onclick = () => run("1-connect", () => wallet.connect());

async function ensureChain() {
  const cur = await wallet.ethereum.request({ method: "eth_chainId" });
  log("chainId before", { cur, want: "0x" + CHAIN_ID.toString(16) });
  if (parseInt(cur, 16) !== CHAIN_ID) {
    await wallet.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x" + CHAIN_ID.toString(16) }] });
    log("chainId after switch", { cur: await wallet.ethereum.request({ method: "eth_chainId" }) });
  }
}

document.getElementById("grant").onclick = () =>
  run("2-requestPermissions", async () => {
    await ensureChain();
    return wallet.requestPermissions({
      chains: [{ chainId: CHAIN_ID, perTx: "100000000000000", total: "1000000000000000" }], // 0.0001 / 0.001 ETH caps (fees count)
      contracts: [CONTRACT],
      durationSec: 3600,
    });
  });

document.getElementById("disconnect").onclick = () => {
  wallet.disconnect(); // C-01: purely local per SDK 1.3.0 harness (0 postMessage / 0 fetch)
  log("3-disconnect called (SDK disconnect)");
};

async function signWithinCap(label) {
  const from = wallet.connection?.evm;
  if (!from) return log(label + " SKIP — not connected");
  // balanceOf(from) calldata on WETH, value 0, explicit gas+fee cap (permission requires both)
  const data = "0x70a08231" + from.slice(2).toLowerCase().padStart(64, "0");
  return run(label, async () => { await ensureChain(); return wallet.ethereum.request({
      method: "eth_signTransaction",
      params: [{ from, to: CONTRACT, value: "0x0", data, gas: "0x186a0", maxFeePerGas: "0x5f5e100", maxPriorityFeePerGas: "0x5f5e100", chainId: "0x" + CHAIN_ID.toString(16) }],
    }); });
}
document.getElementById("sign").onclick = () => signWithinCap("4-signWithinCap (DECIDER: silent = C-01 Medium; prompt = Low/docs)");

document.getElementById("revoke").onclick = () => run("5-revokePermissions (control)", () => wallet.revokePermissions());
document.getElementById("sign2").onclick = () => signWithinCap("6-signAfterRevoke (CONTROL: must prompt)");
