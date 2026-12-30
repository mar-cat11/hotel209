// The story's data in the language being shown. story.en.json replaces only strings the player reads; ids, rules and labels on
// 3D things stay as in story.json. Props and messages hold on to these objects, so a change of language alters them in place.
import {V} from './version.js';

const read = async name => (await fetch(name + V)).json();
export async function loadStory() {
  const [original, english] = await Promise.all([read('story.json'), read('story.en.json')]), data = structuredClone(original);
  // Every string that has a translation, as [where it lives, its Japanese owner, its English owner].
  const pairs = [
    ...Object.entries(english.items).map(([id, en]) => [data.items[id], original.items[id], en]),
    ...Object.entries(english.interactables).map(([id, en]) => [data, original].map(d => d.interactables.find(o => o.id === id)).concat(en)),
    ...Object.entries(english.doors).map(([id, en]) => [data.doors[id], original.doors[id], en]),
    ...english.hints.map((text, i) => [data.hints[i], original.hints[i], {text}]),
    [data.messages, original.messages, english.messages],
  ];
  return {data, speak(lang) {
    for (const [now, ja, en] of pairs) for (const k of Object.keys(en)) {
      if (lang === 'en') now[k] = structuredClone(en[k]);
      else if (k in ja) now[k] = structuredClone(ja[k]);
      else delete now[k];   // a line only English needs
    }
    document.documentElement.lang = lang; try { localStorage.setItem('hotel-lang', lang); } catch {}
  }};
}
