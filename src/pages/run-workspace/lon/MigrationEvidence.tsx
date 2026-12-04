import type { LonAnalysis } from '@/types.ts';

import MigrationOutcomes from './MigrationOutcomes.tsx';

export default function MigrationEvidence({ evidence, maximising }: { evidence: LonAnalysis; maximising: boolean }) {
  return (
    <section className="card lon-copy-card" aria-label="Migration evidence">
      <header className="lon-copy-head">
        <h3>What happened after migration?</h3>
      </header>
      <MigrationOutcomes trajectory={evidence.trajectory} target={evidence.target} maximising={maximising} />
    </section>
  );
}
