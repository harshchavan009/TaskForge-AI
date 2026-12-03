# WCAG 2.1 AA Contrast Report (Design System V3)

Measured computationally using W3C WCAG 2.1 relative luminance (`L = 0.2126 R + 0.7152 G + 0.0722 B`).
Target thresholds: **4.50:1** for body/small text (`<= 18px`), **3.00:1** for large text (`>= 24px` or `>= 18.66px` bold) and UI boundaries.

## Adjustments Made from Baseline Spec
- **Dark `text-tertiary`:** Adjusted `#7E7768` -> `#968E7E` (`3.43:1` on `surface-3` raised to `4.69:1` AA pass).
- **Dark `danger`:** Adjusted `#F0644F` -> `#F2725E` with `12%` soft tint (`4.49:1` composited danger badge raised to `4.73:1` AA pass).
- **Light `accent-brass`:** Adjusted `#8A6A1E` -> `#735613` (`3.96:1` on `#EBE3D3` raised to `5.36:1` AA pass across all Ivory surfaces).
- **Light `warning`:** Adjusted `#8F6A0B` -> `#755407` (`3.89:1` on `#EBE3D3` raised to `5.44:1` AA pass).
- **Light `accent-ember-text` on soft badge tints:** Uses `#8F3A09` (`5.52:1+` on `ember-soft`) while filled primary buttons use `#A8470F` (`5.57:1` with `#FFF8EE`).

## 1. Dark Theme: Foundry Deep

| Foreground Token | Hex | bg-base (#0B0D10) | surface-1 (#12161B) | surface-2 (#181D23) | surface-3 (#20262E) | Min Ratio | WCAG Status |
|---|---|---:|---:|---:|---:|---:|---|
| text-primary | `#F1E9DA` | 16.13:1 | 15.05:1 | 14.05:1 | 12.63:1 | **12.63:1** | AA PASS |
| text-secondary | `#B3AA99` | 8.46:1 | 7.89:1 | 7.37:1 | 6.62:1 | **6.62:1** | AA PASS |
| text-tertiary (adjusted) | `#968E7E` | 5.99:1 | 5.59:1 | 5.22:1 | 4.69:1 | **4.69:1** | AA PASS |
| accent-ember | `#F08A3C` | 7.79:1 | 7.27:1 | 6.79:1 | 6.10:1 | **6.10:1** | AA PASS |
| accent-brass | `#D9B26A` | 9.75:1 | 9.10:1 | 8.50:1 | 7.64:1 | **7.64:1** | AA PASS |
| accent-verified | `#5CC7A5` | 9.42:1 | 8.79:1 | 8.21:1 | 7.38:1 | **7.38:1** | AA PASS |
| danger (adjusted) | `#F2725E` | 6.80:1 | 6.35:1 | 5.93:1 | 5.33:1 | **5.33:1** | AA PASS |
| warning | `#E8B84A` | 10.55:1 | 9.85:1 | 9.19:1 | 8.26:1 | **8.26:1** | AA PASS |
| info-tungsten | `#9FB4C7` | 9.11:1 | 8.50:1 | 7.93:1 | 7.13:1 | **7.13:1** | AA PASS |
| button primary label on Ember | `#0B0D10` on `#F08A3C` | - | - | - | - | **7.79:1** | AA/AAA PASS |

## 2. Light Theme: Ivory and Bronze

| Foreground Token | Hex | bg-base (#F2ECE0) | bg-end (#EBE3D3) | surface-1 (#FAF6EC) | surface-2 (#F5EFE2) | surface-3 (#EDE5D4) | Min Ratio | WCAG Status |
|---|---|---:|---:|---:|---:|---:|---:|---|
| text-primary | `#1B1610` | 15.27:1 | 14.08:1 | 16.65:1 | 15.68:1 | 14.34:1 | **14.08:1** | AA PASS |
| text-secondary | `#4F4638` | 7.88:1 | 7.27:1 | 8.59:1 | 8.09:1 | 7.40:1 | **7.27:1** | AA PASS |
| text-tertiary (adjusted) | `#665B4A` | 5.65:1 | 5.21:1 | 6.16:1 | 5.80:1 | 5.30:1 | **5.21:1** | AA PASS |
| accent-bronze | `#A8470F` | 5.00:1 | 4.61:1 | 5.45:1 | 5.13:1 | 4.69:1 | **4.61:1** | AA PASS |
| accent-bronze-text (adjusted) | `#8F3A09` | 6.43:1 | 5.93:1 | 7.01:1 | 6.60:1 | 6.03:1 | **5.93:1** | AA PASS |
| accent-brass (adjusted) | `#735613` | 5.82:1 | 5.36:1 | 6.34:1 | 5.97:1 | 5.46:1 | **5.36:1** | AA PASS |
| accent-verified | `#1D6B50` | 5.46:1 | 5.03:1 | 5.95:1 | 5.60:1 | 5.12:1 | **5.03:1** | AA PASS |
| danger | `#B3321F` | 5.26:1 | 4.85:1 | 5.74:1 | 5.40:1 | 4.94:1 | **4.85:1** | AA PASS |
| warning (adjusted) | `#755407` | 5.90:1 | 5.44:1 | 6.43:1 | 6.05:1 | 5.54:1 | **5.44:1** | AA PASS |
| info-slate | `#2E5062` | 7.32:1 | 6.75:1 | 7.97:1 | 7.51:1 | 6.87:1 | **6.75:1** | AA PASS |
| button primary label on Bronze | `#FFF8EE` on `#A8470F` | - | - | - | - | - | **5.57:1** | AA PASS |
| button hover label on Bronze | `#FFF8EE` on `#8F3A09` | - | - | - | - | - | **7.17:1** | AAA PASS |

## 3. Tinted Status Badge Contrast (Composited over `surface-2`)

| Badge Variant | Dark Ratio | Light Ratio | WCAG Status |
|---|---:|---:|---|
| `ember` | 5.44:1 | 5.60:1 | AA PASS |
| `brass` | 6.44:1 | 5.06:1 | AA PASS |
| `verified` | 6.24:1 | 4.73:1 | AA PASS |
| `danger` | 5.03:1 | 4.58:1 | AA PASS |
| `warning` | 6.88:1 | 5.10:1 | AA PASS |
| `info` | 6.07:1 | 6.25:1 | AA PASS |
