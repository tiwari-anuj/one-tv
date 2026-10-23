// Entry point: Part 1 (Fire TV UI) + Part 2 (Alexa+ layer) wired together.
import { boot } from './main.js';
import { mountAlexa } from './alexa.js';

const api = boot();
window.oneTV = api;
mountAlexa(api);
