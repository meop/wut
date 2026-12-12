const WORD_CHAR = /[a-z0-9]/

export function sameName(name: string, term: string): boolean {
  return term.length > 0 && name.toLowerCase() === term.toLowerCase()
}

// a word is what sits between anything not a letter or digit. the term keeps its own separators, so `studio` does not find `lmstudio`
export function wordStartsWith(name: string, term: string): boolean {
  const n = name.toLowerCase()
  const t = term.toLowerCase()
  if (!t.length) {
    return false
  }
  for (let at = n.indexOf(t); at !== -1; at = n.indexOf(t, at + 1)) {
    if (at === 0 || !WORD_CHAR.test(n[at - 1])) {
      return true
    }
  }
  return false
}

export type Match = 'exact' | 'words'

export function nameMatches(name: string, term: string, how: Match): boolean {
  return how === 'exact' ? sameName(name, term) : wordStartsWith(name, term)
}

// a path under a config dir is a name per level, and every term has to find one of them, in any order
export function partsMatch(parts: Array<string>, terms: Array<string>, how: Match): boolean {
  return terms.every((t) => parts.some((p) => nameMatches(p, t, how)))
}
