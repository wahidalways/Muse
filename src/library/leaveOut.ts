import type { MusicTrack } from '../types';

/** Kinds of audio that are not music, left out of the library by where the file sits (Choose your folders › Leave out). */
export type LeaveOutId = 'whatsapp' | 'telegram' | 'recordings' | 'ringtones';

/**
 * A whole folder name somewhere in the file's path, so a new folder an app makes later (WhatsApp starts one for voice
 * notes every week) is left out too, and a music folder such as "Live Recordings" is not.
 */
const FOLDERS: Record<LeaveOutId, RegExp> = {
  // WhatsApp/, WhatsApp Business/, Android/media/com.whatsapp(.w4b)/
  whatsapp: /\/(?:whatsapp[^/]*|com\.whatsapp[^/]*)\//i,
  // Telegram/, Telegram Audio/, Android/media/org.telegram.messenger/
  telegram: /\/(?:telegram[^/]*|org\.telegram[^/]*)\//i,
  // Android's Recordings/ and the voice and call recorder folders phone makers use.
  recordings: /\/(?:recordings?|call ?recordings?|callrecordings?|call_rec|sound_?recorder|voice ?recorder|sound recordings?)\//i,
  // Android's own folders for tones.
  ringtones: /\/(?:ringtones|notifications|alarms)\//i,
};

export const LEAVE_OUT_IDS = Object.keys(FOLDERS) as LeaveOutId[];

/** Whether the file sits in a folder of this kind. */
export function isOfKind(path: string, id: LeaveOutId): boolean {
  return FOLDERS[id].test(`/${path}`);
}

type Rules = { leaveOut: readonly LeaveOutId[]; skipShortAudio: boolean; shortAudioSeconds: number };

/** Whether the library leaves this file out. Unknown lengths (0) stay: only clearly short files are voice notes or tones. */
export function isLeftOut(track: Pick<MusicTrack, 'path' | 'duration'>, { leaveOut, skipShortAudio, shortAudioSeconds }: Rules): boolean {
  if (skipShortAudio && track.duration > 0 && track.duration < shortAudioSeconds) {
    return true;
  }
  return leaveOut.some((id) => isOfKind(track.path, id));
}
