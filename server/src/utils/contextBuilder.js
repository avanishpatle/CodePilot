export function formatContextFile(file) {
  return `--- FILE: ${file.path} ---\n${file.content}`
}

export function buildContextText(files) {
  return files.map(formatContextFile).join('\n\n')
}

export function buildContextPackage(files) {
  const totalCharacters = files.reduce((sum, file) => sum + file.content.length, 0)

  return {
    files: files.map(({ path, language, content }) => ({
      path,
      language,
      content,
    })),
    totalFiles: files.length,
    totalCharacters,
    text: buildContextText(files),
  }
}
