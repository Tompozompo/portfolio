// Pure RSVP timing engine: tokenize, pace, schedule. No DOM.

export const BEATS = {
  word: 1,
  comma: 1.5,
  period: 2,
  paragraph: 2.75,
  longWordExtra: 0.12,
};

const PIVOT_RATIO = 0.32;

const SENTENCE_END = /[.!?…]["')\]]*$/;
const CLAUSE_END = /[,;:—–-]["')\]]*?$/;

export function tokenize(text) {
  return String(text ?? "")
    .replace(/\r/g, "")
    .split(/\n{2,}/)
    .flatMap((para, p, arr) => {
      const words = para.split(/\s+/).filter(Boolean);
      const last = p === arr.length - 1;
      return words.map((w, i) => ({
        text: w,
        endParagraph: i === words.length - 1 && !last,
        endSentence: SENTENCE_END.test(w),
        endClause: CLAUSE_END.test(w),
      }));
    });
}

export function beatMultiplier(tok) {
  if (tok.endSentence) return BEATS.period;
  if (tok.endParagraph) return BEATS.paragraph;
  if (tok.endClause) return BEATS.comma;
  return BEATS.word;
}

export function delayMs(tok, wpm) {
  const base = 60000 / Math.max(60, wpm);
  const long = tok.text.length > 8 ? BEATS.longWordExtra : 0;
  return base * (beatMultiplier(tok) + long);
}

export function splitWord(word) {
  const idx = Math.max(
    1,
    Math.min(word.length - 1, Math.round(word.length * PIVOT_RATIO)),
  );
  return [word.slice(0, idx), word.slice(idx)];
}

// Groups incoming stream chunks into displayable tokens without waiting for
// a word boundary when the chunk itself ends the flow.
const CLAUSE_MARK = /[,;:]$/;
const STREAM_SENT_END = /^(?:.*[.!?…])["')\]]*$/;

export function tokenBuf() {
  const out = [];
  let pending = "";
  const emit = (word, sep) =>
    out.push({
      text: word,
      endParagraph: sep === "\n\n",
      endSentence: STREAM_SENT_END.test(word) || sep === "\n\n",
      endClause: CLAUSE_MARK.test(word) || sep === "\n",
    });
  const upgrade = (sep) => {
    const lastTok = out[out.length - 1];
    if (!lastTok) return;
    if (sep.includes("\n\n")) lastTok.endParagraph = true;
    else if (sep.includes("\n")) lastTok.endClause = true;
  };
  return {
    push(chunk) {
      out.length = 0;
      pending += chunk.replace(/\r/g, "");
      const parts = pending.split(/(\s+)/);
      const last = parts.pop();
      if (/\s/.test(last)) {
        pending = "";
        upgrade(last);
      } else {
        pending = last;
      }
      let word = "";
      for (let i = 0; i < parts.length; i += 2) {
        if (parts[i]) {
          word += parts[i];
          emit(word, parts[i + 1] ?? "");
          word = "";
        }
      }
      return out.splice(0);
    },
    flush() {
      out.length = 0;
      if (pending) emit(pending, "");
      pending = "";
      return out.splice(0);
    },
  };
}

// Words-per-beat to keep speech roughly aligned with RSVP pace.
export function speechRate(wpm) {
  // Map 200..700 wpm to 0.75..1.6 SSML rate; clamp.
  const r = 0.75 + ((wpm - 200) / 500) * 0.85;
  return Math.min(1.6, Math.max(0.7, Math.round(r * 100) / 100));
}
