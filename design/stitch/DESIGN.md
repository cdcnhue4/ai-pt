---
name: Sống Khoẻ Studio
colors:
  surface: '#fff8f5'
  surface-dim: '#e0d8d5'
  surface-bright: '#fff8f5'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#faf2ee'
  surface-container: '#f4ece8'
  surface-container-high: '#eee7e3'
  surface-container-highest: '#e9e1dd'
  on-surface: '#1e1b19'
  on-surface-variant: '#3f493f'
  inverse-surface: '#33302d'
  inverse-on-surface: '#f7efeb'
  outline: '#6f7a6e'
  outline-variant: '#becabc'
  surface-tint: '#006d30'
  primary: '#00652c'
  on-primary: '#ffffff'
  primary-container: '#15803d'
  on-primary-container: '#d3ffd5'
  inverse-primary: '#79db8d'
  secondary: '#486554'
  on-secondary: '#ffffff'
  secondary-container: '#caead6'
  on-secondary-container: '#4e6b5a'
  tertiary: '#854600'
  on-tertiary: '#ffffff'
  tertiary-container: '#a95b00'
  on-tertiary-container: '#fff1e9'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#95f8a7'
  primary-fixed-dim: '#79db8d'
  on-primary-fixed: '#00210a'
  on-primary-fixed-variant: '#005323'
  secondary-fixed: '#caead6'
  secondary-fixed-dim: '#afceba'
  on-secondary-fixed: '#042014'
  on-secondary-fixed-variant: '#314d3e'
  tertiary-fixed: '#ffdcc3'
  tertiary-fixed-dim: '#ffb77d'
  on-tertiary-fixed: '#2f1500'
  on-tertiary-fixed-variant: '#6e3900'
  background: '#fff8f5'
  on-background: '#1e1b19'
  surface-variant: '#e9e1dd'
typography:
  headline-xl:
    fontFamily: Geist
    fontSize: 36px
    fontWeight: '600'
    lineHeight: 44px
  headline-xl-mobile:
    fontFamily: Geist
    fontSize: 28px
    fontWeight: '600'
    lineHeight: 36px
  headline-lg:
    fontFamily: Geist
    fontSize: 28px
    fontWeight: '600'
    lineHeight: 36px
  headline-lg-mobile:
    fontFamily: Geist
    fontSize: 22px
    fontWeight: '600'
    lineHeight: 30px
  headline-md:
    fontFamily: Geist
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
  title-md:
    fontFamily: Geist
    fontSize: 16px
    fontWeight: '600'
    lineHeight: 24px
  body-lg:
    fontFamily: Geist
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 26px
  body-md:
    fontFamily: Geist
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 22px
  data-metric:
    fontFamily: Geist
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 32px
  data-metric-sm:
    fontFamily: Geist
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 22px
  label-md:
    fontFamily: Geist
    fontSize: 13px
    fontWeight: '500'
    lineHeight: 18px
  label-sm:
    fontFamily: Geist
    fontSize: 11px
    fontWeight: '500'
    lineHeight: 16px
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1rem
  gutter-tablet: 1.25rem
  gutter-desktop: 1.5rem
  margin: 1rem
  margin-tablet: 1.5rem
  margin-desktop: 2.5rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2rem
---

## Brand & Style

This design system establishes an empathetic, grounded health and nutrition companion tailored for Vietnamese daily life. The design moves away from hyper-aggressive, high-stimulus gym aesthetics and sterile clinical trackers. Instead, it balances high-precision AI guidance with the calm, organic warmth of daily mindful living in Vietnam—reminiscent of fresh morning market produce, natural stone courtyards, and balanced communal meals.

### Core Visual Principles
- **Modern Organic Warmth:** Clean layout structures anchored by earthy neutrals (`#fafaf9` / `#1c1917`) and crisp botanical greens, avoiding artificial saturated neon gradients or generic fitness tropes.
- **Nutritional Legibility:** Data presentation for caloric intake, macronutrients (carb, protein, fat), and set-rep cadences is treated with high editorial clarity—functional, tabular, and uncluttered.
- **Empathetic Guidance:** AI insights are styled as supportive coaching suggestions rather than algorithmic interruptions, utilizing calm container surfaces and distinct visual hierarchy.
- **Honest Materiality:** Tactile soft surfaces, low-contrast structural dividers, and warm culinary amber cues replace flashy decorative artifacts.

## Colors

The palette directly models vitality, wholesome nourishment, and quiet focus. Contrast levels strictly meet or exceed WCAG 2.1 AA (minimum 4.5:1 for body and interaction states).

### Color Mappings & Functional Tokens

#### Light Mode (Default)
- **Canvas (`background`):** `#fafaf9` (Warm stone neutral)
- **Primary Content (`foreground`):** `#1c1917` (Deep slate charcoal)
- **Elevated Surfaces (`card`):** `#ffffff` (Pure white for raised cards and modal sheets)
- **Recessed Areas (`muted`):** `#f5f5f4` (Subtle off-white for track bars, input backgrounds, and chips)
- **Secondary Content (`muted-foreground`):** `#78716c` (Balanced warm gray for captions and secondary meta)
- **Structural Lines (`border`):** `#e7e5e4` (Soft perimeter lines)
- **Primary Action (`primary`):** `#15803d` (Deep herb green for primary CTAs and target indicators)
- **Primary Action Text (`primary-foreground`):** `#ffffff`
- **Soft Interactive Accent (`accent`):** `#dcfce7` (Fresh mint wash for badge highlights and active segments)
- **Accent Text (`accent-foreground`):** `#14532d` (Deep forest green for legibility on top of accent surfaces)
- **Warning/Destructive (`danger`):** `#dc2626` (Direct scarlet for negative thresholds or alert indicators)
- **Warning Wash (`danger-soft`):** `#fef2f2` (Light pinkish-red for alert backdrops)
- **Culinary Highlight Accent (`culinary-bg`):** `#fef3c7` (Subtle warm ochre for meal tags, street food estimates, and AI tips)
- **Culinary Highlight Foreground (`culinary-fg`):** `#d97706` (Crisp amber for culinary text and active states)

#### Dark Mode
- **Canvas (`background`):** `#0c0a09`
- **Primary Content (`foreground`):** `#f5f5f4`
- **Elevated Surfaces (`card`):** `#1c1917`
- **Recessed Areas (`muted`):** `#292524`
- **Secondary Content (`muted-foreground`):** `#a8a29e`
- **Structural Lines (`border`):** `#3a3532`
- **Primary Action (`primary`):** `#4ade80`
- **Primary Action Text (`primary-foreground`):** `#052e16`
- **Soft Interactive Accent (`accent`):** `#14532d`
- **Accent Text (`accent-foreground`):** `#dcfce7`
- **Warning/Destructive (`danger`):** `#f87171`
- **Warning Wash (`danger-soft`):** `#450a0a`
- **Culinary Highlight Accent (`culinary-bg`):** `#78350f`
- **Culinary Highlight Foreground (`culinary-fg`):** `#fde68a`

## Typography

The type system is powered exclusively by the `Geist` font family. Its engineered geometry provides clinical clarity for numeric health data (macros, calories, set tracking, pacing) while preserving high readability for diacritics in Vietnamese text across all weights.

### Typographic Rules
- **Vietnamese Diacritic Harmony:** Line heights are maintained with ample breathing space (minimum 1.45x-1.6x for body copy) to avoid overlapping marks like `ấ`, `ể`, `ặ`, and `ỗ`.
- **Tabular Numerals (`font-variant-numeric: tabular-nums`):** Mandatory for caloric counters, grams of macronutrients, countdown timers, and progressive workout logs to prevent layout jitter.
- **Tracking:** Headlines use slightly tighter tracking (`-0.02em`) for a solid, confident stance. Small badges, nutritional labels, and captions use neutral or slight positive tracking (`+0.01em`) to retain legibility at small sizes.

## Layout & Spacing

Layout execution relies on an intentional mobile-first responsive grid that optimizes for single-hand touch operation during workouts and meal logging, while expanding cleanly into multi-panel dashboard layouts on desktop screens.

### Grid & Breakpoints
- **Mobile (< 640px):** 4-column fluid layout, `margin: 1rem`, `gutter: 1rem`. Bottom-anchored navigation and floating action triggers.
- **Tablet (640px – 1024px):** 8-column layout, `margin: 1.5rem`, `gutter: 1.25rem`. Two-column split for meal logging and daily workout overview.
- **Desktop (> 1024px):** 12-column fixed/fluid hybrid with maximum readable content width of `1200px`, `margin: 2.5rem`, `gutter: 1.5rem`.

### Ergonomics & Spacing Rhythm
- **Touch Targets:** All clickable interactive areas (icon buttons, tab triggers, quick-add meal buttons) must maintain an explicit bounding box of at least `44px × 44px`.
- **Card Padding:** Standard card interior padding is fixed at `space-md` (`1rem` / 16px) on mobile, stepping up to `space-lg` (`1.5rem` / 24px) for hero metrics and dashboard summaries.

## Elevation & Depth

Visual hierarchy uses clean surfaces and subtle boundaries rather than heavy drop shadows. The design emphasizes natural flat surfaces, relying on delicate borders and quiet ambient occlusion to reflect physical cards lying on a clean table.

### Layering Hierarchy
- **Canvas Base (Level 0):** Background surface (`#fafaf9` / `#0c0a09`) serving as the structural backdrop.
- **Card Surfaces (Level 1):** Main content cards (`#ffffff` / `#1c1917`) paired with a crisp border outline (`1px solid #e7e5e4` / `#3a3532`). Uses a soft ambient shadow: `0 1px 3px 0 rgba(28, 25, 23, 0.04), 0 1px 2px -1px rgba(28, 25, 23, 0.02)`.
- **Interactive Floating Panels & Popovers (Level 2):** Bottom drawers, dropdown selection menus, and modal dialogs. Rendered with an ambient diffused shadow: `0 10px 15px -3px rgba(28, 25, 23, 0.08), 0 4px 6px -4px rgba(28, 25, 23, 0.03)` with standard borders.
- **Recessed Containers (Inset):** Macro progress trackers, caloric bar troughs, and text inputs utilize the muted surface (`#f5f5f4` / `#292524`) with an inset border without drop shadow, keeping the interface light and unencumbered.

## Shapes

The geometric signature uses friendly, modern rounded elements that soften technical data while remaining systematic and disciplined.

### Radius Scale
- **Cards & Data Modules:** `rounded-2xl` (`16px`) for primary nutritional summary cards, AI meal critique containers, and workout exercise blocks.
- **Action Buttons & Form Inputs:** `rounded-xl` (`12px`) for primary CTAs, text inputs, search fields, and timer controllers.
- **Tags, Chips & Indicators:** Dynamic rounding from `rounded-lg` (`8px`) for macro nutrient tags up to full pill form (`9999px`) for filter pills, active routine states, and status badges.

## Components

### Iconography Rules
- **No Icon Fonts or Packages:** Use inline, hand-crafted SVG elements only.
- **No Emojis as UI Icons:** Avoid decorative emojis for nutritional markers or UI controls.
- **Stroke Architecture:** All icons use clean vector paths (`stroke-width: 1.75px` or `2px`, `stroke-linecap: round`, `stroke-linejoin: round`, `fill: none`).
- **Standard Frame Size:** 20px or 24px square bounding frames placed within minimum 44px tap targets.

---

### Buttons
- **Primary Button:** Background `primary`, text `primary-foreground`. Height `44px` to `48px`, border radius `12px` (`rounded-xl`), font weight `600`. Subtle hover shift in brightness.
- **Secondary/Muted Button:** Background `muted`, text `foreground`, border `1px solid border`. Radius `12px`.
- **Accent Button:** Background `accent`, text `accent-foreground`. Ideal for quick logging actions ("+ Thêm món").
- **Disabled State:** Opacity `0.45`, pointer events disabled.

---

### Chips & Badges
- **Nutrient Indicator Chips:** Compact height (`28px`), radius `8px` to `9999px`, padding `0 10px`.
  - *Protein/Standard:* Background `accent`, text `accent-foreground`.
  - *Culinary Warmth / Street Food Estimate:* Background `culinary-bg`, text `culinary-fg`, border `1px solid rgba(217, 119, 6, 0.2)`.
  - *Calorie Limit / Alert:* Background `danger-soft`, text `danger`.
- **Filter Chips:** Pill-shaped (`rounded-full`), toggle between muted background and primary background with smooth transitions.

---

### Form Inputs & Food Loggers
- **Text Inputs:** Height `44px`, background `card`, border `1px solid border`, radius `12px`, padding `0 14px`. Focus indicator uses a clean 2px ring in `primary` with no harsh glow.
- **Search & Quick-Log Field:** Includes inline SVG search icon, placeholder text in `muted-foreground`, and clear numeric formatting for portion sizing.

---

### Checkboxes & Workout Radios
- **Checkboxes (Exercise Completion):** Size `24px × 24px`, radius `6px`. Unchecked state uses `border` outline with `card` background; checked state fills with `primary` displaying a crisp inline white SVG checkmark.
- **Touch Target:** The clickable area must span at least `44px × 44px` around the 24px control.

---

### Cards & Nutrition Modules
- **Macro Distribution Card:** Clean `card` background, `1px solid border`, radius `16px`, padding `16px`. Tabular typography for protein, fat, and carbohydrates. Linear progress tracks use `muted` for the trough and `primary` / `culinary-fg` for the filled bars.
- **AI PT Recommendation Card:** Elevated on `card` with a subtle left accent border (`3px solid primary`) or an enclosed soft container using `accent` tinting to clearly communicate supportive advice.

---

### Lists & Meal Timeline
- **Meal List Item:** Split row layout with food title, portion size in `muted-foreground`, and numeric calories styled in `Geist` tabular bold. Separators use `border` lines (`1px solid border`). Minimum item height of `56px` to ensure effortless mobile scrolling and tapping.