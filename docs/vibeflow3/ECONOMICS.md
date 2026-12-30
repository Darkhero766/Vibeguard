# Capacity decision • Local research, 30 December 2026

**Keep current entitlements. Test the founder's allocation without live deductions.** Connected scans run on the developer’s machine. Their server cost is largely authentication, reservation and bookkeeping. Increasing the connected budget matters less to this model than PR frequency, support burden, provider fees and conversion. No customer billing, automatic upgrade, AI call or paid overage was activated.

## Proposed monthly schedule v3

| Account | Price USD | Shared units | Foxy sublimit | Combined web | Rechecks per eligible pass |
|---|---:|---:|---:|---:|---:|
| Free | 0 | 51 | 50 | 1 | 5 |
| Pro | 12 | 510 | 500 | 10 | 5 |
| Foxy Pro | 24 | 1510 | 1500 | 10 | 5 |

These are new, opt-in SQL schedule rows. They are not live promises. Web includes SUE, protection and public scanning. Existing Pro sublimits of five public and five protected remain. Existing PR access stays included and PR events have zero ledger cost. Offline work stays free. One eligible connected operation consumes one shared unit and advances a nested Foxy counter. The maximums constrain the same operation. No fee per finding. Five distinct related recheck receipts in 30 minutes. No automatic 24-hour extension. New device sessions or fresh keys cannot clear server usage. Do not enroll admins or migrate paying customers via these test ceilings.

## Sources and assumptions

Read [Render pricing](https://render.com/pricing), [Supabase pricing](https://supabase.com/pricing), [Clerk pricing](https://clerk.com/pricing) and [Dodo pricing](https://dodopayments.com/pricing). Recheck in the merchant's country and settlement currency before approval. No invoices, negotiated terms or hosted CPU profiles were used.

- Observed Render configuration was a free API and static site. For planning use one paid API and at least one hypothetical worker at $7 each per month, 0.5 vCPU and 512 MB each. No claim of sustained suitability or HA. Scale workers at 25% mean occupancy using elapsed scan time as a deliberately crude CPU proxy. Additional headroom, memory and geography require staging data.
- Supabase Pro $25 baseline with included compute allowance. Model excess disk beyond 8 GB at $0.125/GB and egress beyond 250 GB at $0.09/GB. An extra $10 per additional thousand users is a stress assumption for pooled compute, not a vendor tier. Assume 4 KB stored per request for six months and 12 KB DB egress. The ledger has no automatic six-month purge. Clerk free 50,000 retained users would cover these populations under user-only assumptions. This app's local auth fixture models Supabase sessions. No Clerk purchase is assumed.
- Dodo US cards 4% plus $0.40, subscriptions +0.5%, international +1.5% on half the volume. Allow 1.5% refunds with returned price and $1 fee, 0.1% disputes with price and $30 fee. India INR local economics can differ. Dunning, FX, tax, payout and special payment terms are not fully modeled.
- Assume 5% retries, 20% PR coalescing, 5% work cancellations, half a recheck per start, 15 ms account work per event. The cancellation factor affects worker time only. Transfer/ops buffers $0.025 per web job and $0.005 per PR, $10 fixed monitoring and monthly support $0.65 paid or $0.025 free. No VibeSane-paid inference is modeled. An external coding agent may separately cost money.
- Light, normal, heavy, large use 4/25/100/80% of connected limits, 1/6/10/10 web requests subject to caps, 4/35/180/200 PR events per paid user. Worker proxies multiply the respective measured median by 1/2/4/10. PR usage is zero for the modeled free cohort. Each row assumes the same workload class across accounts. No empirical traffic distribution, cache credit, rare incident budget or abuse upper bound is claimed.

## Results

Run `node docs/vibeflow3/economics.mjs` for 180 scenarios and all coefficients. Estimated contribution after the listed costs as percent of nominal subscription revenue. Mixed paying customers are 80% Pro and 20% Foxy Pro.

| Accounts, normal | Paid 2% | Paid 5% | Paid 10% | Paid 20% |
|---|---:|---:|---:|---:|
| 100 | −104.1 | 8.6 | 46.2 | 65.0 |
| 1,000 | 49.0 | 69.9 | 76.8 | 80.3 |
| 10,000 | 61.2 | 74.7 | 79.3 | 81.5 |

At 1,000 accounts with 10% paying, the mixed model gives 78.6% light, 76.8% normal, 71.9% heavy and 71.3% large. For normal load $1,440 gross less $333.72 modeled costs leaves only $26.28 per month before the 75% target is missed. A $0.27 increase in monthly support cost per paying user would erase that cushion. A 1,000-account all-Pro normal cohort gives 81.1%, all-Foxy Pro 87.1%. These numbers cannot validate profitability. Differences from V2 reflect changed assumptions including much cheaper local execution, not measured savings.

Retain the proposed ceilings as shadow candidates. Do not cut included reviews or sell the new tier based on this simulation. Collect aggregate, consent-appropriate job times, actual retries, egress, payment costs, support and refund frequency, then replace each proxy. Re-evaluate adverse cohorts and staffing costs before any rollout.
