import { useState } from 'react';

import Icon from '@/components/Icon.tsx';
import { MenuButton } from '@/pages/run-workspace/viewer/controls.tsx';

import './gp-badge.css';

// A caution beside the Reference LON's title on GP runs, opening how the landscape is built and why to read it with care.
export default function GpBadge() {
  const [open, setOpen] = useState(false);
  return (
    <MenuButton
      open={open}
      onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}
      label="How GP’s landscape is built"
      className="gp-badge"
      button={
        <>
          <Icon name="alert" size={13} />
          <span className="gp-badge-label">Approximate</span>
        </>
      }
    >
      <div className="gp-badge-panel ink-2">
        <div className="gp-badge-title">
          <b>How GP’s landscape is built</b>
          <span className="gp-badge-pill">
            <Icon name="alert" size={13} />
            Approximate
          </span>
        </div>
        <p>
          Each tree is improved by single-node edits until none lowers its error: swap an operation, replace a node by one of its children, or swap a
          leaf for x, −1, 0, 1 or one of the tree’s constants. The tree it stops at is a local optimum; an escape replaces a random branch with a
          small new one.
        </p>
        <p>
          Other edits would give other optima, many trees compute the same formula, constants are never tuned, and the run itself moves mostly by
          crossover, which this map doesn’t model.
        </p>
      </div>
    </MenuButton>
  );
}
