// Self-check for Leave out's folder rules.
// Run: node src/library/leaveOut.check.mjs (Node 22.18+ runs TypeScript directly).
import assert from 'node:assert/strict';
import { isLeftOut } from './leaveOut.ts';

const rules = (leaveOut, skipShortAudio = false) => ({ leaveOut, skipShortAudio, shortAudioSeconds: 30 });
const out = (path, ids, duration = 200) => isLeftOut({ path, duration }, rules(ids));

// WhatsApp, old and new places, Business too, and a weekly voice-note folder.
assert.ok(out('/storage/emulated/0/WhatsApp/Media/WhatsApp Audio/AUD-1.opus', ['whatsapp']));
assert.ok(out('/storage/emulated/0/Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Voice Notes/202450/PTT-1.opus', ['whatsapp']));
assert.ok(out('/storage/emulated/0/Android/media/com.whatsapp.w4b/WhatsApp Business/Media/WhatsApp Business Audio/a.m4a', ['whatsapp']));
// Only while its switch is on, and a file merely named so stays.
assert.ok(!out('/storage/emulated/0/WhatsApp/Media/WhatsApp Audio/AUD-1.opus', ['telegram']));
assert.ok(!out('/storage/emulated/0/Music/whatsapp.mp3', ['whatsapp']));

assert.ok(out('/storage/emulated/0/Telegram/Telegram Audio/song.mp3', ['telegram']));
assert.ok(out('/storage/emulated/0/Android/media/org.telegram.messenger/Telegram/Telegram Audio/a.ogg', ['telegram']));

// Recorders by several phone makers; a music folder with the word inside its name stays.
assert.ok(out('/storage/emulated/0/Recordings/Call/call-1.m4a', ['recordings']));
assert.ok(out('/storage/emulated/0/Music/Recordings/rec.aac', ['recordings']));
assert.ok(out('/storage/emulated/0/MIUI/sound_recorder/call_rec/a.mp3', ['recordings']));
assert.ok(out('/storage/emulated/0/Recordings/Voice Recorder/v.m4a', ['recordings']));
assert.ok(!out('/storage/emulated/0/Music/Live Recordings/track.flac', ['recordings']));

assert.ok(out('/storage/emulated/0/Ringtones/tone.ogg', ['ringtones']));
assert.ok(out('/storage/emulated/0/Notifications/ding.ogg', ['ringtones']));
assert.ok(out('/storage/emulated/0/Alarms/wake.mp3', ['ringtones']));
assert.ok(!out('/storage/emulated/0/Music/Rock/song.mp3', ['whatsapp', 'telegram', 'recordings', 'ringtones']));

// Short audio: under the limit only, and unknown lengths (0) stay.
assert.ok(isLeftOut({ path: '/Music/a.mp3', duration: 12 }, rules([], true)));
assert.ok(!isLeftOut({ path: '/Music/a.mp3', duration: 0 }, rules([], true)));
assert.ok(!isLeftOut({ path: '/Music/a.mp3', duration: 12 }, rules([], false)));

console.log('leaveOut: all checks passed');
