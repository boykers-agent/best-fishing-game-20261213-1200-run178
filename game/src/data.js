// Lantern Tide data: species, baits, tackle tiers, quests, weather.
// Depth zones: 0 surface, 1 mid-water, 2 deep, 3 the dark shelf.
// Times are minutes after midnight; a fishing day runs 06:00–20:00.

export const DEPTHS = ['Surface', 'Mid-water', 'Deep', 'Dark shelf'];
export const WEATHERS = [
  { id: 'sunny', label: '☀ Sunny', bite: 1.0, note: 'calm glass water' },
  { id: 'cloudy', label: '☁ Cloudy', bite: 1.15, note: 'fish rise under cloud' },
  { id: 'rain', label: '🌧 Rain', bite: 1.3, note: 'rain rings wake the lagoon' },
  { id: 'windy', label: '💨 Windy', bite: 0.85, note: 'chop hides the bobber' },
];

// rarity: 0 common, 1 uncommon, 2 rare, 3 legendary
// fight: stamina + surge pattern strength; baits: preferred bait ids
export const SPECIES = [
  { id: 'minnow', name: 'Moon Minnow', rarity: 0, depth: [0, 1], kg: [0.08, 0.35], value: 3, fight: 0.25, surge: 0.2, color: '#cfd8dc', belly: '#ffffff', fin: '#90a4ae', baits: ['worm', 'crumb'], hours: [360, 1200], blurb: 'A silver flicker that schools under the dock.' },
  { id: 'perch', name: 'Sunperch', rarity: 0, depth: [0, 1], kg: [0.3, 1.1], value: 6, fight: 0.4, surge: 0.3, color: '#ffb74d', belly: '#fff3e0', fin: '#e65100', baits: ['worm', 'spinner'], hours: [360, 1080], blurb: 'Warm as toast, bold as a market cat.' },
  { id: 'dace', name: 'Reed Dace', rarity: 0, depth: [1], kg: [0.25, 0.9], value: 6, fight: 0.38, surge: 0.35, color: '#a5d6a7', belly: '#f1f8e9', fin: '#2e7d32', baits: ['crumb', 'worm'], hours: [360, 1200], blurb: 'Hides in the reed shadows, darts at crumbs.' },
  { id: 'carp', name: 'Honey Carp', rarity: 0, depth: [1, 2], kg: [0.8, 3.2], value: 9, fight: 0.55, surge: 0.4, color: '#d4a017', belly: '#fff8e1', fin: '#8d6e00', baits: ['dough', 'crumb'], hours: [420, 1200], blurb: 'Slow, round and unbothered — until it runs.' },
  { id: 'trout', name: 'Coral Trout', rarity: 1, depth: [1, 2], kg: [0.6, 2.4], value: 14, fight: 0.65, surge: 0.55, color: '#ff8a65', belly: '#ffe0d6', fin: '#c63d17', baits: ['spinner', 'shrimp'], hours: [360, 720], blurb: 'Dawn hunter with ember spots; leaps when hooked.' },
  { id: 'bream', name: 'Lantern Bream', rarity: 1, depth: [2], kg: [0.7, 2.6], value: 15, fight: 0.6, surge: 0.45, color: '#ffd54f', belly: '#fffde7', fin: '#f9a825', baits: ['dough', 'worm'], hours: [600, 1200], blurb: 'Its flank glows like a paper lantern at dusk.' },
  { id: 'pike', name: 'Reed Pike', rarity: 1, depth: [0, 1], kg: [1.2, 4.5], value: 18, fight: 0.8, surge: 0.7, color: '#7cb342', belly: '#f0f4c3', fin: '#33691e', baits: ['spinner', 'minnowbait'], hours: [360, 1200], blurb: 'A green torpedo with a grin full of needles.' },
  { id: 'catfish', name: 'Mudwhisker', rarity: 1, depth: [2, 3], kg: [1.5, 6.0], value: 20, fight: 0.85, surge: 0.5, color: '#8d7b68', belly: '#d7ccc8', fin: '#4e342e', baits: ['shrimp', 'dough'], hours: [900, 1200], blurb: 'Bottom-dweller; pulls like a sunken cart.' },
  { id: 'koi', name: 'Ember Koi', rarity: 2, depth: [0, 1], kg: [1.0, 3.8], value: 34, fight: 0.75, surge: 0.6, color: '#ff7043', belly: '#ffffff', fin: '#bf360c', baits: ['dough', 'crumb'], hours: [480, 1140], blurb: 'A living festival flag. The market pays dearly.' },
  { id: 'eel', name: 'Glass Eel', rarity: 2, depth: [2, 3], kg: [0.5, 1.8], value: 32, fight: 0.7, surge: 0.85, color: '#80deea', belly: '#e0f7fa', fin: '#00838f', baits: ['shrimp', 'worm'], hours: [1020, 1200], blurb: 'Nearly invisible; fights in sudden ribbons.' },
  { id: 'sturgeon', name: 'Slate Sturgeon', rarity: 2, depth: [3], kg: [3.0, 9.0], value: 44, fight: 1.0, surge: 0.55, color: '#607d8b', belly: '#eceff1', fin: '#263238', baits: ['shrimp', 'minnowbait'], hours: [360, 1200], blurb: 'An armoured elder from the dark shelf.' },
  { id: 'marlin', name: 'Dart Marlin', rarity: 2, depth: [0], kg: [2.5, 7.5], value: 48, fight: 1.05, surge: 0.9, color: '#42a5f5', belly: '#e3f2fd', fin: '#0d47a1', baits: ['minnowbait', 'spinner'], hours: [540, 1020], blurb: 'Skims the surface like a thrown spear.' },
  { id: 'goldkoi', name: 'Golden Lantern Koi', rarity: 3, depth: [1], kg: [2.0, 5.5], value: 95, fight: 0.95, surge: 0.75, color: '#ffca28', belly: '#fff8e1', fin: '#ff8f00', baits: ['dough'], hours: [1020, 1200], blurb: 'Seen once a season, at dusk, by the lucky.' },
  { id: 'levi', name: 'Old Mother Tide', rarity: 3, depth: [3], kg: [8.0, 16.0], value: 130, fight: 1.35, surge: 0.95, color: '#26a69a', belly: '#e0f2f1', fin: '#004d40', baits: ['minnowbait', 'shrimp'], hours: [1080, 1200], blurb: 'The lagoon itself, wearing scales. Hold on.' },
];

export const RARITY = [
  { label: 'COMMON', color: '#7a8b8f' },
  { label: 'UNCOMMON', color: '#2e9e6b' },
  { label: 'RARE', color: '#3d7bd9' },
  { label: 'LEGENDARY', color: '#d98a06' },
];

export const BAITS = [
  { id: 'worm', name: '🪱 Worm', price: 3, note: 'the honest classic' },
  { id: 'crumb', name: '🍞 Crumb', price: 3, note: 'surface nibblers love it' },
  { id: 'dough', name: '🍡 Sweet dough', price: 6, note: 'carp, koi & bream' },
  { id: 'shrimp', name: '🦐 Shrimp', price: 9, note: 'deep-water delicacy' },
  { id: 'spinner', name: '✨ Spinner lure', price: 14, note: 'flash for hunters; reusable' },
  { id: 'minnowbait', name: '🐟 Live minnow', price: 12, note: 'pike & giants cannot resist' },
];

export const TACKLE = {
  rod: [
    { name: 'Bamboo rod', cast: 1.0, price: 0 },
    { name: 'Willow rod', cast: 1.18, price: 60 },
    { name: 'Carbon lantern rod', cast: 1.38, price: 150 },
  ],
  reel: [
    { name: 'Wooden reel', speed: 1.0, price: 0 },
    { name: 'Brass reel', speed: 1.25, price: 55 },
    { name: 'Clockwork reel', speed: 1.55, price: 140 },
  ],
  line: [
    { name: 'Hemp line', strength: 1.0, price: 0 },
    { name: 'Silk line', strength: 1.3, price: 50 },
    { name: 'Spider-silk line', strength: 1.65, price: 130 },
  ],
};

export const QUESTS = [
  { id: 'first5', name: 'First basket', desc: 'Catch 5 fish', goal: 5, reward: 25, metric: 'caught' },
  { id: 'basket15', name: 'Market morning', desc: 'Catch 15 fish in total', goal: 15, reward: 60, metric: 'caught' },
  { id: 'species6', name: 'Lagoon naturalist', desc: 'Discover 6 species', goal: 6, reward: 70, metric: 'species' },
  { id: 'species10', name: 'Field guide author', desc: 'Discover 10 species', goal: 10, reward: 140, metric: 'species' },
  { id: 'heavy', name: 'Heavy hands', desc: 'Land a fish over 4 kg', goal: 4, reward: 80, metric: 'heaviest' },
  { id: 'perfect5', name: 'Perfect timing', desc: 'Land 5 PERFECT strikes', goal: 5, reward: 65, metric: 'perfects' },
  { id: 'rare3', name: 'Rare company', desc: 'Catch 3 rare-or-better fish', goal: 3, reward: 110, metric: 'rare' },
  { id: 'rich', name: 'Lantern fund', desc: 'Earn 300 coins from selling', goal: 300, reward: 90, metric: 'earned' },
];
