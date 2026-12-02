import MorphIcon, { PAUSE, PLAY } from './MorphIcon.tsx';

export default function TourControls({
  tour,
  startLabel,
  startTitle,
  disabled,
  onToggle,
  onPause,
}: {
  tour: { paused: boolean; progress: number } | null;
  startLabel: string;
  startTitle: string;
  disabled?: boolean;
  onToggle: () => void;
  onPause: () => void;
}) {
  return (
    <div className="network-tour-controls">
      <button
        className={`button network-tour${tour ? ' network-tour-on' : ''}`}
        onClick={tour ? onPause : onToggle}
        title={tour ? (tour.paused ? 'Continue the tour' : 'Pause the tour') : startTitle}
        disabled={disabled && !tour}
      >
        <span className="network-tour-progress" style={{ transform: `scaleX(${tour?.progress ?? 0})` }} />
        <MorphIcon from={PLAY} to={PAUSE} on={!!tour && !tour.paused} />
        <span key={tour ? (tour.paused ? 'resume' : 'pause') : 'tour'} className="network-tour-label">
          {tour ? (tour.paused ? 'Resume tour' : 'Pause tour') : startLabel}
        </span>
      </button>
      {tour && (
        <button className="button network-tour-stop" onClick={onToggle} aria-label="Stop tour" title="Stop tour">
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <rect x="4" y="4" width="6" height="6" fill="currentColor" />
          </svg>
        </button>
      )}
    </div>
  );
}
