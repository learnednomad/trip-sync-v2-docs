module.exports = {
  // TypeScript and JavaScript files
  '*.{ts,tsx,js,jsx}': [
    'eslint --fix',
    'prettier --write',
  ],
  
  // JSON files
  '*.json': [
    'prettier --write',
  ],
  
  // Markdown files
  '*.md': [
    'prettier --write',
  ],
  
  // Style files
  '*.{css,scss}': [
    'prettier --write',
  ],
  
  // Check for file size (prevent large files)
  '*': (filenames) => {
    const commands = [];
    
    // Check file size (warn if > 1MB)
    filenames.forEach((filename) => {
      commands.push(
        `[ $(wc -c < "${filename}" 2>/dev/null || echo 0) -le 1048576 ] || (echo "⚠️  Warning: ${filename} is larger than 1MB" && false)`
      );
    });
    
    return commands;
  },
};