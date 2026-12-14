console.info("[Grand Library] utils.js loaded");

// Convert configured hex colours to hue angles.
export function colorToHue(color, fallback = 215) {
  const value = String(color || "").trim().replace(/^#/, "");
  const hex = value.length === 3
    ? value.split("").map(x => x + x).join("")
    : value;

  if (!/^[0-9a-f]{6}$/i.test(hex)) return fallback;

  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;

  if (!delta) return fallback;

  const hue = max === r
    ? ((g - b) / delta) % 6
    : max === g
      ? (b - r) / delta + 2
      : (r - g) / delta + 4;

  return Math.round((hue * 60 + 360) % 360);
}

export function renderChip(label, hue = 215, variant = "soft", extraClass = "") {
  if (!label) return "";

  return `<span class="chip chip--${variant} ${extraClass}" style="--chip-hue:${Number(hue) || 0}"><span class="chip__dot" aria-hidden="true"></span>${escapeHtml(label)}</span>`;
}

export function ownershipHue(value) {
  const v = String(value || "").toLowerCase();

  return /not owned|wishlist|want/.test(v) ? 345
    : /borrow|loan/.test(v) ? 210
    : /unknown|verify/.test(v) ? 215
    : 145;
}

export function priorityHue(value) {
  const v = String(value || "").toLowerCase();

  return /high|urgent|first/.test(v) ? 8
    : /medium|normal/.test(v) ? 42
    : /low|later/.test(v) ? 145
    : 215;
}

export function semanticChipHue(label, type) {
  const value = String(label || "").toLowerCase();

  const rules = {
    subgenre: [
      [280, /fantasy|magic|mythic|fairy|sorcery|sword & sorcery|portal|gaslamp|flintlock|romantasy|gothic/],
      [210, /science fiction|sci-fi|cyberpunk|biopunk|steampunk|dieselpunk|solarpunk|space opera|post-apocalyptic|time travel|first contact/],
      [38, /historical|medieval|renaissance|victorian|regency|ancient world|western/],
      [8, /crime|thriller|noir|detective|mystery|espionage|spy|procedural|whodunit/],
      [340, /romance|romantic/],
      [250, /horror|occult|supernatural|cosmic|folk horror|body horror|slasher/],
      [145, /adventure|survival|exploration|travel|maritime|swashbuckler/],
      [195, /literary|realism|psychological|social realism|bildungsroman|epistolary|experimental/]
    ],

    theme: [
      [75, /politic|royalty|dynast|court intrigue|power|corruption|empire|conquest|leadership|ambition/],
      [280, /magic|dragon|prophecy|mytholog|religion|faith|god|deit|monster|immortal/],
      [210, /science|technology|artificial intelligence|humanity|progress/],
      [340, /romance|love|friendship|loyalty|family|parenthood|belonging|jealousy|forgiveness|betrayal|grief|loss/],
      [8, /revenge|war|violence|oppression|rebellion|revolution|conflict|justice|discrimination|prejudice/],
      [38, /social class|class conflict|colonialism|ancient civilisation|lost knowledge|forbidden knowledge/],
      [145, /nature|environment|survival|resistance|courage|honour|duty|sacrifice|exploration|adventure/],
      [195, /identity|coming of age|self-discovery|morality|good vs evil|redemption|fate|free will|transformation/],
      [250, /death|afterlife|isolation|dream|reality|apocalypse|parallel world|time|memory|obsession/]
    ]
  };

  const matchingRule = (rules[type] || [])
    .find(([, pattern]) => pattern.test(value));

  return matchingRule ? matchingRule[0] : 38;
}

export function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  }[c]));
}

export function optionsFrom(items) {
  return (items || []).map(item =>
    typeof item === "string" ? item : item.name
  );
}
