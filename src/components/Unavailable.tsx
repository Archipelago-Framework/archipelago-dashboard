import Icon from './Icon.tsx';

export default function Unavailable({ onRetry }: { onRetry?: () => void }) {
  return (
    <span className="unavailable" role="status">
      <span className="unavailable-label">
        <Icon name="cloudOff" size={14} />
        Currently Unavailable
      </span>
      {onRetry && (
        <button type="button" className="unavailable-retry" onClick={onRetry}>
          Try again
        </button>
      )}
    </span>
  );
}
