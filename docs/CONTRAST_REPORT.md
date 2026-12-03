# WCAG 2.1 AA Contrast Report (Six Switchable Palettes: A-F)

Measured computationally using W3C WCAG 2.1 relative luminance (`L = 0.2126 R + 0.7152 G + 0.0722 B`).
Target thresholds: **4.50:1** minimum for normal body/label text, **3.00:1** minimum for large display headings (`>= 24px` or `>= 18.66px` bold) and non-text UI boundaries.

---

## Palette A (Default): "Midnight and Champagne"

### Baseline Adjustments
- **Dark `text-tertiary`**: `#6F7D96` (`3.74:1` on `surface-3`) adjusted to `#8694AD` (`>= 5.08:1` AA PASS across all 4 dark surfaces).
- **Light `text-tertiary`**: `#637089` (`4.15:1` on `surface-3`) adjusted to `#56637A` (`>= 5.04:1` AA PASS).
- **Light `accent-link`**: `#1F6FA8` (`4.48:1` on `surface-3`) adjusted to `#195F91` (`>= 5.65:1` AA PASS).
- **Light `accent-verified`**: `#16795B` (`4.45:1` on `surface-3`) adjusted to `#12694E` (`>= 5.53:1` AA PASS).
- **Light `accent-brass` / `warning`**: `#8A5C0C` / `#8A5300` deepened on text/chips to `#7A5008` / `#7A4800` (`>= 5.51:1` over soft badge tints).

### Palette A — Dark ("Midnight and Champagne")
| Token | Hex | bg (#070A11) | s1 (#0D121C) | s2 (#131A27) | s3 (#1B2434) | Min Ratio | Status |
|---|---|---:|---:|---:|---:|---:|---|
| `text-primary` | `#EAF0FA` | 17.30:1 | 16.37:1 | 15.23:1 | 13.60:1 | **13.60:1** | AA PASS |
| `text-secondary` | `#A9B5CA` | 9.57:1 | 9.06:1 | 8.42:1 | 7.53:1 | **7.53:1** | AA PASS |
| `text-tertiary` | `#8694AD` | 6.46:1 | 6.12:1 | 5.69:1 | 5.08:1 | **5.08:1** | AA PASS |
| `accent-primary` | `#E5C27A` | 11.63:1 | 11.00:1 | 10.23:1 | 9.14:1 | **9.14:1** | AA PASS |
| `accent-link` | `#66C4E6` | 10.00:1 | 9.46:1 | 8.80:1 | 7.86:1 | **7.86:1** | AA PASS |
| `verified` | `#4FD1A1` | 10.34:1 | 9.79:1 | 9.10:1 | 8.13:1 | **8.13:1** | AA PASS |
| `danger` | `#FF6B75` | 7.18:1 | 6.79:1 | 6.32:1 | 5.64:1 | **5.64:1** | AA PASS |
| `warning` | `#FFA94D` | 10.40:1 | 9.85:1 | 9.16:1 | 8.18:1 | **8.18:1** | AA PASS |
| `info` | `#7FB0E6` | 8.73:1 | 8.26:1 | 7.68:1 | 6.86:1 | **6.86:1** | AA PASS |
| Primary CTA (`#15110A` on `#E5C27A`) | - | - | - | - | - | **11.04:1** | AAA PASS |

### Palette A — Light (Pearl & Navy)
| Token | Hex | bg (#F3F2EE) | s1 (#FBFAF8) | s2 (#F6F5F1) | s3 (#ECEAE4) | Min Ratio | Status |
|---|---|---:|---:|---:|---:|---:|---|
| `text-primary` | `#0E1626` | 16.14:1 | 17.33:1 | 16.57:1 | 15.03:1 | **15.03:1** | AA PASS |
| `text-secondary` | `#3F4B63` | 7.82:1 | 8.40:1 | 8.03:1 | 7.28:1 | **7.28:1** | AA PASS |
| `text-tertiary` | `#56637A` | 5.42:1 | 5.82:1 | 5.56:1 | 5.04:1 | **5.04:1** | AA PASS |
| `accent-primary` | `#12203D` | 14.42:1 | 15.49:1 | 14.81:1 | 13.43:1 | **13.43:1** | AA PASS |
| `accent-gold` | `#7A5008` | 6.29:1 | 6.76:1 | 6.46:1 | 5.86:1 | **5.86:1** | AA PASS |
| `accent-link` | `#195F91` | 6.07:1 | 6.52:1 | 6.24:1 | 5.65:1 | **5.65:1** | AA PASS |
| `verified` | `#12694E` | 5.94:1 | 6.38:1 | 6.10:1 | 5.53:1 | **5.53:1** | AA PASS |
| `danger` | `#B3303B` | 5.51:1 | 5.92:1 | 5.66:1 | 5.13:1 | **5.13:1** | AA PASS |
| `warning` | `#7A4800` | 6.81:1 | 7.31:1 | 6.99:1 | 6.34:1 | **6.34:1** | AA PASS |
| `info` | `#1F5F8B` | 6.11:1 | 6.56:1 | 6.27:1 | 5.69:1 | **5.69:1** | AA PASS |
| Primary CTA (`#F4E3B8` on `#12203D`) | - | - | - | - | - | **12.72:1** | AAA PASS |

---

## Palette B: "Deep Emerald and Brass"

### Baseline Adjustments
- **Dark `text-tertiary`**: `#6B847A` (`3.73:1` on `surface-3`) adjusted to `#849E93` (`>= 5.23:1` AA PASS).
- **Dark `danger`**: `#FF6F61` lightened cleanly to `#FF7F73` (`>= 6.12:1` on surfaces, `5.91:1` over danger badge tint).
- **Light `text-tertiary`**: `#5F746B` (`4.14:1` on `surface-3`) adjusted to `#51655D` (`>= 5.16:1` AA PASS).
- **Light `brass` / `warning`**: Adjusted to `#6E510F` / `#784700` (`>= 5.83:1` on badge tints & `#E7EBE3`).

### Palette B — Dark
| Token | Hex | bg (#060D0B) | s1 (#0B1512) | s2 (#111E1A) | s3 (#182A24) | Min Ratio | Status |
|---|---|---:|---:|---:|---:|---:|---|
| `text-primary` | `#E8F4EE` | 17.39:1 | 16.46:1 | 15.20:1 | 13.33:1 | **13.33:1** | AA PASS |
| `text-secondary` | `#A3BBB1` | 9.63:1 | 9.11:1 | 8.41:1 | 7.38:1 | **7.38:1** | AA PASS |
| `text-tertiary` | `#849E93` | 6.82:1 | 6.45:1 | 5.96:1 | 5.23:1 | **5.23:1** | AA PASS |
| `accent-primary` | `#3CCB9B` | 9.54:1 | 9.03:1 | 8.34:1 | 7.31:1 | **7.31:1** | AA PASS |
| `accent-brass` | `#D9B76C` | 10.22:1 | 9.68:1 | 8.93:1 | 7.84:1 | **7.84:1** | AA PASS |
| `danger` | `#FF7F73` | 7.98:1 | 7.55:1 | 6.97:1 | 6.12:1 | **6.12:1** | AA PASS |
| `warning` | `#F2B84B` | 10.96:1 | 10.38:1 | 9.58:1 | 8.41:1 | **8.41:1** | AA PASS |
| `info` | `#7DB7D9` | 9.01:1 | 8.54:1 | 7.88:1 | 6.91:1 | **6.91:1** | AA PASS |
| Primary CTA (`#04130E` on `#3CCB9B`) | - | - | - | - | - | **9.24:1** | AAA PASS |

### Palette B — Light
| Token | Hex | bg (#F1F3EE) | s1 (#FAFBF8) | s2 (#F5F7F2) | s3 (#E7EBE3) | Min Ratio | Status |
|---|---|---:|---:|---:|---:|---:|---|
| `text-primary` | `#0B1F19` | 15.35:1 | 16.52:1 | 15.90:1 | 14.20:1 | **14.20:1** | AA PASS |
| `text-secondary` | `#3B4F47` | 7.85:1 | 8.44:1 | 8.13:1 | 7.26:1 | **7.26:1** | AA PASS |
| `text-tertiary` | `#51655D` | 5.58:1 | 6.00:1 | 5.78:1 | 5.16:1 | **5.16:1** | AA PASS |
| `accent-primary` | `#0B5A44` | 7.34:1 | 7.90:1 | 7.60:1 | 6.79:1 | **6.79:1** | AA PASS |
| `accent-brass` | `#6E510F` | 6.60:1 | 7.10:1 | 6.84:1 | 6.11:1 | **6.11:1** | AA PASS |
| `verified` | `#0B6B50` | 5.81:1 | 6.25:1 | 6.02:1 | 5.38:1 | **5.38:1** | AA PASS |
| `danger` | `#A83232` | 5.93:1 | 6.38:1 | 6.15:1 | 5.49:1 | **5.49:1** | AA PASS |
| `warning` | `#784700` | 6.96:1 | 7.49:1 | 7.21:1 | 6.44:1 | **6.44:1** | AA PASS |
| `info` | `#285F80` | 6.18:1 | 6.65:1 | 6.41:1 | 5.72:1 | **5.72:1** | AA PASS |
| Primary CTA (`#F2F7F4` on `#0B5A44`) | - | - | - | - | - | **7.57:1** | AAA PASS |

---

## Palette C: "Graphite and Ember" (Foundry Deep & Ivory and Bronze)

### Palette C — Dark
| Token | Hex | Min Ratio across #0B0D10 / #12161B / #181D23 / #20262E | Status |
|---|---|---:|---|
| `text-primary` | `#F1E9DA` | **12.63:1** | AA PASS |
| `text-secondary` | `#B3AA99` | **6.62:1** | AA PASS |
| `text-tertiary` | `#968E7E` | **4.69:1** | AA PASS |
| `accent-ember` | `#F08A3C` | **6.10:1** | AA PASS |
| `accent-brass` | `#D9B26A` | **7.64:1** | AA PASS |
| `verified` | `#5CC7A5` | **7.38:1** | AA PASS |
| `danger` | `#F2725E` | **5.33:1** | AA PASS |
| `warning` | `#E8B84A` | **8.26:1** | AA PASS |
| `info` | `#9FB4C7` | **7.13:1** | AA PASS |
| Primary CTA (`#0B0D10` on `#F08A3C`) | - | **7.79:1** | AAA PASS |

### Palette C — Light
| Token | Hex | Min Ratio across #F2ECE0 / #EBE3D3 / #FAF6EC / #F5EFE2 / #EDE5D4 | Status |
|---|---|---:|---|
| `text-primary` | `#1B1610` | **14.08:1** | AA PASS |
| `text-secondary` | `#4F4638` | **7.27:1** | AA PASS |
| `text-tertiary` | `#665B4A` | **5.21:1** | AA PASS |
| `accent-bronze` | `#A8470F` | **4.61:1** | AA PASS |
| `accent-bronze-text` | `#8F3A09` | **5.93:1** | AA PASS |
| `accent-brass` | `#735613` | **5.36:1** | AA PASS |
| `verified` | `#1D6B50` | **5.03:1** | AA PASS |
| `danger` | `#B3321F` | **4.85:1** | AA PASS |
| `warning` | `#755407` | **5.44:1** | AA PASS |
| `info` | `#2E5062` | **6.75:1** | AA PASS |
| Primary CTA (`#FFF8EE` on `#A8470F`) | - | **5.57:1** | AA PASS |

---

## Palette D: "Nordic Steel and Cobalt" (Cool Steel Dark & Glacier Slate Light)

### Palette D - Dark
| Token | Hex | Min Ratio across #090D12 / #0F151D / #161E29 / #1E2836 | Status |
|---|---|---:|---|
| `text-primary` | `#EDF2F8` | **13.21:1** | AA PASS |
| `text-secondary` | `#A5B4C8` | **7.06:1** | AA PASS |
| `text-tertiary` | `#8799B0` | **5.11:1** | AA PASS |
| `accent-primary` | `#58ACFF` | **6.20:1** | AA PASS |
| `accent-link` | `#5CD6D0` | **8.49:1** | AA PASS |
| `accent-brass` | `#E6A962` | **7.24:1** | AA PASS |
| `verified` | `#49D19E` | **7.72:1** | AA PASS |
| `danger` | `#FF7575` | **5.70:1** | AA PASS |
| `warning` | `#F4B740` | **8.28:1** | AA PASS |
| `info` | `#7CC0FF` | **7.68:1** | AA PASS |
| Primary CTA (`#08131E` on `#58ACFF`) | - | **7.81:1** | AAA PASS |

### Palette D - Light
| Token | Hex | Min Ratio across #EEF2F6 / #F8FAFC / #F2F5F9 / #E5EAF0 | Status |
|---|---|---:|---|
| `text-primary` | `#0F1C2E` | **14.16:1** | AA PASS |
| `text-secondary` | `#3D4E66` | **7.00:1** | AA PASS |
| `text-tertiary` | `#4D5F77` | **5.39:1** | AA PASS |
| `accent-primary` | `#1455A6` | **6.03:1** | AA PASS |
| `accent-link` | `#0F6470` | **5.64:1** | AA PASS |
| `accent-brass` | `#7C4B09` | **6.05:1** | AA PASS |
| `verified` | `#0E684B` | **5.60:1** | AA PASS |
| `danger` | `#B02C2C` | **5.35:1** | AA PASS |
| `warning` | `#784700` | **6.43:1** | AA PASS |
| `info` | `#1455A6` | **6.03:1** | AA PASS |
| Primary CTA (`#F4F8FC` on `#1455A6`) | - | **6.83:1** | AA PASS |

---

## Palette E: "Obsidian and Terracotta" (Warm Espresso Dark & Sandstone Light)

### Palette E - Dark
| Token | Hex | Min Ratio across #0D0A0A / #151110 / #1D1716 / #27201E | Status |
|---|---|---:|---|
| `text-primary` | `#F6ECE8` | **13.79:1** | AA PASS |
| `text-secondary` | `#C0AFA9` | **7.58:1** | AA PASS |
| `text-tertiary` | `#9B8A84` | **4.85:1** | AA PASS |
| `accent-primary` | `#F0785B` | **5.75:1** | AA PASS |
| `accent-link` | `#DFB56B` | **8.36:1** | AA PASS |
| `verified` | `#5AC89F` | **7.77:1** | AA PASS |
| `danger` | `#FF787D` | **6.28:1** | AA PASS |
| `warning` | `#F0B44B` | **8.64:1** | AA PASS |
| `info` | `#8CBAD0` | **7.66:1** | AA PASS |
| Primary CTA (`#140907` on `#F0785B`) | - | **7.04:1** | AAA PASS |

### Palette E - Light
| Token | Hex | Min Ratio across #F4F0ED / #FAF8F6 / #F5F1EE / #EAE3DE | Status |
|---|---|---:|---|
| `text-primary` | `#241410` | **13.99:1** | AA PASS |
| `text-secondary` | `#59423B` | **7.30:1** | AA PASS |
| `text-tertiary` | `#685049` | **5.84:1** | AA PASS |
| `accent-primary` | `#A62C1E` | **5.51:1** | AA PASS |
| `accent-link` | `#1F556E` | **6.40:1** | AA PASS |
| `accent-brass` | `#784C0E` | **5.83:1** | AA PASS |
| `verified` | `#14664B` | **5.46:1** | AA PASS |
| `danger` | `#A62626` | **5.65:1** | AA PASS |
| `warning` | `#784700` | **6.13:1** | AA PASS |
| `info` | `#1F556E` | **6.40:1** | AA PASS |
| Primary CTA (`#FBF7F4` on `#A62C1E`) | - | **6.57:1** | AA PASS |

---

## Palette F: "Charcoal and Olive Gold" (Sage Charcoal Dark & Parchment Moss Light)

### Palette F - Dark
| Token | Hex | Min Ratio across #0B0C0A / #121411 / #1A1D18 / #232721 | Status |
|---|---|---:|---|
| `text-primary` | `#EEF0E6` | **13.18:1** | AA PASS |
| `text-secondary` | `#B1B6A4` | **7.30:1** | AA PASS |
| `text-tertiary` | `#8F9682` | **4.95:1** | AA PASS |
| `accent-primary` | `#E0BE63` | **8.47:1** | AA PASS |
| `accent-link` | `#88C98F` | **7.80:1** | AA PASS |
| `accent-brass` | `#D6B05A` | **7.38:1** | AA PASS |
| `verified` | `#68CE8A` | **7.79:1** | AA PASS |
| `danger` | `#F57A6E` | **5.70:1** | AA PASS |
| `warning` | `#EBB44A` | **8.07:1** | AA PASS |
| `info` | `#89B4C9` | **6.82:1** | AA PASS |
| Primary CTA (`#131209` on `#E0BE63`) | - | **10.48:1** | AAA PASS |

### Palette F - Light
| Token | Hex | Min Ratio across #F2F2EC / #FAF9F5 / #F4F4ED / #E8E8DE | Status |
|---|---|---:|---|
| `text-primary` | `#1A1E14` | **13.74:1** | AA PASS |
| `text-secondary` | `#48503D` | **6.84:1** | AA PASS |
| `text-tertiary` | `#565F4A` | **5.44:1** | AA PASS |
| `accent-primary` | `#3A5422` | **6.89:1** | AA PASS |
| `accent-link` | `#1D5E66` | **5.99:1** | AA PASS |
| `accent-brass` | `#735208` | **5.79:1** | AA PASS |
| `verified` | `#166641` | **5.66:1** | AA PASS |
| `danger` | `#A82E28` | **5.52:1** | AA PASS |
| `warning` | `#754B03` | **6.16:1** | AA PASS |
| `info` | `#25586E` | **6.31:1** | AA PASS |
| Primary CTA (`#F7F8F2` on `#3A5422`) | - | **7.96:1** | AAA PASS |

---

## Tinted Status Badge Contrast (Composited over `surface-2`)

| Badge Variant | Palette A (Dark / Light) | Palette B (Dark / Light) | Palette C (Dark / Light) | Palette D (Dark / Light) | Palette E (Dark / Light) | Palette F (Dark / Light) | Status |
|---|---:|---:|---:|---:|---:|---:|---|
| Primary / Accent | 7.57:1 / 12.21:1 | 6.38:1 / 6.40:1 | 5.44:1 / 5.60:1 | 5.46:1 / 5.64:1 | 5.16:1 / 5.24:1 | 7.05:1 / 6.50:1 | AA PASS |
| Brass / Gold | 6.66:1 / 5.51:1 | 6.79:1 / 5.83:1 | 6.44:1 / 5.06:1 | 6.26:1 / 5.69:1 | 6.98:1 / 5.60:1 | 6.31:1 / 5.51:1 | AA PASS |
| Verified | 6.88:1 / 5.12:1 | 6.38:1 / 5.05:1 | 6.24:1 / 4.73:1 | 6.56:1 / 5.27:1 | 6.66:1 / 5.25:1 | 6.61:1 / 5.37:1 | AA PASS |
| Danger | 5.83:1 / 5.44:1 | 5.91:1 / 5.18:1 | 5.03:1 / 4.58:1 | 5.31:1 / 5.07:1 | 5.66:1 / 5.44:1 | 5.25:1 / 5.27:1 | AA PASS |
| Warning | 7.01:1 / 5.92:1 | 7.16:1 / 6.07:1 | 6.88:1 / 5.10:1 | 7.00:1 / 6.01:1 | 7.19:1 / 5.87:1 | 6.80:1 / 5.83:1 | AA PASS |
| Info | 5.96:1 / 5.23:1 | 6.08:1 / 5.39:1 | 6.07:1 / 6.25:1 | 6.49:1 / 5.64:1 | 6.52:1 / 6.12:1 | 5.90:1 / 5.97:1 | AA PASS |
