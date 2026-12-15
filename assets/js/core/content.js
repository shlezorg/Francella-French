// Everything the public site says about Lochana and the academy lives here,
// so approved wording can be changed in one place.
//
// RULE: only switch `approved: true` on (or fill in a value) once Lochana has
// confirmed it. Unapproved items are hidden from visitors, never shown as fact.

export const SITE = {
  name: 'Françella French Academy',
  teacher: 'Lochana Chandrakumara',
  whatsappNumber: '94767018670',        // from the original site
  phoneDisplay: '076 701 8670',          // from the original site
  // The original footer listed info@francellafrench.com. Hidden until the
  // mailbox is confirmed to exist.
  email: { value: 'info@francellafrench.com', approved: false },
};

// Studies wording. The original site used two different phrasings
// ("BA (Hons) French University of Kelaniya" and "BA (Hons) Undergraduate in
// French – University of Kelaniya"). The second, more careful wording is used
// everywhere until Lochana confirms the exact form.
export const CREDENTIAL = {
  text: 'BA (Hons) undergraduate in French, University of Kelaniya',
  short: 'Reading French at the University of Kelaniya',
  // Shown, because it is already on the live site; listed in the README for
  // Lochana to confirm the exact form.
  confirmed: false,
};

// Bio copy. Based only on what the original site already said.
export const BIO = {
  intro:
    "Hi! I'm Lochana Chandrakumara. I teach French to school students and adults, " +
    'from a first bonjour to exam preparation, and I keep every class small, clear and encouraging.',
  // Shown on the teacher profile. These four lines come from the original
  // About section and describe approach, not results.
  approach: [
    { title: 'Clear explanations', text: 'Grammar is broken into small steps with French examples you can say out loud.' },
    { title: 'Weekly practice', text: 'Short tasks, vocabulary sheets and dictations every week, so progress is steady rather than last-minute.' },
    { title: 'Local and international syllabuses', text: 'Lessons follow the Sri Lankan O/L and A/L syllabuses, Cambridge IGCSE, and the CEFR levels A1 and A2.' },
    { title: 'Personal attention', text: 'Feedback on written work and a record of each student’s progress that parents can follow.' },
  ],
  // Her own line from the original About section (shown; confirm wording).
  quote: { text: "Teaching is not just my profession, it's my passion.", confirmed: false },
  // PLACEHOLDER: years of experience, results and student numbers are hidden
  // until verified (the original page showed 200+ students, 5+ years).
  yearsTeaching: { value: null, approved: false },
};

// Testimonials from the original page are kept here but hidden until each
// student/parent has agreed to be quoted.
export const TESTIMONIALS = [
  { quote: "Madam's teaching is very clear and easy to understand. I improved a lot in speaking and writing.", name: 'Tharushi', course: 'A/L student', approved: false },
  { quote: 'The weekly tests and vocabulary sheets helped me a lot for my exams. Thank you Madam!', name: 'Kavindu', course: 'O/L student', approved: false },
  { quote: 'Very friendly and supportive classes. Now I can speak French confidently.', name: 'Nethmi', course: 'A2 student', approved: false },
];

export const STATS = [
  { value: '200+', label: 'Students taught', approved: false },
  { value: '5+', label: 'Years teaching', approved: false },
  { value: '6', label: 'Course tracks', approved: true }, // countable from the catalogue
];

// PLACEHOLDER: the original footer linked to facebook.com, instagram.com and
// youtube.com home pages. Add Françella's own profile URLs to show them.
export const SOCIAL = [
  { name: 'Facebook', url: '' },
  { name: 'Instagram', url: '' },
  { name: 'YouTube', url: '' },
];

export const approved = (list) => list.filter((x) => x.approved);

export function whatsappLink(message = '') {
  const text = message ? `?text=${encodeURIComponent(message)}` : '';
  return `https://wa.me/${SITE.whatsappNumber}${text}`;
}
