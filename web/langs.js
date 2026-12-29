// The languages the other person can speak, and their call page in each one.
export const LANGS = {
  es: { name: 'Spanish', speech: 'es-US', voices: ['es-US', 'es-MX', 'es-419'], Your: 'Su teléfono', dentist: 'Usted es el dentista', tap: 'Diga lo que quiera, o toque una frase', ringing: 'Su teléfono está sonando', Answer: 'Contestar', 'Hang up': 'Colgar', soon: 'Su teléfono sonará pronto', ready: 'La persona que llama se está preparando.', You: 'Usted', talk: 'Hable normalmente. Rook está escuchando.', rook: 'Rook está hablando', off: 'Micrófono apagado', on: 'Encender el micrófono', none: 'El micrófono no está disponible. Puede escribir.', type: 'O escriba aquí', Say: 'Decir', ended: 'Llamada terminada', back: 'Devolver la llamada', calling: 'Llamando…', privacy: 'Su navegador puede enviar su voz al servicio de reconocimiento de voz de la empresa que hizo su navegador. Rook transcribe y traduce lo que dice.' },
  fr: { name: 'French', speech: 'fr-FR', Your: 'Votre téléphone', dentist: 'Vous êtes le dentiste', tap: 'Dites ce que vous voulez, ou touchez une phrase', ringing: 'Votre téléphone sonne', Answer: 'Répondre', 'Hang up': 'Raccrocher', soon: 'Votre téléphone va bientôt sonner', ready: 'La personne qui appelle se prépare.', You: 'Vous', talk: 'Parlez normalement. Rook écoute.', rook: 'Rook parle', off: 'Micro coupé', on: 'Activer le micro', none: 'Le micro n’est pas disponible. Vous pouvez écrire.', type: 'Ou écrivez ici', Say: 'Dire', ended: 'Appel terminé', back: 'Rappeler', calling: 'Appel en cours…', privacy: 'Votre navigateur peut envoyer votre voix au service de reconnaissance vocale de l’entreprise qui l’a créé. Rook transcrit et traduit vos paroles.' },
};
const EN = { Your: 'Your phone', dentist: 'You are the dentist', tap: 'Say your own words, or tap one', ringing: 'Your phone is ringing', Answer: 'Answer', 'Hang up': 'Hang up', soon: 'Your phone will ring soon', ready: 'The caller is getting ready.', You: 'You', talk: 'Just talk. Rook is listening.', rook: 'Rook is talking', off: 'Microphone off', on: 'Turn on the microphone', none: 'The microphone is off. You can type instead.', type: 'Or type', Say: 'Say', ended: 'Call ended', back: 'Call them back', calling: 'Calling them back…', privacy: 'Your browser may send your voice to its maker’s speech service.' };
export const words = lang => LANGS[lang] ?? EN;

/** Speaks with the browser's own voice for that language. Resolves when it has finished. */
export async function speak(text, lang) {
  const tag = LANGS[lang].speech, order = LANGS[lang].voices ?? [tag], s = speechSynthesis;
  if (!s.getVoices().length) await new Promise(r => { s.addEventListener('voiceschanged', r, { once: true }); setTimeout(r, 1500); });
  const fits = s.getVoices().filter(v => v.lang.replace('_', '-').toLowerCase().startsWith(lang)), novelty = /eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley/i;
  const rank = v => { const i = order.indexOf(v.lang.replace('_', '-')); return (i < 0 ? 50 : i * 2) + (v.localService ? 0 : 1) + (novelty.test(v.name) ? 20 : 0); }; // the right accent first, then a voice that works offline
  const voice = fits.sort((a, b) => rank(a) - rank(b))[0];
  if (!voice) throw new Error('no voice');
  await new Promise(r => { const u = new SpeechSynthesisUtterance(text); u.lang = voice.lang; u.rate = 1.1; u.voice = voice; u.onend = u.onerror = r; speak.now = u; s.speak(u); setTimeout(r, 4000 + text.length * 130); }); // some browsers never report the end
}
export const hush = () => speechSynthesis.cancel();
