/** Le doti del signore: si scelgono tra una provincia e l'altra. */
export type SkillId = 'stendardo' | 'corazza' | 'medico' | 'esattore' | 'capomastro' | 'tempra'
export const SKILLS: Record<SkillId, { name: string; about: string }> = {
  stendardo: { name: 'Stendardo', about: 'ispira da più lontano e i suoi colpiscono più forte' },
  corazza: { name: 'Corazza', about: 'metà salute in più' },
  medico: { name: 'Cerusico', about: 'chi gli sta vicino guarisce, lontano dalla mischia' },
  esattore: { name: 'Esattore', about: 'un quinto di tasse in più' },
  capomastro: { name: 'Capomastro', about: 'riparazioni a metà prezzo, 80 legno e 80 pietra in più all’inizio' },
  tempra: { name: 'Tempra', about: 'i suoi uomini cedono alla paura molto più tardi' },
}
export const SKILL = { aura: 4, edge: .1, hp: 1.5, cure: 1.5, tax: 1.2, repair: .5, stock: 80, fear: .55 }
const STEPS = [100, 250, 450, 700, 1000, 1400]
/** Il livello raggiunto con tanta esperienza: vale una dote per livello. */
export const levelOf = (xp: number) => STEPS.filter(n => xp >= n).length
export const nextStep = (xp: number) => STEPS.find(n => xp < n)
/** La dote è del signore o del suo erede? */
export const skilled = (me: { skills?: SkillId[]; heir?: { skill: SkillId } } | undefined, k: SkillId) => !!me && (!!me.skills?.includes(k) || me.heir?.skill === k)
export const isSkill = (v: unknown): v is SkillId => typeof v === 'string' && Object.hasOwn(SKILLS, v)
