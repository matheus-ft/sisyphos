import { flushSync } from 'svelte';
import type {
  BodyweightEntry,
  Exercise,
  Id,
  IsoDate,
  ManualRecord,
  Meet,
  OneRmEntry,
  Session,
  Template,
} from '../model';
import { submissionUrl } from '../library/submission';
import { recordBook } from '../metrics/records';
import { startStorage, type AppStorage } from '../storage/app';
import type { RecordOf } from '../storage/formats';
import type { TableKind } from '../storage/paths';
import { readPrefs, type Prefs } from './prefs';
import { applyTheme, paintedPrefs } from './theme';
import type { SetupInput, SetupResult } from '../storage/setup';
import type { StatusSnapshot } from '../storage/status';
import { closeTopLayer } from './layers';
import {
  chooseDialog,
  closeMenu,
  confirmDialog,
  dismissToast,
  promptDialog,
  showToast,
} from './overlays.svelte';
import { liveSession } from './status';
import {
  HOME,
  isRoot,
  navOf,
  parseRoute,
  rootOf,
  routeHash,
  sameRoute,
  tabOf,
  type Route,
  type Tab,
} from './route';
import {
  addExercise,
  start as begin,
  finish,
  fromTemplate,
  localDate,
  newSession,
  openCount,
  reopen,
  setDate,
  skipOpen,
  templateFrom,
} from './session';
import { plural } from './history-view';
import { longDate } from './format';
import { programWeeks, type NewTemplate } from './progression';
import type { Relabel } from './program';
import { clearDesks } from './session/desk.svelte';
import { same } from './session/undo';
import { addTemplateExercise, newTemplate, setLabel } from './template';
import { moved, type Nav } from './transition';
import { Unsaved } from './unsaved.svelte';

/**
 * The app's state and what can be done to it, for every screen to import:
 * the storage, the data it holds, where the lifter is (the route) and the
 * actions that change any of it. Screens read `app.*` and call its methods;
 * the shell (App.svelte) only boots it and switches screens on `app.route`.
 *
 * Every write shows its result at once. A session or template whose write fails
 * is kept on screen and written again until it lands (`unsaved`); any other
 * write that fails leaves `failure` saying so. An action that confirms
 * something to the lifter (a toast) does it after the write resolved.
 */

/** Set once the lifter chose to go without sync, so setup stops greeting them. */
const SKIPPED = 'sisyphos.setup-skipped';

/** A launch waits this long for the inscriptions' face, and no longer. */
const FONT_WAIT_MS = 600;

/** The history entry's position in the app's own back stack. */
interface NavState {
  sisyphos: number;
}

class App {
  storage = $state.raw<AppStorage | null>(null);
  /**
   * Launch is done: the data is loaded and the route and greeting are settled.
   * Until then the shell shows only the ground, never a screen with nothing
   * in it yet.
   */
  ready = $state(false);
  status = $state.raw<StatusSnapshot | null>(null);
  /** An action that did not happen, in words, until the lifter has read it. */
  failure = $state<string | null>(null);
  /** The first-launch greeting: set up sync, or go without. */
  showSetup = $state(false);
  /** The full-screen conflict notice (at launch, and when a sync brings one). */
  conflictNotice = $state(false);
  /** Every session, newest last, as last loaded or saved. */
  sessions = $state.raw<Session[]>([]);
  templates = $state.raw<Template[]>([]);
  library = $state.raw<Exercise[]>([]);
  /** The session on screen (`session/<id>` or its finish), as it is now. */
  session = $state.raw<Session | null>(null);
  /** The template on screen (`template/<id>`). */
  template = $state.raw<Template | null>(null);
  /** A new exercise being created, named from what was typed, and the session or template it is for. */
  creating = $state.raw<{ name: string; into: Session | Template | null } | null>(null);
  route = $state.raw<Route>(HOME);
  /** The tab the lifter is in, which a template or an exercise opened from it stays in. */
  inTab = $state<Tab>('train');

  /** Every session, with the one on screen as it is now rather than as last loaded. */
  current = $derived.by(() => {
    const open = this.session;
    return open ? [...this.sessions.filter((s) => s.id !== open.id), open] : this.sessions;
  });

  /** The session started and not finished, wherever the lifter is in the app. */
  running = $derived(
    this.current.findLast((s) => s.started_at !== null && s.ended_at === null) ?? null,
  );

  /** The clock the live rule ages by; moves with the minute timer and with every write. */
  now = $state.raw(new Date());
  /** The lifter's date. A page asks for it here, so one left open overnight is on the new day. */
  today = $derived(localDate(this.now));
  #wroteAt = new Map<Id, number>();

  /**
   * A session is being lifted: what holds the notices back. Narrower than
   * `running`, which Train keeps showing so a forgotten session can be finished.
   */
  inSession = $derived(liveSession(this.current, this.now, this.#wroteAt));

  /** Sessions and templates shown and not yet on disk. */
  #sessions = new Unsaved<Session>(async (session) => {
    await this.#store().log.putSession(session);
    this.#tellTabs();
    // Not before it is on disk, and also when it took more than one try to get there.
    if (this.#finishing === session.id && session.ended_at !== null) {
      this.#finishing = null;
      void this.#store().scheduler.trigger('session_ended');
    }
  });
  /** The session just finished, whose sync waits for its write. */
  #finishing: Id | null = null;
  /** The session last finished by skipping what was left, as it stood before. */
  #beforeSkip: Session | null = null;
  #templates = new Unsaved<Template>(async (template) => {
    await this.#store().log.putTemplate(template);
    this.#tellTabs();
  });
  /** How many changes are on screen and not on disk, though they should be by now. */
  unsaved = $derived(this.#sessions.count + this.#templates.count);
  /** Why, in the browser's own words. */
  unsavedDetail = $derived(this.#sessions.detail ?? this.#templates.detail);

  /** Where in the app's own history the lifter is, so back never leaves the app. */
  #index = 0;
  /** Where the lifter is going, ahead of `route` by the frame a transition takes to begin. */
  #heading: Route = HOME;

  // --- start and stop -----------------------------------------------------------------

  /** Opens storage, loads the data and follows the hash. Returns the teardown. */
  boot = (): (() => void) => {
    let disposed = false;
    let started: AppStorage | null = null;
    // Exposure ages with the clock, not only with writes.
    const timer = setInterval(() => {
      this.now = new Date();
      void started?.scheduler.status();
    }, 60_000);

    const state = history.state as Partial<NavState> | null;
    if (typeof state?.sisyphos === 'number') this.#index = state.sisyphos;
    else history.replaceState({ sisyphos: 0 } satisfies NavState, '');
    // The app puts each screen back where it was itself (`#scrolled`).
    history.scrollRestoration = 'manual';
    const launchedAt = parseRoute(location.hash);
    this.route = this.#heading = launchedAt;
    this.inTab = tabOf(launchedAt);
    // A link to a hash fires it too. `hashchange` comes after for the same step, and heeding
    // both would take one Back for two.
    window.addEventListener('popstate', this.#follow);
    window.addEventListener('unhandledrejection', this.#surface);
    // Back on screen, or back from iOS's cache of it: its timers stood still meanwhile, and
    // what could not be written may be now.
    const returned = () => {
      if (document.visibilityState !== 'visible') return;
      this.now = new Date();
      if (this.unsaved > 0) this.retryUnsaved();
    };
    document.addEventListener('visibilitychange', returned);
    window.addEventListener('pageshow', returned);
    // Another tab wrote, or synced: this one reads it, or its next edit would undo that one.
    this.#tabs = 'BroadcastChannel' in window ? new BroadcastChannel('sisyphos.written') : null;
    if (this.#tabs) this.#tabs.onmessage = () => void this.load();

    // The inscriptions' face, fetched while storage opens so the first title comes up in
    // it. One that fails, or a connection too slow for it, is left to the fallback.
    const fonts = Promise.race([
      Promise.all([...document.fonts].map((f) => f.load().catch(() => null))),
      new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS)),
    ]);

    startStorage({
      target: window,
      onStatus: (next) => (this.status = next),
      // Before storage is handed over this reads nothing, and the first load below has it all.
      onDataChanged: () => {
        void this.load();
        this.#tellTabs();
      },
      onConflicts: () => this.#announceConflicts(),
      onLibraryConflicts: () => this.#announceConflicts(),
    })
      .then(async (s) => {
        if (disposed) return s.dispose();
        started = s;
        this.storage = s;
        await this.load();
        // A session left running reopens; a planned one waits on Train.
        const running = this.running;
        if (running && launchedAt.name === 'train') {
          this.session = running;
          this.replace({ name: 'session', id: running.id }, 'none');
        } else {
          this.#resolve();
        }
        clearDesks(this.sessions.filter((x) => x.ended_at === null).map((x) => x.id));
        const settings = await s.store.settings();
        // The greeting would cover a session under way, whether launch reopened it or the
        // launch's own link did; it comes at a later launch.
        this.showSetup = settings.owner === null && !skipped() && running === null;
        await fonts;
        this.ready = true;
        await s.scheduler.status();
        // Conflicts are announced again at every launch until settled.
        const waiting = (this.status?.conflicts ?? 0) + (this.status?.libraryConflicts ?? 0);
        if (waiting > 0) this.#announceConflicts();
      })
      // Failing to read what it opened says so too, rather than leaving only the ground.
      .catch(
        (error: unknown) =>
          (this.failure = `This phone's storage could not be opened: ${messageOf(error)}`),
      );

    return () => {
      disposed = true;
      clearInterval(timer);
      window.removeEventListener('popstate', this.#follow);
      window.removeEventListener('unhandledrejection', this.#surface);
      document.removeEventListener('visibilitychange', returned);
      window.removeEventListener('pageshow', returned);
      this.#tabs?.close();
      started?.dispose();
    };
  };

  #tabs: BroadcastChannel | null = null;
  #tellTabs(): void {
    this.#tabs?.postMessage('written');
  }

  #store(): AppStorage {
    if (!this.storage) throw new Error('storage is not open');
    return this.storage;
  }

  /** What nothing else caught: said, rather than a tap that seems to do nothing. */
  #surface = (event: PromiseRejectionEvent): void => {
    this.failure = `Something went wrong: ${messageOf(event.reason)}`;
  };

  /** Writes again, now, whatever could not be written. */
  retryUnsaved = (): void => {
    void this.#sessions.retry();
    void this.#templates.retry();
  };

  /**
   * Rereads sessions, templates and the library from storage. Runs after a sync
   * that changed them and after another tab's write, so the session or template
   * on screen is replaced by what those brought. What changed here since the read
   * began stays as it is: the read is older. Of two at once only the later counts.
   */
  load = (): Promise<void> => {
    const loading = this.#load();
    this.#loading = loading;
    return loading;
  };

  #loading: Promise<void> | null = null;
  #loads = 0;

  async #load(): Promise<void> {
    const s = this.storage;
    if (!s) return;
    const turn = ++this.#loads;
    const [sessions, templates] = [this.#sessions.mark(), this.#templates.mark()];
    const [all, saved, assembled] = await Promise.all([
      s.log.listSessions('0000-01-01', '9999-12-31'),
      s.log.getTemplates(),
      s.log.library(),
    ]);
    // Overtaken: whoever waits for this one waits for the newer, which knows at least as much.
    if (turn !== this.#loads) return this.#loading ?? undefined;
    this.sessions = this.#sessions.merge(all, this.sessions, sessions);
    this.templates = this.#templates.merge(saved, this.templates, templates);
    this.library = assembled.exercises;
    const open = this.session;
    if (open) this.session = this.sessions.find((x) => x.id === open.id) ?? open;
    const template = this.template;
    if (template) this.template = this.templates.find((x) => x.id === template.id) ?? template;
    await this.#loadLifter(s);
  }

  // --- where the lifter is ------------------------------------------------------------

  /** Opens a screen, as a new step back can return from. */
  go = (route: Route): void => {
    if (sameRoute(route, this.#heading)) return;
    this.#leave();
    this.#index += 1;
    history.pushState({ sisyphos: this.#index } satisfies NavState, '', routeHash(route));
    this.#move(route, navOf(this.route, route, 'on'), 0);
  };

  /** Opens a screen in place of this one, as after finishing or deleting. */
  replace = (route: Route, nav?: Nav): void => {
    history.replaceState({ sisyphos: this.#index } satisfies NavState, '', routeHash(route));
    this.#move(route, nav ?? 'none', 0);
  };

  /** Changes what this screen shows without going anywhere: another view of Progress. */
  turn = (route: Route): void => {
    history.replaceState({ sisyphos: this.#index } satisfies NavState, '', routeHash(route));
    this.#heading = route;
    this.#show(route);
  };

  /** Back to the screen before, or to `fallback` when this one was opened first. */
  back = (fallback: Route = HOME): void => {
    if (this.#index > 0) {
      this.#tapped = true;
      history.back();
    } else {
      this.replace(fallback, navOf(this.route, fallback, 'back'));
    }
  };

  /**
   * Goes to a tab, as tabs do on the phone: each stands on its own, so there is
   * no step back between them, and each comes back scrolled where it was left.
   * The tab already shown goes to its first screen, and from there to its top.
   */
  tab = (tab: Tab): void => {
    const here = this.inTab === tab;
    if (here && isRoot(this.#heading)) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    this.#leave();
    const root = this.#roots.get(tab) ?? rootOf(tab);
    // The history behind this screen is unwound to its first entry, which becomes the tab's.
    if (this.#index > 0) {
      this.#landing = root;
      history.go(-this.#index);
    } else {
      history.replaceState({ sisyphos: 0 } satisfies NavState, '', routeHash(root));
    }
    this.#index = 0;
    this.#move(root, here ? 'pop' : 'none', this.#tabScroll.get(tab) ?? 0);
  };

  /** Back was the app's own button: the screen slides, which the phone's edge swipe does itself. */
  #tapped = false;
  /** The tab an unwinding of the history is for; its entry takes this address on arrival. */
  #landing: Route | null = null;
  /** Where each history entry, and each tab, was scrolled to when it was left. */
  #scrolled = new Map<number, number>();
  #tabScroll = new Map<Tab, number>();
  /** Each tab's first screen as it was last seen: Progress on Strength, say. */
  #roots = new Map<Tab, Route>();

  /** Notes where this screen is scrolled to, before another takes its place. */
  #leave(): void {
    this.#scrolled.set(this.#index, window.scrollY);
    if (!isRoot(this.route)) return;
    this.#tabScroll.set(tabOf(this.route), window.scrollY);
    this.#roots.set(tabOf(this.route), this.route);
  }

  #move(route: Route, nav: Nav, scroll: number): void {
    this.#heading = route;
    closeMenu();
    moved(nav, () => {
      // A slide cut short still runs its change, late: by then the lifter may be going elsewhere.
      if (this.#heading !== route) return;
      this.#show(route);
      flushSync();
      window.scrollTo(0, scroll);
    });
  }

  /** Follows the browser: back, forward, or a link. */
  #follow = (): void => {
    const state = history.state as Partial<NavState> | null;
    if (this.#landing) {
      history.replaceState({ sisyphos: 0 } satisfies NavState, '', routeHash(this.#landing));
      this.#landing = null;
      return;
    }
    const tapped = this.#tapped;
    this.#tapped = false;
    if (typeof state?.sisyphos !== 'number') {
      // A link made this entry; number it so back can tell it is ours.
      this.#leave();
      this.#index += 1;
      history.replaceState({ sisyphos: this.#index } satisfies NavState, '');
      const route = parseRoute(location.hash);
      if (!sameRoute(route, this.#heading)) {
        this.#move(route, navOf(this.route, route, 'on'), 0);
      }
      return;
    }
    const index = state.sisyphos;
    const back = index < this.#index;
    // Back closes what is open over the screen first; the entry it took is put back.
    if (back && closeTopLayer()) {
      history.go(this.#index - index);
      return;
    }
    const route = parseRoute(location.hash);
    if (index !== this.#index) this.#leave();
    this.#index = index;
    if (sameRoute(route, this.#heading)) return;
    const nav = tapped ? navOf(this.route, route, 'back') : 'none';
    this.#move(route, nav, this.#scrolled.get(index) ?? 0);
  };

  #show(route: Route): void {
    this.route = route;
    if (isRoot(route) || route.name === 'more') this.inTab = tabOf(route);
    if (route.name !== 'session' && route.name !== 'finish') this.session = null;
    if (route.name !== 'template') this.template = null;
    this.#resolve();
  }

  /** Finds what the route names; a route naming nothing that exists goes home. */
  #resolve(): void {
    const route = this.route;
    if (!this.storage) return;
    if (route.name === 'session' || route.name === 'finish') {
      if (this.session?.id !== route.id) {
        this.session = this.current.find((s) => s.id === route.id) ?? null;
      }
      if (!this.session) this.turn(HOME);
    } else if (route.name === 'template') {
      if (this.template?.id !== route.id) {
        this.template = this.templates.find((t) => t.id === route.id) ?? null;
      }
      if (!this.template) this.turn(HOME);
    } else if (route.name === 'program' && programWeeks(this.templates, route.id).length === 0) {
      this.turn(HOME);
    }
  }

  // --- sessions -----------------------------------------------------------------------

  /**
   * Shows the change at once and writes it; the write is what makes it saved,
   * and resolves true. One that fails is kept, said (`unsaved`) and retried.
   */
  save = async (next: Session): Promise<boolean> => {
    if (this.session?.id === next.id) this.session = next;
    this.sessions = upsert(this.sessions, next);
    this.#wroteAt.set(next.id, Date.now());
    this.now = new Date();
    return this.#sessions.save(next);
  };

  /**
   * A new session, opened: started now, or `planned` to fill in ahead; on
   * `date` for one logged after the fact; with a template's targets, or a past
   * session's sets as targets for doing it again.
   */
  create = (
    from: Template | Session | null,
    options: { planned?: boolean; date?: IsoDate } = {},
  ): Promise<void> => {
    // A second tap while the first is still writing would make a second session.
    this.#creating ??= this.#create(from, options).finally(() => (this.#creating = null));
    return this.#creating;
  };

  #creating: Promise<void> | null = null;

  async #create(
    from: Template | Session | null,
    options: { planned?: boolean; date?: IsoDate },
  ): Promise<void> {
    const s = this.storage;
    if (!s) return;
    const running = this.running;
    if (running && !options.planned && !options.date) {
      const answer = await chooseDialog({
        title: 'A session is already under way',
        body: 'Finish it before starting another, or its rest and its time run on.',
        options: [
          { value: 'return', label: 'Return to it' },
          { value: 'start', label: 'Start another' },
        ],
        cancelLabel: 'Cancel',
      });
      if (answer === 'return') this.openSession(running);
      if (answer !== 'start') return;
    }
    const at = new Date();
    let fresh = newSession({
      id: await s.log.newSessionId(options.date ?? localDate(at)),
      at,
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      deviceId: s.log.options.deviceId,
      planned: options.planned,
    });
    // A session logged after the fact is never under way, even on today's date: its
    // clock time is when it was typed in, not lifted, so no rest, bell or wake lock.
    if (options.date) fresh = setDate(fresh, options.date);
    if (options.date && !options.planned) fresh = { ...fresh, time_precision: 'date_only' };
    const plan = from && 'started_at' in from ? templateFrom(from, { id: '', name: '', at }) : from;
    if (plan) fresh = fromTemplate(fresh, plan, () => crypto.randomUUID());
    // Opened at once: a write that fails is said over the session and retried.
    void this.save(fresh);
    this.go({ name: 'session', id: fresh.id });
  }

  openSession = (session: Session): void => {
    this.go({ name: 'session', id: session.id });
  };

  /** Starts a planned session (the one on screen by default), and opens it. */
  startPlanned = async (session: Session | null = this.session): Promise<void> => {
    if (!session) return;
    void this.save(begin(session, new Date()));
    this.go({ name: 'session', id: session.id });
  };

  /**
   * Ends the session on screen and shows its finish; the write and the sync it
   * triggers run on behind. Sets not lifted are asked about first: skipped on
   * purpose, or left open.
   */
  finishSession = async (): Promise<void> => {
    const session = this.session;
    if (!session) return;
    const left = openCount(session);
    let ending = session;
    let skipped: Session | null = null;
    if (left > 0) {
      const sets = left === 1 ? '1 set is' : `${left} sets are`;
      const answer = await chooseDialog({
        title: `${sets} not done`,
        options: [
          { value: 'skip', label: left === 1 ? 'Skip it and finish' : 'Skip them and finish' },
          {
            value: 'leave',
            label: left === 1 ? 'Leave it open and finish' : 'Leave them open and finish',
          },
        ],
        cancelLabel: 'Keep training',
      });
      if (answer === null || this.session?.id !== session.id) return;
      if (answer === 'skip') skipped = this.session;
      ending = answer === 'skip' ? skipOpen(this.session) : this.session;
    }
    this.#beforeSkip = skipped;
    dismissToast();
    this.#finishing = session.id;
    void this.save(finish(ending, new Date()));
    this.replace({ name: 'finish', id: session.id }, 'present');
  };

  /** Finished by mistake, or not quite: the session goes on from where it was. */
  reopenSession = async (): Promise<void> => {
    const session = this.session;
    if (!session) return;
    this.#finishing = null;
    const before = this.#beforeSkip;
    void this.save(reopen(session, before?.id === session.id ? before : null));
    this.replace({ name: 'session', id: session.id }, 'dismiss');
  };

  /** Leaves the finish screen for Train. */
  closeFinish = (): void => {
    this.back(HOME);
  };

  /**
   * Deletes a session, the one on screen unless told another. One with sets in it
   * asks first; one without, a plan or a false start, goes at once. Either can be
   * taken back.
   */
  removeSession = async (session = this.session): Promise<void> => {
    if (!this.storage || !session) return;
    const sets = session.exercises.reduce(
      (n, e) => n + e.performed.filter((p) => p.state === 'done').length,
      0,
    );
    const ok =
      sets === 0 ||
      (await confirmDialog({
        title: 'Delete this session?',
        body: `Its ${sets} ${sets === 1 ? 'set is' : 'sets are'} deleted from this phone and, at the next sync, from your log.`,
        confirmLabel: 'Delete session',
        cancelLabel: 'Keep it',
        danger: true,
      }));
    if (!ok) return;
    const held = this.#sessions.forget(session.id);
    try {
      await this.#store().log.deleteSession(session.id);
    } catch (error) {
      this.failure = `Not deleted: ${messageOf(error)}`;
      if (held) void this.#sessions.save(held);
      return;
    }
    this.#sessions.touch(session.id);
    this.sessions = this.sessions.filter((x) => x.id !== session.id);
    this.#tellTabs();
    if (this.session?.id === session.id) this.back(HOME);
    showToast({
      message: session.started_at === null ? 'Plan discarded' : 'Session deleted',
      action: {
        label: 'Undo',
        // Read again for its place among the others.
        run: () => void this.save(session).then(() => this.load()),
      },
    });
  };

  /** Saves the session on screen as a template named `name`. */
  saveAsTemplate = async (name: string): Promise<void> => {
    const s = this.storage;
    const session = this.session;
    if (!s || !session) return;
    const template = templateFrom(session, {
      id: await s.log.newTemplateId(name),
      name,
      at: new Date(),
    });
    if (await this.#putTemplate(template)) showToast({ message: `Saved as the template ${name}` });
  };

  // --- templates ----------------------------------------------------------------------

  /** Asks for a name, then opens a new, empty template. */
  createTemplate = async (): Promise<void> => {
    const s = this.storage;
    if (!s) return;
    const name = await promptDialog({
      title: 'Name the template',
      label: 'Name',
      placeholder: 'Squat and bench',
      confirmLabel: 'Create template',
    });
    if (!name) return;
    const fresh = newTemplate({ id: await s.log.newTemplateId(name), name, at: new Date() });
    void this.#putTemplate(fresh);
    this.go({ name: 'template', id: fresh.id });
  };

  openTemplate = (template: Template): void => {
    this.go({ name: 'template', id: template.id });
  };

  /** Shows the change at once and writes it, like `save` for sessions. */
  saveTemplate = async (next: Template): Promise<boolean> => {
    if (this.template?.id === next.id) this.template = next;
    return this.#putTemplate(next);
  };

  async #putTemplate(next: Template): Promise<boolean> {
    this.templates = byName(upsert(this.templates, next));
    return this.#templates.save(next);
  }

  /** Deletes the template on screen; it can be taken back. */
  deleteTemplate = async (): Promise<void> => {
    const template = this.template;
    if (!this.storage || !template) return;
    const ok = await confirmDialog({
      title: `Delete ${template.name}?`,
      body: 'Sessions started from it keep their sets.',
      confirmLabel: 'Delete template',
      cancelLabel: 'Keep it',
      danger: true,
    });
    if (!ok) return;
    const held = this.#templates.forget(template.id);
    try {
      await this.#store().log.deleteTemplate(template.id);
    } catch (error) {
      this.failure = `Not deleted: ${messageOf(error)}`;
      if (held) void this.#templates.save(held);
      return;
    }
    this.#templates.touch(template.id);
    this.templates = this.templates.filter((t) => t.id !== template.id);
    this.#tellTabs();
    this.back(HOME);
    showToast({
      message: 'Template deleted',
      strong: template.name,
      action: { label: 'Undo', run: () => void this.#putTemplate(template) },
    });
  };

  // --- the weeks of a program ------------------------------------------------------------

  /** Several templates changed as one act: shown at once, and each written, and retried, as one alone is. */
  saveTemplates = async (next: readonly Template[]): Promise<boolean> => {
    const open = next.find((t) => t.id === this.template?.id);
    if (open) this.template = open;
    this.templates = byName(next.reduce((list, t) => upsert(list, t), this.templates));
    const landed = await Promise.all(next.map((t) => this.#templates.save(t)));
    return landed.every(Boolean);
  };

  /**
   * Adds the templates of new weeks, and gives those they were written from
   * their place in the program. The undo removes only what is as it was written
   * and no session came from.
   */
  addWeeks = async (made: readonly NewTemplate[], relabel: readonly Relabel[]): Promise<void> => {
    const s = this.storage;
    if (!s || made.length === 0) return;
    // An id is free as storage stands, and these are not in it yet.
    const taken = this.templates.map((t) => t.id);
    const fresh: Template[] = [];
    for (const template of made) {
      let id = await s.log.newTemplateId(template.name);
      while (taken.includes(id)) id = await s.log.newTemplateId(template.name);
      taken.push(id);
      fresh.push({ ...template, id });
    }
    const labels = new Map(relabel.map((r) => [r.id, r.label]));
    const before = this.templates.filter((t) => labels.has(t.id));
    const placed = before.map((t) => setLabel(t, labels.get(t.id) ?? {}));
    const since = new Date().toISOString();
    if (!(await this.saveTemplates([...placed, ...fresh]))) return;
    showToast({
      message: `${plural(fresh.length, 'template', 'templates')} added`,
      action: { label: 'Undo', run: () => void this.#undoWeeks(fresh, before, placed, since) },
    });
  };

  async #undoWeeks(
    fresh: readonly Template[],
    before: readonly Template[],
    placed: readonly Template[],
    since: string,
  ): Promise<void> {
    const now = new Map(this.templates.map((t) => [t.id, t]));
    const gone = fresh.filter((t) => {
      const mine = now.get(t.id);
      const used = this.current.some((x) => x.created_at >= since && same(x.label, t.label));
      return (
        mine !== undefined && !used && same({ ...mine, updated_at: '' }, { ...t, updated_at: '' })
      );
    });
    const kept = fresh.filter((t) => now.has(t.id)).length - gone.length;
    // While weeks written from it stay, the template keeps its place before them.
    const back = kept
      ? []
      : before.flatMap((was, i) => {
          const mine = now.get(was.id);
          return mine && same(mine.label, placed[i].label) ? [setLabel(mine, was.label)] : [];
        });
    if (back.length) void this.saveTemplates(back);
    const removed = await this.#remove(
      this.#templates,
      gone.map((t) => t.id),
      (id) => this.#store().log.deleteTemplate(id),
    );
    this.templates = this.templates.filter((t) => !removed.includes(t.id));
    if (this.template && removed.includes(this.template.id)) this.back(HOME);
    if (kept) showToast({ message: `${kept} kept, since changed or used` });
  }

  /**
   * Plans a session from each template on its day, without opening any. The undo
   * removes only those not begun or edited since.
   */
  planSessions = async (plans: readonly { template: Template; date: IsoDate }[]): Promise<void> => {
    const s = this.storage;
    if (!s || plans.length === 0) return;
    const at = new Date();
    const taken = this.current.map((x) => x.id);
    const made: Session[] = [];
    for (const { template, date } of plans) {
      let id = await s.log.newSessionId(date);
      while (taken.includes(id)) id = await s.log.newSessionId(date);
      taken.push(id);
      const fresh = newSession({
        id,
        at,
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
        deviceId: s.log.options.deviceId,
        planned: true,
      });
      made.push(fromTemplate(setDate(fresh, date), template, () => crypto.randomUUID()));
    }
    const landed = await Promise.all(made.map((session) => this.save(session)));
    if (!landed.every(Boolean)) return;
    showToast({
      message: made.length === 1 ? 'Planned for' : `${made.length} sessions planned`,
      strong: made.length === 1 ? longDate(made[0].date) : undefined,
      action: { label: 'Undo', run: () => void this.#undoPlans(made) },
    });
  };

  async #undoPlans(made: readonly Session[]): Promise<void> {
    const now = new Map(this.current.map((s) => [s.id, s]));
    const gone = made.filter((s) => {
      const mine = now.get(s.id);
      return mine && same({ ...mine, updated_at: '' }, { ...s, updated_at: '' });
    });
    const kept = made.filter((s) => now.has(s.id)).length - gone.length;
    const removed = await this.#remove(
      this.#sessions,
      gone.map((s) => s.id),
      (id) => this.#store().log.deleteSession(id),
    );
    this.sessions = this.sessions.filter((s) => !removed.includes(s.id));
    if (this.session && removed.includes(this.session.id)) this.back(HOME);
    if (kept) showToast({ message: `${kept} kept, since begun or changed` });
  }

  /** Deletes records from storage; returns those that went, and says so of any that did not. */
  async #remove<T extends { id: Id }>(
    unsaved: Unsaved<T>,
    ids: readonly Id[],
    remove: (id: Id) => Promise<void>,
  ): Promise<Id[]> {
    const removed: Id[] = [];
    await Promise.all(
      ids.map(async (id) => {
        const held = unsaved.forget(id);
        try {
          await remove(id);
          unsaved.touch(id);
          removed.push(id);
        } catch (error) {
          this.failure = `Not deleted: ${messageOf(error)}`;
          if (held) void unsaved.save(held);
        }
      }),
    );
    if (removed.length) this.#tellTabs();
    return removed;
  }

  // --- the library --------------------------------------------------------------------

  /** Opens the form for a new exercise, named from what was typed, for the session or template on screen. */
  startCreating = (name: string): void => {
    this.creating = { name, into: this.session ?? this.template };
  };

  /**
   * Saves a new exercise, adds it to the session or template it was made for,
   * and opens its proposal to the shared library.
   */
  createExercise = async (exercise: Exercise): Promise<void> => {
    const s = this.storage;
    if (!s) return;
    const tab = proposalTab();
    try {
      const kind = await s.log.saveExercise(exercise);
      if (tab && kind) tab.location.href = submissionUrl(exercise, kind);
      else tab?.close();
      this.failure = null;
    } catch (error) {
      tab?.close();
      this.failure = `Not saved: ${messageOf(error)}`;
      return;
    }
    const into = this.creating?.into ?? null;
    this.creating = null;
    await this.load();
    // As they stand now: either may have changed since the form opened.
    const session = this.current.find((x) => x.id === into?.id);
    const template = this.templates.find((x) => x.id === into?.id);
    if (session) void this.save(addExercise(session, exercise, () => crypto.randomUUID()));
    else if (template) void this.saveTemplate(addTemplateExercise(template, exercise));
  };

  openExercise = (exercise: Exercise | Id): void => {
    this.go({ name: 'exercise', id: typeof exercise === 'string' ? exercise : exercise.id });
  };

  // --- sync ---------------------------------------------------------------------------

  connect = async (input: SetupInput): Promise<SetupResult> => {
    if (!this.storage) throw new Error('storage is not open');
    const result = await this.storage.connect(input);
    if (result.ok) this.showSetup = false;
    return result;
  };

  /**
   * Takes the token off this phone. What is here stays, and so does the memory
   * of the repo, so connecting to it again picks up where it left off.
   */
  disconnect = async (): Promise<boolean> => {
    const s = this.storage;
    if (!s) return false;
    try {
      await s.scheduler.whileNotSyncing(() => s.store.saveSettings({ token: null }));
    } catch (error) {
      this.failure = `Not disconnected: ${messageOf(error)}`;
      return false;
    }
    await s.scheduler.status();
    return true;
  };

  skipSetup = (): void => {
    try {
      localStorage.setItem(SKIPPED, 'yes');
    } catch {
      // Without storage the form simply greets them again next launch.
    }
    this.showSetup = false;
  };

  /**
   * Always asked for: the shell's own gate (conflicts.ts, noticeShown) holds the
   * notice back during a session and on the finish screen, so one announced
   * meanwhile still comes after.
   */
  #announceConflicts(): void {
    this.conflictNotice = true;
  }

  // --- the lifter and this device -----------------------------------------------------

  /** Weigh-ins, reference maxes, records entered by hand: the log's lifter tables. */
  bodyweights = $state.raw<BodyweightEntry[]>([]);
  oneRms = $state.raw<OneRmEntry[]>([]);
  manualRecords = $state.raw<ManualRecord[]>([]);
  /** Every meet, newest first. */
  meets = $state.raw<Meet[]>([]);
  /** This device's preferences; they stay on the device and never sync. */
  prefs = $state.raw<Prefs>(readPrefs(paintedPrefs()));

  /**
   * The best weight at each rep count per exercise, from sessions and by hand
   * together, as it stands with the session on screen. Derived, never saved.
   */
  records = $derived(recordBook(this.current, this.library, this.manualRecords));

  /** Rereads the lifter's data and preferences. Of two at once only the later counts. */
  #loadLifter(s: AppStorage): Promise<void> {
    return (this.#lifterLoading = this.#readLifter(s, ++this.#lifterLoads));
  }

  #lifterLoading: Promise<void> | null = null;
  #lifterLoads = 0;

  async #readLifter(s: AppStorage, turn: number): Promise<void> {
    const prefsAt = this.#prefsMoved;
    const [bodyweights, oneRms, manualRecords, meets, settings] = await Promise.all([
      s.log.getRows('bodyweight'),
      s.log.getRows('oneRm'),
      s.log.getRows('manualRecords'),
      s.log.getMeets(),
      s.store.settings(),
    ]);
    if (turn !== this.#lifterLoads) return this.#lifterLoading ?? undefined;
    this.bodyweights = bodyweights;
    this.oneRms = oneRms;
    this.manualRecords = manualRecords;
    this.meets = meets;
    // A preference changed since the read began is newer than what was read.
    if (this.#prefsWriting > 0 || prefsAt !== this.#prefsMoved) return;
    this.prefs = readPrefs(settings);
    applyTheme(this.prefs);
  }

  /** Preference writes under way, and how many have started. */
  #prefsWriting = 0;
  #prefsMoved = 0;

  /** Adds or replaces a lifter row (same key), then rereads the tables. */
  saveRow = async <K extends Exclude<TableKind, 'additions'>>(
    kind: K,
    record: RecordOf<K>,
  ): Promise<boolean> => {
    const s = this.storage;
    if (!s) return false;
    try {
      await s.log.putRow(kind, record);
      this.failure = null;
    } catch (error) {
      this.failure = `Not saved: ${messageOf(error)}`;
      return false;
    }
    await this.#loadLifter(s);
    return true;
  };

  removeRow = async <K extends Exclude<TableKind, 'additions'>>(
    kind: K,
    record: RecordOf<K>,
  ): Promise<boolean> => {
    const s = this.storage;
    if (!s) return false;
    try {
      await s.log.deleteRow(kind, record);
      this.failure = null;
    } catch (error) {
      this.failure = `Not deleted: ${messageOf(error)}`;
      return false;
    }
    await this.#loadLifter(s);
    return true;
  };

  /** A free id for a meet on `date`, which the meet keeps whatever its date becomes. */
  newMeetId = async (date: IsoDate): Promise<Id | null> =>
    this.storage?.log.newMeetId(date) ?? null;

  /** Adds or replaces a meet (same id), then rereads the lifter's data. */
  saveMeet = async (meet: Meet): Promise<boolean> => {
    const s = this.storage;
    if (!s) return false;
    try {
      await s.log.putMeet(meet);
      this.failure = null;
    } catch (error) {
      this.failure = `Not saved: ${messageOf(error)}`;
      return false;
    }
    await this.#loadLifter(s);
    return true;
  };

  removeMeet = async (meet: Meet): Promise<boolean> => {
    const s = this.storage;
    if (!s) return false;
    try {
      await s.log.deleteMeet(meet.id);
      this.failure = null;
    } catch (error) {
      this.failure = `Not deleted: ${messageOf(error)}`;
      return false;
    }
    await this.#loadLifter(s);
    return true;
  };

  /** Changes this device's preferences; shown at once, kept once the write resolves. */
  setPrefs = async (patch: Partial<Prefs>): Promise<void> => {
    this.prefs = readPrefs({ ...this.prefs, ...patch });
    applyTheme(this.prefs);
    this.#prefsMoved += 1;
    this.#prefsWriting += 1;
    try {
      await this.storage?.store.saveSettings(patch);
    } catch (error) {
      this.failure = `This phone's settings were not saved: ${messageOf(error)}`;
    } finally {
      this.#prefsWriting -= 1;
    }
  };

  // --- agora ----------------------------------------------------------------------------

  /** An exercise of the library being changed, shown over the screen in the new-exercise form. */
  editing = $state.raw<Exercise | null>(null);

  /**
   * Saves a changed exercise (its id stays) and opens its proposal to the shared
   * library, as `createExercise` does for a new one, but touches no session or
   * template: the lifter is in the library, not building a session.
   */
  changeExercise = async (exercise: Exercise): Promise<void> => {
    const s = this.storage;
    if (!s) return;
    const tab = proposalTab();
    try {
      const kind = await s.log.saveExercise(exercise);
      if (tab && kind) tab.location.href = submissionUrl(exercise, kind);
      else tab?.close();
      this.failure = null;
    } catch (error) {
      tab?.close();
      this.failure = `Not saved: ${messageOf(error)}`;
      return;
    }
    this.editing = null;
    await this.load();
    showToast({ message: 'Saved on this phone', strong: exercise.name });
  };
}

export const app = new App();

function skipped(): boolean {
  try {
    return localStorage.getItem(SKIPPED) === 'yes';
  } catch {
    return false;
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * A tab for a proposal, opened inside the tap as Safari requires and pointed at
 * GitHub after the write. It gets no hold on the app.
 */
function proposalTab(): Window | null {
  const tab = window.open('', '_blank');
  if (tab) tab.opener = null;
  return tab;
}

/** Templates in the order storage lists them (log.ts, getTemplates). */
function byName(templates: Template[]): Template[] {
  const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return [...templates].sort((a, b) => order(a.name, b.name) || order(a.id, b.id));
}

/** The list with `item` in place of the one with its id, or added at the end. */
function upsert<T extends { id: Id }>(list: T[], item: T): T[] {
  const at = list.findIndex((x) => x.id === item.id);
  if (at === -1) return [...list, item];
  const next = [...list];
  next[at] = item;
  return next;
}
