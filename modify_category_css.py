src = open('web/forum/circles.html', encoding='utf-8').read()
# Replace the old category grid CSS with the horizontal menu CSS
old_css = '''.category-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
      gap: var-spacing-sm;
      margin-top: var-spacing-lg;
    }
    .category-card {
      text-align: center;
      transition: all 0.2s ease;
    }
    .category-card:hover {
      transform: translateY(-4px);
    }
    .category-icon {
      width: 40px;
      height: 40px;
      margin: 0 auto var-spacing-sm;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 20px;
    }
    .category-title {
      color: var(--text);
      font-size: 13px;
      font-weight: 500;
      margin: var-spacing-xs 0 0;
      line-height: 1.4;
    }
    .category-count {
      color: var(--text-secondary);
      font-size: 12px;
    }'''

new_css = '''.category-menu {
      display: flex;
      overflow-x: auto;
      gap: var-spacing-sm;
      padding: var-spacing-sm 0;
      margin: var-spacing-md 0;
      border-bottom: 1px solid var(--border);
    }
    .category-menu::-webkit-scrollbar {
      display: none;
    }
    .category-menu:hover {
      overflow-x: auto;
    }
    .category-card {
      white-space: nowrap;
      padding: var-spacing-sm var-spacing-sm;
      border-radius: var(--radius);
      background: var(--surface-elevated);
      border: 1px solid var(--border);
      color: var(--text);
      font-size: 13px;
      font-weight: 500;
      transition: all 0.2s ease;
      cursor: pointer;
    }
    .category-card:hover {
      background: var(--primary-soft);
      border-color: var(--primary);
      color: var(--primary);
    }
    .category-card.active {
      background: var(--primary-soft);
      border-color: var(--primary);
      color: var(--primary);
    }
    .category-icon {
      width: 20px;
      height: 20px;
      margin-right: var-spacing-sm;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 14px;
    }
    .category-title {
      color: var(--text);
      font-size: 12px;
      margin: 0;
    }
    .category-count {
      color: var(--text-secondary);
      font-size: 11px;
    }'''

if old_css in src:
    src = src.replace(old_css, new_css, 1)
    print('Replaced old category grid CSS with horizontal menu CSS')
else:
    print('Old CSS not found, adding new CSS')
    # Add the new CSS at the beginning of the <style> block
    # Find the <style> tag and insert before it
    style_start = src.find('<style>')
    if style_start >= 0:
        src = src[:style_start] + new_css + '\n\n' + src[style_start:]
        print('Added new CSS at the beginning of <style> tag')
    else:
        print('No <style> tag found')

# Also remove the old category-grid CSS if it exists
src = src.replace('.category-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: var-spacing-sm; margin-top: var-spacing-lg; }', '')
src = src.replace('.category-card { text-align: center; transition: all 0.2s ease; }', '')
src = src.replace('.category-card:hover { transform: translateY(-4px); }', '')
src = src.replace('.category-icon { width: 40px; height: 40px; margin: 0 auto var-spacing-sm; display: flex; align-items: center; justify-content: center; font-size: 20px; }', '')
src = src.replace('.category-title { color: var(--text); font-size: 13px; font-weight: 500; margin: var-spacing-xs 0 0; line-height: 1.4; }', '')
src = src.replace('.category-count { color: var(--text-secondary); font-size: 12px; }', '')

print('CSS modifications complete')
print('Has category-menu:', 'category-menu' in src)
print('Has category-grid:', 'category-grid' in src)
