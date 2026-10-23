// ONE TV simulated catalog.
// Every brand, channel, team and title below is FICTIONAL and original, so the
// project and its demo video contain no third-party trademarks or copyrighted
// material. Real-brand voice aliases live in an optional, opt-in file
// (see src/core/demo-aliases.json and README -> "Brand names & trademarks").

export const APPS = [
  { id: 'lumeo',    name: 'Lumeo',          category: 'Movies & Series', hue: 262, aliases: ['movies app', 'movies', 'series'],        tagline: 'Stories worth staying up for' },
  { id: 'arena',    name: 'Arena Live',     category: 'Sports',          hue: 14,  aliases: ['arena', 'sports app', 'live sports app'], tagline: 'Every match, every angle' },
  { id: 'tunebox',  name: 'Tunebox',        category: 'Music',           hue: 172, aliases: ['music app', 'music', 'songs'],            tagline: 'Soundtrack for the room' },
  { id: 'tinyverse',name: 'Tinyverse',      category: 'Kids & Family',   hue: 44,  aliases: ['kids app', 'kids', 'cartoons'],           tagline: 'Safe, silly and curious' },
  { id: 'fitloop',  name: 'FitLoop',        category: 'Fitness',         hue: 336, aliases: ['fitness app', 'fitness', 'workout app'],  tagline: 'Move with the whole room' },
  { id: 'newsnow',  name: 'Newsroom Now',   category: 'News',            hue: 214, aliases: ['news app', 'newsroom now'],               tagline: 'The day, in focus' },
  { id: 'docuvia',  name: 'Docuvia',        category: 'Documentaries',   hue: 150, aliases: ['documentary app', 'documentaries'],       tagline: 'Real stories, real depth' },
  { id: 'cookline', name: 'Cookline',       category: 'Food',            hue: 24,  aliases: ['cooking app', 'cooking', 'food app'],     tagline: 'Dinner, solved' },
];

// Live channels delivered by the (simulated) cable box on HDMI 1.
// `group` marks channels that share a base name, so "Stadium Sports" resolves
// to the lowest-numbered member while "Stadium Sports 2" resolves exactly.
export const CHANNELS = [
  { number: 101, name: 'Daily One',          genre: 'General',  hue: 200, aliases: ['daily 1', 'daily'] },
  { number: 102, name: 'Newsroom 24',        genre: 'News',     hue: 214, aliases: ['newsroom', 'news channel', 'news 24'] },
  { number: 105, name: 'Stadium Sports 1',   genre: 'Sports',   hue: 14,  group: 'stadium sports', aliases: ['stadium sports one', 'sports one', 'sports'] },
  { number: 106, name: 'Stadium Sports 2',   genre: 'Sports',   hue: 28,  group: 'stadium sports', aliases: ['stadium sports two', 'sports two'] },
  { number: 107, name: 'Stadium Cricket HD', genre: 'Sports',   hue: 96,  aliases: ['stadium cricket', 'cricket channel', 'cricket hd'] },
  { number: 110, name: 'Cinema Gold',        genre: 'Movies',   hue: 42,  aliases: ['cinema', 'movie channel'] },
  { number: 115, name: 'Kids Planet',        genre: 'Kids',     hue: 300, aliases: ['kids channel', 'cartoon channel'] },
  { number: 120, name: 'Wave Music',         genre: 'Music',    hue: 180, aliases: ['wave', 'music channel'] },
  { number: 125, name: 'Wild Earth',         genre: 'Nature',   hue: 140, aliases: ['wild', 'nature channel'] },
  { number: 130, name: 'Home Kitchen',       genre: 'Food',     hue: 24,  aliases: ['kitchen', 'cooking channel', 'food channel'] },
  { number: 135, name: 'Giggle TV',          genre: 'Comedy',   hue: 330, aliases: ['giggle', 'comedy channel'] },
];

export const DEVICES = [
  { id: 'tv',       name: 'ONE TV',               type: 'tv',       power: 'on',      connected: true,  note: '4K · Fire OS simulator' },
  { id: 'cablebox', name: 'Cable Box',            type: 'cablebox', power: 'on',      connected: true,  hdmi: 1, cec: true,  signal: 'locked', aliases: ['cable', 'set top box', 'set-top box', 'tv box', 'cable box'] },
  { id: 'console',  name: 'Game Console',         type: 'console',  power: 'standby', connected: true,  hdmi: 2, cec: true,  aliases: ['console', 'game console', 'gaming', 'games', 'game'] },
  { id: 'laptop',   name: 'Laptop',               type: 'laptop',   power: 'on',      connected: false, hdmi: 3, cec: false, aliases: ['laptop', 'computer', 'pc'] },
  { id: 'player',   name: 'Media Player',         type: 'player',   power: 'off',     connected: true,  hdmi: 4, cec: false, aliases: ['media player', 'blu ray', 'bluray', 'disc player', 'dvd'] },
  { id: 'soundbar', name: 'Soundbar',             type: 'soundbar', power: 'on',      connected: true,  note: 'HDMI ARC', aliases: ['soundbar', 'speakers'] },
  { id: 'speaker',  name: 'Living Room Speaker',  type: 'speaker',  power: 'on',      connected: true,  alexa: true, note: 'Alexa+ voice endpoint', aliases: ['speaker', 'echo'] },
];

// kind: movie | series | live | music | kids | fitness | news | doc | cooking
export const CONTENT = [
  // Lumeo
  { id: 'neon-harbor',        appId: 'lumeo', kind: 'series', title: 'Neon Harbor',                 year: 2026, runtime: 52, genres: ['Thriller', 'Crime'],        tags: ['series', 'detective', 'night', 'city'],       hue: 268, synopsis: 'A tide-worn detective chases a smuggling ring through a city that never turns its lights off.' },
  { id: 'glass-orchard',      appId: 'lumeo', kind: 'movie',  title: 'The Glass Orchard',           year: 2025, runtime: 118, genres: ['Drama'],                   tags: ['movie', 'family', 'secrets'],                 hue: 150, synopsis: 'Three generations fight to keep a greenhouse and a family secret from shattering.' },
  { id: 'midnight-cartos',    appId: 'lumeo', kind: 'movie',  title: 'Midnight Cartographers',      year: 2026, runtime: 134, genres: ['Sci-Fi', 'Adventure'],     tags: ['movie', 'space', 'maps', 'scifi', 'science fiction'], hue: 232, synopsis: 'Mapmakers of a drifting colony ship discover a coastline that should not exist.' },
  { id: 'salt-ember',         appId: 'lumeo', kind: 'movie',  title: 'Salt & Ember',                year: 2024, runtime: 104, genres: ['Romance'],                 tags: ['movie', 'love', 'romcom'],                    hue: 8,   synopsis: 'Two rival chefs share one kitchen for one very long summer.' },
  { id: 'paper-moons',        appId: 'lumeo', kind: 'series', title: 'Paper Moons',                 year: 2026, runtime: 28, genres: ['Comedy'],                   tags: ['series', 'sitcom', 'funny', 'laugh'],         hue: 52,  synopsis: 'A struggling puppet theatre and the neighbours who refuse to let it close.' },
  { id: 'static-bloom',       appId: 'lumeo', kind: 'movie',  title: 'Static Bloom',                year: 2025, runtime: 97, genres: ['Mystery'],                  tags: ['movie', 'radio', 'suspense'],                 hue: 320, synopsis: 'A night-shift radio host hears her own voice on a frequency nobody owns.' },
  // Arena Live
  { id: 'live-cricket',       appId: 'arena', kind: 'live',   title: 'Harbor XI vs Highland XI',    year: 2026, runtime: 240, genres: ['Sports', 'Cricket'],       tags: ['cricket', 'match', 'live', 't20', 'sports'],  hue: 96,  channel: 107, synopsis: 'Live T20 showdown: the league leaders meet in a floodlit decider.' },
  { id: 'live-football',      appId: 'arena', kind: 'live',   title: 'Riverside FC vs Northgate United', year: 2026, runtime: 120, genres: ['Sports', 'Football'], tags: ['football', 'soccer', 'match', 'live', 'sports'], hue: 130, channel: 106, synopsis: 'Live league football: derby day at the Riverside stadium.' },
  { id: 'last-over',          appId: 'arena', kind: 'movie',  title: 'Last Over: Cricket Classics', year: 2023, runtime: 58, genres: ['Sports', 'Cricket'],        tags: ['cricket', 'highlights', 'classic', 'sports'], hue: 88,  synopsis: 'Six tense finishes that were decided on the final ball.' },
  { id: 'top-goals',          appId: 'arena', kind: 'movie',  title: 'Top 10 Goals of the Season',  year: 2026, runtime: 24, genres: ['Sports', 'Football'],       tags: ['football', 'soccer', 'highlights', 'goals', 'sports'], hue: 120, synopsis: 'Curlers, volleys and one goal from the halfway line.' },
  { id: 'court-kings',        appId: 'arena', kind: 'movie',  title: 'Court Kings: Finals Replay',  year: 2026, runtime: 142, genres: ['Sports', 'Basketball'],    tags: ['basketball', 'replay', 'finals', 'sports'],  hue: 24,  synopsis: 'The full replay of last night\'s championship decider.' },
  // Tunebox
  { id: 'sunrise-sessions',   appId: 'tunebox', kind: 'music', title: 'Sunrise Sessions',          year: 2026, runtime: 62, genres: ['Playlist', 'Chill'],        tags: ['music', 'playlist', 'morning', 'chill', 'relax'], hue: 38, synopsis: 'Warm, slow-building tracks for the first coffee of the day.' },
  { id: 'lofi-late',          appId: 'tunebox', kind: 'music', title: 'Lo-fi Late Night',          year: 2026, runtime: 90, genres: ['Playlist', 'Lo-fi'],        tags: ['music', 'lofi', 'study', 'focus', 'chill'],   hue: 250, synopsis: 'Dusty beats for deep focus and quiet evenings.' },
  { id: 'acoustic-evenings',  appId: 'tunebox', kind: 'music', title: 'Acoustic Evenings',         year: 2025, runtime: 74, genres: ['Playlist', 'Acoustic'],     tags: ['music', 'acoustic', 'guitar', 'dinner', 'relax'], hue: 28, synopsis: 'Unplugged sets recorded live in small rooms.' },
  // Tinyverse
  { id: 'captain-pebble',     appId: 'tinyverse', kind: 'kids', title: 'Captain Pebble\'s Big Day', year: 2026, runtime: 22, genres: ['Kids', 'Animation'],     tags: ['kids', 'cartoon', 'animation', 'children'],   hue: 196, synopsis: 'A very small sea captain with a very big plan.' },
  { id: 'moonlight-bakers',   appId: 'tinyverse', kind: 'kids', title: 'The Moonlight Bakers',      year: 2025, runtime: 24, genres: ['Kids', 'Family'],        tags: ['kids', 'cartoon', 'family', 'baking'],        hue: 290, synopsis: 'Forest animals bake the night away, one bread at a time.' },
  // FitLoop
  { id: 'full-body-burn',     appId: 'fitloop', kind: 'fitness', title: '20-Minute Full Body Burn', year: 2026, runtime: 20, genres: ['Fitness', 'HIIT'],        tags: ['fitness', 'workout', 'exercise', 'hiit', 'cardio'], hue: 350, synopsis: 'No equipment, no excuses, twenty minutes.' },
  { id: 'morning-yoga',       appId: 'fitloop', kind: 'fitness', title: 'Morning Yoga Flow',        year: 2026, runtime: 30, genres: ['Fitness', 'Yoga'],        tags: ['fitness', 'yoga', 'stretch', 'morning', 'relax'], hue: 168, synopsis: 'A gentle flow to wake the body and settle the mind.' },
  // Newsroom Now
  { id: 'world-in-60',        appId: 'newsnow', kind: 'news', title: 'World in 60 Minutes',        year: 2026, runtime: 60, genres: ['News'],                   tags: ['news', 'world', 'headlines', 'current affairs'], hue: 214, synopsis: 'The day\'s biggest stories, explained without the noise.' },
  { id: 'markets-tonight',    appId: 'newsnow', kind: 'news', title: 'Markets Tonight',            year: 2026, runtime: 30, genres: ['News', 'Business'],       tags: ['news', 'business', 'markets', 'finance'],     hue: 190, synopsis: 'Closing bells, currencies and the numbers behind them.' },
  // Docuvia
  { id: 'edge-of-reef',       appId: 'docuvia', kind: 'doc', title: 'Edge of the Reef',            year: 2025, runtime: 86, genres: ['Documentary', 'Nature'],  tags: ['documentary', 'nature', 'ocean', 'wildlife'], hue: 186, synopsis: 'A year on the most fragile coastline on Earth.' },
  { id: 'inside-pavilion',    appId: 'docuvia', kind: 'doc', title: 'Inside the Pavilion: A Cricket Story', year: 2024, runtime: 74, genres: ['Documentary', 'Cricket'], tags: ['documentary', 'cricket', 'history', 'sports'], hue: 100, synopsis: 'The people, rituals and rivalries behind a century-old ground.' },
  { id: 'deep-winter',        appId: 'docuvia', kind: 'doc', title: 'Deep Winter',                 year: 2026, runtime: 92, genres: ['Documentary', 'Adventure'], tags: ['documentary', 'snow', 'expedition', 'adventure'], hue: 205, synopsis: 'Four explorers, one polar night, no way out but forward.' },
  // Cookline
  { id: 'street-food',        appId: 'cookline', kind: 'cooking', title: 'Street Food Odyssey',    year: 2026, runtime: 44, genres: ['Food', 'Travel'],         tags: ['cooking', 'food', 'travel', 'street food'],   hue: 22,  synopsis: 'One cook, twelve cities, a thousand skewers.' },
  { id: 'weeknight-dinners',  appId: 'cookline', kind: 'cooking', title: 'Weeknight Dinners',      year: 2026, runtime: 26, genres: ['Food', 'How-to'],         tags: ['cooking', 'recipes', 'dinner', 'quick'],      hue: 8,   synopsis: 'Fifteen-minute meals that taste like you tried harder.' },
];

export const HDMI_PORTS = [1, 2, 3, 4];

// Hero carousel on Home
export const FEATURED = ['neon-harbor', 'live-cricket', 'midnight-cartos', 'sunrise-sessions'];

export const CATALOG = { apps: APPS, channels: CHANNELS, devices: DEVICES, content: CONTENT, featured: FEATURED, hdmiPorts: HDMI_PORTS };

export const appById = (id, c = CATALOG) => c.apps.find((a) => a.id === id);
export const contentById = (id, c = CATALOG) => c.content.find((x) => x.id === id);
export const channelByNumber = (n, c = CATALOG) => c.channels.find((x) => x.number === Number(n));
export const deviceById = (id, c = CATALOG) => c.devices.find((d) => d.id === id);
export const deviceByPort = (p, c = CATALOG) => c.devices.find((d) => d.hdmi === Number(p));
