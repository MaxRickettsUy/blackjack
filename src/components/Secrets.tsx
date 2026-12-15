import { useEffect, useState } from 'preact/hooks';
import { FIND_REWARD, THEME_CODES } from '../../shared/themes.ts';
import { release, whenFree } from '../dialogs.ts';
import { money } from '../format.ts';
import { markSecretsShown, secretsShown } from '../net.ts';
import { BackTile } from './Profile.tsx';

/**
 * Telling people about the secret tables, in three steps: that they exist, that the profile has a
 * hint for each one, and the reward for finding one. Shown once on each device, when it's its
 * turn among the pop-ups (src/dialogs.ts): after the welcome, before the daily game's offer.
 * `?secrets` in the address shows it again.
 */
export function Secrets() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (secretsShown() && !new URLSearchParams(location.search).has('secrets')) return;
    const stopWaiting = whenFree('secrets', () => setShow(true));
    return () => {
      stopWaiting();
      release('secrets');
    };
  }, []);
  if (!show) return null;
  const close = () => {
    markSecretsShown();
    setShow(false);
    release('secrets');
  };
  return <SecretsSteps onClose={close} />;
}

/** The number of secret tables, in words, to open a sentence with. */
const COUNT: Record<number, string> = { 6: 'Six', 7: 'Seven', 8: 'Eight', 9: 'Nine', 10: 'Ten', 11: 'Eleven', 12: 'Twelve' };

/** How a locked table's hint reads on the profile: its code's first and last letters. */
const hint = (code: string) => `${code[0]}${'*'.repeat(code.length - 2)}${code[code.length - 1]}`;

export function SecretsSteps({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const steps = [
    {
      kicker: 'Secret tables',
      title: `${COUNT[THEME_CODES.length] ?? THEME_CODES.length} tables you won't find in the lobby`,
      text: 'Each one has its own felt, printing and card back. To sit down at one, you need its four-letter table code.',
      art: (
        <div class="secrets-fan" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span key={i} class="secrets-fan-card" style={{ '--i': i - 1 }}>
              <BackTile src="" locked size={84} />
            </span>
          ))}
        </div>
      ),
    },
    {
      kicker: 'Hints',
      title: 'Your profile has a hint for each one',
      text: "It shows the first and last letters of every code you haven't found. Guess the two letters in the middle, then join with the code from the lobby.",
      art: (
        <ul class="secrets-hints" aria-hidden="true">
          {THEME_CODES.slice(0, 3).map((code) => (
            <li key={code} class="collection-item">
              <BackTile src="" locked size={70} />
              <span class="collection-name">Secret table</span>
              <span class="collection-code hint">{hint(code)}</span>
            </li>
          ))}
        </ul>
      ),
    },
    {
      kicker: 'The reward',
      title: `${money(FIND_REWARD)} for each one you find`,
      text: `The first time you sit down at a secret table, its card back joins your collection and ${money(FIND_REWARD)} goes in your bankroll.`,
      art: (
        <div class="secrets-reward" aria-hidden="true">
          <span class="unlock-rays" />
          <span class="secrets-amount">{money(FIND_REWARD)}</span>
        </div>
      ),
    },
  ];
  const s = steps[step];
  const last = step === steps.length - 1;

  return (
    <div class="overlay unlock" role="dialog" aria-modal="true" aria-labelledby="secrets-title">
      <div class="unlock-card secrets-card">
        {/* A key on each step, so its art plays in as the step changes. */}
        <div key={step} class="secrets-step">
          <div class="secrets-art">{s.art}</div>
          <p class="unlock-kicker">{s.kicker}</p>
          <h2 id="secrets-title" class="unlock-title">
            {s.title}
          </h2>
          <p class="unlock-text">{s.text}</p>
        </div>
        <ol class="secrets-dots" aria-label={`Step ${step + 1} of ${steps.length}`}>
          {steps.map((_, i) => (
            <li key={i} class={i === step ? 'on' : ''} />
          ))}
        </ol>
        <div class="unlock-actions">
          {last ? (
            <>
              <button type="button" class="btn ghost" onClick={() => {
                  onClose();
                  location.href = '/profile';
                }}>
                See my hints
              </button>
              <button type="button" class="btn primary" onClick={onClose} autoFocus>
                Start looking
              </button>
            </>
          ) : (
            <>
              <button type="button" class="btn ghost" onClick={step === 0 ? onClose : () => setStep(step - 1)}>
                {step === 0 ? 'Not now' : 'Back'}
              </button>
              <button type="button" class="btn primary" onClick={() => setStep(step + 1)} autoFocus>
                Next
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
