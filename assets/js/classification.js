console.info("[Grand Library] classification.js loaded");

// Rule-based classification from Google Books categories, Open Library subjects,
// and (more cautiously) the book synopsis. This module does not save anything.

const SUBGENRE_GENRES = {
  "Epic Fantasy": "Fantasy", "High Fantasy": "Fantasy", "Dark Fantasy": "Fantasy",
  "Historical Fantasy": "Fantasy", "Gothic Fantasy": "Fantasy", "Romantasy": "Fantasy",
  "Sword and Sorcery": "Fantasy", "Mythic Fantasy": "Fantasy", "Portal Fantasy": "Fantasy",
  "Urban Fantasy": "Fantasy", "Military Fantasy": "Fantasy", "Cozy Fantasy": "Fantasy",
  "Gaslamp Fantasy": "Fantasy", "Fairy Tale Retellings": "Fantasy",
  "Progression Fantasy": "Fantasy", "Magical Realism": "Fantasy", "Science Fantasy": "Fantasy",

  "Space Opera": "Science Fiction", "Hard Science Fiction": "Science Fiction",
  "Cyberpunk": "Science Fiction", "Dystopian Fiction": "Science Fiction",
  "Post-Apocalyptic Fiction": "Science Fiction", "Time Travel": "Science Fiction",
  "Alternate History": "Science Fiction", "First Contact": "Science Fiction",

  "Ancient Historical Fiction": "Historical Fiction", "Medieval Historical Fiction": "Historical Fiction",
  "Renaissance Fiction": "Historical Fiction", "Victorian Fiction": "Historical Fiction",
  "20th-Century Historical Fiction": "Historical Fiction", "War Fiction": "Historical Fiction",

  "Detective Fiction": "Mystery & Thriller", "Police Procedural": "Mystery & Thriller",
  "Cosy Mystery": "Mystery & Thriller", "Hardboiled Mystery": "Mystery & Thriller",
  "Psychological Thriller": "Mystery & Thriller", "Legal Thriller": "Mystery & Thriller",
  "Political Thriller": "Mystery & Thriller", "True Crime": "Mystery & Thriller",

  "Gothic Horror": "Horror", "Supernatural Horror": "Horror",
  "Psychological Horror": "Horror", "Cosmic Horror": "Horror", "Folk Horror": "Horror",

  "Contemporary Romance": "Romance", "Historical Romance": "Romance",
  "Fantasy Romance": "Romance", "Paranormal Romance": "Romance",
  "Survival Adventure": "Adventure", "Exploration & Expeditions": "Adventure",

  "Biology": "Science", "Evolutionary Biology": "Science", "Genetics": "Science",
  "Ecology": "Science", "Physics": "Science", "Astronomy": "Science",
  "Neuroscience": "Science", "Popular Science": "Science",

  "Ancient History": "History", "Medieval History": "History", "Modern History": "History",
  "Military History": "History", "Social History": "History", "Cultural History": "History",
  "Economic History": "History",

  "Ethics": "Philosophy", "Political Philosophy": "Philosophy", "Metaphysics": "Philosophy",
  "Epistemology": "Philosophy",

  "Cognitive Psychology": "Psychology", "Social Psychology": "Psychology",
  "Developmental Psychology": "Psychology", "Clinical Psychology": "Psychology",

  "Public Health": "Medicine & Health", "Nutrition": "Medicine & Health",
  "Medical History": "Medicine & Health", "Mental Health": "Medicine & Health",

  "Political Theory": "Politics & Society", "International Relations": "Politics & Society",
  "Sociology": "Politics & Society", "Anthropology": "Politics & Society",
  "Public Policy": "Politics & Society",

  "Autobiography": "Biography & Memoir", "Memoir": "Biography & Memoir",
  "Historical Biography": "Biography & Memoir",

  "Personal Finance": "Economics & Business", "Macroeconomics": "Economics & Business",
  "Entrepreneurship": "Economics & Business", "Management": "Economics & Business",

  "Artificial Intelligence": "Technology & Computing", "Programming": "Technology & Computing",
  "Cybersecurity": "Technology & Computing",

  "Comparative Religion": "Religion & Spirituality", "Theology": "Religion & Spirituality",
  "Mythology & Folklore": "Religion & Spirituality", "Religious History": "Religion & Spirituality",

  "Climate Science": "Nature & Environment", "Conservation": "Nature & Environment",
  "Zoology": "Nature & Environment", "Natural History": "Nature & Environment",

  "Productivity": "Self-Development", "Habits & Behaviour Change": "Self-Development",
  "Art History": "Art & Culture", "Architecture": "Art & Culture",
  "Teaching & Learning": "Education & Reference", "Travel Writing": "Travel & Geography",
  "Geography": "Travel & Geography", "Poetry": "Poetry & Drama", "Drama": "Poetry & Drama",
  "Manga": "Comics & Graphic Novels", "Middle Grade": "Children & Young Adult",
  "Young Adult": "Children & Young Adult"
};

const GENRE_ALIASES = {
  "Science Fiction": ["sci fi", "sci-fi", "sf"],
  "Historical Fiction": ["historical novel", "historical novels"],
  "Science": ["science writing", "popular science", "scientific work"],
  "Literary Fiction": ["literary novel", "literary novels"],
  "Mystery & Thriller": ["mystery", "mysteries", "thriller", "thrillers", "crime fiction"],
  "Politics & Society": ["political science", "social sciences", "social science", "political theory"],
  "Biography & Memoir": ["biography", "biographies", "autobiography", "memoir", "memoirs"],
  "Economics & Business": ["economics", "business", "finance"],
  "Technology & Computing": ["technology", "computers", "computer science"],
  "Religion & Spirituality": ["religion", "spirituality", "theology"],
  "Nature & Environment": ["environmental science", "environmental studies", "ecology", "conservation"],
  "Education & Reference": ["education", "reference"]
};

const SUBGENRE_ALIASES = {
  "Epic Fantasy": ["epic fantasy", "high epic fantasy"],
  "High Fantasy": ["high fantasy"],
  "Dark Fantasy": ["dark fantasy"],
  "Historical Fantasy": ["historical fantasy"],
  "Gothic Fantasy": ["gothic fantasy"],
  "Romantasy": ["romantasy", "romantic fantasy"],
  "Sword and Sorcery": ["sword and sorcery", "sword & sorcery"],
  "Mythic Fantasy": ["mythic fantasy", "mythological fantasy"],
  "Portal Fantasy": ["portal fantasy"],
  "Urban Fantasy": ["urban fantasy"],
  "Military Fantasy": ["military fantasy"],
  "Cozy Fantasy": ["cozy fantasy", "cosy fantasy"],
  "Gaslamp Fantasy": ["gaslamp fantasy"],
  "Fairy Tale Retellings": ["fairy tale retellings", "fairy tales", "fairy tale"],
  "Progression Fantasy": ["progression fantasy", "cultivation fantasy"],
  "Magical Realism": ["magical realism"],
  "Science Fantasy": ["science fantasy"],
  "Space Opera": ["space opera"],
  "Hard Science Fiction": ["hard science fiction"],
  "Cyberpunk": ["cyberpunk"],
  "Dystopian Fiction": ["dystopian", "dystopia"],
  "Post-Apocalyptic Fiction": ["post apocalyptic", "post-apocalyptic", "apocalyptic fiction"],
  "Time Travel": ["time travel", "time-travel"],
  "Alternate History": ["alternate history", "alternative history"],
  "First Contact": ["first contact", "contact with extraterrestrial"],
  "Ancient Historical Fiction": ["ancient historical fiction"],
  "Medieval Historical Fiction": ["medieval historical fiction", "medieval", "12th century", "twelfth century", "middle ages"],
  "Renaissance Fiction": ["renaissance fiction"],
  "Victorian Fiction": ["victorian fiction"],
  "20th-Century Historical Fiction": ["20th century historical fiction", "twentieth century historical fiction"],
  "War Fiction": ["war fiction", "war novels"],
  "Detective Fiction": ["detective fiction", "detective stories"],
  "Police Procedural": ["police procedural"],
  "Cosy Mystery": ["cosy mystery", "cozy mystery"],
  "Hardboiled Mystery": ["hardboiled mystery", "hard-boiled mystery"],
  "Psychological Thriller": ["psychological thriller"],
  "Legal Thriller": ["legal thriller"],
  "Political Thriller": ["political thriller"],
  "True Crime": ["true crime"],
  "Gothic Horror": ["gothic horror"],
  "Supernatural Horror": ["supernatural horror"],
  "Psychological Horror": ["psychological horror"],
  "Cosmic Horror": ["cosmic horror", "lovecraftian horror"],
  "Folk Horror": ["folk horror"],
  "Contemporary Romance": ["contemporary romance"],
  "Historical Romance": ["historical romance"],
  "Fantasy Romance": ["fantasy romance"],
  "Paranormal Romance": ["paranormal romance"],
  "Survival Adventure": ["survival adventure", "survival"],
  "Exploration & Expeditions": ["exploration", "expeditions", "exploration and travel"],
  "Evolutionary Biology": ["evolutionary biology", "evolution", "natural selection", "neo-darwinism", "neo darwinism", "darwinian evolution"],
  "Biology": ["biology", "biological sciences"],
  "Genetics": ["genetics", "genomics", "heredity", "gene replication", "gene's eye view", "genes eye view", "gene centred", "gene centered", "genes"],
  "Ecology": ["ecology", "ecosystems"],
  "Physics": ["physics"],
  "Astronomy": ["astronomy", "astrophysics", "space science"],
  "Neuroscience": ["neuroscience", "brain science"],
  "Popular Science": ["popular science", "popular works"],
  "Ancient History": ["ancient history"],
  "Medieval History": ["medieval history", "middle ages"],
  "Modern History": ["modern history"],
  "Military History": ["military history"],
  "Social History": ["social history"],
  "Cultural History": ["cultural history"],
  "Economic History": ["economic history"],
  "Political Philosophy": ["political philosophy"],
  "Metaphysics": ["metaphysics"],
  "Epistemology": ["epistemology", "theory of knowledge"],
  "Cognitive Psychology": ["cognitive psychology", "cognition"],
  "Social Psychology": ["social psychology"],
  "Developmental Psychology": ["developmental psychology"],
  "Clinical Psychology": ["clinical psychology"],
  "Public Health": ["public health"],
  "Nutrition": ["nutrition", "dietetics"],
  "Medical History": ["medical history", "history of medicine"],
  "Mental Health": ["mental health", "psychiatry"],
  "Political Theory": ["political theory", "political ideologies"],
  "International Relations": ["international relations", "foreign relations"],
  "Sociology": ["sociology"],
  "Anthropology": ["anthropology"],
  "Public Policy": ["public policy", "government policy"],
  "Autobiography": ["autobiography", "autobiographies"],
  "Memoir": ["memoir", "memoirs"],
  "Historical Biography": ["historical biography"],
  "Personal Finance": ["personal finance", "money management"],
  "Macroeconomics": ["macroeconomics", "macroeconomy"],
  "Entrepreneurship": ["entrepreneurship", "startups"],
  "Management": ["management", "leadership and management"],
  "Artificial Intelligence": ["artificial intelligence", "machine learning", "ai"],
  "Programming": ["programming", "software development", "computer programming"],
  "Cybersecurity": ["cybersecurity", "computer security", "information security"],
  "Comparative Religion": ["comparative religion", "world religions"],
  "Theology": ["theology"],
  "Mythology & Folklore": ["mythology", "folklore", "legends"],
  "Religious History": ["religious history", "history of religion"],
  "Climate Science": ["climate science", "climatology", "global warming"],
  "Conservation": ["conservation", "wildlife conservation"],
  "Zoology": ["zoology", "animal biology"],
  "Natural History": ["natural history"],
  "Productivity": ["productivity", "time management"],
  "Habits & Behaviour Change": ["habits", "behavior change", "behaviour change"],
  "Art History": ["art history"],
  "Architecture": ["architecture"],
  "Teaching & Learning": ["teaching", "learning", "pedagogy"],
  "Travel Writing": ["travel writing", "travel literature"],
  "Geography": ["geography"],
  "Poetry": ["poetry", "poems"],
  "Drama": ["drama", "plays"],
  "Manga": ["manga"],
  "Middle Grade": ["middle grade"],
  "Young Adult": ["young adult", "ya fiction"]
};

const THEME_ALIASES = {
  "Politics": ["politics", "political"],
  "Royalty": ["royalty", "monarchy", "monarch", "king", "queen", "kings", "queens"],
  "Dynasties": ["dynasty", "dynasties", "royal family", "royal families"],
  "Court Intrigue": ["court intrigue", "palace intrigue"],
  "War": ["war", "warfare", "armed conflict"],
  "Magic": ["magic", "sorcery", "wizardry", "witchcraft"],
  "Dragons": ["dragon", "dragons"],
  "Prophecy": ["prophecy", "prophecies", "prophesy"],
  "Religion": ["religion", "religious faith", "priory", "monastery", "cathedral"],
  "Mythology": ["mythology", "mythological", "myths"],
  "Found Family": ["found family"],
  "Romance": ["romance", "romantic love"],
  "Betrayal": ["betrayal", "betrayals"],
  "Revenge": ["revenge", "vengeance"],
  "Coming of Age": ["coming of age", "bildungsroman"],
  "Good vs Evil": ["good versus evil", "good vs evil", "battle between good and evil"],
  "Survival": ["survival", "survive"],
  "Adventure": ["adventure", "adventures"],
  "Power": ["power", "authority", "political power"],
  "Corruption": ["corruption", "corrupt"],
  "Justice": ["justice", "injustice"],
  "Freedom": ["freedom", "liberty"],
  "Oppression": ["oppression", "oppressed"],
  "Class & Inequality": ["class inequality", "social inequality", "class struggle", "wealth inequality"],
  "Colonialism": ["colonialism", "colonial"],
  "Imperialism": ["imperialism", "empire building"],
  "Identity": ["identity", "self identity"],
  "Belonging": ["belonging", "alienation"],
  "Memory": ["memory", "memories", "recollection"],
  "Time": ["time", "temporality"],
  "Fate & Free Will": ["fate", "free will", "destiny"],
  "Ethics": ["ethics", "ethical"],
  "Morality": ["morality", "moral"],
  "Faith & Doubt": ["faith", "doubt", "belief and doubt"],
  "Love": ["love", "affection"],
  "Friendship": ["friendship", "friends"],
  "Family": ["family", "families"],
  "Parenthood": ["parenthood", "parenting", "motherhood", "fatherhood"],
  "Grief": ["grief", "bereavement"],
  "Loss": ["loss", "absence"],
  "Trauma": ["trauma", "traumatic"],
  "Resilience": ["resilience", "perseverance"],
  "Hope": ["hope", "optimism"],
  "Fear": ["fear", "terror"],
  "Ambition": ["ambition", "ambitious"],
  "Greed": ["greed", "avarice"],
  "Sacrifice": ["sacrifice", "self sacrifice"],
  "Redemption": ["redemption", "atonement"],
  "Forgiveness": ["forgiveness", "forgive"],
  "Loyalty": ["loyalty", "allegiance"],
  "Trust": ["trust", "distrust"],
  "Deception": ["deception", "deceit", "lies", "lying"],
  "Secrets": ["secrets", "secret"],
  "Knowledge": ["knowledge", "understanding"],
  "Education": ["education", "learning"],
  "Curiosity": ["curiosity", "inquiry"],
  "Science": ["science", "scientific method"],
  "Evolution": ["evolution", "evolutionary"],
  "Genetics": ["genetics", "genes", "heredity", "gene replication", "gene's eye view", "genes eye view"],
  "Natural Selection": ["natural selection", "survival of the fittest"],
  "Human Behaviour": ["human behavior", "human behaviour", "human nature"],
  "Consciousness": ["consciousness", "self awareness"],
  "Intelligence": ["intelligence", "cognition"],
  "Technology": ["technology", "technological change"],
  "Artificial Intelligence": ["artificial intelligence", "machine learning"],
  "Privacy": ["privacy", "personal data"],
  "Surveillance": ["surveillance", "mass surveillance"],
  "Nature": ["nature", "natural world"],
  "Environment": ["environment", "environmental"],
  "Climate Change": ["climate change", "global warming"],
  "Biodiversity": ["biodiversity", "species diversity"],
  "Animals": ["animals", "wildlife"],
  "Exploration": ["exploration", "discovery"],
  "Peace": ["peace", "pacifism"],
  "Revolution": ["revolution", "revolutionary"],
  "Resistance": ["resistance", "rebellion", "rebellious"],
  "Leadership": ["leadership", "leaders"],
  "Migration": ["migration", "immigration", "emigration"],
  "Culture": ["culture", "cultural identity"],
  "Tradition": ["tradition", "customs"],
  "Creativity": ["creativity", "creative expression"],
  "Death & Mortality": ["death", "mortality", "dying"],
  "Community": ["community", "communities"],
  "Mental Health": ["mental health", "psychological well being"],
  "Health": ["health", "wellbeing", "well being"],
  "Wealth": ["wealth", "riches"],
  "Work": ["work", "labour", "labor"],
  "Capitalism": ["capitalism", "capitalist"],
  "Economics": ["economics", "economic systems"],
  "Media": ["media", "mass media"],
  "Propaganda": ["propaganda", "disinformation"]
};

function normalise(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function includesPhrase(haystack, phrase) {
  const text = ` ${normalise(haystack)} `;
  const needle = ` ${normalise(phrase)} `;
  return needle.length > 2 && text.includes(needle);
}

function catalogueMatches(metadata, taxonomy, aliases) {
  const categories = (metadata?.categories || []).filter(Boolean);
  const haystack = categories.join(" | ");
  const matches = [];

  for (const item of taxonomy || []) {
    const name = typeof item === "string" ? item : item.name;
    if (!name) continue;
    const phrases = [name, ...(aliases[name] || [])];
    const matched = categories.some(category => {
      // "Biography & Autobiography" is a broad catalogue heading, not proof
      // that the subject wrote their own life story.
      if (
        name === "Autobiography" &&
        normalise(category) === normalise("Biography & Autobiography")
      ) return false;
      return phrases.some(phrase => includesPhrase(category, phrase));
    });
    if (matched) matches.push(name);
  }

  return { matches, haystack };
}

const GENERIC_SYNOPSIS_THEMES = new Set([
  "Adventure", "Animals", "Community", "Culture", "Death & Mortality", "Education", "Friendship",
  "Economics", "Family", "Fear", "Health", "Hope", "Identity", "Knowledge",
  "Love", "Media", "Memory", "Nature", "Politics", "Power", "Religion",
  "Science", "Secrets", "Survival", "Technology", "Time", "Trust", "War", "Work"
]);

function descriptionMatches(metadata, taxonomy, aliases) {
  const description = metadata?.description || "";
  if (!description) return [];
  return (taxonomy || []).filter(name => {
    if (GENERIC_SYNOPSIS_THEMES.has(name)) return false;
    return [name, ...(aliases[name] || [])].some(phrase => includesPhrase(description, phrase));
  });
}

function contextualSubgenreMatches(metadata) {
  const description = metadata?.description || "";
  const matches = [];

  // A detective/crime classification needs multiple independent clues;
  // a lone mention of a murder or investigation is not enough.
  const detectiveClues = [
    "disappearance", "murder", "investigation", "detective",
    "crime", "solve the mystery", "find the truth", "killer"
  ];
  if (detectiveClues.filter(clue => includesPhrase(description, clue)).length >= 2) {
    matches.push("Detective Fiction");
  }

  // Space opera is suggested only when the synopsis combines a spacefaring
  // setting with a broad interstellar/universe-scale scope.
  const spaceOperaClues = [
    "known universe", "across the universe", "interstellar",
    "galactic", "space empire", "across the galaxy"
  ];
  const hasPlanetaryOrSpaceSetting = [
    "planet", "space", "galaxy", "universe", "star system"
  ].some(clue => includesPhrase(description, clue));
  if (
    hasPlanetaryOrSpaceSetting &&
    spaceOperaClues.filter(clue => includesPhrase(description, clue)).length >= 1
  ) {
    matches.push("Space Opera");
  }

  return matches;
}

export function suggestBookClassification(metadata, settings = {}) {
  const genres = (settings.genres || []).map(item =>
    typeof item === "string" ? item : item.name
  ).filter(Boolean);
  const subgenres = settings.subgenres || [];
  const themes = settings.themes || [];

  const categoryGenres = catalogueMatches(metadata, genres, GENRE_ALIASES).matches;
  const synopsisGenres = descriptionMatches(metadata, genres, GENRE_ALIASES);
  const categorySubgenres = catalogueMatches(metadata, subgenres, SUBGENRE_ALIASES).matches;
  const synopsisSubgenres = [
    ...descriptionMatches(metadata, subgenres, SUBGENRE_ALIASES),
    ...contextualSubgenreMatches(metadata).filter(name => subgenres.includes(name))
  ];
  const categoryThemes = catalogueMatches(metadata, themes, THEME_ALIASES).matches;
  const synopsisThemes = descriptionMatches(metadata, themes, THEME_ALIASES);

  const subgenreSuggestions = [...new Set([...categorySubgenres, ...synopsisSubgenres])];
  const inferredGenres = subgenreSuggestions
    .map(name => SUBGENRE_GENRES[name])
    .filter(Boolean);

  // A genre stated directly in the synopsis is stronger than a parent genre
  // inferred from a secondary subject such as architecture.
  const explicitGenres = [...new Set([...categoryGenres, ...synopsisGenres])];
  const genreSuggestions = explicitGenres.length
    ? explicitGenres
    : [...new Set(inferredGenres)];

  const themeSuggestions = [...new Set([...categoryThemes, ...synopsisThemes])];

  return {
    genres: genreSuggestions.map(name => ({
      name,
      confidence: categoryGenres.includes(name) ? "high" : "medium",
      source: categoryGenres.includes(name) ? "catalogue" : synopsisGenres.includes(name) ? "synopsis" : "subgenre"
    })),
    subgenres: subgenreSuggestions.map(name => ({
      name,
      confidence: categorySubgenres.includes(name) ? "high" : "medium",
      source: categorySubgenres.includes(name) ? "catalogue" : "synopsis"
    })),
    themes: themeSuggestions.map(name => ({
      name,
      confidence: categoryThemes.includes(name) ? "medium" : "low",
      source: categoryThemes.includes(name) ? "catalogue" : "synopsis"
    })),
    catalogueCategories: (metadata?.categories || []).filter(Boolean)
  };
}
