import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNLU, similarity, norm } from '../src/core/nlu.js';

const nlu = createNLU();
const brand = createNLU({ aliases: JSON.parse(readFileSync(new URL('../examples/brand-aliases.example.json', import.meta.url))) });
const act = (u, n = nlu) => { const r = n.parse(u); return r.status === 'ok' ? r.intents.map((i) => `${i.action.type}:${JSON.stringify(i.action.params)}`) : r.status; };

const cases = [
  // OPEN_APP
  ['Alexa, open Lumeo', ['OPEN_APP:{"appId":"lumeo"}']],
  ['launch arena live', ['OPEN_APP:{"appId":"arena"}']],
  ['open the music app', ['OPEN_APP:{"appId":"tunebox"}']],
  ['please open lumeoo', ['OPEN_APP:{"appId":"lumeo"}']],            // speech-recognition typo
  ['open news', ['OPEN_APP:{"appId":"newsnow"}']],                   // app wins over the news channel for "open"
  // CHANGE_CHANNEL
  ['change to Stadium Sports', ['CHANGE_CHANNEL:{"number":105}']],   // group -> lowest number
  ['change to stadium sports 2', ['CHANGE_CHANNEL:{"number":106}']],
  ['switch to Stadium Cricket', ['CHANGE_CHANNEL:{"number":107}']],
  ['go to channel 120', ['CHANGE_CHANNEL:{"number":120}']],
  ['channel one oh five', ['CHANGE_CHANNEL:{"number":105}']],       // spoken digits with "oh"
  ['channel one hundred and five', ['CHANGE_CHANNEL:{"number":105}']],
  ['next channel', ['CHANGE_CHANNEL:{"direction":"up"}']],
  ['previous channel', ['CHANGE_CHANNEL:{"direction":"down"}']],
  ['change to news', ['CHANGE_CHANNEL:{"number":102}']],            // switch verb prefers the channel
  ['put on the kids channel', ['CHANGE_CHANNEL:{"number":115}']],
  // SWITCH_HDMI
  ['switch to hdmi 2', ['SWITCH_HDMI:{"port":2,"deviceId":"console"}']],
  ['hdmi three', ['SWITCH_HDMI:{"port":3,"deviceId":"laptop"}']],
  ['switch to the game console', ['SWITCH_HDMI:{"port":2,"deviceId":"console"}']],
  ['go to input 4', ['SWITCH_HDMI:{"port":4,"deviceId":"player"}']],
  ['switch to the cable box', ['SWITCH_HDMI:{"port":1,"deviceId":"cablebox"}']],
  // PLAY_CONTENT
  ['I want to watch cricket', ['PLAY_CONTENT:{"contentId":"live-cricket"}']],
  ['watch football', ['PLAY_CONTENT:{"contentId":"live-football"}']],
  ['play Neon Harbor', ['PLAY_CONTENT:{"contentId":"neon-harbor"}']],
  ['play neon harbor on lumeo', ['PLAY_CONTENT:{"contentId":"neon-harbor"}']],
  ['I wanna watch something funny', ['PLAY_CONTENT:{"contentId":"paper-moons"}']],
  ['play some music', ['PLAY_CONTENT:{"contentId":"sunrise-sessions"}']],
  ['play salt and ember', ['PLAY_CONTENT:{"contentId":"salt-ember"}']], // "and" inside a title is not a split
  ['put on a workout', ['PLAY_CONTENT:{"contentId":"full-body-burn"}']],
  // SET_VOLUME
  ['set volume to 40', ['SET_VOLUME:{"level":40}']],
  ['volume fifty', ['SET_VOLUME:{"level":50}']],
  ['turn it up', ['SET_VOLUME:{"delta":10}']],
  ['make it quieter', ['SET_VOLUME:{"delta":-10}']],
  ['turn the volume up by 15', ['SET_VOLUME:{"delta":15}']],
  ['mute', ['SET_VOLUME:{"mute":true}']],
  ['unmute the tv', ['SET_VOLUME:{"mute":false}']],
  ['max volume', ['SET_VOLUME:{"level":100}']],
  // playback / navigation / power
  ['pause', ['PLAYBACK:{"command":"pause"}']],
  ['resume', ['PLAYBACK:{"command":"play"}']],
  ['skip forward 30 seconds', ['PLAYBACK:{"command":"seek","seconds":30}']],
  ['go back 2 minutes', ['PLAYBACK:{"command":"seek","seconds":-120}']],
  ['go back', ['NAVIGATE:{"target":"back"}']],
  ['go home', ['NAVIGATE:{"target":"home"}']],
  ['show me the channel guide', ['NAVIGATE:{"target":"channels"}']],
  ['open device center', ['NAVIGATE:{"target":"devices"}']],
  ['turn on the game console', ['POWER_DEVICE:{"deviceId":"console","power":"on"}']],
  ['turn off the cable box', ['POWER_DEVICE:{"deviceId":"cablebox","power":"off"}']],
  // compound
  ['open Lumeo and set volume to 20', ['OPEN_APP:{"appId":"lumeo"}', 'SET_VOLUME:{"level":20}']],
  ['switch to hdmi 2 then turn it up', ['SWITCH_HDMI:{"port":2,"deviceId":"console"}', 'SET_VOLUME:{"delta":10}']],
  // refusals
  ['open netflix', 'unrecognized'],                                  // real brands are NOT in the default catalog
  ['sing me a song', 'unrecognized'],
  ['', 'unrecognized'],
];
for (const [u, want] of cases) test(`nlu: "${u}"`, () => assert.deepEqual(act(u), want));

test('your four sample commands with the opt-in brand alias file', () => {
  assert.deepEqual(act('Alexa, open Netflix.', brand), ['OPEN_APP:{"appId":"lumeo"}']);
  assert.deepEqual(act('Change to Star Sports.', brand), ['CHANGE_CHANNEL:{"number":105}']);
  assert.deepEqual(act('Switch to PlayStation.', brand), ['SWITCH_HDMI:{"port":2,"deviceId":"console"}']);
  assert.deepEqual(act('I want to watch cricket.', brand), ['PLAY_CONTENT:{"contentId":"live-cricket"}']);
});

test('assumptions and alternatives are surfaced', () => {
  const g = nlu.parse('change to stadium sports').intents[0];
  assert.ok(g.assumptions.length, 'group tie-break explained');
  assert.ok(g.alternatives.includes('Stadium Sports 2'));
  const c = nlu.parse('I want to watch cricket').intents[0];
  assert.ok(c.alternatives.length >= 1, 'other cricket titles offered');
  assert.ok(c.confidence > 0.9);
});

test('ambiguous input asks to clarify instead of guessing', () => {
  assert.equal(nlu.parse('open fit').status, 'unrecognized');        // too vague to auto-run
  assert.deepEqual(act('switch to sports'), ['CHANGE_CHANNEL:{"number":105}']);
  assert.deepEqual(act('open sports'), ['OPEN_APP:{"appId":"arena"}']);
  const loose = nlu.parse('open lumo labs');                         // loose match must be flagged, never silent
  assert.ok(loose.status !== 'ok' || loose.intents[0].assumptions.length > 0);
});

test('similarity: numbers must match, typos tolerated', () => {
  assert.ok(similarity('stadium sports 2', 'Stadium Sports 1') < 0.5);
  assert.ok(similarity('lumeoo', 'Lumeo') > 0.9);
  assert.equal(norm('Salt & Ember'), 'salt and ember');
  assert.equal(norm('twenty five'), '25');
  assert.equal(norm('one hundred and five'), '105');
});
