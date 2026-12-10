export type AppTheme = 'studio' | 'midnight' | 'warm' | 'light'

export const APP_THEMES: { id: AppTheme; name: string; description: string }[] = [
  { id: 'studio', name: 'Студия', description: 'Оливковый графит' },
  { id: 'midnight', name: 'Полночь', description: 'Холодный синий свет' },
  { id: 'warm', name: 'Янтарь', description: 'Тёплое дерево и медь' },
  { id: 'light', name: 'Светлая', description: 'Мягкий дневной фон' },
]

export function readAppTheme(): AppTheme {
  try {
    const saved = localStorage.getItem('mictuner.theme')
    if (saved === 'studio' || saved === 'midnight' || saved === 'warm' || saved === 'light') return saved
  } catch {
    // The app can still choose a theme for the current session without storage.
  }
  return 'studio'
}
