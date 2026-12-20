# KiranaPulse Editorial Design System (`design.md`)

> **Art Direction:** Human-crafted **Editorial Print × Hyperlocal Fintech** — zero generic AI card soup, zero SaaS purple/grey box monotony, fully responsive across **mobile (`360px+`), laptop (`1024px+`), and desktop (`1280px+`)**.
>
> **Inspected Logged-In Pinterest References:**
> 1. *Grocery Web — Ramon Yv (`in.pinterest.com/pin/375417318955652009/` & `pin/375417318955683705/`):* Deep botanical green textured split hero (`#0F5C4D`) + warm parchment linen canvas (`#F7F5F0`) + flat-tinted swatch tiles + terracotta CTA pills (`#C8552E`).
> 2. *Gromuse Storefront (`in.pinterest.com/pin/952581758666927348/`):* High-contrast green fold dropping cleanly into hairline-separated product shelves.
> 3. *Pacbuck Fintech Dashboard (`in.pinterest.com/pin/1140114461956597535/`):* Warm linen backdrop, editorial serif contrast, **one dominant `#0F5C4D` hero ledger block**, hairline-divided tabular rows.
> 4. *Details.so / Driftime Scroll (`in.pinterest.com/pin/1107181889673182002/`):* Monumental pinned background wordmark (`CHENNAI MESH`) with an overlapping paper memo card scrubbing upward via **GSAP ScrollTrigger**.
> 5. *SOHub Sticky Story Deck (`in.pinterest.com/pin/1107181889666217535/`):* Stacked overlapping `01`/`02`/`03` index cards with subtle receding scale.
> 6. *Forge Automotive (`in.pinterest.com/pin/569353577917214566/`):* Scroll-driven editorial choreography on **Next.js + GSAP**.

---

## 1. Color & Surface Tokens (Warm Paper × Botanical Green × Ink)

| Token | Hex | Role |
|---|---|---|
| `--paper` | `#F7F5F0` | Warm linen parchment canvas (replaces stark white/cool gray) |
| `--ink` | `#111613` | Deep charcoal-forest ink for headlines, body, hairline rules |
| `--brand-green` | `#0F5C4D` | Deep botanical green — hero fold, dominant ledger card, active tabs |
| `--accent-vermilion` | `#C8552E` | Warm terracotta/vermilion — primary editorial CTAs, Mesh relay alerts |
| `--warn-amber` | `#D97706` / `#FEF3C7` | Amber Confirmation Gate (`confidence < 0.82`) |
| `--swatch-sand` | `#EFEAE0` | Flat-tinted produce/card swatch |
| `--swatch-pistachio` | `#E5EDE7` | Flat-tinted mesh/verified swatch |
| `--swatch-turmeric` | `#F6EED9` | Flat-tinted khata/amber swatch |
| `--swatch-clay` | `#F4E4DC` | Flat-tinted relay/slow-stock swatch |
| `--hairline` | `rgba(17, 22, 19, 0.14)` | Crisp `1px` Swiss grid divider (replaces heavy shadows) |

---

## 2. Typography Pairing (Offline-Safe Editorial Contrast)

- **Display Serif:** `Georgia, "Iowan Old Style", "Palatino Linotype", "Book Antiqua", serif` — italic emphasis for one key word per headline.
- **Grotesk Sans:** `ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` — tight tracking (`-0.02em`) for UI labels and copy.
- **Index Mono:** `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace` — `01`, `02`, `03`, SKU codes, timestamps, and `tabular-nums` currency (`₹`).

---

## 3. GSAP + ScrollTrigger Motion Language

- Registered once client-side (`gsap.registerPlugin(ScrollTrigger)`).
- Always wrapped in **`gsap.context()`** for clean React unmount and **`gsap.matchMedia()`** honoring `(prefers-reduced-motion: reduce)`.
- **Hero Entrance:** Staggered `y: 18 → 0, opacity: 0 → 1` (`power2.out`, `0.55s`).
- **Hero Photography Parallax:** Continuous `scrub: 0.6` (`yPercent: -6`) clipped inside `overflow-hidden`.
- **Pinned Wordmark Memo Scrub:** `ScrollTrigger` pins the monumental `CHENNAI MESH` backdrop while the dispatch memo card glides upward across it.
- **Sticky Story Deck (`01` / `02` / `03`):** Subtle receding `scale: 0.96` scrub on cards as the next layer scrolls into place.
- **Interactive Staggers:** Quick `0.03s–0.05s` stagger reveals on catalog & ledger rows on load/shop-switch.
