/**
 * Camera answers (Communication Lab, Speaking Practice): a face for the reviewer, not a film.
 *
 * An HD webcam at the browser's default 2.5 Mb/s made a 2.5 minute answer 30 to 57 MB: slow to send on a
 * phone connection and over the speech service's 25 MB limit. At 640x480 and about 0.9 Mb/s the same answer
 * is about 16 MB. The server sends only the voice to be scored, so this is a margin, not the fix itself.
 */
export const VIDEO: MediaTrackConstraints = { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24 } };
export const REC_BITRATE = { videoBitsPerSecond: 800_000, audioBitsPerSecond: 64_000 };
