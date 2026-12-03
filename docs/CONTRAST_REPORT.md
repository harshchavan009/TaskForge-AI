# WCAG 2.1 AA Contrast Report (Locked Palette C: "Graphite and Ember")

Measured computationally using W3C WCAG 2.1 relative luminance (`L = 0.2126 R + 0.7152 G + 0.0722 B`).
Target thresholds: **4.50:1** minimum for normal body/label text, **3.00:1** minimum for large display headings (`>= 24px` or `>= 18.66px` bold) and non-text UI boundaries.

Palette C was locked across Dark ("Foundry Deep") and Light ("Ivory and Bronze") with dedicated luxury primary CTA button tokens (`--btn-primary-*`) paired with warm copper-ember and bronze indicators.

---

## Dark Theme: "Foundry Deep"

| Token | Hex | Min Ratio across #0B0D10 / #12161B / #181D23 / #20262E | Status |
|---|---|---:|---|
| `text-primary` | `#F1E9DA` | **12.63:1** | AA PASS |
| `text-secondary` | `#B3AA99` | **6.62:1** | AA PASS |
| `text-tertiary` | `#968E7E` | **4.69:1** | AA PASS |
| `btn-primary` surface on `#20262E` | `#E2B96E` | **8.27:1** | AA PASS |
| Primary CTA (`#141009` on `#E2B96E`) | - | **10.29:1** | AAA PASS |
| `accent-ember` (indicators/charts) | `#F08A3C` | **6.10:1** | AA PASS |
| `accent-brass` | `#D9B26A` | **7.64:1** | AA PASS |
| `verified` | `#5CC7A5` | **7.38:1** | AA PASS |
| `danger` | `#F2725E` | **5.33:1** | AA PASS |
| `warning` | `#E8B84A` | **8.26:1** | AA PASS |
| `info` (`accent-link` / `tungsten`) | `#9FB4C7` | **7.13:1** | AA PASS |

---

## Light Theme: "Ivory and Bronze"

| Token | Hex | Min Ratio across #F2ECE0 / #EBE3D3 / #FAF6EC / #F5EFE2 / #EDE5D4 | Status |
|---|---|---:|---|
| `text-primary` | `#1B1610` | **14.08:1** | AA PASS |
| `text-secondary` | `#4F4638` | **7.27:1** | AA PASS |
| `text-tertiary` | `#665B4A` | **5.21:1** | AA PASS |
| `btn-primary` surface on `#FAF6EC` | `#1E1813` | **16.28:1** | AAA PASS |
| Primary CTA (`#FAF3E6` on `#1E1813`) | - | **15.92:1** | AAA PASS |
| `accent-bronze` | `#A8470F` | **4.61:1** | AA PASS |
| `accent-bronze-text` | `#8F3A09` | **5.93:1** | AA PASS |
| `accent-brass` | `#735613` | **5.36:1** | AA PASS |
| `verified` | `#1D6B50` | **5.03:1** | AA PASS |
| `danger` | `#B3321F` | **4.85:1** | AA PASS |
| `warning` | `#755407` | **5.44:1** | AA PASS |
| `info` (`accent-link` / `tungsten`) | `#2E5062` | **6.75:1** | AA PASS |

---

## Tinted Status Badge Contrast (Composited over `surface-2`)

| Badge Variant | Dark Ratio | Light Ratio | Status |
|---|---:|---:|---|
| Ember / Bronze | 5.44:1 | 5.60:1 | AA PASS |
| Brass / Gold | 6.44:1 | 5.06:1 | AA PASS |
| Verified | 6.24:1 | 4.73:1 | AA PASS |
| Danger | 5.03:1 | 4.58:1 | AA PASS |
| Warning | 6.88:1 | 5.10:1 | AA PASS |
| Info | 6.07:1 | 6.25:1 | AA PASS |
