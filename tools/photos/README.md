# Product photos

Catalog photos come from Wikimedia Commons, limited to licences that allow commercial use
(public domain, CC0, CC BY, CC BY-SA), with brand names filtered out. Each photo is credited in
`public/products/credits.json`, which the briefing screen shows under each product.

1. `python fetch.py <work dir>`: writes one contact sheet per category plus `cands_<category>.json`
2. Choose a candidate per product (sheet label `<row><index>`)
3. `python finalize.py <work dir> ../../public/products '{"makeup-1": "makeup:0:3", ...}'`:
   crops to 600×600 JPEG and updates `credits.json`

Products without a photo show their category icon.
