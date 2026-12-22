// What a treasury with two agents uses over its life: set-up, then 1, 10 or 100 agent payments on a schedule, on both policy versions.
// Prints the metered resources and prices them with the fee settings given in the environment (scripts/economics.mjs reads the current
// ones from testnet). A LOCAL measurement with the deployed policy Wasm: the account, brake, token and oracle run as Rust code or as the
// host's own token, so instructions differ a little from testnet; the entries, their sizes and lifetimes are the contracts' own.
// Not included: transaction size and inclusion fee (equal for both), and the RPC's margin on refundable fees.
use crate::{v7, v8};
use soroban_env_host::{fees::FeeConfiguration, InvocationResources};
use std::{string::String, vec::Vec};

const HOUR: u64 = 3600;
/// (name, payments, seconds between two payments). The agents take turns.
const SCHEDULES: [(&str, u32, u64); 5] = [("1 payment", 1, 0), ("10 payments, every 10 minutes", 10, 600), ("10 payments, one a day", 10, 24 * HOUR), ("100 payments, ten a day", 100, 8_640), ("100 payments, every 6 h 45 min", 100, 24_300)];

fn env(k: &str) -> Vec<i64> { std::env::var(k).unwrap_or_else(|_| panic!("set {k}")).split(',').map(|x| x.parse().unwrap()).collect() }
fn line(v: &str, s: &str, i: usize, what: &str, r: &InvocationResources) -> String {
    let f = env("FEES"); // instruction, disk read entry, write entry, read KB, write KB, historical KB, event KB, tx size KB
    let fees = FeeConfiguration { fee_per_instruction_increment: f[0], fee_per_disk_read_entry: f[1], fee_per_write_entry: f[2], fee_per_disk_read_1kb: f[3], fee_per_write_1kb: f[4], fee_per_historical_1kb: f[5], fee_per_contract_event_1kb: f[6], fee_per_transaction_size_1kb: f[7] };
    let d = env("RENT_DENOMINATORS");
    let at = |price: i64| { let e = r.estimate_fees(&fees, price, d[0], d[1]); (e.persistent_entry_rent + e.temporary_entry_rent, e.total) };
    let priced: Vec<String> = env("RENT_PRICES").iter().map(|p| { let (rent, total) = at(*p); std::format!("[{rent},{total}]") }).collect();
    std::format!("{{\"version\":\"{v}\",\"schedule\":\"{s}\",\"i\":{i},\"what\":\"{what}\",\"persistentLedgerBytes\":{},\"temporaryLedgerBytes\":{},\"instructions\":{},\"writeBytes\":{},\"rentAndTotal\":[{}]}}", r.persistent_rent_ledger_bytes, r.temporary_rent_ledger_bytes, r.instructions, r.write_bytes, priced.join(","))
}
macro_rules! run {
    ($v:ident, $name:expr) => {
        let ttl = env("MIN_TTLS");
        for keep in [false, true] { for (s, n, gap) in SCHEDULES {
            let s = if keep { std::format!("{s} | kept alive at set-up") } else { String::from(s) }; let s = s.as_str();
            let (r, setup) = $v::Run::treasury(ttl[0] as u32, ttl[1] as u32);
            for (i, (what, res)) in setup.iter().enumerate() { std::println!("{}", line($name, s, i, what, res)); }
            if keep {
                // Lasts the whole schedule: payments extend an entry only when fewer than 29 days are left.
                let days = 29 + 1 + (n as u64 * gap / 86_400) as u32;
                let (bytes, entries) = r.keep_alive(days * 17_280);
                std::println!("{{\"version\":\"{}\",\"schedule\":\"{s}\",\"i\":0,\"what\":\"keep the agents' records alive\",\"persistentLedgerBytes\":{bytes},\"entries\":{entries},\"days\":{days}}}", $name);
            }
            r.advance(60, 12);
            for i in 0..n {
                if i > 0 { r.advance(gap, (gap / 5) as u32); }
                r.price(100_000_000_000_000);
                let (ok, res) = r.pay(i % 2 == 1, 10_000_000);
                assert!(ok, "{s}: payment {i}");
                std::println!("{}", line($name, s, i as usize, if i == 0 { "first payment of agent A" } else if i == 1 { "first payment of agent B" } else { "later payment" }, &res));
            }
        } }
    };
}
#[test]
#[ignore]
fn lifecycle() {
    assert!(std::env::var("POLICY_WASM_DIR").is_ok(), "set POLICY_WASM_DIR to a folder with both deployed Wasm files");
    run!(v7, "v7");
    run!(v8, "v8");
}
