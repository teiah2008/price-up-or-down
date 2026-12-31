# price-up-or-down

A small phone app that shows whether Bitcoin, Ethereum or gold is going up or down,
with a 15-minute view that follows Kalshi's rounds.

Prices come from Coinbase, with Kraken as a backup. Gold is the PAX Gold (PAXG) token price.
It shows past price moves only and does not predict what comes next.

Charts use TradingView Lightweight Charts™ (https://www.tradingview.com/), Apache License 2.0;
see `lightweight-charts.LICENSE`.

The practice bot uses pretend money and the 100 rules in `ideas.js`. It reads `news.json` on the `news-data` branch, which
`.github/workflows/news.yml` refreshes about twice an hour with `scripts/news.mjs`.

The Sports page reads `sports.json` from the same branch, made by `scripts/sports.mjs` from ESPN scores and Kalshi prices.

`demo/` is a Windows program that trades on Kalshi's demo site with fake money. `kalshi-demo.zip` is that folder plus `bot.js`; rebuild it after changing either.
