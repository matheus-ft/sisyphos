import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';

// `npm run demo`; any other build leaves it out, its made-up log included.
if (import.meta.env.MODE === 'demo') {
  const { prepareDemo } = await import('./demo/start');
  await prepareDemo();
}

const app = mount(App, {
  target: document.getElementById('app')!,
});

if (import.meta.env.DEV) {
  // Lets local browser scripts seed and inspect the app; builds leave it out.
  void import('./ui/app.svelte').then((state) => Object.assign(window, { __sisyphos: state.app }));
}

export default app;
