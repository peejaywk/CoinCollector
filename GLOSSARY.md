# CoinCollector

A private catalogue of one collector's coins: what they own, what condition it's in, where it's kept, and which coins they're still missing.

## Catalogue

**Type**:
One coin design as a catalogue lists it, e.g. "UK Halfpenny, Elizabeth II, Golden Hind reverse". Spans every year the design was struck.
_Avoid_: Coin type, design, coin

**Issue**:
One dated (or undated) variant of a **Type**: a year plus mint mark, with its own mintage.
_Avoid_: Variety, year, edition

**Origin**:
Where a **Type** and its **Issues** came from: imported from **Numista** or entered by hand.
_Avoid_: Source (reserved for **Acquisition source**)

**Numista**:
The external coin catalogue that **Types** and **Issues** can be imported from. Every imported **Type** carries its Numista number (N#).

**Linking**:
Attaching a hand-entered **Type** to its **Numista** N#. Its **Origin** becomes Numista, and its existing **Issues** are matched by year and mint mark.

**Refresh**:
Re-pulling an imported **Type** from **Numista** on demand. Its details and its Numista **Issues** are updated in place and new Issues are added. Hand-added Issues and **Items** are never touched. An Issue Numista has dropped is deleted, or kept and flagged if it has Items.
_Avoid_: Sync, re-import

## Goals

**Goal**:
A named list of **Issues** the collector aims to own, e.g. "UK pennies 1900–1970". It may set a **Minimum grade**.
_Avoid_: Set (that's a mint set or proof set), collection, want list, series

**Minimum grade**:
The lowest **Grade** an Owned **Item** must have to fill a **Goal**'s place for its **Issue**.

**Gap**:
An **Issue** in a **Goal** with no Owned **Item** at or above the Goal's **Minimum grade**.
_Avoid_: Missing coin, hole

## Collection

**Item**:
One physical coin the collector owns or has owned. It belongs to exactly one **Issue**. Two coins of the same **Issue** are two Items.
_Avoid_: Specimen (that's a **Finish**), piece, holding, coin

**Item status**:
Whether an **Item** is Owned, Sold, Swapped or Lost. Only Owned Items are in the collection, but all Items are kept as history.

**Grade**:
The condition of an **Item** on the seven-step scale G, VG, F, VF, EF, AU, UNC.
_Avoid_: Condition, quality

**Finish**:
How an **Item** was struck: Business strike, Proof or Specimen. Separate from **Grade**.
_Avoid_: Strike type

**Slab grade**:
A certified grade from a grading company (e.g. "AU55") for an **Item** sealed in a slab. Optional, and recorded alongside **Grade**.
_Avoid_: Certified grade, Sheldon grade

**Location**:
A named place where **Items** are kept, e.g. "Album 2" or "Coin tray A". Locations don't nest.
_Avoid_: Storage, container

**Position**:
Free-text detail of where an **Item** sits within its **Location**, e.g. "page 4, slot 12".

**Item photo**:
The collector's own photo of an **Item**, kept in the photo bucket and shown through a short-lived signed URL.
_Avoid_: Image (reserved for **Numista**'s obverse and reverse images of a **Type**), picture

**Acquisition**:
How the collector got an **Item**: date, **Acquisition source**, price paid and currency. Every part is optional.

**Acquisition source**:
Where an **Item** was obtained, e.g. a dealer, a coin fair, eBay or change from a shop.
_Avoid_: Source, vendor, seller

## Offline

**Saved copy**:
The copy of the collection the installed app keeps on the device, so the collector can read their Owned **Items**, **Locations**, **Goals** and **Gaps** offline. It records when it was taken, and catches up by itself once the app is back online. Changes are never made to it: they need a connection.
_Avoid_: Cache, offline data, sync
