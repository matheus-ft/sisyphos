<script lang="ts">
  import type { CompetitionLift, Meet } from '../../model';
  import Icon from '../kit/Icon.svelte';
  import { kgText, LIFTS } from '../lifter';
  import {
    attemptsSpoken,
    hasBeenLifted,
    LIFT_NAMES,
    liftBest,
    meetTitle,
    meetTotal,
    totalText,
  } from '../meets';

  /**
   * A meet that has been lifted: what it came to, and its attempts as the
   * scoresheet has them, a row for each lift. A good one carries a check, a
   * missed one a cross and a line through it, and the one that counts is bold.
   */
  interface Props {
    meet: Meet;
    /** How each lift was done, where the lifter has more than one way. */
    stances: Record<CompetitionLift, string | null>;
    /** Its date in words. */
    when: string;
    onopen: () => void;
  }
  let { meet, stances, when, onopen }: Props = $props();

  const total = $derived(meetTotal(meet));
  const lifted = $derived(hasBeenLifted(meet));
  const about = $derived(
    [when, meet.location, meet.placing === null ? null : `placed ${meet.placing}`]
      .filter(Boolean)
      .join(', '),
  );
  const spoken = $derived(
    [
      `${meetTitle(meet)}, ${about}`,
      total !== null ? `Total ${kgText(total)} kilograms` : lifted ? totalText(null) : null,
      ...LIFTS.map((lift) => {
        const said = attemptsSpoken(meet, lift);
        return said && stances[lift] ? `${stances[lift]} ${said.toLowerCase()}` : said;
      }),
      'Change it',
    ]
      .filter(Boolean)
      .join('. '),
  );
</script>

<button aria-haspopup="dialog" aria-label={spoken} onclick={onopen}>
  <span class="head">
    <span class="what">
      <span class="name">{meetTitle(meet)}</span>
      <span class="about">{about}</span>
    </span>
    {#if total !== null}<span class="figure-num total">{totalText(total)}</span>
    {:else if lifted}<span class="meta none-made">{totalText(null)}</span>{/if}
  </span>
  {#if lifted}
    <span class="grid">
      {#each LIFTS as lift (lift)}
        {@const best = liftBest(meet.lifts[lift])}
        <span class="lift"
          >{LIFT_NAMES[lift]}{#if stances[lift]}<span class="stance">{stances[lift]}</span
            >{/if}</span
        >
        {#each meet.lifts[lift] as slot, i (i)}
          {#if slot}
            <span class="slot" class:missed={!slot.good} class:best={slot === best}>
              <span class="tabular">{kgText(slot.weight_kg)}</span>
              <Icon name={slot.good ? 'check' : 'close'} size={13} stroke={2.8} />
            </span>
          {:else}
            <span class="slot none">–</span>
          {/if}
        {/each}
      {/each}
    </span>
  {:else}
    <span class="add">Enter the attempts</span>
  {/if}
</button>

<style>
  button {
    display: block;
    width: 100%;
    padding: 14px var(--space-4) 10px;
    border-radius: var(--radius-lg);
    background: var(--surface);
    text-align: left;
    transition: opacity var(--dur-press);
  }
  button:active {
    opacity: 0.6;
  }
  .head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .what {
    min-width: 0;
  }
  .name {
    display: block;
    font-size: var(--fs-lead);
  }
  .about {
    display: block;
    margin-top: 3px;
    font-size: 14px;
    line-height: var(--lh-snug);
    color: var(--ink-2);
  }
  .total {
    flex: none;
    font-size: var(--fs-row);
    line-height: var(--lh-tight);
  }

  .none-made {
    flex: none;
    line-height: var(--lh-tight);
  }

  .grid {
    display: grid;
    grid-template-columns: 80px repeat(3, minmax(0, 1fr));
    margin-top: 10px;
  }
  .grid > * {
    display: flex;
    align-items: center;
    min-height: 38px;
    border-top: var(--hairline) solid var(--line);
  }
  .grid > .lift {
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    padding-block: 4px;
    font-size: var(--fs-meta);
    line-height: 1.25;
    color: var(--ink-2);
  }
  .stance {
    font-size: var(--fs-caption);
  }
  .slot {
    justify-content: flex-end;
    gap: 4px;
  }
  .slot .tabular {
    font-weight: 400;
  }
  .slot.best .tabular {
    font-weight: 700;
  }
  .slot :global(.ico) {
    color: var(--success);
  }
  .missed .tabular {
    color: var(--ink-2);
    text-decoration: line-through;
  }
  .missed :global(.ico) {
    color: var(--danger);
  }
  .none {
    padding-right: 17px;
    color: var(--ink-3);
  }
  /* An iPhone SE, or Display Zoom: a mark must stand by its own weight. */
  @media (max-width: 359px) {
    .grid {
      grid-template-columns: 62px repeat(3, minmax(0, 1fr));
    }
    .slot {
      gap: 1px;
    }
    .slot .tabular {
      font-size: var(--fs-meta);
    }
  }
  .add {
    display: block;
    padding: 10px 0 4px;
    color: var(--accent);
  }
</style>
