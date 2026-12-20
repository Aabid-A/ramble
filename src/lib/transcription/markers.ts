// whisper prints markers such as [BLANK_AUDIO] or [_BEG_] for what isn't speech.
// No I/O, so the page and the server share it.

/** The text with whisper's markers taken out, trimmed. */
export const withoutMarkers = (text: string): string =>
  text.replace(/\[[^\]]*\]/g, "").trim();
