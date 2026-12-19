const FIRST_NAMES = [
  'Anirban',
  'Sohini',
  'Debashish',
  'Rituparna',
  'Subhajit',
  'Mousumi',
  'Indranil',
  'Arpita',
  'Sayan',
  'Poulomi',
  'Kaushik',
  'Tania',
  'Abhishek',
  'Madhumita',
  'Souvik',
  'Nandini',
  'Prasenjit',
  'Shreya',
  'Dipankar',
  'Roshni',
];

const LAST_NAMES = [
  'Chatterjee',
  'Mukherjee',
  'Banerjee',
  'Sen',
  'Bose',
  'Dasgupta',
  'Roy',
  'Ghosh',
  'Sengupta',
  'Bhattacharya',
  'Dutta',
  'Mitra',
  'Ganguly',
  'Chakraborty',
  'Mazumdar',
  'Sarkar',
];

export function generateFictitiousKolkataName(): string {
  const first = FIRST_NAMES[Math.floor(Math.random() * FIRST_NAMES.length)];
  const last = LAST_NAMES[Math.floor(Math.random() * LAST_NAMES.length)];
  return `${first} ${last}`;
}
