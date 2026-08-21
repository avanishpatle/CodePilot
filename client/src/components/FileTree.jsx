function buildTree(files) {
  const root = { children: {} }

  for (const file of files) {
    const parts = file.path.split('/').filter(Boolean)
    let current = root

    parts.forEach((part, index) => {
      if (!current.children[part]) {
        current.children[part] = {
          name: part,
          path: parts.slice(0, index + 1).join('/'),
          type: index === parts.length - 1 ? file.type : 'directory',
          children: {},
        }
      }
      current = current.children[part]
    })
  }

  const toList = (node) =>
    Object.values(node.children).sort((a, b) => {
      if (a.type !== b.type) {
        return a.type === 'directory' ? -1 : 1
      }
      return a.name.localeCompare(b.name)
    })

  return toList(root)
}

function TreeNode({ node, selectedPaths, onToggleFile, disabled }) {
  const isDirectory = node.type === 'directory'
  const children = Object.values(node.children).sort((a, b) => {
    if (a.type !== b.type) {
      return a.type === 'directory' ? -1 : 1
    }
    return a.name.localeCompare(b.name)
  })
  const checked = selectedPaths.includes(node.path)

  return (
    <li>
      <label
        className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-sm ${
          checked ? 'bg-sky-950/70 text-sky-100' : ''
        }`}
      >
        {isDirectory ? (
          <span className="w-4 shrink-0 text-center text-xs text-sky-400" aria-hidden="true">
            ▾
          </span>
        ) : (
          <input
            type="checkbox"
            checked={checked}
            disabled={disabled}
            onChange={() => onToggleFile(node.path)}
            className="h-3.5 w-3.5 shrink-0 accent-sky-400"
          />
        )}
        <span className={isDirectory ? 'font-medium text-zinc-200' : checked ? 'text-sky-100' : 'text-zinc-400'}>
          {node.name}
        </span>
      </label>
      {isDirectory && children.length > 0 && (
        <ul className="ml-4 border-l border-zinc-800 pl-2">
          {children.map((child) => (
            <TreeNode
              key={child.path}
              node={child}
              selectedPaths={selectedPaths}
              onToggleFile={onToggleFile}
              disabled={disabled}
            />
          ))}
        </ul>
      )}
    </li>
  )
}

function FileTree({ files, selectedPaths = [], onToggleFile, disabled = false }) {
  const tree = buildTree(files)

  if (tree.length === 0) {
    return (
      <p className="text-sm text-zinc-500">This repository has no files to display.</p>
    )
  }

  return (
    <ul className="space-y-0.5">
      {tree.map((node) => (
        <TreeNode
          key={node.path}
          node={node}
          selectedPaths={selectedPaths}
          onToggleFile={onToggleFile}
          disabled={disabled}
        />
      ))}
    </ul>
  )
}

export default FileTree
