import type { ComponentChildren } from 'preact';
import { money } from '../format.ts';

/**
 * What you have, in the top bar: each game's own line (your bankroll, stack or chips), and under
 * it how much you're up or down since you sat down at this table (`net`, from the server).
 * `wide` keeps it in the top bar on a wide screen too.
 */
export function TopbarBank({ net, wide = true, title, children }: { net?: number; wide?: boolean; title?: string; children: ComponentChildren }) {
  return (
    <span class={`topbar-bank${wide ? ' wide-too' : ''}`} title={title}>
      <span class="topbar-line">{children}</span>
      {net !== undefined && (
        <span class={`topbar-net${net > 0 ? ' up' : net < 0 ? ' down' : ''}`} title="Since you sat down at this table">
          {net > 0 ? `Up ${money(net)}` : net < 0 ? `Down ${money(-net)}` : 'Even'}
        </span>
      )}
    </span>
  );
}
