export function parseCsvRows(content: string, separator?: string) {
  const csvContent = content.replace(/^\uFEFF/, '')
  const header = csvContent.split(/\r?\n|\r/).find((line) => line.trim()) ?? ''
  const unquotedHeader = header.replace(/"(?:""|[^"])*"/g, '')
  const separators = [',', ';', '\t']
  const delimiter = separator ?? separators.reduce((best, candidate) =>
    unquotedHeader.split(candidate).length > unquotedHeader.split(best).length
      ? candidate
      : best,
  )
  const rows: string[][] = []
  let currentRow: string[] = []
  let currentValue = ''
  let insideQuotes = false

  for (let index = 0; index < csvContent.length; index += 1) {
    const character = csvContent[index]
    const nextCharacter = csvContent[index + 1]

    if (character === '"') {
      if (insideQuotes && nextCharacter === '"') {
        currentValue += '"'
        index += 1
      } else {
        insideQuotes = !insideQuotes
      }
      continue
    }

    if (character === delimiter && !insideQuotes) {
      currentRow.push(currentValue)
      currentValue = ''
      continue
    }

    if ((character === '\n' || character === '\r') && !insideQuotes) {
      if (character === '\r' && nextCharacter === '\n') {
        index += 1
      }

      currentRow.push(currentValue)
      rows.push(currentRow)
      currentRow = []
      currentValue = ''
      continue
    }

    currentValue += character
  }

  if (insideQuotes) return null
  currentRow.push(currentValue)

  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow)
  }

  return rows
}
