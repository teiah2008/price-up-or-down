# price-up-or-down

A small phone app that shows whether Bitcoin, Ethereum or gold is going up or down,
with a 15-minute view that follows Kalshi's rounds.

Prices come from Coinbase, with Kraken as a backup. Gold is the PAX Gold (PAXG) token price.
It shows past price moves only and does not predict what comes next.

Charts use TradingView Lightweight Charts™ (https://www.tradingview.com/), Apache License 2.0;
see `lightweight-charts.LICENSE`.

The practice bot uses pretend money and the 100 rules in `ideas.js`. It reads `news.json` on the `news-data` branch, which
`.github/workflows/news.yml` refreshes about twice an hour with `scripts/news.mjs`.

In Smart mode, `brain.js` decides instead of equal votes. It holds a weight for each chart rule, learned from prices before 2025
(before December 2026 for the quick target). Gold has its own weights. Five collector bots in `scripts/data.mjs` gather free public
numbers (mood, big traders, stocks and dollar, blockchain, crypto money); `scripts/signals.mjs` turns them into signals in `data.json`,
which can stop a trade but never start one. `history.json` keeps everything for testing.

The Sports page reads `sports.json` from the same branch, made by `scripts/sports.mjs` from ESPN scores and Kalshi prices.

`demo/` is a Windows program that trades on Kalshi's demo site with fake money. `kalshi-demo.zip` is that folder plus `bot.js`; rebuild it after changing either.

The app has three pages: Prices, Bot and Sports. The bot has two styles: "Win often" (stop at -6%) and "Small losses" (stop at -2%, trailing stop,
bigger bets on the surest trades). Their learned weights are `two`/`three` and `two2`/`three2` in `brain.js`.
