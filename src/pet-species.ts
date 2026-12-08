export const starters = ['Dragón', 'Cocodrilo', 'Oso', 'Lobo'] as const
export const companions = [...starters, 'Zorro', 'Ajolote', 'Tigre', 'Fénix', "Grifo", "Quimera", "Minotauro", "Cerbero", "Kitsune", "Golem de cristal", "Tortuga volcánica", "Serpiente emplumada", "Escorpión lunar", "Ciervo astral", "Mantarraya celeste", "Kraken abisal", "Rinoceronte de obsidiana"] as const
export const petSources: Record<string, string> = {
  "Grifo": 'grifo',
  "Quimera": 'quimera',
  "Minotauro": 'minotauro',
  "Cerbero": 'cerbero',
  "Kitsune": 'kitsune',
  "Golem de cristal": 'golem-de-cristal',
  "Tortuga volcánica": 'tortuga-volcanica',
  "Serpiente emplumada": 'serpiente-emplumada',
  "Escorpión lunar": 'escorpion-lunar',
  "Ciervo astral": 'ciervo-astral',
  "Mantarraya celeste": 'mantarraya-celeste',
  "Kraken abisal": 'kraken-abisal',
  "Rinoceronte de obsidiana": 'rinoceronte-de-obsidiana',
  Dragón: 'dragon', Cocodrilo: 'crocodile', Oso: 'bear', Lobo: 'wolf',
  Zorro: 'fox', Ajolote: 'axolotl', Tigre: 'tiger', Fénix: 'phoenix',
}
