/** Top-bar button that cycles the theme: Auto (follow the system) → Light → Dark. */
import { AutoThemeIcon, MoonIcon, SunIcon } from '../icons.tsx';
import { TipButton } from '../Tooltip.tsx';
import { nextTheme, setTheme, THEME_CHOICES, useTheme, type ThemeChoice } from '../theme.ts';

const labelOf = (choice: ThemeChoice) => THEME_CHOICES.find((c) => c.value === choice)!.label;

export function ThemeButton() {
  const theme = useTheme();
  const next = nextTheme(theme);
  const name = theme === 'auto' ? 'Auto (follows your system)' : labelOf(theme);
  return (
    <TipButton
      className="pd-icon-btn"
      label={`Theme: ${name}`}
      hint={`Click to switch to ${labelOf(next).toLowerCase()}${next === 'auto' ? ' (follows your system)' : ''}.`}
      onClick={() => setTheme(next)}
    >
      {theme === 'auto' ? <AutoThemeIcon /> : theme === 'light' ? <SunIcon /> : <MoonIcon />}
    </TipButton>
  );
}

/** The same choice as three radio buttons, for menus (the phone has no room for the top-bar button). */
export function ThemeChoices() {
  const theme = useTheme();
  return (
    <fieldset className="pd-fieldset">
      <legend className="pd-popover-title">Theme</legend>
      <div className="pd-segmented">
        {THEME_CHOICES.map((c) => (
          <label key={c.value} className="pd-seg">
            <input className="visually-hidden" type="radio" name="pd-theme" checked={theme === c.value} onChange={() => setTheme(c.value)} />
            <span>{c.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
