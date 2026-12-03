import Icon from '@/components/Icon.tsx';
import { vars } from '@/style.ts';

const MIN = 0.5;
const MAX = 2;

export default function NodeSize({ value, onChange, resetValue = 1 }: { value: number; onChange: (value: number) => void; resetValue?: number }) {
  return (
    <label className="network-glass network-size" title="Node size">
      <Icon name="nodeSize" size={16} />
      <input
        type="range"
        aria-label="Node size"
        min={MIN}
        max={MAX}
        step={0.1}
        value={value}
        style={vars({ '--fill': `${((value - MIN) / (MAX - MIN)) * 100}%` })}
        onChange={(event) => onChange(Number(event.target.value))}
        onDoubleClick={() => onChange(resetValue)}
      />
      <b>{value.toFixed(1)}×</b>
    </label>
  );
}
