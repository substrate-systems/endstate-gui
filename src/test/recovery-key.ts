/** An invented recovery key: 24 words of the form that a real one has, "worda" to "wordx". */
export const KEY_WORDS = Array.from({ length: 24 }, (_, at) => `word${String.fromCharCode(97 + at)}`);
