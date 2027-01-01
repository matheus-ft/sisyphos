import type { IconName } from './kit/Icon.svelte';

/**
 * What shows over every screen: one toast at a time, one dialog and one menu.
 * Any screen or action asks for them here; the shell's ToastHost, DialogHost
 * and MenuHost render them. They replace `window.confirm` and `window.prompt`,
 * which an installed iPhone web app shows as a bare system alert, if at all.
 */

export interface ToastInput {
  /** The confirmation, in words: "Set 2 saved". */
  message: string;
  /** Figures after the message, set heavier: "92.5 × 5 @ 8". */
  strong?: string;
  /** One action, usually Undo. Running it dismisses the toast. */
  action?: { label: string; run: () => void };
  /** ms on screen; 4 s by default, 7 s with an action. */
  duration?: number;
}

export interface Toast extends ToastInput {
  /** Each toast is new, so the host restarts its timer even for the same words. */
  id: number;
}

export interface ConfirmInput {
  /** A question: "Discard this session?" */
  title: string;
  /** What happens: "Its 9 sets are deleted from this device and, at the next sync, from the log." */
  body?: string;
  /** Names what the action does or destroys: "Discard session". */
  confirmLabel: string;
  /** Says what stays: "Keep it". */
  cancelLabel?: string;
  danger?: boolean;
}

export interface PromptInput {
  title: string;
  body?: string;
  /** The field's label: "Name". */
  label: string;
  value?: string;
  placeholder?: string;
  /** The keyboard the field brings up: "decimal" for a number. */
  inputmode?: 'text' | 'decimal';
  confirmLabel: string;
  cancelLabel?: string;
}

export interface ChooseInput {
  /** What is being decided: "3 sets are not done". */
  title: string;
  body?: string;
  /** The ways to go on, each naming what it does; `danger` for one that destroys something. */
  options: { value: string; label: string; danger?: boolean }[];
  /** The way back: "Keep training". */
  cancelLabel?: string;
}

export type DialogRequest =
  | ({ kind: 'confirm'; resolve: (ok: boolean) => void } & ConfirmInput)
  | ({ kind: 'prompt'; resolve: (text: string | null) => void } & PromptInput)
  | ({ kind: 'choose'; resolve: (value: string | null) => void } & ChooseInput);

export interface MenuItem {
  label: string;
  icon?: IconName;
  onselect: () => void;
  /** Destroys something: red, and last. */
  danger?: boolean;
  disabled?: boolean;
  /** One of a set of choices: a check where it is the one in force. */
  checked?: boolean;
}

export interface MenuRequest {
  /** What the menu acts on, over its items: "Bench press, set 2". */
  title?: string;
  /** In groups, a rule between them. */
  groups: MenuItem[][];
  /** Where it grew from. */
  from: { top: number; right: number; bottom: number; left: number };
}

export const overlays = $state<{
  toast: Toast | null;
  dialog: DialogRequest | null;
  menu: MenuRequest | null;
  /** The toast a sheet has come up over since, by its id. */
  covered: number | null;
}>({
  toast: null,
  dialog: null,
  menu: null,
  covered: null,
});

let next = 1;

/** Shows a toast, replacing any on screen: one at a time. */
export function showToast(input: ToastInput): void {
  overlays.toast = { ...input, id: next++ };
}

export function dismissToast(): void {
  overlays.toast = null;
}

/** Asks a yes-or-no question; resolves true only when the lifter confirms. */
export function confirmDialog(input: ConfirmInput): Promise<boolean> {
  return new Promise((resolve) => {
    cancelOpen();
    overlays.dialog = { kind: 'confirm', ...input, resolve };
  });
}

/** Asks for a line of text; resolves it trimmed, or null when cancelled or left empty. */
export function promptDialog(input: PromptInput): Promise<string | null> {
  return new Promise((resolve) => {
    cancelOpen();
    overlays.dialog = { kind: 'prompt', ...input, resolve };
  });
}

/** Offers two or more ways to go on; resolves the value chosen, or null when the lifter backs out. */
export function chooseDialog(input: ChooseInput): Promise<string | null> {
  return new Promise((resolve) => {
    cancelOpen();
    overlays.dialog = { kind: 'choose', ...input, resolve };
  });
}

/**
 * Opens a menu beside what it acts on: a "more" button tapped, a row held.
 * Empty groups are dropped, so a caller can leave out what does not apply.
 */
export function openMenu(
  anchor: Element,
  groups: MenuItem[][],
  options: { title?: string } = {},
): void {
  const kept = groups.filter((g) => g.length > 0);
  if (kept.length === 0) return;
  const { top, right, bottom, left } = anchor.getBoundingClientRect();
  overlays.menu = { ...options, groups: kept, from: { top, right, bottom, left } };
}

export function closeMenu(): void {
  overlays.menu = null;
}

/** Answers the open dialog and closes it. */
export function answerDialog(answer: boolean | string | null): void {
  const open = overlays.dialog;
  if (!open) return;
  overlays.dialog = null;
  if (open.kind === 'confirm') open.resolve(answer === true);
  else if (open.kind === 'choose') open.resolve(typeof answer === 'string' ? answer : null);
  else open.resolve(typeof answer === 'string' && answer.trim() !== '' ? answer.trim() : null);
}

/** A second question replaces the first, which counts as cancelled. */
function cancelOpen(): void {
  if (overlays.dialog) answerDialog(overlays.dialog.kind === 'confirm' ? false : null);
}
