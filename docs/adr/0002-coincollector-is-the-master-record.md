# CoinCollector, not Numista, is the master record of the collection

Numista can hold a user's collection too, and its API can read and write it. We chose to use Numista only as a catalogue to import **Types** from. CoinCollector owns the **Items**. With two-way sync we would have to reconcile every edit made on either side. Numista's collected items also carry a `quantity`, which doesn't fit our rule that each **Item** is one physical coin. A one-off import of an existing Numista collection is still possible later, but ongoing sync is ruled out.
