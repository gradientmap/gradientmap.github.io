/** Quality badge (Full or Simple) that opens the quality choice, the speed test and, on phones, the theme. */
import { qualityLimits } from '../../core/render/quality.ts';
import { Popover } from '../Popover.tsx';
import type { QualityState } from '../quality.ts';
import { ThemeChoices } from './ThemeButton.tsx';

const NAME = { full: 'Full', simple: 'Simple' } as const;

export function QualityBadge({ quality, compact }: { quality: QualityState; compact: boolean }) {
  const { record, level, testing } = quality;
  const text =
    testing && !record ? (
      'Testing…'
    ) : (
      <>
        {NAME[level]}
        {!compact && <span className="pd-badge-long"> quality</span>}
      </>
    );
  const choice = record?.override ?? 'auto';
  const options = [
    { value: 'auto', label: `Automatic${record ? ` (${NAME[record.measured]})` : ''}` },
    { value: 'simple', label: 'Simple' },
    { value: 'full', label: 'Full' },
  ];

  return (
    <Popover
      title="Quality and display"
      buttonClassName="pd-badge"
      buttonLabel={`Quality: ${testing && !record ? 'testing speed' : NAME[level]}. Change`}
      button={
        <>
          <span className={`pd-dot pd-dot--${level}`} aria-hidden="true" />
          {text}
        </>
      }
    >
      {() => (
        <div className="pd-popover-body">
          <fieldset className="pd-fieldset">
            <legend className="pd-popover-title">Quality</legend>
            <div className="pd-radio-list">
              {options.map((o) => (
                <label key={o.value} className="pd-radio">
                  <input
                    type="radio"
                    name="pd-quality"
                    checked={choice === o.value}
                    disabled={!record}
                    onChange={() => quality.override(o.value === 'auto' ? null : (o.value as 'simple' | 'full'))}
                  />
                  {o.label}
                </label>
              ))}
            </div>
          </fieldset>
          <p className="pd-small pd-quiet">
            Simple draws a lighter preview and exports up to {qualityLimits('simple').maxExportSide} px. Full exports up to{' '}
            {qualityLimits('full').maxExportSide} px. The layout is the same in both.
          </p>
          <div className="pd-popover-row">
            <button type="button" className="pd-btn" onClick={() => void quality.retest()} disabled={testing}>
              {testing ? 'Testing speed…' : 'Test speed again'}
            </button>
            {record && <span className="pd-small pd-quiet">Speed score {record.score}</span>}
          </div>
          {compact && <ThemeChoices />}
        </div>
      )}
    </Popover>
  );
}
