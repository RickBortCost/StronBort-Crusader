export type Res = 'legno' | 'pietra' | 'pane' | 'oro'
export type Cost = Partial<Record<Res, number>>
export type BKind = 'rocca' | 'casa' | 'boscaiolo' | 'cava' | 'orto' | 'caserma' | 'muro' | 'porta' | 'torre'
export type UKind = 'arciere' | 'lanciere' | 'predone' | 'ariete'

export interface BDef {
  name: string; size: number; hp: number; cost: Cost
  workers?: number; produces?: Res; rate?: number
  near?: 'bosco' | 'roccia'
}

export const BUILDINGS: Record<BKind, BDef> = {
  rocca: { name: 'Rocca', size: 3, hp: 1500, cost: {} },
  casa: { name: 'Casa', size: 2, hp: 150, cost: { legno: 20 } },
  boscaiolo: { name: 'Boscaiolo', size: 2, hp: 150, cost: { legno: 10 }, workers: 2, produces: 'legno', rate: 1.2, near: 'bosco' },
  cava: { name: 'Cava', size: 2, hp: 200, cost: { legno: 30 }, workers: 3, produces: 'pietra', rate: 0.8, near: 'roccia' },
  orto: { name: 'Orto', size: 2, hp: 100, cost: { legno: 15 }, workers: 2, produces: 'pane', rate: 1 },
  caserma: { name: 'Caserma', size: 2, hp: 300, cost: { legno: 40, pietra: 10 } },
  muro: { name: 'Muro', size: 1, hp: 300, cost: { pietra: 4 } },
  porta: { name: 'Porta', size: 1, hp: 350, cost: { legno: 10, pietra: 10 } },
  torre: { name: 'Torre', size: 1, hp: 500, cost: { pietra: 25, legno: 10 } },
}

export interface UDef {
  name: string; hp: number; dmg: number; range: number; speed: number; cooldown: number
  cost: Cost; siege: number; enemy: boolean
}

export const UNITS: Record<UKind, UDef> = {
  arciere: { name: 'Arciere', hp: 40, dmg: 8, range: 4.5, speed: 1.8, cooldown: 1.2, cost: { oro: 12, legno: 5 }, siege: 1, enemy: false },
  lanciere: { name: 'Lanciere', hp: 90, dmg: 14, range: 1.1, speed: 1.6, cooldown: 1, cost: { oro: 15, legno: 8 }, siege: 1, enemy: false },
  predone: { name: 'Predone', hp: 55, dmg: 9, range: 1.1, speed: 1.2, cooldown: 1, cost: {}, siege: 1, enemy: true },
  ariete: { name: 'Ariete', hp: 260, dmg: 20, range: 1.1, speed: 0.7, cooldown: 2, cost: {}, siege: 5, enemy: true },
}

export const MAP = 40
export const WAVES = 8
export const FIRST_WAVE = 120
export const WAVE_GAP = 75
export const TOWER_BONUS = 2

export type Difficulty = 'facile' | 'normale' | 'difficile'
export const DIFFICULTY: Record<Difficulty, { name: string; enemies: number; firstWave: number; res: number }> = {
  facile: { name: 'Scudiero', enemies: 0.6, firstWave: 180, res: 1.5 },
  normale: { name: 'Cavaliere', enemies: 1, firstWave: FIRST_WAVE, res: 1 },
  difficile: { name: 'Signore della guerra', enemies: 1.5, firstWave: 90, res: 0.8 },
}
