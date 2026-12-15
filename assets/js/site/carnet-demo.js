// Homepage taste of Le Carnet Françella using a few seeded words.
import { mountFlashcards } from '../components/flashcards.js';

const WORDS = [
  { french: 'enchanté(e)', english: 'nice to meet you', example_fr: 'Enchantée, je m’appelle Amaya.', example_en: 'Nice to meet you, my name is Amaya.' },
  { french: 'à bientôt', english: 'see you soon', example_fr: 'Merci pour le cours, à bientôt !', example_en: 'Thanks for the lesson, see you soon!' },
  { french: 'la rentrée', english: 'back-to-school day', example_fr: 'La rentrée est lundi prochain.', example_en: 'School starts again next Monday.' },
];

export function mountCarnetDemo(el) {
  mountFlashcards(el, WORDS);
}
